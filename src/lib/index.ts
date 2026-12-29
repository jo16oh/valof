// The types a user writes. A user's emitted declarations reference the builder and companion types
// through `valof/internal/*`, so the entry does not export them.
export { equals, Val } from "./val.ts";

export type { Payload, PayloadOf, Private, Rec, SeedOf, Unpatchable } from "./val.ts";

export { Enum, Otherwise, Tag } from "./enum.ts";

export type { VariantsOf } from "./enum.ts";

export type { VariantOf } from "./types/enum/variant-of.ts";

export { Trait } from "./trait.ts";

export type { Dyn, Final, Impl, Self } from "./trait.ts";

export { CompanionPlugin } from "./plugin.ts";

export type { CompanionBuilder, CompanionBuilderState } from "./plugin.ts";

export { schema, toSchema } from "./schema.ts";

export type { SchemaIssue, SchemaResult } from "./schema.ts";

/** The payload of a Val or a variant, or the shape of a Trait, with no fields, as in `Val<"Ping", Empty>`. */
export type Empty = Record<never, never>;
