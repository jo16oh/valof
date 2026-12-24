import { keyName, paramsOf, unparenthesized, type Node } from "../parse/ast.ts";
import type { Bindings } from "./bindings.ts";
import { chainRoot, stepOf } from "./chains.ts";

/** The value `implSeal` passes to its function. */
export const RECEIVED = "received";

/** Part of that value: a field, or a rest element, which lacks the fields taken out before it. */
export const PART = "part";

/** A name the step declares, whose value the scan does not follow. */
export const LOCAL = "local";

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

/** What each local name of a step stands for: one of the marks above, a gate, or a const's value. */
export type StepNames = ReadonlyMap<string, Node | string>;

/** Each step under a node that can seal a value, except in a companion's own chain. */
export function sealingSteps(node: Node, bound: Bindings): Node[] {
  const inner = () => node.children.flatMap((child) => sealingSteps(child, bound));
  if (node.type === "CallExpression" && node.callee.type === "MemberExpression") {
    if (chainRoot(node.callee, bound)) return [];
    if (SEALING_STEPS.has(stepOf(node.callee).name ?? "")) return [node, ...inner()];
  }

  return inner();
}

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
 * The state of an object after one of two branches, where either may have run. `at` is the first
 * field reported so far, and `spread` says whether a value the step did not write has been spread.
 */
export function either<At>(
  one: { at: At | undefined; spread: boolean },
  other: { at: At | undefined; spread: boolean },
): { at: At | undefined; spread: boolean } {
  return { at: one.at ?? other.at, spread: one.spread || other.spread };
}

/** The parts of an object in the order they are written: `{ … }`, or `Object.assign(…)`. */
export function partsOf(node: Node): readonly Node[] | undefined {
  if (node.type === "ObjectExpression") return node.properties;

  return node.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    node.callee.object.type === "Identifier" &&
    node.callee.object.name === "Object" &&
    keyName(node.callee.property, node.callee.computed) === "assign"
    ? node.arguments
    : undefined;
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
        (name) => [name, value.type === "Identifier" ? RECEIVED : PART] as const,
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

/** The names inside a node, where its own declarations shadow the outer ones. */
function scopeOf(node: Node, names: StepNames): StepNames {
  const scope = new Map(names);
  for (const param of paramsOf(node)) {
    shadow(scope, param);
  }
  if (node.type === "Other" && node.nodeType === "CatchClause") {
    const [caught] = node.children;
    if (caught && caught.type !== "BlockStatement") {
      shadow(scope, caught);
    }
  }
  // A block, a `case` and a `for` each hold declarations of their own.
  if (node.type !== "BlockStatement" && node.type !== "Other") return scope;

  for (const one of node.children) {
    if (one.type === "FunctionDeclaration" && one.id) {
      shadow(scope, one.id);
    }
    if (one.type !== "VariableDeclaration") continue;
    for (const declarator of one.declarations) {
      if (declarator.type !== "VariableDeclarator") continue;
      // Read before the declaration shadows a name the initializer uses.
      const taken = declarator.init ? receivedMark(declarator.init, scope) : undefined;
      shadow(scope, declarator.id);
      if (one.kind === "const" && declarator.init) {
        bind(scope, declarator.id, declarator.init, taken);
      }
    }
  }
  return scope;
}

/** Records what a const stands for: part of the received value, a gate, what the step passes, or the value it holds. */
function bind(
  scope: Map<string, Node | string>,
  id: Node,
  init: Node,
  taken: string | undefined,
): void {
  const supplied = init.type === "Identifier" && scope.get(init.name) === SUPPLIED;
  if (taken) {
    for (const name of boundNames(id)) {
      scope.set(name, id.type === "Identifier" ? taken : PART);
    }
    return;
  }
  if (id.type === "Identifier") {
    scope.set(id.name, supplied ? SUPPLIED : (gateOf(init, scope) ?? init));
    return;
  }
  if (!supplied) return;

  for (const [name, key] of destructured(id)) {
    scope.set(name, key);
  }
}

/** The mark of a value that is what `implSeal` passed, or a field read off it: `v`, `v.name`. */
function receivedMark(written: Node, names: StepNames): string | undefined {
  const node = valueOf(written);
  if (node.type === "MemberExpression")
    return receivedMark(node.object, names) === undefined ? undefined : PART;
  const mark = node.type === "Identifier" ? names.get(node.name) : undefined;

  return mark === RECEIVED || mark === PART ? mark : undefined;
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
