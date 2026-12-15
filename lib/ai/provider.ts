import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { captureServerError } from "@/lib/observability/error-tracking";

export type AIUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  model: string;
};

export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
};

export type AIAttachment = {
  type: "image" | "document";
  mimeType: string;
  base64Data: string;
};

export type GenerateTextOptions = {
  systemInstruction: string;
  prompt: string;
  history?: ChatTurn[];
  attachments?: AIAttachment[];
  temperature?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
};

export type GenerateJSONOptions<T> = GenerateTextOptions & {
  schema: z.ZodType<T>;
  schemaName?: string;
  fallback?: T;
};

export type StreamChunk =
  | { type: "delta"; text: string }
  | { type: "done"; text: string; usage: AIUsage; usedFallback?: boolean };

export type ToolDefinition<TArgs = unknown, TResult = unknown> = {
  name: string;
  description: string;
  parametersSchema: z.ZodType<TArgs>;
  execute: (args: TArgs) => Promise<TResult>;
};

export function defineTool<TArgs, TResult>(
  tool: ToolDefinition<TArgs, TResult>
): ToolDefinition<unknown, unknown> {
  return tool as ToolDefinition<unknown, unknown>;
}

export type WithToolsOptions = GenerateTextOptions & {
  tools: ToolDefinition<unknown, unknown>[];
  maxSteps?: number;
  onTextDelta?: (delta: string) => void;
};

export type AIProviderErrorCode =
  | "MISSING_API_KEY"
  | "QUOTA_EXCEEDED"
  | "SAFETY_BLOCKED"
  | "TIMEOUT"
  | "INVALID_JSON_OUTPUT"
  | "UPSTREAM_ERROR";

export class AIProviderError extends Error {
  readonly code: AIProviderErrorCode;

  constructor(code: AIProviderErrorCode, message: string) {
    super(message);
    this.name = "AIProviderError";
    this.code = code;
  }
}

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
export const DEFAULT_FALLBACK_MODEL = "gemini-3.5-flash";
export const EMERGENCY_FAST_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_AI_TIMEOUT_MS = 15_000;
const MAX_TRANSIENT_RETRIES = 2;

function getGeminiClient(): {
  client: GoogleGenAI;
  model: string;
  fallbackModel: string;
} {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  if (!apiKey || apiKey === "your-gemini-api-key") {
    throw new AIProviderError(
      "MISSING_API_KEY",
      "The AI service is not configured yet (GEMINI_API_KEY is missing on the server). Add GEMINI_API_KEY to .env.local or Vercel Environment Variables and restart."
    );
  }

  const configuredModel = process.env.GEMINI_MODEL?.trim() ?? "";
  const model = configuredModel.length > 0 ? configuredModel : DEFAULT_GEMINI_MODEL;
  const configuredFallback = process.env.GEMINI_FALLBACK_MODEL?.trim() ?? "";
  const fallbackModel =
    configuredFallback.length > 0 ? configuredFallback : DEFAULT_FALLBACK_MODEL;
  return {
    client: new GoogleGenAI({ apiKey }),
    model,
    fallbackModel,
  };
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof Error && err.name === "AbortError") ||
    /aborted|abort/i.test(err instanceof Error ? err.message : String(err))
  );
}

function isSafetyErrorMessage(msg: string): boolean {
  return /safety|prohibited|recitation|blocked_reason|harm_category|content policy/i.test(msg);
}

function isQuotaErrorMessage(msg: string): boolean {
  return /resource_exhausted|quota exceeded|billing|free_tier|exceeded your current quota/i.test(
    msg
  );
}

function isTransientError(err: unknown): boolean {
  if (err instanceof AIProviderError) {
    return err.code === "TIMEOUT";
  }
  if (isAbortError(err)) return false;
  const msg = err instanceof Error ? err.message : String(err);
  if (isQuotaErrorMessage(msg) || isSafetyErrorMessage(msg)) return false;
  return /429|500|502|503|504|unavailable|high demand|overloaded|try again later|fetch failed|econnreset|etimedout|rate limit/i.test(
    msg
  );
}

function computeBackoffDelayMs(attempt: number): number {
  const base = 350 * 2 ** attempt;
  const jitter = Math.floor(Math.random() * 200);
  return base + jitter;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;

  const racePromises: Array<Promise<T>> = [promise];

  racePromises.push(
    new Promise<T>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(
          new AIProviderError(
            "TIMEOUT",
            "The AI took too long to respond. Please try sending your message again."
          )
        );
      }, timeoutMs);

      if (signal) {
        onAbort = () => reject(new DOMException("Aborted", "AbortError"));
        signal.addEventListener("abort", onAbort, { once: true });
      }
    })
  );

  try {
    return await Promise.race(racePromises);
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  }
}

