import type { Enum, EnumCompanion } from "../../lib/enum.ts";
import { Val } from "../../lib/index.ts";
import type { Companion, Reserved } from "../../lib/val.ts";
import {
  defaultExport,
  keyName,
  Lines,
  typeParams,
  unparenthesized,
  type Node,
  type Position,
} from "../parse/ast.ts";
import type { Parser } from "../parse/parser.ts";
import { FilePath } from "../shared/files.ts";
import {
  Aliases,
  type Alias,
  type BrandClaim,
  type EnumAlias,
  type ReAlias,
  type ReadonlyWritten,
  type TraitAlias,
} from "./aliases.ts";
import { Bindings, ImportBinding, ImportMap, Names, SymbolRef } from "./bindings.ts";
import {
  CompanionSite,
  chainRoot,
  fromRecord,
  fromRoot,
  stepOf,
  variantOf,
  typeReference,
  Lift,
} from "./chains.ts";
import { directives, type Directive } from "./directives.ts";
import { models, type Models } from "./models.ts";
import type { Modules } from "./modules.ts";

// The pieces a `Scan` is made of, for the rules to read off it.
export { ImportMap } from "./bindings.ts";

export type { ImportBinding, SymbolRef } from "./bindings.ts";

export type {
  Alias,
  BrandClaim,
  DeclaredTrait,
  EnumAlias,
  ReAlias,
  ReadonlyWritten,
  TraitAlias,
} from "./aliases.ts";

export type { CompanionSite, Lift } from "./chains.ts";

export { Directive, DirectiveMap } from "./directives.ts";

export { Exports } from "./exports.ts";
export type { Model, Models, Shape, TypeUse } from "./models.ts";

/** The names every `.impl` rejects. The type reports one, so it is not a member to report. */
const RESERVED = reserved(["patch", "seal", "create", "dyn"]);

/** The names a record's companion carries, which its `.impl` and `.implAssoc` reject as well. */
const RECORD_NAMES: ReadonlySet<string> = new Set([
  "fromEntries",
  "set",
  "delete",
  "has",
  "keys",
  "values",
  "entries",
] satisfies (keyof Companion<SampleRecord, Record<never, never>>)[]);

/** The steps that take the members, and which argument holds their function. */
const MEMBER_STEPS: ReadonlyMap<string, number> = new Map([
  ["impl", 0],
  ["implTrait", 1],
  ["implAssoc", 0],
]);

/** What a function body may declare: each is state the members share. */
const DECLARATIONS: ReadonlySet<string> = new Set([
  "VariableDeclaration",
  "FunctionDeclaration",
  "ClassDeclaration",
]);

/** A member `.impl(() => ({…}))` registered, under the local name of its companion. */
export type Member = Val<"Member", { at: Position; companion: string; member: string }>;
export const Member = Val.companion<Member>().build();

/** One implementation attached to a Val companion chain. */
export type TraitImplementation = Val<
  "TraitImplementation",
  {
    val: SymbolRef;
    trait: SymbolRef;
    /** Statically known override keys, at their declaration sites. */
    overrides: Member[];
    /** The variant it was written for, or `null` where it was written for the whole type. */
    variant: string | null;
  }
>;
export const TraitImplementation = Val.companion<TraitImplementation>().build();

/** What a box may hold: a Val, or one variant of an enum. `variant` is `null` for a Val or a whole enum. */
export type Holder = Val<"Holder", { val: SymbolRef; variant: string | null }>;
export const Holder = Val.companion<Holder>().build();

/**
 * A `Val.dyn<Trait>(value)` box that leaves the expression it was made in: passed to a function,
 * held in an array, returned. The scan does not follow what is read off it. `holders` is as in
 * {@link DynBox}.
 */
export type EscapedDyn = Val<"EscapedDyn", { trait: SymbolRef; holders: Holder[] }>;
export const EscapedDyn = Val.companion<EscapedDyn>().build();

/** The function a member step takes, `.impl(() => { … })`, where its body declares something. */
export type StepState = Val<"StepState", { at: Position; step: string }>;
export const StepState = Val.companion<StepState>().build();

/**
 * A top-level const whose type annotation hides a default or a rest parameter of the function
 * it holds: `const toWire: ToWire = (u, sep = ",") => …`, or a property of an annotated object.
 */
export type HiddenParameter = Val<
  "HiddenParameter",
  {
    at: Position;
    name: string;
    ref: SymbolRef;
    /** The property holding the function, or `null` where the const holds the function. */
    property: string | null;
    rest: boolean;
  }
>;
export const HiddenParameter = Val.companion<HiddenParameter>().build();

/** A member read from a `Val.dyn<Trait>(value)` box. `holders` is as in {@link DynBox}. */
export type DynRead = Val<"DynRead", { trait: SymbolRef; holders: Holder[]; member: string }>;
export const DynRead = Val.companion<DynRead>().build();

/**
 * A key taken off a companion and held under a local name: `const { Circle } = Shape` and
 * `const Round = Shape.Circle` alike. Whether it is a variant is left to the rule, since that needs
 * every file.
 */
export type CompanionBinding = Val<
  "CompanionBinding",
  {
    at: Position;
    /** The local name it was bound to. */
    name: string;
    /** The companion it was taken from, as this file names it. */
    companion: string;
    companionRef: SymbolRef;
    /** The key read off it. */
    key: string;
  }
>;
export const CompanionBinding = Val.companion<CompanionBinding>().build();

/** Keys read off one name. */
export type Keys = Val.Record<"Keys", { [key: string]: true }>;
export const Keys = Val.Record.companion<Keys>().build();

/** The keys read off each name. */
export type KeySets = Val.Record<"KeySets", { [name: string]: Keys }>;
export const KeySets = Val.Record.companion<KeySets>().build();

