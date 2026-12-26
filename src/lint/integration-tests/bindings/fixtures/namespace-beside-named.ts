import type { Stats as Enum, PathLike as Val } from "node:fs";
import type * as valof from "valof";

export type Imported = [Enum, Val];

export type Prices = valof.Val.Record<"Prices", { [key: string]: readonly number[] }>;
export type Lists = valof.Val<"Prices", { items: readonly number[] }>;

export type Shape = valof.Enum<"Shape", { Circle: { r: number } }>;
export type Circle = valof.Val<"Shape.Circle", { r: number }>;