async function runWithRetryAndFallback<T>(params: {
  primaryModel: string;
  fallbackModel: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  skipBackoff?: boolean;
  fn: (modelToUse: string) => Promise<T>;
}): Promise<{ result: T; modelUsed: string; usedFallback: boolean }> {
  const { primaryModel, fallbackModel, timeoutMs = DEFAULT_AI_TIMEOUT_MS, signal, fn } = params;
  const candidateModels = Array.from(
    new Set([primaryModel, fallbackModel, EMERGENCY_FAST_MODEL].filter(Boolean))
  );

  let lastError: unknown;

  for (let modelIdx = 0; modelIdx < candidateModels.length; modelIdx++) {
    const currentModel = candidateModels[modelIdx];
    const usedFallback = modelIdx > 0;
    const maxAttempts = modelIdx === 0 ? MAX_TRANSIENT_RETRIES + 1 : 1;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const result = await withTimeout(fn(currentModel), timeoutMs, signal);
        return { result, modelUsed: currentModel, usedFallback };
      } catch (err) {
        lastError = err;
        if (isAbortError(err) || !isTransientError(err)) {
          throw err;
        }
        // If a model timed out once, move straight to the next fallback model instead of hanging again
        if (err instanceof AIProviderError && err.code === "TIMEOUT") {
          break;
        }
        if (attempt < maxAttempts - 1) {
          const delay = params.skipBackoff ? 0 : computeBackoffDelayMs(attempt);
          await sleep(delay, signal);
        }
      }
    }
  }

  throw lastError;
}

function assertNotSafetyBlocked(interaction: {
  status?: string;
  output_text?: string | null;
  steps?: Array<{ type?: string }>;
}): void {
  if (interaction.status === "failed") {
    throw new AIProviderError(
      "SAFETY_BLOCKED",
      "The AI could not complete this request due to safety filters. Try rephrasing your question calmly around your career goals."
    );
  }
}

function buildConversationInput(
  history: ChatTurn[] | undefined,
  prompt: string,
  attachments?: AIAttachment[]
) {
  const textPrompt =
    !history || history.length === 0
      ? prompt
      : `Recent conversation:\n${history
          .slice(-12)
          .map((m) => `${m.role === "user" ? "Candidate" : "Assistant"}: ${m.content}`)
          .join("\n\n")}\n\nLatest candidate message:\n${prompt}`;

  if (!attachments || attachments.length === 0) {
    return textPrompt;
  }

  return [
    { type: "text" as const, text: textPrompt },
    ...attachments.map((att) =>
      att.type === "image"
        ? {
            type: "image" as const,
            data: att.base64Data,
            mime_type: att.mimeType,
          }
        : {
            type: "document" as const,
            data: att.base64Data,
            mime_type: att.mimeType,
          }
    ),
  ];
}

type RawInteractionUsage = {
  total_input_tokens?: number;
  total_output_tokens?: number;
  total_tokens?: number;
} | null | undefined;

function mapUsage(rawUsage: RawInteractionUsage, model: string): AIUsage {
  const inputTokens = Number(rawUsage?.total_input_tokens ?? 0);
  const outputTokens = Number(rawUsage?.total_output_tokens ?? 0);
  const totalTokens = Number(rawUsage?.total_tokens ?? inputTokens + outputTokens);
  return {
    inputTokens: Number.isFinite(inputTokens) ? inputTokens : 0,
    outputTokens: Number.isFinite(outputTokens) ? outputTokens : 0,
    totalTokens: Number.isFinite(totalTokens) ? totalTokens : 0,
    model,
  };
}

function addUsage(a: AIUsage, b: AIUsage): AIUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    totalTokens: a.totalTokens + b.totalTokens,
    model: b.model || a.model,
  };
}