/** Export name -> the local or source-module symbol it exposes. */
export type Refs = Val.Record<"Refs", { [name: string]: SymbolRef }>;
export const Refs = Val.Record.companion<Refs>().build();

/**
 * What one file says about itself: syntactic facts, named for what they are rather than for the
 * rule that reads them.
 */
export type Scan = Val<
  "Scan",
  {
    file: FilePath;
    imported: ImportMap;
    /** What `.impl(() => ({…}))` registered here. */
    members: Member[];
    /** Trait implementations, including the keys which replace a default implementation. */
    traitImplementations: TraitImplementation[];
    dynReads: DynRead[];
    escapedDyns: EscapedDyn[];
    /** Annotated top-level consts holding a function with a default or a rest parameter. */
    hiddenParameters: HiddenParameter[];
    /** The names a member step takes its members from: `() => fns`, or `() => ({ toWire })`. */
    memberSources: SymbolRef[];
    /** Member steps whose function declares something in its body. */
    stepStates: StepState[];
    /** Where a `patch` recipe uses its draft other than to reach a field or to spread it. */
    draftAliases: Position[];
    /** `patch` recipes declaring type parameters, whose draft the types do not check. */
    genericRecipes: Position[];
    /** Rest elements that copy a `patch` recipe's draft. */
    restDrafts: Position[];
    /** Where each import and re-export from `valof/internal/*` names its module. */
    internalImports: Position[];
    /** Keys read off a local name, each a set. */
    reads: KeySets;
    /** Keys read through a namespace, already named as the exporting module names them. */
    namespaceReads: KeySets;
    /** `export { A as B }`: the name outside -> the name at the declaration. */
    exportedAs: Names;
    /**
     * Export name -> the local or source-module symbol it exposes. Holds every name the file exports
     * except a `default` that is neither a name nor an interface. Each one hides the same name from a
     * star.
     */
    exportedRefs: Refs;
    /** The module of each `export * from`, resolved. */
    exportStars: string[];
    /** Top-level `type X = Val<…>`. */
    aliases: Alias[];
    /** Top-level `type X = Trait<…>` declarations. */
    traitAliases: TraitAlias[];
    /** Top-level `type X = Enum<…>` declarations, and the variants each spells. */
    enumAliases: EnumAlias[];
    /** The brand each of those claims, where it spelled one as a literal. */
    brands: BrandClaim[];
    /** Top-level `type A = B`, which gives `B` a second name. */
    reAliases: ReAlias[];
    /** Each `readonly` a top-level Val's or Enum's payload writes. */
    readonlyWritten: ReadonlyWritten[];
    /** Companion chains of all three roots, and what each registered. */
    sites: CompanionSite[];
    /** Keys taken off a companion and bound to a local name. */
    companionBindings: CompanionBinding[];
    /** `Val.of<X>(…)` calls. */
    lifts: Lift[];
    /** What `no-data-type-outside-valof` reads. */
    models: Models;
    /** Every `valof-lint-disable-next-line` that takes effect, at its own comment. */
    directives: Directive[];
    /**
     * What each module the file imports or re-exports from resolved to, among the files in the run.
     * A change to the files in the run affects this scan only where it changes one of these entries.
     */
    resolved: Names;
  }
>;
export const Scan = Val.companion<Scan>()
  .implAssoc(() => ({
    /**
     * Walks one file once, for every rule. What comes back is material, not findings. The rules
     * decide, and they see every file.
     */
    walk: scan,
  }))
  .build();

/**
 * Matches a whole name against the patterns. A {@link Reserved} name without a pattern, or a
 * pattern that is not one, is a type error.
 */
// valof-lint-disable-next-line no-data-type-outside-valof -- a list of Vals, not a new shape
export function reserved<const N extends readonly Reserved[]>(
  patterns: N &
    ([Unlisted<N[number]>] extends [never] ? unknown : { unlisted: Unlisted<N[number]> }),
): RegExp {
  return new RegExp(`^(?:${patterns.join("|")})$`);
}

/** An enum to read keys from. `AnyEnum` widens them to `string`. */
type Sample = Enum<"Sample", { A: { a: 1 } }>;

/** A record to read its companion's keys from. */
type SampleRecord = Val.Record<"SampleRecord", { [key: string]: true }>;

/** The {@link Reserved} names with no pattern. */
type Unlisted<N extends string> = Reserved extends infer R
  ? R extends unknown
    ? Extract<N, R> extends never
      ? R
      : never
    : never
  : never;

/**
 * A `Val.dyn<Trait>(value)` box: the Traits it names, and what it may hold. A local name taken off a
 * companion, as `const { Circle } = Shape`, may be a variant or a companion of its own, so it gives
 * a holder for each. The scan reads one file, so the rule picks the holders that implement the Trait.
 */
type DynBox = Val<"DynBox", { traits: SymbolRef[]; holders: Holder[] }>;
const DynBox = Val.companion<DynBox>().build();

/**
 * An enum's `.impl` rejects `match` as well, and a record's rejects its companion's own names. An
 * enum's variant names are left to the rule, which reads every file.
 */
function rejected(member: string, root?: string, record = false): boolean {
  return (
    RESERVED.test(member) ||
    (record && RECORD_NAMES.has(member)) ||
    (root === "Enum" && member === ("match" satisfies keyof EnumCompanion<Sample>))
  );
}

/** A read of a box's member, recorded once for each trait the box was made for. */
function readsOf({ traits, holders }: DynBox, member: string): DynRead[] {
  return traits.map((trait) => DynRead.seal({ trait, holders, member }));
}

function collect<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  let set = map.get(key);
  if (!set) {
    map.set(key, (set = new Set()));
  }
  set.add(value);
}

