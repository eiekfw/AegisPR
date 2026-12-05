import { z, ZodSchema } from "zod";
import { AgentNodeId, LlmTelemetry } from "../types";

export interface StructuredLlmCallParams<T> {
  agent: AgentNodeId;
  systemPrompt: string;
  userPrompt: string;
  schema: ZodSchema<T>;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface StructuredLlmResult<T> {
  data: T;
  telemetry: LlmTelemetry;
}

export interface StructuredLlmRunner {
  generateStructured<T>(params: StructuredLlmCallParams<T>): Promise<StructuredLlmResult<T>>;
}

interface GeminiCandidateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class GeminiStructuredClient implements StructuredLlmRunner {
  private readonly apiKey: string;
  private readonly models: string[];
  private readonly onLog?: (level: "info" | "warn" | "error", msg: string) => void;

  constructor(options: {
    apiKey: string;
    primaryModel?: string;
    fallbackModel?: string;
    onLog?: (level: "info" | "warn" | "error", msg: string) => void;
  }) {
    this.apiKey = options.apiKey.trim();
    const primary = options.primaryModel || process.env.GEMINI_PRIMARY_MODEL || "gemini-3.5-flash-lite";
    const fallback = options.fallbackModel || process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite";
    this.models = Array.from(new Set([primary, fallback, "gemini-3.5-flash", "gemini-3.6-flash"]));
    this.onLog = options.onLog;
  }

  private async invokeModel(
    model: string,
    systemPrompt: string,
    userPrompt: string,
    temperature: number,
    maxOutputTokens: number
  ): Promise<{ text: string; promptTokens: number; outputTokens: number; totalTokens: number }> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature,
          maxOutputTokens,
          responseMimeType: "application/json",
        },
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as GeminiCandidateResponse;

    if (!response.ok) {
      const errMsg = payload.error?.message || `HTTP ${response.status}`;
      const err = new Error(`Gemini API [${model}] error (${response.status}): ${errMsg}`) as Error & {
        status?: number;
      };
      err.status = response.status;
      throw err;
    }

    const parts = payload.candidates?.[0]?.content?.parts || [];
    const text = parts
      .filter((p) => !p.thought)
      .map((p) => p.text || "")
      .join("");
    if (!text.trim()) {
      const reason = payload.candidates?.[0]?.finishReason || "EMPTY";
      throw new Error(`Gemini API [${model}] returned empty content (finishReason=${reason}).`);
    }

    const promptTokens = payload.usageMetadata?.promptTokenCount || 0;
    const outputTokens = payload.usageMetadata?.candidatesTokenCount || 0;
    const totalTokens = payload.usageMetadata?.totalTokenCount || promptTokens + outputTokens;

    return { text, promptTokens, outputTokens, totalTokens };
  }

  async generateStructured<T>(params: StructuredLlmCallParams<T>): Promise<StructuredLlmResult<T>> {
    const startedAt = Date.now();
    const temperature = params.temperature ?? 0.15;
    const maxOutputTokens = params.maxOutputTokens ?? 8192;

    let attempts = 0;
    let totalPromptTokens = 0;
    let totalOutputTokens = 0;
    let lastError: Error | null = null;
    let currentPrompt = params.userPrompt;

    for (let mIdx = 0; mIdx < this.models.length; mIdx++) {
      const model = this.models[mIdx];
      const fallbackUsed = mIdx > 0;

      for (let retry = 0; retry < 2; retry++) {
        attempts += 1;
        try {
          const res = await this.invokeModel(
            model,
            params.systemPrompt,
            currentPrompt,
            temperature,
            maxOutputTokens
          );
          totalPromptTokens += res.promptTokens;
          totalOutputTokens += res.outputTokens;

          const cleaned = extractJsonText(res.text);
          const parsedJson = JSON.parse(cleaned);
          const validated = params.schema.safeParse(parsedJson);

          if (validated.success) {
            return {
              data: validated.data,
              telemetry: {
                agent: params.agent,
                model,
                fallbackUsed,
                attempts,
                latencyMs: Date.now() - startedAt,
                promptTokens: totalPromptTokens,
                outputTokens: totalOutputTokens,
                totalTokens: totalPromptTokens + totalOutputTokens,
                schemaValid: true,
              },
            };
          }

          // Automatic Schema-Repair Retry
          const issueSummary = validated.error.issues
            .slice(0, 6)
            .map((iss) => `${iss.path.join(".") || "root"}: ${iss.message}`)
            .join("; ");
          this.onLog?.(
            "warn",
            `[${params.agent}] Schema validation failed on ${model} (${issueSummary}). Triggering repair retry.`
          );
          currentPrompt = `${params.userPrompt}\n\nIMPORTANT SCHEMA REPAIR: Your previous JSON response failed strict schema validation with these errors: ${issueSummary}. Return ONLY valid JSON matching every required key and data type.`;
          lastError = new Error(`Schema validation failed: ${issueSummary}`);
        } catch (err) {
          const errorObj = err as Error & { status?: number };
          lastError = errorObj;
          const status = errorObj.status;

          // Bad API key or depleted billing credits: fail immediately, do not retry
          if (status === 400 || status === 401 || status === 402 || status === 403) {
            throw errorObj;
          }

          // Model not found: immediately fail over to next model
          if (status === 404) {
            this.onLog?.("warn", `[${params.agent}] Model ${model} unavailable (404). Switching to fallback model.`);
            break;
          }

          // Rate limit or transient 5xx: exponential backoff with jitter, then fallback model
          if (status === 429 || (status && status >= 500)) {
            const backoffMs = Math.min(3500, 600 * Math.pow(2, retry) + Math.floor(Math.random() * 250));
            this.onLog?.(
              "warn",
              `[${params.agent}] Transient ${status} on ${model}. Backing off ${backoffMs}ms before retry/fallback.`
            );
            await sleep(backoffMs);
            if (retry === 1) break;
          }
        }
      }
    }

    throw lastError || new Error(`All Gemini models failed for agent ${params.agent}.`);
  }
}
