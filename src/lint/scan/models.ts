import { Enum, Val, type VariantOf } from "../../lib/index.ts";
import {
  annotationOf,
  keyName,
  Lines,
  typeParams,
  unparenthesized,
  type Node,
  type Position,
} from "../parse/ast.ts";
import { Bindings, ImportMap } from "./bindings.ts";
import { stepOf } from "./chains.ts";

/** The types whose arguments Valof checks. */
const VALOF: ReadonlySet<string> = new Set(["Val", "Enum", "Trait", "Payload", "CompanionPlugin"]);

/** Built-in types that declare data. */
const DATA: ReadonlySet<string> = new Set([
  "Record",
  "Array",
  "ReadonlyArray",
  "Pick",
  "Omit",
  "Partial",
  "Required",
  "Readonly",
]);

/** Built-in types that take a type out of a value. */
const EXTRACTION: ReadonlySet<string> = new Set([
  "ReturnType",
  "Parameters",
  "Awaited",
  "InstanceType",
  "ConstructorParameters",
]);

/** The keyword types that, written alone, name a primitive. A literal type is one too. */
const PRIMITIVE: ReadonlySet<string> = new Set([
  "TSStringKeyword",
  "TSNumberKeyword",
  "TSBooleanKeyword",
  "TSBigIntKeyword",
  "TSSymbolKeyword",
  "TSTemplateLiteralType",
]);

/** What a {@link Model} found, which decides its message and whether a setting must ask for it. */
export type Shape = Enum<
  "Shape",
  {
    Data: {};
    Primitive: {};
    Interface: {};
    NestedObject: {};
    Class: {};
    Constraint: {};
    Extraction: {};
  }
>;
export const Shape = Enum.companion<Shape>().build();

/** An exported data type declared outside Valof, or a shape in a place only a Valof type should hold. */
export type Model = Val<"Model", { at: Position; shape: Shape; name: string }>;
export const Model = Val.companion<Model>().build();

/** A use of a name in a type, outside every place a payload goes. */
export type TypeUse = Val<
  "TypeUse",
  {
    at: Position;
    name: string;
    /** The name in the project's file it was imported from, or `name` for any other type. */
    original: string;
  }
>;
export const TypeUse = Val.companion<TypeUse>().build();

/** What one file says about modelling outside Valof. */
export type Models = Val<
  "Models",
  {
    models: Model[];
    /** The name of each exported `type X = Payload<…>`. */
    payloadAliases: string[];
    /**
     * Type references outside a Valof type and outside a seal's or a create's function. One to a
     * type or a type parameter of the file's own is left out, unless it is in `payloadAliases`.
     */
    outside: TypeUse[];
  }
>;
export const Models = Val.companion<Models>().build();

/**
 * Reads one file for `no-data-type-outside-valof`. It reads syntax alone. A name is matched to a Val
 * by spelling, the way the other rules match one. A type or a class the file does not export is
 * skipped, even where an exported signature names it. A `.d.ts` and the body of `declare global` /
 * `declare module` describe someone else's code, and are skipped.
 */
