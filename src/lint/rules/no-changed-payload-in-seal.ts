import { Val } from "../../lib/index.ts";
import type { Scan } from "../scan/index.ts";
import { Finding, Kind, Rule } from "./rule.ts";

/** Where to make the change instead. Both messages end a clause with it. */
const FIX =
  "before the seal, such as in an `.implAssoc` member, and let the seal reject a payload that still needs the change";

/** A payload that an `implSeal` changes, or may change, before it passes it to `seal`. */
export type ChangedPayloadInSeal = Val<"ChangedPayloadInSeal", Record<never, never>, Rule>;
export const ChangedPayloadInSeal = Val.companion<ChangedPayloadInSeal>()
  .implCreate(() => ({
    kind: Kind.seal("no-changed-payload-in-seal"),
    description:
      "a payload that the function passed to `.implSeal` changes, or may change, before sealing it",
    warns: true,
    optIn: false,
  }))
  .implTrait(Rule, () => ({ run: (rule, scans) => findings(rule, scans) }))
  .build();

/** Reports each value passed to `seal` once, at the change or at the first changed field. */
function findings({ kind }: ChangedPayloadInSeal, scans: readonly Scan[]): Finding[] {
  return scans.flatMap(({ file, changedPayloads }) =>
    changedPayloads.map(({ at, unread }) =>
      Finding.seal({
        kind,
        file,
        at,
        message: unread
          ? `a seal must not change its payload, and this function may; if it does, call it ${FIX}; if it does not, hold its result in a const and pass the const`
          : `a seal must not change its payload; change it ${FIX}`,
      }),
    ),
  );
}