/** The body of {@link Scan.walk}. */
function scan(
  file: FilePath,
  { program, comments }: ReturnType<Parser["exec"]>,
  modules: Modules,
  source: string,
): Scan {
  const lines = Lines.from(source);
  const resolved = new Map<string, string>();
  const resolveModule = (module: string): string => {
    const found = modules.resolve(file, module);
    resolved.set(module, found);
    return found;
  };

  let bound = Bindings.create();
  const exportedAs = new Map<string, string>();
  const exportedRefs = new Map<string, SymbolRef>();
  const exportStars: string[] = [];
  const members: Member[] = [];
  const traitImplementations: TraitImplementation[] = [];
  const dynReads: DynRead[] = [];
  const escapedDyns: EscapedDyn[] = [];
  const stepStates: StepState[] = [];
  const draftAliases: Position[] = [];
  const genericRecipes: Position[] = [];
  const restDrafts: Position[] = [];
  const internalImports: Position[] = [];
  const memberSources: SymbolRef[] = [];
  /** The boxes a read is followed from, which therefore do not escape. */
  const followed = new Set<Node>();
  /** What a name holds: a const's value, or a function declaration, which may follow its use. */
  const objects = new Map<string, Node>(functionDeclarations(program));
  const dynBindings = new Map<string, DynBox>();
  const reads = new Map<string, Set<string>>();
  const namespaceReads = new Map<string, Set<string>>();
  const sites: CompanionSite[] = [];
  const companionBindings: CompanionBinding[] = [];
  const lifts: Lift[] = [];

  /** local name -> the dotted key a read off it counts under, `Shape.Circle`. */
  const dotted = new Map<string, string>();
  /** Records one, so that a read off the local name counts for the companion's key as well. */
  const took = (name: string, at: Position, companion: string, key: string): void => {
    companionBindings.push(
      CompanionBinding.seal({
        at,
        name,
        companion,
        companionRef: Bindings.refOf(bound, file, companion, undefined),
        key,
      }),
    );
    dotted.set(name, `${Bindings.originalName(bound, companion)}.${key}`);
  };

  const visit = (node: Node): void => {
    switch (node.type) {
      case "VariableDeclaration": {
        if (node.kind !== "const") break;
        for (const declaration of node.declarations) {
          if (declaration.type !== "VariableDeclarator") continue;
          const { id, init } = declaration;
          if (id.type !== "Identifier" || !init) continue;
          // A const that shares the name of a top-level function is inside another function.
          if (objects.get(id.name)?.type !== "FunctionDeclaration") {
            objects.set(id.name, init);
          }
          const dyn = dynBox(init, file, bound, companionBindings);
          if (dyn) {
            dynBindings.set(id.name, dyn);
            followed.add(init);
          }
        }
        break;
      }
      case "VariableDeclarator": {
        const { id, init } = node;
        if (!init) break;
        const site = CompanionSite.fromChain(init, file, Lines.at(lines, init.start), bound, lines);
        if (site) {
          sites.push(
            id.type === "Identifier"
              ? CompanionSite.patch(site, (s) => {
                  s.name = id.name;
                  s.nameAt = Lines.at(lines, id.start);
                })
              : site,
          );
        }
        // `const { a, b: c } = X` reads `a` and `b` off `X`.
        if (id.type === "ObjectPattern" && init.type === "Identifier") {
          const from = init.name;
          const dyn = dynBindings.get(from);
          for (const property of id.properties) {
            if (property.type !== "Property") continue;
            const name = keyName(property.key, property.computed);
            if (name) {
              if (dyn) {
                dynReads.push(...readsOf(dyn, name));
              } else {
                collect(reads, from, name);
                const local = property.value;
                if (local.type === "Identifier") {
                  took(local.name, Lines.at(lines, local.start), from, name);
                }
              }
            }
          }
          break;
        }
        // Destructuring a dyn box is a direct read of its trait member.
        if (id.type === "ObjectPattern") {
          const dyn = dynBox(init, file, bound, companionBindings);
          if (dyn) {
            followed.add(init);
          }
          if (dyn) {
            for (const property of id.properties) {
              if (property.type !== "Property") continue;
              const name = keyName(property.key, property.computed);
              if (name) {
                dynReads.push(...readsOf(dyn, name));
              }
            }
          }
        }
        if (id.type !== "Identifier") break;
        const root = fromRoot(init, bound);
        if (root) {
          const name = id.name;
          bound = Bindings.patch(bound, (b) => {
            b.builders = Names.set(b.builders, name, fromRecord(init, bound) ? "Val.Record" : root);
          });
        }
        // `const Round = Shape.Circle` takes the same key the destructuring above takes.
        if (init.type === "MemberExpression") {
          const from = init.object;
          const taken = keyName(init.property, init.computed);
          if (from.type === "Identifier" && taken && !Bindings.hasNamespace(bound, from.name)) {
            took(id.name, Lines.at(lines, id.start), from.name, taken);
          }
        }
        members.push(...implMembers(init, id.name, bound, objects, lines));
        for (const { owner, key } of suppliedReads(init, id.name, bound, objects)) {
          collect(reads, owner, key);
        }
        break;
      }
      case "CallExpression": {
        // Visited after whatever contains it, so a box read where it is made is already followed.
        const box = followed.has(node) ? undefined : dynBox(node, file, bound, companionBindings);
        if (box) {
          escapedDyns.push(
            ...box.traits.map((trait) => EscapedDyn.seal({ trait, holders: box.holders })),
          );
        }
        memberSources.push(...sources(node, file, bound));
        const state = stepState(node, bound);
        if (state) {
          stepStates.push(StepState.seal({ at: Lines.at(lines, state.start), step: state.step }));
        }
        for (const start of draftUses(node)) {
          draftAliases.push(Lines.at(lines, start));
        }
        const generic = genericRecipe(node);
        if (generic !== undefined) {
          genericRecipes.push(Lines.at(lines, generic));
        }
        const rest = restDraft(node);
        if (rest !== undefined) {
          restDrafts.push(Lines.at(lines, rest));
        }
        const lift = Lift.fromCall(node, file, bound, lines);
        if (lift) {
          lifts.push(lift);
        }
        const implementation = implTrait(node, file, bound, sites, objects, lines);
        if (implementation) {
          traitImplementations.push(implementation);
          members.push(...implementation.overrides);
        }
        break;
      }
      case "MemberExpression": {
        const { object } = node;
        const name = keyName(node.property, node.computed);
        if (!name) break;
        if (object.type === "Identifier") {
          const dyn = dynBindings.get(object.name);
          if (dyn) {
            dynReads.push(...readsOf(dyn, name));
            break;
          }
          collect(reads, object.name, name);
          // A variant bound to a local name is read here and declared under the dotted key.
          const pair = dotted.get(object.name);
          if (pair) {
            collect(reads, pair, name);
          }
          break;
        }
        const dyn = dynBox(object, file, bound, companionBindings);
        if (dyn) {
          followed.add(object);
          dynReads.push(...readsOf(dyn, name));
          break;
        }
        // `ns.User.greet`: the companion is the middle name, and it is the exporting module's
        // name for it, so it skips this file's import aliases.
        if (object.type !== "MemberExpression") break;
        const namespace = object.object;
        if (namespace.type !== "Identifier") break;
        const through = keyName(object.property, object.computed);
        if (!through) break;
        if (Bindings.hasNamespace(bound, namespace.name)) {
          collect(namespaceReads, through, name);
          break;
        }
        // `Shape.Circle.diameter`: a variant's members are declared under the same dotted key,
        // which is where the two meet.
        collect(reads, `${Bindings.originalName(bound, namespace.name)}.${through}`, name);
        break;
      }
      case "ExportNamedDeclaration":
      case "ExportAllDeclaration": {
        const { source } = node;
        const module = source ? stringOf(source) : undefined;
        if (source && module !== undefined && isInternal(module)) {
          internalImports.push(Lines.at(lines, source.start));
        }
        break;
      }
      case "ImportDeclaration": {
        const module = stringOf(node.source);
        if (module === undefined) break;
        if (isInternal(module)) {
          internalImports.push(Lines.at(lines, node.source.start));
        }
        const resolved = resolveModule(module);
        for (const specifier of node.specifiers) {
          if (
            specifier.type === "ImportNamespaceSpecifier" &&
            specifier.local.type === "Identifier"
          ) {
            const local = specifier.local.name;
            bound = Bindings.patch(bound, (b) => {
              b.namespaces = Names.set(b.namespaces, local, resolved);
            });
          } else if (
            specifier.type === "ImportSpecifier" &&
            specifier.local.type === "Identifier"
          ) {
            const name = keyName(specifier.imported, false);
            const local = specifier.local.name;
            if (name) {
              bound = Bindings.patch(bound, (b) => {
                b.imported = ImportMap.set(
                  b.imported,
                  local,
                  ImportBinding.seal({ name, module: resolved }),
                );
              });
            }
          } else if (
            specifier.type === "Other" &&
            specifier.nodeType === "ImportDefaultSpecifier" &&
            specifier.children[0]?.type === "Identifier"
          ) {
            const local = specifier.children[0].name;
            bound = Bindings.patch(bound, (b) => {
              b.defaults = Names.set(b.defaults, local, resolved);
            });
          }
        }
        break;
      }
      default:
        break;
    }

    for (const one of node.children) {
      visit(one);
    }
  };

  visit(program);

  // Imports may follow an export declaration. Resolve local exports only after every binding is
  // known, so `export { Imported as Public }` retains Imported's source module either way.
  exportedAs.clear();
  exportedRefs.clear();
  for (const statement of program.type === "Program" ? program.body : []) {
    if (statement.type === "ExportAllDeclaration") {
      const from = stringOf(statement.source);
      const namespace = statement.exported && keyName(statement.exported, false);
      if (namespace) {
        exportedRefs.set(namespace, SymbolRef.fromLocal(FilePath.key(file), namespace));
      } else if (from !== undefined) {
        exportStars.push(resolveModule(from));
      }
      continue;
    }
    const exportedDefault = defaultName(statement);
    if (exportedDefault !== undefined) {
      exportedRefs.set("default", Bindings.refPastDefault(bound, file, exportedDefault));
    }
    if (statement.type !== "ExportNamedDeclaration") continue;
    for (const name of statement.declaration ? declaredNames(statement.declaration) : []) {
      exportedRefs.set(name, SymbolRef.fromLocal(FilePath.key(file), name));
    }
    const from = statement.source && stringOf(statement.source);
    const module = from === null || from === undefined ? undefined : resolveModule(from);
    for (const specifier of statement.specifiers) {
      if (specifier.type !== "ExportSpecifier") continue;
      const outside = keyName(specifier.exported, false);
      const inside = keyName(specifier.local, false);
      if (!outside || !inside) continue;
      exportedAs.set(outside, inside);
      exportedRefs.set(
        outside,
        module
          ? SymbolRef.fromExport(module, inside)
          : Bindings.refPastDefault(bound, file, inside),
      );
    }
  }

  // After the walk, which is what collected the imports `Val` is resolved against.
  const { aliases, traitAliases, enumAliases, brands, reAliases, readonlyWritten } =
    Aliases.fromProgram(program, file, bound, lines);

  return Scan.seal({
    file,
    imported: bound.imported,
    members,
    traitImplementations,
    dynReads,
    escapedDyns,
    stepStates,
    draftAliases,
    genericRecipes,
    restDrafts,
    internalImports,
    hiddenParameters: hidden(program, file, bound, lines),
    memberSources,
    reads: sets(reads),
    namespaceReads: sets(namespaceReads),
    exportedAs: Names.fromEntries(exportedAs),
    exportedRefs: Refs.fromEntries(exportedRefs),
    exportStars,
    aliases,
    traitAliases,
    enumAliases,
    brands,
    reAliases,
    readonlyWritten,
    sites,
    companionBindings,
    lifts,
    models: models(file, program, bound, lines),
    directives: directives(comments, source, lines),
    resolved: Names.fromEntries(resolved),
  });
}

