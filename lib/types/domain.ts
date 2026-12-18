import { z } from "zod";
import {
  MAX_CHAT_MESSAGE_CHARS,
  MAX_TEXT_INPUT_CHARS,
  ORCHESTRATOR_MODULES,
} from "@/lib/constants";

export const LanguageCodeSchema = z.enum([
  "en",
  "ta",
  "tanglish",
  "hi",
  "hinglish",
  "te",
  "tenglish",
]);

export const PlanTierSchema = z.enum(["free", "pro"]);

export const LanguageKnownSchema = z.object({
  language: z.string().trim().min(1).max(60),
  proficiency: z.enum(["Basic", "Conversational", "Fluent", "Native"]),
});

export const ProfileCoreUpdateSchema = z.object({
  full_name: z.string().trim().max(180).optional(),
  email: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(60).optional(),
  city: z.string().trim().max(120).optional(),
  state: z.string().trim().max(120).optional(),
  headline: z.string().trim().max(300).optional(),
  summary: z.string().trim().max(MAX_TEXT_INPUT_CHARS).optional(),
  career_goals: z.string().trim().max(MAX_TEXT_INPUT_CHARS).optional(),
  target_roles: z.array(z.string().trim().min(1).max(120)).max(25).optional(),
  preferred_locations: z.array(z.string().trim().min(1).max(120)).max(25).optional(),
  languages_known: z.array(LanguageKnownSchema).max(20).optional(),
  qualifications: z.array(z.string().trim().min(1).max(240)).max(30).optional(),
});

export const EducationInputSchema = z.object({
  degree: z.string().trim().min(1, "Degree is required").max(200),
  field_of_study: z.string().trim().max(200).default(""),
  institution: z.string().trim().min(1, "Institution is required").max(240),
  location: z.string().trim().max(160).default(""),
  start_year: z.string().trim().max(60).default(""),
  end_year: z.string().trim().max(60).default(""),
  is_current: z.boolean().default(false),
  grade_or_cgpa: z.string().trim().max(120).default(""),
});

export const SkillInputSchema = z.object({
  name: z.string().trim().min(1, "Skill name is required").max(100),
  category: z.enum(["technical", "tool", "soft", "domain", "language"]).default("technical"),
  proficiency: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
  source: z.enum(["user", "resume", "assessment"]).default("user"),
});

export const ExperienceInputSchema = z.object({
  kind: z.enum(["internship", "work", "apprenticeship", "volunteer"]).default("internship"),
  title: z.string().trim().min(1, "Role title is required").max(200),
  organization: z.string().trim().min(1, "Organization is required").max(240),
  location: z.string().trim().max(160).default(""),
  start_date: z.string().trim().max(60).default(""),
  end_date: z.string().trim().max(60).default(""),
  is_current: z.boolean().default(false),
  description: z.string().trim().max(MAX_TEXT_INPUT_CHARS).default(""),
  highlights: z.array(z.string().trim().min(1).max(1000)).max(30).default([]),
});

export const ProjectInputSchema = z.object({
  title: z.string().trim().min(1, "Project title is required").max(200),
  role: z.string().trim().max(160).default(""),
  tech_stack: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  summary: z.string().trim().max(MAX_TEXT_INPUT_CHARS).default(""),
  highlights: z.array(z.string().trim().min(1).max(1000)).max(30).default([]),
  project_url: z.string().trim().max(400).default(""),
  start_date: z.string().trim().max(60).default(""),
  end_date: z.string().trim().max(60).default(""),
});

export const ProposedProfileChangesSchema = z.object({
  profile: ProfileCoreUpdateSchema.optional(),
  add_education: z.array(EducationInputSchema).max(15).optional(),
  add_skills: z.array(SkillInputSchema).max(60).optional(),
  add_experiences: z.array(ExperienceInputSchema).max(15).optional(),
  add_projects: z.array(ProjectInputSchema).max(15).optional(),
});

