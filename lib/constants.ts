export const APP_NAME = "Candidate AI";
export const APP_TAGLINE = "Your personal career manager for India";

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_TEXT_INPUT_CHARS = 12_000;
export const MAX_CHAT_MESSAGE_CHARS = 4_000;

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
    label: "Improve my resume",
    prompt: "Help me review and improve my resume based on my profile.",
  },
  {
    label: "Find jobs",
    prompt: "What fresher jobs or internships fit my profile right now, and what details do you need from me?",
  },
  {
    label: "Mock interview",
    prompt: "Start a short mock interview with me based on my background. Ask one question at a time.",
  },
  {
    label: "What should I learn?",
    prompt: "Look at my current skills and goals and tell me what I should learn next.",
  },
] as const;