export function models(file: string, program: Node, bound: Bindings, lines: Lines): Models {
  const found: Model[] = [];
  const payloadAliases: string[] = [];
  const outside: TypeUse[] = [];
  /** The names of the types, classes and type parameters the file declares, at any depth. */
  const own = new Set<string>();
  const declares = (id: Node | null | undefined): void => {
    if (id?.type === "Identifier") {
      own.add(id.name);
    }
  };
  const done = (): Models =>
    Models.seal({
      models: found,
      payloadAliases,
      outside: outside.filter(({ name }) => !own.has(name) || payloadAliases.includes(name)),
    });
  if (/\.d\.[cm]?ts$/.test(file)) return done();
  const exported = exportedNodes(program);
  const report = (shape: Shape["_tag"], name: string, node: Node): void =>
    void found.push(
      Model.seal({ at: Lines.at(lines, node.start), shape: Shape[shape].create({}), name }),
    );

  /** The first node under `node` that declares data, skipping every Valof type's arguments. */
  const data = (node: Node): Node | undefined => {
    const inside = unparenthesized(node);
    if (!inside) return undefined;
    if (
      inside.type === "TSTypeLiteral" ||
      inside.type === "TSMappedType" ||
      inside.type === "TSTupleType" ||
      inside.type === "TSArrayType"
    )
      return inside;
    // The state a plugin requires, `CompanionBuilderState & { val: … }`, which no Val or Trait
    // can replace.
    if (isPluginState(inside, bound)) return undefined;
    const name = nameOf(inside, bound);
    if (name && VALOF.has(name)) return undefined;
    if (name && DATA.has(name)) return inside;
    for (const one of inside.children) {
      const hit = data(one);
      if (hit) return hit;
    }
    return undefined;
  };

  const extracts = (node: Node): boolean => {
    const inside = unparenthesized(node);
    if (!inside) return false;
    if (inside.type === "TSTypeQuery") return true;
    const name = nameOf(inside, bound);
    if (name && VALOF.has(name)) return false;
    if (name && EXTRACTION.has(name)) return true;
    return inside.children.some(extracts);
  };

  const primitive = (node: Node): boolean => {
    const inside = unparenthesized(node);
    if (!inside) return false;
    if (inside.type === "TSUnionType") return inside.types.every(primitive);
    if (inside.type === "TSLiteralType") return true;
    return inside.type === "Other" && PRIMITIVE.has(inside.nodeType);
  };

  /** An object below the top of a payload: `Val<"A", { total: { amount: number } }>`. */
  const nested = (payload: Node | null | undefined, alias: string): void => {
    const top = unparenthesized(payload);
    const literals = top?.type === "TSIntersectionType" ? top.types.map(unparenthesized) : [top];
    for (const literal of literals) {
      // `Record<K, V>` is another spelling of an object type whose values are `V`.
      if (literal?.type === "TSTypeReference" && nameOf(literal, bound) === "Record") {
        nestedValue(typeParams(literal.typeArguments)[1], alias);
        continue;
      }
      if (literal?.type !== "TSTypeLiteral") continue;
      for (const member of literal.members) {
        nestedValue(annotationOf(member), alias);
      }
    }
  };

  /** An object written as the value of a payload's key, or as the element of an array there. */
  const nestedValue = (value: Node | null | undefined, alias: string): void => {
    const type = bare(value);
    const element = type?.type === "TSArrayType" ? bare(type.elementType) : type;
    if (element?.type === "TSTypeLiteral" || element?.type === "TSMappedType") {
      report("NestedObject", alias, element);
    }
  };

  const alias = (declaration: VariantOf<Node, "TSTypeAliasDeclaration">): void => {
    const { id, typeAnnotation: rhs } = declaration;
    if (id.type !== "Identifier") return;
    const { name } = id;
    const top = bare(rhs);
    const valof = top && nameOf(top, bound);
    const args = top?.type === "TSTypeReference" ? typeParams(top.typeArguments) : [];
    if (valof === "Payload") {
      payloadAliases.push(name);
      return;
    }
    if (valof === "Val") {
      nested(args[1], name);
      return;
    }
    if (valof === "Enum") {
      const record = unparenthesized(args[1]);
      if (record?.type === "TSTypeLiteral") {
        for (const variant of record.members) {
          nested(annotationOf(variant), name);
        }
      }
      return;
    }
    if (valof && VALOF.has(valof)) return;
    if (primitive(rhs)) {
      report("Primitive", name, id);
      return;
    }
    if (extracts(rhs)) {
      report("Extraction", name, id);
    }
    const hit = data(rhs);
    if (hit) {
      report("Data", name, hit === top ? id : hit);
    }
  };

  const visit = (node: Node, allowed: boolean): void => {
    switch (node.type) {
      case "TSModuleDeclaration":
        return;
      case "TSTypeAliasDeclaration":
        declares(node.id);
        if (exported.has(node)) {
          alias(node);
        }
        break;
      case "TSInterfaceDeclaration":
        declares(node.id);
        if (exported.has(node) && node.id.type === "Identifier") {
          report("Interface", node.id.name, node.id);
        }
        break;
      case "ClassDeclaration":
      case "ClassExpression":
        if (node.type === "ClassDeclaration") {
          declares(node.id);
        }
        if (exported.has(node)) {
          report("Class", "", node);
        }
        break;
      case "TSTypeParameter": {
        // The parser's tree gives the parameter's name as its first child.
        declares(node.children[0]);
        const hit = node.constraint && data(node.constraint);
        if (hit) {
          report("Constraint", "", hit);
        }
        break;
      }
      case "TSTypeReference": {
        const name = nameOf(node, bound);
        // Inside a Valof type is where a payload type goes.
        if (name && VALOF.has(name)) return;
        const written = node.typeName;
        if (!allowed && written.type === "Identifier") {
          const imported = ImportMap.get(bound.imported, written.name);
          outside.push(
            TypeUse.seal({
              at: Lines.at(lines, written.start),
              name: written.name,
              original:
                imported && !imported.module.startsWith("package:") ? imported.name : written.name,
            }),
          );
        }
        break;
      }
      case "TSIntersectionType":
        if (isPluginState(node, bound)) {
          // `val` states the payload a plugin requires, so a payload type is written there.
          for (const one of node.types) {
            visitState(one, allowed);
          }
          return;
        }
        break;
      case "CallExpression": {
        const { callee } = node;
        const step = callee.type === "MemberExpression" ? stepOf(callee).name : null;
        if (step === "implSeal" || step === "implCreate") {
          // The function a seal or a create takes is where a payload type is written.
          for (const one of node.children) {
            visit(one, node.arguments.includes(one) || allowed);
          }
          return;
        }
        // Valof checks the type arguments, as it does those of `CompanionPlugin`, and the call takes no
        // arguments.
        if (createsPlugin(callee, bound)) return;
        break;
      }
      default:
        break;
    }
    for (const one of node.children) {
      visit(one, allowed);
    }
  };
  const visitState = (type: Node, allowed: boolean): void => {
    const state = unparenthesized(type);
    if (state?.type !== "TSTypeLiteral") {
      visit(type, allowed);
      return;
    }

    for (const member of state.members) {
      const key =
        member.type === "TSPropertySignature" ? keyName(member.key, member.computed) : undefined;
      visit(member, allowed || key === "val");
    }
  };
  visit(program, false);
  return done();
}

