import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  defineTool,
  generateJSON,
  streamText,
  withTools,
  type AIUsage,
  type ChatTurn,
} from "@/lib/ai/provider";
import {
  buildModuleSystemPrompt,
  buildOrchestratorRouterPrompt,
} from "@/lib/ai/prompts";
import {
  formatProfileForPrompt,
  getFullCandidateProfile,
  sanitizeProposedProfileChanges,
} from "@/lib/profile/service";
import { jobSource, scoreJobAgainstProfile } from "@/lib/jobs/source";
import { fetchCompanyOverview, searchCareerBank } from "@/lib/knowledge/career-bank";
import { wrapUntrustedInput } from "@/lib/security/sanitize";
import {
  OrchestratorDecisionSchema,
  ProposedProfileChangesSchema,
  type ChatWidget,
  type ProfileProposal,
} from "@/lib/types/domain";
import type { LanguageCode, OrchestratorModule } from "@/lib/constants";

const ProposeProfileUpdateArgsSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .default("Update candidate profile")
    .describe("Short plain-English summary of why this profile update is proposed."),
  changes: z.unknown(),
});

const ProposeProfileUpdateModelSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3)
    .max(200)
    .describe("Short plain-English summary of why this profile update is proposed."),
  changes: ProposedProfileChangesSchema,
});

const EmptyArgsSchema = z.object({});

const CreateResumeArgsSchema = z.object({
  title: z.string().trim().min(2).max(120),
  role_target: z.string().trim().min(2).max(120),
  is_master: z.boolean().default(false),
});

const JobSearchArgsSchema = z.object({
  kind: z.enum(["all", "job", "internship", "apprenticeship", "assignment"]).default("all"),
  search: z.string().max(100).optional().default(""),
});

const LookupRoleGuideArgsSchema = z.object({
  query: z.string().trim().min(1).max(120),
  company: z.string().trim().max(80).optional().default(""),
});

const SaveRoadmapArgsSchema = z.object({
  target_role: z.string().trim().min(2).max(140),
  current_gaps: z.array(z.string()).default([]),
  steps: z
    .array(
      z.object({
        title: z.string(),
        duration: z.string(),
        skills: z.array(z.string()).default([]),
        resources: z.array(z.string()).default([]),
        completed: z.boolean().default(false),
      })
    )
    .min(2)
    .max(8),
  industry_expectations: z.string().default(""),
  progression_notes: z.string().default(""),
});

const CreateQuizArgsSchema = z.object({
  category: z.enum(["aptitude", "technical", "programming", "domain"]).default("technical"),
  topic: z.string().trim().min(2).max(120),
  difficulty: z.enum(["beginner", "fresher", "intermediate"]).default("fresher"),
  questions: z
    .array(
      z.object({
        id: z.string(),
        question: z.string(),
        type: z.enum(["mcq", "short_answer"]),
        options: z.array(z.string()).default([]),
        correct_answer_or_rubric: z.string(),
      })
    )
    .min(3)
    .max(5),
});

const SaveProjectsArgsSchema = z.object({
  projects: z
    .array(
      z.object({
        title: z.string(),
        goal_alignment: z.string(),
        skill_level: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
        criteria: z.array(z.string()).min(2),
        documentation_outline: z.string().default(""),
      })
    )
    .min(1)
    .max(3),
});

const SaveInterviewTurnArgsSchema = z.object({
  mode: z.enum(["hr", "technical", "mixed"]).default("mixed"),
  target_role: z.string().trim().min(2).max(120).default("Software Trainee"),
  question_answered: z.string().min(3),
  candidate_answer: z.string().min(1),
  clarity_score: z.number().int().min(1).max(10),
  relevance_score: z.number().int().min(1).max(10),
  structure_score: z.number().int().min(1).max(10),
  weak_flags: z.array(z.string()).default([]),
  feedback: z.string(),
  better_structure: z.string(),
  follow_up_question: z.string(),
});

export type OrchestratorStreamEvent =
  | {
      type: "meta";
      conversationId: string;
      module: OrchestratorModule;
      reason: string;
      usedFallback?: boolean;
    }
  | { type: "delta"; text: string }
  | { type: "proposal"; proposal: ProfileProposal }
  | { type: "widget"; widget: ChatWidget }
  | {
      type: "done";
      messageId: string;
      usage: AIUsage;
      usedFallback?: boolean;
    }
  | { type: "error"; message: string };