function normalizeUpstreamError(err: unknown): Error {
  if (isAbortError(err)) return err instanceof Error ? err : new DOMException("Aborted", "AbortError");
  if (err instanceof AIProviderError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const statusMatch = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  captureServerError("ai.provider.upstream", err, {
    httpStatus: statusMatch?.[1] ?? "unknown",
  });

  if (/api key|unauthorized|permission|401|403/i.test(msg)) {
    return new AIProviderError(
      "UPSTREAM_ERROR",
      "The server AI API key was rejected by Gemini. Please check GEMINI_API_KEY in your environment settings."
    );
  }
  if (isSafetyErrorMessage(msg)) {
    return new AIProviderError(
      "SAFETY_BLOCKED",
      "The AI blocked this content under safety rules. Please rephrase your input without sensitive or restricted content."
    );
  }
  if (isQuotaErrorMessage(msg)) {
    return new AIProviderError(
      "QUOTA_EXCEEDED",
      "The AI service quota has been reached for now. Please try again later or contact support."
    );
  }
  if (/429|rate limit/i.test(msg)) {
    return new AIProviderError(
      "UPSTREAM_ERROR",
      "The AI service is temporarily busy (rate limit). Please wait a few seconds and try again."
    );
  }
  return new AIProviderError(
    "UPSTREAM_ERROR",
    "Something went wrong while contacting the AI service. Please try again in a moment."
  );
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

export async function generateText(
  options: GenerateTextOptions
): Promise<{ text: string; usage: AIUsage; usedFallback?: boolean }> {
  const { client, model, fallbackModel } = getGeminiClient();

  try {
    const { result: interaction, modelUsed, usedFallback } = await runWithRetryAndFallback({
      primaryModel: model,
      fallbackModel,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
      fn: (m) =>
        client.interactions.create({
          model: m,
          system_instruction: options.systemInstruction,
          input: buildConversationInput(options.history, options.prompt, options.attachments),
          generation_config: {
            temperature: options.temperature ?? 0.4,
          },
          store: false,
        }),
    });

    assertNotSafetyBlocked(interaction);

    return {
      text: interaction.output_text ?? "",
      usage: mapUsage(interaction.usage, modelUsed),
      usedFallback,
    };
  } catch (err) {
    throw normalizeUpstreamError(err);
  }
}

export async function generateJSON<T>(
  options: GenerateJSONOptions<T>
): Promise<{ data: T; usage: AIUsage; usedFallback?: boolean }> {
  const { client, model, fallbackModel } = getGeminiClient();
  const jsonSchema = z.toJSONSchema(options.schema) as Record<string, unknown>;
  // Gemini Interactions API does not enforce $schema key at root; removing it avoids schema rejection.
  delete jsonSchema.$schema;

  let cumulativeUsage: AIUsage = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    model,
  };

  let lastParseError = "";
  let modelFallbackUsed = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    const promptText =
      attempt === 0
        ? options.prompt
        : `${options.prompt}\n\nIMPORTANT: Your previous JSON response failed validation (${lastParseError}). Return strictly valid JSON matching the requested schema.`;

    const promptInput = buildConversationInput(
      options.history,
      promptText,
      options.attachments
    );

    try {
      const { result: interaction, modelUsed, usedFallback } = await runWithRetryAndFallback({
        primaryModel: model,
        fallbackModel,
        timeoutMs: options.timeoutMs,
        signal: options.signal,
        fn: (m) =>
          client.interactions.create({
            model: m,
            system_instruction: options.systemInstruction,
            input: promptInput,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: jsonSchema,
            },
            generation_config: {
              temperature: options.temperature ?? 0.2,
            },
            store: false,
          }),
      });

      if (usedFallback) modelFallbackUsed = true;
      assertNotSafetyBlocked(interaction);

      cumulativeUsage = addUsage(cumulativeUsage, mapUsage(interaction.usage, modelUsed));
      const rawText = stripJsonCodeFence(interaction.output_text ?? "");
      const parsedJson = JSON.parse(rawText);
      const validated = options.schema.safeParse(parsedJson);

      if (validated.success) {
        return {
          data: validated.data,
          usage: cumulativeUsage,
          usedFallback: modelFallbackUsed,
        };
      }

      lastParseError = validated.error.issues
        .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
        .join("; ");
    } catch (err) {
      if (isAbortError(err)) {
        throw err;
      }
      if (err instanceof SyntaxError) {
        lastParseError = "Malformed JSON syntax";
      } else {
        const normalized = normalizeUpstreamError(err);
        if (
          options.fallback !== undefined &&
          normalized instanceof AIProviderError &&
          normalized.code !== "MISSING_API_KEY" &&
          normalized.code !== "SAFETY_BLOCKED"
        ) {
          return {
            data: options.fallback,
            usage: cumulativeUsage,
            usedFallback: true,
          };
        }
        throw normalized;
      }
    }
  }

  if (options.fallback !== undefined) {
    return {
      data: options.fallback,
      usage: cumulativeUsage,
      usedFallback: true,
    };
  }

  throw new AIProviderError(
    "INVALID_JSON_OUTPUT",
    "The AI returned an unexpected response format even after retrying. Please try sending your message again."
  );
}

export async function* streamText(
  options: GenerateTextOptions
): AsyncGenerator<StreamChunk, void, unknown> {
  const { client, model, fallbackModel } = getGeminiClient();

  try {
    const { result: stream, modelUsed, usedFallback } = await runWithRetryAndFallback({
      primaryModel: model,
      fallbackModel,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
      fn: (m) =>
        client.interactions.create({
          model: m,
          system_instruction: options.systemInstruction,
          input: buildConversationInput(options.history, options.prompt),
          generation_config: {
            temperature: options.temperature ?? 0.5,
          },
          stream: true,
          store: false,
        }),
    });

    let fullText = "";
    let usage: AIUsage = {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      model: modelUsed,
    };

    for await (const event of stream) {
      if (options.signal?.aborted) break;
      if (event.event_type === "step.delta" && event.delta.type === "text") {
        const chunk = event.delta.text ?? "";
        if (chunk.length > 0) {
          fullText += chunk;
          yield { type: "delta", text: chunk };
        }
      } else if (event.event_type === "interaction.completed") {
        usage = mapUsage(event.interaction?.usage, modelUsed);
      }
    }

    yield { type: "done", text: fullText, usage, usedFallback };
  } catch (err) {
    throw normalizeUpstreamError(err);
  }
}