/** The uncomplicated `Val.dyn<Trait>(value)` form. Escaping the box is deliberately not traced. */
function dynBox(
  node: Node,
  file: FilePath,
  bound: Bindings,
  taken: readonly CompanionBinding[],
): DynBox | undefined {
  if (node.type !== "CallExpression") return undefined;
  const { callee } = node;
  if (callee.type !== "MemberExpression" || keyName(callee.property, callee.computed) !== "dyn")
    return undefined;
  // `Trait.dyn(Val, value)`, the form valof 0.12 and earlier accept. The scripts
  // pinned to an older valof still write it.
  const [first, second] = node.arguments;
  if (first && second) {
    const trait = valueReference(callee.object, file, bound);
    const held = valueReference(first, file, bound);
    return trait && held
      ? DynBox.seal({ traits: [trait], holders: [Holder.seal({ val: held, variant: null })] })
      : undefined;
  }
  const holders = holdersOf(callee.object, file, bound, taken);
  const traits = typeParams(node.typeArguments)
    .flatMap((one) => (one.type === "TSIntersectionType" ? one.types : [one]))
    .map((one) => traitReference(one, file, bound))
    .filter((one) => one !== undefined);
  return holders.length && traits.length ? DynBox.seal({ traits, holders }) : undefined;
}

