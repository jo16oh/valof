import { Val, type Private } from "../../lib/index.ts";
import type { Position } from "../parse/ast.ts";
import { Exports, type Scan, type Shape } from "../scan/index.ts";
import type { FilePath } from "../shared/files.ts";
import type { DataTypeSettings } from "../shared/options.ts";
import { Finding, Kind, Rule } from "./rule.ts";

/** What each shape says, and the setting that has to ask for it. */
const SAID: Readonly<
  Record<Shape["_tag"], { setting?: "constraints" | "extraction"; say: (name: string) => string }>
> = {
  Data: {
    say: (name) =>
      `${name} declares a data type outside Valof; model it as a Val, an Enum or a Trait`,
  },
  Interface: {
    say: (name) =>
      `${name} declares a data type outside Valof; model it as a Val, an Enum or a Trait`,
  },
  Primitive: {
    say: (name) =>
      `${name} names a primitive type outside Valof; make it a Val, or Payload<…> for a payload`,
  },
  Constraint: {
    setting: "constraints",
    say: () => "this constraint declares a data shape; write a Trait or an Enum",
  },
  Extraction: {
    setting: "extraction",
    say: (name) => `${name} takes its type out of a value; declare a Val instead`,
  },
};

/**
 * An exported data type outside Valof: an object type, an array, a tuple, a primitive, a utility type
 * or an interface, declared with `type` or `interface`. `Payload<…>` names a type for a payload,
 * which may then appear in a Valof type, in the first type argument of `CompanionPlugin.create` or
 * `CompanionBuilderState`, as the type of `val` or `readPayload` in an intersection with
 * `CompanionBuilderState`, and in the function passed to `implSeal` or `implCreate`.
 *
 * An object nested in a payload passes, because TypeScript has anonymous object types.
 *
 * A data type in the signature of a function type passes, as one in the signature of a function does.
 *
 * A type that stays in its file passes, even where an exported signature references it. A class
 * passes too, because the syntax does not show whether it holds state or only data.
 *
 * Off unless enabled, because it enforces a way of modelling and reports nothing broken.
 */
export type DataTypeOutsideValof = Val<
  "DataTypeOutsideValof",
  {
    constraints: boolean;
    extraction: boolean;
  },
  Rule
>;
export const DataTypeOutsideValof = Val.companion<DataTypeOutsideValof>()
  .option<Private<"seal">>()
  .implCreate(({ constraints, extraction }: DataTypeSettings) => ({
    kind: Kind.seal("no-data-type-outside-valof"),
    description: "an exported data type declared outside Valof, off by default",
    warns: false,
    optIn: true,
    constraints,
    extraction,
  }))
  .implTrait(Rule, () => ({ run: (rule, scans) => findings(rule, scans) }))
  .build();

function findings(rule: DataTypeOutsideValof, scans: readonly Scan[]): Finding[] {
  const { kind } = rule;
  const exports = new Exports(scans);
  const payloads = new Set(
    scans.flatMap(({ models }) => models.payloadAliases.map(({ key }) => key)),
  );
  const at = (file: FilePath, { at }: { at: Position }, message: string): Finding =>
    Finding.seal({ kind, file, at, message });
  return scans.flatMap(({ file, models }) => [
    ...models.models
      .filter(({ shape }) => {
        const { setting } = SAID[shape._tag];
        return setting === undefined || rule[setting];
      })
      .map((one) => at(file, one, SAID[one.shape._tag].say(one.name))),
    ...models.outside
      .filter(({ ref }) => payloads.has(exports.identify(ref)))
      .map((one) =>
        at(
          file,
          one,
          `${one.name} is a payload type; use it in a Valof type, or in the function passed to implSeal or implCreate`,
        ),
      ),
  ]);
}
