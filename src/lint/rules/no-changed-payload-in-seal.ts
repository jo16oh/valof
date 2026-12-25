import { Val } from "../../lib/index.ts";
import type { Scan } from "../scan/index.ts";
import { Finding, Kind, Rule } from "./rule.ts";

/**
 * A changed payload passed to `seal`: in an `implSeal`, any value but the one it receives, and in a
 * generic plugin, a value with a field replaced.
 */
export type ChangedPayloadInSeal = Val<"ChangedPayloadInSeal", Record<never, never>, Rule>;
export const ChangedPayloadInSeal = Val.companion<ChangedPayloadInSeal>()
  .implCreate(() => ({
    kind: Kind.seal("no-changed-payload-in-seal"),
    description:
      "a value passed to `seal` in `.implSeal`, other than the one its function receives, or a field a generic plugin replaces in what it seals",
    warns: false,
    optIn: false,
  }))
  .implTrait(Rule, () => ({ run: (rule, scans) => findings(rule, scans) }))
  .build();

/**
 * Reports each object once, at the first field that a plugin replaces. TypeScript types
 * `{ ...value, name: "" }` as `S["payload"] & { name: string }`, which is assignable to the payload
 * even where the Val declares `name` as a Val.
 */
function findings({ kind }: ChangedPayloadInSeal, scans: readonly Scan[]): Finding[] {
  return scans.flatMap(({ file, changedPayloads }) =>
    changedPayloads.map(({ at, replacesField }) =>
      Finding.seal({
        kind,
        file,
        at,
        message: replacesField
          ? "a plugin that replaces a field skips the seal of a Val the field may hold; pass the payload as it is, and change the field in each companion's own steps"
          : "a seal must pass the value it receives to the default `seal`, as in `(value, seal) => seal(value)`; build any other payload before calling the seal, in an `.implAssoc` member or `.implCreate`",
      }),
    ),
  );
}