/**
 * What the companion before `.dyn` may build: `User`, `ns.User`, or a variant, as `Shape.Circle` or
 * as a local name taken off its enum.
 */
function holdersOf(
  node: Node,
  file: FilePath,
  bound: Bindings,
  taken: readonly CompanionBinding[],
): Holder[] {
  const val = valueReference(node, file, bound);
  if (val) {
    const variants = taken
      .filter(({ name }) => node.type === "Identifier" && name === node.name)
      .map(({ companionRef, key }) => Holder.seal({ val: companionRef, variant: key }));
    return [Holder.seal({ val, variant: null }), ...variants];
  }
  if (node.type !== "MemberExpression") return [];

  const owner = valueReference(node.object, file, bound);
  const variant = keyName(node.property, node.computed);
  return owner && variant ? [Holder.seal({ val: owner, variant })] : [];
}

/** The trait a type reference names, `Rule` or `ns.Rule`, by the companion it shares a name with. */
function traitReference(node: Node, file: FilePath, bound: Bindings): SymbolRef | undefined {
  if (node.type !== "TSTypeReference") return undefined;
  const { typeName } = node;
  if (typeName.type === "Identifier") return Bindings.refOf(bound, file, typeName.name, undefined);
  if (typeName.type !== "TSQualifiedName" || typeName.left.type !== "Identifier") return undefined;
  const name = keyName(typeName.right, false);
  return name && Bindings.hasNamespace(bound, typeName.left.name)
    ? Bindings.refOf(bound, file, name, typeName.left.name)
    : undefined;
}

/** A runtime companion reference with its exporting module retained. */
function valueReference(node: Node, file: FilePath, bound: Bindings): SymbolRef | undefined {
  if (node.type === "Identifier") return Bindings.refOf(bound, file, node.name, undefined);
  if (node.type !== "MemberExpression") return undefined;
  const { object } = node;
  if (object.type !== "Identifier" || !Bindings.hasNamespace(bound, object.name)) return undefined;
  const name = keyName(node.property, node.computed);
  return name ? Bindings.refOf(bound, file, name, object.name) : undefined;
}

/** Reads one `.implTrait` call without collapsing repeated calls in the same chain. */
function implTrait(
  node: Node,
  file: FilePath,
  bound: Bindings,
  sites: readonly CompanionSite[],
  objects: ReadonlyMap<string, Node>,
  lines: Lines,
): TraitImplementation | undefined {
  if (node.type !== "CallExpression") return undefined;
  const { callee } = node;
  if (
    callee.type !== "MemberExpression" ||
    keyName(callee.property, callee.computed) !== "implTrait"
  )
    return undefined;
  // `….Book.implTrait(T, f)` implements the trait for that variant alone.
  const variant = variantOf(callee.object);
  let current = variant?.builder ?? callee.object;
  while (current.type === "CallExpression") {
    const inner = current.callee;
    if (inner.type !== "MemberExpression") break;
    const { receiver } = stepOf(inner);
    const next = variantOf(receiver)?.builder ?? receiver;
    if (next.type !== "CallExpression") break;
    current = next;
  }
  let val: SymbolRef | undefined;
  if (
    current.type === "CallExpression" &&
    current.callee.type === "MemberExpression" &&
    fromRoot(current.callee, bound)
  ) {
    const valNode = unparenthesized(typeParams(current.typeArguments)[0]);
    const valNamed =
      valNode?.type === "TSTypeReference" ? typeReference(valNode.typeName, bound) : undefined;
    val = valNamed
      ? Bindings.refOf(bound, file, valNamed.node.name, valNamed.qualifier ?? undefined)
      : undefined;
  } else if (current.type === "Identifier") {
    const builder = current.name;
    val = sites.find((one) => one.name === builder)?.typeRef;
  }
  if (!val) return undefined;
  const [traitRef, object] = node.arguments;
  const trait = traitRef && valueReference(traitRef, file, bound);
  if (!trait) return undefined;
  const owner = variant ? `${val.name}.${variant.variant}` : val.name;
  const resolved = object ? stepMembers(object, owner, objects, lines) : [];
  return TraitImplementation.seal({
    val,
    trait,
    overrides: resolved,
    variant: variant?.variant ?? null,
  });
}

