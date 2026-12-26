import { Val, type VariantOf } from "../../lib/index.ts";
import {
  annotationOf,
  keyName,
  Lines,
  typeParams,
  unparenthesized,
  type Node,
  type Position,
} from "../parse/ast.ts";
import type { FilePath } from "../shared/files.ts";
import { Bindings, type SymbolRef } from "./bindings.ts";

/** A top-level `type X = Val<"brand", payload>`. */
export type Alias = Val<"Alias", { file: FilePath; alias: string; ref: SymbolRef }>;
export const Alias = Val.companion<Alias>().build();

/** A top-level `type X = Trait<…>`. Kept separate from Val aliases and their own rules. */
export type TraitAlias = Val<"TraitAlias", { file: FilePath; alias: string; ref: SymbolRef }>;
export const TraitAlias = Val.companion<TraitAlias>().build();

/** A top-level `type X = Enum<…>`, whose variants each derive a Val of their own. */
export type EnumAlias = Val<
  "EnumAlias",
  {
    file: FilePath;
    alias: string;
    ref: SymbolRef;
    /**
     * The variant names, `null` where the syntax does not determine them. Every rule reading
     * them reports nothing there rather than guessing at a mapped type or an import.
     */
    variants: string[] | null;
  }
>;
export const EnumAlias = Val.companion<EnumAlias>().build();

/**
 * A top-level `type A = B`, where `B` is a bare reference and nothing more.
 *
 * `A` is a second name for whatever `B` is. Whether that is a Val is not known here: it takes
 * the other file's aliases, which the rule has and this walk does not.
 */
export type ReAlias = Val<
  "ReAlias",
  {
    at: Position;
    alias: string;
    ref: SymbolRef;
    /** The name on the right, as the declaring module names it when it was qualified. */
    target: string;
    targetRef: SymbolRef;
  }
>;
export const ReAlias = Val.companion<ReAlias>().build();

/** The brand one alias claims, before anything is known about who else claims it. */
export type BrandClaim = Val<
  "BrandClaim",
  {
    at: Position;
    /** What claims the brand, as the exporting module names it: `Val`, `Trait` or `Enum`. */
    owner: string;
    brand: string;
    alias: string;
  }
>;
export const BrandClaim = Val.companion<BrandClaim>().build();

/**
 * A `readonly`, `Readonly<…>` or `ReadonlyArray<…>` written in a top-level Val's or Enum's
 * payload, at its first token. `readonly` covers both the type operator and the property modifier.
 */
export type ReadonlyWritten = Val<
  "ReadonlyWritten",
  { at: Position; spelling: "readonly" | "Readonly" | "ReadonlyArray" }
>;
export const ReadonlyWritten = Val.companion<ReadonlyWritten>().build();

/**
 * The Valof aliases one file declares, and the brands they claim. Only a top-level alias counts,
 * since only a top-level alias can be imported and collide with another.
 */
export type Aliases = Val<
  "Aliases",
  {
    aliases: Alias[];
    traitAliases: TraitAlias[];
    enumAliases: EnumAlias[];
    brands: BrandClaim[];
    reAliases: ReAlias[];
    readonlyWritten: ReadonlyWritten[];
  }
>;
export const Aliases = Val.companion<Aliases>()
  .implAssoc(() => ({
    /** The Valof aliases one program declares, and the brands they claim. */
    fromProgram: valAliases,
  }))
  .build();

/** The name in a type reference, before and after the imports are resolved. */
type ReferenceName = Val<
  "ReferenceName",
  {
    /** The name as written, without the namespace: `V` for a renamed `Val`. */
    name: string;
    /** The name the exporting module uses: `Val`, for `V<…>` and `valof.Val<…>`. */
    original: string;
  }
>;
const ReferenceName = Val.companion<ReferenceName>().build();

