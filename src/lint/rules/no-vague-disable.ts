import { Val, type Private } from "../../lib/index.ts";
import type { Directive, Scan } from "../scan/index.ts";
import { Kind, Finding, Rule } from "./rule.ts";

/**
 * A directive that leaves out what it needs: the rules it silences, or the scope it applies to.
 *
 * Naming no rule on a line silences every one there, ones written after it included, so what it
 * hides grows without anyone deciding to. Over a whole file it silences nothing at all, since a
 * whole file is turned off by saying so: `valof-lint-disable-all-whole-file`.
 */
export type VagueDisable = Val<"VagueDisable", Record<never, never>, Rule>;
export const VagueDisable = Val.companion<VagueDisable>()
  .option<Private<"seal">>()
  .implCreate(() => ({
    kind: Kind.seal("no-vague-disable"),
    description: "a disable comment leaving out the rules it silences, or its scope",
    warns: false,
    optIn: false,
  }))
  .implTrait(Rule, () => ({ run: findings }))
  .build();

/** What the directive left out, or `undefined` when it left out nothing. */
function missing({ spelling, kinds }: Directive): string | undefined {
  if (spelling === "valof-lint-disable")
    return "names no scope; write valof-lint-disable-next-line or valof-lint-disable-whole-file";
  // The `-all` arm cannot be observed: that directive silences its own file, this finding with
  // it. It stands so the rule says what it means, rather than leaning on being silenced.
  if (spelling === "valof-lint-disable-all-whole-file" || kinds.length > 0) return undefined;
  const every =
    spelling === "valof-lint-disable-whole-file"
      ? ", or valof-lint-disable-all-whole-file for every one"
      : "";
  return `names no rule; name the ones it silences${every}`;
}

/**
 * Reports every directive that left something out. A line directive keeps silencing what it
 * silences, so this rule's finding is not buried under the findings the directive holds back.
 */
function findings({ kind }: VagueDisable, scans: readonly Scan[]): Finding[] {
  return scans.flatMap(({ file, directives }) =>
    directives.flatMap((written) => {
      const left = missing(written);
      if (!left) return [];
      return [
        Finding.seal({
          kind,
          file,
          at: written.at,
          message: `${written.spelling} ${left}`,
        }),
      ];
    }),
  );
}