/**
 * The members a step's function returns: `() => ({…})`, `() => held`, or a const holding either.
 * A block body is not read.
 */
function stepMembers(
  node: Node,
  companion: string,
  objects: ReadonlyMap<string, Node>,
  lines: Lines,
): Member[] {
  const fn = node.type === "Identifier" ? objects.get(node.name) : node;
  const body = fn?.type === "ArrowFunctionExpression" ? unparenthesized(fn.body) : undefined;
  return body ? objectMembers(body, companion, objects, lines, new Set()) : [];
}

/** Resolves inline/const objects and spreads, retaining known keys even beside an unknown spread. */
function objectMembers(
  node: Node,
  companion: string,
  objects: ReadonlyMap<string, Node>,
  lines: Lines,
  seen: Set<string>,
): Member[] {
  if (node.type === "Identifier") {
    const { name } = node;
    if (seen.has(name)) return [];
    const target = objects.get(name);
    if (!target) return [];
    return objectMembers(target, companion, objects, lines, new Set([...seen, name]));
  }
  if (node.type !== "ObjectExpression") return [];
  const byName = new Map<string, Member>();
  for (const entry of node.properties) {
    if (entry.type === "SpreadElement") {
      for (const member of objectMembers(entry.argument, companion, objects, lines, seen)) {
        byName.set(member.member, member);
      }
      continue;
    }
    if (entry.type !== "Property") continue;
    const name = keyName(entry.key, entry.computed);
    if (name) {
      byName.set(name, Member.seal({ at: Lines.at(lines, entry.start), companion, member: name }));
    }
  }
  return [...byName.values()];
}

/**
 * Every `.impl` and `.implAssoc` in a builder chain of any root, including repeated calls. A
 * variant's, `.Circle.impl(() => ({…}))`, registers under `` `${enum}.${variant}` ``.
 */
function implMembers(
  node: Node,
  companion: string,
  bound: Bindings,
  objects: ReadonlyMap<string, Node>,
  lines: Lines,
): Member[] {
  const found = new Map<string, Member>();
  let current: Node = node;
  while (current.type === "CallExpression") {
    const { callee } = current;
    if (callee.type !== "MemberExpression") break;
    const step = stepOf(callee);
    const variant = variantOf(step.receiver);
    const receiver = variant?.builder ?? step.receiver;
    const root = fromRoot(receiver, bound);
    const [object] = current.arguments;
    if ((step.name === "impl" || step.name === "implAssoc") && root !== undefined && object) {
      const owner = variant ? `${companion}.${variant.variant}` : companion;
      for (const member of stepMembers(object, owner, objects, lines)) {
        if (!rejected(member.member, variant ? undefined : root, fromRecord(receiver, bound))) {
          found.set(`${owner}\0${member.member}`, member);
        }
      }
    }
    current = receiver;
  }
  return [...found.values()];
}

/**
 * The keys that each member step's function reads off its parameter, under the companion that
 * registers them: `.impl(({ renamed }) => …)`, or `.impl((supplied) => … supplied.renamed …)`. A
 * variant's step reads that variant's.
 */
function suppliedReads(
  node: Node,
  companion: string,
  bound: Bindings,
  objects: ReadonlyMap<string, Node>,
): { owner: string; key: string }[] {
  const found: { owner: string; key: string }[] = [];
  let current: Node = node;
  while (current.type === "CallExpression" && current.callee.type === "MemberExpression") {
    const { name, receiver } = stepOf(current.callee);
    const variant = variantOf(receiver);
    const next = variant?.builder ?? receiver;
    const index = name === null ? undefined : MEMBER_STEPS.get(name);
    const passed = index === undefined ? undefined : current.arguments[index];
    if (passed && fromRoot(next, bound) !== undefined) {
      const owner = variant ? `${companion}.${variant.variant}` : companion;
      const written = unparenthesized(passed);
      const fn = written?.type === "Identifier" ? objects.get(written.name) : written;
      found.push(...parameterKeys(unparenthesized(fn)).map((key) => ({ owner, key })));
    }
    current = next;
  }

  return found;
}

/** The function declarations at the top level of a module, each under its name. */
function functionDeclarations(program: Node): [string, Node][] {
  return program.children
    .flatMap((statement) => [statement, ...statement.children])
    .flatMap((one) =>
      one.type === "FunctionDeclaration" && one.id?.type === "Identifier"
        ? [[one.id.name, one] as [string, Node]]
        : [],
    );
}

/**
 * The keys a function reads off its first parameter: destructured, or as `parameter.key`. A rest
 * element, `{ seal, ...rest }`, is read as the parameter is. A scope that declares the parameter's
 * name again is skipped.
 */
function parameterKeys(fn: Node | undefined): string[] {
  const [parameter] = paramsOf(fn);
  const rest =
    parameter?.type === "ObjectPattern"
      ? parameter.properties.find((one) => one.type === "RestElement")?.argument
      : parameter;
  const keys = parameter ? patternKeys(parameter) : [];
  if (!fn || rest?.type !== "Identifier") return keys;

  const { name } = rest;
  const isParameter = (one: Node | null): boolean => {
    const inside = unparenthesized(one);
    return inside?.type === "Identifier" && inside.name === name;
  };
  const walk = (one: Node): string[] => {
    if (declaredIn(one).includes(name)) {
      // What a `switch` compares is outside the scope its cases share.
      return isSwitch(one) ? one.children.slice(0, 1).flatMap(walk) : [];
    }

    const own =
      one.type === "MemberExpression" && isParameter(one.object)
        ? [keyName(one.property, one.computed)]
        : one.type === "VariableDeclarator" && isParameter(one.init)
          ? patternKeys(one.id)
          : [];

    return [...own.filter((key) => key !== undefined), ...one.children.flatMap(walk)];
  };

  return [...keys, ...fn.children.flatMap(walk)];
}

