import { describe, expect, it } from "vitest";
import { z } from "zod";
import { sanitizeJsonSchemaForGemini } from "@/lib/ai/provider";
import {
  AI_BEHAVIOUR_RULES,
  buildCareerRoadmapPrompt,
  buildModuleSystemPrompt,
  buildOrchestratorRouterPrompt,
} from "@/lib/ai/prompts";
import { validateResumeFilePrecheck } from "@/lib/constants";
import { calculateProfileCompletion } from "@/lib/profile/completion";
import { sanitizeProposedProfileChanges } from "@/lib/profile/service";
import { ROLE_AND_INTERVIEW_BANK, searchCareerBank } from "@/lib/knowledge/career-bank";
import { generateResumePdf } from "@/lib/resumes/export";
import {
  FullCandidateProfile,
  ProposedProfileChangesSchema,
  ResumeParsedOutputSchema,
} from "@/lib/types/domain";

function makeProfile(overrides?: Partial<FullCandidateProfile>): FullCandidateProfile {
  return {
    core: {
      id: "c1",
      user_id: "u1",
      full_name: "",
      email: "",
      phone: "",
      city: "",
      state: "",
      headline: "",
      summary: "",
      career_goals: "",
      target_roles: [],
      preferred_locations: [],
      languages_known: [],
      qualifications: [],
      updated_at: "2026-12-16T00:00:00.000Z",
    },
    education: [],
    skills: [],
    experiences: [],
    projects: [],
    ...overrides,
  };
}

