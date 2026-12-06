import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { generateResumeDocx, generateResumePdf } from "@/lib/resumes/export";
import { estimateSpeechMetrics } from "@/lib/speech/metrics";
import { parseJobsCsv, scoreJobAgainstProfile } from "@/lib/jobs/source";
import type { FullCandidateProfile, JobRecord } from "@/lib/types/domain";

describe("All Phases Unit & Security Tests", () => {
  it("generates valid PDF and DOCX resume binaries", async () => {
    const sampleContent = {
      full_name: "Arun Kumar",
      email: "arun@example.com",
      phone: "+919876543210",
      location: "Coimbatore, Tamil Nadu",
      headline: "B.E. CSE Fresher | Python & SQL",
      summary: "Built academic database projects using Python and SQL.",
      skills: ["Python", "SQL", "Git"],
      education: [
        {
          degree: "B.E.",
          field_of_study: "Computer Science",
          institution: "PSG Tech",
          year: "2026",
          grade: "8.4 CGPA",
        },
      ],
      experiences: [
        {
          kind: "internship",
          title: "Backend Intern",
          organization: "Local SaaS Co",
          duration: "May 2025 - Jul 2025",
          bullets: ["Wrote SQL queries for weekly sales reports."],
        },
      ],
      projects: [
        {
          title: "Bus Route Finder",
          tech_stack: ["Python", "SQLite"],
          bullets: ["Indexed local bus timings for quick search."],
        },
      ],
      certifications: [],
      languages: ["Tamil", "English"],
    };

    const pdfBytes = await generateResumePdf("Master Resume", sampleContent);
    expect(Buffer.from(pdfBytes).subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const docxBuffer = await generateResumeDocx("Master Resume", sampleContent);
    expect(docxBuffer.subarray(0, 2).toString("ascii")).toBe("PK");
  });

  it("estimates speaking WPM and filler word counts", () => {
    const metrics = estimateSpeechMetrics(
      "Um I am basically a computer science fresher and actually I like Python",
      30
    );
    expect(metrics.wordCount).toBe(13);
    expect(metrics.wpmEstimate).toBe(26);
    expect(metrics.fillerCount).toBe(4); // um, basically, actually, like
  });

  it("parses CSV job feeds and scores skill overlap against profile", () => {
    const csv = [
      "kind,title,company,location,is_remote,min_qualification,required_skills,stipend_or_ctc,description",
      "job,Junior Python Dev,Chennai Co,Chennai,false,B.E. CSE,Python|SQL|Docker,4 LPA,Build APIs",
    ].join("\n");

    const parsed = parseJobsCsv(csv);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].required_skills).toEqual(["Python", "SQL", "Docker"]);

    const mockProfile: FullCandidateProfile = {
      core: {
        id: "1",
        user_id: "u1",
        full_name: "Arun",
        email: "",
        phone: "",
        city: "Chennai",
        state: "Tamil Nadu",
        headline: "",
        summary: "",
        career_goals: "",
        target_roles: [],
        preferred_locations: [],
        languages_known: [],
        qualifications: [],
        updated_at: "",
      },
      education: [],
      skills: [
        { id: "s1", user_id: "u1", name: "Python", category: "technical", proficiency: "intermediate", source: "user" },
        { id: "s2", user_id: "u1", name: "SQL", category: "technical", proficiency: "beginner", source: "user" },
      ],
      experiences: [],
      projects: [],
    };

    const job: JobRecord = {
      ...parsed[0],
      id: "j1",
      user_id: "u1",
      source: "csv",
      created_at: "",
    };

    const match = scoreJobAgainstProfile(job, mockProfile);
    expect(match.matchedSkills).toEqual(["Python", "SQL"]);
    expect(match.missingSkills).toEqual(["Docker"]);
    expect(match.matchPercent).toBe(67);
  });

  it("never exposes server secrets or dangerouslySetInnerHTML in browser components", () => {
    const root = process.cwd();
    const dirsToScan = ["app", "components"];

    function walk(dir: string): string[] {
      const files: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...walk(full));
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
      }
      return files;
    }

    for (const file of dirsToScan.flatMap((d) => walk(path.join(root, d)))) {
      const text = fs.readFileSync(file, "utf8");
      expect(text).not.toContain("dangerouslySetInnerHTML");
      const isApiRoute = file.includes(`${path.sep}api${path.sep}`);
      if (!isApiRoute) {
        expect(text).not.toContain("GEMINI_API_KEY");
        expect(text).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
        expect(text).not.toContain("RAZORPAY_KEY_SECRET");
      }
    }
  });
});
