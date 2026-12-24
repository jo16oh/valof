import { Val } from "../../lib/index.ts";
import { Names } from "../scan/bindings.ts";
import {
  ImportMap,
  Exports,
  KeySets,
  Keys,
  TraitImplementation,
  type DeclaredTrait,
  type Holder,
  type Scan,
  type SymbolRef,
} from "../scan/index.ts";
import { Kind, Finding, Rule } from "./rule.ts";

/** A companion member that nothing in the scanned files reads. */
export type UnusedMember = Val<"UnusedMember", Record<never, never>, Rule>;
export const UnusedMember = Val.companion<UnusedMember>()
  .implCreate(() => ({
    kind: Kind.seal("no-unused-member"),
    description: "members registered with `.impl`, `.implTrait` or `.implAssoc` that nothing reads",
    // A member nothing reads is dead weight, and the code around it works.
    warns: true,
    optIn: false,
  }))
  .implTrait(Rule, () => ({ run: findings }))
  .build();

/**
 * Reports a member registered with `.impl`, `.implTrait` or `.implAssoc` that nothing reads.
 *
 * A declaration is kept per site, since two modules may each declare a `User`, and a read is keyed
 * by name alone, so it counts for both. A read is followed by name across files, through a plain,
 * renamed or namespace import and an `export { X as Y }` rename.
 *
 * Where it is wrong:
 * - An enum companion renamed on export loses its variants' reads, which are keyed by the dotted
 *   name `Shape.Circle`, so their members are reported although they are used.
 * - A read that spells no name, `User[method]` or one through a default export, is not seen, so
 *   the member is reported although it is used.
 * - A step's function that passes its whole parameter on, or collects the rest of it, reads members that
 *   are not seen, so they are reported although they are used.
 * - A spread whose value is not a local const object contributes no keys, so those members are
 *   never reported.
 */
