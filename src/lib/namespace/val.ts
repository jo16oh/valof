// The namespace `Val` exports, so a bundler drops the members a caller never reads.
import type { CheckedRecord, OneLiteral, ValRecord } from "../val.ts";

export { companion, of, unwrap } from "../val.ts";
export * as Record from "./record.ts";
export type { CompanionBuilderState, CompanionBuilder } from "../plugin.ts";

/** {@link ValRecord} */
export type Record<
  B extends OneLiteral<B, "a Val's brand must be one string literal">,
  R extends CheckedRecord<R>,
> = ValRecord<B, R>;
