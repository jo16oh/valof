import { Trait, Val } from "valof";

export type Marked = Trait<"Marked", Record<never, never>>;
export type Tags = Val.Record<"Tags", { [tag: string]: true }, Marked>;
