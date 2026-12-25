import { Finding, PrContext, SecurityPolicyProfile } from "../types";

function mapSarifLevel(severity: Finding["severity"]): "error" | "warning" | "note" {
  if (severity === "CRITICAL" || severity === "HIGH") return "error";
  if (severity === "MEDIUM") return "warning";
  return "note";
}

export function generateSarifReport(
  pr: PrContext,
  findings: Finding[],
  policyProfile: SecurityPolicyProfile = "owasp-top-10"
): string {
  const uniqueRules = new Map<string, Finding>();
  for (const f of findings) {
    if (!uniqueRules.has(f.cweId)) {
      uniqueRules.set(f.cweId, f);
    }
  }

  const sarif = {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "AegisPR Multi-Agent Security Auditor",
            version: "1.0.0",
            informationUri: "https://github.com/eiekfw/AegisPR",
            rules: Array.from(uniqueRules.values()).map((f) => ({
              id: f.cweId,
              name: f.title,
              shortDescription: { text: f.title },
              fullDescription: { text: f.summary },
              help: {
                text: `${f.recommendation}\n\nPoC / Reproduction:\n${f.exploitPoc}`,
              },
              properties: {
                tags: Array.from(new Set(["security", f.category, f.owaspCategory, f.cweId])),
                precision: f.confidence >= 0.85 ? "high" : "medium",
              },
            })),
          },
        },
        invocations: [
          {
            executionSuccessful: true,
            properties: {
              prTitle: pr.title,
              prSource: pr.source,
              policyProfile,
            },
          },
        ],
        results: findings.map((f) => ({
          ruleId: f.cweId,
          level: mapSarifLevel(f.severity),
          message: {
            text: `[${f.severity}] ${f.title}: ${f.summary} — Root cause: ${f.rootCause}`,
          },
          locations: [
            {
              physicalLocation: {
                artifactLocation: {
                  uri: f.filename,
                },
                region: {
                  startLine: f.lineStart,
                  endLine: Math.max(f.lineStart, f.lineEnd),
                },
              },
            },
          ],
          properties: {
            findingId: f.id,
            category: f.category,
            owaspCategory: f.owaspCategory,
            confidence: f.confidence,
            exploitPoc: f.exploitPoc,
          },
        })),
      },
    ],
  };

  return JSON.stringify(sarif, null, 2);
}
