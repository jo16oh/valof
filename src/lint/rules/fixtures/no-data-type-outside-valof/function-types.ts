import type { Payload } from "valof";

interface Row {
  id: string;
}

export type Returns = () => { id: string };
export type Lists = (ids: string[]) => [string, number];
export type Utility = (row: Partial<Row>) => Promise<Record<string, Row>>;
export type Constructs = new (row: { id: string }) => { id: string };
export type Either = Row | ((row: { id: string }) => void);

export type Named = Payload<{ id: string }>;
export type TakesPayload = (row: Named) => void;
export type Handlers = ((row: Row) => void)[];
export type Mixed = ((row: Row) => void) | { id: string };
export type Method = { read(row: Row): void };
export interface Reader {
  read(row: { id: string }): { id: string }[];
}
export type Generic = <T extends { id: string }>(row: T) => T;
export type Bound<F extends (row: { id: string }) => void> = F;

const label = (id: number): string => String(id);
export type TakesQuery = (read: typeof label) => void;
export type ReturnsExtracted = () => ReturnType<typeof label>;
