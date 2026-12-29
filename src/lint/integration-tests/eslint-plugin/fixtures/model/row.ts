export type Row = { id: string };

export const pick = <T extends { id: string }>(value: T): T => value;

export type Picked = ReturnType<typeof pick>;
