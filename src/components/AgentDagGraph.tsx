"use client";

import React from "react";
import {
  FileCode2,
  ScanSearch,
  Swords,
  Cpu,
  Wrench,
  ShieldCheck,
  Skull,
  FileOutput,
  RotateCcw,
} from "lucide-react";
import { AgentNodeId, LlmTelemetry, NodeStatus } from "@/lib/types";

export interface DagNodeViewState {
  status: NodeStatus;
  message: string;
  round?: number;
}

interface AgentDagGraphProps {
  nodeStates: Record<AgentNodeId, DagNodeViewState>;
  telemetry: LlmTelemetry[];
  loopBackActive: boolean;
  loopBackCount: number;
}

const NODE_META: Record<
  AgentNodeId,
  { title: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }
> = {
  ingestor: { title: "PR Ingestor", subtitle: "GitHub API / Normalizer", icon: FileCode2 },
  static_scanner: { title: "Static Pre-Scanner", subtitle: "13 CWE/Taint Rules", icon: ScanSearch },
  red_team: { title: "Red-Team Agent", subtitle: "Exploit PoC Synthesis", icon: Swords },
  architecture: { title: "Architecture Agent", subtitle: "Concurrency & Reliability", icon: Cpu },
  patch_synthesizer: { title: "Patch Synthesizer", subtitle: "Surgical Full-File Fix", icon: Wrench },
  deterministic_gate: { title: "Deterministic Gate", subtitle: "Syntax + Sink Verifier", icon: ShieldCheck },
  adversarial_critic: { title: "Adversarial Critic", subtitle: "Bypass & Regression Test", icon: Skull },
  report_synthesizer: { title: "Artifact Exporter", subtitle: "SARIF 2.1 + Git Patch", icon: FileOutput },
};

function statusStyles(status: NodeStatus) {
  switch (status) {
    case "running":
      return {
        border: "border-cyan-400/80 shadow-[0_0_20px_rgba(34,211,238,0.22)]",
        badge: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
        dot: "bg-cyan-400 animate-ping",
        label: "RUNNING",
      };
    case "retrying":
      return {
        border: "border-amber-400/85 shadow-[0_0_22px_rgba(251,191,36,0.25)]",
        badge: "bg-amber-500/20 text-amber-300 border-amber-500/40",
        dot: "bg-amber-400 animate-ping",
        label: "REFINING",
      };
    case "passed":
      return {
        border: "border-emerald-500/60 bg-emerald-950/15",
        badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
        dot: "bg-emerald-400",
        label: "PASSED",
      };
    case "warning":
      return {
        border: "border-amber-500/60 bg-amber-950/15",
        badge: "bg-amber-500/15 text-amber-300 border-amber-500/35",
        dot: "bg-amber-400",
        label: "SIGNALS",
      };
    case "failed":
      return {
        border: "border-rose-500/70 bg-rose-950/20",
        badge: "bg-rose-500/20 text-rose-300 border-rose-500/40",
        dot: "bg-rose-400",
        label: "REJECTED",
      };
    default:
      return {
        border: "border-slate-800/90",
        badge: "bg-slate-800/70 text-slate-400 border-slate-700",
        dot: "bg-slate-600",
        label: "IDLE",
      };
  }
}

