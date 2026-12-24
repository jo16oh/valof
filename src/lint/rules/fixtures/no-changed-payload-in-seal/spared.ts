import { Val, type SeedOf } from "valof";

type User = Val<"User", { name: string; tags: string[] }>;
declare const strict: boolean;

export const received = Val.companion<User>()
  .implSeal((u, seal) => (u.name === u.name.trim() ? seal(u) : undefined))
  .build();

export const asserted = Val.companion<User>()
  .implSeal((input: Record<string, unknown>, seal) => seal(input as SeedOf<User>))
  .build();

export const typeOnly = Val.companion<User>()
  .implSeal((u, seal) => (strict ? seal((u satisfies SeedOf<User>)!) : seal((u))))
  .build();

export const held = Val.companion<User>()
  .implSeal((input: Record<string, unknown>, seal) => {
    const user = input as SeedOf<User>;
    const same = user;
    return seal(same);
  })
  .build();

export const inCallback = Val.companion<User>()
  .implSeal((u, seal) => [strict].map(() => seal(u))[0])
  .build();

export const member = Val.companion<User>()
  .implAssoc(({ seal }) => ({ named: (name: string) => seal({ name: name.trim(), tags: [] }) }))
  .impl(({ seal }) => ({ rename: (u, name: string) => seal({ ...u, name: name.trim() }) }))
  .build();
