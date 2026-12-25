import { keyName, paramsOf, rootPath, type Node } from "../parse/ast.ts";
import { Bindings } from "./bindings.ts";
import { fromRoot, stepOf, variantOf } from "./chains.ts";
import { scopeOf, valueOf, type StepNames } from "./steps.ts";

/** The marks for a name that holds a builder: one a generic plugin receives, or one whose Val is known. */
const GENERIC = "generic";
const KNOWN = "known";

/**
 * Maps each step on a builder from Valof to whether the builder is one a generic plugin receives.
 * `false` means that the builder's Val is known. A chain belongs to Valof where it starts at one of
 * these, so another library's builder is not read:
 *
 * - `Val.companion()`, `Val.Record.companion()` or `Enum.companion()`
 * - the parameter of the function passed to `createCompanionPlugin()`, or written with
 *   `satisfies CompanionPlugin<…>`
 * - a parameter typed `Val.CompanionBuilder<…>`, generic where the state contains a type parameter
 * - the parameter of the function passed to `.use` on one of these chains
 *
 * A name counts only where the file imports it. A `const` is followed where it holds a builder,
 * `createCompanionPlugin`, or what `createCompanionPlugin()` returns.
 */
export function builderSteps(program: Node, bound: Bindings): ReadonlyMap<Node, boolean> {
  const found = new Map<Node, boolean>();
  // What the first parameter of a function holds, set before the walk reaches the function.
  const receivers = new Map<Node, string>();
  const visit = (node: Node, outer: ReadonlySet<string>, names: StepNames): void => {
    const generics = new Set([...outer, ...typeParameters(node)]);
    const builders = buildersOf(node, receivers.get(node), generics, bound);
    const declared = scopeOf(node, names);
    const scope = builders.length === 0 ? declared : new Map([...declared, ...builders]);

    const plugin = createdPlugin(node, scope, bound) ?? satisfyingPlugin(node, bound);
    if (plugin) {
      receivers.set(valueOf(plugin), GENERIC);
    }
    if (node.type === "CallExpression" && node.callee.type === "MemberExpression") {
      const builder = builderAt(stepOf(node.callee).receiver, scope, bound);
      const [used] = node.arguments;
      if (builder !== undefined) {
        found.set(node, builder === GENERIC);
      }
      if (builder !== undefined && used && stepOf(node.callee).name === "use") {
        receivers.set(valueOf(used), builder);
      }
    }
    for (const child of node.children) {
      visit(child, generics, scope);
    }
  };
  visit(program, new Set(), new Map());

  return found;
}

/** Where a sealed object first writes a field after a spread. */
export function overriddenField(sealed: Node, names: StepNames): number | undefined {
  return override(sealed, names, { at: undefined, spread: false }).at;
}

/** The function in `createCompanionPlugin<C>()(f)`. */
function createdPlugin(node: Node, names: StepNames, bound: Bindings): Node | undefined {
  if (node.type !== "CallExpression") return undefined;
  const created = heldBy(node.callee, names);

  return created?.type === "CallExpression" &&
    isImported(heldBy(created.callee, names), "createCompanionPlugin", bound, names)
    ? node.arguments[0]
    : undefined;
}

/**
 * The expression a name stands for, through each `const` that holds it. A name the scan does not
 * follow has none, and a name the file imports stands for itself.
 */
function heldBy(written: Node, names: StepNames): Node | undefined {
  const node = valueOf(written);
  const held = node.type === "Identifier" ? names.get(node.name) : node;
  if (held === undefined || held === node) return node;

  return typeof held === "string" ? undefined : heldBy(held, without(names, node));
}

/** The names without the one a node reads, so `const a = a` does not loop. */
function without(names: StepNames, read: Node): StepNames {
  return new Map([...names].filter(([name]) => read.type !== "Identifier" || name !== read.name));
}

/** The function in `f satisfies CompanionPlugin<C>`. */
function satisfyingPlugin(node: Node, bound: Bindings): Node | undefined {
  if (node.type !== "Other" || node.nodeType !== "TSSatisfiesExpression") return undefined;
  const [fn, type] = node.children;

  return type?.type === "TSTypeReference" && isImported(type.typeName, "CompanionPlugin", bound)
    ? fn
    : undefined;
}