/** The name a type reference is written under, or `undefined` when it is not a plain one. */
function referenceName(typeName: Node, bound: Bindings): ReferenceName | undefined {
  if (typeName.type === "Identifier") {
    const { name } = typeName;
    return ReferenceName.seal({ name, original: Bindings.originalName(bound, name) });
  }
  if (typeName.type !== "TSQualifiedName") return undefined;
  const { left, right } = typeName;
  const record = Bindings.recordValOf(bound, typeName);
  if (record !== undefined) return ReferenceName.seal({ name: record, original: "Val" });
  if (left.type !== "Identifier" || !Bindings.hasNamespace(bound, left.name)) return undefined;
  if (right.type !== "Identifier") return undefined;

  // Qualified by a namespace import, so an import that binds the same name locally is another type.
  return ReferenceName.seal({ name: right.name, original: right.name });
}

/** The body of {@link Aliases.fromProgram}. */
function valAliases(program: Node, file: FilePath, bound: Bindings, lines: Lines): Aliases {
  const aliases: Alias[] = [];
  const traitAliases: TraitAlias[] = [];
  const enumAliases: EnumAlias[] = [];
  const brands: BrandClaim[] = [];
  const reAliases: ReAlias[] = [];
  const readonlyWritten: ReadonlyWritten[] = [];
  const locals = localAliases(program);

  for (const node of topLevelAliases(program)) {
    const { id } = node;
    const annotation = unparenthesized(node.typeAnnotation);
    if (id.type !== "Identifier" || annotation?.type !== "TSTypeReference") continue;
    const { typeName } = annotation;
    const named = referenceName(typeName, bound);
    if (named === undefined) continue;
    const params = typeParams(annotation.typeArguments);

    if (!annotation.typeArguments) {
      // `type Wrap<T> = T` describes no particular type, and its right side is a parameter.
      if (node.generic) continue;
      reAliases.push(
        ReAlias.seal({
          at: Lines.at(lines, id.start),
          alias: id.name,
          ref: Bindings.refOf(bound, file, id.name, undefined),
          target: named.name,
          targetRef: Bindings.refOf(bound, file, named.name, qualifierOf(typeName)),
        }),
      );
      continue;
    }

    const kind = named.original;
    const declared = { file, alias: id.name, ref: Bindings.refOf(bound, file, id.name, undefined) };
    if (kind === "Val") {
      readonlyWritten.push(...readonlyIn(params[1], lines));
      aliases.push(Alias.seal(declared));
    } else if (kind === "Trait") {
      traitAliases.push(TraitAlias.seal(declared));
    } else if (kind === "Enum") {
      const variants = variantNames(params[1], bound, locals);
      readonlyWritten.push(
        ...variantPayloads(params[1]).flatMap((payload) => readonlyIn(payload, lines)),
      );
      // The shared fields arrive intersected with the tag and the traits, references the walk
      // does not follow.
      readonlyWritten.push(...readonlyIn(params[2], lines));
      enumAliases.push(EnumAlias.seal({ ...declared, variants: variants ?? null }));
    }

    const first = unparenthesized(params[0]);
    if (first?.type !== "TSLiteralType") continue;
    const { literal } = first;
    if (literal.type !== "Literal" || literal.value === null) continue;
    brands.push(
      BrandClaim.seal({
        at: Lines.at(lines, id.start),
        owner: kind,
        brand: literal.value,
        alias: id.name,
      }),
    );
  }

  return Aliases.seal({ aliases, traitAliases, enumAliases, brands, reAliases, readonlyWritten });
}

/** Every top-level `type X = …` in the file, which {@link variantNames} expands. */
function localAliases(program: Node): Map<string, Node> {
  const aliases = new Map<string, Node>();
  for (const { id, typeAnnotation } of topLevelAliases(program)) {
    if (id.type === "Identifier") {
      aliases.set(id.name, typeAnnotation);
    }
  }
  return aliases;
}

/** The right side of the local alias a type name refers to. A qualified name refers to no local alias. */
function localAlias(typeName: Node, aliases: ReadonlyMap<string, Node>): Node | undefined {
  return typeName.type === "Identifier" ? aliases.get(typeName.name) : undefined;
}

/** Every top-level `type X = …`, exported or not. */
function topLevelAliases(program: Node): VariantOf<Node, "TSTypeAliasDeclaration">[] {
  if (program.type !== "Program") return [];
  return program.body.flatMap((statement) => {
    const node = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
    return node?.type === "TSTypeAliasDeclaration" ? [node] : [];
  });
}

