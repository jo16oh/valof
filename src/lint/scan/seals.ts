import { Val, type VariantOf } from "../../lib/index.ts";
import { keyName, Lines, type Node, type Position } from "../parse/ast.ts";
import { stepOf } from "./chains.ts";
import {
  eachSealed,
  either,
  LOCAL,
  PART,
  partsOf,
  RECEIVED,
  valueOf,
  type StepNames,
} from "./steps.ts";

/** The methods of a string or an array that return a changed value of the same type. */
const CHANGING_METHODS: ReadonlySet<string> = new Set([
  "trim",
  "trimStart",
  "trimEnd",
  "toLowerCase",
  "toUpperCase",
  "toLocaleLowerCase",
  "toLocaleUpperCase",
  "normalize",
  "replace",
  "replaceAll",
  "padStart",
  "padEnd",
  "slice",
  "substring",
  "filter",
  "sort",
  "toSorted",
  "reverse",
  "toReversed",
  "toSpliced",
  "with",
]);

/** The functions that build a Val out of a child: `Money.seal`, `Money.create`. */
const SEALING_FUNCTIONS: ReadonlySet<string> = new Set(["seal", "create", "of", "fromEntries"]);

/** The globals that have a function with one of those names, such as `Object.fromEntries`. */
const BUILT_INS: ReadonlySet<string> = new Set(["Object", "Array"]);

/** The operators that answer a question about their operands, rather than change one. */
const COMPARISONS: ReadonlySet<string> = new Set([
  "==",
  "!=",
  "===",
  "!==",
  "<",
  "<=",
  ">",
  ">=",
  "in",
  "instanceof",
]);

/**
 * A payload that an `implSeal` changes before it passes it to `seal`. `unread` is true where
 * the change is a call to a function the scan does not read, which may change nothing.
 */
export type ChangedPayload = Val<"ChangedPayload", { at: Position; unread: boolean }>;
export const ChangedPayload = Val.companion<ChangedPayload>().build();

/**
 * Each payload an `implSeal` changes before it passes it to `seal`. `skipped` holds the steps
 * another rule reads.
 */
export function changedPayloads(
  program: Node,
  skipped: ReadonlySet<Node>,
  lines: Lines,
): ChangedPayload[] {
  const found = new Map<number, Change>();
  const visit = (node: Node): void => {
    if (isImplSeal(node) && !skipped.has(node)) {
      eachSealed(node, (sealed, names) => {
        const change = changeIn(sealed, names, "every");
        if (change) {
          found.set(change.start, change);
        }
      });
    }
    for (const child of node.children) {
      visit(child);
    }
  };
  visit(program);

  return [...found.values()].map(({ start, unread }) =>
    ChangedPayload.seal({ at: Lines.at(lines, start), unread }),
  );
}

/** A change, before its offset is turned into a position. */
type Change = Val<"Change", { start: number; unread: boolean }>;
const Change = Val.companion<Change>().build();

function isImplSeal(node: Node): boolean {
  return (
    node.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    stepOf(node.callee).name === "implSeal"
  );
}

/**
 * Where a value differs, or may differ, from what the step received. `calls`
 * selects which calls count as a change when the scan does not read the function: every call, only
 * those that build no child's Val, or none.
 */
function changeIn(
  written: Node,
  names: StepNames,
  calls: "every" | "unsealed" | "none",
): Change | undefined {
  const { node, scope, held } = followed(written, names);
  // A const that holds the result of a call is how the author says that the call changes nothing.
  const counted = held ? "none" : calls;
  if (partsOf(node)) return writeOver(node, scope, { at: undefined, spread: false }).at;
  if (node.type === "SpreadElement") return changeIn(node.argument, scope, counted);
  if (node.type === "CallExpression") {
    if (isChange(node, scope)) return Change.seal({ start: node.start, unread: false });

    return counted === "every" || (counted === "unsealed" && !buildsVal(node))
      ? Change.seal({ start: node.start, unread: true })
      : undefined;
  }
  if (node.type === "BinaryExpression")
    return isReceived(node, scope) ? Change.seal({ start: node.start, unread: false }) : undefined;
  if (node.type === "LogicalExpression") return firstChange(node.children, scope, counted);
  if (node.type !== "Other") return undefined;

  const [, second, third] = node.children;
  switch (node.nodeType) {
    case "ConditionalExpression":
      return firstChange([second, third], scope, counted);
    case "ArrayExpression":
      return firstChange(node.children, scope, "unsealed");
    default:
      return undefined;
  }
}

function firstChange(
  values: readonly (Node | undefined)[],
  names: StepNames,
  calls: "every" | "unsealed" | "none",
): Change | undefined {
  for (const value of values) {
    const change = value && changeIn(value, names, calls);
    if (change) return change;
  }
  return undefined;
}

/** Whether a call is `v.trim()` or `Math.round(v)`, where `v` is the received value or part of it. */
function isChange(node: VariantOf<Node, "CallExpression">, names: StepNames): boolean {
  if (node.callee.type !== "MemberExpression") return false;

  const { object, property, computed } = node.callee;
  if (object.type === "Identifier" && object.name === "Math")
    return node.arguments.some((argument) => isReceived(argument, names));

  const method = keyName(property, computed) ?? "";

  return CHANGING_METHODS.has(method) && !isCopy(node) && isReceived(object, names);
}