/**
 * The builder a step is called on: {@link GENERIC}, {@link KNOWN}, or `undefined` for any other value.
 * A const's value is read with the names at the step, not with the ones where the const is declared.
 */
function builderAt(receiver: Node, names: StepNames, bound: Bindings): string | undefined {
  const written = valueOf(receiver);
  const node = variantOf(written)?.builder ?? written;
  if (node.type === "Identifier") {
    const held = names.get(node.name);
    if (typeof held === "string") return held === GENERIC || held === KNOWN ? held : undefined;

    return held && builderAt(held, without(names, node), bound);
  }
  if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") return undefined;
  const { name, receiver: before } = stepOf(node.callee);
  // What a finished companion's member returns is no builder.
  if (name === "build") return undefined;
  const isFirst = (variantOf(before)?.builder ?? before).type !== "CallExpression";

  return isFirst && startsChain(node.callee, names, bound)
    ? KNOWN
    : builderAt(before, names, bound);
}

/** Whether a callee is `Val.companion` or another entry point, under a name the file imports. */
function startsChain(callee: Node, names: StepNames, bound: Bindings): boolean {
  const root = rootPath(callee)?.[0];

  return (
    root !== undefined &&
    !names.has(root) &&
    (Bindings.importedName(bound, root) !== undefined || Bindings.hasNamespace(bound, root)) &&
    fromRoot(callee, bound) !== undefined
  );
}

/**
 * Whether an expression or a type name refers to the import `name`, directly or as `valof.name`
 * through a namespace import. `names` holds the values in scope, which can shadow the namespace.
 */
function isImported(
  written: Node | undefined,
  name: string,
  bound: Bindings,
  names: StepNames = new Map(),
): boolean {
  if (!written) return false;
  if (written.type === "Identifier") return Bindings.importedName(bound, written.name) === name;
  const [namespace, member] =
    written.type === "MemberExpression"
      ? [written.object, keyName(written.property, written.computed)]
      : written.type === "TSQualifiedName" && written.right.type === "Identifier"
        ? [written.left, written.right.name]
        : [];

  return (
    member === name &&
    namespace?.type === "Identifier" &&
    !names.has(namespace.name) &&
    Bindings.hasNamespace(bound, namespace.name)
  );
}

/** The names of the type parameters a function declares. */
function typeParameters(node: Node): string[] {
  return node.children
    .filter((one) => one.type === "Other" && one.nodeType === "TSTypeParameterDeclaration")
    .flatMap(({ children }) => children.map((parameter) => parameter.children[0]))
    .flatMap((name) => (name?.type === "Identifier" ? [name.name] : []));
}

/**
 * The parameters of a function that hold a builder: the first, where `received` says what the
 * function is passed, and each one typed `Val.CompanionBuilder<S>`.
 */
function buildersOf(
  node: Node,
  received: string | undefined,
  generics: ReadonlySet<string>,
  bound: Bindings,
): (readonly [string, string])[] {
  return paramsOf(node).flatMap((param, index) => {
    if (param.type !== "Identifier") return [];
    const type = param.children
      .flatMap((one) => (one.type === "TSTypeAnnotation" ? [one.typeAnnotation] : []))
      .map((one) => companionBuilder(one, bound))
      .find((one) => one !== undefined);
    if (type) return [[param.name, mentions(type, generics) ? GENERIC : KNOWN] as const];

    return received !== undefined && index === 0 ? [[param.name, received] as const] : [];
  });
}

/** Whether a type contains one of these names. */
function mentions(type: Node, names: ReadonlySet<string>): boolean {
  return (
    (type.type === "Identifier" && names.has(type.name)) ||
    type.children.some((child) => mentions(child, names))
  );
}

/** The `Val.CompanionBuilder<…>` a type is, alone or in an intersection. */
function companionBuilder(type: Node, bound: Bindings): Node | undefined {
  if (type.type === "TSIntersectionType") {
    return type.types.find((one) => companionBuilder(one, bound));
  }

  return type.type === "TSTypeReference" &&
    type.typeName.type === "TSQualifiedName" &&
    type.typeName.right.type === "Identifier" &&
    type.typeName.right.name === "CompanionBuilder" &&
    isImported(type.typeName.left, "Val", bound)
    ? type
    : undefined;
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
