import { createTwoFilesPatch } from "diff";
import { Finding, PatchedFile, PrContext, SourceFileInput, VerificationRound } from "../types";

export function buildUnifiedDiffs(
  originalFiles: SourceFileInput[],
  patchedFiles: PatchedFile[]
): Array<{ filename: string; unifiedDiff: string }> {
  const origMap = new Map(originalFiles.map((f) => [f.filename, f.content]));
  return patchedFiles.map((pf) => {
    const original = origMap.get(pf.filename) ?? "";
    const diffStr = createTwoFilesPatch(
      `a/${pf.filename}`,
      `b/${pf.filename}`,
      original,
      pf.patchedContent,
      "original",
      "aegispr-verified",
      { context: 3 }
    );
    return {
      filename: pf.filename,
      unifiedDiff: diffStr,
    };
  });
}

export function generatePrReviewMarkdown(params: {
  pr: PrContext;
  findings: Finding[];
  rounds: VerificationRound[];
  securityScoreBefore: number;
  securityScoreAfter: number;
  finalUnifiedPatch: string;
}): string {
  const { pr, findings, rounds, securityScoreBefore, securityScoreAfter, finalUnifiedPatch } = params;
  const lastRound = rounds[rounds.length - 1];
  const detBadge = lastRound?.deterministicGate.passed ? "PASSED" : "NEEDS REVIEW";
  const criticBadge = lastRound?.adversarialCritic
    ? `${lastRound.adversarialCritic.verdict} (${lastRound.adversarialCritic.overallScore}/100)`
    : "N/A";

  const rows = findings
    .map(
      (f) =>
        `| \`${f.id}\` | **${f.severity}** | \`${f.cweId}\` | \`${f.filename}:${f.lineStart}\` | ${f.title} |`
    )
    .join("\n");

  const pocSections = findings
    .slice(0, 6)
    .map(
      (f) =>
        `<details>\n<summary><strong>${f.id} — ${f.title} (${f.severity} / ${f.cweId})</strong></summary>\n\n- **Location**: \`${f.filename}:${f.lineStart}-${f.lineEnd}\`\n- **Root Cause**: ${f.rootCause}\n- **Exploit / Reproduction PoC**:\n\`\`\`\n${f.exploitPoc}\n\`\`\`\n- **Mitigation**: ${f.recommendation}\n</details>`
    )
    .join("\n\n");

  const sandboxProbes = lastRound?.deterministicGate.sandboxProbes || [];
  const sandboxTable =
    sandboxProbes.length > 0
      ? [
          `### Isolated VM Exploit Sandbox Proof (Before vs. After Patch)`,
          `| Probe | CWE | Original PR | Patched PR | Runtime Verification |`,
          `| :--- | :--- | :---: | :---: | :--- |`,
          ...sandboxProbes.map(
            (p) =>
              `| \`${p.probeId}\` | \`${p.cweId}\` | ${p.originalExploited ? "**EXPLOITED**" : "Safe"} | ${
                p.neutralized ? "**NEUTRALIZED**" : "**VULNERABLE**"
              } | ${p.patchedEvidence} |`
          ),
        ].join("\n")
      : ``;

  return [
    `## AegisPR Autonomous Multi-Agent Security & Architecture Audit`,
    ``,
    `**Pull Request**: ${pr.title}`,
    `**Security Posture**: \`${securityScoreBefore}/100\` -> \`${securityScoreAfter}/100\` | **AST & Sandbox Gate**: \`${detBadge}\` | **Adversarial Critic**: \`${criticBadge}\` | **Refinement Rounds**: \`${rounds.length}\``,
    ``,
    `### Discovered Findings (${findings.length})`,
    findings.length > 0
      ? `| ID | Severity | CWE | Location | Issue |\n| :--- | :--- | :--- | :--- | :--- |\n${rows}`
      : `_No security or reliability findings detected._`,
    ``,
    sandboxTable,
    ``,
    findings.length > 0 ? `### Exploit PoCs & Root Cause Analysis\n\n${pocSections}` : ``,
    ``,
    finalUnifiedPatch.trim()
      ? `### Verified Unified Patch (\`git apply\` compatible)\n\n\`\`\`diff\n${finalUnifiedPatch.trim()}\n\`\`\``
      : ``,
  ]
    .filter(Boolean)
    .join("\n");
}
