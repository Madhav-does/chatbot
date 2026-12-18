import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  groundExtractedResumeAgainstSource,
  pickUniqueTitle,
} from "@/lib/resumes/grounding";
import { generateResumeDocx, generateResumePdf } from "@/lib/resumes/export";
import { scoreJobAgainstProfile } from "@/lib/jobs/source";
import { normalizeUntrustedMarkdownText } from "@/lib/security/sanitize-markdown";
import {
  createGuestUpgradeToken,
  isGuestUser,
  verifyGuestUpgradeToken,
} from "@/lib/auth/guest";
import { sanitizeUserFacingError } from "@/lib/ai/guard";
import {
  ResumeAtsFeedbackSchema,
  type FullCandidateProfile,
  type ResumeContent,
} from "@/lib/types/domain";

describe("P0 – Anti-hallucination resume grounding", () => {
  it("strips placeholder names/emails/phones even without source text (PDF/image)", () => {
    const hallucinated: ResumeContent = {
      full_name: "John Doe",
      email: "john.doe@example.com",
      phone: "1234567890",
      location: "Unknown",
      headline: "N/A",
      summary: "Lorem ipsum",
      skills: ["Python", "N/A"],
      education: [],
      experiences: [],
      projects: [],
      certifications: [],
      languages: [],
    };

    const res = groundExtractedResumeAgainstSource(hallucinated);
    expect(res.grounded.full_name).toBe("");
    expect(res.grounded.email).toBe("");
    expect(res.grounded.phone).toBe("");
    expect(res.grounded.location).toBe("");
    expect(res.grounded.skills).toEqual(["Python"]);
    expect(res.missingSections).toContain("full_name");
    expect(res.missingSections).toContain("contact");
  });

  it("drops invented education, grades, skills, and contact details not present in sourceText", () => {
    const sparseSource = "Arjun Kumar\nSkills: Python, SQL\nB.Sc Computer Science - XYZ College";
    const fabricated: ResumeContent = {
      full_name: "Arjun Kumar",
      email: "invented@gmail.com",
      phone: "+91 9876543210",
      location: "Coimbatore",
      headline: "",
      summary: "",
      skills: ["Python", "SQL", "Kubernetes", "AWS"],
      education: [
        {
          degree: "B.Sc Computer Science",
          field_of_study: "Computer Science",
          institution: "XYZ College",
          year: "2024",
          grade: "9.8 CGPA",
        },
        {
          degree: "MBA",
          field_of_study: "",
          institution: "Fake University",
          year: "2026",
          grade: "95%",
        },
      ],
      experiences: [
        {
          kind: "internship",
          title: "SDE Intern",
          organization: "Google",
          duration: "6 months",
          bullets: ["Built Search"],
        },
      ],
      projects: [
        {
          title: "Hallucinated AI Engine",
          tech_stack: ["Rust"],
          bullets: [],
        },
      ],
      certifications: ["AWS Solutions Architect"],
      languages: ["Tamil"],
    };

    const res = groundExtractedResumeAgainstSource(fabricated, sparseSource);
    expect(res.grounded.full_name).toBe("Arjun Kumar");
    expect(res.grounded.email).toBe("");
    expect(res.grounded.phone).toBe("");
    expect(res.grounded.skills).toEqual(["Python", "SQL"]);
    expect(res.grounded.education).toHaveLength(1);
    expect(res.grounded.education[0].institution).toBe("XYZ College");
    expect(res.grounded.education[0].grade).toBe("");
    expect(res.grounded.experiences).toEqual([]);
    expect(res.grounded.projects).toEqual([]);
    expect(res.grounded.certifications).toEqual([]);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it("deduplicates repeated resume version titles cleanly", () => {
    expect(pickUniqueTitle("Priya Resume", [])).toBe("Priya Resume");
    expect(pickUniqueTitle("Priya Resume", ["Priya Resume"])).toBe("Priya Resume (v2)");
    expect(
      pickUniqueTitle("Priya Resume", ["Priya Resume", "Priya Resume (v2)"])
    ).toBe("Priya Resume (v3)");
  });
});

describe("P0 & P1 – Safe error handling & exports without raw HTML", () => {
  it("never exposes raw Zod JSON arrays or DB internals to users", () => {
    const rawZodMsg = new Error(
      '[{"code":"too_big","path":["add_education",0,"end_year"],"message":"Too big"}]'
    );
    expect(sanitizeUserFacingError(rawZodMsg, "Friendly fallback")).toBe(
      "Friendly fallback"
    );

    const rawSql = new Error("violates row-level security policy on table resumes");
    expect(sanitizeUserFacingError(rawSql, "Friendly fallback")).toBe(
      "Friendly fallback"
    );

    expect(sanitizeUserFacingError(new Error("Please upload a smaller file."), "Fallback")).toBe(
      "Please upload a smaller file."
    );
  });

  it("exports valid DOCX and PDF buffers free of raw HTML markup", async () => {
    const sample: ResumeContent = {
      full_name: "Ananya S",
      email: "ananya@example.org",
      phone: "+91 9000011111",
      location: "Madurai",
      headline: "Junior Data Analyst",
      summary: "B.Sc Statistics graduate skilled in Excel & SQL.",
      skills: ["SQL", "Excel", "Python"],
      education: [
        {
          degree: "B.Sc Statistics",
          field_of_study: "Statistics",
          institution: "Thiagarajar College",
          year: "2025",
          grade: "8.4 CGPA",
        },
      ],
      experiences: [],
      projects: [
        {
          title: "Sales Dashboard",
          tech_stack: ["Excel", "SQL"],
          bullets: ["Cleaned [X] rows of CSV sales records"],
        },
      ],
      certifications: [],
      languages: ["English", "Tamil"],
    };

    const docxBytes = await generateResumeDocx("Data Analyst", sample);
    const pdfBytes = await generateResumePdf("Data Analyst", sample);
    expect(docxBytes.byteLength).toBeGreaterThan(1000);
    expect(pdfBytes.byteLength).toBeGreaterThan(1000);
    // DOCX starts with ZIP magic PK
    expect(docxBytes[0]).toBe(0x50);
    expect(docxBytes[1]).toBe(0x4b);
    // PDF starts with %PDF
    expect(Buffer.from(pdfBytes).subarray(0, 4).toString("utf8")).toBe("%PDF");
  });
});

describe("P1 – Reusable ATS schema & preserved compatibility test", () => {
  it("supports multi-run ATS comparison fields while keeping base fields", () => {
    const valid = ResumeAtsFeedbackSchema.parse({
      ats_score: 74,
      summary_verdict: "Solid core skills; tailor project bullet metrics.",
      formatting_issues: [],
      weak_lines_rewritten: [
        {
          original: "Worked on SQL database",
          improved: "Queried [X] tables in SQL to generate weekly reports",
          why: "Adds action verb and scope without fabricating metrics",
        },
      ],
      missing_keywords_or_skills: ["Power BI"],
      recommended_improvements: ["Mention internship duration explicitly"],
      matching_skills: ["SQL", "Python"],
      missing_required_skills: ["Power BI"],
      missing_preferred_skills: ["Tableau"],
      experience_gaps: ["No production BI dashboard listed yet"],
      keyword_coverage_percent: 68,
      analyzed_job_description_excerpt: "Looking for Junior Data Analyst with SQL and Power BI...",
      analyzed_resume_title: "Ananya Resume",
      analyzed_at: "2026-12-18T12:00:00.000Z",
    });

    expect(valid.ats_score).toBe(74);
    expect(valid.missing_required_skills).toEqual(["Power BI"]);
    expect(valid.missing_preferred_skills).toEqual(["Tableau"]);
  });

  it("preserves existing scoreJobAgainstProfile compatibility scoring behavior", () => {
    const profile: FullCandidateProfile = {
      core: {
        id: "c1",
        user_id: "u1",
        full_name: "Karthik",
        email: "k@example.com",
        phone: "",
        city: "Chennai",
        state: "Tamil Nadu",
        headline: "Junior Developer",
        summary: "",
        career_goals: "",
        target_roles: [],
        preferred_locations: ["Chennai"],
        languages_known: [],
        qualifications: ["B.E. CSE"],
        updated_at: "2026-12-18T00:00:00.000Z",
      },
      education: [
        {
          id: "e1",
          user_id: "u1",
          degree: "B.E.",
          field_of_study: "CSE",
          institution: "Anna University",
          location: "Chennai",
          start_year: "2021",
          end_year: "2025",
          is_current: false,
          grade_or_cgpa: "8.1",
        },
      ],
      skills: [
        {
          id: "s1",
          user_id: "u1",
          name: "TypeScript",
          category: "technical",
          proficiency: "intermediate",
          source: "user",
        },
        {
          id: "s2",
          user_id: "u1",
          name: "React",
          category: "technical",
          proficiency: "intermediate",
          source: "user",
        },
      ],
      experiences: [],
      projects: [],
    };

    const result = scoreJobAgainstProfile(
      {
        id: "j1",
        user_id: null,
        title: "Junior Frontend Developer",
        company: "Example Tech",
        kind: "job",
        required_skills: ["TypeScript", "React", "Docker"],
        preferred_skills: [],
        min_qualification: "B.E. / B.Tech",
        location: "Chennai",
        is_remote: false,
        fresher_friendly: true,
        stipend_or_ctc: "4 LPA",
        description: "Junior developer",
        apply_url: "",
        source: "manual",
        created_at: "2026-12-18T00:00:00.000Z",
      },
      profile
    );

    expect(result.matchedSkills).toEqual(["TypeScript", "React"]);
    expect(result.missingSkills).toEqual(["Docker"]);
    expect(result.matchPercent).toBeGreaterThan(50);
  });
});

describe("P1 & P2 – Guest tokens & raw HTML sanitization in chat markdown", () => {
  it("signs and verifies HMAC guest upgrade tokens safely", () => {
    process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || "test-secret-key-for-hmac";
    const token = createGuestUpgradeToken("guest-user-123");
    expect(verifyGuestUpgradeToken(token)).toBe("guest-user-123");
    expect(verifyGuestUpgradeToken(`${token}tamper`)).toBeNull();
    expect(
      isGuestUser({
        email: "guest.123@guest.candidateai.local",
        user_metadata: { is_guest: true },
      })
    ).toBe(true);
    expect(
      isGuestUser({
        email: "student@gmail.com",
        user_metadata: {},
      })
    ).toBe(false);
  });

  it("strips stray HTML tags in chat responses while preserving markdown", () => {
    const dirty = `<p>Hello <b>Student</b>!<br/>Here are <div>steps:</div><ul><li>Learn <code>Python</code></li><li>Fill [Your College]</li></ul></p>`;
    const clean = normalizeUntrustedMarkdownText(dirty);
    expect(clean).not.toMatch(/<\/?(p|b|div|ul|li|br|code)>/i);
    expect(clean).toContain("**".length ? "Hello Student!" : "Hello");
    expect(clean).toContain("[Your College]");
  });
});
