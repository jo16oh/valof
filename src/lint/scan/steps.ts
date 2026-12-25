import { keyName, paramsOf, unparenthesized, type Node } from "../parse/ast.ts";
import { stepOf } from "./chains.ts";

/** The value `implSeal` passes to its function. */
const RECEIVED = "received";

/** A name whose value the scan does not follow. */
const LOCAL = "local";

/** The steps whose function can seal a value, and which argument holds the function. */
const SEALING_STEPS: ReadonlyMap<string, number> = new Map([
  ["implSeal", 0],
  ["impl", 0],
  ["implTrait", 1],
  ["implAssoc", 0],
]);

/** What a step passes that brands a value. Each takes the value as its last argument. */
const GATES: ReadonlySet<string> = new Set(["seal", "set"]);

/** Stands for the whole object a step passes, where its function does not destructure it. */
const SUPPLIED = "supplied";

/** The expressions that leave a value as it is, and only change its type. */
const TYPE_ONLY: ReadonlySet<string> = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
]);

/** What each name in scope stands for: a mark, a gate, or a const's value. */
export type StepNames = ReadonlyMap<string, Node | string>;

/** Calls `each` with every value a step passes to a gate, and the names in scope there. */
export function eachSealed(step: Node, each: (sealed: Node, names: StepNames) => void): void {
  if (step.type !== "CallExpression" || step.callee.type !== "MemberExpression") return;
  const name = stepOf(step.callee).name ?? "";
  const fn = unparenthesized(step.arguments[SEALING_STEPS.get(name) ?? -1]);
  const names = suppliedNames(name, fn);
  if (!fn || names.size === 0) return;

  const { callee } = step;
  const gates = new Set([...GATES].filter((gate) => !registers(callee, gate)));
  for (const child of fn.children) {
    inStep(child, names, gates, each);
  }
}

/** The names inside a node, where its own declarations shadow the outer ones. */
export function scopeOf(node: Node, names: StepNames): StepNames {
  const params = paramsOf(node);
  const caught = caughtBy(node);
  const declarations = declarationsIn(node);
  if (params.length === 0 && !caught && declarations.length === 0) return names;

  const scope = new Map(names);
  for (const param of caught ? [...params, caught] : params) {
    shadow(scope, param);
  }
  for (const one of declarations) {
    if (one.type === "FunctionDeclaration" && one.id) {
      shadow(scope, one.id);
    }
    if (one.type !== "VariableDeclaration") continue;
    for (const declarator of one.declarations) {
      if (declarator.type !== "VariableDeclarator") continue;
      shadow(scope, declarator.id);
      if (one.kind === "const" && declarator.init) {
        bind(scope, declarator.id, declarator.init);
      }
    }
  }
  return scope;
}

/** Whether a value is the one `implSeal` passes to its function, under any name. */
export function isReceived(written: Node, names: StepNames): boolean {
  const node = valueOf(written);

  return node.type === "Identifier" && names.get(node.name) === RECEIVED;
}

/** Removes what leaves a value as it is: parentheses, a type assertion, and the `?.` wrapper. */
export function valueOf(written: Node): Node {
  const node = unparenthesized(written) ?? written;
  const [inner] = node.children;

  return inner &&
    node.type === "Other" &&
    (TYPE_ONLY.has(node.nodeType) || node.nodeType === "ChainExpression")
    ? valueOf(inner)
    : node;
}

/**
 * Whether a step before this one registers a member of this name, as in
 * `.impl(() => ({ set: … }))`. A record's companion rejects a member named `set`, so in a plugin that
 * registers one, `set` is the plugin's own member. Reads an arrow function that returns an object
 * literal, and no other form.
 */
function registers(callee: Node, name: string): boolean {
  if (callee.type !== "MemberExpression") return false;
  const before = unparenthesized(callee.object);
  if (before?.type !== "CallExpression") return false;

  const step = before.callee.type === "MemberExpression" ? stepOf(before.callee).name : null;
  const fn = unparenthesized(before.arguments[SEALING_STEPS.get(step ?? "") ?? -1]);
  const body = fn?.type === "ArrowFunctionExpression" ? unparenthesized(fn.body) : undefined;
  const named =
    body?.type === "ObjectExpression" &&
    body.properties.some(
      (one) => one.type === "Property" && keyName(one.key, one.computed) === name,
    );

  return named || registers(before.callee, name);
}

