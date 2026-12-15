import "server-only";
import { generateText, type ChatTurn } from "@/lib/ai/provider";
import { buildConversationSummaryPrompt } from "@/lib/ai/prompts";
import { wrapUntrustedInput } from "@/lib/security/sanitize";

export const MAX_RECENT_HISTORY_TURNS = 12;
export const SUMMARIZE_THRESHOLD_TURNS = 16;
const MAX_HISTORY_CHAR_BUDGET = 8_000;

/**
 * Caps recent turns to fit token budgets while prioritizing the newest messages.
 */
export function capConversationHistory(
  turns: ChatTurn[],
  maxTurns = MAX_RECENT_HISTORY_TURNS,
  maxChars = MAX_HISTORY_CHAR_BUDGET
): ChatTurn[] {
  const sliced = turns.slice(-maxTurns);
  const kept: ChatTurn[] = [];
  let charTotal = 0;

  for (let i = sliced.length - 1; i >= 0; i--) {
    const turn = sliced[i];
    const trimmedContent = turn.content.slice(0, 2_000);
    if (kept.length > 0 && charTotal + trimmedContent.length > maxChars) {
      break;
    }
    kept.unshift({
      role: turn.role,
      content: trimmedContent,
    });
    charTotal += trimmedContent.length;
  }

  return kept;
}

/**
 * Summarizes older turns into a short memory block when a thread exceeds the threshold.
 * Never throws so chat turns continue cleanly even if summarization fails.
 */
export async function summarizeOlderTurnsIfNeeded(params: {
  allTurns: ChatTurn[];
  existingSummary: string;
  alreadySummarizedCount: number;
  signal?: AbortSignal;
}): Promise<{
  recentHistory: ChatTurn[];
  summary: string;
  summarizedCount: number;
  didUpdateSummary: boolean;
}> {
  const { allTurns, existingSummary, alreadySummarizedCount, signal } = params;

  if (allTurns.length <= SUMMARIZE_THRESHOLD_TURNS) {
    return {
      recentHistory: capConversationHistory(allTurns),
      summary: existingSummary,
      summarizedCount: alreadySummarizedCount,
      didUpdateSummary: false,
    };
  }

  const cutoff = allTurns.length - MAX_RECENT_HISTORY_TURNS;
  const recentHistory = capConversationHistory(allTurns.slice(cutoff));

  if (cutoff <= alreadySummarizedCount) {
    return {
      recentHistory,
      summary: existingSummary,
      summarizedCount: alreadySummarizedCount,
      didUpdateSummary: false,
    };
  }

  const newlyOlderTurns = allTurns.slice(alreadySummarizedCount, cutoff);
  const transcriptText = newlyOlderTurns
    .map(
      (t) =>
        `${t.role === "user" ? "Candidate" : "Assistant"}: ${t.content.slice(0, 600)}`
    )
    .join("\n");

  const promptParts = [
    existingSummary.trim()
      ? `Previous summary:\n${existingSummary.trim()}`
      : "",
    `Newer completed turns to merge into the summary:\n${wrapUntrustedInput("older_turns", transcriptText, 6_000)}`,
  ].filter(Boolean);

  try {
    const res = await generateText({
      systemInstruction: buildConversationSummaryPrompt(),
      prompt: promptParts.join("\n\n"),
      temperature: 0.2,
      timeoutMs: 10_000,
      signal,
    });

    const merged = res.text.trim();
    if (!merged) {
      return {
        recentHistory,
        summary: existingSummary,
        summarizedCount: alreadySummarizedCount,
        didUpdateSummary: false,
      };
    }

    return {
      recentHistory,
      summary: merged.slice(0, 1_500),
      summarizedCount: cutoff,
      didUpdateSummary: true,
    };
  } catch {
    return {
      recentHistory,
      summary: existingSummary,
      summarizedCount: alreadySummarizedCount,
      didUpdateSummary: false,
    };
  }
}
