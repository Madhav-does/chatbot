"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUp,
  Briefcase,
  Check,
  Copy,
  GraduationCap,
  History,
  MessageSquarePlus,
  Mic,
  MicOff,
  PanelLeft,
  Paperclip,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import {
  MAX_CHAT_MESSAGE_CHARS,
  MODULE_METADATA,
  QUICK_ACTION_CHIPS,
  validateResumeFilePrecheck,
  type OrchestratorModule,
} from "@/lib/constants";
import { estimateSpeechMetrics } from "@/lib/speech/metrics";
import type {
  ChatConversation,
  ChatMessage,
  ChatWidget,
  ProfileProposal,
} from "@/lib/types/domain";
import { ProposalCard } from "@/components/ProposalCard";
import { ChatWidgetRenderer } from "@/components/ChatCards";
import { MarkdownText } from "@/components/MarkdownText";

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

type UIMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  module: string;
  content: string;
  widgets?: ChatWidget[];
  feedback?: "up" | "down" | null;
  failed?: boolean;
  retryPrompt?: string;
};

type ChatWorkspaceProps = {
  initialConversations: ChatConversation[];
  initialMessages: UIMessage[];
  initialProposals: ProfileProposal[];
  initialConversationId: string | null;
  preferredLanguageLabel: string;
  isGuest?: boolean;
};

const STAGE_ICONS = [
  GraduationCap,
  Sparkles,
  Briefcase,
  Sparkles,
  MessageSquarePlus,
] as const;

const FOLLOWUP_CHIPS_BY_MODULE: Record<
  OrchestratorModule,
  Array<{ label: string; prompt: string }>
> = {
  general: [
    { label: "Explore career paths", prompt: "Help me explore career options that fit my interests." },
    { label: "Work on my resume", prompt: "Help me review or build a resume step by step." },
    { label: "Practice an interview", prompt: "Start a short mock interview with me one question at a time." },
  ],
  profile: [
    { label: "Explore career options", prompt: "Based on my profile, what career paths fit me best?" },
    { label: "What should I learn?", prompt: "Suggest what I should learn next based on my stage and goals." },
    { label: "Create a resume", prompt: "Create a clean resume version from my saved profile." },
  ],
  resume: [
    { label: "Check ATS match vs job", prompt: "I want to compare my resume against a job description for match and missing skills." },
    { label: "Improve bullet points", prompt: "Help me rewrite my resume lines so they sound clearer and stronger." },
    { label: "Create PDF/DOCX resume", prompt: "Create an exportable resume from my profile right now." },
  ],
  jobs: [
    { label: "Compare top 2 roles", prompt: "Compare my top recommended roles side by side and show skill gaps." },
    { label: "Draft cover note", prompt: "Draft a tailored application cover note for the best matching role." },
    { label: "Practice interview for this", prompt: "Give me a mock interview question for the top matching role." },
  ],
  career: [
    { label: "Make a learning plan", prompt: "Save a step-by-step learning plan based on my current stage and goal." },
    { label: "Take a skill quiz", prompt: "Create a 5-question practice quiz on my target skills." },
    { label: "Suggest a starter project", prompt: "Suggest 2 practical beginner projects to build my skills." },
  ],
  interview: [
    { label: "Next interview question", prompt: "Ask me the next interview question and score my answer." },
    { label: "Practice self-introduction", prompt: "Help me practice a 60-second self-introduction." },
    { label: "Which examples to share?", prompt: "Which projects or experiences from my profile should I highlight?" },
  ],
  communication: [
    { label: "Recruiter call role-play", prompt: "Role-play a recruiter screening call with me in simple English." },
    { label: "Pay discussion phrasing", prompt: "Teach me polite ways to discuss salary or stipend expectations." },
    { label: "Practice HR question", prompt: "Switch to a practice HR question and give me feedback." },
  ],
  assessment: [
    { label: "Explain weak topics", prompt: "Show a quick study plan for the topics I need to improve." },
    { label: "Try a harder quiz", prompt: "Give me another 5-question practice quiz at intermediate level." },
    { label: "Suggest a practice project", prompt: "Recommend a hands-on project to practice these skills." },
  ],
  experience: [
    { label: "Document this cleanly", prompt: "Turn my project work into clear resume or portfolio bullet points." },
    { label: "Find internships & tasks", prompt: "Show matching internships and assignments I can try." },
    { label: "Practice explaining project", prompt: "Ask me interview questions about how I built my project." },
  ],
};

