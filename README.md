# AegisPR — Autonomous Multi-Agent PR Security Auditor & Adversarial Patch Verifier

[![AegisPR CI](https://github.com/eiekfw/AegisPR/actions/workflows/ci.yml/badge.svg)](https://github.com/eiekfw/AegisPR/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)](./LICENSE)

> Built for the **Zyrelyx Global AI Hackathon** (Dec 1 – Dec 7, 2026)  
> **Live Production Deployment**: [https://aegispr.vercel.app](https://aegispr.vercel.app) | **Source Code**: [github.com/eiekfw/AegisPR](https://github.com/eiekfw/AegisPR) | **Health Check**: [`/api/health`](https://aegispr.vercel.app/api/health)

**AegisPR** is an autonomous multi-agent pull request security & architecture auditing platform that goes far beyond single-prompt LLM code reviews. Instead of trusting unverified LLM suggestions, AegisPR combines a **deterministic static taint pre-scanner**, **parallel specialist agents**, a **deterministic verification gate**, and an **adversarial critic feedback loop** that actively attempts to break every generated patch before producing `git apply`-compatible diffs and **SARIF v2.1.0** security artifacts.

---

## System Architecture

```mermaid
flowchart LR
    A["PR Ingestor<br/>(GitHub REST API / Preset / Code)"] --> B["Deterministic Static Pre-Scanner<br/>(13 CWE & OWASP Sink Rules)"]
    B --> C["Red-Team Security Agent<br/>(Exploit PoC Synthesis)"]
    B --> D["Architecture & Reliability Agent<br/>(Concurrency / Error Handling)"]
    C --> E["Patch Synthesizer Agent<br/>(Full-File Surgical Remediation)"]
    D --> E
    E --> F["Deterministic Verification Gate<br/>(Syntax Balance + Anti-Truncation + Zero-Sink Check)"]
    F --> G["Adversarial Critic Agent<br/>(Bypass Payload Red-Teaming)"]
    G -- "FAIL (Bypass Found or Gate Violated)<br/>Loop-Back Refinement" --> E
    G -- "PASS (Dual-Verified)" --> H["Artifact Exporter<br/>(SARIF v2.1.0 + .patch + PR Markdown)"]
```

---

## Key Engineering Highlights

1. **Hybrid Symbolic + Multi-Agent Closed Loop (Not a Wrapper)**
   - **Stage 1 (Deterministic Pre-Scan)**: Extracts CWE/OWASP danger sinks (SQLi, unverified JWT decode, hardcoded secrets, OS command injection, SSRF, path traversal, prototype pollution, TOCTOU race conditions, dynamic `eval`/`new Function`, XSS) *before* calling any LLM.
   - **Stage 2 (True Parallel Fan-Out)**: Executes `Red-Team Security Agent` and `Architecture & Reliability Agent` concurrently via `Promise.all`, producing concrete Exploit PoCs and concurrency failure traces.
   - **Stage 3–4 (Closed-Loop Verification)**: Every candidate patch must pass **both** a 100% deterministic verification gate (anti-truncation guard, balanced delimiter parser, effective diff check, post-patch static regression scan) **and** an `Adversarial Critic Agent` attempting real bypass vectors. Any failure automatically loops back to `Patch Synthesizer` with exact failure diagnostics.
   - **Stage 5 (CI/CD-Ready Exports)**: Emits industry-standard **SARIF v2.1.0** (compatible with GitHub Code Scanning), `git apply`-ready Unified Diffs (`.patch`), and GitHub PR Review Markdown.

2. **Resilient Gemini Structured Orchestration**
   - Uses Google Gemini (`gemini-3.5-flash-lite` primary with automatic failover to `gemini-3.1-flash-lite` / `gemini-3.5-flash` / `gemini-3.6-flash`) with `responseMimeType: "application/json"`.
   - Enforces strict **Zod schema validation** with **automatic schema-repair retries**, **exponential backoff with jitter** on 429/5xx responses, real per-agent token & latency telemetry streamed live over **Server-Sent Events (SSE)**, and IP token-bucket rate limiting for hosted keys alongside zero-persistence **BYOK (Bring Your Own Key)**.

3. **Real-World Ingestion & Multi-File Patching**
   - Paste any public **GitHub Pull Request URL** (`https://github.com/owner/repo/pull/123`) — or click one of the verified live public PR chips — to fetch live PR metadata and changed source files via GitHub REST API (with 10s `AbortSignal` timeouts), paste custom source code, or launch one of 4 curated vulnerable PR scenarios (including a **2-file cross-module Wallet Payout & Auth Guard PR**) in a single click.
   - Includes a ready-to-drop **GitHub Actions CI/CD workflow** in the Export Drawer to stream audits on PRs and upload SARIF v2.1.0 directly to GitHub Code Scanning.

---

## Verified Live Production Benchmarks (`https://aegispr.vercel.app`)

| Scenario | Scope | Latency | Findings | Security Score | Verification Loop | Deterministic Gate | Adversarial Critic |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Billing & Admin Search PR** | 1 file (SQLi / JWT / Secret) | 13.1s | 7 | `8 → 95` | 1 round | PASS | PASS |
| **Webhook & PDF Export PR** | 1 file (SSRF / Path / CmdI) | 11.7s | 6 | `8 → 95` | 1 round | PASS | PASS |
| **Wallet Payout & Auth Guard PR** | **2 files** (Race / IDOR / JWT) | 11.5s | 6 | `8 → 95` | 1 round | PASS | PASS |
| **Theme Merger & Formula Widget PR** | 1 file (Proto / XSS / Eval) | 15.1s | 6 | `8 → 95` | **2 rounds (Auto-Self-Corrected)** | PASS | PASS |
| **Live GitHub PR** (`express-rate-limit #721`) | Live GitHub REST API ingest | 14.0s | 1 | `92 → 95` | 1 round | PASS | PASS |

---

## Local Development & Verification

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# Add your Google AI Studio key: GEMINI_API_KEY=AIza...

# 3. Run unit tests (Vitest)
npm test

# 4. Type-check & production build
npm run typecheck
npm run build

# 5. Start local server
npm run dev
```

---

## Third-Party Disclosures (Zyrelyx Hackathon Compliance)

All core application code, multi-agent orchestration logic, deterministic static rules, verification gates, prompts, and UI components were written originally during the Dec 1 – Dec 7, 2026 sprint window. The following third-party open-source packages and public APIs are used:

- **Frameworks & UI**: Next.js 15, React 19, TypeScript 5, Tailwind CSS 3, Lucide React
- **Validation, Diff & Testing**: Zod, `diff` (jsdiff), Vitest
- **Foundation Models & External APIs**: Google Gemini API (`gemini-3.5-flash-lite` / `gemini-3.1-flash-lite` via Google AI Studio), GitHub REST API (public PR ingestion)
