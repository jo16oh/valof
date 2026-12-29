import * as valof from "valof";
import { Val, type Empty, type Empty as Nothing } from "valof";

export type Named = Empty;
export type Renamed = Nothing;
export type Qualified = valof.Empty;
export type Marker = Val<"Marker", Empty>;
export const pick = <T extends Empty>(value: T): T => value;
export const keep = (value: Empty): Empty => value;