/**
 * The names a node declares for what is inside it: a function's parameters, a `catch` parameter, and
 * the declarations directly in a block, a loop's head or any `case` of a `switch`. A `var` counts for
 * every block around it.
 */
function declaredIn(scope: Node): string[] {
  const parameters =
    scope.type === "Other" && scope.nodeType === "CatchClause"
      ? scope.children.slice(0, 1)
      : paramsOf(scope);

  return [
    ...parameters.flatMap(boundNames),
    ...scope.children.flatMap(declaredBy),
    ...(isSwitch(scope) ? scope.children.slice(1).flatMap(declaredIn) : []),
    ...(scope.type === "BlockStatement" ? scope.children.flatMap(hoistedNames) : []),
  ];
}

function isSwitch(node: Node): boolean {
  return node.type === "Other" && node.nodeType === "SwitchStatement";
}

/** The names a declaration statement declares, and none for any other node. */
function declaredBy(statement: Node): string[] {
  switch (statement.type) {
    case "VariableDeclaration":
      return statement.declarations.flatMap((one) =>
        one.type === "VariableDeclarator" ? boundNames(one.id) : [],
      );
    case "FunctionDeclaration":
    case "ClassDeclaration":
      return statement.id ? boundNames(statement.id) : [];
    default:
      return [];
  }
}

/** The names each `var` at any depth declares, short of a nested function. */
function hoistedNames(node: Node): string[] {
  switch (node.type) {
    case "ArrowFunctionExpression":
    case "FunctionExpression":
    case "FunctionDeclaration":
      return [];
    case "VariableDeclaration":
      return node.kind === "var" ? declaredBy(node) : [];
    default:
      return node.children.flatMap(hoistedNames);
  }
}

/** The keys an object pattern names, and none for any other node. */
function patternKeys(pattern: Node): string[] {
  if (pattern.type !== "ObjectPattern") return [];

  return pattern.properties.flatMap((one) =>
    one.type === "Property" ? (keyName(one.key, one.computed) ?? []) : [],
  );
}

/** Each set of keys under its name. */
function sets(map: ReadonlyMap<string, ReadonlySet<string>>): KeySets {
  return KeySets.fromEntries(
    [...map].map(
      ([key, members]) =>
        [key, Keys.fromEntries([...members].map((one) => [one, true] as const))] as const,
    ),
  );
}

/** The string a literal node spells, or `undefined` for any other node. */
function stringOf(node: Node): string | undefined {
  return node.type === "Literal" ? (node.value ?? undefined) : undefined;
}

/** The function a member step on a companion chain takes, with the step's name. */
function memberStep(
  node: Node,
  bound: Bindings,
): { step: string; fn: Node | undefined } | undefined {
  if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") return undefined;
  const step = stepOf(node.callee).name;
  const index = step === null ? undefined : MEMBER_STEPS.get(step);
  if (step === null || index === undefined || !chainRoot(node.callee, bound)) return undefined;
  return { step, fn: node.arguments[index] };
}

/**
 * A member step on a companion chain whose function declares something in its body, where the
 * function starts. Only the body's own statements are read.
 */
function stepState(node: Node, bound: Bindings): { step: string; start: number } | undefined {
  const found = memberStep(node, bound);
  const fn = found?.fn;
  const body =
    fn?.type === "FunctionExpression" || fn?.type === "ArrowFunctionExpression"
      ? fn.body
      : undefined;
  const declares =
    body?.type === "BlockStatement" && body.children.some((one) => DECLARATIONS.has(one.type));
  return found && fn && declares ? { step: found.step, start: fn.start } : undefined;
}

/**
 * Where a `.patch(…, recipe)` call's recipe uses its draft as a value. A field access and a spread
 * are the uses left. A nested function that binds the draft's name to something else is skipped,
 * and so is a block that declares a function of that name.
 */
function draftUses(node: Node): number[] {
  if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") return [];
  if (keyName(node.callee.property, node.callee.computed) !== "patch") return [];
  const recipe = node.arguments.at(-1);
  const draft = paramsOf(recipe)[0];
  if (!recipe || draft?.type !== "Identifier") return [];
  const name = draft.name;
  const found: number[] = [];
  const walk = (one: Node, parent: Node): void => {
    if (scopedNames(one).includes(name)) return;

    if (one.type === "Identifier" && one.name === name && !reachesField(one, parent)) {
      found.push(one.start);
    }
    for (const child of one.children) {
      walk(child, one);
    }
  };
  const body =
    recipe.type === "ArrowFunctionExpression" || recipe.type === "FunctionExpression"
      ? recipe.body
      : null;
  if (body) {
    walk(body, recipe);
  }

  return found;
}

/** Where a `.patch(…, recipe)` call's recipe declares type parameters. */
function genericRecipe(node: Node): number | undefined {
  if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") return undefined;
  if (keyName(node.callee.property, node.callee.computed) !== "patch") return undefined;
  const recipe = node.arguments.at(-1);
  const generic = recipe?.children.some(
    (one) => one.type === "Other" && one.nodeType === "TSTypeParameterDeclaration",
  );
  return recipe && generic && paramsOf(recipe).length ? recipe.start : undefined;
}

/** Whether a module name is a path under `valof/internal/`. */
function isInternal(module: string): boolean {
  return module.startsWith("valof/internal/");
}

