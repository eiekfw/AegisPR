import { describe, expect, it } from "vitest";
import { PRESET_SCENARIOS } from "../../presets";
import { generateSarifReport } from "../../export/sarif";
import { buildUnifiedDiffs } from "../../export/patch";
import { Finding } from "../../types";

describe("SARIF v2.1.0 & Unified Diff Exporters", () => {
  it("generates valid SARIF v2.1.0 schema output with locations and rules", () => {
    const pr = PRESET_SCENARIOS[0].pr;
    const findings: Finding[] = [
      {
        id: "SEC-1",
        category: "security",
        title: "SQL Injection in Invoice Lookup",
        severity: "CRITICAL",
        cweId: "CWE-89",
        owaspCategory: "A03:2021 Injection",
        filename: pr.files[0].filename,
        lineStart: 22,
        lineEnd: 26,
        summary: "User email is interpolated directly into SQL.",
        rootCause: "Template literal concatenation into db.query().",
        exploitPoc: "GET /api/invoices/search?email=' OR '1'='1",
        impact: "Full invoice table exfiltration.",
        recommendation: "Use parameterized query placeholders ($1).",
        confidence: 0.98,
      },
    ];

    const sarifStr = generateSarifReport(pr, findings);
    const parsed = JSON.parse(sarifStr);

    expect(parsed.version).toBe("2.1.0");
    expect(parsed.runs[0].tool.driver.rules).toHaveLength(1);
    expect(parsed.runs[0].results[0].ruleId).toBe("CWE-89");
    expect(parsed.runs[0].results[0].level).toBe("error");
    expect(parsed.runs[0].results[0].locations[0].physicalLocation.region.startLine).toBe(22);
    const ruleTags: string[] = parsed.runs[0].tool.driver.rules[0].properties.tags;
    expect(new Set(ruleTags).size).toBe(ruleTags.length);
  });

  it("generates git-apply compatible unified diff hunks", () => {
    const pr = PRESET_SCENARIOS[0].pr;
    const diffs = buildUnifiedDiffs(pr.files, [
      {
        filename: pr.files[0].filename,
        patchedContent: pr.files[0].content.replace("jwt.decode(token)", "jwt.verify(token, secret)"),
        rationale: "Use jwt.verify",
        addressedFindingIds: ["SEC-2"],
      },
    ]);

    expect(diffs[0].unifiedDiff).toContain("--- a/src/api/invoices/search.ts");
    expect(diffs[0].unifiedDiff).toContain("+++ b/src/api/invoices/search.ts");
    expect(diffs[0].unifiedDiff).toContain("-  const decoded = jwt.decode(token)");
    expect(diffs[0].unifiedDiff).toContain("+  const decoded = jwt.verify(token, secret)");
  });
});
