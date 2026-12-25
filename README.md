# AegisPR v2.0 — Autonomous Multi-Agent PR Security Auditor & VM Exploit Proof Workbench

[![AegisPR CI](https://github.com/eiekfw/AegisPR/actions/workflows/ci.yml/badge.svg)](https://github.com/eiekfw/AegisPR/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](./LICENSE)

> Built for the **Zyrelyx Global AI Hackathon 2026**  
> **Live Production Workbench**: [https://aegispr.vercel.app](https://aegispr.vercel.app) | **Source Code**: [github.com/eiekfw/AegisPR](https://github.com/eiekfw/AegisPR) | **Health Telemetry**: [`/api/health`](https://aegispr.vercel.app/api/health)

**AegisPR** is an autonomous multi-agent Pull Request security & reliability auditing platform that goes far beyond single-prompt LLM code reviews. Instead of trusting unverified LLM suggestions, AegisPR combines a **deterministic 13-rule taint pre-scanner**, **parallel specialist agents**, a **TypeScript Compiler AST gate**, an **isolated `node:vm` exploit proof sandbox**, and an **adversarial critic self-correction loop** that executes real attack payloads against Original vs. Patched code (`BEFORE: EXPLOITED` → `AFTER: NEUTRALIZED`) before emitting `git apply`-compatible diffs and **SARIF v2.1.0** artifacts.

---

## System Architecture (5-Stage Hybrid Compiler + VM Sandbox + Multi-Agent Loop)

```mermaid
flowchart LR
    A["PR Ingestor<br/>(GitHub REST API / Preset / Code)"] --> B["Deterministic Static Pre-Scanner<br/>(13 CWE & OWASP Sink Rules)"]
    B --> C["Red-Team Security Agent<br/>(Exploit PoC Synthesis)"]
    B --> D["Architecture & Reliability Agent<br/>(Concurrency / Error Handling)"]
    C --> E["Patch Synthesizer Agent<br/>(Multi-File Full Remediation)"]
    D --> E
    E --> F["TypeScript Compiler AST &<br/>Isolated Node VM Exploit Gate"]
    F --> G["Adversarial Critic Agent<br/>(Bypass Payload Red-Teaming)"]
    G -- "FAIL (AST Error, Live Exploit Still Works,<br/>or Bypass Found) → Auto-Refine" --> E
    G -- "PASS (Dual-Verified + VM Proven)" --> H["Artifact Exporter<br/>(PR Bot Preview + SARIF 2.1 + .patch + CI YAML)"]
```

---

## Key v2.0 Engineering Highlights

1. **Real TypeScript Compiler AST Gate (`src/lib/static/astAnalyzer.ts`)**
   - Uses the official TypeScript Compiler API (`ts.transpileModule(reportDiagnostics: true)` + `ts.createSourceFile` AST visitor) to catch real syntactic errors with exact line/column numbers and detect structural AST danger sinks (`eval`, `new Function`, `jwt.decode`, dynamic `exec`, SQL template interpolation, unsanitized `innerHTML`, unguarded `for...in`, hardcoded secrets) with **zero comment/string false positives**.

2. **Isolated `node:vm` Exploit Proof Sandbox (`src/lib/static/sandboxVerifier.ts`)**
   - Transpiles PR TypeScript modules and executes **6 real attack probes** (`CWE-1321` Prototype Pollution, `CWE-95` Dynamic Eval RCE, `CWE-79` DOM XSS, `CWE-287` Forged Unsigned `alg:none` JWT, `CWE-22` Path Traversal & Prefix Bypass, `CWE-89` SQL Injection) inside fresh, isolated V8 VM realms (`250ms` timeout, zero host `Object.prototype` pollution).
   - Empirically proves **`BEFORE: EXPLOITED` → `AFTER: NEUTRALIZED`** with real runtime traces. If a candidate patch still gets exploited in the VM, Stage 4 **automatically rejects Round 1** and loops back to the Patch Synthesizer until the live attack is neutralized.

3. **Interactive Red-Team Exploit Playground (`POST /api/verify-exploit`)**
   - Judges and engineers can edit or pick their own malicious payloads right inside the **Verified Patches & Diff** tab and click **Fire Exploit** to test Original vs. Patched code live in <20ms.

4. **Swiss Forensic IDE Workbench**
   - **Line-Highlighted Target Source**: Automatically highlights CRITICAL/HIGH lines in the left rail as findings arrive.
   - **3-Way Diff Viewer**: Synchronized **Side-by-Side Split Diff**, **Unified Diff**, and **Full Patched File** views.
   - **GitHub PR Bot Visual Preview + CI/CD Artifacts**: Preview exact PR Bot comments, download SARIF v2.1.0, `git apply .patch`, Markdown reports, and drop-in GitHub Actions YAML.
   - **Security Policy Profiles & Session History**: Switch between `OWASP Top 10`, `Fintech & PCI-DSS`, and `Strict Zero-Trust` profiles and compare up to 6 runs in one session.
   - **Fully Responsive**: Verified `0px` horizontal overflow across `375px` mobile, `768px` tablet, and `1440px+` desktop.

5. **Resilient Gemini 3.x Structured Orchestration (`src/lib/llm/geminiClient.ts`)**
   - Runs Google Gemini (`gemini-3.5-flash-lite` primary → `gemini-3.1-flash-lite` / `gemini-3.5-flash` / `gemini-3.6-flash` automatic failover) with thinking-part filtering, strict **Zod schema validation + automatic schema-repair retries**, exponential backoff with jitter, live SSE telemetry, IP token-bucket rate limiting, and zero-persistence BYOK headers.

---

## Local Development & Verification

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# Add your Google AI Studio key: GEMINI_API_KEY=AIza...

# 3. Run full quality gates (ESLint, TypeScript, Vitest, Production Build)
npm run lint
npm run typecheck
npm test
npm run build

# 4. Start local server
npm run dev
```

---

## Project Documentation
- [Project Proposal & Judging Alignment](./docs/01_project_proposal.md)
- [Design System, AST/VM Architecture & Verification Log](./docs/02_design_and_development.md)

---

## Third-Party Disclosures (Zyrelyx Hackathon Compliance)
All core application code, multi-agent orchestration logic, deterministic static taint rules, TypeScript Compiler AST security visitor, isolated `node:vm` exploit sandbox, interactive `/api/verify-exploit` playground, prompts, SARIF/patch exporters, tests, and Swiss Forensic IDE components were written originally during the Zyrelyx competition window. Third-party open-source packages and APIs used:
- **Frameworks & UI**: Next.js 15, React 19, TypeScript 5, Tailwind CSS 3, Lucide React
- **Compiler, Validation, Diff & Testing**: TypeScript Compiler API (`typescript`), Zod, `diff` (jsdiff), Vitest, ESLint
- **External APIs & Hosting**: Google Gemini API (`gemini-3.5-flash-lite` / `gemini-3.1-flash-lite`), GitHub REST API, Vercel
