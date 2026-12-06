"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  History,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import {
  MAX_CHAT_MESSAGE_CHARS,
  MODULE_METADATA,
  QUICK_ACTION_CHIPS,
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
};

type ChatWorkspaceProps = {
  initialConversations: ChatConversation[];
  initialMessages: UIMessage[];
  initialProposals: ProfileProposal[];
  initialConversationId: string | null;
  preferredLanguageLabel: string;
};

const EXTRA_CHAT_CHIPS = [
  {
    label: "Take a skill test",
    prompt: "Give me a 5-question practice skill assessment based on my profile.",
  },
  {
    label: "Practice spoken English",
    prompt: "Start a spoken English self-introduction or workplace role-play with me.",
  },
  {
    label: "Suggest a project",
    prompt: "Recommend hands-on portfolio projects suited to my goal and skill level.",
  },
] as const;

export function ChatWorkspace({
  initialConversations,
  initialMessages,
  initialProposals,
  initialConversationId,
  preferredLanguageLabel,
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
  const [uploadingFile, setUploadingFile] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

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
  const localMsgCounterRef = useRef(0);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, proposals, streaming]);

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
        (json.messages as ChatMessage[]).map((m) => ({
          id: m.id,
          role: m.role,
          module: m.module,
          content: m.content,
          widgets: Array.isArray(m.metadata?.widgets)
            ? (m.metadata.widgets as ChatWidget[])
            : undefined,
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
  }

  async function deleteConversation(id: string) {
    try {
      const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (activeConversationId === id) {
          startNewChat();
        }
      }
    } catch {
      setError("Could not delete conversation.");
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

  async function handleFileAttached(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || uploadingFile || streaming) return;

    setUploadingFile(true);
    setError(null);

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
        content: "Reading and parsing your resume...",
      },
    ]);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("is_master", "true");

      const res = await fetch("/api/resumes/upload", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not upload resume.");
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        return;
      }

      if (json.proposal) {
        setProposals((prev) => [json.proposal as ProfileProposal, ...prev]);
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content:
                  "I parsed your resume and created your Resume Card below. Review the extracted profile suggestion to save it to your Candidate Profile, run an ATS/JD check, or export PDF/DOCX.",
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
              }
            : m
        )
      );
    } catch {
      setError("Network error while uploading resume.");
      setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
    } finally {
      setUploadingFile(false);
    }
  }

  async function sendMessage(textToSend?: string) {
    const text = (textToSend ?? input).trim();
    if (!text || streaming || uploadingFile) return;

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

    const activeVoiceMetrics = voiceMetrics;
    setError(null);
    if (!textToSend) setInput("");
    setVoiceMetrics(null);
    setStreaming(true);

    localMsgCounterRef.current += 1;
    const seq = localMsgCounterRef.current;
    const tempUserId = `user-${seq}`;
    const tempAssistantId = `assistant-${seq}`;

    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: "user", module: "general", content: text },
      { id: tempAssistantId, role: "assistant", module: "general", content: "", widgets: [] },
    ]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: activeConversationId,
          message: text,
          voiceMetrics: activeVoiceMetrics,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        setError(
          errJson?.error ?? "Could not send message. Please check your connection and try again."
        );
        setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
        setStreaming(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        setError("Streaming response was interrupted. Please try again.");
        setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
        setStreaming(false);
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
            setError(parsed.message ?? "AI response failed. Please try again.");
            setMessages((prev) =>
              prev.filter(
                (m) => !(m.id === tempAssistantId && m.content.trim() === "")
              )
            );
          }
        }
      }

      if (resolvedConvId) {
        await refreshConversations();
      }
    } catch {
      setError("Network error while waiting for reply. Please try again.");
      setMessages((prev) =>
        prev.filter((m) => !(m.id === tempAssistantId && m.content.trim() === ""))
      );
    } finally {
      setStreaming(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  }

  const remainingChars = MAX_CHAT_MESSAGE_CHARS - input.length;

  return (
    <div className="flex h-[calc(100vh-7.5rem)] md:h-[calc(100vh-4.5rem)] gap-4 px-2 sm:px-6 pt-3">
      {/* Desktop Conversation Sidebar */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="p-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Chats
          </span>
          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {conversations.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] p-3 text-center">
              Your recent chats will appear here.
            </p>
          ) : (
            conversations.map((conv) => {
              const active = conv.id === activeConversationId;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                    active
                      ? "bg-[var(--surface-muted)] font-semibold"
                      : "hover:bg-[var(--surface-muted)]/60"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectConversation(conv.id)}
                    className="flex-1 text-left truncate"
                    title={conv.title}
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete chat ${conv.title}`}
                    onClick={() => deleteConversation(conv.id)}
                    className="opacity-70 hover:opacity-100 text-[var(--text-muted)] hover:text-[var(--danger)] p-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen ? (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Recent chats"
        >
          <div className="w-72 max-w-[85vw] bg-[var(--surface)] h-full flex flex-col border-r border-[var(--border)]">
            <div className="p-3 border-b border-[var(--border)] flex items-center justify-between">
              <span className="text-sm font-semibold">Recent Chats</span>
              <button
                type="button"
                aria-label="Close chats drawer"
                onClick={() => setDrawerOpen(false)}
                className="p-1 rounded-lg hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-2 border-b border-[var(--border)]">
              <button
                type="button"
                onClick={startNewChat}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-text)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Start New Chat</span>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-xs ${
                    conv.id === activeConversationId
                      ? "bg-[var(--surface-muted)] font-semibold"
                      : ""
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectConversation(conv.id)}
                    className="flex-1 text-left truncate"
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete chat ${conv.title}`}
                    onClick={() => deleteConversation(conv.id)}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Single-Screen Chatbot Panel */}
      <section className="flex-1 min-w-0 flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        {/* Chat Subheader */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3 sm:px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open chat history"
              className="md:hidden inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-medium"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chats</span>
            </button>
            <span className="text-sm font-semibold truncate">
              Candidate AI Career Manager
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/settings"
              className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] underline"
            >
              {preferredLanguageLabel}
            </Link>
            <button
              type="button"
              onClick={startNewChat}
              className="md:hidden inline-flex items-center gap-1 rounded-lg bg-[var(--surface-muted)] px-2 py-1 text-xs font-medium"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New</span>
            </button>
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-4">
          {loadingThread ? (
            <div className="text-center text-sm text-[var(--text-muted)] py-8">
              Loading conversation...
            </div>
          ) : messages.length === 0 ? (
            <div className="max-w-lg mx-auto py-4 sm:py-8 space-y-5">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-4 sm:p-5 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>Vanakkam! Welcome to Candidate AI</span>
                </div>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                  Everything happens right here in this chat: upload your resume (paperclip),
                  practice interviews or spoken English (mic), match fresher jobs, build learning
                  roadmaps, take skill tests, or update your{" "}
                  <Link href="/profile" className="underline font-medium text-[var(--accent)]">
                    Candidate Profile
                  </Link>
                  .
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  Try a quick action:
                </p>
                <div className="flex flex-wrap gap-2">
                  {[...QUICK_ACTION_CHIPS, ...EXTRA_CHAT_CHIPS].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      disabled={streaming}
                      onClick={() => void sendMessage(chip.prompt)}
                      className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-xs font-medium hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors text-left"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "user";
              const modKey = (msg.module in MODULE_METADATA
                ? msg.module
                : "general") as OrchestratorModule;
              const modLabel = MODULE_METADATA[modKey].label;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"} space-y-2`}
                >
                  {!isUser ? (
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                        {modLabel}
                      </span>
                      {msg.content ? (
                        <button
                          type="button"
                          onClick={() => speakText(msg.content)}
                          aria-label="Listen to reply"
                          title="Listen (Text-to-Speech)"
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)]"
                        >
                          <Volume2 className="h-3 w-3" aria-hidden="true" />
                          <span>Listen</span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  <div
                    className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? "bg-[var(--accent)] text-[var(--accent-text)]"
                        : "border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                    }`}
                  >
                    {msg.content ? (
                      msg.content
                    ) : (
                      <span className="text-[var(--text-muted)] animate-pulse">
                        Thinking...
                      </span>
                    )}
                  </div>

                  {!isUser && msg.widgets && msg.widgets.length > 0 ? (
                    <div className="w-full max-w-[96%] sm:max-w-[86%] space-y-2">
                      {msg.widgets.map((w, wIdx) => (
                        <ChatWidgetRenderer key={`${msg.id}-w-${wIdx}`} widget={w} />
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}

          {proposals.length > 0 ? (
            <div className="space-y-2 pt-1">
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

        {/* Error Banner */}
        {error ? (
          <div
            role="alert"
            className="mx-3 sm:mx-4 mb-2 flex items-start gap-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="flex-1">{error}</span>
          </div>
        ) : null}

        {/* Voice Metrics Estimate Banner */}
        {voiceMetrics ? (
          <div className="mx-3 sm:mx-4 mb-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
            Voice estimate (~{voiceMetrics.wpmEstimate} WPM · {voiceMetrics.fillerCount} filler
            words) — estimated via browser speech-to-text, not an official score.
          </div>
        ) : null}

        {/* Quick Chips Bar when conversation active */}
        {messages.length > 0 ? (
          <div className="px-3 sm:px-4 pb-2 flex gap-1.5 overflow-x-auto">
            {QUICK_ACTION_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={streaming}
                onClick={() => void sendMessage(chip.prompt)}
                className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors"
              >
                {chip.label}
              </button>
            ))}
          </div>
        ) : null}

        {/* Composer with Resume Upload Paperclip + Voice Mic */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="border-t border-[var(--border)] p-2.5 sm:p-3 bg-[var(--surface)]"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.doc,.jpg,.jpeg,.png,.txt"
            onChange={handleFileAttached}
            className="hidden"
            aria-label="Upload resume file"
          />

          <div className="flex items-end gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={uploadingFile || streaming}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload resume (PDF, DOCX, Image, TXT)"
              title="Upload resume (PDF, DOCX, JPG, PNG, TXT)"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:bg-[var(--surface-muted)] disabled:opacity-50"
            >
              <Paperclip className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={streaming || uploadingFile}
              onClick={toggleVoiceMic}
              aria-label={recording ? "Stop voice input" : "Speak message"}
              title={recording ? "Stop speaking" : "Speak via mic (WPM & filler estimate)"}
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                recording
                  ? "border-[var(--danger)] bg-[var(--danger)] text-white"
                  : "border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:bg-[var(--surface-muted)]"
              }`}
            >
              {recording ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <label htmlFor="chat-input" className="sr-only">
              Message Candidate AI
            </label>
            <textarea
              id="chat-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={streaming}
              placeholder="Ask anything: resume, jobs, mock interview, skills, projects..."
              className="flex-1 min-w-0 resize-none rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={streaming || uploadingFile || input.trim().length === 0 || remainingChars < 0}
              aria-label="Send message"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{streaming ? "Sending..." : "Send"}</span>
            </button>
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--text-muted)] px-1">
            <span>Paperclip: upload resume · Mic: speak</span>
            <span className={remainingChars < 0 ? "text-[var(--danger)] font-semibold" : ""}>
              {input.length.toLocaleString()} / {MAX_CHAT_MESSAGE_CHARS.toLocaleString()}
            </span>
          </div>
        </form>
      </section>
    </div>
  );
}
