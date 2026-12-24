import type { Node } from "../parse/ast.ts";
import { stepOf } from "./chains.ts";
import { eachSealed, isReceived } from "./steps.ts";

/** Where each `implSeal` passes `seal` something other than the value it receives. */
export function changedPayloads(program: Node): number[] {
  const found: number[] = [];
  const visit = (node: Node): void => {
    if (isImplSeal(node)) {
      eachSealed(node, (sealed, names) => {
        if (!isReceived(sealed, names)) {
          found.push(sealed.start);
        }
      });
    }
    for (const child of node.children) {
      visit(child);
    }
  };
  visit(program);

  return found;
}

function isImplSeal(node: Node): boolean {
  return (
    node.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    stepOf(node.callee).name === "implSeal"
  );
}
