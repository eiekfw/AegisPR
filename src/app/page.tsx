"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ShieldCheck,
  AlertTriangle,
  Activity,
  FileDiff,
  Download,
  Swords,
  ArrowRight,
  Clock,
  Cpu,
  History,
} from "lucide-react";
import {
  AgentNodeId,
  AuditReport,
  AuditSseEvent,
  Finding,
  LlmTelemetry,
  SecurityPolicyProfile,
  Severity,
  StaticSignal,
  VerificationRound,
} from "@/lib/types";
import { HeaderBar } from "@/components/HeaderBar";
import { AuditLaunchPayload, InputWorkbench } from "@/components/InputWorkbench";
import { AgentDagGraph, DagNodeViewState } from "@/components/AgentDagGraph";
import { FindingsPanel } from "@/components/FindingsPanel";
import { PatchDiffViewer } from "@/components/PatchDiffViewer";
import { TelemetryConsole, TraceLogEntry } from "@/components/TelemetryConsole";
import { ExportDrawer } from "@/components/ExportDrawer";

const INITIAL_NODE_STATES: Record<AgentNodeId, DagNodeViewState> = {
  ingestor: { status: "idle", message: "Ready to normalize PR diff or custom source." },
  static_scanner: { status: "idle", message: "13 deterministic CWE/OWASP sink rules armed." },
  red_team: { status: "idle", message: "Awaiting pre-scan context for exploit PoC synthesis." },
  architecture: { status: "idle", message: "Awaiting pre-scan context for reliability audit." },
  patch_synthesizer: { status: "idle", message: "Awaiting verified findings to synthesize patches." },
  deterministic_gate: { status: "idle", message: "TS Compiler AST syntax, zero-sink & isolated VM exploit verifier." },
  adversarial_critic: { status: "idle", message: "Attempts concrete bypass vectors against every patch." },
  report_synthesizer: { status: "idle", message: "Compiles SARIF v2.1.0, Git .patch & PR Review MD." },
};

