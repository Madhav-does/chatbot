export const APP_NAME = "Candidate AI";
export const APP_TAGLINE = "Your personal career manager for India";

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_TEXT_INPUT_CHARS = 12_000;
export const MAX_CHAT_MESSAGE_CHARS = 4_000;

export const ALLOWED_RESUME_EXTENSIONS = [
  "pdf",
  "docx",
  "jpg",
  "jpeg",
  "png",
  "txt",
] as const;

export function validateResumeFilePrecheck(file: {
  name: string;
  size: number;
}): { ok: true } | { ok: false; error: string } {
  if (file.size <= 0) {
    return {
      ok: false,
      error: "This file appears to be empty. Please choose a resume file with content.",
    };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: "File exceeds the 5 MB limit. Please compress or choose a smaller file.",
    };
  }
  const parts = file.name.toLowerCase().split(".");
  const ext = parts.length > 1 ? parts[parts.length - 1] : "";
  if (ext === "doc") {
    return {
      ok: false,
      error:
        "Old .DOC files cannot be read directly. Please save your resume as .DOCX or .PDF and upload again.",
    };
  }
  if (!ALLOWED_RESUME_EXTENSIONS.includes(ext as (typeof ALLOWED_RESUME_EXTENSIONS)[number])) {
    return {
      ok: false,
      error:
        "Unsupported file format. Please upload PDF, DOCX, JPG, JPEG, PNG, or TXT.",
    };
  }
  return { ok: true };
}

export const GUEST_DAILY_AI_MESSAGES = 12;
export const FREE_DAILY_AI_MESSAGES = 30;
export const PRO_DAILY_AI_MESSAGES = 300;

export const STORAGE_BUCKET = "candidate-files";

export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English", hint: "Clear, plain English" },
  { code: "ta", label: "தமிழ் (Tamil)", hint: "Tamil script" },
  { code: "tanglish", label: "Tanglish (Tamil in English letters)", hint: "Natural Tamil + English in Roman letters" },
  { code: "hi", label: "हिन्दी (Hindi)", hint: "Hindi script" },
  { code: "hinglish", label: "Hinglish (Hindi in English letters)", hint: "Natural Hindi + English in Roman letters" },
  { code: "te", label: "తెలుగు (Telugu)", hint: "Telugu script" },
  { code: "tenglish", label: "Tenglish (Telugu in English letters)", hint: "Natural Telugu + English in Roman letters" },
] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]["code"];

export const ORCHESTRATOR_MODULES = [
  "profile",
  "resume",
  "jobs",
  "career",
  "interview",
  "communication",
  "assessment",
  "experience",
  "general",
] as const;

export type OrchestratorModule = (typeof ORCHESTRATOR_MODULES)[number];

export const MODULE_METADATA: Record<
  OrchestratorModule,
  { label: string; description: string; phaseReady: boolean }
> = {
  profile: {
    label: "Candidate Profile",
    description: "Updates and organizes your master career record & professional bio",
    phaseReady: true,
  },
  general: {
    label: "Career Manager",
    description: "Guides you across your job search and profile",
    phaseReady: true,
  },
  resume: {
    label: "Resume Assistant",
    description: "Resume upload parsing, ATS checks, JD match, versions, and PDF/DOCX exports",
    phaseReady: true,
  },
  jobs: {
    label: "Job Finder",
    description: "Fresher roles, eligibility checks, side-by-side compare, and applications",
    phaseReady: true,
  },
  career: {
    label: "Career Coach",
    description: "Career paths, skill gaps, and personalised learning roadmaps",
    phaseReady: true,
  },
  interview: {
    label: "Interview Coach",
    description: "Mock HR/tech interviews, scoring, reports, and speech pace estimates",
    phaseReady: true,
  },
  communication: {
    label: "Communication Coach",
    description: "Spoken English practice, workplace role-plays, and multilingual feedback",
    phaseReady: true,
  },
  assessment: {
    label: "Skill Assessment",
    description: "Personalised tests, skill reports, and practice verification records",
    phaseReady: true,
  },
  experience: {
    label: "Experience Builder",
    description: "Starter projects, assignments, evaluation, and portfolio tracking",
    phaseReady: true,
  },
};

export const QUICK_ACTION_CHIPS = [
  {
    label: "I'm still studying.",
    prompt: "I'm still studying right now and figuring out my options. Help me explore what fits me.",
  },
  {
    label: "I've completed school or college.",
    prompt: "I've completed school or college and I'm figuring out my next step.",
  },
  {
    label: "I'm looking for a job.",
    prompt: "I'm looking for a job and would like help finding what fits me and preparing.",
  },
  {
    label: "I'm exploring career options.",
    prompt: "I'm exploring different career options and want to understand what might suit me.",
  },
  {
    label: "I'm not sure yet.",
    prompt: "I'm not sure what career path to pursue yet. Can you help me explore step by step?",
  },
] as const;
