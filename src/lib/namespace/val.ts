// The namespace `Val` exports, so a bundler drops the members a caller never reads.
import type { AnyTrait } from "../trait.ts";
import type { DeclarableTraits } from "../types/shared/verdict.ts";
import type { CheckedRecord, Collection, OneLiteral, ValRecord } from "../val.ts";

export { companion, of, unwrap } from "../val.ts";
export * as Record from "./record.ts";

/** {@link ValRecord} */
export type Record<
  B extends OneLiteral<B, "a Val's brand must be one string literal">,
  R extends CheckedRecord<R>,
  Tr extends AnyTrait & DeclarableTraits<Tr, Collection> = never,
> = ValRecord<B, R, Tr>;