export async function withTools(
  options: WithToolsOptions
): Promise<{ text: string; usage: AIUsage; toolsUsed: string[]; usedFallback?: boolean }> {
  const { client, model, fallbackModel } = getGeminiClient();
  const maxSteps = options.maxSteps ?? 4;

  const toolMap = new Map(options.tools.map((t) => [t.name, t]));
  const toolDeclarations = options.tools.map((t) => {
    const params = z.toJSONSchema(t.parametersSchema) as Record<string, unknown>;
    delete params.$schema;
    return {
      type: "function" as const,
      name: t.name,
      description: t.description,
      parameters: params,
    };
  });

  let cumulativeUsage: AIUsage = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    model,
  };
  const toolsUsed: string[] = [];

  try {
    const initial = await runWithRetryAndFallback({
      primaryModel: model,
      fallbackModel,
      timeoutMs: options.timeoutMs,
      signal: options.signal,
      fn: (m) =>
        client.interactions.create({
          model: m,
          system_instruction: options.systemInstruction,
          input: buildConversationInput(options.history, options.prompt),
          tools: toolDeclarations,
          generation_config: {
            temperature: options.temperature ?? 0.4,
          },
          store: true,
        }),
    });

    let interaction = initial.result;
    const activeModel = initial.modelUsed;
    const usedFallback = initial.usedFallback;

    assertNotSafetyBlocked(interaction);
    cumulativeUsage = addUsage(cumulativeUsage, mapUsage(interaction.usage, activeModel));

    for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
      if (options.signal?.aborted) break;
      const steps = interaction.steps ?? [];
      const functionCalls = steps.filter(
        (s): s is Extract<(typeof steps)[number], { type: "function_call" }> =>
          s.type === "function_call"
      );

      if (functionCalls.length === 0) {
        break;
      }

      const functionResults: Array<{
        type: "function_result";
        call_id: string;
        name: string;
        result: string;
        is_error?: boolean;
      }> = [];

      for (const call of functionCalls) {
        const tool = toolMap.get(call.name);
        if (!tool) {
          functionResults.push({
            type: "function_result",
            call_id: call.id,
            name: call.name,
            is_error: true,
            result: JSON.stringify({ error: `Unknown tool: ${call.name}` }),
          });
          continue;
        }

        const parsedArgs = tool.parametersSchema.safeParse(call.arguments ?? {});
        if (!parsedArgs.success) {
          functionResults.push({
            type: "function_result",
            call_id: call.id,
            name: call.name,
            is_error: true,
            result: JSON.stringify({
              error: "Invalid tool arguments",
              issues: parsedArgs.error.issues.map((i) => i.message),
            }),
          });
          continue;
        }

        toolsUsed.push(call.name);
        try {
          const toolResult = await tool.execute(parsedArgs.data);
          functionResults.push({
            type: "function_result",
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(toolResult),
          });
        } catch (toolErr) {
          functionResults.push({
            type: "function_result",
            call_id: call.id,
            name: call.name,
            is_error: true,
            result: JSON.stringify({
              error: toolErr instanceof Error ? toolErr.message : "Tool execution failed",
            }),
          });
        }
      }

      const nextTurn = await runWithRetryAndFallback({
        primaryModel: activeModel,
        fallbackModel,
        timeoutMs: options.timeoutMs,
        signal: options.signal,
        fn: (m) =>
          client.interactions.create({
            model: m,
            previous_interaction_id: interaction.id,
            system_instruction: options.systemInstruction,
            tools: toolDeclarations,
            input: functionResults,
            generation_config: {
              temperature: options.temperature ?? 0.4,
            },
            store: true,
          }),
      });
      interaction = nextTurn.result;
      assertNotSafetyBlocked(interaction);
      cumulativeUsage = addUsage(cumulativeUsage, mapUsage(interaction.usage, nextTurn.modelUsed));
    }

    const finalText = interaction.output_text ?? "";
    if (options.onTextDelta && finalText && !options.signal?.aborted) {
      const chunks = finalText.match(/\S+\s*/g) ?? [finalText];
      for (const chunk of chunks) {
        options.onTextDelta(chunk);
      }
    }

    return {
      text: finalText,
      usage: cumulativeUsage,
      toolsUsed,
      usedFallback,
    };
  } catch (err) {
    throw normalizeUpstreamError(err);
  }
}
