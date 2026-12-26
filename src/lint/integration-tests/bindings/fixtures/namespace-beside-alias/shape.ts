import type * as valof from "valof";

import type * as other from "./other.ts";

export type Variants = { Circle: { r: number } };

export type Shape = valof.Enum<"Shape", other.Variants>;
export type Circle = valof.Val<"Shape.Circle", { r: number }>;
