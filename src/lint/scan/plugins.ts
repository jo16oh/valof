import { keyName, paramsOf, unparenthesized, type Node } from "../parse/ast.ts";
import { Bindings } from "./bindings.ts";
import { chainRoot, stepOf } from "./chains.ts";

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

/**
 * Where each object that a generic plugin seals writes a field after a spread. A generic plugin is
 * the function passed to `createPlugin()`, or a function that takes a `Val.Steps` of a type
 * parameter.
 */
export function overriddenFields(program: Node, bound: Bindings): number[] {
  const found = new Set<number>();
  const visit = (node: Node, outer: ReadonlySet<string>): void => {
    const generics = new Set([...outer, ...typeParameters(node)]);
    const plugin =
      createdPlugin(node, bound) ?? (takesSteps(node, generics, bound) ? node : undefined);
    if (plugin) {
      inPlugin(plugin, bound, found);
    }
    for (const child of node.children) {
      visit(child, generics);
    }
  };
  visit(program, new Set());

  return [...found];
}

/** The function in `createPlugin<C>()(f)`. */
function createdPlugin(node: Node, bound: Bindings): Node | undefined {
  if (node.type !== "CallExpression") return undefined;
  const created = unparenthesized(node.callee);
  if (created?.type !== "CallExpression") return undefined;

  const { callee } = created;
  const name =
    callee.type === "Identifier"
      ? Bindings.originalName(bound, callee.name)
      : callee.type === "MemberExpression" &&
          callee.object.type === "Identifier" &&
          Bindings.hasNamespace(bound, callee.object.name)
        ? keyName(callee.property, callee.computed)
        : undefined;

  return name === "createPlugin" ? node.arguments[0] : undefined;
}

/** The names of the type parameters a function declares. */
function typeParameters(node: Node): string[] {
  return node.children
    .filter((one) => one.type === "Other" && one.nodeType === "TSTypeParameterDeclaration")
    .flatMap(({ children }) => children.map((parameter) => parameter.children[0]))
    .flatMap((name) => (name?.type === "Identifier" ? [name.name] : []));
}

/** Whether a node is a function written `(b: Val.Steps<S>) => …`, where `S` is one of `generics`. */
function takesSteps(node: Node, generics: ReadonlySet<string>, bound: Bindings): boolean {
  if (generics.size === 0) return false;

  return paramsOf(node).some((param) =>
    param.children.some(
      (one) =>
        one.type === "TSTypeAnnotation" &&
        isSteps(one.typeAnnotation, bound) &&
        mentions(one.typeAnnotation, generics),
    ),
  );
}

/** Whether a type contains one of these names. */
function mentions(type: Node, names: ReadonlySet<string>): boolean {
  return (
    (type.type === "Identifier" && names.has(type.name)) ||
    type.children.some((child) => mentions(child, names))
  );
}

/** Whether a type is `Val.Steps<…>`, or `valof.Val.Steps<…>` through a namespace import. */
function isSteps(type: Node, bound: Bindings): boolean {
  if (type.type !== "TSTypeReference" || type.typeName.type !== "TSQualifiedName") return false;

  const { left, right } = type.typeName;
  if (right.type !== "Identifier" || right.name !== "Steps") return false;
  if (left.type === "Identifier") return Bindings.originalName(bound, left.name) === "Val";

  return (
    left.type === "TSQualifiedName" &&
    left.left.type === "Identifier" &&
    Bindings.hasNamespace(bound, left.left.name) &&
    left.right.type === "Identifier" &&
    left.right.name === "Val"
  );
}

