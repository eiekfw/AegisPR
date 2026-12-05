"use client";

import React, { useState } from "react";
import { GitPullRequest, Code2, Sparkles, Play, Square, ChevronDown, ChevronUp, ShieldAlert } from "lucide-react";
import { PRESET_SCENARIOS } from "@/lib/presets";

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
}

export function InputWorkbench({ isRunning, onLaunch, onAbort }: InputWorkbenchProps) {
  const [tab, setTab] = useState<"preset" | "github" | "custom">("preset");
  const [selectedPresetId, setSelectedPresetId] = useState(PRESET_SCENARIOS[0].id);
  const [showPreview, setShowPreview] = useState(false);
  const [previewFileIdx, setPreviewFileIdx] = useState(0);

  const [githubPrUrl, setGithubPrUrl] = useState("");
  const [customTitle, setCustomTitle] = useState("feat(api): add user export endpoint");
  const [customFilename, setCustomFilename] = useState("src/api/export.ts");
  const [customCode, setCustomCode] = useState(
    `import { db } from "@/lib/db";\nimport { exec } from "child_process";\n\nexport async function GET(req: Request) {\n  const url = new URL(req.url);\n  const userId = url.searchParams.get("userId") || "";\n  const rows = await db.query(\`SELECT * FROM users WHERE id = '\${userId}'\`);\n  return Response.json({ rows });\n}\n`
  );

  const selectedPreset = PRESET_SCENARIOS.find((p) => p.id === selectedPresetId) || PRESET_SCENARIOS[0];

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
    <section className="rounded-2xl border border-slate-800/90 bg-obsidian-900/90 p-4 shadow-xl sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-obsidian-950 p-1">
          <button
            type="button"
            onClick={() => setTab("preset")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === "preset"
                ? "bg-cyan-500/15 text-cyan-300 shadow-inner"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Curated Vulnerable PRs
          </button>
          <button
            type="button"
            onClick={() => setTab("github")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === "github"
                ? "bg-cyan-500/15 text-cyan-300 shadow-inner"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <GitPullRequest className="h-3.5 w-3.5" />
            Live GitHub PR URL
          </button>
          <button
            type="button"
            onClick={() => setTab("custom")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === "custom"
                ? "bg-cyan-500/15 text-cyan-300 shadow-inner"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            Paste Code / Diff
          </button>
        </div>

        <div className="flex items-center gap-2">
          {isRunning ? (
            <button
              type="button"
              onClick={onAbort}
              className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Abort Pipeline
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 shadow-[0_0_24px_rgba(6,182,212,0.28)] transition hover:brightness-110"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Launch Multi-Agent Audit
            </button>
          )}
        </div>
      </div>

      {tab === "preset" && (
        <div className="space-y-3">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {PRESET_SCENARIOS.map((scenario) => {
              const active = scenario.id === selectedPresetId;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  onClick={() => {
                    setSelectedPresetId(scenario.id);
                    setPreviewFileIdx(0);
                  }}
                  className={`group rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-cyan-500/70 bg-cyan-500/10 shadow-[0_0_20px_rgba(6,182,212,0.12)]"
                      : "border-slate-800 bg-obsidian-950/70 hover:border-slate-700 hover:bg-obsidian-850"
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                      {scenario.badge}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">PR #{scenario.pr.prNumber}</span>
                  </div>
                  <div className="text-xs font-semibold text-slate-100">{scenario.shortLabel}</div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {scenario.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded border border-slate-700/80 bg-obsidian-900 px-1.5 py-0.5 text-[10px] text-slate-400"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-obsidian-950/70">
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2 text-xs text-slate-300 hover:text-white"
            >
              <span className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                <span>
                  {selectedPreset.pr.files.length > 1
                    ? `${selectedPreset.pr.files.length} files (${selectedPreset.pr.files.map((f) => f.filename).join(", ")})`
                    : selectedPreset.pr.files[0].filename}
                </span>
                <span className="text-slate-500">&mdash; {selectedPreset.pr.title}</span>
              </span>
              {showPreview ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
            </button>
            {showPreview && (
              <div className="border-t border-slate-800/80">
                {selectedPreset.pr.files.length > 1 && (
                  <div className="flex flex-wrap gap-1.5 border-b border-slate-800/80 bg-obsidian-900/60 px-3.5 py-2">
                    {selectedPreset.pr.files.map((f, idx) => (
                      <button
                        key={f.filename}
                        type="button"
                        onClick={() => setPreviewFileIdx(idx)}
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                          previewFileIdx === idx
                            ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-200"
                            : "border-slate-700 bg-obsidian-950 text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {f.filename}
                      </button>
                    ))}
                  </div>
                )}
                <pre className="max-h-64 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-slate-300">
                  {(selectedPreset.pr.files[previewFileIdx] || selectedPreset.pr.files[0]).content}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "github" && (
        <form onSubmit={handleSubmit} className="space-y-2.5">
          <label className="block text-xs font-medium text-slate-300">
            Public GitHub Pull Request URL (live ingestion via GitHub REST API)
          </label>
          <input
            type="url"
            required
            value={githubPrUrl}
            onChange={(e) => setGithubPrUrl(e.target.value)}
            placeholder="https://github.com/express-rate-limit/express-rate-limit/pull/721"
            className="w-full rounded-xl border border-slate-700 bg-obsidian-950 px-3.5 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-400">Try a verified live public PR:</span>
            {[
              {
                label: "express-rate-limit #721 (Validation Guard)",
                url: "https://github.com/express-rate-limit/express-rate-limit/pull/721",
              },
              {
                label: "hono #5695 (2-File Adapter PR)",
                url: "https://github.com/honojs/hono/pull/5695",
              },
            ].map((sample) => (
              <button
                key={sample.url}
                type="button"
                onClick={() => setGithubPrUrl(sample.url)}
                className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1 font-mono text-[11px] text-cyan-200 transition hover:bg-cyan-500/20"
              >
                {sample.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">
            AegisPR fetches real PR metadata, changed source files (automatically filtering lockfiles &amp; binaries),
            and runs the full deterministic + adversarial verification DAG live.
          </p>
        </form>
      )}

      {tab === "custom" && (
        <div className="space-y-2.5">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="PR Title"
              className="rounded-lg border border-slate-700 bg-obsidian-950 px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
            <input
              type="text"
              value={customFilename}
              onChange={(e) => setCustomFilename(e.target.value)}
              placeholder="Filename (e.g. src/api/handler.ts)"
              className="rounded-lg border border-slate-700 bg-obsidian-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <textarea
            rows={7}
            value={customCode}
            onChange={(e) => setCustomCode(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-obsidian-950 p-3 font-mono text-xs leading-relaxed text-slate-200 focus:border-cyan-500 focus:outline-none"
          />
        </div>
      )}
    </section>
  );
}