function getContextualFollowUps(msg: UIMessage): Array<{ label: string; prompt: string }> {
  const mod = (
    msg.module && msg.module in FOLLOWUP_CHIPS_BY_MODULE
      ? msg.module
      : "general"
  ) as OrchestratorModule;
  const text = msg.content.trim();
  const hasWidgets = Boolean(msg.widgets && msg.widgets.length > 0);
  if (
    !hasWidgets &&
    (mod === "general" || mod === "profile") &&
    /\?/.test(text) &&
    /(still studying|class|grade|year|stream|subjects|course|degree|interests|enjoy|where are you|goal|looking for|work experience)/i.test(
      text
    )
  ) {
    return [];
  }
  return FOLLOWUP_CHIPS_BY_MODULE[mod];
}

function AssistantAvatar({ small = false }: { small?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--accent)] to-[var(--accent-hover)] text-[var(--accent-text)] shadow-sm ${
        small ? "h-7 w-7" : "h-8 w-8"
      }`}
      aria-hidden="true"
    >
      <Sparkles className={small ? "h-3.5 w-3.5" : "h-4 w-4"} />
    </span>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={copied ? "Copied" : "Copy reply"}
      title={copied ? "Copied" : "Copy reply"}
      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </button>
  );
}

function TypingDots({ label = "Thinking…" }: { label?: string }) {
  return (
    <span
      className="inline-flex items-center gap-2 py-1 text-xs text-[var(--text-muted)]"
      aria-label={label}
    >
      <span className="inline-flex items-center gap-1" aria-hidden="true">
        <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[var(--text-muted)]" />
        <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[var(--text-muted)]" />
        <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[var(--text-muted)]" />
      </span>
      <span>{label}</span>
    </span>
  );
}

export function ChatWorkspace({
  initialConversations,
  initialMessages,
  initialProposals,
  initialConversationId,
  preferredLanguageLabel,
  isGuest = false,
}: ChatWorkspaceProps) {
  const [conversations, setConversations] =
    useState<ChatConversation[]>(initialConversations);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    initialConversationId
  );
  const [messages, setMessages] = useState<UIMessage[]>(initialMessages);
  const [proposals, setProposals] = useState<ProfileProposal[]>(initialProposals);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [generationPhase, setGenerationPhase] = useState<string>("Understanding your question…");
  const [uploadingFile, setUploadingFile] = useState(false);
  const [lastFailedUploadFile, setLastFailedUploadFile] = useState<File | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [pendingDeleteConv, setPendingDeleteConv] = useState<ChatConversation | null>(null);
  const [deletingConvId, setDeletingConvId] = useState<string | null>(null);

  // Voice mic + estimated WPM/fillers
  const [recording, setRecording] = useState(false);
  const [voiceMetrics, setVoiceMetrics] = useState<{
    wpmEstimate: number;
    fillerCount: number;
  } | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechStartRef = useRef<number>(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mobileHistoryBtnRef = useRef<HTMLButtonElement>(null);
  const drawerCloseBtnRef = useRef<HTMLButtonElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const localMsgCounterRef = useRef(0);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, proposals, streaming]);

  useEffect(() => {
    if (!drawerOpen) return;
    drawerCloseBtnRef.current?.focus();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        mobileHistoryBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [drawerOpen]);

  useEffect(() => {
    if (!pendingDeleteConv) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deletingConvId) {
        setPendingDeleteConv(null);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [pendingDeleteConv, deletingConvId]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  async function refreshConversations() {
    try {
      const res = await fetch("/api/conversations");
      const json = await res.json();
      if (res.ok && Array.isArray(json.conversations)) {
        setConversations(json.conversations);
      }
    } catch {
      // Non-blocking
    }
  }

  async function selectConversation(id: string) {
    setLoadingThread(true);
    setError(null);
    setDrawerOpen(false);
    try {
      const res = await fetch(`/api/conversations/${id}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not load conversation.");
        return;
      }
      setActiveConversationId(id);
      setMessages(
        (json.messages as Array<ChatMessage & { feedback?: "up" | "down" | null }>).map((m) => ({
          id: m.id,
          role: m.role,
          module: m.module,
          content: m.content,
          widgets: Array.isArray(m.metadata?.widgets)
            ? (m.metadata.widgets as ChatWidget[])
            : undefined,
          feedback: m.feedback ?? null,
        }))
      );
      setProposals(json.proposals ?? []);
    } catch {
      setError("Network error while loading chat.");
    } finally {
      setLoadingThread(false);
    }
  }

  function startNewChat() {
    setActiveConversationId(null);
    setMessages([]);
    setProposals([]);
    setError(null);
    setVoiceMetrics(null);
    setDrawerOpen(false);
    textareaRef.current?.focus();
  }

  async function confirmDeleteConversation() {
    if (!pendingDeleteConv || deletingConvId) return;
    const targetId = pendingDeleteConv.id;
    setDeletingConvId(targetId);
    setError(null);
    setStatusNotice(null);

    try {
      const res = await fetch(`/api/conversations/${targetId}`, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        setError(json?.error ?? "Could not delete conversation. Please try again.");
        return;
      }

      setConversations((prev) => prev.filter((c) => c.id !== targetId));
      if (activeConversationId === targetId) {
        startNewChat();
      }
      setPendingDeleteConv(null);
      setStatusNotice("Conversation deleted.");
      await refreshConversations();
    } catch {
      setError("Network error while deleting conversation.");
    } finally {
      setDeletingConvId(null);
    }
  }

  function toggleVoiceMic() {
    if (recording) {
      recognitionRef.current?.stop();
      setRecording(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(
        "Voice input is not supported in this browser. Please type your message or use Chrome/Edge."
      );
      return;
    }

    setError(null);
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-IN";
    speechStartRef.current = Date.now();

    rec.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0]?.transcript ?? "";
        transcript += " ";
      }
      const cleaned = transcript.trim();
      setInput(cleaned);
      const elapsedSec = (Date.now() - speechStartRef.current) / 1000;
      const metrics = estimateSpeechMetrics(cleaned, elapsedSec);
      setVoiceMetrics({
        wpmEstimate: metrics.wpmEstimate,
        fillerCount: metrics.fillerCount,
      });
    };

    rec.onerror = () => setRecording(false);
    rec.onend = () => setRecording(false);
    recognitionRef.current = rec;
    rec.start();
    setRecording(true);
  }

  function speakText(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setError("Browser text-to-speech is not available here.");
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-IN";
    window.speechSynthesis.speak(utter);
  }

  async function uploadResumeFile(file: File) {
    if (inFlightRef.current || uploadingFile || streaming) return;

    const precheck = validateResumeFilePrecheck(file);
    if (!precheck.ok) {
      setError(precheck.error);
      setLastFailedUploadFile(null);
      return;
    }

    inFlightRef.current = true;
    setUploadingFile(true);
    setGenerationPhase("Uploading & reading your resume…");
    setError(null);
    setStatusNotice(null);
    setLastFailedUploadFile(null);

    localMsgCounterRef.current += 1;
    const seq = localMsgCounterRef.current;
    const userMsgId = `upload-user-${seq}`;
    const assistantMsgId = `upload-assistant-${seq}`;

    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: "user",
        module: "resume",
        content: `Uploaded resume: ${file.name}`,
      },
      {
        id: assistantMsgId,
        role: "assistant",
        module: "resume",
        content: "",
      },
    ]);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("is_master", "auto");
      if (activeConversationId) {
        formData.append("conversation_id", activeConversationId);
      } else {
        formData.append("create_conversation", "true");
      }

      const res = await fetch("/api/resumes/upload", {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.resume) {
        const msg = json?.error ?? "Could not upload or read that resume. Please try again.";
        setError(msg);
        setLastFailedUploadFile(file);
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId && m.id !== userMsgId));
        return;
      }

      if (json.conversationId) {
        setActiveConversationId(json.conversationId);
        await refreshConversations();
      }

      if (json.proposal) {
        setProposals((prev) => [json.proposal as ProfileProposal, ...prev]);
      }

      const realUserId = json.userMessageId || userMsgId;
      const realAssistantId = json.assistantMessageId || assistantMsgId;
      const warningsNote =
        Array.isArray(json.warnings) && json.warnings.length > 0
          ? `\n\nNote: ${json.warnings.join(" ")}`
          : "";
      const assistantContent = `I read your resume (${file.name}) and saved it as "${json.resume.title}". Review the extracted profile suggestion below before saving it to your Candidate Profile, or open Resumes to check ATS readiness and improve bullet points.${warningsNote}`;

      setMessages((prev) =>
        prev.map((m) => {
          if (m.id === userMsgId) return { ...m, id: realUserId };
          if (m.id === assistantMsgId) {
            return {
              ...m,
              id: realAssistantId,
              content: assistantContent,
              widgets: [
                {
                  kind: "resume_card",
                  resume: {
                    id: json.resume.id,
                    title: json.resume.title,
                    role_target: json.resume.role_target,
                    is_master: Boolean(json.resume.is_master),
                    ats_score: json.resume.ats_score ?? null,
                  },
                },
              ],
            };
          }
          return m;
        })
      );
      setStatusNotice(`Uploaded "${file.name}" successfully.`);
    } catch {
      setError("Network error while uploading resume. Check your connection and try again.");
      setLastFailedUploadFile(file);
      setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId && m.id !== userMsgId));
    } finally {
      inFlightRef.current = false;
      setUploadingFile(false);
    }
  }

  async function handleFileAttached(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await uploadResumeFile(file);
  }

  function stopGeneration() {
    abortControllerRef.current?.abort();
  }

  async function submitFeedback(messageId: string, nextRating: "up" | "down") {
    const current = messages.find((m) => m.id === messageId)?.feedback ?? null;
    const resolved: "up" | "down" | null = current === nextRating ? null : nextRating;

    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, feedback: resolved } : m))
    );

    try {
      if (resolved === null) {
        await fetch("/api/chat/feedback", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messageId }),
        });
      } else {
        const res = await fetch("/api/chat/feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messageId, rating: resolved }),
        });
        if (!res.ok) {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, feedback: current } : m))
          );
        }
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, feedback: current } : m))
      );
    }
  }

  async function sendMessage(textToSend?: string, retryFailedMessageId?: string) {
    const text = (textToSend ?? input).trim();
    if (!text || inFlightRef.current || streaming || uploadingFile) return;

    if (text.length > MAX_CHAT_MESSAGE_CHARS) {
      setError(
        `Your message is ${text.length.toLocaleString()} characters. Please keep it under ${MAX_CHAT_MESSAGE_CHARS.toLocaleString()} characters.`
      );
      return;
    }

    if (recording) {
      recognitionRef.current?.stop();
      setRecording(false);
    }

    inFlightRef.current = true;
    const activeVoiceMetrics = voiceMetrics;
    setError(null);
    if (!textToSend) setInput("");
    setVoiceMetrics(null);
    setStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    localMsgCounterRef.current += 1;
    const seq = localMsgCounterRef.current;
    const tempUserId = `user-${seq}`;
    const tempAssistantId = `assistant-${seq}`;

    setMessages((prev) => {
      const base = retryFailedMessageId
        ? prev.filter((m) => m.id !== retryFailedMessageId)
        : prev;
      const items: UIMessage[] = retryFailedMessageId
        ? [
            ...base,
            { id: tempAssistantId, role: "assistant", module: "general", content: "", widgets: [] },
          ]
        : [
            ...base,
            { id: tempUserId, role: "user", module: "general", content: text },
            { id: tempAssistantId, role: "assistant", module: "general", content: "", widgets: [] },
          ];
      return items;
    });

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          conversationId: activeConversationId,
          message: text,
          voiceMetrics: activeVoiceMetrics,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        const msg =
          errJson?.error ?? "Could not send message. Please check your connection and try again.";
        setError(msg);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAssistantId
              ? { ...m, content: msg, failed: true, retryPrompt: text }
              : m
          )
        );
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        const msg = "Streaming response was interrupted. Please try again.";
        setError(msg);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAssistantId
              ? { ...m, content: msg, failed: true, retryPrompt: text }
              : m
          )
        );
        return;
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let resolvedConvId = activeConversationId;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const rawEvent of events) {
          const line = rawEvent
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;

          const jsonStr = line.slice(6).trim();
          if (!jsonStr) continue;

          type StreamPayload =
            | { type: "meta"; conversationId: string; module: string }
            | { type: "delta"; text?: string }
            | { type: "proposal"; proposal?: ProfileProposal }
            | { type: "widget"; widget?: ChatWidget }
            | { type: "done"; messageId?: string }
            | { type: "error"; message?: string };

          let parsed: StreamPayload;
          try {
            parsed = JSON.parse(jsonStr) as StreamPayload;
          } catch {
            continue;
          }

          if (parsed.type === "meta") {
            resolvedConvId = parsed.conversationId;
            setActiveConversationId(parsed.conversationId);
            const modName =
              MODULE_METADATA[parsed.module as OrchestratorModule]?.label ?? "Career";
            setGenerationPhase(`Preparing ${modName} reply…`);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, module: parsed.module } : m
              )
            );
          } else if (parsed.type === "delta") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? { ...m, content: m.content + String(parsed.text ?? "") }
                  : m
              )
            );
          } else if (parsed.type === "widget" && parsed.widget) {
            const widget = parsed.widget;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? { ...m, widgets: [...(m.widgets ?? []), widget] }
                  : m
              )
            );
          } else if (parsed.type === "proposal" && parsed.proposal) {
            setProposals((prev) => [parsed.proposal as ProfileProposal, ...prev]);
          } else if (parsed.type === "done") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? { ...m, id: parsed.messageId || tempAssistantId }
                  : m
              )
            );
          } else if (parsed.type === "error") {
            const msg = parsed.message ?? "AI response failed. Please try again.";
            setError(msg);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? {
                      ...m,
                      content: m.content.trim() || msg,
                      failed: true,
                      retryPrompt: text,
                    }
                  : m
              )
            );
          }
        }
      }

      if (resolvedConvId) {
        await refreshConversations();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAssistantId && m.content.trim() === ""
              ? { ...m, content: "Generation stopped.", failed: true, retryPrompt: text }
              : m
          )
        );
      } else {
        const msg = "Network error while waiting for reply. Please try again.";
        setError(msg);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAssistantId
              ? { ...m, content: msg, failed: true, retryPrompt: text }
              : m
          )
        );
      }
    } finally {
      abortControllerRef.current = null;
      inFlightRef.current = false;
      setStreaming(false);
      textareaRef.current?.focus();
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  }

  const remainingChars = MAX_CHAT_MESSAGE_CHARS - input.length;
  const activeConversation = conversations.find((c) => c.id === activeConversationId);
  const canSend = !streaming && !uploadingFile && input.trim().length > 0 && remainingChars >= 0;

  return (
    <div className="flex flex-1 min-h-0 w-full bg-[var(--bg)]">
      {/* Desktop Collapsible Conversation Sidebar */}
      {sidebarOpen ? (
        <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)]">
          <div className="p-3 pb-2">
            <button
              type="button"
              onClick={startNewChat}
              className="flex w-full items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New chat</span>
            </button>
          </div>

          <div className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Chats
          </div>

          <div className="chat-scroll flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
            {conversations.length === 0 ? (
              <p className="px-3 py-4 text-xs text-[var(--text-muted)]">
                Your conversations will appear here.
              </p>
            ) : (
              conversations.map((conv) => {
                const active = conv.id === activeConversationId;
                return (
                  <div
                    key={conv.id}
                    className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-[13px] transition-colors ${
                      active
                        ? "bg-[var(--surface-muted)] font-medium text-[var(--text)]"
                        : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]/60 hover:text-[var(--text)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectConversation(conv.id)}
                      className="flex-1 truncate text-left"
                      title={conv.title}
                    >
                      {conv.title}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete chat ${conv.title}`}
                      onClick={() => setPendingDeleteConv(conv)}
                      className="rounded p-1 text-[var(--text-muted)] opacity-0 transition-opacity hover:text-[var(--danger)] group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-[var(--border)] px-3 py-2.5">
            <Link
              href="/settings"
              className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)]"
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>Language: {preferredLanguageLabel}</span>
            </Link>
          </div>
        </aside>
      ) : null}

      {/* Mobile Drawer */}
      {drawerOpen ? (
        <div
          className="md:hidden fixed inset-0 z-40 flex bg-black/50"
          role="dialog"
          aria-modal="true"
          aria-label="Recent chats"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="flex h-full w-72 max-w-[85vw] flex-col border-r border-[var(--border)] bg-[var(--surface)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2.5">
              <span className="text-sm font-semibold">Recent chats</span>
              <button
                ref={drawerCloseBtnRef}
                type="button"
                aria-label="Close chats drawer"
                onClick={() => {
                  setDrawerOpen(false);
                  mobileHistoryBtnRef.current?.focus();
                }}
                className="rounded-lg p-1 hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="border-b border-[var(--border)] p-2">
              <button
                type="button"
                onClick={startNewChat}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm font-medium transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>New chat</span>
              </button>
            </div>
            <div className="chat-scroll flex-1 space-y-0.5 overflow-y-auto p-2">
              {conversations.length === 0 ? (
                <p className="px-3 py-4 text-xs text-[var(--text-muted)]">
                  Your recent chats will appear here.
                </p>
              ) : (
                conversations.map((conv) => (
                  <div
                    key={conv.id}
                    className={`flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-[13px] ${
                      conv.id === activeConversationId
                        ? "bg-[var(--surface-muted)] font-medium"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectConversation(conv.id)}
                      className="flex-1 truncate text-left"
                    >
                      {conv.title}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete chat ${conv.title}`}
                      onClick={() => setPendingDeleteConv(conv)}
                      className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Chat Panel */}
      <section className="flex min-w-0 flex-1 flex-col bg-[var(--bg)]">
        {/* Minimal Chatbot Top Bar */}
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
              title={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
              className="hidden md:inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            >
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              ref={mobileHistoryBtnRef}
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open chat history"
              aria-expanded={drawerOpen}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)] md:hidden"
            >
              <History className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="truncate text-sm font-medium text-[var(--text-muted)]">
              {activeConversation?.title ?? "Candidate AI"}
            </span>
          </div>

          <button
            type="button"
            onClick={startNewChat}
            aria-label="New chat"
            title="Start a new chat"
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] ${
              sidebarOpen ? "md:hidden" : ""
            }`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New chat</span>
          </button>
        </div>

        {/* Messages Area */}
        <div
          className="chat-scroll flex-1 overflow-y-auto"
          role="log"
          aria-live="polite"
          aria-busy={streaming}
          aria-label="Conversation messages"
        >
          <div
            className={`mx-auto flex w-full max-w-3xl flex-col px-4 sm:px-6 ${
              messages.length === 0 ? "min-h-full justify-center py-6" : "py-4 pb-6"
            }`}
          >
            {isGuest && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs">
                <span className="text-[var(--text)]">
                  <strong>Guest Mode:</strong> Temporary session (12 AI messages/day). Your progress isn&apos;t linked to an email yet.
                </span>
                <Link
                  href="/login?upgrade=1"
                  className="font-semibold text-[var(--accent)] hover:underline shrink-0"
                >
                  Save with Email →
                </Link>
              </div>
            )}
            {loadingThread ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--text-muted)]">
                <TypingDots />
                <span>Loading conversation…</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto flex w-full max-w-xl flex-col items-center text-center">
                <AssistantAvatar />
                <h1 className="mt-4 text-xl font-semibold tracking-tight sm:text-2xl">
                  Hey! I&apos;m Candidate AI.
                </h1>
                <p className="mt-2 max-w-md text-xs sm:text-sm leading-relaxed text-[var(--text-muted)]">
                  I&apos;m here to help you figure out your next step. Whether you&apos;re
                  studying, looking for your first job, or exploring career options, we
                  can figure it out together.
                </p>
                <p className="mt-3 text-xs sm:text-sm font-medium text-[var(--text)]">
                  Where are you right now?
                </p>

                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {QUICK_ACTION_CHIPS.map((chip, idx) => {
                    const Icon = STAGE_ICONS[idx] ?? Sparkles;
                    return (
                      <button
                        key={chip.label}
                        type="button"
                        disabled={streaming}
                        onClick={() => void sendMessage(chip.prompt)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--text)] shadow-xs transition-all hover:-translate-y-px hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
                      >
                        <Icon className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                        <span>{chip.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={streaming || uploadingFile}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-[var(--accent)]/60 bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--accent)] transition-all hover:-translate-y-px hover:border-[var(--accent)] disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{uploadingFile ? "Uploading…" : "Upload a resume"}</span>
                  </button>
                </div>
                <p className="mt-3 text-[11px] text-[var(--text-muted)]">
                  Or type anything in your own words below.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {messages.map((msg, msgIdx) => {
                  const isUser = msg.role === "user";
                  const modKey = (msg.module in MODULE_METADATA
                    ? msg.module
                    : "general") as OrchestratorModule;
                  const modLabel = MODULE_METADATA[modKey].label;
                  const isLastAssistant =
                    !isUser &&
                    !streaming &&
                    msgIdx === messages.length - 1 &&
                    msg.content.length > 0;
                  const followUps = getContextualFollowUps(msg);

                  if (isUser) {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[var(--accent)] px-4 py-2.5 text-sm leading-relaxed text-[var(--accent-text)] shadow-sm">
                          {msg.content}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="flex gap-3">
                      <AssistantAvatar />
                      <div className="min-w-0 flex-1 space-y-2 pt-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-semibold">Candidate AI</span>
                          <span className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-px text-[10px] font-medium text-[var(--text-muted)]">
                            {modLabel}
                          </span>
                        </div>

                        <div className="text-sm text-[var(--text)]">
                          {msg.content ? (
                            <MarkdownText content={msg.content} />
                          ) : (
                            <TypingDots label={generationPhase} />
                          )}
                        </div>

                        {msg.widgets && msg.widgets.length > 0 ? (
                          <div className="space-y-2 pt-1">
                            {msg.widgets.map((w, wIdx) => (
                              <ChatWidgetRenderer key={`${msg.id}-w-${wIdx}`} widget={w} />
                            ))}
                          </div>
                        ) : null}

                        {msg.content && !msg.failed ? (
                          <div className="flex items-center gap-1 pt-0.5">
                            <CopyButton text={msg.content} />
                            <button
                              type="button"
                              onClick={() => speakText(msg.content)}
                              aria-label="Listen to reply"
                              title="Listen (Text-to-Speech)"
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                            >
                              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            {/^[0-9a-f-]{36}$/i.test(msg.id) ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void submitFeedback(msg.id, "up")}
                                  aria-label="Helpful reply"
                                  aria-pressed={msg.feedback === "up"}
                                  title="Helpful"
                                  className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                                    msg.feedback === "up"
                                      ? "bg-[var(--accent)]/15 text-[var(--accent)]"
                                      : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                                  }`}
                                >
                                  <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void submitFeedback(msg.id, "down")}
                                  aria-label="Not helpful reply"
                                  aria-pressed={msg.feedback === "down"}
                                  title="Not helpful"
                                  className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                                    msg.feedback === "down"
                                      ? "bg-[var(--danger)]/15 text-[var(--danger)]"
                                      : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                                  }`}
                                >
                                  <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </>
                            ) : null}
                          </div>
                        ) : null}

                        {msg.failed && msg.retryPrompt ? (
                          <div className="pt-1">
                            <button
                              type="button"
                              disabled={streaming}
                              onClick={() => void sendMessage(msg.retryPrompt, msg.id)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              <span>Retry</span>
                            </button>
                          </div>
                        ) : null}

                        {isLastAssistant && !msg.failed ? (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {followUps.map((chip) => (
                              <button
                                key={chip.label}
                                type="button"
                                onClick={() => void sendMessage(chip.prompt)}
                                className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                              >
                                {chip.label}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {proposals.length > 0 ? (
              <div className="mt-5 space-y-2">
                {proposals.map((prop) => (
                  <ProposalCard
                    key={prop.id}
                    proposal={prop}
                    onResolved={(updated) => {
                      setProposals((prev) =>
                        prev.map((p) => (p.id === updated.id ? updated : p))
                      );
                    }}
                  />
                ))}
              </div>
            ) : null}

            <div ref={bottomRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="shrink-0 px-3 pb-3 pt-1 sm:px-6 sm:pb-4">
          <div className="mx-auto w-full max-w-3xl space-y-1.5">
            {statusNotice ? (
              <div
                role="status"
                className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
              >
                <span>{statusNotice}</span>
                <button
                  type="button"
                  onClick={() => setStatusNotice(null)}
                  aria-label="Dismiss notice"
                  className="rounded p-0.5 hover:bg-emerald-500/10"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1">{error}</span>
                {lastFailedUploadFile ? (
                  <button
                    type="button"
                    disabled={uploadingFile || streaming}
                    onClick={() => void uploadResumeFile(lastFailedUploadFile)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--danger)]/40 bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Retry upload</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setLastFailedUploadFile(null);
                  }}
                  aria-label="Dismiss error"
                  className="rounded p-0.5 hover:bg-[var(--danger)]/10"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}

            {voiceMetrics ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
                Voice estimate (~{voiceMetrics.wpmEstimate} WPM · {voiceMetrics.fillerCount} filler
                words) — estimated via browser speech-to-text, not an official score.
              </div>
            ) : null}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.doc,.jpg,.jpeg,.png,.txt"
                onChange={handleFileAttached}
                className="hidden"
                aria-label="Upload resume file"
              />

              <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-md/5 transition-all focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/15">
                <label htmlFor="chat-input" className="sr-only">
                  Message Candidate AI
                </label>
                <textarea
                  id="chat-input"
                  ref={textareaRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={streaming}
                  placeholder="Ask Candidate AI anything…"
                  className="max-h-40 w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-sm leading-relaxed outline-none placeholder:text-[var(--text-muted)] disabled:opacity-60"
                />

                <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5 pt-1">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={uploadingFile || streaming}
                      onClick={() => fileInputRef.current?.click()}
                      aria-label="Upload resume (PDF, DOCX, Image, TXT)"
                      title="Attach resume (PDF, DOCX, JPG, PNG, TXT)"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)] disabled:opacity-40"
                    >
                      <Paperclip className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={streaming || uploadingFile}
                      onClick={toggleVoiceMic}
                      aria-label={recording ? "Stop voice input" : "Speak message"}
                      title={recording ? "Stop speaking" : "Speak via mic (WPM & filler estimate)"}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors disabled:opacity-40 ${
                        recording
                          ? "bg-[var(--danger)] text-white"
                          : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {recording ? (
                        <MicOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Mic className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                    {recording ? (
                      <span className="ml-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--danger)]">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--danger)]" />
                        Listening
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2">
                    {input.length > 500 || remainingChars < 0 ? (
                      <span
                        className={`text-[10px] tabular-nums ${
                          remainingChars < 0
                            ? "font-semibold text-[var(--danger)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        {input.length.toLocaleString()} /{" "}
                        {MAX_CHAT_MESSAGE_CHARS.toLocaleString()}
                      </span>
                    ) : null}
                    {streaming ? (
                      <button
                        type="button"
                        onClick={stopGeneration}
                        aria-label="Stop generating"
                        title="Stop response"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--text)] text-[var(--bg)] transition-opacity hover:opacity-85"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={!canSend}
                        aria-label="Send message"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <p className="mt-1.5 text-center text-[10px] text-[var(--text-muted)]">
                Candidate AI can make mistakes — verify important details before applying.
              </p>
            </form>
          </div>
        </div>
      </section>

      {pendingDeleteConv ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-chat-title"
          aria-describedby="delete-chat-desc"
          onClick={() => {
            if (!deletingConvId) setPendingDeleteConv(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h2 id="delete-chat-title" className="text-base font-semibold">
                Delete this conversation?
              </h2>
              <p id="delete-chat-desc" className="text-xs leading-relaxed text-[var(--text-muted)]">
                Are you sure you want to delete this chat? This action cannot be undone.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingConvId !== null}
                onClick={() => setPendingDeleteConv(null)}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-muted)] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingConvId !== null}
                onClick={() => void confirmDeleteConversation()}
                className="rounded-xl bg-[var(--danger)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {deletingConvId ? "Deleting…" : "Delete chat"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
