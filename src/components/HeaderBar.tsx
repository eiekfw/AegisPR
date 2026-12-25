"use client";

import React, { useState } from "react";
import {
  ShieldCheck,
  KeyRound,
  SlidersHorizontal,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  X,
  Github,
} from "lucide-react";
import { SecurityPolicyProfile } from "@/lib/types";

interface HeaderBarProps {
  healthLoaded: boolean;
  serverKeyConfigured: boolean;
  primaryModel: string;
  fallbackModel: string;
  byokKey: string;
  onByokKeyChange: (key: string) => void;
  mode: "full-multi-agent" | "static-only";
  onModeChange: (mode: "full-multi-agent" | "static-only") => void;
  policyProfile: SecurityPolicyProfile;
  onPolicyProfileChange: (profile: SecurityPolicyProfile) => void;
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
  policyProfile,
  onPolicyProfileChange,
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
    <header className="sticky top-0 z-30 border-b border-carbon-700/90 bg-carbon-900/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1680px] items-center justify-between gap-3 px-4 lg:px-5">
        {/* Brand Identity */}
        <div className="flex shrink-0 items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-emerald-500/40 bg-emerald-500/10">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-mono text-base font-bold tracking-tight text-slate-50">
              AEGIS<span className="text-emerald-400">/</span>PR
            </h1>
            <span className="hidden rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 sm:inline-block">
              v2.0
            </span>
            <span className="hidden border-l border-carbon-700 pl-2.5 text-xs text-slate-400 xl:inline">
              Forensic Multi-Agent PR Security &amp; Adversarial Patch Workbench
            </span>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex min-w-0 items-center gap-2">
          <div className="hidden items-center gap-2 whitespace-nowrap rounded-md border border-carbon-700 bg-carbon-950 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 lg:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span className="text-slate-200">{primaryModel}</span>
            <span className="text-slate-600">/</span>
            <span className="text-slate-500">{fallbackModel}</span>
          </div>

          <a
            href="https://github.com/eiekfw/AegisPR"
            target="_blank"
            rel="noreferrer"
            className="hidden cursor-pointer items-center gap-1.5 rounded-md border border-carbon-700 bg-carbon-850 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-carbon-600 hover:text-white sm:flex"
          >
            <Github className="h-3.5 w-3.5" />
            <span>Source</span>
          </a>

          <button
            type="button"
            onClick={() => {
              setDraftKey(byokKey);
              setOpenConfig((v) => !v);
            }}
            className={`flex min-h-[40px] cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition sm:min-h-0 ${
              byokKey.trim()
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/20"
                : !healthLoaded
                  ? "border-carbon-700 bg-carbon-850 text-slate-300"
                  : hasKey
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15"
                    : "border-amber-500/45 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
            }`}
          >
            {!healthLoaded && !byokKey.trim() ? (
              <span className="h-2 w-2 animate-pulse rounded-full bg-slate-400" />
            ) : hasKey ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            <span className="whitespace-nowrap">
              {byokKey.trim()
                ? "BYOK Key Active"
                : !healthLoaded
                  ? "Checking Key..."
                  : serverKeyConfigured
                    ? "Hosted Gemini Key Ready"
                    : "Configure API Key"}
            </span>
            <SlidersHorizontal className="h-3.5 w-3.5 opacity-75" />
          </button>
        </div>
      </div>

      {/* Collapsible Engine & BYOK Settings Drawer */}
      {openConfig && (
        <div className="border-t border-carbon-700 bg-carbon-900 px-4 py-4 lg:px-5">
          <div className="mx-auto grid max-w-[1680px] gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                  Google AI Studio API Key (BYOK — request header only, never stored)
                </label>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
                >
                  Get Free Key <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                <input
                  type="password"
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  placeholder={
                    serverKeyConfigured
                      ? "Optional: leave empty to use hosted key, or paste AIza... / AQ... for unlimited BYOK"
                      : "Paste your Google AI Studio key (AIza... or AQ...)"
                  }
                  className="min-w-0 flex-1 rounded-md border border-carbon-600 bg-carbon-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveKey}
                  className="min-h-[40px] cursor-pointer rounded-md bg-emerald-500 px-4 py-2 text-xs font-semibold text-carbon-950 transition hover:bg-emerald-400 sm:min-h-0"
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
                    className="min-h-[40px] cursor-pointer rounded-md border border-carbon-600 px-3 py-2 text-xs text-slate-300 hover:bg-carbon-800 sm:min-h-0"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-2 rounded-md border border-carbon-700 bg-carbon-950 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">Pipeline Controls</span>
                <button
                  type="button"
                  onClick={() => setOpenConfig(false)}
                  className="cursor-pointer text-slate-500 hover:text-slate-200"
                  aria-label="Close config"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Execution Mode</label>
                  <select
                    value={mode}
                    onChange={(e) => onModeChange(e.target.value as "full-multi-agent" | "static-only")}
                    className="w-full rounded-md border border-carbon-600 bg-carbon-900 px-2 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="full-multi-agent">Full Multi-Agent</option>
                    <option value="static-only">Static Pre-Scan Only</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Security Policy</label>
                  <select
                    value={policyProfile}
                    onChange={(e) => onPolicyProfileChange(e.target.value as SecurityPolicyProfile)}
                    className="w-full rounded-md border border-carbon-600 bg-carbon-900 px-2 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="owasp-top-10">OWASP Top 10</option>
                    <option value="fintech-pci">Fintech &amp; PCI-DSS</option>
                    <option value="zero-trust">Strict Zero-Trust</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Max Critic Rounds</label>
                  <select
                    value={maxRounds}
                    onChange={(e) => onMaxRoundsChange(Number(e.target.value))}
                    className="w-full rounded-md border border-carbon-600 bg-carbon-900 px-2 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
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
