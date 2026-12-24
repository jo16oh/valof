import { keyName, paramsOf, unparenthesized, type Node } from "../parse/ast.ts";

/** The value `implSeal` passes to its function. */
const RECEIVED = "received";

/** A name whose value the scan does not follow. */
const LOCAL = "local";

/** The default seal, which `implSeal` passes after the value. */
const SEAL = "seal";

/** The expressions that leave a value as it is, and only change its type. */
const TYPE_ONLY: ReadonlySet<string> = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
]);

/** What each local name of a step stands for: one of the marks above, or a const's value. */
export type StepNames = ReadonlyMap<string, Node | string>;

/** Calls `each` with every value an `implSeal` passes to the default seal, and the names in scope there. */
export function eachSealed(step: Node, each: (sealed: Node, names: StepNames) => void): void {
  if (step.type !== "CallExpression") return;
  const fn = unparenthesized(step.arguments[0]);
  const names = suppliedNames(fn);
  if (!fn || names.size === 0) return;

  for (const child of fn.children) {
    inStep(child, names, each);
  }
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

/** The local names of an `implSeal`'s function, each with what it stands for. */
function suppliedNames(fn: Node | undefined): StepNames {
  const [value, seal] = paramsOf(fn);
  if (!value || seal?.type !== "Identifier") return new Map();

  return new Map([
    ...boundNames(value).map(
      (name) => [name, value.type === "Identifier" ? RECEIVED : LOCAL] as const,
    ),
    [seal.name, SEAL],
  ]);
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

/** Calls `each` with every value passed to the default seal. */
function inStep(
  node: Node,
  names: StepNames,
  each: (sealed: Node, names: StepNames) => void,
): void {
  const scope = scopeOf(node, names);
  if (node.type === "CallExpression" && isSeal(node.callee, scope)) {
    const sealed = node.arguments.at(-1);
    if (sealed) {
      each(sealed, scope);
    }
  }
  for (const child of node.children) {
    inStep(child, scope, each);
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
      shadow(scope, declarator.id);
      if (one.kind === "const" && declarator.init) {
        bind(scope, declarator.id, declarator.init);
      }
    }
  }
  return scope;
}

/** Records what a const stands for: the received value, the default seal, or the value it holds. */
function bind(scope: Map<string, Node | string>, id: Node, init: Node): void {
  if (id.type !== "Identifier") return;

  scope.set(id.name, isReceived(init, scope) ? RECEIVED : isSeal(init, scope) ? SEAL : init);
}

/** Makes every name a pattern binds stand for a value the scan does not follow. */
function shadow(scope: Map<string, Node | string>, pattern: Node): void {
  for (const name of boundNames(pattern)) {
    scope.set(name, LOCAL);
  }
}

/** Whether a call goes to the default seal: `seal`, or `seal.nocopy`. */
function isSeal(written: Node, names: StepNames): boolean {
  const callee = unparenthesized(written) ?? written;
  if (callee.type === "Identifier") return names.get(callee.name) === SEAL;

  return (
    callee.type === "MemberExpression" &&
    keyName(callee.property, callee.computed) === "nocopy" &&
    isSeal(callee.object, names)
  );
}