function findings({ kind }: UnusedMember, scans: readonly Scan[]): Finding[] {
  const exports = Exports.from(scans);
  /** `export { User as Public }`: the name outside -> the name at the declaration. */
  const exportedAs = new Map<string, string>();
  for (const scan of scans) {
    for (const [outside, inside] of Names.entries(scan.exportedAs)) {
      exportedAs.set(outside, inside);
    }
  }

  /** Walks `export { A as B }` back to the declared name, tolerating a chain of them. */
  const declaredName = (name: string): string => {
    const seen = new Set<string>();
    let current = name;
    while (!seen.has(current)) {
      seen.add(current);
      const inside = exportedAs.get(current);
      if (inside === undefined || inside === current) break;
      current = inside;
    }
    return current;
  };

  /**
   * Every read, as the name it was declared under. Resolved after every file is scanned, because
   * the module that renames a companion on the way out may be scanned after the one reading it.
   */
  const read = new Map<string, Set<string>>();
  const note = (name: string, key: string): void => {
    const under = declaredName(name);
    let keys = read.get(under);
    if (!keys) {
      read.set(under, (keys = new Set()));
    }
    keys.add(key);
  };
  for (const scan of scans) {
    for (const [local, keys] of KeySets.entries(scan.reads)) {
      const name = ImportMap.nameOf(scan.imported, local);
      for (const key of Keys.keys(keys)) {
        note(name, key);
      }
    }
    // Already named as the exporting module names them, so this file's aliases do not apply.
    for (const [name, keys] of KeySets.entries(scan.namespaceReads)) {
      for (const key of Keys.keys(keys)) {
        note(name, key);
      }
    }
  }

  const keyOf = ({ val, variant }: Pick<Holder, "val" | "variant">, trait: SymbolRef): string =>
    [Exports.identify(exports, val), variant ?? "", Exports.identify(exports, trait)].join("\0");
  const implementations = new Map<string, TraitImplementation>();
  for (const scan of scans) {
    for (const implementation of scan.traitImplementations) {
      implementations.set(keyOf(implementation, implementation.trait), implementation);
    }
  }
  const unwritten = (declared: TraitImplementation): boolean =>
    !implementations.has(keyOf(declared, declared.trait));
  // A variant can implement a trait its enum declares, and need not, so only a read through the
  // variant shows that a plugin did.
  const onVariants = scans.flatMap(enumTraitsOnVariants).filter(unwritten);
  // `build` rejects a companion that leaves a declared trait unimplemented, so a plugin implements
  // each one left here. The scan does not read which members the plugin overrides.
  const byPlugin = scans.flatMap(declaredTraits).filter(unwritten);
  for (const implementation of byPlugin) {
    implementations.set(keyOf(implementation, implementation.trait), implementation);
  }
  /** The implementations a box may dispatch to. */
  const selected = (holders: readonly Holder[], trait: SymbolRef): TraitImplementation[] =>
    holders.flatMap((holder) => implementations.get(keyOf(holder, trait)) ?? []);
  /** A read off a box counts for the override, or for the trait's default where there is none. */
  const noteDispatched = (implementation: TraitImplementation, member: string): void => {
    const overridden = implementation.overrides.some((one) => one.member === member);
    note(overridden ? ownerOf(implementation) : implementation.trait.name, member);
  };

  // A dyn read dispatches through the Val's selected implementation.
  for (const scan of scans) {
    for (const { trait, holders, member } of scan.dynReads) {
      const found = selected(holders, trait);
      if (found.length === 0) {
        note(trait.name, member);
      }
      for (const implementation of found) {
        noteDispatched(implementation, member);
      }
    }
  }

  // A box that escaped is read off names the walk does not follow, so a key read anywhere may be
  // read off it. It holds the Val its first argument references, or any Val implementing the
  // trait when that references none.
  const anywhere = new Set<string>();
  for (const scan of scans) {
    for (const keys of [...KeySets.values(scan.reads), ...KeySets.values(scan.namespaceReads)]) {
      for (const key of Keys.keys(keys)) {
        anywhere.add(key);
      }
    }
  }
  for (const scan of scans) {
    for (const { trait, holders } of scan.escapedDyns) {
      const named = selected(holders, trait);
      const implementing = [...implementations.values()].filter(
        (one) => Exports.identify(exports, one.trait) === Exports.identify(exports, trait),
      );
      for (const implementation of named.length > 0 ? named : implementing) {
        for (const key of anywhere) {
          noteDispatched(implementation, key);
        }
      }
    }
  }

  // A Val reads a trait's default unless that Val supplied the same key to implTrait.  Unknown
  // object expressions are intentionally conservative: they might override any key, so they
  // keep every default alive rather than issuing a false positive.
  for (const implementation of [
    ...scans.flatMap((scan) => scan.traitImplementations),
    ...byPlugin,
    ...onVariants,
  ]) {
    const used = read.get(ownerOf(implementation));
    if (!used) continue;
    const traitReads = read.get(implementation.trait.name) ?? new Set<string>();
    for (const key of used) {
      if (!implementation.overrides.some((override) => override.member === key)) {
        traitReads.add(key);
      }
    }
    read.set(implementation.trait.name, traitReads);
  }

  /** The variants each enum declared, where its declaration settled them. */
  const variants = new Map<string, ReadonlySet<string>>();
  for (const { enumAliases } of scans) {
    for (const { ref, variants: declared } of enumAliases) {
      if (declared) {
        variants.set(Exports.identify(exports, ref), new Set(declared));
      }
    }
  }

  return scans.flatMap(({ file, members, sites }) => {
    /**
     * An enum's `.impl` rejects a member under a variant's name, so that one is not a member. A
     * trait override under that name is dropped with it.
     */
    const taken = new Map<string, ReadonlySet<string>>();
    for (const site of sites) {
      const declared = variants.get(Exports.identify(exports, site.typeRef));
      if (site.name !== null && declared) {
        taken.set(site.name, declared);
      }
    }
    return members
      .filter(({ companion, member }) => !taken.get(companion)?.has(member))
      .filter(({ companion, member }) => !read.get(companion)?.has(member))
      .map(({ companion, member, at }) =>
        Finding.seal({
          kind,
          file,
          at,
          message: `${companion}.${member} is never read`,
        }),
      );
  });
}

/** The name a member is declared and read under: `User`, or `Shape.Circle` for a variant's. */
function ownerOf({ val, variant }: Pick<Holder, "val" | "variant">): string {
  return variant === null ? val.name : `${val.name}.${variant}`;
}

/** Each trait that `build` requires a file's companions to implement, with no member overridden. */
function declaredTraits({ aliases, enumAliases }: Scan): TraitImplementation[] {
  return [
    ...[...aliases, ...enumAliases].flatMap(({ ref, traits }) => defaults(ref, null, traits)),
    ...enumAliases.flatMap(({ ref, variantTraits }) =>
      variantTraits.flatMap(({ variant, traits }) => defaults(ref, variant, traits)),
    ),
  ];
}

/** Each trait a file's enums declare, as each variant would implement it. */
function enumTraitsOnVariants({ enumAliases }: Scan): TraitImplementation[] {
  return enumAliases.flatMap(({ ref, traits, variants }) =>
    (variants ?? []).flatMap((variant) => defaults(ref, variant, traits)),
  );
}

/** An implementation of each trait that keeps every default. */
function defaults(
  val: SymbolRef,
  variant: string | null,
  traits: readonly DeclaredTrait[],
): TraitImplementation[] {
  return traits.map(({ ref: trait }) =>
    TraitImplementation.seal({ val, variant, trait, overrides: [] }),
  );
}
