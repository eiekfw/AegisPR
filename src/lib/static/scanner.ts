import {
  DeterministicCheckItem,
  DeterministicGateResult,
  PatchedFile,
  Severity,
  SourceFileInput,
  StaticSignal,
} from "../types";
import { analyzeAstSecurity, checkTypeScriptSyntax } from "./astAnalyzer";
import { runSandboxVerification } from "./sandboxVerifier";

interface StaticRule {
  ruleId: string;
  cweId: string;
  owasp: string;
  severity: Severity;
  title: string;
  detail: string;
  pattern: RegExp;
  negativeContext?: RegExp;
}

const STATIC_RULES: StaticRule[] = [
  {
    ruleId: "AEGIS-SQLI-001",
    cweId: "CWE-89",
    owasp: "A03:2021 Injection",
    severity: "CRITICAL",
    title: "SQL Query String Interpolation",
    detail: "Dynamic template interpolation inside a SQL statement enables SQL injection.",
    pattern: /(?:SELECT\b[\s\S]{0,140}?\b(?:FROM|WHERE)\b|INSERT\s+INTO\b[\s\S]{0,120}?\bVALUES\b|UPDATE\s+\w+\s+SET\b|DELETE\s+FROM\b)(?:(?!ORDER\s+BY)[^;`]){0,140}\$\{[^}]+\}/i,
  },
  {
    ruleId: "AEGIS-SQLI-002",
    cweId: "CWE-89",
    owasp: "A03:2021 Injection",
    severity: "HIGH",
    title: "Unvalidated Dynamic ORDER BY Clause",
    detail: "Interpolating user input directly into ORDER BY cannot be parameterized and requires a strict allowlist.",
    pattern: /ORDER\s+BY\s+\$\{[^}]+\}/i,
    negativeContext: /(ALLOWED_SORT|SORT_ALLOWLIST|VALID_SORT|ALLOWED_COLUMNS|SORT_COLUMNS|ALLOWED_ORDER)/i,
  },
  {
    ruleId: "AEGIS-AUTH-001",
    cweId: "CWE-287",
    owasp: "A07:2021 Identification and Authentication Failures",
    severity: "CRITICAL",
    title: "Unverified JWT Decode Used for Auth",
    detail: "jwt.decode() parses the token payload without verifying the cryptographic signature. Use jwt.verify() instead.",
    pattern: /\bjwt\.decode\s*\(/,
  },
  {
    ruleId: "AEGIS-SEC-001",
    cweId: "CWE-798",
    owasp: "A02:2021 Cryptographic Failures",
    severity: "CRITICAL",
    title: "Hardcoded Cryptographic Secret or API Key",
    detail: "Secrets must be loaded from environment variables or a secret manager rather than hardcoded in source.",
    pattern: /\b(JWT_SECRET|API_SECRET|ADMIN_SECRET|PRIVATE_KEY|SECRET_KEY)\s*=\s*["'`][^"'`]{8,}["'`]/i,
  },
  {
    ruleId: "AEGIS-AUTH-002",
    cweId: "CWE-208",
    owasp: "A07:2021 Identification and Authentication Failures",
    severity: "HIGH",
    title: "Non-Constant-Time Secret Comparison",
    detail: "Comparing secrets with == or === exposes timing side-channels and weak type coercion. Use crypto.timingSafeEqual.",
    pattern: /\b(?:adminSecret|jwtSecret|apiSecret|webhookSecret|secret|password|signature|hmac|authToken|apiToken)\w*\s*==(?!=)\s*(?!null\b|undefined\b|""|'')/i,
  },
  {
    ruleId: "AEGIS-CMDI-001",
    cweId: "CWE-78",
    owasp: "A03:2021 Injection",
    severity: "CRITICAL",
    title: "OS Command Injection via Shell Execution",
    detail: "Passing interpolated strings to exec()/execSync() spawns a shell and enables arbitrary command execution. Use execFile() with argument arrays.",
    pattern: /\bexec(?:Sync)?\s*\(\s*(?:`[^`]*\$\{|cmd\b)/,
  },
  {
    ruleId: "AEGIS-PATH-001",
    cweId: "CWE-22",
    owasp: "A01:2021 Broken Access Control",
    severity: "HIGH",
    title: "Potential Path Traversal in File Read",
    detail: "path.join() with untrusted input does not block '../' escapes unless resolved and verified against a base directory prefix.",
    pattern: /path\.join\s*\([^)]+\)[\s\S]{0,120}fs\.(?:readFileSync|readFile|createReadStream)/,
    negativeContext: /startsWith\s*\(\s*path\.resolve|path\.relative\s*\(/,
  },
  {
    ruleId: "AEGIS-SSRF-001",
    cweId: "CWE-918",
    owasp: "A10:2021 Server-Side Request Forgery",
    severity: "HIGH",
    title: "Unvalidated Outbound Fetch (SSRF Risk)",
    detail: "Fetching a caller-supplied URL without scheme/host/private-IP validation allows attackers to access cloud metadata or internal services.",
    pattern: /\bfetch\s*\(\s*(?:targetUrl|url|webhookUrl|endpoint)\b/,
    negativeContext: /(isPrivate|isBlocked|allowedHosts|validateUrl|assertSafeUrl|169\.254)/i,
  },
  {
    ruleId: "AEGIS-EVAL-001",
    cweId: "CWE-95",
    owasp: "A03:2021 Injection",
    severity: "CRITICAL",
    title: "Dynamic Code Evaluation via eval / new Function",
    detail: "Evaluating untrusted strings via eval() or new Function() enables Remote Code Execution / XSS.",
    pattern: /\b(?:new\s+Function\s*\(|eval\s*\()/,
  },
  {
    ruleId: "AEGIS-XSS-001",
    cweId: "CWE-79",
    owasp: "A03:2021 Injection",
    severity: "HIGH",
    title: "Unsanitized HTML Sink (innerHTML / dangerouslySetInnerHTML)",
    detail: "Injecting unescaped strings into innerHTML or dangerouslySetInnerHTML enables Cross-Site Scripting (XSS).",
    pattern: /\.innerHTML\s*=(?!\s*(?:""|''|``)\s*(?:;|$|\r?\n))|dangerouslySetInnerHTML/,
    negativeContext: /(DOMPurify|sanitizeHtml|escapeHtml)/i,
  },
  {
    ruleId: "AEGIS-PROTO-001",
    cweId: "CWE-1321",
    owasp: "A08:2021 Software and Data Integrity Failures",
    severity: "HIGH",
    title: "Prototype Pollution in Recursive Object Merge",
    detail: "Iterating over untrusted object keys without filtering '__proto__', 'constructor', and 'prototype' enables Prototype Pollution.",
    pattern: /for\s*\(\s*(?:const|let|var)\s+\w+\s+in\s+\w+\s*\)/,
    negativeContext: /(__proto__|Object\.prototype\.hasOwnProperty|FORBIDDEN_KEYS|BLOCKED_KEYS)/,
  },
  {
    ruleId: "AEGIS-RACE-001",
    cweId: "CWE-362",
    owasp: "A04:2021 Insecure Design",
    severity: "HIGH",
    title: "Non-Transactional Check-Then-Act Balance Mutation",
    detail: "Reading balance, performing an external I/O call, and then updating balance without atomic transaction/optimistic lock enables double-spend race conditions.",
    pattern: /balanceCents\s*<\s*amountCents[\s\S]{0,750}balanceCents\s*-\s*amountCents/,
    negativeContext: /(\$transaction|decrement|SELECT[\s\S]{0,40}FOR UPDATE|version)/i,
  },
  {
    ruleId: "AEGIS-TLS-001",
    cweId: "CWE-295",
    owasp: "A02:2021 Cryptographic Failures",
    severity: "HIGH",
    title: "TLS Certificate Validation Disabled",
    detail: "Setting rejectUnauthorized: false disables certificate checks and permits MitM attacks.",
    pattern: /rejectUnauthorized\s*:\s*false/,
  },
];

function findLineNumber(content: string, matchIndex: number): number {
  return content.slice(0, matchIndex).split("\n").length;
}

export function scanFilesDeterministically(files: SourceFileInput[]): StaticSignal[] {
  const signals: StaticSignal[] = [];
  let counter = 1;

  for (const file of files) {
    const content = file.content;
    const lines = content.split("\n");

    for (const rule of STATIC_RULES) {
      if (rule.negativeContext && rule.negativeContext.test(content)) {
        continue;
      }

      const flags = rule.pattern.flags.includes("g")
        ? rule.pattern.flags
        : `${rule.pattern.flags}g`;
      const regex = new RegExp(rule.pattern.source, flags);

      let match: RegExpExecArray | null;
      while ((match = regex.exec(content)) !== null) {
        const line = findLineNumber(content, match.index);
        const snippet = (lines[line - 1] || match[0]).trim().slice(0, 140);
        signals.push({
          id: `SIG-${String(counter).padStart(3, "0")}`,
          ruleId: rule.ruleId,
          cweId: rule.cweId,
          owasp: rule.owasp,
          severity: rule.severity,
          filename: file.filename,
          line,
          snippet,
          title: rule.title,
          detail: rule.detail,
        });
        counter += 1;
        // Avoid duplicate flooding from same rule on same file
        break;
      }
    }
  }

  return signals;
}

export function checkBalancedSyntax(code: string): { valid: boolean; reason: string } {
  const stack: string[] = [];
  const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1];
    const prev = code[i - 1];

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inSingle) {
      if (ch === "'" && prev !== "\\") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && prev !== "\\") inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === "`" && prev !== "\\") inTemplate = false;
      continue;
    }

    if (ch === "/" && next === "/") {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i++;
      continue;
    }
    // Skip JS/TS regex literals like /['"&<>()]/g so quotes/parens inside regexes do not corrupt delimiter tracking
    if (ch === "/" && next !== "/" && next !== "*") {
      let j = i - 1;
      while (j >= 0 && /\s/.test(code[j])) j--;
      const prevNonSpace = j >= 0 ? code[j] : "";
      const canStartRegex =
        prevNonSpace === "" ||
        "(=[,;:!&|?{}\n".includes(prevNonSpace) ||
        /\b(?:return|case|throw|in|of|typeof|instanceof)$/.test(code.slice(Math.max(0, j - 12), j + 1));
      if (canStartRegex) {
        let inCharClass = false;
        let k = i + 1;
        let closed = false;
        while (k < code.length && code[k] !== "\n") {
          if (code[k] === "\\") {
            k += 2;
            continue;
          }
          if (code[k] === "[") inCharClass = true;
          else if (code[k] === "]") inCharClass = false;
          else if (code[k] === "/" && !inCharClass) {
            closed = true;
            break;
          }
          k++;
        }
        if (closed) {
          i = k;
          continue;
        }
      }
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === "`") {
      inTemplate = true;
      continue;
    }

    if (ch === "(" || ch === "[" || ch === "{") {
      stack.push(ch);
    } else if (ch === ")" || ch === "]" || ch === "}") {
      const top = stack.pop();
      if (top !== pairs[ch]) {
        return {
          valid: false,
          reason: `Unbalanced delimiter '${ch}' detected near character offset ${i}.`,
        };
      }
    }
  }

  if (stack.length > 0) {
    return {
      valid: false,
      reason: `Unclosed delimiter(s) remaining at EOF: ${stack.join(", ")}`,
    };
  }

  return { valid: true, reason: "All brackets, braces, and parentheses are balanced." };
}

const LAZY_TRUNCATION_PATTERNS = [
  /\/\/\s*\.\.\.\s*(rest of|existing|unchanged|remaining)/i,
  /\/\*\s*\.\.\.\s*(rest|existing|unchanged)/i,
  /TODO:\s*implement\s+security/i,
];

export function runDeterministicGate(
  originalFiles: SourceFileInput[],
  patchedFiles: PatchedFile[],
  originalSignals: StaticSignal[]
): DeterministicGateResult {
  const checks: DeterministicCheckItem[] = [];
  const origByName = new Map(originalFiles.map((f) => [f.filename, f]));

  if (patchedFiles.length === 0) {
    checks.push({
      name: "Non-Empty Patch Set",
      passed: false,
      detail: "Patch synthesizer returned zero patched files.",
    });
    return { passed: false, residualSignals: originalSignals, checks };
  }

  let hasAnyDiff = false;
  let totalAstDiagnostics = 0;
  const mergedForScan: SourceFileInput[] = originalFiles.map((orig) => {
    const patched = patchedFiles.find((p) => p.filename === orig.filename);
    return patched
      ? { ...orig, content: patched.patchedContent }
      : orig;
  });

  for (const pf of patchedFiles) {
    const orig = origByName.get(pf.filename);
    if (orig && orig.content.trim() !== pf.patchedContent.trim()) {
      hasAnyDiff = true;
    }

    // Check 1: Non-empty & Anti-truncation
    const lazyMatch = LAZY_TRUNCATION_PATTERNS.find((rx) => rx.test(pf.patchedContent));
    const origLineCount = orig ? orig.content.split("\n").length : 0;
    const patchedLineCount = pf.patchedContent.split("\n").length;
    const suspiciousShrink = origLineCount >= 15 && patchedLineCount < origLineCount * 0.45;

    checks.push({
      name: "Anti-Truncation & Completeness Guard",
      filename: pf.filename,
      passed: !lazyMatch && !suspiciousShrink && pf.patchedContent.trim().length > 20,
      detail: lazyMatch
        ? `Detected placeholder truncation comment (${lazyMatch.source}). Full file output is required.`
        : suspiciousShrink
          ? `Patched file shrank from ${origLineCount} lines to ${patchedLineCount} lines (>55% loss).`
          : `Complete file verified (${patchedLineCount} lines).`,
    });

    // Check 2: Real TypeScript Compiler AST Syntax Check (with delimiter balance fallback for non-JS/TS)
    const astSyntax = checkTypeScriptSyntax(pf.filename, pf.patchedContent);
    totalAstDiagnostics += astSyntax.diagnostics.length;
    if (astSyntax.applicable) {
      checks.push({
        name: "TypeScript Compiler AST Syntax Gate",
        filename: pf.filename,
        passed: astSyntax.valid,
        detail: astSyntax.summary,
      });
    } else {
      const syntax = checkBalancedSyntax(pf.patchedContent);
      checks.push({
        name: "Structural Syntax Balance Check",
        filename: pf.filename,
        passed: syntax.valid,
        detail: syntax.reason,
      });
    }
  }

  checks.push({
    name: "Effective Diff Verification",
    passed: hasAnyDiff,
    detail: hasAnyDiff
      ? "Patched files introduce concrete code remediations compared to baseline."
      : "No effective modifications detected relative to original files.",
  });

  // Check 3: Post-patch deterministic static + TypeScript AST security regression scan
  const residualSignals = scanFilesDeterministically(mergedForScan);
  const astHitsSummary: string[] = [];
  let totalAstNodes = 0;
  for (const file of mergedForScan) {
    const astRes = analyzeAstSecurity(file.filename, file.content);
    totalAstNodes += astRes.nodeCount;
    for (const hit of astRes.hits) {
      if (hit.severity === "CRITICAL" || hit.severity === "HIGH") {
        astHitsSummary.push(`${hit.ruleId} (${hit.cweId}) in ${file.filename}:${hit.line}`);
      }
    }
  }

  const residualCriticalOrHigh = residualSignals.filter(
    (s) => s.severity === "CRITICAL" || s.severity === "HIGH"
  );

  const combinedResidualIssues = [
    ...residualCriticalOrHigh.map((s) => `${s.ruleId} (${s.cweId}) in ${s.filename}:${s.line}`),
    ...astHitsSummary.filter((msg) => !residualCriticalOrHigh.some((s) => msg.includes(s.cweId))),
  ];

  checks.push({
    name: "Post-Patch Static & AST Sink Elimination",
    passed: combinedResidualIssues.length === 0,
    detail:
      combinedResidualIssues.length === 0
        ? `0 CRITICAL/HIGH static or AST vulnerability sinks remain (${totalAstNodes} AST nodes walked; eliminated ${originalSignals.length} baseline signal(s)).`
        : `${combinedResidualIssues.length} CRITICAL/HIGH sink(s) still present: ${combinedResidualIssues.join("; ")}`,
  });

  const passed = checks.every((c) => c.passed);
  return {
    passed,
    residualSignals,
    checks,
    astDiagnosticsCount: totalAstDiagnostics,
    sandboxProbes: [],
  };
}

/**
 * Full async Stage 4 gate: executes synchronous AST + static sink checks PLUS
 * live isolated Node VM exploit probes (BEFORE: EXPLOITED -> AFTER: NEUTRALIZED).
 */
export async function runFullVerificationGate(
  originalFiles: SourceFileInput[],
  patchedFiles: PatchedFile[],
  originalSignals: StaticSignal[]
): Promise<DeterministicGateResult> {
  const baseGate = runDeterministicGate(originalFiles, patchedFiles, originalSignals);
  const sandboxProbes = await runSandboxVerification(originalFiles, patchedFiles);

  if (sandboxProbes.length > 0) {
    const failedProbes = sandboxProbes.filter((p) => !p.neutralized);
    const exploitedBefore = sandboxProbes.filter((p) => p.originalExploited).length;
    const neutralizedCount = sandboxProbes.filter((p) => p.neutralized).length;

    baseGate.checks.push({
      name: "Isolated VM Exploit Sandbox Proof",
      passed: failedProbes.length === 0,
      detail:
        failedProbes.length === 0
          ? `${neutralizedCount}/${sandboxProbes.length} live exploit probes NEUTRALIZED in isolated Node VM (${exploitedBefore} confirmed exploitable before patch -> 0 after patch).`
          : `${failedProbes.length} live exploit probe(s) STILL SUCCEED against patched code: ${failedProbes
              .map((p) => `${p.probeId} (${p.cweId}): ${p.patchedEvidence}`)
              .join("; ")}`,
    });
  }

  return {
    ...baseGate,
    sandboxProbes,
    passed: baseGate.checks.every((c) => c.passed),
  };
}
