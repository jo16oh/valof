import { CompanionPlugin, type Payload } from "valof";

type Row = { id: string };
interface Props {
  row: Row;
}
type UserId = string;
type Made = ReturnType<typeof read>;

// An anonymous type in a signature is not reported, so a named one is not either.
export function read(row: Row, props: Props): UserId {
  return row.id + props.row.id;
}
export const all = [null as Made | null];

type Fields = Payload<{ name: string }>;
export const label = (fields: Fields): string => fields.name;
export const plugin = CompanionPlugin.create<Fields>()((b) => b);

export function inner(): void {
  // The name of an exported type, declared again in a function.
  type Shown = { inner: true };
  const shown: Shown = { inner: true };
  void shown;
}
type Shown = { id: string };
export type { Shown };
// Another module exports this name, not this file.
export type { Row } from "./domain.ts";