/** The local names a step's function gives to what the step passes, each with what it stands for. */
function suppliedNames(step: string, fn: Node | undefined): StepNames {
  const params = paramsOf(fn);
  if (step === "implSeal") {
    const [value, seal] = params;
    if (!value || seal?.type !== "Identifier") return new Map();
    return new Map([
      ...boundNames(value).map(
        (name) => [name, value.type === "Identifier" ? RECEIVED : LOCAL] as const,
      ),
      [seal.name, "seal"],
    ]);
  }

  const [supplied] = params;
  if (supplied?.type === "Identifier") return new Map([[supplied.name, SUPPLIED]]);

  return new Map(destructured(supplied));
}

/** Each local name in `{ seal: brand, … }`, with the key it is taken from. */
function destructured(pattern: Node | undefined): (readonly [string, string])[] {
  if (pattern?.type !== "ObjectPattern") return [];

  return pattern.properties.flatMap((property) => {
    if (property.type !== "Property" || property.value.type !== "Identifier") return [];
    const key = keyName(property.key, property.computed);
    return key === undefined ? [] : [[property.value.name, key] as const];
  });
}

/** Every name a parameter or a declaration binds. */
function boundNames(pattern: Node): string[] {
  if (pattern.type === "Identifier") return [pattern.name];
  if (pattern.type === "Property") return boundNames(pattern.value);
  if (pattern.type === "TSTypeAnnotation") return [];
  // The second child is the default value.
  if (pattern.type === "AssignmentPattern") return pattern.children.slice(0, 1).flatMap(boundNames);

  return pattern.children.flatMap(boundNames);
}

/** Calls `each` with every value passed to one of `gates`. */
function inStep(
  node: Node,
  names: StepNames,
  gates: ReadonlySet<string>,
  each: (sealed: Node, names: StepNames) => void,
): void {
  const scope = scopeOf(node, names);
  if (node.type === "CallExpression" && gates.has(gateOf(node.callee, scope) ?? "")) {
    const sealed = node.arguments.at(-1);
    if (sealed) {
      each(sealed, scope);
    }
  }
  for (const child of node.children) {
    inStep(child, scope, gates, each);
  }
}

/** What a `catch` clause binds. */
function caughtBy(node: Node): Node | undefined {
  if (node.type !== "Other" || node.nodeType !== "CatchClause") return undefined;
  const [caught] = node.children;

  return caught?.type === "BlockStatement" ? undefined : caught;
}

/** The functions and variables declared directly in a node, with `export` removed. */
function declarationsIn(node: Node): Node[] {
  // A block, a `case` and a `for` each hold declarations of their own.
  if (node.type !== "Program" && node.type !== "BlockStatement" && node.type !== "Other") return [];

  return node.children
    .map((one) => (one.type === "ExportNamedDeclaration" ? (one.declaration ?? one) : one))
    .filter((one) => one.type === "FunctionDeclaration" || one.type === "VariableDeclaration");
}

/** Records what a const stands for: the received value, a gate, what the step passes, or the value it holds. */
function bind(scope: Map<string, Node | string>, id: Node, init: Node): void {
  const supplied = init.type === "Identifier" && scope.get(init.name) === SUPPLIED;
  if (id.type === "Identifier") {
    scope.set(
      id.name,
      isReceived(init, scope) ? RECEIVED : supplied ? SUPPLIED : (gateOf(init, scope) ?? init),
    );
    return;
  }
  if (!supplied) return;

  for (const [name, key] of destructured(id)) {
    scope.set(name, key);
  }
}

/** Makes every name a pattern binds stand for a value the scan does not follow. */
function shadow(scope: Map<string, Node | string>, pattern: Node): void {
  for (const name of boundNames(pattern)) {
    scope.set(name, LOCAL);
  }
}

/** The gate a call goes to: `seal`, `supplied.seal`, or either with `.nocopy`. */
function gateOf(written: Node, names: StepNames): string | undefined {
  const callee = unparenthesized(written) ?? written;
  if (callee.type === "Identifier") {
    const held = names.get(callee.name);
    return typeof held === "string" && GATES.has(held) ? held : undefined;
  }
  if (callee.type !== "MemberExpression") return undefined;

  const key = keyName(callee.property, callee.computed);
  if (key === "nocopy") return gateOf(callee.object, names);

  const { object } = callee;
  return key !== undefined &&
    GATES.has(key) &&
    object.type === "Identifier" &&
    names.get(object.name) === SUPPLIED
    ? key
    : undefined;
}
