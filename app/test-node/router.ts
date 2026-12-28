// What the router answers, read from its own text by TypeScript's parser (design/decisions.md, « The
// walk »): every condition that leads to an answer, in order, with the answer as it is written. test/memories-leak.test.ts
// holds an address beside each; a line on one side alone is red there. The reader follows a short list of statements and
// nothing else: whatever it does not know comes out as « lost », which no table accepts. router.test.ts tries to fool it.
//
// It runs in Node and not beside the tests that use it: TypeScript 7 is a program of its own, which the Workers runtime
// cannot start, so vitest.config.ts reads the router once and hands the list over as a binding, as it does the
// migrations. Its parser is reached by `typescript/unstable/*`, the only way 7.0 has: a new version may move it.

import { readFileSync } from "node:fs";
import path from "node:path";
import { SyntaxKind } from "typescript/unstable/ast";
import { API } from "typescript/unstable/async";
import { createVirtualFileSystem } from "typescript/unstable/fs";

/** `answers`: a return · `sets`: a variable given a value · `is`: a variable the others name · `lost`: what the reader cannot follow. */
export type Step = { kind: "answers" | "sets" | "is" | "lost"; when: string; does: string };
/** A function to read: its file, its name (`default.fetch`: that method of the file's default export). `calls`: its bare calls are let by. */
export type Wanted = { file: string; name: string; calls?: true };

/** A node of TypeScript's tree. Untyped on purpose: the unstable types are the first thing a new version would move. */
type Node = any;

/** The bare calls that can answer nothing: work behind the answer, a header, the log. */
const HARMLESS = /^(?:ctx\??\.waitUntil|console\.error|\w+\.headers\.(?:set|append))$/;
const NAMES = /[A-Za-z_$][\w$]*/g;

/** The same program in ASCII alone: no letter can shift the parser's positions, and « é » is still « é » to the language. */
const ascii = (text: string) => text.replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** Every statement of a function, followed; what it holds is in the order it runs. */
function follow(body: Node, text: string, calls: boolean): Step[] {
  const steps: Step[] = [], declares = new Map<Step, string[]>();
  const said = (node: Node): string => text.slice(node.getStart(), node.end).replace(/\s+/g, " ").trim();
  const walk = (node: Node, when: string[]): void => {
    const add = (kind: Step["kind"], does: string) => { steps.push({ kind, when: when.join(" & ") || "always", does }); };
    const lost = () => add("lost", `cannot follow: ${said(node).slice(0, 160)}`);
    switch (node.kind) {
      case SyntaxKind.Block:
        for (const one of node.statements) walk(one, when);
        return;
      case SyntaxKind.IfStatement:
        walk(node.thenStatement, [...when, said(node.expression)]);
        if (node.elseStatement) walk(node.elseStatement, [...when, `not (${said(node.expression)})`]);
        return;
      case SyntaxKind.ReturnStatement:
        add("answers", node.expression ? said(node.expression) : "nothing");
        return;
      case SyntaxKind.VariableStatement:
        for (const one of node.declarationList.declarations) {
          add("is", `${said(one.name)}${one.initializer ? ` = ${said(one.initializer)}` : ""}`);
          declares.set(steps.at(-1)!, said(one.name).match(NAMES) ?? []);
        }
        return;
      case SyntaxKind.FunctionDeclaration:
        add("is", said(node));
        declares.set(steps.at(-1)!, node.name ? [said(node.name)] : []);
        return;
      case SyntaxKind.TypeAliasDeclaration: // gone once the types are stripped
        return;
      case SyntaxKind.TryStatement:
        walk(node.tryBlock, [...when, "try"]);
        if (node.catchClause) walk(node.catchClause.block, [...when, "catch"]);
        if (node.finallyBlock) walk(node.finallyBlock, [...when, "finally"]);
        return;
      case SyntaxKind.ForOfStatement: {
        // A loop is let by only when nothing in it answers, sets or names anything.
        const before = steps.length;
        walk(node.statement, when);
        const inside = steps.splice(before);
        if (inside.length || node.initializer.kind !== SyntaxKind.VariableDeclarationList) lost();
        return;
      }
      case SyntaxKind.ExpressionStatement: {
        let one = node.expression;
        while ([SyntaxKind.AwaitExpression, SyntaxKind.ParenthesizedExpression, SyntaxKind.VoidExpression].includes(one.kind)) one = one.expression;
        if (one.kind === SyntaxKind.BinaryExpression && one.operatorToken.kind >= SyntaxKind.FirstAssignment && one.operatorToken.kind <= SyntaxKind.LastAssignment) add("sets", said(one));
        else if (one.kind !== SyntaxKind.CallExpression || !(calls || HARMLESS.test(said(one.expression)))) lost();
        return;
      }
      default: // a switch, a loop, a throw, a label, whatever a later version adds
        lost();
    }
  };
  walk(body, []);
  // Of the variables, those the rest names, and those these name in turn: `parts` counts, a page's own reads do not.
  const named = new Set(steps.filter((s) => s.kind !== "is").flatMap((s) => `${s.when} ${s.does}`.match(NAMES) ?? []));
  const counts = (s: Step) => (declares.get(s) ?? []).some((n) => named.has(n));
  for (let before = -1; before !== named.size;) {
    before = named.size;
    for (const s of steps) if (s.kind === "is" && counts(s)) for (const n of s.does.match(NAMES) ?? []) named.add(n);
  }
  // One that nothing names is dropped only when it names none of them either: « const x = parts.shift() » changes `parts`.
  return steps.filter((s) => s.kind !== "is" || counts(s) || (s.does.match(NAMES) ?? []).some((n) => named.has(n)));
}

