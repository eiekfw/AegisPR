import crypto from "crypto";
import {
  AdversarialCriticOutput,
  AdversarialCriticOutputSchema,
  AgentNodeId,
  ArchitectureOutputSchema,
  AuditReport,
  AuditSseEvent,
  DeterministicGateResult,
  Finding,
  LlmTelemetry,
  NodeStatus,
  PatchedFile,
  PatchSynthesisOutputSchema,
  PrContext,
  RedTeamOutputSchema,
  SecurityPolicyProfile,
  Severity,
  StaticSignal,
  VerificationRound,
} from "../types";
import { StructuredLlmRunner } from "../llm/geminiClient";
import { runFullVerificationGate, scanFilesDeterministically } from "../static/scanner";
import { generateSarifReport } from "../export/sarif";
import { buildUnifiedDiffs, generatePrReviewMarkdown } from "../export/patch";
import {
  buildAdversarialCriticPrompts,
  buildArchitecturePrompts,
  buildPatchSynthesizerPrompts,
  buildRedTeamPrompts,
} from "./prompts";

const SEVERITY_ORDER: Record<Severity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

const SEVERITY_PENALTY: Record<Severity, number> = {
  CRITICAL: 26,
  HIGH: 16,
  MEDIUM: 8,
  LOW: 3,
};

function computeBeforeScore(findings: Finding[]): number {
  const penalty = findings.reduce((sum, f) => sum + SEVERITY_PENALTY[f.severity], 0);
  return Math.max(8, Math.min(100, 100 - penalty));
}

function computeAfterScore(
  beforeScore: number,
  findings: Finding[],
  lastRound?: VerificationRound
): number {
  if (findings.length === 0) return 100;
  if (!lastRound) return beforeScore;

  const residualPenalty = lastRound.deterministicGate.residualSignals.reduce(
    (sum, s) => sum + SEVERITY_PENALTY[s.severity],
    0
  );
  const criticScore = lastRound.adversarialCritic?.overallScore;

  if (lastRound.accepted && typeof criticScore === "number") {
    return Math.max(beforeScore, Math.min(99, Math.round(criticScore)));
  }

  if (lastRound.deterministicGate.passed) {
    const base = typeof criticScore === "number" ? criticScore : 84;
    return Math.max(beforeScore, Math.min(95, Math.round(base)));
  }

  return Math.max(beforeScore, Math.min(82, 92 - residualPenalty));
}

function convertStaticSignalsToFindings(signals: StaticSignal[]): Finding[] {
  return signals.map((s, idx) => ({
    id: `STATIC-${idx + 1}`,
    category: "security",
    title: s.title,
    severity: s.severity,
    cweId: s.cweId,
    owaspCategory: s.owasp,
    filename: s.filename,
    lineStart: s.line,
    lineEnd: s.line,
    summary: s.detail,
    rootCause: `Matched deterministic rule ${s.ruleId} at line ${s.line}: ${s.snippet}`,
    exploitPoc: `Static sink detected at ${s.filename}:${s.line}. Enable full Gemini multi-agent mode to synthesize targeted exploit PoCs and verified patches.`,
    impact: `Potential ${s.cweId} (${s.owasp}) exposure.`,
    recommendation: s.detail,
    confidence: 0.85,
  }));
}

export interface OrchestratorOptions {
  pr: PrContext;
  mode: "full-multi-agent" | "static-only";
  policyProfile?: SecurityPolicyProfile;
  maxRefinementRounds: number;
  llm?: StructuredLlmRunner;
  onEvent?: (event: AuditSseEvent) => void;
}

