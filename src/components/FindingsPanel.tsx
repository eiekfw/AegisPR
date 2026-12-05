"use client";

import React, { useState } from "react";
import { AlertOctagon, ShieldAlert, Terminal, ChevronDown, ChevronUp, Cpu, Swords } from "lucide-react";
import { Finding, Severity } from "@/lib/types";

interface FindingsPanelProps {
  findings: Finding[];
  attackSurfaceSummary?: string;
  reliabilitySummary?: string;
}

function severityStyle(sev: Severity): string {
  switch (sev) {
    case "CRITICAL":
      return "border-rose-500/50 bg-rose-500/15 text-rose-300";
    case "HIGH":
      return "border-orange-500/50 bg-orange-500/15 text-orange-300";
    case "MEDIUM":
      return "border-amber-500/45 bg-amber-500/15 text-amber-200";
    default:
      return "border-sky-500/40 bg-sky-500/15 text-sky-300";
  }
}

export function FindingsPanel({
  findings,
  attackSurfaceSummary,
  reliabilitySummary,
}: FindingsPanelProps) {
  const [filter, setFilter] = useState<"all" | "security" | "architecture" | "high">("all");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const filtered = findings.filter((f) => {
    if (filter === "security") return f.category === "security";
    if (filter === "architecture") return f.category === "architecture";
    if (filter === "high") return f.severity === "CRITICAL" || f.severity === "HIGH";
    return true;
  });

  const toggle = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-4">
      {(attackSurfaceSummary || reliabilitySummary) && (
        <div className="grid gap-3 md:grid-cols-2">
          {attackSurfaceSummary && (
            <div className="rounded-xl border border-rose-500/25 bg-rose-950/15 p-3.5">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                <Swords className="h-3.5 w-3.5" />
                Red-Team Attack Surface Summary
              </div>
              <p className="text-xs leading-relaxed text-slate-300">{attackSurfaceSummary}</p>
            </div>
          )}
          {reliabilitySummary && (
            <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/15 p-3.5">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
                <Cpu className="h-3.5 w-3.5" />
                Architecture &amp; Reliability Summary
              </div>
              <p className="text-xs leading-relaxed text-slate-300">{reliabilitySummary}</p>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {[
            { id: "all", label: `All (${findings.length})` },
            { id: "high", label: `Critical / High (${findings.filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH").length})` },
            { id: "security", label: `Security (${findings.filter((f) => f.category === "security").length})` },
            { id: "architecture", label: `Architecture (${findings.filter((f) => f.category === "architecture").length})` },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilter(btn.id as typeof filter)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                filter === btn.id
                  ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-200"
                  : "border-slate-800 bg-obsidian-950 text-slate-400 hover:text-slate-200"
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-obsidian-950/70 p-8 text-center text-xs text-slate-400">
          No findings match the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((f, idx) => {
            const expanded = expandedIds[f.id] ?? idx < 2;
            return (
              <div
                key={`${f.id}-${idx}`}
                className="overflow-hidden rounded-xl border border-slate-800 bg-obsidian-950/90 transition hover:border-slate-700"
              >
                <button
                  type="button"
                  onClick={() => toggle(f.id)}
                  className="flex w-full items-start justify-between gap-3 p-3.5 text-left"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${severityStyle(
                          f.severity
                        )}`}
                      >
                        {f.severity === "CRITICAL" ? (
                          <AlertOctagon className="h-3 w-3" />
                        ) : (
                          <ShieldAlert className="h-3 w-3" />
                        )}
                        {f.severity}
                      </span>
                      <span className="rounded border border-slate-700 bg-obsidian-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                        {f.id}
                      </span>
                      <span className="rounded border border-slate-700/80 bg-obsidian-900 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                        {f.cweId}
                      </span>
                      <span className="rounded border border-slate-800 bg-obsidian-900 px-1.5 py-0.5 text-[10px] text-slate-400">
                        {f.owaspCategory}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {f.filename}:{f.lineStart}
                        {f.lineEnd > f.lineStart ? `-${f.lineEnd}` : ""}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-white">{f.title}</h3>
                    <p className="text-xs text-slate-300">{f.summary}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 text-slate-400">
                    <span className="hidden font-mono text-[10px] text-slate-500 sm:inline">
                      {Math.round(f.confidence * 100)}% conf
                    </span>
                    {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </div>
                </button>

                {expanded && (
                  <div className="space-y-3 border-t border-slate-800/80 bg-obsidian-900/50 p-3.5 text-xs">
                    <div className="grid gap-3 md:grid-cols-2">
                      <div>
                        <div className="mb-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Root Cause
                        </div>
                        <p className="leading-relaxed text-slate-200">{f.rootCause}</p>
                      </div>
                      <div>
                        <div className="mb-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Blast Radius / Impact
                        </div>
                        <p className="leading-relaxed text-slate-200">{f.impact}</p>
                      </div>
                    </div>

                    <div className="rounded-lg border border-rose-500/25 bg-black/50 p-3">
                      <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                        <Terminal className="h-3.5 w-3.5" />
                        Exploit PoC / Reproduction Trace
                      </div>
                      <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-rose-100">
                        {f.exploitPoc}
                      </pre>
                    </div>

                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/15 p-3">
                      <div className="mb-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                        Recommended Remediation
                      </div>
                      <p className="leading-relaxed text-emerald-100">{f.recommendation}</p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
