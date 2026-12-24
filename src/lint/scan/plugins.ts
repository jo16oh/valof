import { keyName, paramsOf, unparenthesized, type Node } from "../parse/ast.ts";
import { Bindings } from "./bindings.ts";
import { eachSealed, sealingSteps, valueOf, type StepNames } from "./steps.ts";

/**
 * Each step that can seal a value in a generic plugin, the ones inside a nested `.use` included. A
 * generic plugin is the function passed to `createPlugin()`, or a function that takes a `Val.Steps`
 * of a type parameter.
 */
export function pluginSteps(program: Node, bound: Bindings): ReadonlySet<Node> {
  const found = new Set<Node>();
  const visit = (node: Node, outer: ReadonlySet<string>): void => {
    const generics = new Set([...outer, ...typeParameters(node)]);
    const plugin =
      createdPlugin(node, bound) ?? (takesSteps(node, generics, bound) ? node : undefined);
    for (const step of plugin ? sealingSteps(plugin, bound) : []) {
      found.add(step);
    }
    for (const child of node.children) {
      visit(child, generics);
    }
  };
  visit(program, new Set());

  return found;
}

/** Where each object that one of these steps seals writes a field after a spread. */
export function overriddenFields(steps: ReadonlySet<Node>): number[] {
  const found = new Set<number>();
  for (const step of steps) {
    eachSealed(step, (sealed, names) => {
      const at = overriddenField(sealed, names);
      if (at !== undefined) {
        found.add(at);
      }
    });
  }

  return [...found];
}

/** Where a sealed object first writes a field after a spread. */
export function overriddenField(sealed: Node, names: StepNames): number | undefined {
  return override(sealed, names, { at: undefined, spread: false }).at;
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

/**
 * Reads one part of an object after the parts before it. `spread` says whether a value the step did
 * not write has been spread, and `at` is the first field written over it. A later spread of such a
 * value writes the fields back, so it clears `at`.
 */
function override(
  value: Node,
  names: StepNames,
  before: { at: number | undefined; spread: boolean },
): { at: number | undefined; spread: boolean } {
  const node = valueOf(value);
  const parts = partsOf(node);
  if (parts) return parts.reduce((state, part) => override(part, names, state), before);
  if (node.type === "Property")
    return { ...before, at: before.at ?? (before.spread ? node.start : undefined) };
  if (node.type === "SpreadElement") return override(node.argument, names, before);

  if (node.type === "Identifier") {
    const held = names.get(node.name);
    if (held !== undefined && typeof held !== "string") {
      // Without its own name, so `const a = { ...a }` does not loop.
      return override(held, new Map([...names].filter(([name]) => name !== node.name)), before);
    }
  }
  if (node.type === "Other") {
    const [, second, third] = node.children;
    if (second && node.nodeType === "ConditionalExpression")
      return either(override(second, names, before), override(third ?? second, names, before));
  }
  if (node.type === "LogicalExpression") {
    const [first, second] = node.children;
    if (!first || !second) return before;
    // `short && { … }` adds its right side or nothing.
    const left = node.operator === "&&" ? before : override(first, names, before);

    return either(left, override(second, names, before));
  }

  return { at: undefined, spread: true };
}

/**
 * The state of an object after one of two branches, where either may have run. `at` is the first
 * field reported so far, and `spread` says whether a value the step did not write has been spread.
 */
function either(
  one: { at: number | undefined; spread: boolean },
  other: { at: number | undefined; spread: boolean },
): { at: number | undefined; spread: boolean } {
  return { at: one.at ?? other.at, spread: one.spread || other.spread };
}

/** The parts of an object in the order they are written: `{ … }`, or `Object.assign(…)`. */
function partsOf(node: Node): readonly Node[] | undefined {
  if (node.type === "ObjectExpression") return node.properties;

  return node.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    node.callee.object.type === "Identifier" &&
    node.callee.object.name === "Object" &&
    keyName(node.callee.property, node.callee.computed) === "assign"
    ? node.arguments
    : undefined;
}
