import { Val, type Private } from "../../lib/index.ts";
import { Exports, type CompanionSite, type Scan } from "../scan/index.ts";
import { Kind, Finding, Rule } from "./rule.ts";

/** A `Val.of<X>(…)` for a type that has a companion of its own. */
export type BypassedCompanion = Val<"BypassedCompanion", Record<never, never>, Rule>;
export const BypassedCompanion = Val.companion<BypassedCompanion>()
  .option<Private<"seal">>()
  .implCreate(() => ({
    kind: Kind.seal("no-bypassed-companion"),
    description: "a `Val.of` for a type whose companion is how it is built",
    // The seal it skips is what keeps the Val's invariants, so the Val can be broken.
    warns: false,
    optIn: false,
  }))
  .implTrait(Rule, () => ({ run: findings }))
  .build();

/** What the companion offers instead, or what it does not. */
function instead(site: CompanionSite, type: string, variant: string | null): string {
  // An enum's companion holds one frame per variant.
  if (site.of === "Enum") return `bypasses ${type}.${variant}.seal, the constructor for it`;
  if (site.seals) return `bypasses ${type}.seal, which checks the payload`;
  return `bypasses ${type}.seal, the constructor for it`;
}

/**
 * Reports every `Val.of<X>(…)` where a companion for `X` is in the scanned files, reached through a
 * renamed import, a namespace import or a re-export too. A `Val.of` with no type argument is left
 * to the no-inferred-val-of rule.
 */
function findings({ kind }: BypassedCompanion, scans: readonly Scan[]): Finding[] {
  const exports = Exports.from(scans);
  const companions = new Map<string, CompanionSite>();
  for (const { sites } of scans) {
    for (const site of sites) {
      if (!companions.has(Exports.identify(exports, site.typeRef))) {
        companions.set(Exports.identify(exports, site.typeRef), site);
      }
    }
  }

  const found: Finding[] = [];
  for (const { file, lifts } of scans) {
    for (const { typeName, typeRef, variant, at } of lifts) {
      // A lift naming no type is the no-inferred-val-of rule's finding. Which companion it goes
      // around, if any, is not written anywhere here.
      if (typeName === null || typeRef === null) continue;
      const site = companions.get(Exports.identify(exports, typeRef));
      if (!site) continue;
      // `Val.of` builds one Val, and the enum's union is not one: the type error says so.
      if (site.of === "Enum" && variant === null) continue;
      const written = variant === null ? typeName : `VariantOf<${typeName}, "${variant}">`;
      found.push(
        Finding.seal({
          kind,
          file,
          at,
          message: `Val.of<${written}> ${instead(site, site.typeRef.name, variant)}`,
        }),
      );
    }
  }
  return found;
}
