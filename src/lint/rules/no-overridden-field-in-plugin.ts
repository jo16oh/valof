import { Val } from "../../lib/index.ts";
import type { Scan } from "../scan/index.ts";
import { Finding, Kind, Rule } from "./rule.ts";

/** A field a generic plugin replaces in what it seals. */
export type OverriddenFieldInPlugin = Val<"OverriddenFieldInPlugin", Record<never, never>, Rule>;
export const OverriddenFieldInPlugin = Val.companion<OverriddenFieldInPlugin>()
  .implCreate(() => ({
    kind: Kind.seal("no-overridden-field-in-plugin"),
    description: "a field written after a spread, in an object a generic plugin seals",
    warns: false,
    optIn: false,
  }))
  .implTrait(Rule, () => ({ run: (rule, scans) => findings(rule, scans) }))
  .build();

/**
 * Reports each object once, at the first field that replaces one. TypeScript types
 * `{ ...value, name: "" }` as `S["payload"] & { name: string }`, which is assignable to the payload
 * even where the Val declares `name` as a Val.
 */
function findings({ kind }: OverriddenFieldInPlugin, scans: readonly Scan[]): Finding[] {
  return scans.flatMap(({ file, overriddenFields }) =>
    overriddenFields.map((at) =>
      Finding.seal({
        kind,
        file,
        at,
        message:
          "a plugin that replaces a field skips the seal of a Val the field may hold; pass the payload as it is, and change the field in each companion's own steps",
      }),
    ),
  );
}
