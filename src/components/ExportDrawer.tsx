"use client";

import React, { useState } from "react";
import {
  Download,
  Copy,
  Check,
  FileJson,
  FileDiff,
  FileText,
  Workflow,
  MessageSquareCode,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import { AuditReport } from "@/lib/types";

interface ExportDrawerProps {
  report: AuditReport;
}

export function ExportDrawer({ report }: ExportDrawerProps) {
  const [activeArtifact, setActiveArtifact] = useState<"preview" | "sarif" | "patch" | "markdown" | "cicd">("preview");
  const [copied, setCopied] = useState(false);

  const cicdYaml = `name: AegisPR Security & Adversarial Audit
on:
  pull_request:
    branches: [main]

permissions:
  contents: read
  security-events: write
  pull-requests: write

jobs:
  aegispr-audit:
    runs-on: ubuntu-latest
    steps:
      - name: Run AegisPR Multi-Agent Audit on PR
        env:
          GEMINI_API_KEY: \${{ secrets.GEMINI_API_KEY }}
          PR_URL: \${{ github.event.pull_request.html_url }}
        run: |
          curl -sS -N -X POST "https://aegispr.vercel.app/api/audit" \\
            -H "Content-Type: application/json" \\
            -H "x-gemini-api-key: $GEMINI_API_KEY" \\
            -d "{\\"inputType\\":\\"github\\",\\"githubPrUrl\\":\\"$PR_URL\\",\\"mode\\":\\"full-multi-agent\\",\\"policyProfile\\":\\"${report.policyProfile || "owasp-top-10"}\\",\\"maxRefinementRounds\\":2}" \\
            | grep '^data: ' | tail -n 1 | sed 's/^data: //' > aegis-event.json
          node -e 'const e=JSON.parse(require("fs").readFileSync("aegis-event.json","utf8")); require("fs").writeFileSync("aegispr.sarif", e.report.sarifJson); require("fs").writeFileSync("aegispr-fix.patch", e.report.finalUnifiedPatch || "");'

      - name: Upload SARIF v2.1.0 to GitHub Code Scanning
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: aegispr.sarif
`;

  const artifacts = {
    preview: {
      title: "GitHub PR Bot Preview",
      filename: `aegispr-${report.runId}-review.md`,
      mime: "text/markdown",
      content: report.prReviewMarkdown,
      icon: MessageSquareCode,
    },
    sarif: {
      title: "SARIF v2.1.0",
      filename: `aegispr-${report.runId}.sarif.json`,
      mime: "application/json",
      content: report.sarifJson,
      icon: FileJson,
    },
    patch: {
      title: "git apply .patch",
      filename: `aegispr-${report.runId}.patch`,
      mime: "text/x-diff",
      content:
        report.finalUnifiedPatch || "# No code patch generated in static-only mode or clean baseline.",
      icon: FileDiff,
    },
    markdown: {
      title: "PR Review Markdown",
      filename: `aegispr-${report.runId}-review.md`,
      mime: "text/markdown",
      content: report.prReviewMarkdown,
      icon: FileText,
    },
    cicd: {
      title: "CI/CD GitHub Action",
      filename: "aegispr-audit.yml",
      mime: "text/yaml",
      content: cicdYaml,
      icon: Workflow,
    },
  };

  const current = artifacts[activeArtifact];
  const lastRound = report.rounds[report.rounds.length - 1];
  const sandboxProbes = lastRound?.deterministicGate.sandboxProbes || [];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(current.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([current.content], { type: current.mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = current.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(["preview", "sarif", "patch", "markdown", "cicd"] as const).map((key) => {
            const Icon = artifacts[key].icon;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveArtifact(key)}
                className={`flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition sm:min-h-0 ${
                  activeArtifact === key
                    ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                    : "border-carbon-700 bg-carbon-950 text-slate-400 hover:border-carbon-600 hover:text-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {artifacts[key].title}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-md border border-carbon-600 bg-carbon-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-carbon-800 sm:min-h-0"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-carbon-950 hover:bg-emerald-400 sm:min-h-0"
          >
            <Download className="h-3.5 w-3.5" />
            Download {current.filename}
          </button>
        </div>
      </div>

      {activeArtifact === "preview" ? (
        <div className="overflow-hidden rounded-md border border-carbon-700 bg-carbon-950">
          {/* Simulated GitHub PR Comment Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-carbon-700 bg-carbon-850 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-full border border-emerald-500/50 bg-emerald-500/15">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <span className="font-mono text-xs font-bold text-slate-100">aegispr-security-bot</span>
              <span className="rounded-full border border-carbon-600 bg-carbon-900 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                bot
              </span>
              <span className="text-[11px] text-slate-400">commented on Pull Request</span>
            </div>
            <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
              Policy: {(report.policyProfile || "owasp-top-10").toUpperCase()}
            </span>
          </div>

          {/* Comment Body */}
          <div className="space-y-4 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-carbon-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-50">
                  AegisPR Autonomous Security &amp; Adversarial Verification Report
                </h3>
                <p className="mt-0.5 text-slate-400">{report.pr.title}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <span className="rounded border border-carbon-700 bg-carbon-900 px-2 py-1 text-slate-200">
                  Score: <strong className="text-rose-400">{report.metrics.securityScoreBefore}</strong> &rarr;{" "}
                  <strong className="text-emerald-400">{report.metrics.securityScoreAfter}/100</strong>
                </span>
                <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 font-semibold text-emerald-300">
                  {report.metrics.verifiedByDeterministicGate && report.metrics.verifiedByAdversarialCritic
                    ? "DUAL-VERIFIED PASS"
                    : report.mode === "static-only"
                      ? "STATIC PRE-SCAN"
                      : "REVIEW ADVISED"}
                </span>
              </div>
            </div>

            {sandboxProbes.length > 0 && (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-950/15 p-3">
                <div className="mb-2 flex items-center gap-1.5 font-mono text-[11px] font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Isolated VM Exploit Sandbox Verification ({sandboxProbes.filter((p) => p.neutralized).length}/
                  {sandboxProbes.length} Neutralized)
                </div>
                <div className="space-y-1 font-mono text-[11px]">
                  {sandboxProbes.map((p) => (
                    <div key={p.probeId} className="flex flex-wrap items-center justify-between gap-2 text-slate-200">
                      <span>
                        <code>{p.cweId}</code> {p.title}
                      </span>
                      <span className={p.neutralized ? "text-emerald-300" : "text-rose-300"}>
                        {p.originalExploited ? "EXPLOITED" : "SAFE"} &rarr;{" "}
                        {p.neutralized ? "NEUTRALIZED" : "FAILED"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded border border-carbon-700">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="border-b border-carbon-700 bg-carbon-900 text-[10px] text-slate-400">
                  <tr>
                    <th className="px-3 py-2">ID</th>
                    <th className="px-3 py-2">Severity</th>
                    <th className="px-3 py-2">CWE</th>
                    <th className="px-3 py-2">Location</th>
                    <th className="px-3 py-2">Vulnerability / Reliability Issue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-800">
                  {report.findings.map((f) => (
                    <tr key={f.id}>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-300">{f.id}</td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          className={
                            f.severity === "CRITICAL"
                              ? "font-bold text-rose-400"
                              : f.severity === "HIGH"
                                ? "font-bold text-amber-300"
                                : "text-slate-300"
                          }
                        >
                          {f.severity}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-emerald-300">{f.cweId}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-400">
                        {f.filename}:{f.lineStart}
                      </td>
                      <td className="px-3 py-2 font-sans text-slate-200">{f.title}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <pre className="max-h-[420px] overflow-auto rounded-md border border-carbon-700 bg-carbon-950 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
          {current.content}
        </pre>
      )}
    </div>
  );
}
