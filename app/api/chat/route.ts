import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ensureUserRecords } from "@/lib/supabase/bootstrap";
import { ChatRequestSchema } from "@/lib/types/domain";
import { enforceRateLimit, RateLimitError } from "@/lib/security/rate-limit";
import { extractClientIp } from "@/lib/security/sanitize";
import { checkDailyChatEntitlement } from "@/lib/entitlements";
import { AIProviderError, type ChatTurn } from "@/lib/ai/provider";
import {
  runOrchestratorTurn,
  type OrchestratorStreamEvent,
} from "@/lib/ai/orchestrator";
import { summarizeOlderTurnsIfNeeded } from "@/lib/ai/history";
import { captureServerError } from "@/lib/observability/error-tracking";
import type { LanguageCode } from "@/lib/constants";

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Please sign in to chat with Candidate AI." },
        { status: 401 }
      );
    }

    await ensureUserRecords(supabase, user);

    // 1. Check DPDP consent before sending any data to AI
    const { data: settings } = await supabase
      .from("user_settings")
      .select("dpdp_consent_accepted, preferred_language")
      .eq("user_id", user.id)
      .single();

    if (!settings?.dpdp_consent_accepted) {
      return NextResponse.json(
        {
          error:
            "Please accept the DPDP privacy consent screen before using AI chat.",
        },
        { status: 403 }
      );
    }

    // 2. Parse & validate input
    const body = await request.json().catch(() => null);
    const parsed = ChatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Please enter a valid message (up to 4,000 characters).",
        },
        { status: 400 }
      );
    }

    // 3. Enforce per-user and per-IP rate limits
    const clientIp = extractClientIp(request.headers);
    await enforceRateLimit(user.id, clientIp);

    // 4. Check server-side plan entitlement
    const entitlement = await checkDailyChatEntitlement(supabase, user.id);
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason ?? "Daily AI message limit reached." },
        { status: 429 }
      );
    }

    const {
      message,
      conversationId: requestedConversationId,
      voiceMetrics,
    } = parsed.data;
    const language = (settings.preferred_language || "en") as LanguageCode;

    // 5. Resolve or create conversation
    let conversationId = requestedConversationId ?? null;
    let existingSummary = "";
    let existingSummarizedCount = 0;

    if (conversationId) {
      const { data: existingConv } = await supabase
        .from("chat_conversations")
        .select("*")
        .eq("id", conversationId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (!existingConv) {
        return NextResponse.json(
          { error: "Conversation not found." },
          { status: 404 }
        );
      }
      existingSummary =
        typeof existingConv.summary === "string" ? existingConv.summary : "";
      existingSummarizedCount =
        typeof existingConv.summarized_message_count === "number"
          ? existingConv.summarized_message_count
          : 0;
    } else {
      const shortTitle =
        message.length > 48 ? `${message.slice(0, 45).trim()}...` : message;
      const { data: newConv, error: convErr } = await supabase
        .from("chat_conversations")
        .insert({
          user_id: user.id,
          title: shortTitle,
        })
        .select("id")
        .single();

      if (convErr || !newConv) {
        return NextResponse.json(
          { error: "Could not start a new conversation." },
          { status: 500 }
        );
      }
      conversationId = newConv.id;
    }

    // 6. Load newest conversation turns (descending + reverse so long chats never lose recent context)
    const { data: historyRows } = await supabase
      .from("chat_messages")
      .select("role, content")
      .eq("conversation_id", conversationId)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(40);

    const orderedTurns: ChatTurn[] = (historyRows ?? [])
      .reverse()
      .filter((r) => r.role === "user" || r.role === "assistant")
      .map((r) => ({
        role: r.role as "user" | "assistant",
        content: r.content,
      }));

    const summarized = await summarizeOlderTurnsIfNeeded({
      allTurns: orderedTurns,
      existingSummary,
      alreadySummarizedCount: existingSummarizedCount,
    });

    if (summarized.didUpdateSummary) {
      await supabase
        .from("chat_conversations")
        .update({
          summary: summarized.summary,
          summarized_message_count: summarized.summarizedCount,
        })
        .eq("id", conversationId)
        .eq("user_id", user.id);
    }

    const history = summarized.recentHistory;

    // 7. Persist user message
    const { error: userMsgErr } = await supabase.from("chat_messages").insert({
      conversation_id: conversationId,
      user_id: user.id,
      role: "user",
      module: "general",
      content: message,
    });

    if (userMsgErr) {
      return NextResponse.json(
        { error: "Could not save your message. Please try again." },
        { status: 500 }
      );
    }

    // 8. Stream SSE response (abort cleanly only if client cancels/closes the response stream)
    const encoder = new TextEncoder();
    const resolvedConversationId = conversationId as string;
    const streamAbortController = new AbortController();

    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (event: OrchestratorStreamEvent) => {
          if (streamAbortController.signal.aborted) return;
          const payload = `data: ${JSON.stringify(event)}\n\n`;
          controller.enqueue(encoder.encode(payload));
        };

        try {
          await runOrchestratorTurn({
            supabase,
            userId: user.id,
            conversationId: resolvedConversationId,
            userMessage: message,
            history,
            conversationSummary: summarized.summary,
            language,
            voiceMetrics,
            signal: streamAbortController.signal,
            emit: sendEvent,
          });
        } catch (err) {
          if (streamAbortController.signal.aborted) {
            return;
          }
          captureServerError("api.chat.stream", err);
          const friendlyMessage =
            err instanceof AIProviderError
              ? err.message
              : "Something went wrong generating a response. Please try again.";
          sendEvent({ type: "error", message: friendlyMessage });
        } finally {
          try {
            controller.close();
          } catch {
            // Stream already closed by client abort
          }
        }
      },
      cancel() {
        streamAbortController.abort();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    if (err instanceof RateLimitError) {
      return NextResponse.json(
        { error: err.message },
        {
          status: 429,
          headers: { "Retry-After": String(err.retryAfterSeconds) },
        }
      );
    }
    captureServerError("api.chat.request", err);
    return NextResponse.json(
      {
        error: "Unexpected server error. Please try again.",
      },
      { status: 500 }
    );
  }
}
