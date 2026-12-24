import { Val } from "../../lib/index.ts";
import type { Scan } from "../scan/index.ts";
import { Finding, Kind, Rule } from "./rule.ts";

/** A value that an `implSeal` passes to `seal` in place of the one it receives. */
export type ChangedPayloadInSeal = Val<"ChangedPayloadInSeal", Record<never, never>, Rule>;
export const ChangedPayloadInSeal = Val.companion<ChangedPayloadInSeal>()
  .implCreate(() => ({
    kind: Kind.seal("no-changed-payload-in-seal"),
    description:
      "a value passed to `seal` in `.implSeal`, other than the one its function receives",
    warns: true,
    optIn: false,
  }))
  .implTrait(Rule, () => ({ run: (rule, scans) => findings(rule, scans) }))
  .build();

function findings({ kind }: ChangedPayloadInSeal, scans: readonly Scan[]): Finding[] {
  return scans.flatMap(({ file, changedPayloads }) =>
    changedPayloads.map((at) =>
      Finding.seal({
        kind,
        file,
        at,
        message:
          "a seal must pass the value it receives to the default `seal`, as in `(value, seal) => seal(value)`; build any other payload before calling the seal, in an `.implAssoc` member or `.implCreate`",
      }),
    ),
  );
}