export default function HomePage() {
  const [healthLoaded, setHealthLoaded] = useState(false);
  const [serverKeyConfigured, setServerKeyConfigured] = useState(false);
  const [primaryModel, setPrimaryModel] = useState("gemini-3.5-flash-lite");
  const [fallbackModel, setFallbackModel] = useState("gemini-3.1-flash-lite");
  const [byokKey, setByokKey] = useState("");
  const [mode, setMode] = useState<"full-multi-agent" | "static-only">("full-multi-agent");
  const [policyProfile, setPolicyProfile] = useState<SecurityPolicyProfile>("owasp-top-10");
  const [maxRounds, setMaxRounds] = useState(2);

  const [isRunning, setIsRunning] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"findings" | "patches" | "telemetry" | "exports">("findings");

  const [nodeStates, setNodeStates] = useState<Record<AgentNodeId, DagNodeViewState>>(INITIAL_NODE_STATES);
  const [logs, setLogs] = useState<TraceLogEntry[]>([]);
  const [telemetry, setTelemetry] = useState<LlmTelemetry[]>([]);
  const [staticSignals, setStaticSignals] = useState<StaticSignal[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [attackSummary, setAttackSummary] = useState<string | undefined>();
  const [reliabilitySummary, setReliabilitySummary] = useState<string | undefined>();
  const [rounds, setRounds] = useState<VerificationRound[]>([]);
  const [report, setReport] = useState<AuditReport | null>(null);
  const [history, setHistory] = useState<AuditReport[]>([]);
  const [loopBackActive, setLoopBackActive] = useState(false);
  const [loopBackCount, setLoopBackCount] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const logCounterRef = useRef(1);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => {
        setServerKeyConfigured(Boolean(data.serverKeyConfigured));
        if (data.primaryModel) setPrimaryModel(data.primaryModel);
        if (data.fallbackModel) setFallbackModel(data.fallbackModel);
      })
      .catch(() => {
        // Ignore transient health fetch error
      })
      .finally(() => {
        setHealthLoaded(true);
      });
  }, []);

  const appendLog = (
    level: TraceLogEntry["level"],
    source: string,
    message: string,
    timestamp = new Date().toISOString()
  ) => {
    const id = logCounterRef.current++;
    setLogs((prev) => [...prev, { id, level, source, message, timestamp }]);
  };

  const highlightedLines = useMemo(() => {
    const rank: Record<Severity, number> = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
    const map: Record<string, Record<number, Severity>> = {};
    const mark = (filename: string, line: number, sev: Severity) => {
      if (!map[filename]) map[filename] = {};
      const existing = map[filename][line];
      if (!existing || rank[sev] > rank[existing]) {
        map[filename][line] = sev;
      }
    };
    for (const sig of staticSignals) {
      mark(sig.filename, sig.line, sig.severity);
    }
    for (const f of findings) {
      const end = Math.min(f.lineEnd, f.lineStart + 4);
      for (let ln = f.lineStart; ln <= end; ln++) {
        mark(f.filename, ln, f.severity);
      }
    }
    return map;
  }, [staticSignals, findings]);

  const loadHistoricalReport = (item: AuditReport) => {
    setErrorBanner(null);
    setReport(item);
    setStaticSignals(item.staticSignals);
    setFindings(item.findings);
    setAttackSummary(item.attackSurfaceSummary);
    setReliabilitySummary(item.reliabilitySummary);
    setRounds(item.rounds);
    setTelemetry(item.telemetry);
    setLoopBackActive(false);
    setLoopBackCount(Math.max(0, item.rounds.length - 1));
    setActiveTab(item.rounds.length > 0 ? "patches" : "findings");
  };

  const resetRunState = () => {
    setErrorBanner(null);
    setNodeStates(INITIAL_NODE_STATES);
    setLogs([]);
    setTelemetry([]);
    setStaticSignals([]);
    setFindings([]);
    setAttackSummary(undefined);
    setReliabilitySummary(undefined);
    setRounds([]);
    setReport(null);
    setLoopBackActive(false);
    setLoopBackCount(0);
  };

  const handleAbort = () => {
    abortRef.current?.abort();
    setIsRunning(false);
    appendLog("warn", "client", "Audit aborted by user.");
  };

  const handleLaunch = async (payload: AuditLaunchPayload) => {
    resetRunState();
    setIsRunning(true);
    setActiveTab("telemetry");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (byokKey.trim()) {
        headers["x-gemini-api-key"] = byokKey.trim();
      }

      const res = await fetch("/api/audit", {
        method: "POST",
        headers,
        body: JSON.stringify({
          ...payload,
          mode,
          policyProfile,
          maxRefinementRounds: maxRounds,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error(errData.error || `Request failed with status ${res.status}`);
      }

      if (!res.body) {
        throw new Error("Server returned an empty response stream.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() || "";

        for (const chunk of chunks) {
          const line = chunk
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;

          const event = JSON.parse(line.slice(6)) as AuditSseEvent;

          switch (event.type) {
            case "run_started":
              appendLog(
                "info",
                "orchestrator",
                `Started run ${event.runId} (${event.mode}) on "${event.prTitle}" (${event.fileCount} file(s)).`,
                event.timestamp
              );
              break;
            case "node_state":
              setNodeStates((prev) => ({
                ...prev,
                [event.node]: {
                  status: event.status,
                  message: event.message,
                  round: event.round,
                },
              }));
              break;
            case "edge_active":
              if (event.isLoopBack) {
                setLoopBackActive(true);
                setLoopBackCount((c) => c + 1);
                appendLog(
                  "warn",
                  "adversarial_loop",
                  `Loop-back triggered: ${event.from} -> ${event.to} (${event.label || "Refinement"})`,
                  event.timestamp
                );
              }
              break;
            case "telemetry":
              setTelemetry((prev) => [...prev, event.entry]);
              break;
            case "log":
              appendLog(event.level, event.source, event.message, event.timestamp);
              break;
            case "partial_static":
              setStaticSignals(event.signals);
              break;
            case "partial_findings":
              setFindings(event.findings);
              if (event.attackSurfaceSummary) setAttackSummary(event.attackSurfaceSummary);
              if (event.reliabilitySummary) setReliabilitySummary(event.reliabilitySummary);
              break;
            case "round_complete":
              setRounds((prev) => [...prev, event.round]);
              if (event.round.accepted) setLoopBackActive(false);
              break;
            case "run_complete":
              setReport(event.report);
              setHistory((prev) => [event.report, ...prev.filter((r) => r.runId !== event.report.runId)].slice(0, 6));
              setLoopBackActive(false);
              setActiveTab("findings");
              break;
            case "run_error":
              setErrorBanner(event.error);
              appendLog("error", "pipeline", event.error);
              break;
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        const msg = err instanceof Error ? err.message : "Failed to execute audit pipeline.";
        setErrorBanner(msg);
        appendLog("error", "client", msg);
      }
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="min-h-screen pb-10">
      <HeaderBar
        healthLoaded={healthLoaded}
        serverKeyConfigured={serverKeyConfigured}
        primaryModel={primaryModel}
        fallbackModel={fallbackModel}
        byokKey={byokKey}
        onByokKeyChange={setByokKey}
        mode={mode}
        onModeChange={setMode}
        policyProfile={policyProfile}
        onPolicyProfileChange={setPolicyProfile}
        maxRounds={maxRounds}
        onMaxRoundsChange={setMaxRounds}
      />

      {/* True 2-Column Swiss Forensic IDE App Shell */}
      <main className="mx-auto max-w-[1680px] px-4 pt-4 lg:px-5">
        {errorBanner && (
          <div className="mb-4 flex items-start gap-2.5 rounded-md border border-rose-500/50 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div>
              <span className="font-semibold">Execution Halted: </span>
              {errorBanner}
            </div>
          </div>
        )}

        <div className="grid items-start gap-4 lg:grid-cols-[350px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]">
          {/* Left Docked Control Rail */}
          <div className="min-w-0 lg:sticky lg:top-[72px]">
            <InputWorkbench
              isRunning={isRunning}
              onLaunch={handleLaunch}
              onAbort={handleAbort}
              highlightedLines={highlightedLines}
            />
          </div>

          {/* Right Main Forensic Workspace */}
          <div className="min-w-0 space-y-4">
            {/* Live Multi-Agent Pipeline & Closed-Loop SVG Arc */}
            <AgentDagGraph
              nodeStates={nodeStates}
              telemetry={telemetry}
              loopBackActive={loopBackActive}
              loopBackCount={loopBackCount}
            />

            {/* Session Audit History Switcher */}
            {history.length > 1 && (
              <section className="flex flex-wrap items-center gap-2 rounded-lg border border-carbon-700 bg-carbon-900 px-3.5 py-2">
                <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  <History className="h-3.5 w-3.5 text-emerald-400" />
                  Session Runs ({history.length})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {history.map((item) => {
                    const active = report?.runId === item.runId;
                    return (
                      <button
                        key={item.runId}
                        type="button"
                        onClick={() => loadHistoricalReport(item)}
                        className={`flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded border px-2 py-1 font-mono text-[10.5px] transition sm:min-h-0 ${
                          active
                            ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                            : "border-carbon-700 bg-carbon-950 text-slate-400 hover:border-carbon-600 hover:text-slate-200"
                        }`}
                      >
                        <span className="max-w-[160px] truncate">{item.pr.title}</span>
                        <span className="text-emerald-400">
                          {item.metrics.securityScoreBefore}&rarr;{item.metrics.securityScoreAfter}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Forensic Verdict & Score Bar */}
            {report && (
              <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <div className="rounded-lg border border-carbon-700 bg-carbon-900 p-3">
                  <div className="font-mono text-[10px] font-medium text-slate-400">Security Posture Score</div>
                  <div className="mt-1 flex items-baseline gap-1.5 font-mono">
                    <span className="text-lg font-bold text-rose-400">{report.metrics.securityScoreBefore}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                    <span className="text-2xl font-extrabold text-emerald-400">
                      {report.metrics.securityScoreAfter}
                    </span>
                    <span className="text-[11px] text-slate-500">/100</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-carbon-800">
                    <div
                      className="h-full rounded-full bg-emerald-400"
                      style={{ width: `${report.metrics.securityScoreAfter}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-emerald-300">
                    {report.metrics.riskReductionPercent}% verified risk reduction
                  </div>
                </div>

                <div className="rounded-lg border border-carbon-700 bg-carbon-900 p-3">
                  <div className="font-mono text-[10px] font-medium text-slate-400">Findings Breakdown</div>
                  <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[11px] font-bold">
                    <span className="rounded border border-rose-500/35 bg-rose-500/15 px-1.5 py-0.5 text-rose-300">
                      {report.metrics.criticalCount} CRIT
                    </span>
                    <span className="rounded border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                      {report.metrics.highCount} HIGH
                    </span>
                    <span className="rounded border border-carbon-600 bg-carbon-800 px-1.5 py-0.5 text-slate-300">
                      {report.metrics.mediumCount} MED
                    </span>
                  </div>
                  <div className="mt-2 text-[11px] text-slate-400">
                    {report.staticSignals.length} deterministic baseline signal(s)
                  </div>
                </div>

                <div className="rounded-lg border border-carbon-700 bg-carbon-900 p-3">
                  <div className="font-mono text-[10px] font-medium text-slate-400">Verification Verdict</div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-sm font-bold text-slate-50">
                    <ShieldCheck
                      className={`h-4 w-4 ${
                        report.metrics.verifiedByDeterministicGate && report.metrics.verifiedByAdversarialCritic
                          ? "text-emerald-400"
                          : "text-amber-400"
                      }`}
                    />
                    {report.mode === "static-only"
                      ? "Static Pre-Scan"
                      : report.metrics.verifiedByDeterministicGate && report.metrics.verifiedByAdversarialCritic
                        ? "Dual-Verified PASS"
                        : "Review Advised"}
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-400">
                    {report.metrics.refinementRounds} adversarial loop round(s)
                  </div>
                </div>

                <div className="rounded-lg border border-carbon-700 bg-carbon-900 p-3">
                  <div className="font-mono text-[10px] font-medium text-slate-400">End-to-End Latency</div>
                  <div className="mt-1.5 flex items-center gap-1.5 font-mono text-xl font-bold text-slate-100">
                    <Clock className="h-4 w-4 text-emerald-400" />
                    {(report.totalDurationMs / 1000).toFixed(1)}s
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Run ID: <span className="font-mono text-slate-300">{report.runId}</span>
                  </div>
                </div>

                <div className="rounded-lg border border-carbon-700 bg-carbon-900 p-3 sm:col-span-2 xl:col-span-1">
                  <div className="font-mono text-[10px] font-medium text-slate-400">Gemini Token Usage</div>
                  <div className="mt-1.5 flex items-center gap-1.5 font-mono text-xl font-bold text-slate-100">
                    <Cpu className="h-4 w-4 text-amber-400" />
                    {report.metrics.totalTokens.toLocaleString()}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-400">
                    {report.metrics.totalPromptTokens.toLocaleString()} in /{" "}
                    {report.metrics.totalOutputTokens.toLocaleString()} out
                  </div>
                </div>
              </section>
            )}

            {/* Forensic Inspector Tabs */}
            <section className="min-w-0 rounded-lg border border-carbon-700 bg-carbon-900 p-4">
              <div className="mb-4 flex flex-wrap items-center gap-1 border-b border-carbon-700 pb-3">
                {[
                  { id: "findings", label: `Findings & PoCs (${findings.length})`, icon: Swords },
                  { id: "patches", label: `Verified Patches & Diff (${rounds.length})`, icon: FileDiff },
                  { id: "telemetry", label: `Live Trace & Telemetry (${logs.length})`, icon: Activity },
                  { id: "exports", label: "SARIF / .patch / CI-CD", icon: Download, disabled: !report },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={t.disabled}
                      onClick={() => setActiveTab(t.id as typeof activeTab)}
                      className={`flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:py-1.5 ${
                        activeTab === t.id
                          ? "bg-carbon-800 text-emerald-300 ring-1 ring-emerald-500/45"
                          : "text-slate-400 hover:bg-carbon-850 hover:text-slate-200"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {activeTab === "findings" && (
                <FindingsPanel
                  findings={findings}
                  attackSurfaceSummary={attackSummary}
                  reliabilitySummary={reliabilitySummary}
                />
              )}

              {activeTab === "patches" && <PatchDiffViewer rounds={rounds} originalFiles={report?.pr.files} />}

              {activeTab === "telemetry" && <TelemetryConsole logs={logs} telemetry={telemetry} />}

              {activeTab === "exports" && report && <ExportDrawer report={report} />}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
