"use client";

import React from "react";
import { Activity, TerminalSquare } from "lucide-react";
import { LlmTelemetry } from "@/lib/types";

export interface TraceLogEntry {
  id: number;
  level: "info" | "warn" | "error" | "success";
  source: string;
  message: string;
  timestamp: string;
}

interface TelemetryConsoleProps {
  logs: TraceLogEntry[];
  telemetry: LlmTelemetry[];
}

export function TelemetryConsole({ logs, telemetry }: TelemetryConsoleProps) {
  const levelClass = (lvl: TraceLogEntry["level"]) => {
    if (lvl === "success") return "text-emerald-400";
    if (lvl === "warn") return "text-amber-300";
    if (lvl === "error") return "text-rose-400";
    return "text-cyan-300";
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Live Event Stream */}
      <div className="rounded-xl border border-slate-800 bg-obsidian-950/90 p-3.5 lg:col-span-7">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <TerminalSquare className="h-4 w-4 text-cyan-400" />
            Live SSE Orchestration Trace
          </div>
          <span className="font-mono text-[10px] text-slate-500">{logs.length} event(s)</span>
        </div>

        <div className="max-h-80 space-y-1.5 overflow-y-auto rounded-lg border border-slate-800/80 bg-black/50 p-3 font-mono text-[11px]">
          {logs.length === 0 ? (
            <div className="text-slate-500">Waiting for pipeline execution...</div>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="flex gap-2 leading-relaxed">
                <span className="shrink-0 text-slate-600">
                  {new Date(entry.timestamp).toLocaleTimeString([], {
                    hour12: false,
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })}
                </span>
                <span className="shrink-0 text-slate-400">[{entry.source}]</span>
                <span className={levelClass(entry.level)}>{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Per-Agent LLM Telemetry Table */}
      <div className="rounded-xl border border-slate-800 bg-obsidian-950/90 p-3.5 lg:col-span-5">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <Activity className="h-4 w-4 text-emerald-400" />
            Gemini Structured Telemetry
          </div>
          <span className="font-mono text-[10px] text-slate-500">{telemetry.length} call(s)</span>
        </div>

        {telemetry.length === 0 ? (
          <div className="rounded-lg border border-slate-800/80 bg-black/40 p-6 text-center font-mono text-[11px] text-slate-500">
            Real per-agent latency, token usage, fallback &amp; Zod schema status appear here during execution.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-800/80">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-slate-800 bg-obsidian-900 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="px-2.5 py-2">Agent</th>
                  <th className="px-2.5 py-2">Model</th>
                  <th className="px-2.5 py-2 text-right">Latency</th>
                  <th className="px-2.5 py-2 text-right">Tokens</th>
                  <th className="px-2.5 py-2 text-center">Zod</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 bg-black/40">
                {telemetry.map((t, i) => (
                  <tr key={`${t.agent}-${i}`}>
                    <td className="px-2.5 py-2 text-cyan-300">{t.agent}</td>
                    <td className="px-2.5 py-2 text-slate-300">
                      {t.model}
                      {t.fallbackUsed && (
                        <span className="ml-1 rounded bg-amber-500/20 px-1 text-[9px] text-amber-300">
                          FB
                        </span>
                      )}
                    </td>
                    <td className="px-2.5 py-2 text-right text-slate-200">{t.latencyMs}ms</td>
                    <td className="px-2.5 py-2 text-right text-slate-200">{t.totalTokens.toLocaleString()}</td>
                    <td className="px-2.5 py-2 text-center">
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        {t.schemaValid ? "OK" : "ERR"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
