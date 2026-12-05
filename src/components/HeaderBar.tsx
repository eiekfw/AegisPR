"use client";

import React, { useState } from "react";
import { ShieldCheck, KeyRound, SlidersHorizontal, CheckCircle2, AlertTriangle, ExternalLink, X, Github } from "lucide-react";

interface HeaderBarProps {
  healthLoaded: boolean;
  serverKeyConfigured: boolean;
  primaryModel: string;
  fallbackModel: string;
  byokKey: string;
  onByokKeyChange: (key: string) => void;
  mode: "full-multi-agent" | "static-only";
  onModeChange: (mode: "full-multi-agent" | "static-only") => void;
  maxRounds: number;
  onMaxRoundsChange: (rounds: number) => void;
}

export function HeaderBar({
  healthLoaded,
  serverKeyConfigured,
  primaryModel,
  fallbackModel,
  byokKey,
  onByokKeyChange,
  mode,
  onModeChange,
  maxRounds,
  onMaxRoundsChange,
}: HeaderBarProps) {
  const [openConfig, setOpenConfig] = useState(false);
  const [draftKey, setDraftKey] = useState(byokKey);

  const hasKey = Boolean(byokKey.trim()) || serverKeyConfigured;

  const handleSaveKey = () => {
    onByokKeyChange(draftKey.trim());
    setOpenConfig(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-obsidian-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/10 shadow-[0_0_24px_rgba(6,182,212,0.18)]">
            <ShieldCheck className="h-5 w-5 text-cyan-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-white">AegisPR</h1>
              <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                Multi-Agent Verifier v1.0
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Autonomous PR Security Auditing &bull; Deterministic Gate &bull; Adversarial Patch Refinement
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="https://github.com/eiekfw/AegisPR"
            target="_blank"
            rel="noreferrer"
            className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-obsidian-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white sm:flex"
          >
            <Github className="h-3.5 w-3.5" />
            <span>Source</span>
          </a>

          <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-obsidian-900 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 md:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span>{primaryModel}</span>
            <span className="text-slate-600">&rarr;</span>
            <span className="text-slate-400">{fallbackModel}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              setDraftKey(byokKey);
              setOpenConfig((v) => !v);
            }}
            className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              byokKey.trim()
                ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
                : !healthLoaded
                  ? "border-slate-700 bg-obsidian-900 text-slate-300"
                  : hasKey
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                    : "border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
            }`}
          >
            {!healthLoaded && !byokKey.trim() ? (
              <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-400" />
            ) : hasKey ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            <span>
              {byokKey.trim()
                ? "BYOK Gemini Key Active"
                : !healthLoaded
                  ? "Checking Key..."
                  : serverKeyConfigured
                    ? "Hosted Gemini Key Ready"
                    : "Configure Gemini API Key"}
            </span>
            <SlidersHorizontal className="h-3.5 w-3.5 opacity-75" />
          </button>
        </div>
      </div>

      {openConfig && (
        <div className="border-t border-slate-800 bg-obsidian-900/95 px-4 py-4 sm:px-6">
          <div className="mx-auto grid max-w-[1440px] gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <div className="mb-1.5 flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
                  Google AI Studio API Key (BYOK — memory/header only, never persisted on server)
                </label>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-300"
                >
                  Get Free Key <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  placeholder={
                    serverKeyConfigured
                      ? "Optional: leave empty to use hosted server key, or paste AIza... / AQ... for unlimited BYOK"
                      : "Paste your Google AI Studio key (AIza... or AQ...)"
                  }
                  className="w-full rounded-lg border border-slate-700 bg-obsidian-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveKey}
                  className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
                >
                  Apply
                </button>
                {byokKey && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftKey("");
                      onByokKeyChange("");
                    }}
                    className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-2 rounded-lg border border-slate-800 bg-obsidian-950/70 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">Pipeline Engine Controls</span>
                <button
                  type="button"
                  onClick={() => setOpenConfig(false)}
                  className="text-slate-500 hover:text-slate-300"
                  aria-label="Close config"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Execution Mode</label>
                  <select
                    value={mode}
                    onChange={(e) => onModeChange(e.target.value as "full-multi-agent" | "static-only")}
                    className="w-full rounded-md border border-slate-700 bg-obsidian-900 px-2 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="full-multi-agent">Full Multi-Agent</option>
                    <option value="static-only">Static Pre-Scan Only</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Max Critic Rounds</label>
                  <select
                    value={maxRounds}
                    onChange={(e) => onMaxRoundsChange(Number(e.target.value))}
                    className="w-full rounded-md border border-slate-700 bg-obsidian-900 px-2 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                  >
                    <option value={1}>1 Round</option>
                    <option value={2}>2 Rounds (Auto-Loop)</option>
                    <option value={3}>3 Rounds (Strict)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
