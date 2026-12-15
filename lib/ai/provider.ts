import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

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
};

export type GenerateJSONOptions<T> = GenerateTextOptions & {
  schema: z.ZodType<T>;
  schemaName?: string;
};

export type StreamChunk =
  | { type: "delta"; text: string }
  | { type: "done"; text: string; usage: AIUsage };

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

export class AIProviderError extends Error {
  readonly code: "MISSING_API_KEY" | "INVALID_JSON_OUTPUT" | "UPSTREAM_ERROR";

  constructor(
    code: "MISSING_API_KEY" | "INVALID_JSON_OUTPUT" | "UPSTREAM_ERROR",
    message: string
  ) {
    super(message);
    this.name = "AIProviderError";
    this.code = code;
  }
}

const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const DEFAULT_FALLBACK_MODEL = "gemini-3.5-flash";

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

function isTransientModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /503|unavailable|high demand|overloaded|try again later|fetch failed/i.test(msg);
}

async function runWithModelFallback<T>(
  primaryModel: string,
  fn: (modelToUse: string) => Promise<T>,
  fallbackModel = DEFAULT_FALLBACK_MODEL
): Promise<{ result: T; modelUsed: string }> {
  try {
    return { result: await fn(primaryModel), modelUsed: primaryModel };
  } catch (err) {
    if (!isTransientModelError(err) || primaryModel === fallbackModel) {
      throw err;
    }
    return { result: await fn(fallbackModel), modelUsed: fallbackModel };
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

function normalizeUpstreamError(err: unknown): AIProviderError {
  if (err instanceof AIProviderError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const statusMatch = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  console.error("[AIProvider] Upstream error status:", statusMatch?.[1] ?? "unknown");
  if (/api key|unauthorized|permission|401|403/i.test(msg)) {
    return new AIProviderError(
      "UPSTREAM_ERROR",
      "The server AI API key was rejected by Gemini. Please check GEMINI_API_KEY in your environment settings."
    );
  }
  if (/429|quota|rate limit/i.test(msg)) {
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
): Promise<{ text: string; usage: AIUsage }> {
  const { client, model, fallbackModel } = getGeminiClient();

  try {
    const { result: interaction, modelUsed } = await runWithModelFallback(
      model,
      (m) =>
        client.interactions.create({
          model: m,
          system_instruction: options.systemInstruction,
          input: buildConversationInput(options.history, options.prompt, options.attachments),
          generation_config: {
            temperature: options.temperature ?? 0.4,
          },
          store: false,
        }),
      fallbackModel
    );

    return {
      text: interaction.output_text ?? "",
      usage: mapUsage(interaction.usage, modelUsed),
    };
  } catch (err) {
    throw normalizeUpstreamError(err);
  }
}

export async function generateJSON<T>(
  options: GenerateJSONOptions<T>
): Promise<{ data: T; usage: AIUsage }> {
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
      const { result: interaction, modelUsed } = await runWithModelFallback(
        model,
        (m) =>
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
        fallbackModel
      );

      cumulativeUsage = addUsage(cumulativeUsage, mapUsage(interaction.usage, modelUsed));
      const rawText = stripJsonCodeFence(interaction.output_text ?? "");
      const parsedJson = JSON.parse(rawText);
      const validated = options.schema.safeParse(parsedJson);

      if (validated.success) {
        return {
          data: validated.data,
          usage: cumulativeUsage,
        };
      }

      lastParseError = validated.error.issues
        .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
        .join("; ");
    } catch (err) {
      if (err instanceof SyntaxError) {
        lastParseError = "Malformed JSON syntax";
      } else {
        throw normalizeUpstreamError(err);
      }
    }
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
    const { result: stream, modelUsed } = await runWithModelFallback(
      model,
      (m) =>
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
      fallbackModel
    );

    let fullText = "";
    let usage: AIUsage = {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      model: modelUsed,
    };

    for await (const event of stream) {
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

    yield { type: "done", text: fullText, usage };
  } catch (err) {
    throw normalizeUpstreamError(err);
  }
}

export async function withTools(
  options: WithToolsOptions
): Promise<{ text: string; usage: AIUsage; toolsUsed: string[] }> {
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
    const initial = await runWithModelFallback(
      model,
      (m) =>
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
      fallbackModel
    );
    let interaction = initial.result;
    const activeModel = initial.modelUsed;

    cumulativeUsage = addUsage(cumulativeUsage, mapUsage(interaction.usage, activeModel));

    for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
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

      // Re-specify system_instruction and tools on every turn per Interactions API scoping rules
      interaction = await client.interactions.create({
        model: activeModel,
        previous_interaction_id: interaction.id,
        system_instruction: options.systemInstruction,
        tools: toolDeclarations,
        input: functionResults,
        generation_config: {
          temperature: options.temperature ?? 0.4,
        },
        store: true,
      });

      cumulativeUsage = addUsage(cumulativeUsage, mapUsage(interaction.usage, activeModel));
    }

    const finalText = interaction.output_text ?? "";
    if (options.onTextDelta && finalText) {
      // Stream word/chunk slices cleanly so UI experiences smooth streaming after tool resolution
      const chunks = finalText.match(/\S+\s*/g) ?? [finalText];
      for (const chunk of chunks) {
        options.onTextDelta(chunk);
      }
    }

    return {
      text: finalText,
      usage: cumulativeUsage,
      toolsUsed,
    };
  } catch (err) {
    throw normalizeUpstreamError(err);
  }
}
