import {
  AdversarialCriticOutput,
  DeterministicGateResult,
  Finding,
  PrContext,
  SecurityPolicyProfile,
  StaticSignal,
} from "../types";

function policyDirective(profile: SecurityPolicyProfile = "owasp-top-10"): string {
  if (profile === "fintech-pci") {
    return "ACTIVE POLICY PROFILE: FINTECH & PCI-DSS STRICT — Prioritize atomic transactional ledger integrity, idempotency keys, constant-time cryptographic verification, strict ownership checks (anti-IDOR), PII/tax-ID redaction, and zero tolerance for double-spend race conditions.";
  }
  if (profile === "zero-trust") {
    return "ACTIVE POLICY PROFILE: STRICT ZERO-TRUST — Enforce explicit authentication & authorization on every entry point, fail-closed defaults, strict outbound egress allowlists with DNS/IPv6 SSRF protection, mandatory AbortSignal timeouts, and strict runtime input validation.";
  }
  return "ACTIVE POLICY PROFILE: OWASP TOP 10 (2021) — Prioritize injection, broken access control, cryptographic failures, SSRF, prototype pollution, XSS, and concurrency reliability flaws.";
}

function formatFilesWithLines(pr: PrContext): string {
  return pr.files
    .map((file) => {
      const numbered = file.content
        .split("\n")
        .map((line, idx) => `${String(idx + 1).padStart(3, " ")} | ${line}`)
        .join("\n");
      return `=== FILE: ${file.filename} (${file.language}) ===\n${numbered}`;
    })
    .join("\n\n");
}

export function buildRedTeamPrompts(
  pr: PrContext,
  staticSignals: StaticSignal[],
  policyProfile: SecurityPolicyProfile = "owasp-top-10"
) {
  const systemPrompt = `You are the Red-Team Security Specialist Agent in AegisPR, an autonomous multi-agent PR security auditing pipeline.
${policyDirective(policyProfile)}
Your mission is to uncover real, exploitable security vulnerabilities in Pull Request code—going far beyond naive linter alerts.
Rules:
1. Validate every deterministic static signal AND discover deeper logic/auth/crypto/IDOR/race vulnerabilities static scanners miss.
2. Assign unique IDs starting with "SEC-1", "SEC-2", etc.
3. For EVERY finding, produce a concrete, actionable Exploit PoC (exact malicious payload, curl/HTTP request, or step-by-step reproduction).
4. Use exact filename and 1-based lineStart/lineEnd from the numbered source code.
5. Do NOT fabricate vulnerabilities that do not exist in the provided code.
6. Return ONLY valid JSON matching the exact schema requested.`;

  const userPrompt = `Pull Request Title: ${pr.title}
Description: ${pr.description}

Deterministic Static Pre-Scan Signals (${staticSignals.length}):
${JSON.stringify(staticSignals, null, 2)}

Source Files:
${formatFilesWithLines(pr)}

Return JSON with this exact structure:
{
  "attackSurfaceSummary": "2-3 concise sentences summarizing the concrete attack surface.",
  "findings": [
    {
      "id": "SEC-1",
      "category": "security",
      "title": "Short vulnerability title",
      "severity": "CRITICAL" | "HIGH" | "MEDIUM" | "LOW",
      "cweId": "CWE-89",
      "owaspCategory": "A03:2021 Injection",
      "filename": "exact filename from above",
      "lineStart": 10,
      "lineEnd": 15,
      "summary": "Clear summary of the flaw",
      "rootCause": "Precise technical root cause",
      "exploitPoc": "Concrete HTTP request / payload / exploit sequence",
      "impact": "Real-world blast radius",
      "recommendation": "Exact secure engineering fix",
      "confidence": 0.95
    }
  ]
}`;

  return { systemPrompt, userPrompt };
}