export const ChatRequestSchema = z.object({
  conversationId: z.string().uuid().optional().nullable(),
  message: z
    .string()
    .trim()
    .min(1, "Please enter a message before sending.")
    .max(
      MAX_CHAT_MESSAGE_CHARS,
      `Message must be ${MAX_CHAT_MESSAGE_CHARS.toLocaleString()} characters or fewer.`
    ),
  voiceMetrics: z
    .object({
      wpmEstimate: z.number().int().min(0).max(500),
      fillerCount: z.number().int().min(0).max(500),
    })
    .optional()
    .nullable(),
});

export type ChatWidget =
  | {
      kind: "resume_card";
      resume: {
        id: string;
        title: string;
        role_target: string;
        is_master: boolean;
        ats_score: number | null;
      };
    }
  | {
      kind: "jobs_list";
      jobs: Array<{
        id: string;
        kind: string;
        title: string;
        company: string;
        location: string;
        is_remote: boolean;
        min_qualification: string;
        stipend_or_ctc: string;
        matchPercent: number;
        matchedSkills: string[];
        missingSkills: string[];
      }>;
    }
  | {
      kind: "roadmap_card";
      roadmap: {
        id: string;
        target_role: string;
        current_gaps: string[];
        steps: Array<{
          title: string;
          duration: string;
          skills: string[];
          completed: boolean;
        }>;
      };
    }
  | {
      kind: "quiz_card";
      assessment: {
        id: string;
        topic: string;
        category: string;
        difficulty: string;
        status: string;
        questions: Array<{
          id: string;
          question: string;
          type: "mcq" | "short_answer";
          options: string[];
        }>;
        score?: number | null;
        max_score?: number | null;
        strengths?: string[];
        weaknesses?: string[];
        verification_record?: {
          record_id: string;
          issued_at: string;
          topic: string;
          score: number;
          max_score: number;
          disclaimer: string;
        } | null;
      };
    }
  | {
      kind: "project_card";
      projects: Array<{
        id: string;
        title: string;
        goal_alignment: string;
        skill_level: string;
        criteria: string[];
        status: string;
      }>;
    };

export const OrchestratorDecisionSchema = z.object({
  module: z.enum(ORCHESTRATOR_MODULES),
  reason: z.string().min(1).max(240),
  may_update_profile: z.boolean(),
});

export type UserSettings = {
  user_id: string;
  dpdp_consent_accepted: boolean;
  dpdp_consent_accepted_at: string | null;
  preferred_language: z.infer<typeof LanguageCodeSchema>;
  plan_tier: z.infer<typeof PlanTierSchema>;
  plan_updated_at: string;
};

export type CandidateProfileCore = {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  headline: string;
  summary: string;
  career_goals: string;
  target_roles: string[];
  preferred_locations: string[];
  languages_known: z.infer<typeof LanguageKnownSchema>[];
  qualifications: string[];
  updated_at: string;
};

export type CandidateEducation = z.infer<typeof EducationInputSchema> & {
  id: string;
  user_id: string;
};

export type CandidateSkill = z.infer<typeof SkillInputSchema> & {
  id: string;
  user_id: string;
};

export type CandidateExperience = z.infer<typeof ExperienceInputSchema> & {
  id: string;
  user_id: string;
};

export type CandidateProject = z.infer<typeof ProjectInputSchema> & {
  id: string;
  user_id: string;
};

export type FullCandidateProfile = {
  core: CandidateProfileCore;
  education: CandidateEducation[];
  skills: CandidateSkill[];
  experiences: CandidateExperience[];
  projects: CandidateProject[];
};

export type ProfileProposal = {
  id: string;
  user_id: string;
  conversation_id: string | null;
  message_id: string | null;
  status: "pending" | "approved" | "rejected";
  reason: string;
  proposed_changes: z.infer<typeof ProposedProfileChangesSchema>;
  created_at: string;
  resolved_at: string | null;
};

export type ChatConversation = {
  id: string;
  user_id: string;
  title: string;
  active_module: string;
  created_at: string;
  updated_at: string;
};

