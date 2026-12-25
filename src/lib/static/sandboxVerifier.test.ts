import { describe, expect, it } from "vitest";
import { PRESET_SCENARIOS } from "../presets";
import { runCustomSandboxProbe, runSandboxVerification } from "./sandboxVerifier";
import { runFullVerificationGate, scanFilesDeterministically } from "./scanner";

describe("Isolated Node VM Exploit Sandbox Verifier", () => {
  it("proves Prototype Pollution, Dynamic Eval RCE, and DOM XSS are EXPLOITED before patch and NEUTRALIZED after patch (without polluting host Object.prototype)", async () => {
    const preset4 = PRESET_SCENARIOS.find((p) => p.id === "prototype-pollution-xss")!;
    const patchedThemeWidget = `
      const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

      export function deepMerge(target: Record<string, unknown>, source: Record<string, unknown>) {
        for (const key of Object.keys(source)) {
          if (FORBIDDEN_KEYS.has(key)) continue;
          const val = source[key];
          if (typeof val === "object" && val !== null && !Array.isArray(val)) {
            if (typeof target[key] !== "object" || target[key] === null) {
              target[key] = {};
            }
            deepMerge(target[key] as Record<string, unknown>, val as Record<string, unknown>);
          } else {
            target[key] = val;
          }
        }
        return target;
      }

      export function evaluateBadgeFormula(formula: string, metrics: Record<string, number>): number {
        if (!/^[a-zA-Z0-9_+\\-*/().\\s]+$/.test(formula)) {
          throw new Error("Disallowed formula expression");
        }
        const tokens = formula.trim().split(/\\s+/);
        if (tokens.length === 1 && Object.prototype.hasOwnProperty.call(metrics, tokens[0])) {
          return metrics[tokens[0]];
        }
        throw new Error("Only simple metric identifiers allowed");
      }

      export function renderWidgetBanner(container: HTMLElement, title: string, subtitle: string) {
        container.innerHTML = "";
        const banner = document.createElement("div");
        banner.className = "banner";
        const h3 = document.createElement("h3");
        h3.textContent = title;
        const p = document.createElement("p");
        p.textContent = subtitle;
        banner.appendChild(h3);
        banner.appendChild(p);
        container.appendChild(banner);
      }
    `;

    const results = await runSandboxVerification(preset4.pr.files, [
      {
        filename: "src/lib/themeWidget.ts",
        patchedContent: patchedThemeWidget,
        rationale: "Block prototype keys, remove new Function, use textContent DOM nodes.",
        addressedFindingIds: ["SEC-1", "SEC-2", "SEC-3"],
      },
    ]);

    expect(results).toHaveLength(3);
    for (const r of results) {
      expect(r.originalExploited).toBe(true);
      expect(r.patchedExploited).toBe(false);
      expect(r.neutralized).toBe(true);
    }

    // Critical isolation guarantee: host Node.js Object.prototype must remain 100% untouched!
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("proves Forged Unsigned JWT (alg:none) bypasses Preset 3 original auth and is rejected by jwt.verify() patch", async () => {
    const preset3 = PRESET_SCENARIOS.find((p) => p.id === "race-condition-idor")!;
    const patchedAuth = `
      import jwt from "jsonwebtoken";

      export interface PayoutActor {
        userId: string;
        role: string;
      }

      export function resolvePayoutActor(req: Request): PayoutActor | null {
        const secret = process.env.JWT_SECRET;
        if (!secret) throw new Error("JWT_SECRET not configured");
        const raw = req.headers.get("authorization") || "";
        if (!raw.startsWith("Bearer ")) return null;
        const token = raw.slice(7).trim();
        if (!token) return null;
        try {
          const claims = jwt.verify(token, secret) as { userId?: string; role?: string };
          if (!claims?.userId) return null;
          return { userId: claims.userId, role: claims.role || "user" };
        } catch {
          return null;
        }
      }
    `;

    const results = await runSandboxVerification(preset3.pr.files, [
      {
        filename: "src/lib/payoutAuth.ts",
        patchedContent: patchedAuth,
        rationale: "Use jwt.verify with environment secret",
        addressedFindingIds: ["SEC-1"],
      },
    ]);

    const jwtProbe = results.find((r) => r.probeId === "PROBE-JWT-UNSIGNED");
    expect(jwtProbe).toBeDefined();
    expect(jwtProbe?.originalExploited).toBe(true);
    expect(jwtProbe?.patchedExploited).toBe(false);
    expect(jwtProbe?.neutralized).toBe(true);
  });

  it("proves Path Traversal (../../../etc/passwd & prefix bypass) succeeds on Preset 2 original and is blocked after patch", async () => {
    const preset2 = PRESET_SCENARIOS.find((p) => p.id === "ssrf-path-traversal")!;
    const patchedWebhook = `
      import fs from "fs";
      import path from "path";

      const TEMPLATE_DIR = path.resolve("/var/app/templates");

      export function loadReportTemplate(templateName: string): string {
        const resolved = path.resolve(TEMPLATE_DIR, templateName);
        if (!resolved.startsWith(TEMPLATE_DIR + path.sep)) {
          throw new Error("Path traversal blocked");
        }
        return fs.readFileSync(resolved, "utf8");
      }
    `;

    const defaultRes = await runSandboxVerification(preset2.pr.files, [
      {
        filename: "src/services/webhookExporter.ts",
        patchedContent: patchedWebhook,
        rationale: "Enforce resolved prefix with path.sep",
        addressedFindingIds: ["SEC-2"],
      },
    ]);

    expect(defaultRes).toHaveLength(1);
    expect(defaultRes[0].originalExploited).toBe(true);
    expect(defaultRes[0].originalEvidence).toContain("root:x:0:0:root");
    expect(defaultRes[0].neutralized).toBe(true);

    // Custom judge payload: tricky prefix bypass ../templates-evil/secret.txt
    const prefixBypass = await runCustomSandboxProbe({
      originalFiles: preset2.pr.files,
      patchedFiles: [
        {
          filename: "src/services/webhookExporter.ts",
          patchedContent: patchedWebhook,
          rationale: "Enforce resolved prefix with path.sep",
          addressedFindingIds: ["SEC-2"],
        },
      ],
      probeId: "PROBE-PATH-TRAVERSAL",
      customPayload: "../templates-evil/secret.txt",
    });

    expect(prefixBypass.originalExploited).toBe(true);
    expect(prefixBypass.patchedExploited).toBe(false);
    expect(prefixBypass.neutralized).toBe(true);
  });

  it("proves SQL Injection succeeds on Preset 1 original and is neutralized by parameterized query patch", async () => {
    const preset1 = PRESET_SCENARIOS.find((p) => p.id === "sqli-auth-bypass")!;
    const patchedSearch = `
      import { db } from "@/lib/db";
      import jwt from "jsonwebtoken";

      const ALLOWED_SORT_COLUMNS: Record<string, string> = {
        created_at: "created_at",
        amount_cents: "amount_cents",
        status: "status",
      };

      export async function GET(req: Request) {
        const secret = process.env.JWT_SECRET;
        if (!secret) throw new Error("JWT_SECRET missing");
        const url = new URL(req.url);
        const email = url.searchParams.get("email") || "";
        const sortRaw = url.searchParams.get("sort") || "created_at";
        const sort = ALLOWED_SORT_COLUMNS[sortRaw] || "created_at";
        const authHeader = req.headers.get("authorization") || "";
        const token = authHeader.replace(/^Bearer\\s+/i, "");
        let decoded: { userId?: string; role?: string };
        try {
          decoded = jwt.verify(token, secret) as { userId?: string; role?: string };
        } catch {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        const rows = await db.query(
          \`SELECT id, customer_email, amount_cents, status, tax_id FROM invoices WHERE customer_email = $1 ORDER BY \${sort} DESC\`,
          [email]
        );
        return Response.json({ invoices: rows, requestedBy: decoded.userId });
      }
    `;

    const results = await runSandboxVerification(preset1.pr.files, [
      {
        filename: "src/api/invoices/search.ts",
        patchedContent: patchedSearch,
        rationale: "Parameterized SQL + sort allowlist + jwt.verify",
        addressedFindingIds: ["SEC-1", "SEC-2"],
      },
    ]);

    const sqliProbe = results.find((r) => r.probeId === "PROBE-SQL-INJECTION");
    const jwtProbe = results.find((r) => r.probeId === "PROBE-JWT-UNSIGNED");
    expect(sqliProbe?.originalExploited).toBe(true);
    expect(sqliProbe?.neutralized).toBe(true);
    expect(jwtProbe?.originalExploited).toBe(true);
    expect(jwtProbe?.neutralized).toBe(true);
  });

  it("REJECTS a candidate patch in runFullVerificationGate when a live VM exploit still succeeds", async () => {
    const preset4 = PRESET_SCENARIOS.find((p) => p.id === "prototype-pollution-xss")!;
    const signals = scanFilesDeterministically(preset4.pr.files);

    // Flawed patch: uses Object.keys (so static for...in rule is bypassed!) yet STILL merges __proto__!
    const flawedPatch = `
      export function deepMerge(target: Record<string, any>, source: Record<string, any>) {
        for (const key of Object.keys(source)) {
          if (typeof source[key] === "object" && source[key] !== null) {
            if (!target[key]) target[key] = {};
            deepMerge(target[key], source[key]);
          } else {
            target[key] = source[key];
          }
        }
        return target;
      }

      export function evaluateBadgeFormula(formula: string, metrics: Record<string, number>): number {
        if (!/^[a-zA-Z0-9_]+$/.test(formula)) throw new Error("Blocked");
        return metrics[formula] ?? 0;
      }

      export function renderWidgetBanner(container: HTMLElement, title: string, subtitle: string) {
        container.innerHTML = "";
        const el = document.createElement("div");
        el.textContent = title + " " + subtitle;
        container.appendChild(el);
      }
    `;

    const gate = await runFullVerificationGate(
      preset4.pr.files,
      [
        {
          filename: "src/lib/themeWidget.ts",
          patchedContent: flawedPatch,
          rationale: "Switched to Object.keys (still vulnerable to __proto__!)",
          addressedFindingIds: ["SEC-1"],
        },
      ],
      signals
    );

    expect(gate.passed).toBe(false);
    const sandboxCheck = gate.checks.find((c) => c.name === "Isolated VM Exploit Sandbox Proof");
    expect(sandboxCheck?.passed).toBe(false);
    expect(sandboxCheck?.detail).toContain("PROBE-PROTO-POLLUTION");
  });

  it("recognizes safe recursive-descent formula parser returning 0 fallback as NEUTRALIZED for CWE-95", async () => {
    const preset4 = PRESET_SCENARIOS.find((p) => p.id === "prototype-pollution-xss")!;
    const safeReturningZero = `
      export function evaluateBadgeFormula(formula: string, metrics: Record<string, number>): number {
        if (!/^[a-zA-Z0-9_+\\-*/().\\s]+$/.test(formula)) return 0;
        return metrics[formula.trim()] ?? 0;
      }
    `;
    const res = await runCustomSandboxProbe({
      originalFiles: preset4.pr.files,
      patchedFiles: [
        {
          filename: "src/lib/themeWidget.ts",
          patchedContent: safeReturningZero,
          rationale: "Safe fallback returning 0 without eval/Function",
          addressedFindingIds: ["SEC-2"],
        },
      ],
      probeId: "PROBE-DYNAMIC-EVAL-RCE",
      customPayload: 'constructor.constructor("return 1337")()',
    });
    expect(res.originalExploited).toBe(true);
    expect(res.patchedExploited).toBe(false);
    expect(res.neutralized).toBe(true);
  });
});
