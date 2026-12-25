import type { Node } from "../parse/ast.ts";
import type { Bindings } from "./bindings.ts";
import { stepOf } from "./chains.ts";
import { overriddenField, builderSteps } from "./plugins.ts";
import { eachSealed, isReceived } from "./steps.ts";

/**
 * Where a step seals a changed payload: a field that a generic plugin replaces, in any of its steps,
 * or a value that an `implSeal` passes in place of the one it receives. A value that is both is
 * listed once, at the field.
 */
export function changedPayloads(
  program: Node,
  bound: Bindings,
): { start: number; replacesField: boolean }[] {
  const steps = builderSteps(program, bound);
  // Keyed by position, because two calls can seal one object held in a const.
  const found = new Map<number, boolean>();
  const visit = (node: Node): void => {
    const inPlugin = steps.get(node) === true;
    const custom = steps.has(node) && isImplSeal(node);
    if (inPlugin || custom) {
      eachSealed(node, (sealed, names) => {
        const field = inPlugin ? overriddenField(sealed, names) : undefined;
        if (field !== undefined) {
          found.set(field, true);
        } else if (custom && !isReceived(sealed, names)) {
          found.set(sealed.start, false);
        }
      });
    }
    for (const child of node.children) {
      visit(child);
    }
  };
  visit(program);

  return [...found].map(([start, replacesField]) => ({ start, replacesField }));
}

function isImplSeal(node: Node): boolean {
  return (
    node.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    stepOf(node.callee).name === "implSeal"
  );
}
