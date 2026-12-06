"use client";

import { useRef, useState } from "react";
import {
  Award,
  CheckSquare,
  Compass,
  Mic,
  MicOff,
  Play,
  Square,
  Volume2,
} from "lucide-react";
import {
  MAX_TEXT_INPUT_CHARS,
  SUPPORTED_LANGUAGES,
  type LanguageCode,
} from "@/lib/constants";
import { estimateSpeechMetrics } from "@/lib/speech/metrics";
import type { InterviewSession, InterviewTurn } from "@/lib/types/domain";

type SpeechRecognitionEventLike = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

type CareerRoadmap = {
  id: string;
  target_role: string;
  current_gaps: string[];
  steps: Array<{
    title: string;
    duration: string;
    skills: string[];
    resources: string[];
    completed: boolean;
  }>;
  industry_expectations: string;
  progression_notes: string;
};

type SkillAssessment = {
  id: string;
  category: string;
  topic: string;
  difficulty: string;
  status: string;
  questions: Array<{
    id: string;
    question: string;
    type: "mcq" | "short_answer";
    options: string[];
  }>;
  score: number | null;
  max_score: number | null;
  strengths: string[];
  weaknesses: string[];
  improvement_areas: string[];
  verification_record: {
    record_id: string;
    issued_at: string;
    topic: string;
    score: number;
    max_score: number;
    disclaimer: string;
  } | null;
};

type CommSession = {
  id: string;
  scenario: string;
  language: string;
  prompt_given: string;
  user_response: string;
  improved_sentences: Array<{ original: string; improved: string; reason: string }>;
  vocabulary_tips: string[];
  feedback: string;
};