export type ChatMessage = {
  id: string;
  conversation_id: string;
  user_id: string;
  role: "user" | "assistant" | "system";
  module: string;
  content: string;
  metadata: Record<string, unknown>;
  created_at: string;
};


// ---------------- Phase 2: Resume Assistant ----------------
export const ResumeContentSchema = z.object({
  full_name: z.string().default(""),
  email: z.string().default(""),
  phone: z.string().default(""),
  location: z.string().default(""),
  headline: z.string().default(""),
  summary: z.string().default(""),
  skills: z.array(z.string()).default([]),
  education: z
    .array(
      z.object({
        degree: z.string(),
        field_of_study: z.string().default(""),
        institution: z.string(),
        year: z.string().default(""),
        grade: z.string().default(""),
      })
    )
    .default([]),
  experiences: z
    .array(
      z.object({
        kind: z.string().default("internship"),
        title: z.string(),
        organization: z.string(),
        duration: z.string().default(""),
        bullets: z.array(z.string()).default([]),
      })
    )
    .default([]),
  projects: z
    .array(
      z.object({
        title: z.string(),
        tech_stack: z.array(z.string()).default([]),
        bullets: z.array(z.string()).default([]),
      })
    )
    .default([]),
  certifications: z.array(z.string()).default([]),
  languages: z.array(z.string()).default([]),
});

export const ResumeParsedOutputSchema = z.object({
  extracted_text: z.string(),
  resume_content: ResumeContentSchema,
  profile_proposal: ProposedProfileChangesSchema,
});

export const ResumeAtsFeedbackSchema = z.object({
  ats_score: z.number().min(0).max(100),
  summary_verdict: z.string(),
  formatting_issues: z.array(z.string()),
  weak_lines_rewritten: z.array(
    z.object({
      original: z.string(),
      improved: z.string(),
      why: z.string(),
    })
  ),
  missing_keywords_or_skills: z.array(z.string()),
  recommended_improvements: z.array(z.string()),
  matching_skills: z.array(z.string()).optional(),
  missing_required_skills: z.array(z.string()).optional(),
  missing_preferred_skills: z.array(z.string()).optional(),
  experience_gaps: z.array(z.string()).optional(),
  keyword_coverage_percent: z.number().min(0).max(100).optional(),
  analyzed_job_description_excerpt: z.string().optional(),
  analyzed_resume_title: z.string().optional(),
  analyzed_at: z.string().optional(),
});

export type ResumeContent = z.infer<typeof ResumeContentSchema>;
export type ResumeAtsFeedback = z.infer<typeof ResumeAtsFeedbackSchema>;

export type ResumeRecord = {
  id: string;
  user_id: string;
  title: string;
  role_target: string;
  is_master: boolean;
  content: ResumeContent;
  raw_extracted_text: string;
  source_file_name: string;
  source_file_mime: string;
  ats_score: number | null;
  ats_feedback: ResumeAtsFeedback | null;
  created_at: string;
  updated_at: string;
};

// ---------------- Phase 3: Interview Coach ----------------
export const InterviewTurnEvalSchema = z.object({
  clarity_score: z.number().min(1).max(10),
  relevance_score: z.number().min(1).max(10),
  structure_score: z.number().min(1).max(10),
  weak_flags: z.array(z.string()),
  feedback: z.string(),
  better_structure: z.string(),
  follow_up_question: z.string(),
});

export const InterviewFinalReportSchema = z.object({
  overall_score: z.number().min(0).max(100),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  action_items: z.array(z.string()),
  honest_summary: z.string(),
});

export type InterviewSession = {
  id: string;
  user_id: string;
  mode: "hr" | "technical" | "mixed";
  target_role: string;
  job_description: string;
  status: "in_progress" | "completed";
  overall_score: number | null;
  summary_report: z.infer<typeof InterviewFinalReportSchema> | null;
  created_at: string;
  completed_at: string | null;
};

