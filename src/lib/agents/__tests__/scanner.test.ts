import { describe, expect, it } from "vitest";
import { PRESET_SCENARIOS } from "../../presets";
import { checkBalancedSyntax, runDeterministicGate, scanFilesDeterministically } from "../../static/scanner";

describe("Deterministic Static Scanner & Verification Gate", () => {
  it("detects SQLi, unverified JWT decode, and hardcoded secret in preset 1", () => {
    const preset = PRESET_SCENARIOS[0];
    const signals = scanFilesDeterministically(preset.pr.files);
    const ruleIds = signals.map((s) => s.ruleId);

    expect(ruleIds).toContain("AEGIS-SQLI-001");
    expect(ruleIds).toContain("AEGIS-AUTH-001");
    expect(ruleIds).toContain("AEGIS-SEC-001");
    expect(signals.every((s) => s.line >= 1)).toBe(true);
  });

  it("detects SSRF, path traversal, and OS command injection in preset 2", () => {
    const preset = PRESET_SCENARIOS[1];
    const signals = scanFilesDeterministically(preset.pr.files);
    const cwes = new Set(signals.map((s) => s.cweId));

    expect(cwes.has("CWE-918")).toBe(true);
    expect(cwes.has("CWE-22")).toBe(true);
    expect(cwes.has("CWE-78")).toBe(true);
  });

  it("rejects lazy truncated patches and unbalanced syntax in deterministic gate", () => {
    const preset = PRESET_SCENARIOS[0];
    const baseline = scanFilesDeterministically(preset.pr.files);

    const truncatedResult = runDeterministicGate(
      preset.pr.files,
      [
        {
          filename: preset.pr.files[0].filename,
          patchedContent: `// ... rest of existing code\nexport async function GET() { return Response.json({});`,
          rationale: "bad patch",
          addressedFindingIds: ["SEC-1"],
        },
      ],
      baseline
    );

    expect(truncatedResult.passed).toBe(false);
    expect(truncatedResult.checks.some((c) => c.name.includes("Anti-Truncation") && !c.passed)).toBe(true);
    expect(truncatedResult.checks.some((c) => c.name.includes("Syntax") && !c.passed)).toBe(true);
  });

  it("passes deterministic gate when all critical/high sinks are genuinely remediated", () => {
    const preset = PRESET_SCENARIOS[0];
    const baseline = scanFilesDeterministically(preset.pr.files);

    const cleanCode = `import { db } from "@/lib/db";
import jwt from "jsonwebtoken";
import crypto from "crypto";

const ALLOWED_SORTS = new Set(["created_at", "amount_cents", "status"]);

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("Missing JWT_SECRET environment variable");
  return secret;
}

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const email = (url.searchParams.get("email") || "").trim();
  const sortParam = url.searchParams.get("sort") || "created_at";
  const sort = ALLOWED_SORTS.has(sortParam) ? sortParam : "created_at";
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.replace(/^Bearer\\s+/i, "");

  let decoded: { userId?: string; role?: string };
  try {
    decoded = jwt.verify(token, getJwtSecret()) as { userId?: string; role?: string };
  } catch {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const query = "SELECT id, customer_email, amount_cents, status, tax_id FROM invoices WHERE customer_email = $1 ORDER BY " + sort + " DESC";
  const rows = await db.query(query, [email]);
  return Response.json({ invoices: rows, requestedBy: decoded.userId });
}

export async function POST(req: Request) {
  const body = await req.json();
  const { targetUserId, adminSecret } = body;
  const expectedSecret = process.env.ADMIN_IMPERSONATION_SECRET || "";

  if (expectedSecret && typeof adminSecret === "string" && timingSafeCompare(adminSecret, expectedSecret)) {
    const impersonationToken = jwt.sign(
      { userId: targetUserId, role: "admin" },
      getJwtSecret(),
      { expiresIn: "15m" }
    );
    return Response.json({ token: impersonationToken });
  }

  return Response.json({ error: "Forbidden" }, { status: 403 });
}
`;

    const gate = runDeterministicGate(
      preset.pr.files,
      [
        {
          filename: preset.pr.files[0].filename,
          patchedContent: cleanCode,
          rationale: "Parameterized SQL, allowlisted ORDER BY, verified JWT, env secret, timing-safe comparison.",
          addressedFindingIds: ["SEC-1", "SEC-2", "SEC-3"],
        },
      ],
      baseline
    );

    expect(checkBalancedSyntax(cleanCode).valid).toBe(true);
    expect(gate.passed).toBe(true);
    expect(gate.residualSignals).toHaveLength(0);
  });

  it("allows parameterized WHERE $1 with allowlisted template-literal ORDER BY while still catching raw ORDER BY", () => {
    const safeTemplateSql = [
      {
        filename: "src/api/search.ts",
        language: "typescript",
        content: `const ALLOWED_SORT_COLUMNS = new Set(["created_at", "amount_cents"]);
export async function GET(email: string, rawSort: string) {
  const sortCol = ALLOWED_SORT_COLUMNS.has(rawSort) ? rawSort : "created_at";
  const query = \`SELECT id FROM invoices WHERE customer_email = $1 ORDER BY \${sortCol} DESC\`;
  return query;
}`,
      },
    ];
    expect(scanFilesDeterministically(safeTemplateSql)).toHaveLength(0);

    const unsafeOrderBy = [
      {
        filename: "src/api/search.ts",
        language: "typescript",
        content: `export async function GET(email: string, sort: string) {
  const query = \`SELECT id FROM invoices WHERE customer_email = $1 ORDER BY \${sort} DESC\`;
  return query;
}`,
      },
    ];
    expect(scanFilesDeterministically(unsafeOrderBy).map((s) => s.ruleId)).toContain("AEGIS-SQLI-002");
  });

  it("detects cross-file auth bypass, hardcoded secret, and TOCTOU race condition in 2-file preset 3", () => {
    const preset3 = PRESET_SCENARIOS[2];
    expect(preset3.pr.files).toHaveLength(2);
    const signals = scanFilesDeterministically(preset3.pr.files);
    const ruleIds = new Set(signals.map((s) => s.ruleId));

    expect(ruleIds.has("AEGIS-AUTH-001")).toBe(true);
    expect(ruleIds.has("AEGIS-SEC-001")).toBe(true);
    expect(ruleIds.has("AEGIS-RACE-001")).toBe(true);
  });

  it("handles JS regex literals containing quotes and parens without false syntax failures", () => {
    const codeWithRegex = `export function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] || ch));
}
export function tokenize(expr: string) {
  return expr.match(/(\\d+(?:\\.\\d+)?|[()+\\-*/])/g) || [];
}`;
    expect(checkBalancedSyntax(codeWithRegex).valid).toBe(true);
  });

  it("avoids false positives on math tokenizer 'token ===' and non-SQL English template messages", () => {
    const cleanFiles = [
      {
        filename: "src/lib/parser.ts",
        language: "typescript",
        content: `export function parseToken(token: string) {
  if (token === "(" || token === "+") return token;
  const msg = \`Value was set from \${token} where expected\`;
  return msg;
}
export function clearBanner(container: HTMLElement) {
  container.innerHTML = "";
  const heading = document.createElement("h3");
  heading.textContent = "Safe";
  container.appendChild(heading);
}`,
      },
    ];
    expect(scanFilesDeterministically(cleanFiles)).toHaveLength(0);
  });
});