/** Where a `.patch(…, recipe)` call's recipe copies its draft with a rest element. */
function restDraft(node: Node): number | undefined {
  if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") return undefined;
  if (keyName(node.callee.property, node.callee.computed) !== "patch") return undefined;
  const draft = paramsOf(node.arguments.at(-1))[0];
  if (draft?.type !== "ObjectPattern") return undefined;

  return draft.properties.find((one) => one.type === "RestElement")?.start;
}

/** Whether an identifier is the object of a member access, a spread, or a name that is no reference. */
function reachesField(one: Node, parent: Node): boolean {
  switch (parent.type) {
    case "MemberExpression":
      return parent.object === one || (parent.property === one && !parent.computed);
    case "SpreadElement":
      return true;
    case "Property":
      return parent.key === one && !parent.computed;
    default:
      return false;
  }
}

/** The parameters of a function node, none for anything else. */
function paramsOf(fn: Node | undefined): readonly Node[] {
  return fn?.type === "ArrowFunctionExpression" ||
    fn?.type === "FunctionExpression" ||
    fn?.type === "FunctionDeclaration"
    ? fn.params
    : [];
}

/**
 * The names a node binds for everything inside it: a function's parameters, a function expression's
 * own name, and the functions a block declares.
 */
function scopedNames(node: Node): string[] {
  const own = node.type === "FunctionExpression" && node.id ? [node.id] : [];
  const declared = node.children.flatMap((one) =>
    one.type === "FunctionDeclaration" && one.id ? [one.id] : [],
  );

  return [...own, ...paramsOf(node), ...declared].flatMap(boundNames);
}

/** The name `export default` or `export =` exports, written alone or by an interface declared there. */
function defaultName(statement: Node): string | undefined {
  const value = defaultExport(statement);
  const id = value?.type === "TSInterfaceDeclaration" ? value.id : value;

  return id?.type === "Identifier" ? id.name : undefined;
}

/** The names a declaration declares: one, or each that a `const`, `let` or `var` binds. */
function declaredNames(declaration: Node): string[] {
  if (declaration.type === "VariableDeclaration") {
    return declaration.declarations.flatMap((one) =>
      one.type === "VariableDeclarator" ? boundNames(one.id) : [],
    );
  }

  // The parser's tree gives the name as the first child that is an identifier, after a class's
  // decorators.
  let id: Node | undefined = declaration.children.find(
    (one) => one.type === "Identifier" || one.type === "TSQualifiedName",
  );
  // `export namespace User.Inner {}` exports `User`.
  while (id?.type === "TSQualifiedName") {
    id = id.left;
  }

  return id ? boundNames(id) : [];
}

/** The names a binding pattern binds. A default value and a type annotation bind none. */
function boundNames(pattern: Node): string[] {
  switch (pattern.type) {
    case "Identifier":
      return [pattern.name];
    case "AssignmentPattern":
      return boundNames(pattern.left);
    case "RestElement":
      return boundNames(pattern.argument);
    case "ArrayPattern":
      return pattern.elements.flatMap(boundNames);
    case "ObjectPattern":
      return pattern.properties.flatMap((one) =>
        boundNames(one.type === "Property" ? one.value : one),
      );
    default:
      return [];
  }
}

/** A function's first default or rest parameter, and which it is. */
function optional(fn: Node | null | undefined): { rest: boolean; start: number } | undefined {
  const found = paramsOf(fn ?? undefined).find(
    (one) => one.type === "AssignmentPattern" || one.type === "RestElement",
  );
  return found ? { rest: found.type === "RestElement", start: found.start } : undefined;
}

/** Every annotated top-level const holding a function, or an object of them, with one. */
function hidden(program: Node, file: FilePath, bound: Bindings, lines: Lines): HiddenParameter[] {
  const found: HiddenParameter[] = [];
  for (const statement of program.type === "Program" ? program.body : []) {
    const declaration =
      statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
    if (declaration?.type !== "VariableDeclaration" || declaration.kind !== "const") continue;
    for (const declarator of declaration.declarations) {
      if (declarator.type !== "VariableDeclarator") continue;
      const { id } = declarator;
      const init = unparenthesized(declarator.init);
      if (id.type !== "Identifier" || !id.annotated || !init) continue;
      const base = {
        name: id.name,
        ref: Bindings.refOf(bound, file, id.name, undefined),
      };
      const own = optional(init);
      if (own) {
        found.push(
          HiddenParameter.seal({
            ...base,
            at: Lines.at(lines, own.start),
            property: null,
            rest: own.rest,
          }),
        );
      }
      if (init.type !== "ObjectExpression") continue;
      for (const entry of init.properties) {
        if (entry.type !== "Property") continue;
        const property = keyName(entry.key, entry.computed);
        const inner = optional(entry.value);
        if (property && inner) {
          found.push(
            HiddenParameter.seal({
              ...base,
              at: Lines.at(lines, inner.start),
              property,
              rest: inner.rest,
            }),
          );
        }
      }
    }
  }
  return found;
}

/** The names a member step's function returns, or the object it returns takes its members from. */
function sources(node: Node, file: FilePath, bound: Bindings): SymbolRef[] {
  const fn = memberStep(node, bound)?.fn;
  const body = fn?.type === "ArrowFunctionExpression" ? unparenthesized(fn.body) : undefined;
  const named = (one: Node | undefined): SymbolRef[] =>
    one?.type === "Identifier" ? [Bindings.refOf(bound, file, one.name, undefined)] : [];
  if (body?.type === "Identifier") return named(body);
  if (body?.type !== "ObjectExpression") return [];
  return body.properties.flatMap((entry) => (entry.type === "Property" ? named(entry.value) : []));
}