export function CoachWorkspace({
  initialRoadmaps,
  initialAssessments,
  initialCommSessions,
  preferredLanguage,
}: {
  initialRoadmaps: CareerRoadmap[];
  initialAssessments: SkillAssessment[];
  initialCommSessions: CommSession[];
  preferredLanguage: LanguageCode;
}) {
  const [tab, setTab] = useState<"interview" | "career" | "assessment" | "communication">(
    "interview"
  );

  // Interview Coach state
  const [intMode, setIntMode] = useState<"hr" | "technical" | "mixed">("mixed");
  const [intRole, setIntRole] = useState("Software Trainee");
  const [intJd, setIntJd] = useState("");
  const [activeSession, setActiveSession] = useState<InterviewSession | null>(null);
  const [sessionTurns, setSessionTurns] = useState<InterviewTurn[]>([]);
  const [intAnswer, setIntAnswer] = useState("");
  const [intLoading, setIntLoading] = useState(false);

  // Speech recognition shared state
  const [recordingFor, setRecordingFor] = useState<"interview" | "comm" | null>(null);
  const [wpmEst, setWpmEst] = useState<number | null>(null);
  const [fillerEst, setFillerEst] = useState<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechStartRef = useRef<number>(0);

  // Career Coach state
  const [roadmaps, setRoadmaps] = useState<CareerRoadmap[]>(initialRoadmaps);
  const [careerRole, setCareerRole] = useState("");
  const [careerInterests, setCareerInterests] = useState("");
  const [careerLoading, setCareerLoading] = useState(false);

  // Assessment state
  const [assessments, setAssessments] = useState<SkillAssessment[]>(initialAssessments);
  const [assCategory, setAssCategory] = useState<
    "aptitude" | "technical" | "programming" | "domain"
  >("technical");
  const [assTopic, setAssTopic] = useState("");
  const [assDiff, setAssDiff] = useState<"beginner" | "fresher" | "intermediate">("fresher");
  const [activeAssId, setActiveAssId] = useState<string | null>(
    initialAssessments[0]?.id ?? null
  );
  const [assAnswers, setAssAnswers] = useState<Record<string, string>>({});
  const [assLoading, setAssLoading] = useState(false);

  // Communication Coach state
  const [commSessions, setCommSessions] = useState<CommSession[]>(initialCommSessions);
  const [commScenario, setCommScenario] = useState<
    | "self_intro"
    | "manager"
    | "recruiter"
    | "meeting"
    | "group_discussion"
    | "salary_negotiation"
    | "workplace"
  >("self_intro");
  const [commLang, setCommLang] = useState<LanguageCode>(preferredLanguage);
  const [commPrompt, setCommPrompt] = useState(
    "Introduce yourself to a recruiter in 4-5 clear sentences: your education, core skill, and what role you want."
  );
  const [commReply, setCommReply] = useState("");
  const [commLoading, setCommLoading] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  function startSpeech(target: "interview" | "comm") {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorMsg(
        "Browser speech recognition is not supported in this browser. Please type your response or use Chrome/Edge."
      );
      return;
    }

    setErrorMsg(null);
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-IN";
    speechStartRef.current = Date.now();

    rec.onresult = (event) => {
      let full = "";
      for (let i = 0; i < event.results.length; i++) {
        full += event.results[i][0]?.transcript ?? "";
        full += " ";
      }
      const cleaned = full.trim();
      if (target === "interview") {
        setIntAnswer(cleaned);
        const elapsedSec = (Date.now() - speechStartRef.current) / 1000;
        const metrics = estimateSpeechMetrics(cleaned, elapsedSec);
        setWpmEst(metrics.wpmEstimate);
        setFillerEst(metrics.fillerCount);
      } else {
        setCommReply(cleaned);
      }
    };

    rec.onerror = () => {
      setRecordingFor(null);
    };
    rec.onend = () => {
      setRecordingFor(null);
    };

    recognitionRef.current = rec;
    rec.start();
    setRecordingFor(target);
  }

  function stopSpeech() {
    recognitionRef.current?.stop();
    setRecordingFor(null);
  }

  function speakText(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setErrorMsg("Browser text-to-speech is not available here.");
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-IN";
    window.speechSynthesis.speak(utter);
  }

  // Interview handlers
  async function handleStartInterview(e: React.FormEvent) {
    e.preventDefault();
    setIntLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/interviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: intMode,
          target_role: intRole,
          job_description: intJd,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not start mock interview.");
        return;
      }
      setActiveSession(json.session);
      setSessionTurns([json.turn]);
      setWpmEst(null);
      setFillerEst(null);
    } catch {
      setErrorMsg("Network error starting mock interview.");
    } finally {
      setIntLoading(false);
    }
  }

  async function handleSubmitInterviewAnswer(e: React.FormEvent) {
    e.preventDefault();
    const currentTurn = sessionTurns[sessionTurns.length - 1];
    if (!activeSession || !currentTurn) return;

    setIntLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/interviews/${activeSession.id}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          turn_id: currentTurn.id,
          answer: intAnswer,
          wpm_estimate: wpmEst,
          filler_count: fillerEst,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not evaluate answer.");
        return;
      }
      setSessionTurns((prev) => {
        const updated = prev.map((t) =>
          t.id === currentTurn.id ? (json.evaluatedTurn as InterviewTurn) : t
        );
        return json.nextTurn ? [...updated, json.nextTurn as InterviewTurn] : updated;
      });
      setIntAnswer("");
      setWpmEst(null);
      setFillerEst(null);
    } catch {
      setErrorMsg("Network error evaluating answer.");
    } finally {
      setIntLoading(false);
    }
  }

  async function handleFinishInterview() {
    if (!activeSession) return;
    setIntLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/interviews/${activeSession.id}/finish`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not generate report.");
        return;
      }
      setActiveSession(json.session);
      setStatusMsg("Interview finished! Your report is also saved in Reports.");
    } catch {
      setErrorMsg("Network error finishing interview.");
    } finally {
      setIntLoading(false);
    }
  }

  // Career handlers
  async function handleGenerateRoadmap(e: React.FormEvent) {
    e.preventDefault();
    setCareerLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/career", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_role: careerRole,
          interests: careerInterests,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not generate roadmap.");
        return;
      }
      setRoadmaps((prev) => [json.roadmap as CareerRoadmap, ...prev]);
      setCareerRole("");
      setCareerInterests("");
      setStatusMsg("Personalised learning roadmap generated.");
    } catch {
      setErrorMsg("Network error generating roadmap.");
    } finally {
      setCareerLoading(false);
    }
  }

  async function toggleRoadmapStep(roadmapId: string, stepIndex: number, completed: boolean) {
    const res = await fetch("/api/career", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roadmap_id: roadmapId, step_index: stepIndex, completed }),
    });
    const json = await res.json();
    if (res.ok && json.roadmap) {
      setRoadmaps((prev) =>
        prev.map((r) => (r.id === roadmapId ? (json.roadmap as CareerRoadmap) : r))
      );
    }
  }

  // Assessment handlers
  async function handleCreateAssessment(e: React.FormEvent) {
    e.preventDefault();
    setAssLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/assessments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: assCategory,
          topic: assTopic,
          difficulty: assDiff,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not create assessment.");
        return;
      }
      const created = json.assessment as SkillAssessment;
      setAssessments((prev) => [created, ...prev]);
      setActiveAssId(created.id);
      setAssAnswers({});
    } catch {
      setErrorMsg("Network error creating test.");
    } finally {
      setAssLoading(false);
    }
  }

  async function handleSubmitAssessment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAssId) return;
    setAssLoading(true);
    setErrorMsg(null);
    try {
      const activeAss = assessments.find((a) => a.id === activeAssId);
      if (!activeAss) return;
      const answers = activeAss.questions.map((q) => ({
        id: q.id,
        answer: assAnswers[q.id] ?? "",
      }));

      const res = await fetch(`/api/assessments/${activeAssId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not grade test.");
        return;
      }
      setAssessments((prev) =>
        prev.map((a) => (a.id === activeAssId ? (json.assessment as SkillAssessment) : a))
      );
      setStatusMsg("Assessment graded and practice verification record issued.");
    } catch {
      setErrorMsg("Network error grading test.");
    } finally {
      setAssLoading(false);
    }
  }

  // Communication handlers
  async function handleSubmitComm(e: React.FormEvent) {
    e.preventDefault();
    setCommLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/communication", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenario: commScenario,
          feedback_language: commLang,
          prompt_given: commPrompt,
          user_response: commReply,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not review response.");
        return;
      }
      setCommSessions((prev) => [json.session as CommSession, ...prev]);
      setCommReply("");
      if (json.next_prompt) setCommPrompt(json.next_prompt);
    } catch {
      setErrorMsg("Network error sending practice response.");
    } finally {
      setCommLoading(false);
    }
  }

  const activeAss = assessments.find((a) => a.id === activeAssId) ?? null;

  return (
    <div className="mx-auto max-w-5xl px-3 sm:px-6 py-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Career, Interview &amp; Skill Coach</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Practice interviews, build roadmaps, take profile-based tests, and improve spoken
            English.
          </p>
        </div>
      </div>

      <div
        role="tablist"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-[var(--surface-muted)] p-1"
      >
        {(
          [
            { id: "interview", label: "Mock Interview", icon: Mic },
            { id: "career", label: "Career Roadmap", icon: Compass },
            { id: "assessment", label: "Skill Tests", icon: Award },
            { id: "communication", label: "Communication", icon: Volume2 },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold ${
                tab === item.id
                  ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                  : "text-[var(--text-muted)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {statusMsg ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm font-medium"
        >
          {statusMsg}
        </div>
      ) : null}

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)] font-medium"
        >
          {errorMsg}
        </div>
      ) : null}

      {/* TAB 1: INTERVIEW COACH */}
      {tab === "interview" ? (
        <div className="space-y-4">
          {!activeSession ? (
            <form
              onSubmit={handleStartInterview}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3"
            >
              <h2 className="text-base font-semibold">Start Mock Interview</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={intMode}
                  onChange={(e) =>
                    setIntMode(e.target.value as "hr" | "technical" | "mixed")
                  }
                  aria-label="Interview type"
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                >
                  <option value="mixed">Mixed (HR + Technical)</option>
                  <option value="hr">HR / Behavioural</option>
                  <option value="technical">Technical</option>
                </select>
                <input
                  type="text"
                  required
                  value={intRole}
                  onChange={(e) => setIntRole(e.target.value)}
                  placeholder="Target role (e.g., Junior Python Developer)"
                  aria-label="Target role"
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                />
              </div>
              <textarea
                rows={3}
                value={intJd}
                onChange={(e) => setIntJd(e.target.value)}
                placeholder="Optional: Paste a Job Description to ask JD-specific questions..."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={intLoading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{intLoading ? "Preparing Question..." : "Start Session"}</span>
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div>
                  <div className="text-sm font-semibold">
                    {activeSession.target_role} ({activeSession.mode.toUpperCase()})
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    Status: {activeSession.status}
                  </div>
                </div>
                <div className="flex gap-2">
                  {activeSession.status === "in_progress" ? (
                    <button
                      type="button"
                      disabled={intLoading}
                      onClick={() => void handleFinishInterview()}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold"
                    >
                      Finish &amp; Generate Report
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSession(null);
                      setSessionTurns([]);
                    }}
                    className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs"
                  >
                    New Session
                  </button>
                </div>
              </div>

              {sessionTurns.map((t, idx) => {
                const isCurrent =
                  idx === sessionTurns.length - 1 &&
                  activeSession.status === "in_progress" &&
                  !t.answer;

                return (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3 text-xs"
                  >
                    <div className="font-semibold text-sm">
                      Question {t.turn_number}: {t.question}
                    </div>

                    {t.answer ? (
                      <div className="space-y-2">
                        <div className="rounded-xl bg-[var(--surface-muted)] p-3">
                          <div className="font-semibold mb-1">Your Answer:</div>
                          <p className="whitespace-pre-wrap">{t.answer}</p>
                          {t.wpm_estimate !== null ? (
                            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                              Estimated pace: ~{t.wpm_estimate} WPM · Filler words counted:{" "}
                              {t.filler_count ?? 0} (estimate via browser speech-to-text)
                            </p>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 font-semibold">
                            Clarity: {t.clarity_score}/10
                          </span>
                          <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 font-semibold">
                            Relevance: {t.relevance_score}/10
                          </span>
                          <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 font-semibold">
                            Structure: {t.structure_score}/10
                          </span>
                        </div>

                        {t.weak_flags?.length > 0 ? (
                          <div className="text-amber-600 dark:text-amber-400">
                            Flags: {t.weak_flags.join(" · ")}
                          </div>
                        ) : null}
                        <p>{t.feedback}</p>
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                          <span className="font-semibold">Better structure: </span>
                          <span>{t.better_structure}</span>
                        </div>
                      </div>
                    ) : isCurrent ? (
                      <form onSubmit={handleSubmitInterviewAnswer} className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {recordingFor === "interview" ? (
                            <button
                              type="button"
                              onClick={stopSpeech}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--danger)] px-3 py-1.5 text-xs font-semibold text-white"
                            >
                              <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Stop Speaking</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startSpeech("interview")}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold"
                            >
                              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Speak Answer (Mic)</span>
                            </button>
                          )}
                          <span className="text-[11px] text-[var(--text-muted)]">
                            Speaking pace &amp; filler count are estimates using browser
                            speech-to-text.
                          </span>
                        </div>

                        {wpmEst !== null ? (
                          <div className="text-[11px] text-[var(--accent)] font-medium">
                            Live estimate: ~{wpmEst} words/min · Fillers detected: {fillerEst ?? 0}
                          </div>
                        ) : null}

                        <textarea
                          rows={4}
                          required
                          value={intAnswer}
                          onChange={(e) => setIntAnswer(e.target.value)}
                          placeholder="Type or speak your answer here..."
                          className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                        />
                        <button
                          type="submit"
                          disabled={intLoading || !intAnswer.trim()}
                          className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
                        >
                          {intLoading ? "Evaluating..." : "Submit Answer"}
                        </button>
                      </form>
                    ) : null}
                  </div>
                );
              })}

              {activeSession.summary_report ? (
                <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--surface)] p-4 space-y-2 text-xs">
                  <div className="text-base font-semibold">
                    Interview Report — Overall Score: {activeSession.overall_score}/100
                  </div>
                  <p>{activeSession.summary_report.honest_summary}</p>
                  <div>
                    <strong>Strengths:</strong> {activeSession.summary_report.strengths.join("; ")}
                  </div>
                  <div>
                    <strong>Weaknesses:</strong>{" "}
                    {activeSession.summary_report.weaknesses.join("; ")}
                  </div>
                  <div>
                    <strong>Action items:</strong>{" "}
                    {activeSession.summary_report.action_items.join("; ")}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 2: CAREER COACH */}
      {tab === "career" ? (
        <div className="space-y-4">
          <form
            onSubmit={handleGenerateRoadmap}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
          >
            <h2 className="text-base font-semibold">Personalised Learning Roadmap</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={careerRole}
                onChange={(e) => setCareerRole(e.target.value)}
                placeholder="Target role (e.g., Data Analyst, Full-Stack Fresher)"
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={careerInterests}
                onChange={(e) => setCareerInterests(e.target.value)}
                placeholder="Interests or preferred industries (optional)"
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={careerLoading}
              className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
            >
              {careerLoading ? "Building Roadmap..." : "Generate Roadmap"}
            </button>
          </form>

          {roadmaps.map((rm) => (
            <div
              key={rm.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3 text-xs"
            >
              <div className="text-base font-semibold">{rm.target_role}</div>
              {rm.current_gaps.length > 0 ? (
                <div>
                  <span className="font-semibold">Skill gaps: </span>
                  <span>{rm.current_gaps.join(", ")}</span>
                </div>
              ) : null}
              <p className="text-[var(--text-muted)]">
                <strong>Industry expectations:</strong> {rm.industry_expectations}
              </p>
              <p className="text-[var(--text-muted)]">
                <strong>Progression:</strong> {rm.progression_notes}
              </p>
              <div className="space-y-2 pt-1">
                {rm.steps.map((st, idx) => (
                  <label
                    key={idx}
                    className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(st.completed)}
                      onChange={(e) =>
                        void toggleRoadmapStep(rm.id, idx, e.target.checked)
                      }
                      className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                    />
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        {st.title} ({st.duration})
                      </div>
                      <div className="text-[var(--text-muted)]">
                        Skills: {st.skills.join(", ")}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* TAB 3: SKILL ASSESSMENT */}
      {tab === "assessment" ? (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateAssessment}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
          >
            <h2 className="text-base font-semibold">Generate Practice Skill Assessment</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={assCategory}
                onChange={(e) =>
                  setAssCategory(
                    e.target.value as
                      | "aptitude"
                      | "technical"
                      | "programming"
                      | "domain"
                  )
                }
                aria-label="Test category"
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              >
                <option value="technical">Technical</option>
                <option value="programming">Programming</option>
                <option value="aptitude">Aptitude</option>
                <option value="domain">Domain Knowledge</option>
              </select>
              <input
                type="text"
                value={assTopic}
                onChange={(e) => setAssTopic(e.target.value)}
                placeholder="Topic (e.g., Python, SQL, Quantitative)"
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
              <select
                value={assDiff}
                onChange={(e) =>
                  setAssDiff(e.target.value as "beginner" | "fresher" | "intermediate")
                }
                aria-label="Difficulty"
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              >
                <option value="beginner">Beginner</option>
                <option value="fresher">Fresher</option>
                <option value="intermediate">Intermediate</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={assLoading}
              className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
            >
              {assLoading ? "Creating Test..." : "Start 5-Question Assessment"}
            </button>
          </form>

          {activeAss ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold">{activeAss.topic}</h3>
                  <span className="text-[var(--text-muted)] capitalize">
                    {activeAss.category} · {activeAss.difficulty} · {activeAss.status}
                  </span>
                </div>
              </div>

              {activeAss.status === "in_progress" ? (
                <form onSubmit={handleSubmitAssessment} className="space-y-3">
                  {activeAss.questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2"
                    >
                      <div className="font-semibold">
                        {idx + 1}. {q.question}
                      </div>
                      {q.type === "mcq" && q.options.length > 0 ? (
                        <div className="space-y-1">
                          {q.options.map((opt, oIdx) => (
                            <label key={oIdx} className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="radio"
                                name={`q-${q.id}`}
                                checked={assAnswers[q.id] === opt}
                                onChange={() =>
                                  setAssAnswers((prev) => ({ ...prev, [q.id]: opt }))
                                }
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      ) : (
                        <textarea
                          rows={2}
                          value={assAnswers[q.id] ?? ""}
                          onChange={(e) =>
                            setAssAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder="Write your short answer..."
                          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs"
                        />
                      )}
                    </div>
                  ))}
                  <button
                    type="submit"
                    disabled={assLoading}
                    className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
                  >
                    {assLoading ? "Grading..." : "Submit Assessment"}
                  </button>
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="text-sm font-semibold">
                    Score: {activeAss.score} / {activeAss.max_score}
                  </div>
                  <div>
                    <strong>Strengths:</strong> {activeAss.strengths.join("; ")}
                  </div>
                  <div>
                    <strong>Weaknesses:</strong> {activeAss.weaknesses.join("; ")}
                  </div>
                  <div>
                    <strong>Improvement areas:</strong>{" "}
                    {activeAss.improvement_areas.join("; ")}
                  </div>
                  {activeAss.verification_record ? (
                    <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--bg)] p-3 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--accent)]">
                        <CheckSquare className="h-4 w-4" aria-hidden="true" />
                        <span>
                          Practice Record {activeAss.verification_record.record_id}
                        </span>
                      </div>
                      <div>
                        Topic: {activeAss.verification_record.topic} · Score:{" "}
                        {activeAss.verification_record.score}/
                        {activeAss.verification_record.max_score}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Date:{" "}
                        {new Date(activeAss.verification_record.issued_at).toLocaleString(
                          "en-IN"
                        )}
                      </div>
                      <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        {activeAss.verification_record.disclaimer}
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 4: COMMUNICATION COACH */}
      {tab === "communication" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3 text-xs">
            <h2 className="text-base font-semibold">
              Spoken English &amp; Workplace Role-Play
            </h2>
            <p className="text-[var(--text-muted)]">
              Uses browser speech-to-text &amp; text-to-speech for practice. No pronunciation
              accuracy score is claimed without a dedicated speech-assessment engine.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={commScenario}
                onChange={(e) =>
                  setCommScenario(
                    e.target.value as
                      | "self_intro"
                      | "manager"
                      | "recruiter"
                      | "meeting"
                      | "group_discussion"
                      | "salary_negotiation"
                      | "workplace"
                  )
                }
                aria-label="Communication scenario"
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              >
                <option value="self_intro">Self-Introduction</option>
                <option value="recruiter">Recruiter Phone Call</option>
                <option value="manager">Manager Check-in</option>
                <option value="meeting">Team Meeting Update</option>
                <option value="group_discussion">Group Discussion (GD)</option>
                <option value="salary_negotiation">Salary / Offer Discussion</option>
                <option value="workplace">General Workplace Scenario</option>
              </select>

              <select
                value={commLang}
                onChange={(e) => setCommLang(e.target.value as LanguageCode)}
                aria-label="Feedback language"
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    Feedback: {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold mb-0.5">Role-Play Prompt:</div>
                <p>{commPrompt}</p>
              </div>
              <button
                type="button"
                onClick={() => speakText(commPrompt)}
                aria-label="Listen to prompt"
                className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-medium"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Listen</span>
              </button>
            </div>

            <form onSubmit={handleSubmitComm} className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                {recordingFor === "comm" ? (
                  <button
                    type="button"
                    onClick={stopSpeech}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--danger)] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Square className="h-3 w-3" aria-hidden="true" />
                    <span>Stop Mic</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => startSpeech("comm")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold"
                  >
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Speak Response</span>
                  </button>
                )}
              </div>

              <textarea
                rows={3}
                required
                value={commReply}
                onChange={(e) => setCommReply(e.target.value)}
                placeholder="Speak or type your English practice response..."
                maxLength={MAX_TEXT_INPUT_CHARS}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={commLoading || !commReply.trim()}
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-50"
              >
                {commLoading ? "Reviewing..." : "Get Feedback & Better Sentences"}
              </button>
            </form>
          </div>

          {commSessions.map((cs) => (
            <div
              key={cs.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold capitalize">
                  {cs.scenario.replace(/_/g, " ")}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    speakText(cs.improved_sentences[0]?.improved ?? cs.feedback)
                  }
                  className="inline-flex items-center gap-1 text-[var(--accent)] underline"
                >
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Play Improved Line</span>
                </button>
              </div>
              <p>{cs.feedback}</p>
              {cs.improved_sentences.map((imp, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-0.5"
                >
                  <div className="text-[var(--text-muted)]">You said: {imp.original}</div>
                  <div className="font-semibold">Better: {imp.improved}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">{imp.reason}</div>
                </div>
              ))}
              {cs.vocabulary_tips.length > 0 ? (
                <div>
                  <strong>Vocabulary tips:</strong> {cs.vocabulary_tips.join(" · ")}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
