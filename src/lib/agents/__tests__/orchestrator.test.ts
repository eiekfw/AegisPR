import { describe, expect, it } from "vitest";
import { PRESET_SCENARIOS } from "../../presets";
import { StructuredLlmCallParams, StructuredLlmResult, StructuredLlmRunner } from "../../llm/geminiClient";
import { runAuditPipeline } from "../orchestrator";
import { AuditSseEvent } from "../../types";

describe("Multi-Agent DAG Orchestrator & Adversarial Loop Convergence", () => {
  it("loops back from Round 1 FAIL to Round 2 PASS when deterministic gate or critic rejects", async () => {
    const pr = PRESET_SCENARIOS[0].pr;
    const filename = pr.files[0].filename;
    let synthRound = 0;

    const cleanPatch = `import { db } from "@/lib/db";
import jwt from "jsonwebtoken";
import crypto from "crypto";

const ALLOWED_SORTS = new Set(["created_at", "amount_cents", "status"]);

function getSecret(name: string): string {
  const val = process.env[name];
  if (!val) throw new Error("Missing env " + name);
  return val;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const email = url.searchParams.get("email") || "";
  const rawSort = url.searchParams.get("sort") || "created_at";
  const sort = ALLOWED_SORTS.has(rawSort) ? rawSort : "created_at";
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.replace(/^Bearer\\s+/i, "");

  let decoded: { userId?: string };
  try {
    decoded = jwt.verify(token, getSecret("JWT_SECRET")) as { userId?: string };
  } catch {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await db.query(
    "SELECT id, customer_email, amount_cents, status, tax_id FROM invoices WHERE customer_email = $1 ORDER BY " + sort + " DESC",
    [email]
  );
  return Response.json({ invoices: rows, requestedBy: decoded.userId });
}

export async function POST(req: Request) {
  const body = await req.json();
  const { targetUserId, adminSecret } = body;
  const expected = Buffer.from(getSecret("ADMIN_SECRET"));
  const provided = Buffer.from(String(adminSecret || ""));

  if (expected.length === provided.length && crypto.timingSafeEqual(expected, provided)) {
    const impersonationToken = jwt.sign({ userId: targetUserId, role: "admin" }, getSecret("JWT_SECRET"), {
      expiresIn: "15m",
    });
    return Response.json({ token: impersonationToken });
  }

  return Response.json({ error: "Forbidden" }, { status: 403 });
}
`;

    const mockLlm: StructuredLlmRunner = {
      async generateStructured<T>(params: StructuredLlmCallParams<T>): Promise<StructuredLlmResult<T>> {
        const baseTelemetry = {
          agent: params.agent,
          model: "gemini-2.5-flash-mock",
          fallbackUsed: false,
          attempts: 1,
          latencyMs: 42,
          promptTokens: 300,
          outputTokens: 200,
          totalTokens: 500,
          schemaValid: true,
        };

        if (params.agent === "red_team") {
          return {
            telemetry: baseTelemetry,
            data: {
              attackSurfaceSummary: "Critical SQLi and forged JWT authentication bypass.",
              findings: [
                {
                  id: "SEC-1",
                  category: "security",
                  title: "SQL Injection in email & sort",
                  severity: "CRITICAL",
                  cweId: "CWE-89",
                  owaspCategory: "A03:2021 Injection",
                  filename,
                  lineStart: 22,
                  lineEnd: 26,
                  summary: "Direct SQL interpolation.",
                  rootCause: "Untrusted query params interpolated into SQL string.",
                  exploitPoc: "GET /api/invoices/search?email=' OR '1'='1",
                  impact: "Database compromise.",
                  recommendation: "Use parameterized queries and sort allowlist.",
                  confidence: 0.99,
                },
              ],
            } as T,
          };
        }

        if (params.agent === "architecture") {
          return {
            telemetry: baseTelemetry,
            data: {
              reliabilitySummary: "Missing error handling around JWT parsing and JSON body decoding.",
              findings: [
                {
                  id: "ARC-1",
                  category: "architecture",
                  title: "Unhandled JSON and DB errors",
                  severity: "MEDIUM",
                  cweId: "CWE-755",
                  owaspCategory: "A05:2021 Security Misconfiguration",
                  filename,
                  lineStart: 31,
                  lineEnd: 35,
                  summary: "Malformed JSON crashes route handler.",
                  rootCause: "No try/catch or schema validation.",
                  exploitPoc: "POST /api/invoices/search with invalid JSON",
                  impact: "500 internal errors and stack exposure.",
                  recommendation: "Wrap JSON parse and DB queries with typed validation.",
                  confidence: 0.88,
                },
              ],
            } as T,
          };
        }

        if (params.agent === "patch_synthesizer") {
          synthRound += 1;
          // Round 1 leaves jwt.decode unfixed to trigger genuine loop-back!
          const content =
            synthRound === 1
              ? pr.files[0].content.replace("WHERE customer_email = '${email}'", "WHERE customer_email = $1")
              : cleanPatch;
          return {
            telemetry: baseTelemetry,
            data: {
              patchSummary: synthRound === 1 ? "Initial partial fix" : "Complete hardened patch",
              breakingChangeRisk: "LOW",
              patchedFiles: [
                {
                  filename,
                  patchedContent: content,
                  rationale: "Remediate SQLi and auth flaws",
                  addressedFindingIds: ["SEC-1", "ARC-1"],
                },
              ],
            } as T,
          };
        }

        // adversarial_critic
        const isFirst = synthRound === 1;
        return {
          telemetry: baseTelemetry,
          data: {
            verdict: isFirst ? "FAIL" : "PASS",
            overallScore: isFirst ? 52 : 95,
            bypassAttempts: [
              {
                targetFindingId: "SEC-1",
                attackVector: "Unsigned JWT payload + ORDER BY injection",
                bypassSucceeded: isFirst,
                reasoning: isFirst
                  ? "jwt.decode and ORDER BY interpolation still remain."
                  : "Blocked by jwt.verify and strict ALLOWED_SORTS allowlist.",
              },
            ],
            regressionsFound: [],
            requiredFixes: isFirst ? ["Replace jwt.decode with jwt.verify and allowlist ORDER BY"] : [],
            summary: isFirst ? "Patch bypassed in Round 1." : "Patch withstood all adversarial bypasses.",
          } as T,
        };
      },
    };

    const events: AuditSseEvent[] = [];
    const report = await runAuditPipeline({
      pr,
      mode: "full-multi-agent",
      maxRefinementRounds: 2,
      llm: mockLlm,
      onEvent: (ev) => events.push(ev),
    });

    expect(report.rounds).toHaveLength(2);
    expect(report.rounds[0].accepted).toBe(false);
    expect(report.rounds[1].accepted).toBe(true);
    expect(report.metrics.verifiedByDeterministicGate).toBe(true);
    expect(report.metrics.verifiedByAdversarialCritic).toBe(true);
    expect(report.metrics.securityScoreAfter).toBeGreaterThan(report.metrics.securityScoreBefore);
    expect(events.some((e) => e.type === "edge_active" && e.isLoopBack)).toBe(true);
  });
});