export async function runAuditPipeline(options: OrchestratorOptions): Promise<AuditReport> {
  const { pr, mode, policyProfile = "owasp-top-10", maxRefinementRounds, llm, onEvent } = options;
  const runId = `aegis-${crypto.randomBytes(4).toString("hex")}`;
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const telemetry: LlmTelemetry[] = [];

  const emit = (event: AuditSseEvent) => {
    onEvent?.(event);
  };

  const emitNode = (node: AgentNodeId, status: NodeStatus, message: string, round?: number) => {
    emit({
      type: "node_state",
      node,
      status,
      round,
      message,
      timestamp: new Date().toISOString(),
    });
  };

  const emitEdge = (from: AgentNodeId, to: AgentNodeId, label?: string, isLoopBack = false) => {
    emit({
      type: "edge_active",
      from,
      to,
      label,
      isLoopBack,
      timestamp: new Date().toISOString(),
    });
  };

  const emitLog = (level: "info" | "warn" | "error" | "success", source: string, message: string) => {
    emit({
      type: "log",
      level,
      source,
      message,
      timestamp: new Date().toISOString(),
    });
  };

  emit({
    type: "run_started",
    runId,
    mode,
    timestamp: startedAt,
    prTitle: pr.title,
    fileCount: pr.files.length,
  });

  // STAGE 1: PR Ingestor & Deterministic Static Pre-Scanner
  emitNode("ingestor", "running", `Normalizing ${pr.files.length} source file(s) from ${pr.source} input.`);
  const totalLines = pr.files.reduce((acc, f) => acc + f.content.split("\n").length, 0);
  emitLog("info", "ingestor", `Loaded "${pr.title}" (${pr.files.length} file(s), ${totalLines} total lines).`);
  emitNode("ingestor", "passed", `Indexed ${pr.files.length} file(s), ${totalLines} LOC.`);

  emitEdge("ingestor", "static_scanner", "AST & Taint Pre-Scan");
  emitNode("static_scanner", "running", "Executing deterministic CWE/OWASP pattern & sink analysis...");
  const staticSignals = scanFilesDeterministically(pr.files);
  emit({ type: "partial_static", signals: staticSignals });
  emitLog(
    staticSignals.length > 0 ? "warn" : "success",
    "static_scanner",
    `Deterministic pre-scan surfaced ${staticSignals.length} high-precision signal(s).`
  );
  emitNode(
    "static_scanner",
    staticSignals.length > 0 ? "warning" : "passed",
    `${staticSignals.length} baseline signal(s) flagged.`
  );

  // STATIC-ONLY HONEST FALLBACK MODE (zero fabricated LLM data)
  if (mode === "static-only" || !llm) {
    emitEdge("static_scanner", "report_synthesizer", "Static-Only Export");
    emitNode("report_synthesizer", "running", "Building SARIF v2.1.0 & Markdown report from static signals...");
    const findings = convertStaticSignalsToFindings(staticSignals);
    emit({
      type: "partial_findings",
      findings,
      attackSurfaceSummary: "Static deterministic pre-scan completed without LLM agent synthesis.",
      reliabilitySummary: "Provide a Gemini API key to activate full multi-agent PoC & adversarial patch verification.",
    });

    const beforeScore = computeBeforeScore(findings);
    const sarifJson = generateSarifReport(pr, findings, policyProfile);
    const prReviewMarkdown = generatePrReviewMarkdown({
      pr,
      findings,
      rounds: [],
      securityScoreBefore: beforeScore,
      securityScoreAfter: beforeScore,
      finalUnifiedPatch: "",
    });
    emitNode("report_synthesizer", "passed", "Static SARIF & audit report ready.");

    const completedAt = new Date().toISOString();
    const report: AuditReport = {
      runId,
      mode: "static-only",
      policyProfile,
      startedAt,
      completedAt,
      totalDurationMs: Date.now() - startedAtMs,
      pr,
      staticSignals,
      findings,
      attackSurfaceSummary: "Static deterministic pre-scan completed without LLM agent synthesis.",
      reliabilitySummary: "Enable Full Multi-Agent Mode with a Gemini API key for Red-Team PoCs, Patch Synthesis, and Adversarial Verification.",
      rounds: [],
      finalPatchedFiles: [],
      finalUnifiedPatch: "",
      sarifJson,
      prReviewMarkdown,
      metrics: {
        securityScoreBefore: beforeScore,
        securityScoreAfter: beforeScore,
        riskReductionPercent: 0,
        criticalCount: findings.filter((f) => f.severity === "CRITICAL").length,
        highCount: findings.filter((f) => f.severity === "HIGH").length,
        mediumCount: findings.filter((f) => f.severity === "MEDIUM").length,
        lowCount: findings.filter((f) => f.severity === "LOW").length,
        refinementRounds: 0,
        verifiedByDeterministicGate: false,
        verifiedByAdversarialCritic: false,
        totalPromptTokens: 0,
        totalOutputTokens: 0,
        totalTokens: 0,
      },
      telemetry: [],
    };
    emit({ type: "run_complete", report });
    return report;
  }

  // STAGE 2: PARALLEL FAN-OUT (Red-Team Security Agent || Architecture & Reliability Agent)
  emitEdge("static_scanner", "red_team", "Parallel Security Audit");
  emitEdge("static_scanner", "architecture", "Parallel Reliability Audit");
  emitNode("red_team", "running", "Synthesizing exploit PoCs & inspecting security boundaries...");
  emitNode("architecture", "running", "Auditing concurrency, error handling & scalability...");
  emitLog("info", "orchestrator", "Fanning out Red-Team & Architecture agents in parallel.");

  const redTeamPrompts = buildRedTeamPrompts(pr, staticSignals, policyProfile);
  const archPrompts = buildArchitecturePrompts(pr, staticSignals, policyProfile);

  const [redTeamRes, archRes] = await Promise.all([
    llm
      .generateStructured({
        agent: "red_team",
        systemPrompt: redTeamPrompts.systemPrompt,
        userPrompt: redTeamPrompts.userPrompt,
        schema: RedTeamOutputSchema,
        temperature: 0.15,
      })
      .then((res) => {
        telemetry.push(res.telemetry);
        emit({ type: "telemetry", entry: res.telemetry, timestamp: new Date().toISOString() });
        emitLog(
          "success",
          "red_team",
          `Found ${res.data.findings.length} security finding(s) via ${res.telemetry.model} in ${res.telemetry.latencyMs}ms.`
        );
        emitNode("red_team", "passed", `${res.data.findings.length} security finding(s) with PoCs.`);
        return res;
      }),
    llm
      .generateStructured({
        agent: "architecture",
        systemPrompt: archPrompts.systemPrompt,
        userPrompt: archPrompts.userPrompt,
        schema: ArchitectureOutputSchema,
        temperature: 0.2,
      })
      .then((res) => {
        telemetry.push(res.telemetry);
        emit({ type: "telemetry", entry: res.telemetry, timestamp: new Date().toISOString() });
        emitLog(
          "success",
          "architecture",
          `Found ${res.data.findings.length} architecture finding(s) via ${res.telemetry.model} in ${res.telemetry.latencyMs}ms.`
        );
        emitNode("architecture", "passed", `${res.data.findings.length} reliability finding(s).`);
        return res;
      }),
  ]);

  const findings: Finding[] = [...redTeamRes.data.findings, ...archRes.data.findings].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
  );

  emit({
    type: "partial_findings",
    findings,
    attackSurfaceSummary: redTeamRes.data.attackSurfaceSummary,
    reliabilitySummary: archRes.data.reliabilitySummary,
  });

  // STAGE 3 & 4: CLOSED-LOOP PATCH SYNTHESIS + DETERMINISTIC GATE + ADVERSARIAL CRITIC
  const rounds: VerificationRound[] = [];
  let previousGate: DeterministicGateResult | undefined;
  let previousCritic: AdversarialCriticOutput | undefined;

  if (findings.length > 0) {
    emitEdge("red_team", "patch_synthesizer", "Security Findings");
    emitEdge("architecture", "patch_synthesizer", "Reliability Findings");

    for (let round = 1; round <= maxRefinementRounds; round++) {
      emitNode(
        "patch_synthesizer",
        round === 1 ? "running" : "retrying",
        round === 1
          ? `Synthesizing surgical patches for ${findings.length} finding(s)...`
          : `Round ${round} refinement: fixing gate/critic rejections...`,
        round
      );

      const synthPrompts = buildPatchSynthesizerPrompts({
        pr,
        findings,
        round,
        policyProfile,
        previousGate,
        previousCritic,
      });

      const patchRes = await llm.generateStructured({
        agent: "patch_synthesizer",
        systemPrompt: synthPrompts.systemPrompt,
        userPrompt: synthPrompts.userPrompt,
        schema: PatchSynthesisOutputSchema,
        temperature: 0.1,
        maxOutputTokens: 12000,
      });

      telemetry.push(patchRes.telemetry);
      emit({ type: "telemetry", entry: patchRes.telemetry, timestamp: new Date().toISOString() });
      emitLog(
        "info",
        "patch_synthesizer",
        `Round ${round}: synthesized ${patchRes.data.patchedFiles.length} patched file(s) in ${patchRes.telemetry.latencyMs}ms.`
      );
      emitNode(
        "patch_synthesizer",
        "passed",
        `Round ${round}: ${patchRes.data.patchedFiles.length} file(s) patched.`,
        round
      );

      // Deterministic AST + Isolated VM Exploit Sandbox Gate
      emitEdge("patch_synthesizer", "deterministic_gate", `Round ${round} AST + VM Gate`);
      emitNode("deterministic_gate", "running", `Round ${round}: running TypeScript AST compiler & VM exploit sandbox...`, round);

      const unifiedDiffs = buildUnifiedDiffs(pr.files, patchRes.data.patchedFiles);
      const deterministicGate = await runFullVerificationGate(pr.files, patchRes.data.patchedFiles, staticSignals);

      const probeCount = deterministicGate.sandboxProbes?.length || 0;
      const neutralizedCount = deterministicGate.sandboxProbes?.filter((p) => p.neutralized).length || 0;

      emitLog(
        deterministicGate.passed ? "success" : "warn",
        "deterministic_gate",
        deterministicGate.passed
          ? `Round ${round}: ALL ${deterministicGate.checks.length} AST & deterministic checks PASSED${
              probeCount > 0 ? ` (${neutralizedCount}/${probeCount} live VM exploit probes NEUTRALIZED)` : ""
            }.`
          : `Round ${round}: AST/Sandbox gate FAILED (${deterministicGate.checks.filter((c) => !c.passed).length} violation(s)).`
      );
      emitNode(
        "deterministic_gate",
        deterministicGate.passed ? "passed" : "failed",
        deterministicGate.passed
          ? `Round ${round}: ${deterministicGate.checks.length}/${deterministicGate.checks.length} passed${
              probeCount > 0 ? ` · ${neutralizedCount}/${probeCount} VM exploits blocked` : ""
            }.`
          : `Round ${round}: ${deterministicGate.checks.filter((c) => !c.passed).length} gate(s) failed.`,
        round
      );

      // Adversarial Critic Agent
      emitEdge("deterministic_gate", "adversarial_critic", `Round ${round} Red-Team`);
      emitNode(
        "adversarial_critic",
        "running",
        `Round ${round}: attempting bypass payloads against proposed patch...`,
        round
      );

      const criticPrompts = buildAdversarialCriticPrompts({
        pr,
        findings,
        patchedFiles: patchRes.data.patchedFiles,
        deterministicGate,
        round,
        policyProfile,
      });

      const criticRes = await llm.generateStructured({
        agent: "adversarial_critic",
        systemPrompt: criticPrompts.systemPrompt,
        userPrompt: criticPrompts.userPrompt,
        schema: AdversarialCriticOutputSchema,
        temperature: 0.15,
      });

      telemetry.push(criticRes.telemetry);
      emit({ type: "telemetry", entry: criticRes.telemetry, timestamp: new Date().toISOString() });

      const accepted = deterministicGate.passed && criticRes.data.verdict === "PASS";
      const roundRecord: VerificationRound = {
        round,
        patchSummary: patchRes.data.patchSummary,
        patchedFiles: patchRes.data.patchedFiles,
        unifiedDiffs,
        deterministicGate,
        adversarialCritic: criticRes.data,
        accepted,
      };
      rounds.push(roundRecord);
      emit({ type: "round_complete", round: roundRecord });

      if (accepted) {
        emitLog(
          "success",
          "adversarial_critic",
          `Round ${round}: VERIFIED PASS (score ${criticRes.data.overallScore}/100, 0 working bypasses).`
        );
        emitNode(
          "adversarial_critic",
          "passed",
          `Round ${round} PASS (${criticRes.data.overallScore}/100).`,
          round
        );
        break;
      }

      emitLog(
        "warn",
        "adversarial_critic",
        `Round ${round}: REJECTED (gate=${deterministicGate.passed ? "PASS" : "FAIL"}, critic=${criticRes.data.verdict}). ${
          round < maxRefinementRounds ? "Triggering closed-loop refinement." : "Max rounds reached."
        }`
      );
      const criticPassed = criticRes.data.verdict === "PASS";
      emitNode(
        "adversarial_critic",
        criticPassed ? "warning" : "failed",
        criticPassed
          ? `Round ${round}: Critic PASS (${criticRes.data.overallScore}/100) — blocked by Gate.`
          : `Round ${round}: ${criticRes.data.verdict} (${criticRes.data.requiredFixes.length} fix(es) needed).`,
        round
      );

      previousGate = deterministicGate;
      previousCritic = criticRes.data;

      if (round < maxRefinementRounds) {
        emitEdge(
          "adversarial_critic",
          "patch_synthesizer",
          `Loop-Back Round ${round + 1}`,
          true
        );
      }
    }
  } else {
    emitNode("patch_synthesizer", "passed", "No vulnerabilities detected; no patch required.");
    emitNode("deterministic_gate", "passed", "Baseline clean.");
    emitNode("adversarial_critic", "passed", "No attack vectors to test.");
  }

  // STAGE 5: Report & Artifacts Synthesizer
  emitEdge("adversarial_critic", "report_synthesizer", "Verified Artifacts");
  emitNode("report_synthesizer", "running", "Compiling SARIF v2.1.0, Git .patch & PR Review Markdown...");

  const lastRound = rounds[rounds.length - 1];
  const finalPatchedFiles: PatchedFile[] = lastRound?.patchedFiles || [];
  const finalUnifiedPatch = (lastRound?.unifiedDiffs || []).map((d) => d.unifiedDiff).join("\n");

  const securityScoreBefore = computeBeforeScore(findings);
  const securityScoreAfter = computeAfterScore(securityScoreBefore, findings, lastRound);
  const riskReductionPercent =
    securityScoreBefore >= 100
      ? 0
      : Math.max(
          0,
          Math.min(100, Math.round(((securityScoreAfter - securityScoreBefore) / (100 - securityScoreBefore)) * 100))
        );

  const sarifJson = generateSarifReport(pr, findings, policyProfile);
  const prReviewMarkdown = generatePrReviewMarkdown({
    pr,
    findings,
    rounds,
    securityScoreBefore,
    securityScoreAfter,
    finalUnifiedPatch,
  });

  emitNode("report_synthesizer", "passed", `Exported SARIF, .patch & PR summary (${riskReductionPercent}% risk reduced).`);
  emitLog(
    "success",
    "orchestrator",
    `Pipeline completed in ${Date.now() - startedAtMs}ms across ${rounds.length} verification round(s).`
  );

  const totalPromptTokens = telemetry.reduce((sum, t) => sum + t.promptTokens, 0);
  const totalOutputTokens = telemetry.reduce((sum, t) => sum + t.outputTokens, 0);

  const report: AuditReport = {
    runId,
    mode: "full-multi-agent",
    policyProfile,
    startedAt,
    completedAt: new Date().toISOString(),
    totalDurationMs: Date.now() - startedAtMs,
    pr,
    staticSignals,
    findings,
    attackSurfaceSummary: redTeamRes.data.attackSurfaceSummary,
    reliabilitySummary: archRes.data.reliabilitySummary,
    rounds,
    finalPatchedFiles,
    finalUnifiedPatch,
    sarifJson,
    prReviewMarkdown,
    metrics: {
      securityScoreBefore,
      securityScoreAfter,
      riskReductionPercent,
      criticalCount: findings.filter((f) => f.severity === "CRITICAL").length,
      highCount: findings.filter((f) => f.severity === "HIGH").length,
      mediumCount: findings.filter((f) => f.severity === "MEDIUM").length,
      lowCount: findings.filter((f) => f.severity === "LOW").length,
      refinementRounds: rounds.length,
      verifiedByDeterministicGate: Boolean(lastRound?.deterministicGate.passed),
      verifiedByAdversarialCritic: lastRound?.adversarialCritic?.verdict === "PASS",
      totalPromptTokens,
      totalOutputTokens,
      totalTokens: totalPromptTokens + totalOutputTokens,
    },
    telemetry,
  };

  emit({ type: "run_complete", report });
  return report;
}
