import { Val, type Private } from "../../lib/index.ts";
import type { Node } from "../parse/ast.ts";
import { FilePath } from "../shared/files.ts";

/** What an import binds a local name to: the exporting module and the name it exports. */
export type ImportBinding = Val<"ImportBinding", { name: string; module: string }>;
export const ImportBinding = Val.companion<ImportBinding>().build();

/**
 * What a file imported: local name -> {@link ImportBinding}.
 *
 * Looked up by own key, since a local name can be `constructor` or `toString`.
 */
export type ImportMap = Val.Record<"ImportMap", { [local: string]: ImportBinding }>;
export const ImportMap = Val.Record.companion<ImportMap>()
  .impl(() => ({
    get: (imports, local: string) => own(imports, local),
    /** The name the exporting module uses, or the local one when the file did not import it. */
    nameOf: (imports, local: string) => own(imports, local)?.name ?? local,
  }))
  .build();

/** Names keyed by names: a local name's module, or an export's name at its declaration. */
export type Names = Val.Record<"Names", { [local: string]: string }>;
export const Names = Val.Record.companion<Names>().build();

/** A Val or Trait name together with its comparison identity. */
export type SymbolRef = Val<
  "SymbolRef",
  {
    /** The declaration or export name used in diagnostics. */
    name: string;
    /** Opaque identity of the declaring module and its name there. */
    key: string;
  }
>;
export const SymbolRef = Val.companion<SymbolRef>()
  .option<Private<"seal">>()
  .implAssoc(({ seal }) => ({
    /** A name exported by a known module. */
    fromExport: (module: string, name: string): SymbolRef =>
      seal({ name, key: `${module}\0${name}` }),
    /**
     * A name as `module` declares it. The module may export another symbol under the same name, so
     * the key differs from that of {@link SymbolRef.fromExport}.
     */
    fromLocal: (module: string, name: string): SymbolRef =>
      seal({ name, key: `${module}\0local\0${name}` }),
  }))
  .build();

/**
 * How one file bound the names it uses. The walk fills these in as it goes, so anything reading them
 * runs inside or after it.
 */
export type Bindings = Val<
  "Bindings",
  {
    imported: ImportMap;
    /** `import X from`: local name -> exporting module. {@link Bindings.refOf} does not follow it. */
    defaults: Names;
    /** `import * as ns`: local namespace name -> exporting module. */
    namespaces: Names;
    /**
     * Locals holding a builder, under the root it grew from, so `const built =
     * Val.companion<X>(); built.impl(() => ({…}))` is seen. A record's builder is held under
     * `Val.Record`.
     */
    builders: Names;
  }
>;
export const Bindings = Val.companion<Bindings>()
  .option<Private<"seal">>()
  .implCreate(() => ({
    imported: ImportMap.fromEntries([]),
    defaults: Names.fromEntries([]),
    namespaces: Names.fromEntries([]),
    builders: Names.fromEntries([]),
  }))
  .impl(() => ({
    hasNamespace: (bound, local: string) => Object.hasOwn(bound.namespaces, local),
    /** The root a held builder grew from, with a record's as `Val`: one of the three roots. */
    builderOf: (bound, local: string) => {
      const root = own(bound.builders, local);
      return root === "Val.Record" ? "Val" : root;
    },
    /** Whether a local holds a record's builder. */
    holdsRecord: (bound, local: string) => own(bound.builders, local) === "Val.Record",
    /**
     * The name of `Val` in a type name `Val.Record`, which declares a Val, with or without a
     * namespace import before it. `undefined` for any other type name.
     */
    recordValOf: (bound, typeName: Node): string | undefined => {
      if (typeName.type !== "TSQualifiedName") return undefined;
      const { left: val, right } = typeName;
      if (right.type !== "Identifier" || right.name !== "Record") return undefined;
      if (val.type === "Identifier") {
        return ImportMap.nameOf(bound.imported, val.name) === "Val" ? val.name : undefined;
      }

      return val.type === "TSQualifiedName" &&
        val.left.type === "Identifier" &&
        Object.hasOwn(bound.namespaces, val.left.name) &&
        val.right.type === "Identifier" &&
        val.right.name === "Val"
        ? "Val"
        : undefined;
    },
    /** The name the exporting module uses, or the local one when it was not imported. */
    originalName: (bound, local: string) => ImportMap.nameOf(bound.imported, local),
    /**
     * A local declaration, named import, or namespace member as one comparable reference.
     * `qualifier` is the namespace it was reached through, or `undefined`.
     */
    refOf: (bound, file: FilePath, local: string, qualifier: string | undefined): SymbolRef => {
      const module = FilePath.key(file);
      if (qualifier !== undefined) {
        // The module `import * as ns` bound `ns` to, when `ns` is a namespace.
        const importedModule = own(bound.namespaces, qualifier);
        return SymbolRef.fromExport(importedModule ?? `${module}\0namespace:${qualifier}`, local);
      }
      const imported = ImportMap.get(bound.imported, local);
      return imported
        ? SymbolRef.fromExport(imported.module, imported.name)
        : SymbolRef.fromLocal(module, local);
    },
    /** The symbol a local name stands for, as {@link Bindings.refOf}, past a default import too. */
    refPastDefault: (bound, file: FilePath, local: string): SymbolRef => {
      const module = own(bound.defaults, local);
      return module === undefined
        ? Bindings.refOf(bound, file, local, undefined)
        : SymbolRef.fromExport(module, "default");
    },
  }))
  .build();

/** An own entry of a record, never one inherited from `Object.prototype`. */
function own<T>(record: Readonly<Partial<Record<string, T>>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}