export type InterviewTurn = {
  id: string;
  session_id: string;
  turn_number: number;
  question: string;
  answer: string;
  wpm_estimate: number | null;
  filler_count: number | null;
  clarity_score: number | null;
  relevance_score: number | null;
  structure_score: number | null;
  weak_flags: string[];
  feedback: string;
  better_structure: string;
  follow_up_question: string;
  created_at: string;
};

// ---------------- Phase 4: Career Coach & Skill Assessment ----------------
export const CareerRoadmapOutputSchema = z.object({
  target_role: z.string(),
  current_gaps: z.array(z.string()),
  steps: z.array(
    z.object({
      title: z.string(),
      duration: z.string(),
      skills: z.array(z.string()),
      resources: z.array(z.string()),
      completed: z.boolean().default(false),
    })
  ),
  industry_expectations: z.string(),
  progression_notes: z.string(),
});

export const AssessmentGeneratedSchema = z.object({
  topic: z.string(),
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
    .max(8),
});

export const AssessmentEvaluationSchema = z.object({
  score: z.number().min(0),
  max_score: z.number().min(1),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  improvement_areas: z.array(z.string()),
  question_feedback: z.array(
    z.object({
      id: z.string(),
      correct_or_strong: z.boolean(),
      explanation: z.string(),
    })
  ),
});

// ---------------- Phase 5: Job Finder & Experience Builder ----------------
export const JobInputSchema = z.object({
  kind: z.enum(["job", "internship", "apprenticeship", "assignment"]).default("job"),
  title: z.string().trim().min(2).max(160),
  company: z.string().trim().min(2).max(160),
  location: z.string().trim().max(140).default("Chennai, Tamil Nadu"),
  is_remote: z.boolean().default(false),
  fresher_friendly: z.boolean().default(true),
  min_qualification: z.string().trim().max(180).default(""),
  required_skills: z.array(z.string().trim().min(1).max(80)).default([]),
  preferred_skills: z.array(z.string().trim().min(1).max(80)).default([]),
  stipend_or_ctc: z.string().trim().max(100).default(""),
  description: z.string().trim().max(MAX_TEXT_INPUT_CHARS).default(""),
  apply_url: z.string().trim().max(300).default(""),
});

export const JobMatchExplanationSchema = z.object({
  match_summary: z.string(),
  eligibility_met: z.array(z.string()),
  eligibility_missed: z.array(z.string()),
  missing_skills: z.array(z.string()),
  alternative_careers: z.array(z.string()),
  tailored_cover_note: z.string(),
});

export const ExperienceRecommendationSchema = z.object({
  projects: z
    .array(
      z.object({
        title: z.string(),
        goal_alignment: z.string(),
        skill_level: z.enum(["beginner", "intermediate", "advanced"]),
        criteria: z.array(z.string()).min(2),
        documentation_outline: z.string(),
      })
    )
    .min(2)
    .max(4),
});

export const ExperienceEvalSchema = z.object({
  passed_criteria: z.array(z.string()),
  missing_criteria: z.array(z.string()),
  honest_feedback: z.string(),
  polished_documentation: z.string(),
  ready_for_portfolio: z.boolean(),
});

// ---------------- Phase 6: Communication Coach & Profile Assistant ----------------
export const CommunicationFeedbackSchema = z.object({
  feedback: z.string(),
  improved_sentences: z.array(
    z.object({
      original: z.string(),
      improved: z.string(),
      reason: z.string(),
    })
  ),
  vocabulary_tips: z.array(z.string()),
  next_prompt: z.string(),
});

export const ProfessionalBioSuggestionsSchema = z.object({
  headlines: z.array(z.string()).min(2).max(4),
  summaries: z.array(z.string()).min(2).max(3),
  notes: z.string(),
});

export type JobRecord = z.infer<typeof JobInputSchema> & {
  id: string;
  user_id: string | null;
  source: "manual" | "csv" | "curated" | "partner_feed";
  created_at: string;
};