/**
 * The types and classes a file exports, by any route: `export type X`, `export { X }`,
 * `export { X as Y }` or `export default X`. A re-export from another module adds nothing here,
 * because that module exports the type itself. A class expression counts as the const it is bound to.
 */
function exportedNodes(program: Node): ReadonlySet<Node> {
  const found = new Set<Node>();
  const names = new Set<string>();
  const statements = program.type === "Program" ? program.body : [];

  /** Adds what `statement` declares, or only the declarations `names` holds. */
  const add = (statement: Node, all: boolean): void => {
    const taken = (id: Node | null): boolean =>
      all || (id?.type === "Identifier" && names.has(id.name));
    if (statement.type === "VariableDeclaration") {
      for (const one of statement.declarations) {
        if (one.type !== "VariableDeclarator" || !taken(one.id)) continue;
        const value = unparenthesized(one.init);
        if (value?.type === "ClassExpression") {
          found.add(value);
        }
      }
    } else if (
      (statement.type === "TSTypeAliasDeclaration" ||
        statement.type === "TSInterfaceDeclaration" ||
        statement.type === "ClassDeclaration") &&
      taken(statement.id)
    ) {
      found.add(statement);
    }
  };

  for (const statement of statements) {
    if (statement.type === "ExportNamedDeclaration") {
      if (statement.declaration) {
        add(statement.declaration, true);
      }
      if (statement.source) continue;
      for (const one of statement.specifiers) {
        if (one.type === "ExportSpecifier" && one.local.type === "Identifier") {
          names.add(one.local.name);
        }
      }
    } else if (
      statement.type === "Other" &&
      (statement.nodeType === "ExportDefaultDeclaration" ||
        statement.nodeType === "TSExportAssignment")
    ) {
      const value = unparenthesized(statement.children[0]);
      if (value?.type === "Identifier") {
        names.add(value.name);
      } else if (value?.type === "ClassExpression") {
        found.add(value);
      } else if (value) {
        add(value, true);
      }
    }
  }
  for (const statement of statements) {
    add(statement, false);
  }

  return found;
}

function nameOf(node: Node, bound: Bindings): string | undefined {
  if (node.type !== "TSTypeReference") return undefined;
  const { typeName } = node;
  if (typeName.type === "Identifier") return Bindings.originalName(bound, typeName.name);
  // `Val.Record<…>` declares a Val.
  if (Bindings.recordValOf(bound, typeName) !== undefined) return "Val";
  if (typeName.type !== "TSQualifiedName") return undefined;
  const { left, right } = typeName;
  // `valof.Val<…>`. Another name in a namespace is not the built-in type of that name.
  return left.type === "Identifier" &&
    Bindings.hasNamespace(bound, left.name) &&
    right.type === "Identifier" &&
    VALOF.has(right.name)
    ? right.name
    : undefined;
}

/** Whether a callee is `CompanionPlugin.create`, or `valof.CompanionPlugin.create`. */
function createsPlugin(callee: Node, bound: Bindings): boolean {
  if (
    callee.type !== "MemberExpression" ||
    callee.property.type !== "Identifier" ||
    callee.property.name !== "create"
  )
    return false;
  const { object } = callee;
  if (object.type === "Identifier")
    return Bindings.originalName(bound, object.name) === "CompanionPlugin";

  return (
    object.type === "MemberExpression" &&
    object.object.type === "Identifier" &&
    Bindings.hasNamespace(bound, object.object.name) &&
    object.property.type === "Identifier" &&
    object.property.name === "CompanionPlugin"
  );
}

/** Whether a type is the state a plugin requires, `CompanionBuilderState & { val: … }`. */
function isPluginState(node: Node, bound: Bindings): boolean {
  return (
    node.type === "TSIntersectionType" &&
    node.types.some((one) => isCompanionBuilderState(one, bound))
  );
}

/**
 * Whether a type is `CompanionBuilderState`, or `valof.CompanionBuilderState` through a namespace
 * import.
 */
function isCompanionBuilderState(node: Node, bound: Bindings): boolean {
  const inside = unparenthesized(node);
  if (inside?.type !== "TSTypeReference") return false;
  const { typeName } = inside;
  if (typeName.type === "Identifier")
    return Bindings.originalName(bound, typeName.name) === "CompanionBuilderState";

  return (
    typeName.type === "TSQualifiedName" &&
    typeName.left.type === "Identifier" &&
    Bindings.hasNamespace(bound, typeName.left.name) &&
    typeName.right.type === "Identifier" &&
    typeName.right.name === "CompanionBuilderState"
  );
}

/** The node itself, with parentheses and `readonly` unwrapped, which add no shape of their own. */
function bare(node: Node | null | undefined): Node | undefined {
  const inside = unparenthesized(node);
  return inside?.type === "TSTypeOperator" ? bare(inside.typeAnnotation) : inside;
}
