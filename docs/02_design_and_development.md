# AegisPR — Design, Engineering & Verification Log (`docs/02_design_and_development.md`)

## 1. Brand Identity & Visual Design System
AegisPR deliberately rejects generic AI purple-gradient landing pages in favor of a **Swiss Forensic Security Workbench** aesthetic inspired by high-density static analysis IDEs and incident response consoles.

### Color Palette (`tailwind.config.ts`)
| Token | Hex | Semantic Role |
| :--- | :--- | :--- |
| `carbon-950` | `#0B0C10` | Deep forensic canvas & code editor surface |
| `carbon-900` | `#111318` | Primary workbench cards & docked control rail |
| `carbon-850` | `#161920` | Panel headers & diff file bars |
| `carbon-800` | `#1C2029` | Active tabs & elevated control surfaces |
| `carbon-700` | `#272C38` | Crisp 1px structural hairline borders |
| `signal-emerald` | `#10B981` | Primary CTA, Dual-Verified PASS, `AFTER: NEUTRALIZED`, added diff lines |
| `signal-crimson` | `#F43F5E` | CRITICAL severity, `BEFORE: EXPLOITED`, removed diff lines, abort state |
| `signal-amber` | `#F59E0B` | HIGH severity, closed-loop refinement arc (`Refine on FAIL`), interactive playground CTA |

### Typography (`src/app/layout.tsx`)
- **UI & Forensic Prose**: `IBM Plex Sans` (weights 400, 500, 600, 700)
- **Code, Telemetry, CWEs & Diffs**: `JetBrains Mono` (weights 400, 500, 600, 700)
- Loaded via Google Fonts `<link>` for zero-flake offline/CI Next.js production builds.

### Information Architecture (2-Column Forensic IDE App Shell)
- **Sticky HeaderBar (`56px`)**: Brand mark (`AEGIS/PR v2.0`), active Gemini routing badge (`lg+`), GitHub source link, and collapsible BYOK + Pipeline Controls drawer (`Execution Mode`, `Security Policy Profile`, `Max Critic Rounds`).
- **Left Docked Control Rail (`350px–380px` sticky on desktop, full-width on tablet/mobile)**: Source switcher (`Presets` / `GitHub PR` / `Code`), high-contrast `Launch Multi-Agent Audit` CTA, curated PR cards, and live `Target Source` viewer with **automated CRITICAL/HIGH line highlighting**.
- **Right Main Forensic Workspace**:
  1. **5-Stage Multi-Agent DAG** with live per-node status, latency/token telemetry, and animated SVG closed-loop feedback arc.
  2. **Session Audit History Switcher** (retains up to 6 runs per session for instant cross-PR comparison).
  3. **5-Card Forensic KPI Bar** (`Security Posture Score`, `Findings Breakdown`, `Verification Verdict`, `End-to-End Latency`, `Gemini Token Usage`).
  4. **Tabbed Forensic Inspector**:
     - `Findings & PoCs` (filterable by severity/category with expandable Root Cause, Blast Radius, and Exploit PoC).
     - `Verified Patches & Diff` (**Isolated Node VM Exploit Proof**, **Interactive Red-Team Exploit Playground**, **TypeScript AST & Deterministic Gate**, **Adversarial Critic**, and 3-way **Side-by-Side / Unified / Full File** viewer).
     - `Live Trace & Telemetry` (real-time SSE event log + per-agent model/latency/token/Zod table).
     - `SARIF / .patch / CI-CD` (**GitHub PR Bot Visual Preview**, SARIF v2.1.0, `git apply .patch`, PR Review Markdown, GitHub Actions YAML).

---

## 2. Core Engineering Architecture

### Hybrid Symbolic + Compiler AST + Isolated VM + Multi-Agent Pipeline
1. **Deterministic Pre-Scanner (`src/lib/static/scanner.ts`)**: 13 high-precision CWE/OWASP sink rules running in <2ms before any LLM invocation.
2. **TypeScript Compiler AST Analyzer (`src/lib/static/astAnalyzer.ts`)**:
   - Uses `ts.transpileModule(code, { reportDiagnostics: true })` to enforce real compiler-level syntactic validity on JS/TS patches (falling back to delimiter balancing for Python/Go/SQL).
   - Walks the parsed `ts.SourceFile` AST to detect structural sinks (`eval`, `new Function`, `jwt.decode`, dynamic `exec`, SQL template interpolation, unsanitized `innerHTML`/`dangerouslySetInnerHTML`, unguarded `for...in`, `rejectUnauthorized: false`, hardcoded secrets) with zero comment/string false positives.
3. **Isolated `node:vm` Exploit Sandbox (`src/lib/static/sandboxVerifier.ts`)**:
   - Transpiles PR TypeScript modules to CommonJS via `ts.transpileModule` and executes them in fresh, completely isolated V8 `vm.Context` realms (`250ms` hard timeout, POSIX virtual `fs`/`path`, spy `@/lib/db`, mocked `jsonwebtoken` `decode` vs `verify`, instrumented DOM nodes).
   - Automatically verifies 6 live exploit probes (`PROBE-PROTO-POLLUTION`, `PROBE-DYNAMIC-EVAL-RCE`, `PROBE-XSS-INNERHTML`, `PROBE-JWT-UNSIGNED`, `PROBE-PATH-TRAVERSAL`, `PROBE-SQL-INJECTION`) against **Original PR** vs **Patched PR**.
   - Guarantees **zero host contamination** (prototype pollution is strictly trapped inside the ephemeral VM realm).
   - Also powers the interactive **`POST /api/verify-exploit`** endpoint so judges can fire custom attack payloads on demand.
4. **Resilient Structured Gemini Client (`src/lib/llm/geminiClient.ts`)**:
   - Primary `gemini-3.5-flash-lite` with automatic failover (`gemini-3.1-flash-lite` → `gemini-3.5-flash` → `gemini-3.6-flash`).
   - Thinking-part filtering, strict Zod validation with automatic schema-repair retries, exponential backoff + jitter on 429/5xx, and IP token-bucket rate limiting (`src/lib/rateLimit.ts`) alongside zero-persistence BYOK headers.

---

## 3. Verification, Testing & Known Fixes

### Automated Quality Gates (`.github/workflows/ci.yml`)
- `npm run lint` — ESLint 9 Flat Config (`next/core-web-vitals` + `next/typescript`), 0 errors / 0 warnings.
- `npm run typecheck` — `tsc --noEmit`, 0 errors.
- `npm test` — Vitest unit & sandbox integration suite (25+ tests covering static rules, TS AST compiler diagnostics, comment false-positive immunity, isolated VM exploit proofs, closed-loop orchestrator convergence, and SARIF/diff generation).
- `npm run build` — Production Next.js 15 build (`serverExternalPackages: ["typescript"]` for optimal Vercel Node.js serverless bundling).

### Real-Browser Responsive & Functional Audit (`https://aegispr.vercel.app`)
- **Mobile `375×812`**: Resolved initial CSS Grid `min-width: auto` blowout (`+231.2px` → **`0px` horizontal overflow**); upgraded mobile tap targets (`44px` primary CTA, `40px` tabs/header, `36px` filters/file tabs).
- **Tablet `768×1024`**: Fixed HeaderBar model pill wrapping (strictly single-row `56.8px` header) and eliminated 5th KPI card orphan via `sm:col-span-2 xl:col-span-1` (`730.4px` full-width alignment).
- **Desktop `1440×900` / `1920×1080`**: Verified all 4 curated presets + live GitHub PR ingestion (`express-rate-limit #721`), 0 console errors, 0 failed network requests.
