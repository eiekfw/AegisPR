import { PrContext } from "./types";

export interface PresetScenario {
  id: string;
  badge: string;
  shortLabel: string;
  tags: string[];
  pr: PrContext;
}

export const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: "sqli-auth-bypass",
    badge: "CWE-89 + CWE-287",
    shortLabel: "Next.js Billing & Admin Search PR",
    tags: ["SQL Injection", "Auth Bypass", "Hardcoded Secret"],
    pr: {
      source: "preset",
      title: "feat(billing): add invoice search & admin impersonation endpoint",
      description:
        "Adds fast invoice lookup by customer email/status and an internal support impersonation endpoint for debugging customer billing issues.",
      author: "dev-sprint-bot",
      prNumber: 418,
      files: [
        {
          filename: "src/api/invoices/search.ts",
          language: "typescript",
          content: `import { db } from "@/lib/db";
import jwt from "jsonwebtoken";

const JWT_SECRET = "prod-billing-jwt-secret-2026-x9k2";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const email = url.searchParams.get("email") || "";
  const sort = url.searchParams.get("sort") || "created_at";
  const authHeader = req.headers.get("authorization") || "";

  // Decode token for quick role check
  const token = authHeader.replace("Bearer ", "");
  const decoded = jwt.decode(token) as { userId?: string; role?: string } | null;

  if (!decoded) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Query customer invoices
  const query = \`SELECT id, customer_email, amount_cents, status, tax_id
                 FROM invoices
                 WHERE customer_email = '\${email}'
                 ORDER BY \${sort} DESC\`;

  const rows = await db.query(query);
  return Response.json({ invoices: rows, requestedBy: decoded.userId });
}

export async function POST(req: Request) {
  const body = await req.json();
  const { targetUserId, adminSecret } = body;

  if (adminSecret == JWT_SECRET) {
    const impersonationToken = jwt.sign(
      { userId: targetUserId, role: "admin" },
      JWT_SECRET
    );
    return Response.json({ token: impersonationToken });
  }

  return Response.json({ error: "Forbidden" }, { status: 403 });
}
`,
        },
      ],
    },
  },
  {
    id: "ssrf-path-traversal",
    badge: "CWE-918 + CWE-22",
    shortLabel: "Webhook Fetcher & Template Export PR",
    tags: ["SSRF", "Path Traversal", "Command Injection"],
    pr: {
      source: "preset",
      title: "feat(webhooks): add custom webhook preview & PDF report export",
      description:
        "Allows workspace users to preview webhook payload responses from arbitrary URLs and download custom report templates from disk.",
      author: "growth-eng",
      prNumber: 209,
      files: [
        {
          filename: "src/services/webhookExporter.ts",
          language: "typescript",
          content: `import fs from "fs";
import path from "path";
import { exec } from "child_process";

const TEMPLATE_DIR = "/var/app/templates";

export async function previewWebhook(targetUrl: string, customHeaders: Record<string, string>) {
  // Fetch user-supplied webhook endpoint to test connectivity
  const res = await fetch(targetUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...customHeaders,
    },
    body: JSON.stringify({ event: "ping", timestamp: Date.now() }),
  });

  const body = await res.text();
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers.entries()),
    body,
  };
}

export function loadReportTemplate(templateName: string): string {
  const fullPath = path.join(TEMPLATE_DIR, templateName);
  return fs.readFileSync(fullPath, "utf8");
}

export function convertTemplateToPdf(templateFile: string, outputName: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const cmd = \`wkhtmltopdf \${TEMPLATE_DIR}/\${templateFile} /tmp/\${outputName}.pdf\`;
    exec(cmd, (err, stdout) => {
      if (err) return reject(err);
      resolve(stdout);
    });
  });
}
`,
        },
      ],
    },
  },
  {
    id: "race-condition-idor",
    badge: "2-FILE PR • CWE-362",
    shortLabel: "Wallet Payout & Auth Guard (Multi-File PR)",
    tags: ["Multi-File", "TOCTOU Race", "IDOR", "JWT Bypass"],
    pr: {
      source: "preset",
      title: "feat(wallet): instant peer payout & session ownership middleware",
      description:
        "Implements peer-to-peer wallet withdrawal across payout service and auth guard middleware for the new marketplace checkout flow.",
      author: "payments-team",
      prNumber: 742,
      files: [
        {
          filename: "src/lib/payoutAuth.ts",
          language: "typescript",
          content: `import jwt from "jsonwebtoken";

const JWT_SECRET = "wallet-payout-signing-secret-2026-dev";

export interface PayoutActor {
  userId: string;
  role: string;
}

export function resolvePayoutActor(req: Request): PayoutActor | null {
  const raw = req.headers.get("authorization") || "";
  const token = raw.replace("Bearer ", "");
  if (!token) return null;

  // Quickly parse actor claims from bearer token
  const claims = jwt.decode(token) as { userId?: string; role?: string } | null;
  if (!claims?.userId) return null;

  return {
    userId: claims.userId,
    role: claims.role || "user",
  };
}
`,
        },
        {
          filename: "src/services/walletPayout.ts",
          language: "typescript",
          content: `import { db } from "@/lib/db";
import { resolvePayoutActor } from "@/lib/payoutAuth";

interface WithdrawRequest {
  accountId: string;
  destinationIban: string;
  amountCents: number;
}

export async function handleWithdraw(req: Request) {
  const actor = resolvePayoutActor(req);
  if (!actor) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const payload = (await req.json()) as WithdrawRequest;
  const { accountId, destinationIban, amountCents } = payload;

  // Fetch wallet balance (non-transactional read, missing ownership check)
  const wallet = await db.wallets.findUnique({ where: { id: accountId } });
  if (!wallet) {
    return Response.json({ error: "Wallet not found" }, { status: 404 });
  }

  if (wallet.balanceCents < amountCents) {
    return Response.json({ error: "Insufficient funds" }, { status: 400 });
  }

  // Trigger external payout first
  await fetch("https://payout-gateway.internal/transfer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ iban: destinationIban, amount: amountCents }),
  });

  // Deduct balance after transfer
  const updated = await db.wallets.update({
    where: { id: accountId },
    data: { balanceCents: wallet.balanceCents - amountCents },
  });

  return Response.json({ status: "paid", remainingBalance: updated.balanceCents, actor: actor.userId });
}
`,
        },
      ],
    },
  },
  {
    id: "prototype-pollution-xss",
    badge: "CWE-1321 + CWE-79",
    shortLabel: "Theme Config Merger & Widget Renderer PR",
    tags: ["Prototype Pollution", "XSS", "Dynamic Eval"],
    pr: {
      source: "preset",
      title: "feat(widgets): custom workspace theme merge & formula badge renderer",
      description:
        "Lets tenants deep-merge JSON theme overrides and render custom HTML/expression badges inside dashboard widgets.",
      author: "frontend-infra",
      prNumber: 511,
      files: [
        {
          filename: "src/lib/themeWidget.ts",
          language: "typescript",
          content: `export function deepMerge(target: Record<string, any>, source: Record<string, any>) {
  for (const key in source) {
    if (typeof source[key] === "object" && source[key] !== null) {
      if (!target[key]) {
        target[key] = {};
      }
      deepMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}

export function evaluateBadgeFormula(formula: string, metrics: Record<string, number>): number {
  const fn = new Function("metrics", \`with (metrics) { return (\${formula}); }\`);
  return Number(fn(metrics));
}

export function renderWidgetBanner(container: HTMLElement, title: string, subtitle: string) {
  container.innerHTML = \`
    <div class="banner">
      <h3>\${title}</h3>
      <p>\${subtitle}</p>
    </div>
  \`;
}
`,
        },
      ],
    },
  },
];

export function getPresetById(id: string): PresetScenario | undefined {
  return PRESET_SCENARIOS.find((p) => p.id === id);
}
