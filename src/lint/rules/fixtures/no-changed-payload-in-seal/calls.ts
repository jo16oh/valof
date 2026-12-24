import { Val } from "valof";

type Name = Val<"Name", string>;
const Name = Val.companion<Name>().build();
type User = Val<"User", { name: string; tags: string[] }>;
type Named = Val<"Named", { name: Name; names: Name[] }>;
declare function normalize(value: string): string;
declare function clean(value: { readonly name: string }): { name: string; tags: string[] };

export const direct = Val.companion<Name>()
  .implSeal((s, seal) => seal(normalize(s)))
  .build();

export const branched = Val.companion<Name>()
  .implSeal((s, seal) => seal(s === "" ? s : normalize(s)))
  .build();

export const mapped = Val.companion<Val<"Names", Name[]>>()
  .implSeal((names: readonly string[], seal) => seal(names.map((name) => Name.seal(name))))
  .build();

export const field = Val.companion<User>()
  .implSeal((u, seal) => seal({ name: normalize(u.name), tags: u.tags }))
  .build();

export const overField = Val.companion<User>()
  .implSeal((u, seal) => {
    const next = { ...u, name: normalize(u.name) };
    return seal(next);
  })
  .build();

type Counts = Val.Record<"Counts", string, number>;
export const Counts = Val.Record.companion<Counts>()
  .implSeal((counts, seal) => seal({ ...Object.fromEntries(Object.entries(counts)) }))
  .build();

export const spread = Val.companion<User>()
  .implSeal((u, seal) => seal({ ...clean(u) }))
  .build();

export const element = Val.companion<Val<"Pair", [string, string]>>()
  .implSeal((pair, seal) => seal([normalize(pair[0]), pair[1]]))
  .build();

export const childChanged = Val.companion<Named>()
  .implSeal((raw: { name: string; names: readonly string[] }, seal) =>
    seal({ name: Name.seal(raw.name), names: Array.of(...raw.names.map((n) => n as Name)) }),
  )
  .build();

export const heldTuple = Val.companion<Val<"Pair", [string, string]>>()
  .implSeal((pair, seal) => {
    const next: [string, string] = [normalize(pair[0]), pair[1]];
    return seal(next);
  })
  .build();

export const spreadElement = Val.companion<Val<"Tags", string[]>>()
  .implSeal((tags, seal) => seal([...tags.map(normalize)]))
  .build();

export const random = Val.companion<Val<"Roll", { name: string; n: number }>>()
  .implSeal((roll, seal) => seal({ name: roll.name, n: Math.random() }))
  .build();
