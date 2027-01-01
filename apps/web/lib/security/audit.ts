/**
 * Mechanical checks for the §9 security rules (`docs/project.md`). Each checker takes source
 * text and returns the violations it finds, so the guard tests run it on the real repo and on
 * a broken sample. Test-only: nothing in the app imports this file.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";

/** The repository root. */
export const REPO_ROOT = join(__dirname, "../../../..");

export interface SourceFile {
  /** Repo-relative, with forward slashes. */
  path: string;
  text: string;
}

const SELF_DIR = "apps/web/lib/security/";
const SKIP_DIRS = new Set(["node_modules", ".next", "dist", ".turbo", "coverage", ".vercel"]);
const isTest = (name: string) => /\.test\.tsx?$/.test(name) || name.endsWith(".d.ts");

/** The TypeScript source under `dirs` (repo-relative), tests and build output left out. */
export function sourceFiles(...dirs: string[]): SourceFile[] {
  const out: SourceFile[] = [];
  const walk = (abs: string) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const path = join(abs, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(path);
      } else if (/\.(ts|tsx|mts)$/.test(entry.name) && !isTest(entry.name)) {
        out.push({ path: relative(REPO_ROOT, path).split(sep).join("/"), text: readFileSync(path, "utf8") });
      }
    }
  };
  for (const dir of dirs) walk(join(REPO_ROOT, dir));
  // This audit names the rules it looks for, so it is not scanned itself.
  return out.filter((f) => !f.path.startsWith(SELF_DIR)).sort((a, b) => a.path.localeCompare(b.path));
}

// Several guards read the same files: parse and strip each one once.
const parsed = new WeakMap<SourceFile, ts.SourceFile>();
const stripped = new WeakMap<SourceFile, string>();

function parse(file: SourceFile): ts.SourceFile {
  let tree = parsed.get(file);
  if (!tree) {
    tree = ts.createSourceFile(file.path, file.text, ts.ScriptTarget.Latest, true, file.path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    parsed.set(file, tree);
  }
  return tree;
}

/** Every node in the tree, depth first. */
function nodes(root: ts.Node): ts.Node[] {
  const all: ts.Node[] = [];
  const visit = (node: ts.Node) => {
    all.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return all;
}

const calleeName = (node: ts.Node): string | null => {
  if (!ts.isCallExpression(node)) return null;
  const callee = node.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
};

/** Source text with comments removed, so a rule named in a comment isn't a violation. */
export function withoutComments(file: SourceFile): string {
  const cached = stripped.get(file);
  if (cached !== undefined) return cached;
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.JSX, file.text);
  let out = "";
  for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
    if (kind === ts.SyntaxKind.SingleLineCommentTrivia || kind === ts.SyntaxKind.MultiLineCommentTrivia) continue;
    out += scanner.getTokenText();
  }
  stripped.set(file, out);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Secrets: the service client and server-only keys

/** Files that may read SUPABASE_SECRET_KEY. */
export const SECRET_KEY_FILES = ["apps/web/lib/supabase/service.ts"];

/** Files that reference SUPABASE_SECRET_KEY outside the allowed ones. */
export function secretKeyReaders(files: SourceFile[]): string[] {
  return files
    .filter((f) => withoutComments(f).includes("SUPABASE_SECRET_KEY") && !SECRET_KEY_FILES.includes(f.path))
    .map((f) => f.path);
}

/** Files that import the service client module (`lib/supabase/service`). */
export function serviceClientImporters(files: SourceFile[]): string[] {
  return files
    .filter((f) =>
      nodes(parse(f)).some(
        (n) => ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) && /(^|\/)supabase\/service$/.test(n.moduleSpecifier.text),
      ),
    )
    .map((f) => f.path);
}

/** Server-only variables: never in browser code. */
export const SERVER_SECRETS = [
  "SUPABASE_SECRET_KEY",
  "CLERK_SECRET_KEY",
  "CLERK_WEBHOOK_SIGNING_SECRET",
  "OPENAI_API_KEY",
  "ARCJET_KEY",
  "VERCEL_AUTOMATION_BYPASS_SECRET",
];

