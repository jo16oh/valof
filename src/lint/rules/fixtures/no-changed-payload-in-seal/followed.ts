import { Val } from "valof";

type Address = { city: string; zip: string };
type User = Val<"User", { name: string; tags: string[]; address: Address }>;
const DEFAULTS = { u: "" };
declare const strict: boolean;

export const restLast = Val.companion<User>()
  .implSeal(({ name, ...rest }, seal) => seal({ name: name.trim(), ...rest }))
  .build();

export const restInBody = Val.companion<User>()
  .implSeal((u, seal) => {
    const { name, ...rest } = u;
    return seal({ name: name.trim(), ...rest });
  })
  .build();

export const sorted = Val.companion<User>()
  .implSeal((u, seal) => {
    const tags = [...u.tags].sort();
    return seal({ ...u, tags });
  })
  .build();

export const sliced = Val.companion<User>()
  .implSeal((u, seal) => {
    const tags = u.tags.slice().reverse();
    return seal({ ...u, tags });
  })
  .build();

export const fallback = Val.companion<User>()
  .implSeal((u: { name: string | undefined; tags: readonly string[]; address: Address }, seal) => {
    const name = (u.name ?? "").replace(/ /g, "");
    return seal({ ...u, name });
  })
  .build();

export const copy = Val.companion<User>()
  .implSeal((u, seal) => {
    const all = { ...u };
    const name = all.name.trim();
    return seal({ ...all, name });
  })
  .build();

export const constant = Val.companion<User>()
  .implSeal((u, seal) => {
    const name = "";
    return seal({ ...u, name });
  })
  .build();

export const outside = Val.companion<User>()
  .implSeal((u, seal) => seal({ ...u, name: DEFAULTS.u }))
  .build();

export const eitherSpread = Val.companion<User>()
  .implSeal((u, seal) => seal({ ...(strict ? u : u), name: "" }))
  .build();

export const defaulted = Val.companion<User>()
  .implSeal((u: { name: string; tags: readonly string[]; address: Address } | undefined, seal) =>
    seal({ tags: [], address: { city: "", zip: "" }, ...(u ?? {}), name: "" }),
  )
  .build();

export const fieldOfField = Val.companion<User>()
  .implSeal((u, seal) => {
    const { city } = u.address;
    return seal({ ...u, address: { city: city.trim(), zip: u.address.zip } });
  })
  .build();

type Cents = Val<"Cents", number>;
export const rounded = Val.companion<Cents>()
  .implSeal((n, seal) => seal(Math.round(n * 100) / 100))
  .build();

export const roundedConst = Val.companion<Cents>()
  .implSeal((n, seal) => {
    const cents = Math.round(n * 100);
    return n < 0 ? seal(cents) : seal(cents);
  })
  .build();

export const rightSide = Val.companion<Val<"Slug", string>>()
  .implSeal((s, seal) => seal((strict && "") || s.trim()))
  .build();

type Nested = Val<"Nested", { city: string; zip: string; inner: { zip: string } }>;
export const partSpread = Val.companion<Nested>()
  .implSeal((n, seal) => {
    const inner = n.inner;
    return seal({ city: n.city.trim(), inner, ...inner });
  })
  .build();

export const fromField = Val.companion<User>()
  .implSeal(({ address, ...rest }, seal) => {
    const { city } = address;
    return seal({ ...rest, address: { city: city.trim(), zip: address.zip } });
  })
  .build();

export const branch = Val.companion<Val<"Slug", string>>()
  .implSeal((s, seal) => {
    const slug = (strict ? s : "").trim();
    return seal(slug);
  })
  .build();

type Priced = Val<"Priced", { label: string; total: number }>;
export const annotated = Val.companion<Priced>()
  .implSeal(({ label, ...rest }: { label: string; total: number }, seal) =>
    seal({ ...rest, label, total: total() }),
  )
  .build();
declare function total(): number;
