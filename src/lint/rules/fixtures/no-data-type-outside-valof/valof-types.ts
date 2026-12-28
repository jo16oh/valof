import * as valof from "valof";
import { Enum, Val, type Payload } from "valof";

export type Point = Payload<{ x: number }>;
export type Held = Val<"Held", { at: { point: Point } }>;
export type Choice = Enum<"Choice", { A: Point; B: { point: Point } }>;
export type Points = Val.Record<"Points", { [key: string]: Point }>;

export const limit = 3;
export const count = (): number => limit;
export type Limited = Val<"Limited", { limit: typeof limit }> | null;
export type Counted = Enum<"Counted", { A: { n: ReturnType<typeof count> }; B: { m: number } }> | null;

export type Spaced = valof.Enum<"Spaced", { A: { n: number }; B: { m: number } }>;
export type Named = valof.Trait<"Named", { name: string }>;
export type Wrapped = valof.Payload<{ x: number }>;