/** The namespace a `ns.Name` reference was reached through. */
function qualifierOf(name: Node): string | undefined {
  return name.type === "TSQualifiedName" && name.left.type === "Identifier"
    ? name.left.name
    : undefined;
}

/**
 * The variants an Enum declaration spells, or `undefined` where the syntax does not settle them.
 *
 * An index signature, a mapped type, `Record<never, never>` and an imported alias all give
 * `undefined`: each of them declares variants this walk cannot name.
 */
function variantNames(
  node: Node | undefined,
  bound: Bindings,
  aliases: ReadonlyMap<string, Node>,
): string[] | undefined {
  let found: string[] | undefined;
  const visit = (one: Node, seen: ReadonlySet<string>): boolean => {
    const inside = unparenthesized(one);
    if (!inside) return false;
    if (inside.type === "TSIntersectionType")
      return inside.types.every((part) => visit(part, seen));
    if (inside.type === "TSTypeReference") {
      const named = referenceName(inside.typeName, bound);
      if (!named) return false;
      // The tag's name arrives as a marker, which declares no variant of its own.
      if (named.original === "Tag") return true;
      const alias = localAlias(inside.typeName, aliases);
      if (!alias || seen.has(named.name)) return false;
      return visit(alias, new Set(seen).add(named.name));
    }
    if (inside.type !== "TSTypeLiteral" || found) return false;
    const names: string[] = [];
    for (const member of inside.members) {
      if (member.type !== "TSPropertySignature") return false;
      const name = keyName(member.key, member.computed);
      if (!name) return false;
      names.push(name);
    }
    found = names;
    return true;
  };
  return node && visit(node, new Set()) ? found : undefined;
}

/** The payload each variant of a literal variant record declares. */
function variantPayloads(node: Node | undefined): Node[] {
  const record = unparenthesized(node);
  if (record?.type !== "TSTypeLiteral") return [];
  return record.members.flatMap((member) => {
    const payload = annotationOf(member);
    return payload ? [payload] : [];
  });
}

/**
 * Every `readonly`, `Readonly<…>` and `ReadonlyArray<…>` in a payload, through object types,
 * arrays, tuples, unions and intersections. Another type reference is not followed, so a `readonly`
 * behind an alias the payload names goes unreported.
 */
function readonlyIn(payload: Node | undefined, lines: Lines): ReadonlyWritten[] {
  const found: ReadonlyWritten[] = [];
  const report = (start: number, spelling: ReadonlyWritten["spelling"]): void => {
    found.push(ReadonlyWritten.seal({ at: Lines.at(lines, start), spelling }));
  };
  const visit = (node: Node | undefined): void => {
    const inside = unparenthesized(node);
    if (!inside) return;
    if (inside.type === "TSTypeLiteral") {
      for (const member of inside.members) {
        if (
          (member.type === "TSPropertySignature" || member.type === "TSIndexSignature") &&
          member.readonly
        ) {
          report(member.start, "readonly");
        }
        visit(annotationOf(member) ?? undefined);
      }
    } else if (inside.type === "TSTypeOperator" && inside.operator === "readonly") {
      report(inside.start, "readonly");
      visit(inside.typeAnnotation);
    } else if (inside.type === "TSArrayType") {
      visit(inside.elementType);
    } else if (inside.type === "TSTupleType") {
      inside.elementTypes.forEach(visit);
    } else if (inside.type === "TSUnionType" || inside.type === "TSIntersectionType") {
      inside.types.forEach(visit);
    } else if (inside.type === "TSTypeReference" && inside.typeName.type === "Identifier") {
      const { name } = inside.typeName;
      if (name === "Record") {
        visit(typeParams(inside.typeArguments)[1]);
        return;
      }
      if (name !== "Readonly" && name !== "ReadonlyArray") return;
      report(inside.start, name);
      typeParams(inside.typeArguments).forEach(visit);
    }
  };
  visit(payload);
  return found;
}