/** The body of the one function of that name; two, or none, is an error and never an empty list. */
function bodyOf(file: Node, text: string, name: string): Node {
  const found: Node[] = [];
  if (name.startsWith("default.")) {
    for (const s of file.statements) {
      if (s.kind !== SyntaxKind.ExportAssignment) continue;
      let one = s.expression;
      while ([SyntaxKind.SatisfiesExpression, SyntaxKind.AsExpression, SyntaxKind.ParenthesizedExpression].includes(one.kind)) one = one.expression;
      if (one.kind === SyntaxKind.ObjectLiteralExpression) for (const p of one.properties) if (p.kind === SyntaxKind.MethodDeclaration && text.slice(p.name.getStart(), p.name.end) === name.slice("default.".length)) found.push(p);
    }
  } else for (const s of file.statements) if (s.kind === SyntaxKind.FunctionDeclaration && s.body && s.name && text.slice(s.name.getStart(), s.name.end) === name) found.push(s);
  if (found.length !== 1) throw new Error(`router: ${found.length} function(s) named ${name}`);
  return found[0].body;
}

/** Reads the wanted functions in these texts, by file name. A text that is no TypeScript throws. */
export async function readAnswers<K extends string>(texts: Record<string, string>, wanted: Record<K, Wanted>): Promise<Record<K, Step[]>> {
  const at = (file: string) => `/router/${file}`, plain = Object.fromEntries(Object.entries(texts).map(([file, text]) => [file, ascii(text)]));
  // Held in memory, so an altered router is read as the real one is; no import is followed and no library is loaded.
  const files = {
    [at("tsconfig.json")]: JSON.stringify({ compilerOptions: { target: "es2024", module: "es2022", noLib: true, noResolve: true, types: [] }, files: Object.keys(plain) }),
    ...Object.fromEntries(Object.entries(plain).map(([file, text]) => [at(file), text])),
  };
  const api = new API({ fs: createVirtualFileSystem(files) });
  try {
    const snapshot = await api.updateSnapshot({ openProjects: [at("tsconfig.json")] });
    const project = snapshot.getProject(at("tsconfig.json"));
    if (!project) throw new Error("router: the parser opened no project");
    const trees = new Map<string, Node>();
    for (const file of Object.keys(plain)) {
      const tree: Node = await project.program.getSourceFile(at(file));
      if (!tree) throw new Error(`router: the parser gave no ${file}`);
      const wrong = await project.program.getSyntacticDiagnostics(at(file));
      if (wrong.length) throw new Error(`router: ${file} is no TypeScript (${wrong.length} error(s))`);
      trees.set(file, tree);
    }
    const out = {} as Record<K, Step[]>;
    for (const key of Object.keys(wanted) as K[]) {
      const { file, name, calls } = wanted[key], tree = trees.get(file), text = plain[file];
      if (!tree || text === undefined) throw new Error(`router: no text for ${file}`);
      out[key] = follow(bodyOf(tree, text, name), text, calls === true);
    }
    return out;
  } finally {
    await api.close();
  }
}

/** The site's own: the entry, the router, her section and what is behind his key. `app`: the folder of app/. */
export const ROUTERS = {
  fetch: { file: "index.ts", name: "default.fetch" },
  route: { file: "index.ts", name: "route" },
  herSection: { file: "her.ts", name: "herSection" },
  herRoute: { file: "her.ts", name: "route", calls: true },
  runnerRoutes: { file: "wishes.ts", name: "runnerRoutes", calls: true },
  problemRoutes: { file: "mended.ts", name: "problemRoutes", calls: true },
  doorRoute: { file: "door-link.ts", name: "doorRoute", calls: true },
  healthUnderHisKey: { file: "health.ts", name: "healthUnderHisKey", calls: true },
  ownerSection: { file: "export.ts", name: "ownerSection", calls: true },
  previewUnderHisKey: { file: "apercu.ts", name: "previewUnderHisKey", calls: true },
} satisfies Record<string, Wanted>;
export type RouterName = keyof typeof ROUTERS;
export function readRouters(app: string): Promise<Record<RouterName, Step[]>> {
  const names = [...new Set(Object.values(ROUTERS).map((r) => r.file))];
  return readAnswers<RouterName>(Object.fromEntries(names.map((file) => [file, readFileSync(path.join(app, "src", file), "utf8")])), ROUTERS);
}
