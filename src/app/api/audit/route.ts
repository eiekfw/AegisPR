import { NextRequest } from "next/server";
import { AuditRequestSchema, AuditSseEvent, PrContext } from "@/lib/types";
import { getPresetById } from "@/lib/presets";
import { fetchGitHubPr } from "@/lib/github/fetchPr";
import { checkRateLimit } from "@/lib/rateLimit";
import { GeminiStructuredClient } from "@/lib/llm/geminiClient";
import { runAuditPipeline } from "@/lib/agents/orchestrator";

export const runtime = "nodejs";
export const maxDuration = 60;

function extractClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local-client";
}

function detectLanguageFromName(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "typescript";
  if (lower.endsWith(".js") || lower.endsWith(".jsx")) return "javascript";
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".go")) return "go";
  return "typescript";
}

export async function POST(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = AuditRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      {
        error: "Request validation failed.",
        details: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      },
      { status: 400 }
    );
  }

  const body = parsed.data;
  const byokKey = req.headers.get("x-gemini-api-key")?.trim() || "";
  const serverKey = process.env.GEMINI_API_KEY?.trim() || "";
  const activeKey = byokKey || serverKey;

  if (body.mode === "full-multi-agent" && !activeKey) {
    return Response.json(
      {
        error:
          "No Gemini API key configured. Enter your Google AI Studio API key in the BYOK panel, or switch to Static Pre-Scan Only mode.",
        code: "MISSING_API_KEY",
      },
      { status: 401 }
    );
  }

  // Apply IP rate limiting ONLY when using the hosted server key (BYOK users use their own quota)
  if (body.mode === "full-multi-agent" && !byokKey && serverKey) {
    const ip = extractClientIp(req);
    const rl = checkRateLimit(ip);
    if (!rl.allowed) {
      return Response.json(
        {
          error: `Hosted demo rate limit reached (${rl.limit} runs/hour). Provide your own free Google AI Studio API key via BYOK for unlimited runs, or retry in ${rl.resetInSeconds}s.`,
          code: "RATE_LIMITED",
        },
        { status: 429 }
      );
    }
  }

  let prContext: PrContext;
  try {
    if (body.inputType === "preset") {
      const preset = getPresetById(body.presetId || "");
      if (!preset) {
        return Response.json({ error: `Unknown preset scenario: ${body.presetId}` }, { status: 400 });
      }
      prContext = preset.pr;
    } else if (body.inputType === "github") {
      if (!body.githubPrUrl) {
        return Response.json({ error: "githubPrUrl is required when inputType is 'github'." }, { status: 400 });
      }
      prContext = await fetchGitHubPr(body.githubPrUrl);
    } else {
      const code = body.customCode?.trim() || "";
      if (code.length < 15) {
        return Response.json(
          { error: "Please paste at least 15 characters of source code to audit." },
          { status: 400 }
        );
      }
      const filename = body.customFilename?.trim() || "src/handler.ts";
      prContext = {
        source: "custom",
        title: body.customTitle?.trim() || `Custom Code Audit (${filename})`,
        description: "User-submitted source code snippet audited directly in AegisPR.",
        files: [
          {
            filename,
            language: detectLanguageFromName(filename),
            content: code,
          },
        ],
      };
    }
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to ingest Pull Request input." },
      { status: 400 }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: AuditSseEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // Stream closed by client
        }
      };

      try {
        const llm =
          body.mode === "full-multi-agent"
            ? new GeminiStructuredClient({
                apiKey: activeKey,
                onLog: (level, message) =>
                  send({
                    type: "log",
                    level,
                    source: "gemini_client",
                    message,
                    timestamp: new Date().toISOString(),
                  }),
              })
            : undefined;

        await runAuditPipeline({
          pr: prContext,
          mode: body.mode,
          policyProfile: body.policyProfile,
          maxRefinementRounds: body.maxRefinementRounds,
          llm,
          onEvent: send,
        });
      } catch (err) {
        send({
          type: "run_error",
          error: err instanceof Error ? err.message : "Unexpected error in AegisPR pipeline.",
        });
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
