import { Val } from "#valof";

/** The names a bundle imports, keyed by the module they come from. */
export type Imports = Val.Record<"Imports", { [module: string]: string[] }>;
export const Imports = Val.Record.companion<Imports>()
  .impl(({ values, entries, fromEntries }) => ({
    names: (imports) => values(imports).flat(),
    merge: (imports, other: Imports) => {
      const merged = new Map<string, string[]>();
      for (const [module, names] of [...entries(imports), ...entries(other)]) {
        merged.set(module, [...new Set([...(merged.get(module) ?? []), ...names])]);
      }

      return fromEntries(merged);
    },
  }))
  .build();

export type Bundle = Val<
  "Bundle",
  {
    name: string;
    /** A base bundle is capped by its whole size, any other by what it adds to the base. */
    base: boolean;
    imports: Imports;
    budget: number;
  }
>;
export const Bundle = Val.companion<Bundle>().build();
