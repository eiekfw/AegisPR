import ts from "typescript";
import { Severity } from "../types";

export interface AstSyntaxDiagnostic {
  line: number;
  column: number;
  code: number;
  message: string;
}

export interface AstSyntaxCheckResult {
  applicable: boolean;
  valid: boolean;
  diagnostics: AstSyntaxDiagnostic[];
  summary: string;
}

export interface AstSecurityHit {
  ruleId: string;
  cweId: string;
  severity: Severity;
  line: number;
  title: string;
  snippet: string;
}

const JS_TS_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];

export function isJsOrTsFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return JS_TS_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function getScriptKind(filename: string): ts.ScriptKind {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (lower.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

/**
 * Runs the real TypeScript compiler parser via ts.transpileModule(reportDiagnostics: true)
 * to catch genuine JS/TS syntax errors with exact line/column numbers (far beyond brace balance).
 */
export function checkTypeScriptSyntax(filename: string, code: string): AstSyntaxCheckResult {
  if (!isJsOrTsFile(filename)) {
    return {
      applicable: false,
      valid: true,
      diagnostics: [],
      summary: "Non-JS/TS source file; delegated to delimiter balance verifier.",
    };
  }

  const isJsx = filename.toLowerCase().endsWith(".tsx") || filename.toLowerCase().endsWith(".jsx");
  const compilerOptions: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
  };
  if (isJsx) {
    compilerOptions.jsx = ts.JsxEmit.Preserve;
  }

  const transpiled = ts.transpileModule(code, {
    fileName: filename,
    reportDiagnostics: true,
    compilerOptions,
  });

  // Only count actual source-file syntactic diagnostics (ignore option-level diagnostics without d.file)
  const diagnostics: AstSyntaxDiagnostic[] = (transpiled.diagnostics || [])
    .filter((d) => d.category === ts.DiagnosticCategory.Error && Boolean(d.file))
    .map((d) => {
      let line = 1;
      let column = 1;
      if (d.file && typeof d.start === "number") {
        const pos = d.file.getLineAndCharacterOfPosition(d.start);
        line = pos.line + 1;
        column = pos.character + 1;
      }
      return {
        line,
        column,
        code: d.code,
        message: ts.flattenDiagnosticMessageText(d.messageText, " "),
      };
    });

  if (diagnostics.length > 0) {
    const first = diagnostics[0];
    return {
      applicable: true,
      valid: false,
      diagnostics,
      summary: `TypeScript AST parser reported ${diagnostics.length} syntax error(s) — first at ${filename}:${first.line}:${first.column} (TS${first.code}: ${first.message}).`,
    };
  }

  return {
    applicable: true,
    valid: true,
    diagnostics: [],
    summary: `TypeScript Compiler AST parsed cleanly (0 syntactic errors in ${filename}).`,
  };
}

/**
 * Walks the real TypeScript AST to identify structural security sinks while
 * automatically ignoring comments and inert string literals.
 */
export function analyzeAstSecurity(filename: string, code: string): {
  nodeCount: number;
  hits: AstSecurityHit[];
} {
  if (!isJsOrTsFile(filename)) {
    return { nodeCount: 0, hits: [] };
  }

  const sourceFile = ts.createSourceFile(
    filename,
    code,
    ts.ScriptTarget.Latest,
    true,
    getScriptKind(filename)
  );

  const hits: AstSecurityHit[] = [];
  const seenRule = new Set<string>();
  let nodeCount = 0;

  const pushHit = (node: ts.Node, ruleId: string, cweId: string, severity: Severity, title: string) => {
    if (seenRule.has(ruleId)) return;
    seenRule.add(ruleId);
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    const snippet = node.getText(sourceFile).replace(/\s+/g, " ").trim().slice(0, 120);
    hits.push({
      ruleId,
      cweId,
      severity,
      line: line + 1,
      title,
      snippet,
    });
  };

  const hasSanitizerInFile = /(DOMPurify|sanitizeHtml|escapeHtml)/i.test(code);
  const hasProtoGuardInFile = /(__proto__|Object\.prototype\.hasOwnProperty|Object\.hasOwn|FORBIDDEN_KEYS|BLOCKED_KEYS)/.test(
    code
  );
  const hasOrderAllowlist = /(ALLOWED_SORT|SORT_ALLOWLIST|VALID_SORT|ALLOWED_COLUMNS|SORT_COLUMNS|ALLOWED_ORDER)/i.test(
    code
  );

  const visit = (node: ts.Node) => {
    nodeCount += 1;

    // 1. eval(...) or new Function(...)
    if (ts.isCallExpression(node)) {
      const exprText = node.expression.getText(sourceFile).trim();
      if (exprText === "eval" || exprText === "Function") {
        pushHit(node, "AST-EVAL-001", "CWE-95", "CRITICAL", "Dynamic Code Evaluation via AST CallExpression");
      }

      // 2. jwt.decode(...)
      if (
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "decode" &&
        node.expression.expression.getText(sourceFile).toLowerCase().includes("jwt")
      ) {
        pushHit(node, "AST-JWT-001", "CWE-287", "CRITICAL", "Unverified jwt.decode() Call in AST");
      }

      // 3. exec(...) / execSync(...) with dynamic template or variable argument
      if (
        (exprText === "exec" ||
          exprText === "execSync" ||
          exprText.endsWith(".exec") ||
          exprText.endsWith(".execSync")) &&
        node.arguments.length > 0 &&
        !ts.isStringLiteral(node.arguments[0]) &&
        !ts.isNoSubstitutionTemplateLiteral(node.arguments[0])
      ) {
        // Ignore RegExp.prototype.exec(...) calls
        const isRegexExec =
          ts.isPropertyAccessExpression(node.expression) &&
          /(?:regex|pattern|rx|re|match)/i.test(node.expression.expression.getText(sourceFile));
        if (!isRegexExec) {
          pushHit(node, "AST-CMDI-001", "CWE-78", "CRITICAL", "Dynamic Shell Execution in AST CallExpression");
        }
      }
    }

    if (ts.isNewExpression(node) && node.expression.getText(sourceFile).trim() === "Function") {
      pushHit(node, "AST-EVAL-001", "CWE-95", "CRITICAL", "Dynamic Code Evaluation via new Function()");
    }

    // 4. SQL TemplateExpression interpolation
    if (ts.isTemplateExpression(node)) {
      const text = node.getText(sourceFile);
      const looksLikeSql =
        /(?:SELECT\b[\s\S]{0,140}\b(?:FROM|WHERE)\b|INSERT\s+INTO\b|UPDATE\s+\w+\s+SET\b|DELETE\s+FROM\b)/i.test(
          text
        );
      if (looksLikeSql) {
        const onlyOrderByInterpolation =
          /ORDER\s+BY\s+\$\{[^}]+\}/i.test(text) &&
          !/(?:WHERE|VALUES|SET)\b[\s\S]{0,120}\$\{[^}]+\}/i.test(text);
        if (!onlyOrderByInterpolation || !hasOrderAllowlist) {
          pushHit(node, "AST-SQLI-001", "CWE-89", "CRITICAL", "Interpolated SQL TemplateExpression in AST");
        }
      }
    }

    // 5. innerHTML assignment (non-empty) & dangerouslySetInnerHTML
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      node.left.name.text === "innerHTML" &&
      !hasSanitizerInFile
    ) {
      const rhs = node.right.getText(sourceFile).trim();
      const isClearing = rhs === '""' || rhs === "''" || rhs === "``";
      if (!isClearing) {
        pushHit(node, "AST-XSS-001", "CWE-79", "HIGH", "Unsanitized innerHTML Assignment in AST");
      }
    }

    if (ts.isJsxAttribute(node) && node.name.getText(sourceFile) === "dangerouslySetInnerHTML" && !hasSanitizerInFile) {
      pushHit(node, "AST-XSS-001", "CWE-79", "HIGH", "Unsanitized dangerouslySetInnerHTML JSX Prop");
    }

    // 6. for...in without prototype pollution guard
    if (ts.isForInStatement(node) && !hasProtoGuardInFile) {
      pushHit(node, "AST-PROTO-001", "CWE-1321", "HIGH", "Unguarded for...in Iteration (Prototype Pollution Risk)");
    }

    // 7. rejectUnauthorized: false
    if (
      ts.isPropertyAssignment(node) &&
      node.name.getText(sourceFile).replace(/['"]/g, "") === "rejectUnauthorized" &&
      node.initializer.kind === ts.SyntaxKind.FalseKeyword
    ) {
      pushHit(node, "AST-TLS-001", "CWE-295", "HIGH", "TLS Certificate Validation Disabled in AST");
    }

    // 8. Hardcoded secret variable declaration
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      /(?:JWT_SECRET|API_SECRET|ADMIN_SECRET|PRIVATE_KEY|SECRET_KEY)/i.test(node.name.text) &&
      node.initializer &&
      (ts.isStringLiteral(node.initializer) || ts.isNoSubstitutionTemplateLiteral(node.initializer)) &&
      node.initializer.text.length >= 8
    ) {
      pushHit(node, "AST-SECRET-001", "CWE-798", "CRITICAL", "Hardcoded Secret Literal in AST Declaration");
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  return { nodeCount, hits };
}
