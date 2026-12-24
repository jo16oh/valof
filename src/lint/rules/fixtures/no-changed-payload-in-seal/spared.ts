import { Val } from "valof";

type Money = Val<"Money", number>;
const Money = Val.companion<Money>().build();
type Cart = Val<"Cart", { total: Money; items: Money[]; home: Money | undefined }>;
declare function normalize(value: string): string;
declare function each<T>(value: T, f: (value: T) => Cart): Cart;

type RawCart = { total: number; items: readonly number[]; home: number | undefined };
export const branded = Val.companion<Cart>()
  .implSeal((raw: RawCart, seal) =>
    seal({
      ...raw,
      total: Money.seal(raw.total),
      items: raw.items.map((item) => Money.seal(item)),
      home: raw.home === undefined ? undefined : Money.seal(raw.home),
    }),
  )
  .build();

export const collected = Val.companion<Cart>()
  .implSeal((raw: RawCart, seal) => {
    const total = Money.seal(raw.total);
    const items: Money[] = [];
    for (const item of raw.items) items.push(Money.seal(item));
    return each(total, (value) => seal({ ...raw, total: value, items, home: value }));
  })
  .build();

type Email = Val<"Email", string>;
export const checked = Val.companion<Email>()
  .implSeal((s, seal) => (s === s.trim().toLowerCase() ? seal(s) : undefined))
  .build();
export const heldCall = Val.companion<Email>()
  .implSeal((s, seal) => {
    const same = normalize(s);
    return seal(same);
  })
  .build();
export const member = Val.companion<Email>()
  .implAssoc(({ seal }) => ({ fromText: (text: string) => seal(text.trim()) }))
  .build();

type User = Val<"User", { name: string; tags: string[] }>;
export const copied = Val.companion<User>()
  .implSeal((u, seal) => {
    const tags = u.tags.slice();
    return seal({ ...u, tags });
  })
  .build();
export const picked = Val.companion<User>()
  .implSeal((u, seal) => seal({ name: u.name, tags: u.tags }))
  .build();
export const restored = Val.companion<User>()
  .implSeal((u, seal) => seal(Object.assign({}, u, { name: "x" }, u)))
  .build();
export const renamed = Val.companion<User>()
  .impl(({ seal }) => ({ rename: (u, name: string) => seal({ ...u, name: name.trim() }) }))
  .build();
export const shadowed = Val.companion<User>()
  .implSeal((u, seal) => {
    const log = (seal: (value: string) => void) => seal(u.name.trim());
    log(() => {});
    return seal(u);
  })
  .build();

type Scores = Val.Record<"Scores", string, number>;
const Scores = Val.Record.companion<Scores>().build();
const Id = Val.companion<Id>()
  .implCreate((id: string) => id)
  .build();
type Id = Val<"Id", string>;
type Label = Val<"Label", string>;
type Game = Val<"Game", { id: Id; label: Label; scores: Scores; best: [Money, number] }>;
type RawGame = {
  id: string;
  label: string;
  scores: Readonly<Record<string, number | undefined>>;
  best: readonly [number, number];
};
export const children = Val.companion<Game>()
  .implSeal((raw: RawGame, seal) =>
    seal({
      ...raw,
      id: Id.create(raw.id),
      label: Val.of<Label>(raw.label),
      scores: Scores.fromEntries(Object.entries(raw.scores) as [string, number][]),
      best: [Money.seal(raw.best[0]), raw.best[1]],
    }),
  )
  .build();

export const compared = Val.companion<Val<"Adult", { age: number; adult: boolean }>>()
  .implSeal((raw, seal) => seal({ ...raw, adult: raw.age >= 18 }))
  .build();
export const matched = Val.companion<Val<"Switch", { state: string; on: boolean }>>()
  .implSeal((raw, seal) => seal({ ...raw, on: raw.state === "on" }))
  .build();
export const literal = Val.companion<Val<"Tagged", { kind: "x"; name: string }>>()
  .implSeal((raw, seal) => seal({ kind: "x", name: raw.name }))
  .build();
export const heldSpread = Val.companion<User>()
  .implSeal((u, seal) => {
    const same = structuredClone(u) as { name: string; tags: string[] };
    return seal({ ...same });
  })
  .build();

type Home = Val<"Home", { kind: "x"; home: Money | undefined }>;
export const guarded = Val.companion<Home>()
  .implSeal((raw: { kind: "x"; home: number | undefined }, seal) =>
    seal({ home: undefined, ...(raw.home && { home: Money.seal(raw.home) }), kind: "x" }),
  )
  .build();
const WIDTH = 2;
const HEIGHT = 3;
export const constants = Val.companion<Val<"Area", { name: string; area: number }>>()
  .implSeal((raw, seal) => seal({ name: raw.name, area: WIDTH * HEIGHT }))
  .build();
