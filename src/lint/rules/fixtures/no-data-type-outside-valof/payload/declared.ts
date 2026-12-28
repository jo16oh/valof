import type { Payload } from "valof";

export type Named = Payload<{ name: string }>;
type Local = Payload<{ name: string }>;
export const local = (named: Local): string => named.name;