export function buildArchitecturePrompts(
  pr: PrContext,
  staticSignals: StaticSignal[],
  policyProfile: SecurityPolicyProfile = "owasp-top-10"
) {
  const systemPrompt = `You are the Architecture & Reliability Specialist Agent in AegisPR.
${policyDirective(policyProfile)}
Your mission is to audit the PR for non-trivial production reliability, concurrency, error-handling, scalability, input-validation, and operational resilience flaws (e.g., TOCTOU races, missing idempotency, unhandled promise rejections, missing timeouts/AbortController, unbounded memory/response reads, missing authorization ownership checks, weak observability).
Rules:
1. Assign unique IDs starting with "ARC-1", "ARC-2", etc.
2. Set category to "architecture" on every finding.
3. Avoid duplicating pure injection findings already obvious as SQLi/XSS unless there is a distinct architectural/reliability dimension (like missing transaction boundaries, missing request timeouts, or missing schema validation).
4. Provide a concrete failure reproduction trace in exploitPoc.
5. Return ONLY valid JSON matching the exact schema requested.`;

  const userPrompt = `Pull Request Title: ${pr.title}
Description: ${pr.description}

Static Signals Context:
${JSON.stringify(staticSignals.map((s) => ({ ruleId: s.ruleId, filename: s.filename, line: s.line, title: s.title })), null, 2)}

Source Files:
${formatFilesWithLines(pr)}

Return JSON with this exact structure:
{
  "reliabilitySummary": "2-3 concise sentences summarizing architectural & production reliability posture.",
  "findings": [
    {
      "id": "ARC-1",
      "category": "architecture",
      "title": "Short architectural/reliability issue title",
      "severity": "CRITICAL" | "HIGH" | "MEDIUM" | "LOW",
      "cweId": "CWE-362",
      "owaspCategory": "A04:2021 Insecure Design",
      "filename": "exact filename from above",
      "lineStart": 12,
      "lineEnd": 24,
      "summary": "Clear summary of the reliability/architecture defect",
      "rootCause": "Precise root cause",
      "exploitPoc": "Concrete failure or concurrency reproduction scenario",
      "impact": "Production impact under load or failure",
      "recommendation": "Production-grade remediation",
      "confidence": 0.9
    }
  ]
}`;

  return { systemPrompt, userPrompt };
}

export function buildPatchSynthesizerPrompts(params: {
  pr: PrContext;
  findings: Finding[];
  round: number;
  policyProfile?: SecurityPolicyProfile;
  previousGate?: DeterministicGateResult;
  previousCritic?: AdversarialCriticOutput;
}) {
  const { pr, findings, round, policyProfile = "owasp-top-10", previousGate, previousCritic } = params;

  const systemPrompt = `You are the Patch Synthesizer Agent in AegisPR.
${policyDirective(policyProfile)}
Your mission is to produce complete, production-ready, syntactically valid remediated source files that eliminate ALL identified security and reliability vulnerabilities while preserving original APIs, types, and business functionality.
STRICT ENGINEERING RULES:
1. Return the COMPLETE patched file content for each modified file. NEVER use placeholder comments like "// ... rest of file" or omit existing functions.
2. Eliminate ALL hardcoded secrets (load via process.env with runtime assertion), use parameterized queries ($1, $2...) + strict Set/Map ORDER BY allowlists (e.g. ALLOWED_SORT_COLUMNS = new Map/Set), use jwt.verify() (never jwt.decode()), use crypto.timingSafeEqual for secret comparison, use execFile() instead of exec(), validate resolved file paths with path.resolve() + startsWith(baseDir + path.sep), validate outbound URLs against SSRF (scheme https/http + block localhost/private IP/169.254/IPv6 link-local + AbortSignal timeout), block __proto__/constructor/prototype in object merges, replace innerHTML with textContent/DOM nodes, replace eval/new Function with safe expression parser, and use atomic DB transactions / ownership checks for wallet payouts.
3. Preserve all existing module import paths verbatim (e.g. keep "@/lib/db" unchanged) as well as balanced braces, parentheses, and valid TypeScript/JavaScript syntax.
4. Return ONLY valid JSON matching the exact schema requested.`;

  const feedbackBlock =
    round > 1
      ? `\n\n=== ROUND ${round} REFINEMENT FEEDBACK (MUST FIX ALL ITEMS BELOW) ===
Previous Deterministic Gate Checks:
${JSON.stringify(previousGate?.checks || [], null, 2)}

Previous Residual Static Signals:
${JSON.stringify(previousGate?.residualSignals || [], null, 2)}

Previous Adversarial Critic Verdict & Bypass Attempts:
${JSON.stringify(previousCritic || null, null, 2)}

Address EVERY failed deterministic check and EVERY successful adversarial bypass vector in this new patch!`
      : "";

  const userPrompt = `Pull Request Title: ${pr.title}

Verified Findings to Remediate (${findings.length}):
${JSON.stringify(findings, null, 2)}

Original Source Files:
${formatFilesWithLines(pr)}${feedbackBlock}

Return JSON with this exact structure:
{
  "patchSummary": "Concise summary of all remediations applied in Round ${round}.",
  "breakingChangeRisk": "NONE" | "LOW" | "MEDIUM" | "HIGH",
  "patchedFiles": [
    {
      "filename": "exact filename",
      "patchedContent": "COMPLETE valid patched source code (no truncation)",
      "rationale": "What changed and why it neutralizes the findings",
      "addressedFindingIds": ["SEC-1", "ARC-1"]
    }
  ]
}`;

  return { systemPrompt, userPrompt };
}

