"use client";

import React, { useState } from "react";
import { GitPullRequest, Code2, ShieldAlert, Play, Square, Layers, FileCode2 } from "lucide-react";
import { PRESET_SCENARIOS } from "@/lib/presets";
import { Severity } from "@/lib/types";

export interface AuditLaunchPayload {
  inputType: "preset" | "github" | "custom";
  presetId?: string;
  githubPrUrl?: string;
  customTitle?: string;
  customFilename?: string;
  customCode?: string;
}

interface InputWorkbenchProps {
  isRunning: boolean;
  onLaunch: (payload: AuditLaunchPayload) => void;
  onAbort: () => void;
  highlightedLines?: Record<string, Record<number, Severity>>;
}

export function InputWorkbench({ isRunning, onLaunch, onAbort, highlightedLines }: InputWorkbenchProps) {
  const [tab, setTab] = useState<"preset" | "github" | "custom">("preset");
  const [selectedPresetId, setSelectedPresetId] = useState(PRESET_SCENARIOS[2].id);
  const [previewFileIdx, setPreviewFileIdx] = useState(0);

  const [githubPrUrl, setGithubPrUrl] = useState("");
  const [customTitle, setCustomTitle] = useState("feat(api): add user export endpoint");
  const [customFilename, setCustomFilename] = useState("src/api/export.ts");
  const [customCode, setCustomCode] = useState(
    `import { db } from "@/lib/db";\nimport { exec } from "child_process";\n\nexport async function GET(req: Request) {\n  const url = new URL(req.url);\n  const userId = url.searchParams.get("userId") || "";\n  const rows = await db.query(\`SELECT * FROM users WHERE id = '\${userId}'\`);\n  return Response.json({ rows });\n}\n`
  );

  const selectedPreset = PRESET_SCENARIOS.find((p) => p.id === selectedPresetId) || PRESET_SCENARIOS[0];
  const activePreviewFile = selectedPreset.pr.files[previewFileIdx] || selectedPreset.pr.files[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isRunning) return;
    if (tab === "preset") {
      onLaunch({ inputType: "preset", presetId: selectedPresetId });
    } else if (tab === "github") {
      onLaunch({ inputType: "github", githubPrUrl: githubPrUrl.trim() });
    } else {
      onLaunch({
        inputType: "custom",
        customTitle: customTitle.trim(),
        customFilename: customFilename.trim(),
        customCode,
      });
    }
  };

  return (
    <aside className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-carbon-700 bg-carbon-900">
      {/* Rail Header */}
      <div className="border-b border-carbon-700 px-3.5 py-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold tracking-wide text-slate-200">Audit Target</h2>
          <span className="font-mono text-[10px] text-slate-500">PR Ingestor</span>
        </div>

        {/* Segmented Source Switcher */}
        <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-md border border-carbon-700 bg-carbon-950 p-1">
          {[
            { id: "preset", label: "Presets", icon: Layers },
            { id: "github", label: "GitHub PR", icon: GitPullRequest },
            { id: "custom", label: "Code", icon: Code2 },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded px-2 py-2 text-[11px] font-medium transition sm:min-h-0 sm:py-1.5 ${
                  active
                    ? "bg-carbon-800 text-slate-50 shadow-sm ring-1 ring-carbon-600"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary Action CTA — High Contrast Signal Emerald / Crimson */}
      <div className="border-b border-carbon-700 bg-carbon-950/60 px-3.5 py-3">
        {isRunning ? (
          <button
            type="button"
            onClick={onAbort}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-rose-500/60 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            Abort Audit Pipeline
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-emerald-500 px-4 py-2.5 text-xs font-bold text-carbon-950 transition hover:bg-emerald-400 active:scale-[0.99]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Launch Multi-Agent Audit
          </button>
        )}
      </div>

      {/* Source Body */}
      <div className="flex min-w-0 flex-1 flex-col p-3.5">
        {tab === "preset" && (
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="space-y-2">
              {PRESET_SCENARIOS.map((scenario) => {
                const active = scenario.id === selectedPresetId;
                const isMulti = scenario.pr.files.length > 1;
                return (
                  <button
                    key={scenario.id}
                    type="button"
                    onClick={() => {
                      setSelectedPresetId(scenario.id);
                      setPreviewFileIdx(0);
                    }}
                    className={`w-full cursor-pointer rounded-md border border-l-2 p-2.5 text-left transition ${
                      active
                        ? "border-carbon-600 border-l-emerald-400 bg-carbon-800/90"
                        : "border-carbon-700/80 border-l-rose-500/60 bg-carbon-950/60 hover:border-carbon-600 hover:bg-carbon-850"
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          isMulti
                            ? "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                            : "border border-rose-500/35 bg-rose-500/10 text-rose-300"
                        }`}
                      >
                        {scenario.badge}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        PR #{scenario.pr.prNumber}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-100">{scenario.shortLabel}</div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {scenario.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded border border-carbon-700 bg-carbon-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Embedded Live Source Code Preview inside Rail */}
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-md border border-carbon-700 bg-carbon-950">
              <div className="flex items-center justify-between border-b border-carbon-700 bg-carbon-850 px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 font-mono text-[10px] font-medium text-slate-300">
                  <ShieldAlert className="h-3 w-3 text-rose-400" />
                  Target Source ({selectedPreset.pr.files.length} file
                  {selectedPreset.pr.files.length > 1 ? "s" : ""})
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  {activePreviewFile.content.split("\n").length} LOC
                </span>
              </div>

              {selectedPreset.pr.files.length > 1 && (
                <div className="flex flex-wrap gap-1 border-b border-carbon-700 bg-carbon-900 px-2 py-1.5">
                  {selectedPreset.pr.files.map((f, idx) => (
                    <button
                      key={f.filename}
                      type="button"
                      onClick={() => setPreviewFileIdx(idx)}
                      className={`flex min-h-[36px] cursor-pointer items-center gap-1 rounded px-2.5 py-1.5 font-mono text-[10px] transition sm:min-h-0 sm:px-2 sm:py-0.5 ${
                        previewFileIdx === idx
                          ? "bg-carbon-800 text-emerald-300 ring-1 ring-emerald-500/40"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <FileCode2 className="h-3 w-3" />
                      {f.filename.split("/").pop()}
                    </button>
                  ))}
                </div>
              )}

              <div className="max-h-[280px] min-w-0 overflow-auto p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-300">
                {activePreviewFile.content.split("\n").map((line, i) => {
                  const lineNum = i + 1;
                  const sev = highlightedLines?.[activePreviewFile.filename]?.[lineNum];
                  const rowCls =
                    sev === "CRITICAL"
                      ? "border-l-2 border-rose-500 bg-rose-500/15 pl-1.5 -ml-2"
                      : sev === "HIGH"
                        ? "border-l-2 border-amber-400 bg-amber-500/12 pl-1.5 -ml-2"
                        : sev
                          ? "border-l-2 border-yellow-400/70 bg-yellow-500/10 pl-1.5 -ml-2"
                          : "";
                  return (
                    <div key={i} className={`flex gap-2.5 whitespace-pre ${rowCls}`}>
                      <span
                        className={`w-5 shrink-0 select-none text-right ${
                          sev === "CRITICAL"
                            ? "font-bold text-rose-400"
                            : sev === "HIGH"
                              ? "font-bold text-amber-300"
                              : "text-slate-600"
                        }`}
                      >
                        {lineNum}
                      </span>
                      <span className={sev ? "text-slate-100" : "text-slate-300"}>{line || " "}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === "github" && (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Public GitHub Pull Request URL
              </label>
              <input
                type="url"
                required
                value={githubPrUrl}
                onChange={(e) => setGithubPrUrl(e.target.value)}
                placeholder="https://github.com/express-rate-limit/express-rate-limit/pull/721"
                className="w-full rounded-md border border-carbon-600 bg-carbon-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-400">Verified live public PR samples:</div>
              {[
                {
                  label: "express-rate-limit #721",
                  sub: "source/validations.ts (Validation Guard)",
                  url: "https://github.com/express-rate-limit/express-rate-limit/pull/721",
                },
                {
                  label: "hono #5695",
                  sub: "2-file AWS Lambda & Bun adapters",
                  url: "https://github.com/honojs/hono/pull/5695",
                },
              ].map((sample) => (
                <button
                  key={sample.url}
                  type="button"
                  onClick={() => setGithubPrUrl(sample.url)}
                  className="w-full cursor-pointer rounded-md border border-carbon-700 bg-carbon-950 p-2.5 text-left transition hover:border-emerald-500/45 hover:bg-carbon-850"
                >
                  <div className="font-mono text-[11px] font-semibold text-emerald-300">{sample.label}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{sample.sub}</div>
                </button>
              ))}
            </div>

            <p className="rounded-md border border-carbon-700/80 bg-carbon-950/60 p-2.5 text-[11px] leading-relaxed text-slate-400">
              Fetches live PR metadata and prioritizes executable source files over docs, lockfiles, and tests with
              10s AbortSignal timeouts.
            </p>
          </form>
        )}

        {tab === "custom" && (
          <div className="space-y-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">PR Title</label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                className="w-full rounded-md border border-carbon-600 bg-carbon-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">File Path</label>
              <input
                type="text"
                value={customFilename}
                onChange={(e) => setCustomFilename(e.target.value)}
                className="w-full rounded-md border border-carbon-600 bg-carbon-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Source Code</label>
              <textarea
                rows={12}
                value={customCode}
                onChange={(e) => setCustomCode(e.target.value)}
                className="w-full rounded-md border border-carbon-600 bg-carbon-950 p-2.5 font-mono text-[11px] leading-relaxed text-slate-200 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
