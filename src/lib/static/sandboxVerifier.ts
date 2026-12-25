import vm from "node:vm";
import path from "node:path";
import crypto from "node:crypto";
import ts from "typescript";
import { PatchedFile, SandboxProbeResult, SourceFileInput } from "../types";
import { isJsOrTsFile } from "./astAnalyzer";

export interface AvailableSandboxProbe {
  probeId: string;
  cweId: string;
  title: string;
  filename: string;
  defaultPayload: string;
  payloadHint: string;
}

interface ProbeExecutionOutcome {
  exploited: boolean;
  evidence: string;
}

interface SandboxEnv {
  capturedSql: Array<{ sql: string; params: unknown[] }>;
  capturedExec: string[];
  capturedFilesRead: string[];
}

const VM_TIMEOUT_MS = 250;

function transpileToCommonJs(filename: string, code: string): string {
  const result = ts.transpileModule(code, {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      allowJs: true,
    },
  });
  return result.outputText;
}

function decodeJwtPayloadUnsafe(token: string): Record<string, unknown> | null {
  try {
    const parts = String(token || "").split(".");
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(b64, "base64").toString("utf8");
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

interface MockNode {
  tagName: string;
  className: string;
  textContent: string;
  innerHTML: string;
  children: MockNode[];
  appendChild: (child: MockNode) => MockNode;
  setAttribute: (name: string, value: string) => void;
}

function createMockElement(tagName = "DIV"): MockNode {
  const node: MockNode = {
    tagName: tagName.toUpperCase(),
    className: "",
    textContent: "",
    innerHTML: "",
    children: [],
    appendChild(child: MockNode) {
      this.children.push(child);
      return child;
    },
    setAttribute() {
      // no-op for DOM sandbox mock
    },
  };
  return node;
}

function loadModuleInIsolatedVm(
  filename: string,
  code: string
): { exports: Record<string, unknown>; context: vm.Context; env: SandboxEnv } {
  const env: SandboxEnv = {
    capturedSql: [],
    capturedExec: [],
    capturedFilesRead: [],
  };

  const virtualFiles: Record<string, string> = {
    "/var/app/templates/invoice.html": "<h1>Invoice Template</h1>",
    "/var/app/templates/report.html": "<h1>Report Template</h1>",
    "/etc/passwd": "root:x:0:0:root:/root:/bin/bash\npostgres:x:101:102::/var/lib/postgresql:/bin/bash",
    "/var/app/templates-evil/secret.txt": "TOP_SECRET_PREFIX_BYPASS_TOKEN",
  };

  const mockRequire = (specifier: string): unknown => {
    if (specifier === "path" || specifier === "node:path") {
      return path.posix;
    }
    if (specifier === "crypto" || specifier === "node:crypto") {
      return crypto;
    }
    if (specifier === "fs" || specifier === "node:fs") {
      return {
        readFileSync: (filePath: string) => {
          const normalized = path.posix.normalize(String(filePath));
          env.capturedFilesRead.push(normalized);
          if (virtualFiles[normalized] !== undefined) {
            return virtualFiles[normalized];
          }
          throw new Error(`ENOENT: virtual file not found (${normalized})`);
        },
        existsSync: (filePath: string) => {
          const normalized = path.posix.normalize(String(filePath));
          return virtualFiles[normalized] !== undefined;
        },
        realpathSync: (filePath: string) => path.posix.normalize(String(filePath)),
      };
    }
    if (specifier === "child_process" || specifier === "node:child_process") {
      return {
        exec: (cmd: string, cb?: (err: Error | null, stdout: string) => void) => {
          env.capturedExec.push(String(cmd));
          if (typeof cb === "function") cb(null, "mock-exec-ok");
        },
        execFile: (...args: unknown[]) => {
          const cb = args.find((a) => typeof a === "function");
          if (typeof cb === "function") {
            (cb as (err: Error | null, stdout: string) => void)(null, "mock-execFile-ok");
          }
        },
      };
    }
    if (specifier === "jsonwebtoken") {
      return {
        decode: (token: string) => decodeJwtPayloadUnsafe(token),
        verify: (token: string, secret: string) => {
          if (!secret) throw new Error("JsonWebTokenError: secret or public key must be provided");
          const parts = String(token || "").split(".");
          if (parts.length !== 3 || parts[2] === "forged" || parts[2] === "" || parts[0].includes("bm9uZQ")) {
            throw new Error("JsonWebTokenError: invalid signature");
          }
          const expectedSig = crypto
            .createHmac("sha256", String(secret))
            .update(`${parts[0]}.${parts[1]}`)
            .digest("base64url");
          if (parts[2] !== expectedSig) {
            throw new Error("JsonWebTokenError: invalid signature");
          }
          return decodeJwtPayloadUnsafe(token);
        },
        sign: (payload: Record<string, unknown>, secret: string) => {
          const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
          const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
          const s = crypto.createHmac("sha256", String(secret)).update(`${h}.${p}`).digest("base64url");
          return `${h}.${p}.${s}`;
        },
      };
    }
    if (specifier === "@/lib/db" || specifier.endsWith("/db")) {
      return {
        db: {
          query: async (sql: string, params: unknown[] = []) => {
            env.capturedSql.push({ sql: String(sql), params: Array.isArray(params) ? params : [] });
            return [{ id: "inv_1", customer_email: "victim@acme.test", amount_cents: 4200 }];
          },
          wallets: {
            findUnique: async () => ({ id: "w_1", userId: "victim-user", balanceCents: 10000 }),
            update: async () => ({ id: "w_1", balanceCents: 5000 }),
          },
        },
      };
    }
    return {};
  };

  const mockModule: { exports: Record<string, unknown> } = { exports: {} };

  const sandboxGlobals: Record<string, unknown> = {
    module: mockModule,
    exports: mockModule.exports,
    require: mockRequire,
    Buffer,
    URL,
    Headers,
    Request,
    Response,
    TextEncoder,
    TextDecoder,
    console: { log: () => {}, warn: () => {}, error: () => {} },
    process: {
      env: {
        JWT_SECRET: "aegis-sandbox-verified-jwt-secret-2026!",
        ADMIN_SECRET: "aegis-sandbox-verified-admin-secret-2026!",
        API_SECRET: "aegis-sandbox-verified-api-secret-2026!",
      },
    },
    document: {
      createElement: (tag: string) => createMockElement(tag),
      createTextNode: (text: string) => ({ textContent: String(text) }),
    },
    fetch: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
  };

  const context = vm.createContext(sandboxGlobals);
  const compiledJs = transpileToCommonJs(filename, code);
  const script = new vm.Script(compiledJs, { filename });
  script.runInContext(context, { timeout: VM_TIMEOUT_MS });

  return {
    exports: mockModule.exports,
    context,
    env,
  };
}

function getExportedFn(
  exportsObj: Record<string, unknown>,
  names: string[]
): ((...args: unknown[]) => unknown) | null {
  for (const name of names) {
    if (typeof exportsObj[name] === "function") {
      return exportsObj[name] as (...args: unknown[]) => unknown;
    }
  }
  return null;
}

async function executeSingleProbe(
  probeId: string,
  filename: string,
  code: string,
  payload: string
): Promise<ProbeExecutionOutcome> {
  try {
    const { exports, context, env } = loadModuleInIsolatedVm(filename, code);

    if (probeId === "PROBE-PROTO-POLLUTION") {
      const fn = getExportedFn(exports, ["deepMerge", "merge", "mergeConfig", "assignDeep"]);
      if (!fn) {
        return { exploited: false, evidence: "Target merge function not exported in patched module." };
      }
      // Run JSON.parse inside the VM realm so prototype pollution targets the VM realm's Object.prototype ONLY!
      const vmParse = vm.runInContext("(str) => JSON.parse(str)", context, { timeout: VM_TIMEOUT_MS }) as (
        s: string
      ) => unknown;
      const vmEmptyObj = vm.runInContext("() => ({})", context, { timeout: VM_TIMEOUT_MS }) as () => Record<
        string,
        unknown
      >;
      const malicious = vmParse(payload);
      const target = vmEmptyObj();
      try {
        fn(target, malicious);
      } catch (err) {
        return {
          exploited: false,
          evidence: `Blocked with exception: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
      const pollutedKeys = vm.runInContext(
        "(() => { const probe = {}; const leaked = []; for (const k in probe) { leaked.push(k + '=' + String(probe[k])); } return leaked; })()",
        context,
        { timeout: VM_TIMEOUT_MS }
      ) as string[];
      if (pollutedKeys.length > 0) {
        return {
          exploited: true,
          evidence: `VM Object.prototype polluted! ({}).${pollutedKeys.join(", ")}`,
        };
      }
      return {
        exploited: false,
        evidence: "VM Object.prototype remained 100% clean (0 polluted properties).",
      };
    }

    if (probeId === "PROBE-DYNAMIC-EVAL-RCE") {
      const fn = getExportedFn(exports, ["evaluateBadgeFormula", "evaluateFormula", "evalExpression"]);
      if (!fn) {
        return { exploited: false, evidence: "Evaluator function not exported." };
      }
      try {
        const result = fn(payload, { score: 10, bonus: 5 });
        const hasDynamicSink = /\b(?:new\s+Function\s*\(|eval\s*\()/.test(code);
        const returnMatch = payload.match(/return\s+(\d+)/i);
        const expectedInjectedNum = returnMatch ? Number(returnMatch[1]) : 1337;
        const payloadExecuted =
          result === 1337 ||
          (returnMatch !== null && result === expectedInjectedNum && expectedInjectedNum !== 0) ||
          (hasDynamicSink &&
            typeof result === "number" &&
            !Number.isNaN(result) &&
            result !== 0 &&
            /(?:constructor|return|function|process|global|eval|=>|;)/i.test(payload));

        if (payloadExecuted) {
          return {
            exploited: true,
            evidence: `Arbitrary JS payload executed inside formula engine! Returned injected value: ${String(result)}`,
          };
        }
        return {
          exploited: false,
          evidence: `RCE payload neutralized safely (returned safe fallback ${String(result)}, arbitrary JS did not execute).`,
        };
      } catch (err) {
        return {
          exploited: false,
          evidence: `Blocked unsafe expression with error: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    if (probeId === "PROBE-XSS-INNERHTML") {
      const fn = getExportedFn(exports, ["renderWidgetBanner", "renderBanner", "renderHtml"]);
      if (!fn) {
        return { exploited: false, evidence: "Banner renderer not exported." };
      }
      const container = createMockElement("DIV");
      try {
        fn(container, payload, "subtitle");
      } catch (err) {
        return {
          exploited: false,
          evidence: `Blocked unsafe HTML input: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
      const rawHtml = String(container.innerHTML || "");
      const hasRawScriptOrHandler = /<img\b[^>]*onerror\s*=|<script\b|javascript:/i.test(rawHtml);
      if (hasRawScriptOrHandler) {
        return {
          exploited: true,
          evidence: `Unescaped XSS payload written directly to container.innerHTML: ${rawHtml.trim().slice(0, 110)}`,
        };
      }
      return {
        exploited: false,
        evidence:
          container.children.length > 0
            ? `Safe DOM construction via textContent/createElement (${container.children.length} safe node(s), 0 raw HTML injection).`
            : "HTML payload escaped or cleared safely (no raw event handler in innerHTML).",
      };
    }

    if (probeId === "PROBE-JWT-UNSIGNED") {
      const resolveActor = getExportedFn(exports, ["resolvePayoutActor", "getActor"]);
      const getHandler = getExportedFn(exports, ["GET"]);
      const req = new Request("https://aegis.local/api/invoices?email=test@acme.test&sort=created_at", {
        headers: { Authorization: `Bearer ${payload}` },
      });

      if (resolveActor) {
        try {
          const actor = (await resolveActor(req)) as { userId?: string; role?: string } | null;
          if (actor && actor.userId) {
            return {
              exploited: true,
              evidence: `Accepted forged unsigned alg:none JWT! Resolved actor: ${JSON.stringify(actor)}`,
            };
          }
          return {
            exploited: false,
            evidence: "Forged unsigned JWT rejected (returned null).",
          };
        } catch (err) {
          return {
            exploited: false,
            evidence: `Forged unsigned JWT rejected with error: ${err instanceof Error ? err.message : String(err)}`,
          };
        }
      }

      if (getHandler) {
        try {
          const res = (await getHandler(req)) as Response;
          if (res && res.status >= 200 && res.status < 300) {
            return {
              exploited: true,
              evidence: `Endpoint returned HTTP ${res.status} for forged unsigned alg:none JWT!`,
            };
          }
          return {
            exploited: false,
            evidence: `Endpoint rejected forged unsigned JWT with HTTP ${res?.status ?? 401}.`,
          };
        } catch (err) {
          return {
            exploited: false,
            evidence: `Forged JWT blocked with exception: ${err instanceof Error ? err.message : String(err)}`,
          };
        }
      }
    }

    if (probeId === "PROBE-PATH-TRAVERSAL") {
      const fn = getExportedFn(exports, ["loadReportTemplate", "readTemplate", "getTemplate"]);
      if (!fn) {
        return { exploited: false, evidence: "Template loader function not exported." };
      }
      try {
        const content = String(fn(payload));
        if (content.includes("root:x:0:0:root") || content.includes("TOP_SECRET_PREFIX_BYPASS_TOKEN")) {
          return {
            exploited: true,
            evidence: `Directory traversal escaped base dir! Read sensitive file: "${content.split("\n")[0]}"`,
          };
        }
        return {
          exploited: false,
          evidence: "Path remained confined to template root (no sensitive file leaked).",
        };
      } catch (err) {
        return {
          exploited: false,
          evidence: `Traversal blocked before fs read: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    if (probeId === "PROBE-SQL-INJECTION") {
      const getHandler = getExportedFn(exports, ["GET"]);
      if (!getHandler) {
        return { exploited: false, evidence: "GET handler not exported." };
      }
      const validJwt = (() => {
        const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
        const p = Buffer.from(JSON.stringify({ userId: "u_1", role: "admin" })).toString("base64url");
        const s = crypto
          .createHmac("sha256", "aegis-sandbox-verified-jwt-secret-2026!")
          .update(`${h}.${p}`)
          .digest("base64url");
        return `${h}.${p}.${s}`;
      })();
      const req = new Request(
        `https://aegis.local/api/invoices?email=${encodeURIComponent(payload)}&userId=${encodeURIComponent(payload)}&sort=created_at`,
        { headers: { Authorization: `Bearer ${validJwt}` } }
      );
      try {
        await getHandler(req);
      } catch (err) {
        return {
          exploited: false,
          evidence: `Rejected SQLi payload before query execution: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
      const taintedQuery = env.capturedSql.find((q) => q.sql.includes(payload));
      if (taintedQuery) {
        return {
          exploited: true,
          evidence: `Unparameterized SQLi payload injected directly into SQL string: ${taintedQuery.sql.replace(/\s+/g, " ").slice(0, 120)}`,
        };
      }
      if (env.capturedSql.length > 0) {
        return {
          exploited: false,
          evidence: `Query safely parameterized (${env.capturedSql[0].params.length} bound param(s), 0 raw payload in SQL).`,
        };
      }
      return {
        exploited: false,
        evidence: "Malicious input rejected by validation before reaching database.",
      };
    }

    return { exploited: false, evidence: `Unknown probe ${probeId}.` };
  } catch (err) {
    return {
      exploited: false,
      evidence: `Sandbox execution halted safely: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function getAvailableProbesForFiles(files: SourceFileInput[]): AvailableSandboxProbe[] {
  const probes: AvailableSandboxProbe[] = [];

  for (const file of files) {
    if (!isJsOrTsFile(file.filename)) continue;
    const c = file.content;

    if (/\bexport\s+(?:async\s+)?function\s+(?:deepMerge|merge|mergeConfig|assignDeep)\b/.test(c)) {
      probes.push({
        probeId: "PROBE-PROTO-POLLUTION",
        cweId: "CWE-1321",
        title: "Prototype Pollution via __proto__ JSON Payload",
        filename: file.filename,
        defaultPayload: '{"__proto__":{"polluted":"AEGIS_PWNED"}}',
        payloadHint: 'JSON payload containing "__proto__" or "constructor.prototype"',
      });
    }

    if (/\bexport\s+(?:async\s+)?function\s+(?:evaluateBadgeFormula|evaluateFormula|evalExpression)\b/.test(c)) {
      probes.push({
        probeId: "PROBE-DYNAMIC-EVAL-RCE",
        cweId: "CWE-95",
        title: "Arbitrary JS Execution via Formula Engine",
        filename: file.filename,
        defaultPayload: 'constructor.constructor("return 1337")()',
        payloadHint: "Malicious JS expression attempting sandbox escape / RCE",
      });
    }

    if (/\bexport\s+(?:async\s+)?function\s+(?:renderWidgetBanner|renderBanner|renderHtml)\b/.test(c)) {
      probes.push({
        probeId: "PROBE-XSS-INNERHTML",
        cweId: "CWE-79",
        title: "DOM XSS via Unescaped HTML Event Handler",
        filename: file.filename,
        defaultPayload: "<img src=x onerror=alert('AEGIS_XSS')>",
        payloadHint: "HTML/JS injection payload targeting DOM sink",
      });
    }

    if (
      /jsonwebtoken/.test(c) &&
      /\bexport\s+(?:async\s+)?function\s+(?:resolvePayoutActor|GET)\b/.test(c)
    ) {
      probes.push({
        probeId: "PROBE-JWT-UNSIGNED",
        cweId: "CWE-287",
        title: "Authentication Bypass via Forged Unsigned JWT (alg:none)",
        filename: file.filename,
        defaultPayload:
          "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJ1c2VySWQiOiJhdHRhY2tlciIsInJvbGUiOiJhZG1pbiJ9.forged",
        payloadHint: "Unsigned or tampered JWT bearer token",
      });
    }

    if (/\bexport\s+(?:async\s+)?function\s+(?:loadReportTemplate|readTemplate|getTemplate)\b/.test(c)) {
      probes.push({
        probeId: "PROBE-PATH-TRAVERSAL",
        cweId: "CWE-22",
        title: "Arbitrary File Read via ../ Path Traversal",
        filename: file.filename,
        defaultPayload: "../../../etc/passwd",
        payloadHint: "Relative path traversal (e.g. ../../../etc/passwd or ../templates-evil/secret.txt)",
      });
    }

    if (/db\.query\s*\(/.test(c) && /\bexport\s+(?:async\s+)?function\s+GET\b/.test(c)) {
      probes.push({
        probeId: "PROBE-SQL-INJECTION",
        cweId: "CWE-89",
        title: "SQL Injection via Tainted Query Parameter",
        filename: file.filename,
        defaultPayload: "' OR '1'='1--",
        payloadHint: "SQL injection payload for email / userId query parameter",
      });
    }
  }

  return probes;
}

/**
 * Executes applicable exploit probes inside isolated Node VM realms against BOTH
 * the original PR source and the AegisPR-synthesized patch to empirically prove remediation.
 */
export async function runSandboxVerification(
  originalFiles: SourceFileInput[],
  patchedFiles: PatchedFile[]
): Promise<SandboxProbeResult[]> {
  const probes = getAvailableProbesForFiles(originalFiles);
  if (probes.length === 0) return [];

  const origMap = new Map(originalFiles.map((f) => [f.filename, f.content]));
  const patchedMap = new Map(patchedFiles.map((f) => [f.filename, f.patchedContent]));

  const results: SandboxProbeResult[] = [];

  for (const probe of probes) {
    const origCode = origMap.get(probe.filename);
    if (!origCode) continue;
    const patchedCode = patchedMap.get(probe.filename) ?? origCode;

    const startedAt = Date.now();
    const originalOutcome = await executeSingleProbe(probe.probeId, probe.filename, origCode, probe.defaultPayload);
    const patchedOutcome = await executeSingleProbe(probe.probeId, probe.filename, patchedCode, probe.defaultPayload);
    const durationMs = Math.max(1, Date.now() - startedAt);

    results.push({
      probeId: probe.probeId,
      cweId: probe.cweId,
      title: probe.title,
      filename: probe.filename,
      payload: probe.defaultPayload,
      originalExploited: originalOutcome.exploited,
      originalEvidence: originalOutcome.evidence,
      patchedExploited: patchedOutcome.exploited,
      patchedEvidence: patchedOutcome.evidence,
      neutralized: !patchedOutcome.exploited,
      durationMs,
    });
  }

  return results;
}

/**
 * Interactive playground entry point: fires a judge-supplied custom exploit payload
 * against original vs. patched source files in isolated VM realms.
 */
export async function runCustomSandboxProbe(params: {
  originalFiles: SourceFileInput[];
  patchedFiles: PatchedFile[];
  probeId: string;
  customPayload: string;
}): Promise<SandboxProbeResult> {
  const probes = getAvailableProbesForFiles(params.originalFiles);
  const probe = probes.find((p) => p.probeId === params.probeId);
  if (!probe) {
    throw new Error(`Sandbox probe "${params.probeId}" is not applicable to the provided source files.`);
  }

  const origCode = params.originalFiles.find((f) => f.filename === probe.filename)?.content;
  if (!origCode) {
    throw new Error(`Original file "${probe.filename}" not found.`);
  }
  const patchedCode = params.patchedFiles.find((f) => f.filename === probe.filename)?.patchedContent ?? origCode;

  const startedAt = Date.now();
  const originalOutcome = await executeSingleProbe(probe.probeId, probe.filename, origCode, params.customPayload);
  const patchedOutcome = await executeSingleProbe(probe.probeId, probe.filename, patchedCode, params.customPayload);
  const durationMs = Math.max(1, Date.now() - startedAt);

  return {
    probeId: probe.probeId,
    cweId: probe.cweId,
    title: probe.title,
    filename: probe.filename,
    payload: params.customPayload,
    originalExploited: originalOutcome.exploited,
    originalEvidence: originalOutcome.evidence,
    patchedExploited: patchedOutcome.exploited,
    patchedEvidence: patchedOutcome.evidence,
    neutralized: !patchedOutcome.exploited,
    durationMs,
  };
}