/** Reads every step a plugin calls, the ones inside a nested `.use` included. */
function inPlugin(node: Node, bound: Bindings, found: Set<number>): void {
  if (node.type === "CallExpression" && node.callee.type === "MemberExpression") {
    // The steps of a companion built inside the plugin, whose Val is known.
    if (chainRoot(node.callee, bound)) return;

    const step = stepOf(node.callee).name ?? "";
    const fn = unparenthesized(node.arguments[SEALING_STEPS.get(step) ?? -1]);
    const names = suppliedNames(step, fn);
    if (fn && names.size > 0) {
      const gates = new Set([...GATES].filter((gate) => !registers(node.callee, gate)));
      for (const child of fn.children) {
        inStep(child, names, gates, found);
      }
    }
  }
  for (const child of node.children) {
    inPlugin(child, bound, found);
  }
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
function suppliedNames(step: string, fn: Node | undefined): ReadonlyMap<string, string> {
  const params = paramsOf(fn);
  if (step === "implSeal") {
    const seal = params[1];
    return new Map(seal?.type === "Identifier" ? [[seal.name, "seal"]] : []);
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

/**
 * Finds each value passed to one of `gates`. `names` holds what a local name stands for: a gate, by its
 * name, or a const, by the node it was initialized with.
 */
function inStep(
  node: Node,
  names: ReadonlyMap<string, Node | string>,
  gates: ReadonlySet<string>,
  found: Set<number>,
): void {
  const scope = scopeOf(node, names);
  if (node.type === "CallExpression" && gates.has(gateOf(node.callee, scope) ?? "")) {
    const sealed = node.arguments.at(-1);
    const at = sealed && override(sealed, scope, { at: undefined, spread: false }).at;
    if (at !== undefined) {
      found.add(at);
    }
  }
  for (const child of node.children) {
    inStep(child, scope, gates, found);
  }
}

/** The names inside a node, where its own declarations shadow the outer ones. */
function scopeOf(
  node: Node,
  names: ReadonlyMap<string, Node | string>,
): ReadonlyMap<string, Node | string> {
  const scope = new Map(names);
  for (const param of paramsOf(node)) {
    unbind(scope, param);
  }
  if (node.type === "Other" && node.nodeType === "CatchClause") {
    const [caught] = node.children;
    if (caught && caught.type !== "BlockStatement") {
      unbind(scope, caught);
    }
  }
  // A block, a `case` and a `for` each hold declarations of their own.
  if (node.type !== "BlockStatement" && node.type !== "Other") return scope;

  for (const one of node.children) {
    if (one.type === "FunctionDeclaration" && one.id) {
      unbind(scope, one.id);
    }
    if (one.type !== "VariableDeclaration") continue;
    for (const declarator of one.declarations) {
      if (declarator.type !== "VariableDeclarator") continue;
      unbind(scope, declarator.id);
      if (one.kind === "const" && declarator.init) {
        bind(scope, declarator.id, declarator.init);
      }
    }
  }
  return scope;
}

/** Records what a const stands for: a gate, what the step passes, or the value it holds. */
function bind(scope: Map<string, Node | string>, id: Node, init: Node): void {
  const supplied = init.type === "Identifier" && scope.get(init.name) === SUPPLIED;
  if (id.type === "Identifier") {
    scope.set(id.name, supplied ? SUPPLIED : (gateOf(init, scope) ?? init));
    return;
  }
  if (!supplied) return;

  for (const [name, key] of destructured(id)) {
    scope.set(name, key);
  }
}

/** Removes every name a parameter or a declaration binds. */
function unbind(scope: Map<string, Node | string>, pattern: Node): void {
  if (pattern.type === "Identifier") {
    scope.delete(pattern.name);
  }
  for (const child of pattern.children) {
    unbind(scope, child);
  }
}

/** The gate a call goes to: `seal`, `supplied.seal`, or either with `.nocopy`. */
function gateOf(written: Node, names: ReadonlyMap<string, Node | string>): string | undefined {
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

/**
 * Reads one part of an object after the parts before it. `spread` says whether a value the step did
 * not write has been spread, and `at` is the first field written over it. A later spread of such a
 * value writes the fields back, so it clears `at`.
 */
function override(
  value: Node,
  names: ReadonlyMap<string, Node | string>,
  before: { at: number | undefined; spread: boolean },
): { at: number | undefined; spread: boolean } {
  const node = unparenthesized(value) ?? value;
  const inOrder = (parts: readonly Node[]) =>
    parts.reduce((state, part) => override(part, names, state), before);
  if (node.type === "Property")
    return { ...before, at: before.at ?? (before.spread ? node.start : undefined) };
  if (node.type === "SpreadElement") return override(node.argument, names, before);
  if (node.type === "ObjectExpression") return inOrder(node.properties);
  if (isObjectAssign(node)) return inOrder(node.arguments);

  if (node.type === "Identifier") {
    const held = names.get(node.name);
    if (held !== undefined && typeof held !== "string") {
      // Without its own name, so `const a = { ...a }` does not loop.
      return override(held, new Map([...names].filter(([name]) => name !== node.name)), before);
    }
  }
  if (node.type === "Other") {
    const [first, second, third] = node.children;
    if (first && TYPE_ONLY.has(node.nodeType)) return override(first, names, before);
    if (second && node.nodeType === "ConditionalExpression")
      return either(override(second, names, before), override(third ?? second, names, before));
    // `short && { … }` adds its right side or nothing.
    if (second && node.nodeType === "LogicalExpression")
      return either(before, override(second, names, before));
  }

  return { at: undefined, spread: true };
}

/** The state after one of two branches, where either may have run. */
function either(
  one: { at: number | undefined; spread: boolean },
  other: { at: number | undefined; spread: boolean },
): { at: number | undefined; spread: boolean } {
  return { at: one.at ?? other.at, spread: one.spread || other.spread };
}

/** Whether a node is `Object.assign(…)`. */
function isObjectAssign(node: Node): node is Extract<Node, { type: "CallExpression" }> {
  return (
    node.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    node.callee.object.type === "Identifier" &&
    node.callee.object.name === "Object" &&
    keyName(node.callee.property, node.callee.computed) === "assign"
  );
}