const isClientFile = (f: SourceFile) => /^\s*["']use client["']/.test(withoutComments(f));

/** `file: NAME` for each server secret named in a "use client" file or the widget bundle. */
export function secretsInBrowserCode(files: SourceFile[]): string[] {
  return files
    .filter((f) => isClientFile(f) || f.path.startsWith("apps/widget/"))
    .flatMap((f) => {
      const text = withoutComments(f);
      return SERVER_SECRETS.filter((name) => text.includes(name)).map((name) => `${f.path}: ${name}`);
    });
}

/**
 * Modules that read a server secret from process.env without `import "server-only"`, which
 * makes the build fail if browser code ever imports them. Route handlers (the route.ts files under app/)
 * run only on the server, so they don't need it.
 */
export function secretReadersWithoutServerOnly(files: SourceFile[]): string[] {
  const reads = new RegExp(`process\\.env\\.(${SERVER_SECRETS.join("|")})\\b`);
  return files
    .filter((f) => !/\/app\/.*\/route\.ts$/.test(f.path))
    .filter((f) => {
      const t = withoutComments(f);
      return reads.test(t) && !/^import "server-only";/m.test(t);
    })
    .map((f) => f.path);
}

/** Every NEXT_PUBLIC_ name in the given texts. */
export function publicEnvNames(texts: string[]): string[] {
  return [...new Set(texts.flatMap((t) => t.match(/NEXT_PUBLIC_[A-Z0-9_]+/g) ?? []))].sort();
}

/** The public variables §11 lists. Anything else needs a review before it is added here. */
export const ALLOWED_PUBLIC_ENV = [
  "NEXT_PUBLIC_APP_URL",
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_POSTHOG_HOST",
  "NEXT_PUBLIC_POSTHOG_KEY",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
];

/** NEXT_PUBLIC_ names that look like a secret: SECRET, PRIVATE, TOKEN, PASSWORD, or a key that isn't a known public one. */
export function secretLookingPublicNames(names: string[]): string[] {
  const knownPublicKeys = new Set(["NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_POSTHOG_KEY"]);
  return names.filter(
    (n) => /SECRET|PRIVATE|TOKEN|PASSWORD|SERVICE_ROLE|SIGNING/.test(n) || (/_KEY$/.test(n) && !knownPublicKeys.has(n)),
  );
}

// ---------------------------------------------------------------------------------------------
// Owner routes

const HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

interface Handler {
  method: string;
  body: ts.Block;
}

function handlers(file: SourceFile): Handler[] {
  const out: Handler[] = [];
  for (const stmt of parse(file).statements) {
    if (
      ts.isFunctionDeclaration(stmt) &&
      stmt.name &&
      HTTP_METHODS.has(stmt.name.text) &&
      stmt.body &&
      stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      out.push({ method: stmt.name.text, body: stmt.body });
    }
  }
  return out;
}

const text = (node: ts.Node) => node.getText().replace(/\s+/g, " ");

/**
 * Whether the handler starts with the session check: either
 * `if (!(await currentUserId())) return unauthorized();` or
 * `const userId = await currentUserId();` then `if (!userId) return unauthorized();`.
 */
function startsWithSessionCheck(body: ts.Block): boolean {
  const [first, second] = body.statements;
  if (!first) return false;
  if (ts.isIfStatement(first)) return /^if \(!\(await currentUserId\(\)\)\) return unauthorized\(\);?$/.test(text(first));
  if (!ts.isVariableStatement(first) || !second || !ts.isIfStatement(second)) return false;
  const decl = first.declarationList.declarations[0];
  if (!decl || !ts.isIdentifier(decl.name) || !decl.initializer) return false;
  if (text(decl.initializer) !== "await currentUserId()") return false;
  return text(second) === `if (!${decl.name.text}) return unauthorized();` || text(second) === `if (!${decl.name.text}) return unauthorized()`;
}

/** `METHOD` for each handler that doesn't start with the session check. */
export function handlersWithoutSessionCheck(file: SourceFile): string[] {
  return handlers(file)
    .filter((h) => !startsWithSessionCheck(h.body))
    .map((h) => h.method);
}

/** The calls in a handler, in source order. */
const callsIn = (h: Handler) =>
  nodes(h.body)
    .map((n) => ({ name: calleeName(n), pos: n.getStart() }))
    .filter((c): c is { name: string; pos: number } => c.name !== null);

/**
 * `METHOD` for each handler that creates the service client before the ownership check
 * (`getOwnedProject`). A handler in `exceptions` is checked by its own reason instead.
 */
export function serviceClientBeforeOwnership(file: SourceFile, exceptions: readonly string[] = []): string[] {
  return handlers(file)
    .filter((h) => !exceptions.includes(h.method))
    .filter((h) => {
      const calls = callsIn(h);
      const service = calls.find((c) => c.name === "createServiceClient");
      if (!service) return false;
      const ownership = calls.find((c) => c.name === "getOwnedProject");
      return !ownership || ownership.pos > service.pos;
    })
    .map((h) => h.method);
}

// ---------------------------------------------------------------------------------------------
// Plan

/** Names whose use means "this code decides what the plan allows". */
const PLAN_GATES = /\bPLAN_LIMITS\b|["']plan_required["']|["']plan_limit_reached["']|\bapplyPlanToConfig\(/;
/** Where a gate may get the plan from: the database. */
const PLAN_SOURCES = /\breadPlan\(|\bgetCurrentAccount\(|\btoPlan\(/;

/** Files that gate on the plan without reading it from the database. */
export function planGatesWithoutDatabaseRead(files: SourceFile[], exempt: readonly string[]): string[] {
  return files
    .filter((f) => !exempt.includes(f.path))
    .filter((f) => {
      const t = withoutComments(f);
      return PLAN_GATES.test(t) && !PLAN_SOURCES.test(t);
    })
    .map((f) => f.path);
}

/** Request fields a client must never be able to send: the server decides these. */
export const FORBIDDEN_REQUEST_FIELDS = ["plan", "ownerId", "owner_id", "userId", "clerkUserId", "clerk_user_id", "projectId", "project_id"];

/** The forbidden property names declared anywhere in a JSON Schema. */
export function forbiddenFields(jsonSchema: unknown, forbidden = FORBIDDEN_REQUEST_FIELDS): string[] {
  const found = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (typeof value !== "object" || value === null) return;
    const record = value as Record<string, unknown>;
    if (typeof record.properties === "object" && record.properties !== null) {
      for (const key of Object.keys(record.properties)) if (forbidden.includes(key)) found.add(key);
    }
    Object.values(record).forEach(visit);
  };
  visit(jsonSchema);
  return [...found].sort();
}

// ---------------------------------------------------------------------------------------------
// XSS and postMessage

const HTML_SINKS: [RegExp, string][] = [
  [/\bdangerouslySetInnerHTML\b/, "dangerouslySetInnerHTML"],
  [/\.innerHTML\s*[+]?=(?!=)/, "innerHTML ="],
  [/\.outerHTML\s*[+]?=(?!=)/, "outerHTML ="],
  [/\binsertAdjacentHTML\s*\(/, "insertAdjacentHTML"],
  [/\bdocument\.write(ln)?\s*\(/, "document.write"],
  [/\bcreateContextualFragment\s*\(/, "createContextualFragment"],
];

/** `file: sink` for each raw-HTML sink. */
export function htmlSinks(files: SourceFile[]): string[] {
  return files.flatMap((f) => {
    const t = withoutComments(f);
    return HTML_SINKS.filter(([re]) => re.test(t)).map(([, name]) => `${f.path}: ${name}`);
  });
}

/** `file: call` for each postMessage call whose target origin is "*" (or missing). */
export function wildcardPostMessages(files: SourceFile[]): string[] {
  return files.flatMap((f) =>
    nodes(parse(f))
      .filter((n): n is ts.CallExpression => calleeName(n) === "postMessage" && ts.isCallExpression(n))
      .filter((call) => {
        // Declarations of the method (an interface) have no call; a call needs a real origin.
        const target = call.arguments[1];
        return !target || (ts.isStringLiteralLike(target) && target.text === "*");
      })
      .map((call) => `${f.path}: ${text(call)}`),
  );
}

/**
 * Files that listen for "message" events but never check the event's origin: neither read
 * `event.origin` themselves nor hand the event to the host link (`lib/embed/hostLink`), whose
 * `receive` checks it (tested in hostLink.test.ts).
 */
export function messageListenersWithoutOriginCheck(files: SourceFile[]): string[] {
  return files
    .filter((f) => {
      const t = withoutComments(f);
      if (!/addEventListener\(\s*["']message["']/.test(t)) return false;
      const delegates = /from\s+["'][^"']*embed\/hostLink["']/.test(t) && /\.receive\(\s*event\s*\)/.test(t);
      return !/\.origin\b/.test(t) && !delegates;
    })
    .map((f) => f.path);
}
