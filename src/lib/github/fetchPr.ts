import { PrContext, SourceFileInput } from "../types";

const PR_URL_REGEX = /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)(?:\/.*)?$/i;

const IGNORED_EXTENSIONS = [
  ".lock",
  ".md",
  ".mdx",
  ".txt",
  ".json",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".svg",
  ".webp",
  ".ico",
  ".pdf",
  ".woff",
  ".woff2",
  ".ttf",
  ".map",
  ".min.js",
];

const SOURCE_CODE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".rb",
  ".php",
  ".sql",
];

const TEST_FILE_PATTERN = /(?:^|\/)(?:__tests__|tests?|spec)\/|\.(?:test|spec)\.[a-z]+$/i;

const IGNORED_FILENAMES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "poetry.lock",
  "Cargo.lock",
]);

function detectLanguage(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "typescript";
  if (lower.endsWith(".js") || lower.endsWith(".jsx") || lower.endsWith(".mjs")) return "javascript";
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".go")) return "go";
  if (lower.endsWith(".rs")) return "rust";
  if (lower.endsWith(".java")) return "java";
  if (lower.endsWith(".rb")) return "ruby";
  if (lower.endsWith(".php")) return "php";
  if (lower.endsWith(".sql")) return "sql";
  if (lower.endsWith(".yml") || lower.endsWith(".yaml")) return "yaml";
  if (lower.endsWith(".json")) return "json";
  return "text";
}

function isAuditableFile(filename: string): boolean {
  const base = filename.split("/").pop() || filename;
  if (IGNORED_FILENAMES.has(base)) return false;
  return !IGNORED_EXTENSIONS.some((ext) => filename.toLowerCase().endsWith(ext));
}

export function parseGitHubPrUrl(url: string): { owner: string; repo: string; pullNumber: number } {
  const match = url.trim().match(PR_URL_REGEX);
  if (!match) {
    throw new Error(
      "Invalid GitHub Pull Request URL. Expected format: https://github.com/owner/repo/pull/123"
    );
  }
  return {
    owner: match[1],
    repo: match[2],
    pullNumber: Number(match[3]),
  };
}

interface GitHubPrMeta {
  title: string;
  body: string | null;
  html_url: string;
  number: number;
  user?: { login?: string };
}

interface GitHubPrFile {
  filename: string;
  status: string;
  patch?: string;
  raw_url?: string;
}

export async function fetchGitHubPr(prUrl: string): Promise<PrContext> {
  const { owner, repo, pullNumber } = parseGitHubPrUrl(prUrl);
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "AegisPR-MultiAgent-Auditor/1.0",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const [metaRes, filesRes] = await Promise.all([
    fetch(`https://api.github.com/repos/${owner}/${repo}/pulls/${pullNumber}`, {
      headers,
      signal: AbortSignal.timeout(10000),
    }),
    fetch(`https://api.github.com/repos/${owner}/${repo}/pulls/${pullNumber}/files?per_page=15`, {
      headers,
      signal: AbortSignal.timeout(10000),
    }),
  ]);

  if (!metaRes.ok) {
    if (metaRes.status === 404) {
      throw new Error(`GitHub PR not found or repository is private (${owner}/${repo}#${pullNumber}).`);
    }
    if (metaRes.status === 403) {
      throw new Error("GitHub API rate limit reached. Try again later or configure GITHUB_TOKEN.");
    }
    throw new Error(`GitHub API error (${metaRes.status}) while fetching PR metadata.`);
  }

  if (!filesRes.ok) {
    throw new Error(`GitHub API error (${filesRes.status}) while fetching PR changed files.`);
  }

  const meta = (await metaRes.json()) as GitHubPrMeta;
  const rawFiles = (await filesRes.json()) as GitHubPrFile[];

  const nonRemoved = rawFiles.filter((f) => f.status !== "removed" && isAuditableFile(f.filename));
  const prodSourceFiles = nonRemoved.filter(
    (f) => SOURCE_CODE_EXTENSIONS.some((ext) => f.filename.toLowerCase().endsWith(ext)) && !TEST_FILE_PATTERN.test(f.filename)
  );
  const candidateFiles = (prodSourceFiles.length > 0 ? prodSourceFiles : nonRemoved).slice(0, 3);

  if (candidateFiles.length === 0) {
    throw new Error("No auditable source code files found in this Pull Request.");
  }

  const files: SourceFileInput[] = await Promise.all(
    candidateFiles.map(async (f) => {
      let content = "";
      if (f.raw_url) {
        try {
          const rawRes = await fetch(f.raw_url, {
            headers,
            signal: AbortSignal.timeout(10000),
          });
          if (rawRes.ok) {
            const text = await rawRes.text();
            content = text.slice(0, 9000);
          }
        } catch {
          // Fall back to diff patch below
        }
      }
      if (!content && f.patch) {
        content = f.patch
          .split("\n")
          .filter((line) => !line.startsWith("-") && !line.startsWith("@@"))
          .map((line) => (line.startsWith("+") ? line.slice(1) : line))
          .join("\n");
      }
      return {
        filename: f.filename,
        language: detectLanguage(f.filename),
        content,
        patch: f.patch,
      };
    })
  );

  return {
    source: "github",
    title: meta.title || `${owner}/${repo}#${pullNumber}`,
    description: (meta.body || "Imported directly from GitHub Pull Request.").slice(0, 1000),
    repoUrl: meta.html_url,
    prNumber: meta.number,
    author: meta.user?.login || "unknown",
    files: files.filter((f) => f.content.trim().length > 0),
  };
}
