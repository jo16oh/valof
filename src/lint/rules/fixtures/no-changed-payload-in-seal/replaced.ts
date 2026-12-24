import { Val } from "valof";

type User = Val<"User", { name: string; tags: string[] }>;
type Name = Val<"Name", string>;
const Name = Val.companion<Name>().build();
type Raw = { name: string; tags: readonly string[] };
declare const strict: boolean;
declare const DEFAULTS: Raw;
declare function normalize(value: string): string;

export const child = Val.companion<Val<"Named", { name: Name }>>()
  .implSeal((raw: { name: string }, seal) => seal({ ...raw, name: Name.seal(raw.name) }))
  .build();

export const call = Val.companion<Name>()
  .implSeal((s, seal) => seal(normalize(s)))
  .build();

export const heldCall = Val.companion<Name>()
  .implSeal((s, seal) => {
    const same = normalize(s);
    return seal(same);
  })
  .build();

export const outside = Val.companion<User>()
  .implSeal((_u, seal) => seal(DEFAULTS))
  .build();

export const branch = Val.companion<Name>()
  .implSeal((s, seal) => seal(strict ? s : ""))
  .build();

export const destructured = Val.companion<User>()
  .implSeal(({ ...user }, seal) => seal(user))
  .build();

export const destructuredInBody = Val.companion<User>()
  .implSeal((u, seal) => {
    const { ...user } = u;
    return seal(user);
  })
  .build();

export const reassigned = Val.companion<Name>()
  .implSeal((s, seal) => {
    let text = s;
    text = text.trim();
    return seal(text);
  })
  .build();

export const shadowed = Val.companion<Val<"Tags", string[]>>()
  .implSeal((tags, seal) => {
    const sealed = [["a"]].map((tags) => seal(tags));
    return sealed[0] ?? seal(tags);
  })
  .build();

export const eachCall = Val.companion<Name>()
  .implSeal((s, seal) => (strict ? seal(s.trim()) : seal(s.normalize())))
  .build();
