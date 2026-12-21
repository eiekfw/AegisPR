"use client";

import React, { useState } from "react";
import { Download, Copy, Check, FileJson, FileDiff, FileText, Workflow } from "lucide-react";
import { AuditReport } from "@/lib/types";

interface ExportDrawerProps {
  report: AuditReport;
}

export function ExportDrawer({ report }: ExportDrawerProps) {
  const [activeArtifact, setActiveArtifact] = useState<"sarif" | "patch" | "markdown" | "cicd">("sarif");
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
            -d "{\\"inputType\\":\\"github\\",\\"githubPrUrl\\":\\"$PR_URL\\",\\"mode\\":\\"full-multi-agent\\",\\"maxRefinementRounds\\":2}" \\
            | grep '^data: ' | tail -n 1 | sed 's/^data: //' > aegis-event.json
          node -e 'const e=JSON.parse(require("fs").readFileSync("aegis-event.json","utf8")); require("fs").writeFileSync("aegispr.sarif", e.report.sarifJson); require("fs").writeFileSync("aegispr-fix.patch", e.report.finalUnifiedPatch || "");'

      - name: Upload SARIF v2.1.0 to GitHub Code Scanning
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: aegispr.sarif
`;

  const artifacts = {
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
          {(["sarif", "patch", "markdown", "cicd"] as const).map((key) => {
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

      <pre className="max-h-[420px] overflow-auto rounded-md border border-carbon-700 bg-carbon-950 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
        {current.content}
      </pre>
    </div>
  );
}