function detectFastRoute(
  userMessage: string,
  historyLength: number
): { module: OrchestratorModule; reason: string; may_update_profile: boolean } | null {
  const clean = userMessage.trim();
  const lower = clean.toLowerCase();

  // Pure greetings / acknowledgements never need a router LLM roundtrip
  if (
    /^(hi|hello|hey|hii+|helo|vanakkam|namaste|good\s+(morning|afternoon|evening)|thanks|thank\s+you|ok|okay|cool|sure|got\s+it)[!.,\s]*$/i.test(
      clean
    )
  ) {
    return {
      module: "general",
      reason: "Fast greeting response",
      may_update_profile: false,
    };
  }

  // Exact beginner stage opener chips without specific personal details to save yet
  if (
    historyLength === 0 &&
    (lower.startsWith("i have no idea what career path") ||
      lower === "i have no idea yet." ||
      lower.startsWith("i'm still studying right now and figuring out") ||
      lower.startsWith("i've just finished school or college and i'm figuring out") ||
      lower.startsWith("i'm looking for a job and would like help"))
  ) {
    return {
      module: lower.includes("job") ? "jobs" : "career",
      reason: "Beginner stage exploration",
      may_update_profile: false,
    };
  }

  return null;
}

export async function runOrchestratorTurn(params: {
  supabase: SupabaseClient;
  userId: string;
  conversationId: string;
  userMessage: string;
  history: ChatTurn[];
  conversationSummary?: string;
  language: LanguageCode;
  voiceMetrics?: { wpmEstimate: number; fillerCount: number } | null;
  signal?: AbortSignal;
  emit: (event: OrchestratorStreamEvent) => void;
}): Promise<void> {
  const {
    supabase,
    userId,
    conversationId,
    userMessage,
    history,
    conversationSummary,
    language,
    voiceMetrics,
    signal,
    emit,
  } = params;

  const loadRecentResumes = async () => {
    try {
      const q = supabase
        .from("resumes")
        .select("id, title, role_target, is_master, ats_score, content, raw_extracted_text")
        .eq("user_id", userId);
      if (typeof q.order === "function") {
        return await q
          .order("is_master", { ascending: false })
          .order("updated_at", { ascending: false })
          .limit(2);
      }
      return { data: [] };
    } catch {
      return { data: [] };
    }
  };

  const [profile, savedResumesRes] = await Promise.all([
    getFullCandidateProfile(supabase, userId),
    loadRecentResumes(),
  ]);

  const savedResumes = savedResumesRes.data ?? [];
  const resumeSummaryBlock =
    savedResumes.length > 0
      ? "\nSaved Resumes:\n" +
        savedResumes
          .map((r) => {
            const c = (r.content ?? {}) as {
              full_name?: string;
              headline?: string;
              skills?: string[];
              summary?: string;
              education?: Array<{ degree?: string; field_of_study?: string; institution?: string; year?: string; grade?: string }>;
              experiences?: Array<{ title?: string; organization?: string; duration?: string; bullets?: string[] }>;
              projects?: Array<{ title?: string; tech_stack?: string[]; bullets?: string[] }>;
              certifications?: string[];
            };
            const structuredParts: string[] = [];
            if (c.full_name) structuredParts.push(`Name: ${c.full_name}`);
            if (c.headline) structuredParts.push(`Headline: ${c.headline}`);
            if (c.skills?.length) structuredParts.push(`Skills: ${c.skills.join(", ")}`);
            if (c.education?.length) {
              structuredParts.push(
                `Education: ${c.education
                  .map((e) => `${e.degree ?? ""} ${e.field_of_study ?? ""} @ ${e.institution ?? ""} (${e.year ?? ""}, ${e.grade ?? ""})`.trim())
                  .join("; ")}`
              );
            }
            if (c.experiences?.length) {
              structuredParts.push(
                `Experience: ${c.experiences
                  .map((e) => `${e.title ?? ""} at ${e.organization ?? ""} (${e.duration ?? ""}): ${(e.bullets ?? []).join(" / ")}`)
                  .join(" | ")}`
              );
            }
            if (c.projects?.length) {
              structuredParts.push(
                `Projects: ${c.projects
                  .map((p) => `${p.title ?? ""} [${(p.tech_stack ?? []).join(", ")}]: ${(p.bullets ?? []).join(" / ")}`)
                  .join(" | ")}`
              );
            }
            if (c.certifications?.length) {
              structuredParts.push(`Certifications: ${c.certifications.join(", ")}`);
            }
            const rawExcerpt =
              typeof r.raw_extracted_text === "string" && r.raw_extracted_text.trim()
                ? r.raw_extracted_text.trim().slice(0, 3500)
                : "";
            const combined = [structuredParts.join("\n"), rawExcerpt ? `Raw Text:\n${rawExcerpt}` : ""]
              .filter(Boolean)
              .join("\n");
            return `- "${r.title}" (role: ${r.role_target}, master: ${Boolean(r.is_master)}, ats: ${
              r.ats_score ?? "not checked"
            })\n${combined ? wrapUntrustedInput("saved_resume_content", combined) : ""}`;
          })
          .join("\n")
      : "\nSaved Resumes: none uploaded or created yet";

  const profileSnapshot = `${formatProfileForPrompt(profile)}${resumeSummaryBlock}`;
  const voiceNote = voiceMetrics
    ? `\n\n[Browser speech-to-text estimate for this message: ~${voiceMetrics.wpmEstimate} WPM, ${voiceMetrics.fillerCount} filler words]`
    : "";
  const safeUserInput = `${wrapUntrustedInput("candidate_message", userMessage)}${voiceNote}`;

  let totalUsage: AIUsage = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
  };

  let usedFallback = false;
  const fastDecision = detectFastRoute(userMessage, history.length);
  let decision = fastDecision;

  if (!decision) {
    // Route via structured JSON + Zod validation with graceful fallback
    const routerResult = await generateJSON({
      systemInstruction: buildOrchestratorRouterPrompt(profileSnapshot),
      prompt: safeUserInput,
      history: history.slice(-6),
      schema: OrchestratorDecisionSchema,
      schemaName: "OrchestratorDecision",
      maxOutputTokens: 160,
      signal,
      fallback: {
        module: "general" as const,
        reason: "Fallback career manager routing",
        may_update_profile: false,
      },
    });

    usedFallback = Boolean(routerResult.usedFallback);
    totalUsage = {
      inputTokens: totalUsage.inputTokens + routerResult.usage.inputTokens,
      outputTokens: totalUsage.outputTokens + routerResult.usage.outputTokens,
      totalTokens: totalUsage.totalTokens + routerResult.usage.totalTokens,
      model: routerResult.usage.model,
    };
    decision = routerResult.data;
  }

  await supabase
    .from("chat_conversations")
    .update({ active_module: decision.module })
    .eq("id", conversationId)
    .eq("user_id", userId);

  emit({
    type: "meta",
    conversationId,
    module: decision.module,
    reason: decision.reason,
    usedFallback,
  });

  const moduleSystemPrompt = buildModuleSystemPrompt({
    module: decision.module,
    language,
    profileSnapshot,
    conversationSummary,
  });

  let assistantText = "";
  let stagedProposal: ProfileProposal | null = null;
  const widgets: ChatWidget[] = [];

  const emitWidget = (widget: ChatWidget) => {
    widgets.push(widget);
    emit({ type: "widget", widget });
  };

  const tools = [
    defineTool({
      name: "get_candidate_profile",
      description:
        "Read the candidate's current saved master profile, education, skills, experiences, and projects.",
      parametersSchema: EmptyArgsSchema,
      execute: async () => getFullCandidateProfile(supabase, userId),
    }),
    defineTool({
      name: "propose_profile_update",
      description:
        "Stage proposed additions or updates to the candidate's profile for explicit user approval. NEVER call this with invented facts.",
      parametersSchema: ProposeProfileUpdateArgsSchema,
      modelParametersSchema: ProposeProfileUpdateModelSchema,
      execute: async (args) => {
        const cleanChanges = sanitizeProposedProfileChanges(args.changes);
        const { data: inserted, error } = await supabase
          .from("profile_change_proposals")
          .insert({
            user_id: userId,
            conversation_id: conversationId,
            status: "pending",
            reason: args.reason.slice(0, 200),
            proposed_changes: cleanChanges,
          })
          .select("*")
          .single();

        if (error || !inserted) {
          throw new Error("Could not stage profile update proposal.");
        }

        stagedProposal = inserted as ProfileProposal;
        emit({ type: "proposal", proposal: stagedProposal });

        return {
          staged: true,
          proposal_id: inserted.id,
          note: "Proposal staged. Ask the candidate to review and click Approve & Save.",
        };
      },
    }),
    defineTool({
      name: "get_saved_resumes",
      description:
        "Read the candidate's saved resumes and show resume cards with PDF/DOCX export links in chat.",
      parametersSchema: EmptyArgsSchema,
      execute: async () => {
        const { data } = await supabase
          .from("resumes")
          .select("id, title, role_target, is_master, content, ats_score, ats_feedback, updated_at")
          .eq("user_id", userId)
          .order("is_master", { ascending: false })
          .limit(3);

        for (const r of data ?? []) {
          emitWidget({
            kind: "resume_card",
            resume: {
              id: r.id,
              title: r.title,
              role_target: r.role_target,
              is_master: Boolean(r.is_master),
              ats_score: r.ats_score ?? null,
            },
          });
        }

        return { resumes: data ?? [] };
      },
    }),
    defineTool({
      name: "create_resume_from_profile",
      description:
        "Create a new master or role-specific resume version from the candidate's current profile and show an exportable Resume Card in chat.",
      parametersSchema: CreateResumeArgsSchema,
      execute: async (args) => {
        const latest = await getFullCandidateProfile(supabase, userId);
        const content = {
          full_name: latest.core.full_name || "[Your Full Name]",
          email: latest.core.email || "[your.email@example.com]",
          phone: latest.core.phone || "[+91 XXXXXXXXXX]",
          location:
            [latest.core.city, latest.core.state].filter(Boolean).join(", ") ||
            "[City, State]",
          headline: latest.core.headline || args.role_target,
          summary:
            latest.core.summary ||
            "[Add 2 short sentences about your degree, key skills, and target role.]",
          skills: latest.skills.map((s) => s.name),
          education: latest.education.map((e) => ({
            degree: e.degree,
            field_of_study: e.field_of_study,
            institution: e.institution,
            year: e.is_current ? "Present" : e.end_year,
            grade: e.grade_or_cgpa,
          })),
          experiences: latest.experiences.map((exp) => ({
            kind: exp.kind,
            title: exp.title,
            organization: exp.organization,
            duration: [exp.start_date, exp.is_current ? "Present" : exp.end_date]
              .filter(Boolean)
              .join(" - "),
            bullets:
              exp.highlights.length > 0
                ? exp.highlights
                : exp.description
                ? [exp.description]
                : ["[Describe what you worked on]"],
          })),
          projects: latest.projects.map((p) => ({
            title: p.title,
            tech_stack: p.tech_stack,
            bullets: p.highlights.length > 0 ? p.highlights : [p.summary || "[Project details]"],
          })),
          certifications: latest.core.qualifications ?? [],
          languages: (latest.core.languages_known ?? []).map((l) => l.language),
        };

        if (args.is_master) {
          await supabase
            .from("resumes")
            .update({ is_master: false })
            .eq("user_id", userId);
        }

        const { data: created, error } = await supabase
          .from("resumes")
          .insert({
            user_id: userId,
            title: args.title,
            role_target: args.role_target,
            is_master: args.is_master,
            content,
          })
          .select("*")
          .single();

        if (error || !created) {
          throw new Error("Could not create resume.");
        }

        emitWidget({
          kind: "resume_card",
          resume: {
            id: created.id,
            title: created.title,
            role_target: created.role_target,
            is_master: Boolean(created.is_master),
            ats_score: null,
          },
        });

        return { created_resume_id: created.id, title: created.title };
      },
    }),
    defineTool({
      name: "search_jobs_for_candidate",
      description:
        "Search jobs, internships, apprenticeships, and practice assignments from the jobs database, score skill match, and show interactive Job Cards in chat.",
      parametersSchema: JobSearchArgsSchema,
      execute: async (args) => {
        const jobs = await jobSource.listJobs(supabase, {
          kind: args.kind === "all" ? undefined : args.kind,
          search: args.search || undefined,
        });
        const ranked = jobs
          .map((j) => {
            const match = scoreJobAgainstProfile(j, profile);
            return {
              id: j.id,
              kind: j.kind,
              title: j.title,
              company: j.company,
              location: j.location,
              is_remote: j.is_remote,
              min_qualification: j.min_qualification,
              stipend_or_ctc: j.stipend_or_ctc,
              required_skills: j.required_skills,
              description: j.description,
              matchPercent: match.matchPercent,
              matchedSkills: match.matchedSkills,
              missingSkills: match.missingSkills,
            };
          })
          .sort((a, b) => b.matchPercent - a.matchPercent)
          .slice(0, 6);

        if (ranked.length > 0) {
          emitWidget({ kind: "jobs_list", jobs: ranked });
        }

        return { jobs: ranked };
      },
    }),
    defineTool({
      name: "save_career_roadmap",
      description:
        "Save a personalised learning roadmap and show an interactive Roadmap Checklist Card in chat.",
      parametersSchema: SaveRoadmapArgsSchema,
      execute: async (args) => {
        const { data: saved, error } = await supabase
          .from("career_roadmaps")
          .insert({
            user_id: userId,
            target_role: args.target_role,
            current_gaps: args.current_gaps,
            steps: args.steps,
            industry_expectations: args.industry_expectations,
            progression_notes: args.progression_notes,
          })
          .select("*")
          .single();

        if (error || !saved) throw new Error("Could not save roadmap.");

        emitWidget({
          kind: "roadmap_card",
          roadmap: {
            id: saved.id,
            target_role: saved.target_role,
            current_gaps: saved.current_gaps ?? [],
            steps: saved.steps ?? [],
          },
        });

        return { saved_roadmap_id: saved.id };
      },
    }),
    defineTool({
      name: "create_skill_assessment",
      description:
        "Create a 3-5 question practice skill assessment and render an interactive Quiz Card right inside chat.",
      parametersSchema: CreateQuizArgsSchema,
      execute: async (args) => {
        const { data: saved, error } = await supabase
          .from("skill_assessments")
          .insert({
            user_id: userId,
            category: args.category,
            topic: args.topic,
            difficulty: args.difficulty,
            status: "in_progress",
            questions: args.questions,
            max_score: args.questions.length,
          })
          .select("*")
          .single();

        if (error || !saved) throw new Error("Could not create skill quiz.");

        emitWidget({
          kind: "quiz_card",
          assessment: {
            id: saved.id,
            topic: saved.topic,
            category: saved.category,
            difficulty: saved.difficulty,
            status: saved.status,
            questions: args.questions.map((q) => ({
              id: q.id,
              question: q.question,
              type: q.type,
              options: q.options,
            })),
          },
        });

        return { assessment_id: saved.id, question_count: args.questions.length };
      },
    }),
    defineTool({
      name: "save_experience_projects",
      description:
        "Save recommended starter projects with evaluation criteria and show Project Cards in chat.",
      parametersSchema: SaveProjectsArgsSchema,
      execute: async (args) => {
        const rows = args.projects.map((p) => ({
          user_id: userId,
          title: p.title,
          goal_alignment: p.goal_alignment,
          skill_level: p.skill_level,
          criteria: p.criteria,
          documentation: p.documentation_outline,
          status: "recommended",
        }));

        const { data: inserted, error } = await supabase
          .from("experience_projects")
          .insert(rows)
          .select("*");

        if (error || !inserted) throw new Error("Could not save projects.");

        emitWidget({
          kind: "project_card",
          projects: inserted.map((p) => ({
            id: p.id,
            title: p.title,
            goal_alignment: p.goal_alignment,
            skill_level: p.skill_level,
            criteria: p.criteria ?? [],
            status: p.status,
          })),
        });

        return { project_ids: inserted.map((p) => p.id) };
      },
    }),
    defineTool({
      name: "save_interview_turn_score",
      description:
        "Record a scored mock interview answer (clarity, relevance, structure 1-10) so progress appears in Reports.",
      parametersSchema: SaveInterviewTurnArgsSchema,
      execute: async (args) => {
        const overall = Math.round(
          ((args.clarity_score + args.relevance_score + args.structure_score) / 30) * 100
        );
        const { data: sess } = await supabase
          .from("interview_sessions")
          .insert({
            user_id: userId,
            mode: args.mode,
            target_role: args.target_role,
            status: "completed",
            overall_score: overall,
            summary_report: {
              overall_score: overall,
              strengths: [],
              weaknesses: args.weak_flags,
              action_items: [args.better_structure],
              honest_summary: args.feedback,
            },
            completed_at: new Date().toISOString(),
          })
          .select("id")
          .single();

        if (sess?.id) {
          await supabase.from("interview_turns").insert({
            session_id: sess.id,
            user_id: userId,
            turn_number: 1,
            question: args.question_answered,
            answer: args.candidate_answer,
            wpm_estimate: voiceMetrics?.wpmEstimate ?? null,
            filler_count: voiceMetrics?.fillerCount ?? null,
            clarity_score: args.clarity_score,
            relevance_score: args.relevance_score,
            structure_score: args.structure_score,
            weak_flags: args.weak_flags,
            feedback: args.feedback,
            better_structure: args.better_structure,
            follow_up_question: args.follow_up_question,
          });
        }

        return { saved: true, overall_score: overall };
      },
    }),
    defineTool({
      name: "get_recent_reports",
      description:
        "Read the candidate's recent mock interview scores, skill assessments, and career roadmaps.",
      parametersSchema: EmptyArgsSchema,
      execute: async () => {
        const [interviews, assessments, roadmaps] = await Promise.all([
          supabase
            .from("interview_sessions")
            .select("id, mode, target_role, status, overall_score, created_at")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(3),
          supabase
            .from("skill_assessments")
            .select("id, category, topic, score, max_score, strengths, weaknesses, created_at")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(3),
          supabase
            .from("career_roadmaps")
            .select("id, target_role, current_gaps, created_at")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(2),
        ]);
        return {
          interviews: interviews.data ?? [],
          assessments: assessments.data ?? [],
          roadmaps: roadmaps.data ?? [],
        };
      },
    }),
    defineTool({
      name: "lookup_role_and_interview_guide",
      description:
        "Look up structured role requirements, must-have vs good-to-have skills, typical hiring rounds across service/product/startup companies, vetted technical/HR interview questions, and optional factual company overview.",
      parametersSchema: LookupRoleGuideArgsSchema,
      execute: async (args) => {
        const roles = searchCareerBank(args.query, 2);
        const companyOverview = args.company.trim()
          ? await fetchCompanyOverview(args.company)
          : null;
        return {
          roles,
          companyOverview,
          note: "Hiring rounds are typical industry patterns, not guarantees for every opening.",
        };
      },
    }),
  ];

  const lowerMsg = userMessage.toLowerCase();
  const activeToolNames = new Set<string>();

  if (decision.may_update_profile) {
    activeToolNames.add("propose_profile_update");
  }

  switch (decision.module) {
    case "profile":
      if (
        decision.may_update_profile ||
        /(show|view|check|read|saved|update|add|edit).*profile/i.test(lowerMsg)
      ) {
        activeToolNames.add("get_candidate_profile");
        activeToolNames.add("propose_profile_update");
      }
      break;
    case "resume":
      if (
        /(create|generate|make|build|export|pdf|docx|master|version|show.*resume|list.*resume|saved.*resume)/i.test(
          lowerMsg
        )
      ) {
        activeToolNames.add("get_saved_resumes");
        activeToolNames.add("create_resume_from_profile");
      }
      break;
    case "jobs":
      if (
        /(find|search|recommend|show|suggest|matching|job|internship|apprenticeship|opening|role|compare|eligible)/i.test(
          lowerMsg
        )
      ) {
        activeToolNames.add("search_jobs_for_candidate");
      }
      if (/(requirement|company|companies|hiring|round|interview|prepare|skills needed)/i.test(lowerMsg)) {
        activeToolNames.add("lookup_role_and_interview_guide");
      }
      break;
    case "career":
      if (/(roadmap|learning plan|study plan|checklist|save.*plan)/i.test(lowerMsg)) {
        activeToolNames.add("save_career_roadmap");
      }
      if (/(requirement|company|companies|hiring|rounds|interview|zoho|tcs|infosys|freshworks|google|amazon|microsoft|swiggy|flipkart|accenture|deloitte|what do.*require|skills for)/i.test(lowerMsg)) {
        activeToolNames.add("lookup_role_and_interview_guide");
      }
      break;
    case "assessment":
      if (/(quiz|test|assess|practice|mcq|questions|evaluate)/i.test(lowerMsg)) {
        activeToolNames.add("create_skill_assessment");
      }
      break;
    case "experience":
      if (/(suggest|recommend|project|internship|assignment|portfolio|save)/i.test(lowerMsg)) {
        activeToolNames.add("save_experience_projects");
        activeToolNames.add("search_jobs_for_candidate");
      }
      break;
    case "interview":
      if (
        /(question|questions|round|rounds|company|companies|require|prepare|zoho|tcs|infosys|freshworks|google|amazon|microsoft|swiggy|flipkart|accenture|deloitte|mock|interview)/i.test(
          lowerMsg
        )
      ) {
        activeToolNames.add("lookup_role_and_interview_guide");
      }
      // Save scores when answering an actual turn
      if (
        history.length > 0 &&
        !/(start|begin|give me|new).*(mock|interview)|ask me.*first/i.test(lowerMsg) &&
        userMessage.trim().length > 20
      ) {
        activeToolNames.add("save_interview_turn_score");
      }
      break;
    default:
      break;
  }

  const selectedTools = tools.filter((t) => activeToolNames.has(t.name));

  if (selectedTools.length > 0) {
    const toolRun = await withTools({
      systemInstruction: moduleSystemPrompt,
      prompt: safeUserInput,
      history,
      tools: selectedTools,
      maxSteps: 4,
      maxOutputTokens: 900,
      signal,
      onTextDelta: (delta) => emit({ type: "delta", text: delta }),
    });

    if (toolRun.usedFallback) usedFallback = true;
    assistantText = toolRun.text;
    totalUsage = {
      inputTokens: totalUsage.inputTokens + toolRun.usage.inputTokens,
      outputTokens: totalUsage.outputTokens + toolRun.usage.outputTokens,
      totalTokens: totalUsage.totalTokens + toolRun.usage.totalTokens,
      model: toolRun.usage.model || totalUsage.model,
    };
  } else {
    for await (const chunk of streamText({
      systemInstruction: moduleSystemPrompt,
      prompt: safeUserInput,
      history,
      maxOutputTokens: 900,
      useSearchGrounding: /(company|companies|hiring|rounds|interview|requirement|salary|latest)/i.test(
        lowerMsg
      ),
      signal,
    })) {
      if (chunk.type === "delta") {
        emit({ type: "delta", text: chunk.text });
      } else if (chunk.type === "done") {
        if (chunk.usedFallback) usedFallback = true;
        assistantText = chunk.text;
        totalUsage = {
          inputTokens: totalUsage.inputTokens + chunk.usage.inputTokens,
          outputTokens: totalUsage.outputTokens + chunk.usage.outputTokens,
          totalTokens: totalUsage.totalTokens + chunk.usage.totalTokens,
          model: chunk.usage.model || totalUsage.model,
        };
      }
    }
  }

  const finalContent =
    assistantText.trim() ||
    "I reviewed your request. Please share a bit more detail so I can help accurately.";

  const metadata: Record<string, unknown> = {};
  if (stagedProposal) {
    metadata.proposal_id = (stagedProposal as ProfileProposal).id;
  }
  if (widgets.length > 0) {
    metadata.widgets = widgets;
  }

  const { data: savedMsg, error: msgError } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      user_id: userId,
      role: "assistant",
      module: decision.module,
      content: finalContent,
      metadata,
    })
    .select("id")
    .single();

  if (msgError) {
    throw new Error("Failed to save assistant reply.");
  }

  if (stagedProposal && savedMsg?.id) {
    await supabase
      .from("profile_change_proposals")
      .update({ message_id: savedMsg.id })
      .eq("id", (stagedProposal as ProfileProposal).id)
      .eq("user_id", userId);
  }

  await supabase.from("ai_usage_logs").insert({
    user_id: userId,
    module: decision.module,
    model: totalUsage.model,
    input_tokens: totalUsage.inputTokens,
    output_tokens: totalUsage.outputTokens,
    total_tokens: totalUsage.totalTokens,
  });

  emit({
    type: "done",
    messageId: savedMsg.id,
    usage: totalUsage,
    usedFallback,
  });
}
