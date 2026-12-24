import { Val } from "valof";

type Address = { city: string; zip: string };
type User = Val<"User", { id: string; name: string; address: Address }>;
declare const strict: boolean;

export const spread = Val.companion<User>()
  .implSeal((u, seal) => seal({ ...u, name: u.name.trim() }))
  .build();

export const picked = Val.companion<User>()
  .implSeal((u, seal) => seal({ id: u.id, name: u.name.trim(), address: u.address }))
  .build();

export const generated = Val.companion<User>()
  .implSeal((u, seal) => seal({ ...u, id: crypto.randomUUID() }))
  .build();

export const nested = Val.companion<User>()
  .implSeal((u, seal) => seal({ ...u, address: { ...u.address, zip: "" }, name: "" }))
  .build();

export const destructured = Val.companion<User>()
  .implSeal(({ name, ...rest }, seal) => seal({ ...rest, name: name.trim() }))
  .build();

export const inBody = Val.companion<User>()
  .implSeal((u, seal) => {
    const { name } = u;
    const trimmed = name.trim();
    return seal({ ...u, name: trimmed });
  })
  .build();

export const assigned = Val.companion<User>()
  .implSeal((u, seal) => seal(Object.assign({}, u, { name: "" })))
  .build();

export const maybe = Val.companion<User>()
  .implSeal((u, seal) => seal({ ...u, ...(strict && { name: "" }) }))
  .build();

export const wide = Val.companion<User>()
  .implSeal((raw: { id: string | number; name: string; address: Address }, seal) => {
    const { id, ...user } = raw;
    return seal({ ...user, id: `${id}`, name: raw.name.normalize() });
  })
  .build();
