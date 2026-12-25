# AegisPR — Hackathon Project Proposal (`docs/01_project_proposal.md`)

## 1. Hackathon Context & Rules Verification
- **Event**: Zyrelyx Global AI Hackathon 2026 (Devpost)
- **Target Submission URL**: `https://zyrelyx-global-ai-hackathon.devpost.com/`
- **Core Judging Alignment**:
  1. **Technical Innovation & Depth**: Genuine multi-agent + symbolic/compiler hybrid engineering (explicitly avoiding thin single-prompt LLM wrappers).
  2. **Real-World Practicality & Impact**: Directly addresses Pull Request security regressions, vulnerable AI-generated code, and CI/CD DevSecOps bottlenecks.
  3. **Live Verifiability & Interactive UX**: Judges can paste any public GitHub PR URL, run curated multi-file security scenarios, fire custom attack payloads against Original vs. Patched code in real time, and export SARIF v2.1.0 / `.patch` / GitHub Actions YAML.
  4. **Originality & Third-Party Transparency**: All orchestration, TypeScript Compiler AST security visitors, isolated `node:vm` exploit sandbox, prompts, exporters, and Swiss Forensic IDE UI are built from scratch during the competition window, with full open-source and API disclosures.

---

## 2. Candidate Ideation & Selection Matrix (5 Evaluated Concepts)

| # | Candidate Concept | Uniqueness | Pain Point Clarity | Technical Depth | 2-Min Demo Wow Factor | Verdict |
| :-: | :--- | :---: | :---: | :---: | :---: | :---: |
| 1 | Generic AI PR Summarizer & Chatbot | Low | Medium | Low (wrapper) | Low | Rejected |
| 2 | Static Regex Linter Dashboard | Low | Medium | Medium | Low | Rejected |
| 3 | AI Unit Test Generator for GitHub Repos | Medium | High | Medium | Medium | Rejected |
| 4 | Automated Incident Log Triage Copilot | Medium | High | Medium | Medium | Rejected |
| **5** | **AegisPR — Autonomous Multi-Agent PR Security Auditor with TS Compiler AST Gate & Isolated VM Exploit Proof** | **Very High** | **Critical** | **Very High** | **Extreme** | **SELECTED** |

---

## 3. Final Decision: Why AegisPR Wins

### Product Name & Tagline
**AegisPR** — *Autonomous multi-agent PR security auditor with a TypeScript Compiler AST gate, isolated Node VM exploit proof, adversarial self-correction, and SARIF v2.1.0 exports.*

### Core Problem & Target Audience
Engineering teams ship AI-assisted PRs faster than security reviewers can audit them. Existing "AI code review" bots suffer from a fatal trust gap: they are single-prompt wrappers that write vague comments, hallucinate truncated fixes (`// ... rest of file`), miss real bypass vectors (such as path-prefix traversal or `__proto__` pollution via `Object.keys`), and provide **zero proof** that their suggested patch compiles or actually blocks the exploit.

### Unfair Differentiator vs. Competitors
1. **5-Stage Hybrid Symbolic + Multi-Agent Closed Loop**:
   - Deterministic 13-rule static pre-scan before any LLM call.
   - True `Promise.all` parallel specialist fan-out (`Red-Team Security Agent` + `Architecture & Reliability Agent`).
   - Full-file multi-module `Patch Synthesizer`.
   - **TypeScript Compiler AST Gate** (`ts.transpileModule` parse diagnostics + recursive AST visitor ignoring comments/strings).
   - **Isolated `node:vm` Exploit Sandbox** that executes real attack payloads against **Original PR** (`BEFORE: EXPLOITED`) vs. **Patched PR** (`AFTER: NEUTRALIZED`) — and **automatically rejects** any patch that fails the live exploit test, triggering closed-loop refinement!
   - **Adversarial Critic Agent** actively red-teaming the patch for bypass vectors.
2. **Interactive Red-Team Exploit Playground**: Judges can enter their own malicious payloads (e.g., `../templates-evil/secret.txt`, `{"__proto__":{"isAdmin":true}}`, `constructor.constructor("return 1337")()`) and fire them live via `POST /api/verify-exploit` against Original vs. Patched code in <20ms.
3. **Enterprise CI/CD Drop-In Artifacts**: Side-by-Side Diff, GitHub PR Bot visual preview, SARIF v2.1.0 (GitHub Code Scanning), `git apply .patch`, PR Review Markdown, and GitHub Actions YAML.

---

## 4. Technical Stack & Priority Plan
- **Frontend & Runtime**: Next.js 15 (App Router), React 19, TypeScript 5, Tailwind CSS 3, Lucide React, `diff` (jsdiff)
- **Compiler & Sandbox Engine**: TypeScript Compiler API (`typescript`), Node.js `node:vm` isolated realm execution (`runtime = "nodejs"`), Zod strict structured schemas
- **AI Orchestration**: Google Gemini 3.x (`gemini-3.5-flash-lite` primary → `gemini-3.1-flash-lite` / `gemini-3.5-flash` / `gemini-3.6-flash` failover) with thinking-part filtering, automatic Zod schema-repair retries, exponential backoff + jitter, and real-time Server-Sent Events (SSE)
- **Testing & CI/CD**: Vitest (25+ unit & sandbox integration tests), ESLint 9 Flat Config, GitHub Actions CI, Vercel Production (`https://aegispr.vercel.app`)

### Optimal 2-Minute Live Demo Flow
1. **0:00–0:12 (Hook)**: Swiss Forensic brand cover + core thesis: *"Other AI reviewers guess. AegisPR proves it with a TypeScript AST compiler gate and isolated VM exploit execution."*
2. **0:12–0:48 (Autonomous Closed-Loop Multi-Agent Audit)**: Launch Preset 4 (`Theme Config Merger & Widget Renderer PR`) live on `https://aegispr.vercel.app` → show real-time SSE DAG streaming, Red-Team + Architecture parallel fan-out, TypeScript AST + VM Sandbox Gate, and closed-loop convergence to `Dual-Verified PASS`.
3. **0:48–1:16 (Killer Proof — Live VM Exploit Sandbox + Interactive Playground + Side-by-Side Diff)**: Show `BEFORE: EXPLOITED` → `AFTER: NEUTRALIZED` runtime traces across Prototype Pollution, Formula RCE, and DOM XSS; fire a custom attack payload live in the Red-Team Playground; toggle Side-by-Side Diff.
4. **1:16–1:38 (Live Public GitHub PR + Enterprise CI/CD Exports)**: Ingest a real public GitHub PR (`express-rate-limit #721`), switch to `GitHub PR Bot Preview`, `SARIF v2.1.0`, and `git apply .patch`.
5. **1:38–1:55 (Engineering Depth & Brand Close)**: Highlight 25+ passing Vitest tests, green CI, responsive 375px/768px/1440px workbench, and live URL `https://aegispr.vercel.app`.