export function AgentDagGraph({
  nodeStates,
  telemetry,
  loopBackActive,
  loopBackCount,
}: AgentDagGraphProps) {
  const latestTelemetryFor = (id: AgentNodeId) => {
    const matches = telemetry.filter((t) => t.agent === id);
    return matches[matches.length - 1];
  };

  const allNodeIds: AgentNodeId[] = [
    "ingestor",
    "static_scanner",
    "red_team",
    "architecture",
    "patch_synthesizer",
    "deterministic_gate",
    "adversarial_critic",
    "report_synthesizer",
  ];
  const completedCount = allNodeIds.filter((id) => {
    const st = nodeStates[id]?.status;
    return st === "passed" || st === "warning";
  }).length;
  const progressPct = Math.round((completedCount / allNodeIds.length) * 100);

  const renderNode = (id: AgentNodeId) => {
    const meta = NODE_META[id];
    const state = nodeStates[id] || { status: "idle", message: "Awaiting upstream stage..." };
    const st = statusStyles(state.status);
    const Icon = meta.icon;
    const tel = latestTelemetryFor(id);

    return (
      <div
        key={id}
        className={`relative rounded-xl border bg-obsidian-950/90 p-3 transition-all duration-300 ${st.border}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-obsidian-900">
              <Icon className="h-3.5 w-3.5 text-cyan-300" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-100">{meta.title}</div>
              <div className="text-[10px] text-slate-400">{meta.subtitle}</div>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wide ${st.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
            {st.label}
            {state.round ? ` R${state.round}` : ""}
          </span>
        </div>

        <p className="mt-2 line-clamp-2 min-h-[28px] text-[11px] leading-snug text-slate-300">
          {state.message}
        </p>

        {tel && (
          <div className="mt-2 flex items-center justify-between border-t border-slate-800/80 pt-1.5 font-mono text-[10px] text-slate-400">
            <span>{tel.latencyMs}ms</span>
            <span>{tel.totalTokens.toLocaleString()} tok</span>
            <span className={tel.fallbackUsed ? "text-amber-300" : "text-emerald-400"}>
              {tel.fallbackUsed ? "fallback" : "zod ok"}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-obsidian-900/90 p-4 shadow-xl sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold tracking-tight text-white">
            Live Multi-Agent Orchestration DAG &amp; Adversarial Feedback Loop
          </h2>
          <p className="text-xs text-slate-400">
            Parallel specialist fan-out + hybrid deterministic gate &amp; closed-loop adversarial critic verification
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {loopBackCount > 0 && (
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                loopBackActive
                  ? "border-amber-400/70 bg-amber-500/20 text-amber-200 animate-pulse"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-300"
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Self-Correction Loop ({loopBackCount}x)
            </div>
          )}
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-obsidian-950 px-2.5 py-1 font-mono text-[11px] text-slate-300">
            <span className="text-slate-500">DAG</span>
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="text-cyan-300">{completedCount}/8</span>
          </div>
        </div>
      </div>

      {/* Stage Progression Strip */}
      <div className="mb-3 hidden items-center justify-between rounded-xl border border-slate-800/70 bg-obsidian-950/60 px-4 py-1.5 font-mono text-[10px] text-slate-400 lg:flex">
        <span>1. Ingest &amp; Static Taint</span>
        <span className="text-cyan-500">&mdash;&mdash;&rarr;</span>
        <span>2. Parallel Red-Team || Architecture</span>
        <span className="text-cyan-500">&mdash;&mdash;&rarr;</span>
        <span className={loopBackActive ? "font-bold text-amber-300" : "text-amber-300/80"}>
          3&ndash;4. Patch &rarr; Gate &rarr; Critic &#8634; Loop
        </span>
        <span className="text-emerald-500">&mdash;&mdash;&rarr;</span>
        <span className="text-emerald-300">5. Dual-Verified SARIF &amp; Patch</span>
      </div>

      {/* 4-Column Pipeline Topology */}
      <div className="grid gap-3 lg:grid-cols-12">
        {/* Stage 1: Ingestion & Deterministic Pre-Scan */}
        <div className="space-y-3 lg:col-span-3">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Stage 1 &bull; Deterministic Ingest
          </div>
          {renderNode("ingestor")}
          <div className="flex justify-center text-slate-600">&darr;</div>
          {renderNode("static_scanner")}
        </div>

        {/* Stage 2: Parallel Specialist Fan-Out */}
        <div className="space-y-3 lg:col-span-3">
          <div className="flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
            <span>Stage 2 &bull; Parallel Fan-Out</span>
            <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 text-[9px]">Promise.all</span>
          </div>
          {renderNode("red_team")}
          <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-cyan-500/70">
            <span className="h-px flex-1 bg-slate-800" />
            <span>CONCURRENT</span>
            <span className="h-px flex-1 bg-slate-800" />
          </div>
          {renderNode("architecture")}
        </div>

        {/* Stage 3 & 4: Closed-Loop Adversarial Verification */}
        <div
          className={`space-y-2.5 rounded-xl border p-3 lg:col-span-4 ${
            loopBackActive
              ? "border-amber-500/70 bg-amber-500/[0.04]"
              : "border-slate-700/70 bg-obsidian-950/40"
          }`}
        >
          <div className="flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-300">
            <span>Stage 3–4 &bull; Adversarial Loop</span>
            <span className="flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px]">
              <RotateCcw className="h-2.5 w-2.5" /> Auto-Refine on FAIL
            </span>
          </div>
          {renderNode("patch_synthesizer")}
          {renderNode("deterministic_gate")}
          {renderNode("adversarial_critic")}
        </div>

        {/* Stage 5: Verified Export */}
        <div className="flex flex-col justify-center space-y-3 lg:col-span-2">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            Stage 5 &bull; Artifacts
          </div>
          {renderNode("report_synthesizer")}
          <div className="rounded-xl border border-slate-800 bg-obsidian-950/60 p-2.5 font-mono text-[10px] leading-relaxed text-slate-400">
            <div className="font-semibold text-slate-300">Outputs:</div>
            <div>&bull; SARIF v2.1.0</div>
            <div>&bull; git apply .patch</div>
            <div>&bull; PR Review MD</div>
          </div>
        </div>
      </div>
    </section>
  );
}
