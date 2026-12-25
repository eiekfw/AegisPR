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
  static_scanner: { title: "Static Pre-Scanner", subtitle: "13 CWE / Taint Rules", icon: ScanSearch },
  red_team: { title: "Red-Team Agent", subtitle: "Exploit PoC Synthesis", icon: Swords },
  architecture: { title: "Architecture Agent", subtitle: "Concurrency & Resilience", icon: Cpu },
  patch_synthesizer: { title: "Patch Synthesizer", subtitle: "Multi-File Remediation", icon: Wrench },
  deterministic_gate: { title: "AST + VM Sandbox Gate", subtitle: "TS Compiler + Live Exploit", icon: ShieldCheck },
  adversarial_critic: { title: "Adversarial Critic", subtitle: "Bypass Payload Red-Team", icon: Skull },
  report_synthesizer: { title: "Artifact Exporter", subtitle: "SARIF 2.1 + Git Patch", icon: FileOutput },
};

function statusStyles(status: NodeStatus) {
  switch (status) {
    case "running":
      return {
        border: "border-emerald-400/75 bg-emerald-500/[0.06]",
        badge: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
        dot: "bg-emerald-400 animate-ping",
        icon: "text-emerald-400",
        label: "RUNNING",
      };
    case "retrying":
      return {
        border: "border-amber-400/80 bg-amber-500/[0.08]",
        badge: "border-amber-500/45 bg-amber-500/15 text-amber-300",
        dot: "bg-amber-400 animate-ping",
        icon: "text-amber-400",
        label: "REFINING",
      };
    case "passed":
      return {
        border: "border-emerald-500/45 bg-carbon-950",
        badge: "border-emerald-500/35 bg-emerald-500/10 text-emerald-300",
        dot: "bg-emerald-400",
        icon: "text-emerald-400",
        label: "PASSED",
      };
    case "warning":
      return {
        border: "border-amber-500/45 bg-carbon-950",
        badge: "border-amber-500/35 bg-amber-500/10 text-amber-300",
        dot: "bg-amber-400",
        icon: "text-amber-400",
        label: "SIGNALS",
      };
    case "failed":
      return {
        border: "border-rose-500/60 bg-rose-950/20",
        badge: "border-rose-500/40 bg-rose-500/15 text-rose-300",
        dot: "bg-rose-400",
        icon: "text-rose-400",
        label: "REJECTED",
      };
    default:
      return {
        border: "border-carbon-700 bg-carbon-950",
        badge: "border-carbon-700 bg-carbon-900 text-slate-500",
        dot: "bg-slate-600",
        icon: "text-slate-400",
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
        className={`min-w-0 overflow-hidden rounded-md border p-2.5 transition-colors duration-200 ${st.border}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-carbon-700 bg-carbon-900">
              <Icon className={`h-3.5 w-3.5 ${st.icon}`} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-slate-100">{meta.title}</div>
              <div className="truncate text-[10px] text-slate-500">{meta.subtitle}</div>
            </div>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wide ${st.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
            {st.label}
            {state.round ? ` R${state.round}` : ""}
          </span>
        </div>

        <p className="mt-1.5 line-clamp-2 min-h-[26px] text-[11px] leading-snug text-slate-300">
          {state.message}
        </p>

        {tel && (
          <div className="mt-1.5 flex items-center justify-between border-t border-carbon-700/80 pt-1 font-mono text-[10px] text-slate-400">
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
    <section className="rounded-lg border border-carbon-700 bg-carbon-900 p-4">
      {/* Header Row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-slate-50">
            Multi-Agent Execution Pipeline &amp; Adversarial Verification Loop
          </h2>
          <p className="text-xs text-slate-400">
            Deterministic CWE pre-scan, concurrent Red-Team &amp; Architecture fan-out, TypeScript AST + isolated VM exploit verification
          </p>
        </div>

        <div className="flex items-center gap-2">
          {loopBackCount > 0 && (
            <div
              className={`flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] font-semibold ${
                loopBackActive
                  ? "border-amber-400/70 bg-amber-500/20 text-amber-200 animate-pulse"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-300"
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Loop-Back ({loopBackCount}x)
            </div>
          )}

          <div className="flex items-center gap-2 rounded-md border border-carbon-700 bg-carbon-950 px-2.5 py-1 font-mono text-[11px] text-slate-300">
            <span className="text-slate-500">Pipeline</span>
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-carbon-800">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="font-semibold text-emerald-400">{completedCount}/8</span>
          </div>
        </div>
      </div>

      {/* 4-Stage Topology with SVG Connectors */}
      <div className="grid gap-3 xl:grid-cols-12">
        {/* Stage 1 */}
        <div className="min-w-0 space-y-2 rounded-md border border-carbon-700/80 bg-carbon-950/40 p-2.5 xl:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] font-semibold text-slate-400">
            <span>Stage 1 · Deterministic</span>
            <span className="shrink-0 text-slate-600">0 LLM</span>
          </div>
          {renderNode("ingestor")}
          <div className="flex justify-center">
            <svg width="16" height="14" viewBox="0 0 16 14" className="text-carbon-600">
              <path d="M8 0 V11 M4 7 L8 12 L12 7" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </div>
          {renderNode("static_scanner")}
        </div>

        {/* Stage 2: Parallel Fan-Out */}
        <div className="space-y-2 rounded-md border border-carbon-700/80 bg-carbon-950/40 p-2.5 xl:col-span-3">
          <div className="flex items-center justify-between font-mono text-[10px] font-semibold text-slate-300">
            <span>Stage 2 · Parallel Fan-Out</span>
            <span className="rounded border border-carbon-600 bg-carbon-850 px-1.5 py-0.5 text-[9px] text-emerald-300">
              Promise.all
            </span>
          </div>
          {renderNode("red_team")}
          <div className="flex items-center justify-center gap-2 font-mono text-[9px] text-slate-500">
            <span className="h-px flex-1 bg-carbon-700" />
            <span>CONCURRENT AGENTS</span>
            <span className="h-px flex-1 bg-carbon-700" />
          </div>
          {renderNode("architecture")}
        </div>

        {/* Stage 3–4: Signature Closed-Loop Adversarial Verification Box */}
        <div
          className={`flex flex-col justify-between space-y-2 rounded-md border p-2.5 xl:col-span-4 ${
            loopBackActive
              ? "border-amber-500/70 bg-amber-500/[0.06]"
              : "border-amber-500/35 bg-carbon-950/60"
          }`}
        >
          <div className="flex items-center justify-between font-mono text-[10px] font-semibold text-amber-300">
            <span>Stage 3–4 · Closed-Loop Verification</span>
            <span className="flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[9px]">
              <RotateCcw className="h-2.5 w-2.5" /> Refine on FAIL
            </span>
          </div>

          <div className="space-y-2">
            {renderNode("patch_synthesizer")}
            {renderNode("deterministic_gate")}
            {renderNode("adversarial_critic")}
          </div>

          {/* Signature SVG Loop-Back Telemetry Strip */}
          <div className="flex items-center gap-2 rounded border border-carbon-700 bg-carbon-900 px-2.5 py-1.5 font-mono text-[10px]">
            <svg width="36" height="16" viewBox="0 0 36 16" className="shrink-0">
              <path
                d="M32 12 C26 15, 10 15, 5 9 C2 5, 6 2, 12 2 L16 2"
                fill="none"
                stroke={loopBackActive || loopBackCount > 0 ? "#F59E0B" : "#10B981"}
                strokeWidth="1.6"
                strokeDasharray="4 3"
                className={loopBackActive ? "animate-flow-dash" : ""}
              />
              <path
                d="M13 0.5 L17 2.2 L13 4.2"
                fill="none"
                stroke={loopBackActive || loopBackCount > 0 ? "#F59E0B" : "#10B981"}
                strokeWidth="1.5"
              />
            </svg>
            <span className={loopBackActive ? "font-semibold text-amber-300" : "text-slate-400"}>
              {loopBackActive
                ? "Self-correction active: feeding gate/critic diagnostics back to synthesizer..."
                : "Feedback arc: gate violation or bypass loops back to Patch Synthesizer"}
            </span>
          </div>
        </div>

        {/* Stage 5: CI/CD Artifact Export */}
        <div className="flex flex-col justify-between space-y-2 rounded-md border border-emerald-500/30 bg-emerald-950/10 p-2.5 xl:col-span-2">
          <div className="font-mono text-[10px] font-semibold text-emerald-300">
            Stage 5 · Exports
          </div>
          {renderNode("report_synthesizer")}
          <div className="rounded-md border border-carbon-700 bg-carbon-950 p-2.5 font-mono text-[10px] leading-relaxed text-slate-400">
            <div className="mb-1 font-semibold text-slate-200">CI/CD Artifacts</div>
            <div className="text-emerald-300">· SARIF v2.1.0</div>
            <div>· git apply .patch</div>
            <div>· PR Review MD</div>
            <div>· GitHub Action YAML</div>
          </div>
        </div>
      </div>
    </section>
  );
}
