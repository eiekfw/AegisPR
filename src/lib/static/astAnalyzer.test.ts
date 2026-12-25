import { describe, expect, it } from "vitest";
import { analyzeAstSecurity, checkTypeScriptSyntax } from "./astAnalyzer";

describe("TypeScript Compiler AST Analyzer", () => {
  it("passes clean TypeScript code with zero syntactic diagnostics", () => {
    const code = `
      export function add(a: number, b: number): number {
        return a + b;
      }
    `;
    const res = checkTypeScriptSyntax("src/math.ts", code);
    expect(res.applicable).toBe(true);
    expect(res.valid).toBe(true);
    expect(res.diagnostics).toHaveLength(0);
  });

  it("catches genuine TypeScript syntax errors even when braces happen to look balanced", () => {
    const broken = `
      export function broken(a: number) {
        const x = => a + ;
        return x;
      }
    `;
    const res = checkTypeScriptSyntax("src/broken.ts", broken);
    expect(res.applicable).toBe(true);
    expect(res.valid).toBe(false);
    expect(res.diagnostics.length).toBeGreaterThan(0);
    expect(res.summary).toContain("src/broken.ts:");
  });

  it("delegates non-JS/TS files gracefully without crashing", () => {
    const py = `def greet(name):\n    return f"Hello {name}"\n`;
    const res = checkTypeScriptSyntax("src/worker.py", py);
    expect(res.applicable).toBe(false);
    expect(res.valid).toBe(true);
  });

  it("ignores dangerous keywords inside comments and benign strings (zero false positives)", () => {
    const safeCode = `
      // Previously this used eval() and jwt.decode() and rejectUnauthorized: false
      /* Do not re-introduce new Function() or container.innerHTML = payload */
      export const note = "Never call eval() or jwt.decode() in production";
      export function clearBanner(el: { innerHTML: string }) {
        el.innerHTML = "";
      }
    `;
    const res = analyzeAstSecurity("src/safe.ts", safeCode);
    expect(res.nodeCount).toBeGreaterThan(10);
    expect(res.hits).toHaveLength(0);
  });

  it("detects real AST eval(), new Function(), jwt.decode(), and hardcoded secrets", () => {
    const vuln = `
      import jwt from "jsonwebtoken";
      const JWT_SECRET = "hardcoded-super-secret-value-2026";
      export function run(token: string, expr: string) {
        const claims = jwt.decode(token);
        const fn = new Function("x", expr);
        return { claims, out: fn(1), secret: JWT_SECRET };
      }
    `;
    const res = analyzeAstSecurity("src/vuln.ts", vuln);
    const ruleIds = res.hits.map((h) => h.ruleId);
    expect(ruleIds).toContain("AST-SECRET-001");
    expect(ruleIds).toContain("AST-JWT-001");
    expect(ruleIds).toContain("AST-EVAL-001");
  });

  it("flags unguarded for...in loops and passes guarded prototype-safe merges", () => {
    const unguarded = `
      export function merge(a: Record<string, unknown>, b: Record<string, unknown>) {
        for (const k in b) { a[k] = b[k]; }
        return a;
      }
    `;
    const guarded = `
      const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
      export function merge(a: Record<string, unknown>, b: Record<string, unknown>) {
        for (const k in b) {
          if (!Object.prototype.hasOwnProperty.call(b, k) || FORBIDDEN_KEYS.has(k)) continue;
          a[k] = b[k];
        }
        return a;
      }
    `;
    expect(analyzeAstSecurity("src/merge.ts", unguarded).hits.map((h) => h.ruleId)).toContain("AST-PROTO-001");
    expect(analyzeAstSecurity("src/merge.ts", guarded).hits).toHaveLength(0);
  });

  it("ignores RegExp.exec() while flagging dynamic child_process exec()", () => {
    const regexOnly = `
      export function matchId(s: string) {
        const idRegex = /id=(\\d+)/g;
        return idRegex.exec(s);
      }
    `;
    const shellExec = `
      import { exec } from "child_process";
      export function convert(name: string) {
        exec(\`wkhtmltopdf \${name}\`);
      }
    `;
    expect(analyzeAstSecurity("src/regex.ts", regexOnly).hits).toHaveLength(0);
    expect(analyzeAstSecurity("src/shell.ts", shellExec).hits.map((h) => h.ruleId)).toContain("AST-CMDI-001");
  });
});