describe("Beta Readiness Upgrades", () => {
  it("strips schema constraints that overload Gemini state compiler while keeping structural properties", () => {
    const raw = z.toJSONSchema(ResumeParsedOutputSchema) as Record<string, unknown>;
    const sanitized = sanitizeJsonSchemaForGemini(raw) as Record<string, unknown>;

    const serialized = JSON.stringify(sanitized);
    expect(serialized).not.toContain('"$schema"');
    expect(serialized).not.toContain('"maxItems"');
    expect(serialized).not.toContain('"maxLength"');
    expect(serialized).toContain("resume_content");
    expect(serialized).toContain("profile_proposal");
  });

  it("removes hardcoded Tamil Nadu / fresher assumptions from system prompts unless supplied in profile", () => {
    const emptySnapshot = "Full Name: not provided\nEducation: none";
    const generalPrompt = buildModuleSystemPrompt({
      module: "general",
      language: "en",
      profileSnapshot: emptySnapshot,
    });
    const routerPrompt = buildOrchestratorRouterPrompt(emptySnapshot);
    const roadmapPrompt = buildCareerRoadmapPrompt("en");

    // Notice AI_BEHAVIOUR_RULES mentions "do NOT mention Tamil Nadu" as a prohibition;
    // verify the module/router/roadmap templates don't instruct a Tamil Nadu fresher persona.
    expect(generalPrompt).toContain("Class 11–12");
    expect(generalPrompt).toContain("do NOT mention any state, city, or region unless the user shared it");
    expect(routerPrompt).not.toContain("Tamil Nadu");
    expect(roadmapPrompt).not.toContain("Tamil Nadu");
    expect(AI_BEHAVIOUR_RULES).toContain("don't have that information");
    expect(AI_BEHAVIOUR_RULES).toContain("Precision & Evidence-First Responses");
    expect(generalPrompt).toContain("RESPONSE STYLE EXAMPLES");
  });

  it("validates resume files on the client precheck cleanly across valid and invalid formats", () => {
    expect(validateResumeFilePrecheck({ name: "resume.pdf", size: 2048 }).ok).toBe(true);
    expect(validateResumeFilePrecheck({ name: "cv.docx", size: 2048 }).ok).toBe(true);
    expect(validateResumeFilePrecheck({ name: "scan.JPG", size: 2048 }).ok).toBe(true);
    expect(validateResumeFilePrecheck({ name: "scan.png", size: 2048 }).ok).toBe(true);
    expect(validateResumeFilePrecheck({ name: "notes.txt", size: 120 }).ok).toBe(true);

    const emptyRes = validateResumeFilePrecheck({ name: "empty.txt", size: 0 });
    expect(emptyRes.ok).toBe(false);

    const oldDoc = validateResumeFilePrecheck({ name: "legacy.doc", size: 4096 });
    expect(oldDoc.ok).toBe(false);
    if (!oldDoc.ok) expect(oldDoc.error).toContain(".DOCX or .PDF");

    const huge = validateResumeFilePrecheck({
      name: "huge.pdf",
      size: 6 * 1024 * 1024,
    });
    expect(huge.ok).toBe(false);
    if (!huge.ok) expect(huge.error).toContain("5 MB");
  });

  it("computes accurate profile strength percentage from real sections only", () => {
    const empty = makeProfile();
    expect(calculateProfileCompletion(empty, 0).percent).toBe(0);
    expect(calculateProfileCompletion(empty, 0).missingSections).toHaveLength(5);

    const partial = makeProfile({
      core: {
        ...empty.core,
        full_name: "Ananya S",
        career_goals: "Explore data analytics",
      },
      education: [
        {
          id: "e1",
          user_id: "u1",
          degree: "Class 12",
          field_of_study: "Commerce",
          institution: "ABC School",
          location: "",
          start_year: "2025",
          end_year: "2026",
          is_current: true,
          grade_or_cgpa: "",
        },
      ],
      skills: [
        {
          id: "s1",
          user_id: "u1",
          name: "Excel",
          category: "tool",
          proficiency: "beginner",
          source: "user",
        },
      ],
    });
    const partialCompletion = calculateProfileCompletion(partial, 1);
    expect(partialCompletion.percent).toBe(80);
    expect(partialCompletion.missingSections.map((s) => s.key)).toEqual(["projects"]);
  });

  it("generates PDF safely even when candidate name contains non-WinAnsi Unicode characters", async () => {
    const pdfBytes = await generateResumePdf("Resume", {
      full_name: "காவ்யா R ★",
      email: "kavya@example.com",
      phone: "",
      location: "",
      headline: "Student",
      summary: "Learning web development.",
      skills: ["HTML", "CSS"],
      education: [],
      experiences: [],
      projects: [],
      certifications: [],
      languages: ["Tamil", "English"],
    });
    expect(pdfBytes.length).toBeGreaterThan(200);
  });

  it("accepts every type of resume including long date strings, many skills, capital kinds, and oversized bullets", () => {
    const clean = sanitizeProposedProfileChanges({
      profile: {
        full_name: "Arjun Subramanian",
        phone: "+91 9876543210 / +91 9876543211 (Home)",
      },
      add_education: [
        {
          degree: "B.E. Computer Science and Engineering",
          institution: "Anna University",
          start_year: "",
          end_year: "Aug 2022 - May 2026 (Expected)",
          is_current: false,
          grade_or_cgpa: "CGPA: 8.85/10 (First Class with Distinction)",
        },
        {
          degree: "",
          institution: "",
          end_year: "2020",
        },
      ],
      add_skills: Array.from({ length: 30 }, (_, i) => ({ name: `Skill ${i + 1}` })),
      add_experiences: [
        {
          kind: "Internship",
          title: "SWE Intern",
          organization: "Zoho Corp",
          start_date: "May 2025 - July 2025 (3 months)",
          highlights: ["", "A".repeat(1200)],
        },
      ],
    });

    expect(ProposedProfileChangesSchema.safeParse(clean).success).toBe(true);
    expect(clean.add_education).toHaveLength(1);
    expect(clean.add_education?.[0]?.end_year).toBe("Aug 2022 - May 2026 (Expected)");
    expect(clean.add_experiences?.[0]?.kind).toBe("internship");
    expect(clean.add_experiences?.[0]?.highlights[0]).toHaveLength(1000);
    expect(clean.add_skills).toHaveLength(30);
  });

  it("provides structured role requirements, company rounds, and interview questions across diverse fields", () => {
    expect(ROLE_AND_INTERVIEW_BANK.length).toBeGreaterThanOrEqual(14);
    const dataRoles = searchCareerBank("Power BI SQL data analyst", 2);
    expect(dataRoles[0]?.id).toBe("data-analyst");
    expect(dataRoles[0]?.mustHaveSkills.length).toBeGreaterThan(2);
    expect(dataRoles[0]?.interviewQuestions.length).toBeGreaterThanOrEqual(3);

    const commerceRoles = searchCareerBank("B.Com Tally accounting GST", 2);
    expect(commerceRoles[0]?.id).toBe("finance-accounting");

    const coreRoles = searchCareerBank("mechanical CAD embedded", 2);
    expect(coreRoles[0]?.id).toBe("core-engineering");
  });
});