export function buildAdversarialCriticPrompts(params: {
  pr: PrContext;
  findings: Finding[];
  patchedFiles: Array<{ filename: string; patchedContent: string }>;
  deterministicGate: DeterministicGateResult;
  round: number;
  policyProfile?: SecurityPolicyProfile;
}) {
  const { pr, findings, patchedFiles, deterministicGate, round, policyProfile = "owasp-top-10" } = params;

  const systemPrompt = `You are the Adversarial Critic Agent in AegisPR.
${policyDirective(policyProfile)}
Your ONLY job is to actively try to BREAK the proposed patch using real-world attacker bypass techniques (encoding tricks, path traversal tricks like /var/app/templates-evil prefix bypass, DNS/IPv6 SSRF bypasses, timing attacks, prototype chain bypasses, auth bypasses, race conditions, or logic regressions).
Rules:
1. Be genuinely rigorous but fair: if the patch properly neutralizes the vulnerabilities with standard defense-in-depth and passes all deterministic gates, return verdict "PASS" with a score >= 85.
2. If you find a concrete, realistic bypass that STILL works against the patched code (or a serious regression), return verdict "FAIL" and spell out the exact bypass vector and requiredFix so the Patch Synthesizer can fix it in the next loop iteration.
3. Return ONLY valid JSON matching the exact schema requested.`;

  const patchedFormatted = patchedFiles
    .map((f) => `=== PATCHED FILE: ${f.filename} ===\n${f.patchedContent}`)
    .join("\n\n");

  const userPrompt = `Pull Request: ${pr.title}
Verification Round: ${round}

Original Findings:
${JSON.stringify(findings.map((f) => ({ id: f.id, severity: f.severity, cweId: f.cweId, title: f.title, exploitPoc: f.exploitPoc })), null, 2)}

Deterministic Gate Result:
${JSON.stringify(deterministicGate, null, 2)}

Proposed Patched Code:
${patchedFormatted}

Return JSON with this exact structure:
{
  "verdict": "PASS" | "FAIL",
  "overallScore": 92,
  "bypassAttempts": [
    {
      "targetFindingId": "SEC-1",
      "attackVector": "Specific bypass payload attempted against the patch",
      "bypassSucceeded": false,
      "reasoning": "Why the patch blocked or failed to block this attack"
    }
  ],
  "regressionsFound": ["Plain string describing any regression found (use empty array [] if none)"],
  "requiredFixes": ["Plain string describing each required fix (MUST be string[], NOT objects; use empty array [] if verdict is PASS)"],
  "summary": "2-sentence adversarial verification verdict."
}`;

  return { systemPrompt, userPrompt };
}
