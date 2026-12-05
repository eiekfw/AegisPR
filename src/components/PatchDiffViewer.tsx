"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, XCircle, ShieldCheck, Skull, FileDiff, Code2, Copy, Check, RotateCcw } from "lucide-react";
import { VerificationRound } from "@/lib/types";

interface PatchDiffViewerProps {
  rounds: VerificationRound[];
}

export function PatchDiffViewer({ rounds }: PatchDiffViewerProps) {
  const [selectedRoundIdx, setSelectedRoundIdx] = useState(Math.max(0, rounds.length - 1));
  const [viewMode, setViewMode] = useState<"diff" | "full">("diff");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (rounds.length > 0) {
      setSelectedRoundIdx(rounds.length - 1);
    }
  }, [rounds.length]);

  if (rounds.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-obsidian-950/70 p-8 text-center text-xs text-slate-400">
        No patch synthesis rounds available yet. Launch a Full Multi-Agent Audit to generate and adversarially verify
        code remediations.
      </div>
    );
  }

  const safeIdx = Math.min(selectedRoundIdx, rounds.length - 1);
  const current = rounds[safeIdx];

  const handleCopy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const selfCorrected = rounds.length > 1 && !rounds[0].accepted && rounds[rounds.length - 1].accepted;

  return (
    <div className="space-y-4">
      {selfCorrected && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
          <div className="flex items-center gap-2 font-semibold">
            <RotateCcw className="h-4 w-4 text-emerald-400" />
            <span>
              Closed-Loop Self-Correction Converged: Round 1 rejected by verification gate/critic &rarr; auto-refined
              and Dual-Verified PASS in Round {rounds.length}.
            </span>
          </div>
          <span className="font-mono text-[10px] text-emerald-300">Compare Round 1 vs Round {rounds.length} below</span>
        </div>
      )}

      {/* Round Selector + View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {rounds.map((r, idx) => (
            <button
              key={r.round}
              type="button"
              onClick={() => setSelectedRoundIdx(idx)}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition ${
                idx === safeIdx
                  ? "border-cyan-500/70 bg-cyan-500/15 text-cyan-200"
                  : "border-slate-800 bg-obsidian-950 text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>Round {r.round}</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] ${
                  r.accepted
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-rose-500/20 text-rose-300"
                }`}
              >
                {r.accepted ? "VERIFIED PASS" : "REJECTED"}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-obsidian-950 p-1">
          <button
            type="button"
            onClick={() => setViewMode("diff")}
            className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
              viewMode === "diff" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <FileDiff className="h-3.5 w-3.5" />
            Unified Diff
          </button>
          <button
            type="button"
            onClick={() => setViewMode("full")}
            className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
              viewMode === "full" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            Full Patched File
          </button>
        </div>
      </div>

      {/* Verification Proof Grid: Deterministic Gate + Adversarial Critic */}
      <div className="grid gap-3 lg:grid-cols-2">
        {/* Deterministic Gate */}
        <div className="rounded-xl border border-slate-800 bg-obsidian-950/90 p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-cyan-400" />
              Deterministic Verification Gate
            </div>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${
                current.deterministicGate.passed
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-rose-500/40 bg-rose-500/15 text-rose-300"
              }`}
            >
              {current.deterministicGate.passed ? "ALL GATES PASSED" : "GATE VIOLATION"}
            </span>
          </div>
          <div className="space-y-2">
            {current.deterministicGate.checks.map((chk, i) => (
              <div
                key={`${chk.name}-${i}`}
                className="flex items-start gap-2 rounded-lg border border-slate-800/80 bg-obsidian-900/60 p-2 text-xs"
              >
                {chk.passed ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                )}
                <div>
                  <div className="font-medium text-slate-200">
                    {chk.name}
                    {chk.filename ? <span className="ml-1.5 font-mono text-[10px] text-slate-500">{chk.filename}</span> : null}
                  </div>
                  <div className="text-[11px] text-slate-400">{chk.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Adversarial Critic */}
        <div className="rounded-xl border border-slate-800 bg-obsidian-950/90 p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Skull className="h-4 w-4 text-amber-400" />
              Adversarial Critic Red-Team Test
            </div>
            {current.adversarialCritic && (
              <span
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${
                  current.adversarialCritic.verdict === "PASS"
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                }`}
              >
                {current.adversarialCritic.verdict} &bull; {current.adversarialCritic.overallScore}/100
              </span>
            )}
          </div>

          {current.adversarialCritic ? (
            <div className="space-y-2">
              <p className="text-xs leading-relaxed text-slate-300">{current.adversarialCritic.summary}</p>
              {current.adversarialCritic.bypassAttempts.map((b, i) => (
                <div
                  key={`${b.targetFindingId}-${i}`}
                  className="rounded-lg border border-slate-800/80 bg-obsidian-900/60 p-2 text-xs"
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold text-cyan-300">
                      Target: {b.targetFindingId}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        b.bypassSucceeded
                          ? "bg-rose-500/20 text-rose-300"
                          : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {b.bypassSucceeded ? "BYPASS SUCCEEDED" : "ATTACK BLOCKED"}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-amber-200">{b.attackVector}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{b.reasoning}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">No adversarial critic evaluation recorded.</p>
          )}
        </div>
      </div>

      {/* Unified Diff or Full Patched Files */}
      <div className="space-y-3">
        {viewMode === "diff"
          ? current.unifiedDiffs.map((d) => (
              <div key={d.filename} className="overflow-hidden rounded-xl border border-slate-800 bg-obsidian-950">
                <div className="flex items-center justify-between border-b border-slate-800 bg-obsidian-900 px-3.5 py-2">
                  <span className="font-mono text-xs font-semibold text-slate-200">{d.filename}</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(d.unifiedDiff)}
                    className="flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                  >
                    {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    {copied ? "Copied" : "Copy Diff"}
                  </button>
                </div>
                <div className="max-h-[500px] overflow-auto p-3 font-mono text-[11px] leading-relaxed">
                  {d.unifiedDiff.split("\n").map((line, idx) => {
                    let cls = "text-slate-300";
                    if (line.startsWith("+") && !line.startsWith("+++")) {
                      cls = "bg-emerald-500/15 text-emerald-200";
                    } else if (line.startsWith("-") && !line.startsWith("---")) {
                      cls = "bg-rose-500/15 text-rose-200";
                    } else if (line.startsWith("@@")) {
                      cls = "bg-cyan-500/10 text-cyan-300";
                    } else if (line.startsWith("---") || line.startsWith("+++")) {
                      cls = "text-slate-500";
                    }
                    return (
                      <div key={idx} className={`whitespace-pre px-2 ${cls}`}>
                        {line || " "}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          : current.patchedFiles.map((pf) => (
              <div key={pf.filename} className="overflow-hidden rounded-xl border border-slate-800 bg-obsidian-950">
                <div className="flex items-center justify-between border-b border-slate-800 bg-obsidian-900 px-3.5 py-2">
                  <div>
                    <span className="font-mono text-xs font-semibold text-slate-200">{pf.filename}</span>
                    <span className="ml-2 text-[11px] text-slate-400">&mdash; {pf.rationale}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(pf.patchedContent)}
                    className="flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                  >
                    {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    Copy File
                  </button>
                </div>
                <pre className="max-h-[500px] overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-slate-200">
                  {pf.patchedContent}
                </pre>
              </div>
            ))}
      </div>
    </div>
  );
}
