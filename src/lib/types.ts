import { z } from "zod";

export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export type SecurityPolicyProfile = "owasp-top-10" | "fintech-pci" | "zero-trust";

export type AgentNodeId =
  | "ingestor"
  | "static_scanner"
  | "red_team"
  | "architecture"
  | "patch_synthesizer"
  | "deterministic_gate"
  | "adversarial_critic"
  | "report_synthesizer";

export type NodeStatus = "idle" | "running" | "passed" | "warning" | "failed" | "retrying";

export interface SourceFileInput {
  filename: string;
  language: string;
  content: string;
  patch?: string;
}

export interface PrContext {
  source: "preset" | "github" | "custom";
  title: string;
  description: string;
  repoUrl?: string;
  prNumber?: number;
  author?: string;
  files: SourceFileInput[];
}

export interface StaticSignal {
  id: string;
  ruleId: string;
  cweId: string;
  owasp: string;
  severity: Severity;
  filename: string;
  line: number;
  snippet: string;
  title: string;
  detail: string;
}

export const SecurityFindingSchema = z.object({
  id: z.string(),
  category: z.enum(["security", "architecture"]),
  title: z.string(),
  severity: z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]),
  cweId: z.string(),
  owaspCategory: z.string(),
  filename: z.string(),
  lineStart: z.number().int().min(1),
  lineEnd: z.number().int().min(1),
  summary: z.string(),
  rootCause: z.string(),
  exploitPoc: z.string().describe("Concrete proof-of-concept payload, HTTP request, or failure reproduction trace"),
  impact: z.string(),
  recommendation: z.string(),
  confidence: z.number().min(0).max(1),
});

export type Finding = z.infer<typeof SecurityFindingSchema>;

export const RedTeamOutputSchema = z.object({
  findings: z.array(SecurityFindingSchema),
  attackSurfaceSummary: z.string(),
});

export const ArchitectureOutputSchema = z.object({
  findings: z.array(SecurityFindingSchema),
  reliabilitySummary: z.string(),
});

export const PatchedFileSchema = z.object({
  filename: z.string(),
  patchedContent: z.string(),
  rationale: z.string(),
  addressedFindingIds: z.array(z.string()),
});

export const PatchSynthesisOutputSchema = z.object({
  patchedFiles: z.array(PatchedFileSchema),
  patchSummary: z.string(),
  breakingChangeRisk: z.enum(["NONE", "LOW", "MEDIUM", "HIGH"]),
});

export type PatchedFile = z.infer<typeof PatchedFileSchema>;

export interface DeterministicCheckItem {
  name: string;
  passed: boolean;
  detail: string;
  filename?: string;
}

export interface SandboxProbeResult {
  probeId: string;
  cweId: string;
  title: string;
  filename: string;
  payload: string;
  originalExploited: boolean;
  originalEvidence: string;
  patchedExploited: boolean;
  patchedEvidence: string;
  neutralized: boolean;
  durationMs: number;
}

export interface DeterministicGateResult {
  passed: boolean;
  residualSignals: StaticSignal[];
  checks: DeterministicCheckItem[];
  astDiagnosticsCount?: number;
  sandboxProbes?: SandboxProbeResult[];
}

export const AdversarialCriticOutputSchema = z.object({
  verdict: z.enum(["PASS", "FAIL"]),
  overallScore: z.number().min(0).max(100),
  bypassAttempts: z.array(
    z.object({
      targetFindingId: z.string(),
      attackVector: z.string(),
      bypassSucceeded: z.boolean(),
      reasoning: z.string(),
    })
  ),
  regressionsFound: z.array(z.string()),
  requiredFixes: z.array(z.string()),
  summary: z.string(),
});

export type AdversarialCriticOutput = z.infer<typeof AdversarialCriticOutputSchema>;

export interface VerificationRound {
  round: number;
  patchSummary: string;
  patchedFiles: PatchedFile[];
  unifiedDiffs: Array<{ filename: string; unifiedDiff: string }>;
  deterministicGate: DeterministicGateResult;
  adversarialCritic?: AdversarialCriticOutput;
  accepted: boolean;
}

export interface LlmTelemetry {
  agent: AgentNodeId;
  model: string;
  fallbackUsed: boolean;
  attempts: number;
  latencyMs: number;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  schemaValid: boolean;
}

export interface AuditReport {
  runId: string;
  mode: "full-multi-agent" | "static-only";
  policyProfile?: SecurityPolicyProfile;
  startedAt: string;
  completedAt: string;
  totalDurationMs: number;
  pr: PrContext;
  staticSignals: StaticSignal[];
  findings: Finding[];
  attackSurfaceSummary: string;
  reliabilitySummary: string;
  rounds: VerificationRound[];
  finalPatchedFiles: PatchedFile[];
  finalUnifiedPatch: string;
  sarifJson: string;
  prReviewMarkdown: string;
  metrics: {
    securityScoreBefore: number;
    securityScoreAfter: number;
    riskReductionPercent: number;
    criticalCount: number;
    highCount: number;
    mediumCount: number;
    lowCount: number;
    refinementRounds: number;
    verifiedByDeterministicGate: boolean;
    verifiedByAdversarialCritic: boolean;
    totalPromptTokens: number;
    totalOutputTokens: number;
    totalTokens: number;
  };
  telemetry: LlmTelemetry[];
}

export type AuditSseEvent =
  | {
      type: "run_started";
      runId: string;
      mode: "full-multi-agent" | "static-only";
      timestamp: string;
      prTitle: string;
      fileCount: number;
    }
  | {
      type: "node_state";
      node: AgentNodeId;
      status: NodeStatus;
      round?: number;
      message: string;
      timestamp: string;
    }
  | {
      type: "edge_active";
      from: AgentNodeId;
      to: AgentNodeId;
      label?: string;
      isLoopBack?: boolean;
      timestamp: string;
    }
  | {
      type: "telemetry";
      entry: LlmTelemetry;
      timestamp: string;
    }
  | {
      type: "log";
      level: "info" | "warn" | "error" | "success";
      source: string;
      message: string;
      timestamp: string;
    }
  | {
      type: "partial_static";
      signals: StaticSignal[];
    }
  | {
      type: "partial_findings";
      findings: Finding[];
      attackSurfaceSummary?: string;
      reliabilitySummary?: string;
    }
  | {
      type: "round_complete";
      round: VerificationRound;
    }
  | {
      type: "run_complete";
      report: AuditReport;
    }
  | {
      type: "run_error";
      error: string;
      code?: string;
    };

export const AuditRequestSchema = z.object({
  inputType: z.enum(["preset", "github", "custom"]),
  presetId: z.string().optional(),
  githubPrUrl: z.string().url().optional(),
  customTitle: z.string().max(160).optional(),
  customFilename: z.string().max(120).optional(),
  customCode: z.string().max(40000).optional(),
  mode: z.enum(["full-multi-agent", "static-only"]).default("full-multi-agent"),
  policyProfile: z.enum(["owasp-top-10", "fintech-pci", "zero-trust"]).default("owasp-top-10"),
  maxRefinementRounds: z.number().int().min(1).max(3).default(2),
});

export type AuditRequest = z.infer<typeof AuditRequestSchema>;