/** Whether a call is `v.slice()`, which only copies. */
function isCopy(node: VariantOf<Node, "CallExpression">): boolean {
  return (
    node.callee.type === "MemberExpression" &&
    keyName(node.callee.property, node.callee.computed) === "slice" &&
    node.arguments.length === 0
  );
}

/** Whether a value builds a Val out of a child anywhere inside it, as in `raw.items.map(Item.seal)`. */
function buildsVal(node: Node): boolean {
  if (node.type === "MemberExpression") {
    const { object, property, computed } = node;
    const builtIn = object.type === "Identifier" && BUILT_INS.has(object.name);
    if (!builtIn && SEALING_FUNCTIONS.has(keyName(property, computed) ?? "")) return true;
  }

  return node.children.some(buildsVal);
}

/** Whether a value is the received one, part of it, a copy of it, or a change of one of these. */
function isReceived(written: Node, names: StepNames): boolean {
  const { node, scope } = followed(written, names);
  if (node.type === "Identifier") {
    const mark = scope.get(node.name);
    return mark === RECEIVED || mark === PART;
  }
  if (node.type === "MemberExpression") return isReceived(node.object, scope);
  if (node.type === "CallExpression")
    return isChange(node, scope) || (isCopy(node) && isReceived(node.callee, scope));
  if (node.type === "BinaryExpression")
    return (
      !COMPARISONS.has(node.operator) && node.children.some((operand) => isReceived(operand, scope))
    );

  const [first, second, third] = node.children;
  // The left side of `&&` is a condition.
  if (node.type === "LogicalExpression")
    return [node.operator === "&&" ? undefined : first, second].some(
      (side) => side !== undefined && isReceived(side, scope),
    );
  if (node.type === "Other" && node.nodeType === "ConditionalExpression")
    return [second, third].some((side) => side !== undefined && isReceived(side, scope));

  // A copy: `[...v]`, `{ ...v }`.
  return (
    (node.type === "ObjectExpression" ||
      (node.type === "Other" && node.nodeType === "ArrayExpression")) &&
    first?.type === "SpreadElement" &&
    second === undefined &&
    isReceived(first.argument, scope)
  );
}

/**
 * Reads one part of an object after the parts before it. `at` is the first changed field. Spreading
 * the whole received value writes its fields back, so it clears `at`. `spread` says whether it has been spread.
 */
function writeOver(
  written: Node,
  names: StepNames,
  before: { at: Change | undefined; spread: boolean },
): { at: Change | undefined; spread: boolean } {
  const { node, scope, held } = followed(written, names);
  const parts = partsOf(node);
  if (parts) return parts.reduce((state, part) => writeOver(part, scope, state), before);
  if (node.type === "Property")
    return { ...before, at: before.at ?? fieldChange(node, scope, before.spread) };
  if (node.type === "SpreadElement") return writeOver(node.argument, scope, before);
  if (node.type === "Identifier" && scope.get(node.name) === RECEIVED)
    return { at: undefined, spread: true };
  if (node.type === "LogicalExpression") {
    const [first, second] = node.children;
    if (!first || !second) return before;
    // `short && { … }` adds its right side or nothing.
    const left = node.operator === "&&" ? before : writeOver(first, scope, before);

    return either(left, writeOver(second, scope, before));
  }
  if (node.type === "CallExpression" && !isReceived(node, scope))
    return { ...before, at: before.at ?? changeIn(node, scope, held ? "none" : "unsealed") };

  if (node.type === "Other") {
    const [, second, third] = node.children;
    if (second && node.nodeType === "ConditionalExpression")
      return either(writeOver(second, scope, before), writeOver(third ?? second, scope, before));
  }

  return { ...before, spread: before.spread || isReceived(node, scope) };
}

/** The change in a field, positioned at the field. `spread` says whether it replaces a received field. */
function fieldChange(
  field: VariantOf<Node, "Property">,
  names: StepNames,
  spread: boolean,
): Change | undefined {
  const { start, value } = field;
  if (spread && isIndependent(value, names)) return Change.seal({ start, unread: false });

  const change = changeIn(value, names, "unsealed");
  return change && Change.seal({ start, unread: change.unread });
}

/**
 * Whether a value uses nothing the step declares or receives: `""`, `crypto.randomUUID()`. Written
 * over a received field, it replaces the field.
 */
function isIndependent(written: Node, names: StepNames): boolean {
  return followed(written, names).node.type === "Literal" || !usesLocal(written, names);
}

function usesLocal(node: Node, names: StepNames): boolean {
  if (node.type === "Identifier") return names.has(node.name);
  if (node.type === "MemberExpression" && !node.computed) return usesLocal(node.object, names);

  return node.children.some((child) => usesLocal(child, names));
}

/** The value a const holds, or the value itself, with the names to read it under. */
function followed(
  written: Node,
  names: StepNames,
): { node: Node; scope: StepNames; held: boolean } {
  const node = valueOf(written);
  const value = node.type === "Identifier" ? names.get(node.name) : undefined;
  if (node.type !== "Identifier" || value === undefined || typeof value === "string")
    return { node, scope: names, held: false };

  // The const's own name is not followed again, so `const a = a.trim()` does not loop.
  return { ...followed(value, new Map(names).set(node.name, LOCAL)), held: true };
}
