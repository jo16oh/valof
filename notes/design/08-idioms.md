# 8. Idioms

Except for `withSchema` (§8.3), these need no extra implementation in the library. The docs only show them.

## 8.1 Map / Set

**Replaced by `Val.Record`, 2026-11-17** (§3 "No index signature"). A record keyed by any string is a type error
in a payload. The value is still a plain object keyed by what it holds, so `true` marks a set's key and equality is set
equality, as below. The rest of this section is the earlier record.

```ts
// Set
type Tags = Val<"Tags", Readonly<Record<string, true>>>;

// Map
type PriceTable = Val<"PriceTable", Readonly<Record<string, Money>>>;
```

Prefer `Record<K, true>` to `Record<K, null>` (Go's `map[K]struct{}` style). With `null`, the type does not distinguish "the value is null" from "the key is absent", and the check becomes the roundabout `s[key] !== undefined`. With `true`, `if (s[key])` is the membership check.

With the Record representation, **structural equality is set equality** (with an array, `[1,2]` and `[2,1]` differ, and `equals` needs an override). It works as long as the default equals in §5 ignores key order.

Caveats for the README.

- **Number keys become strings through a JSON round trip.** For a set of numeric IDs, recommend `ReadonlyArray<number>`
- **Key order.** By the object spec, number-like string keys come first, in ascending order. That does no harm for a Set, but a default equals that depends on key order breaks
- **Prototype-pollution keys** (`"__proto__"` / `"constructor"`). When user input becomes a key, check with `Object.hasOwn`. The natural place for that helper is the companion
- **`Object.entries` picks up the phantom key.** A Val is an intersection with its brand, so the value type of `Object.entries(table)` is the union `"PriceTable" | Record<...> | Money`. The key does not exist at run time, so only the type is wrong. Writing the value type, as `Object.entries<Money>(table)`, removes it (`Object.keys` returns `string[]`, so it is unaffected)

## 8.2 Dates

```ts
export type IsoDate = Val<"IsoDate", string>;

export const IsoDate = Val.companion<IsoDate>()
  .implSeal((s: string, seal) => {
    /* validate */
  })
  .impl({
    toTemporal(d) {
      return Temporal.Instant.from(d);
    },
  });
```

This demonstrates the core feature, a brand plus a smart constructor. The README uses it as its main example.

## 8.3 Using a schema library alongside

With validation in the seal, both the update path (`patch`) and the creation path (`create`) go through it (§6.2 / §6.8). The seal may take anything up to `Record<string, unknown>`, and `sealRaw` then takes it (§6.7). `SealImpl<V>` only requires that the seal **can accept** the payload. `unknown` fails, because it also accepts `string` (§6.7).

### `withSchema`, 2026-12-23 (user)

```ts
export const User = Val.companion<User>().implSeal(withSchema(UserSchema)).build();
User.sealRaw(input); // { value: User } | { issues }

export const User = Val.companion<User>().implSeal(withSchema(UserSchema, toResult)).build();
User.sealRaw(input); // what `toResult` returns
```

`withSchema` is a function that `"valof"` exports on its own, so a bundle that does not import it leaves it out. It only checks and brands. It seals `input`, not the schema's output, because sealing the output would lose the identity of the subtrees `patch` did not touch.

- A failure comes in the Standard Schema result, because valof has no `Result` type (§6.3). The second argument converts the whole result
- An async schema throws `TypeError`, because a seal is synchronous (§6.7). The check reads `"then" in`, not `instanceof Promise`, which misses a thenable. A thenable has no `issues`, so the input would pass unchecked
- The Standard Schema type is copied into valof, so valof has no dependency
- The seal's parameter follows the schema's output type: `readonly unknown[]` for an array, the primitive for a primitive, and
  `Record<string, unknown>` otherwise. A fixed `Record<string, unknown>` fits neither an array nor a primitive payload
- The name is `withSchema`, not `bySchema`, because the second argument reads naturally after it (user). `bySchema` reads as complete
  without it
- The declaration budget went up to 132 kB (user) for this function's declarations and JSDoc (§18.3)

The reasons below for rejecting an API that builds a companion or a type from a schema do not apply to `withSchema`. It depends only on `validate` of Standard Schema,
so it follows no library's releases. A hand-written helper is short, but it is easy to seal the schema's output by mistake. `withSchema` derives no type from the companion.

Where `to` is passed, a type error of the seal and a `.d.ts` show the Val expanded instead of its name. Three other
signatures were tried, and none changed that. A schema that does not fit the declaration fails with `CheckedSeal`'s message about "one
function taking the payload", as a hand-written seal does, and the mismatched property is further down the message.

- **Rejected: accept a `string` schema on a `string | number` payload, 2026-12-23** (user). The payload's type is normally
  inferred from the schema, so the two do not differ
- **Rejected: `.implSeal.bySchema(schema)` and `.implSeal.bySchema.map(schema, toResult)`.** They read best, but a builder method
  costs size to those who do not use it: `Val.companion` went from 1.27 to 1.38 kB, over its 1.30 kB budget, and `index.d.ts`
  from 127.65 to 128.88 kB (measured with types for `Val` only, not yet for `Enum`)
- **Rejected: `withSchema.map` / `withSchema.with`.** The second argument is enough
- **Rejected: export the function type `implSeal` requires.** Annotating a helper's return with it makes `seal` return `unknown`,
  with no error. `satisfies` or a parameter type works, but saves little
- **Rejected: `schemaSeal`, `sealBySchema`, `fromSchema`.** `implSeal(schemaSeal(…))` repeats "seal", `sealBySchema` reads as
  sealing on the spot, and `fromSchema` does not say what it builds and collides with the `from*` members recommended for
  normalizing

**`Val.Record.From<K, R>`, 2026-12-23** (user). A schema library can describe a record, so declaring the key and value types
again would be a second source of truth. `From` takes the record type the schema infers, and `withSchema` seals with the same
schema. It takes the type, not the schema, so it works with any library and a hand-written type.

`R` is a record type with an index signature, and not a union (user). Taking the keys and values out of any other type loses
information: a union keeps only the keys every member has, a numeric key is dropped, listed keys of different types merge
into one value type, and `Record<Mode, V>`, with `Mode` a Val holding literals, has already lost the literals. The restriction also rejects the type of an object schema, which would leave other keys unchecked. It rejects keys listed beside a `string` index signature too, which `keyof` does not show. The keys go through `RecordKey`, and the values
through `RecordValue`, which rejects `undefined`. `From` cannot go through `ValRecord`, because TypeScript cannot check
`keyof R` against its key constraint. `R`'s constraint makes the checks instead.

valof-lint reads `From` as a Val's declaration. Its `R` is not a payload literal, and a `readonly` in it is reported.

- **Rejected: take any record type.** Taking the keys and values out of it can lose information, as above
- **Rejected: one type argument on `Val.Record` itself.** A key Val holding literals could not be written
- **Rejected: a function that takes a key schema and a value schema** and checks each entry. It would declare the record a
  second time, and the record schema already checks each entry
- **Rejected: the name `WithSchema`.** The argument is a type, not a schema

**The book recommends ArkType, 2026-12-23** (user). `patch` passes the whole payload to the seal. A seal that returns the output of
Valibot, Zod or Effect gives the subtrees a patch did not touch a new identity, so a dependency array detects a change where nothing changed
(§8.5). Their check-only calls, such as `v.is` and Zod's `validate`, avoid that, because the seal then keeps the
input itself. But they return no errors, and the calls of Valibot and Zod take as long as a parse, unless the Zod schema goes through `z.compile`.
ArkType validates the input without copying it, unless the schema transforms it. TypeBox's `Check` keeps the
input too, but it returns only a boolean, and TypeBox's bundle is 42 kB. `patterns.md` no longer has a table of each library's validation call, because the point is to pass the input itself to the seal (user).
The examples use only the Standard Schema interface (user), so they work with any library that implements it. They reject an input whose transformed value fails a later check. ArkType's `allows` accepts such an input. They ignore the schema's output and seal the input, so a transform does not change the sealed value. The parameter type of `withSchema`, whose input and output are one `T`, rejects a schema whose transform changes a type to an unrelated one (§9). An issue has only `message` and `path`, so ArkType's `summary` is not available. The book has no bundle sizes or timings, because it does not take responsibility for benchmark results (user). The examples in `custom-constructors.md` and `enums.md` keep undeclared keys, as the default seal does.

**Rejected: recommend Typia too, 2026-12-23** (user). Typia generates the check from a type, so the output type of a Typia schema carries the
brand of a child Val, and `withSchema` accepts the schema. The check never runs the child's seal. With Typia 15.7.0, a `User` holding a `Money`
with a negative amount was sealed, although `Money.seal` rejects that amount. A schema that infers its type from its definition, such as
ArkType's, has an unbranded output type for that child, so `.implSeal(withSchema(…))` with it is a type error.

**The seal only checks, 2026-12-23** (user). Dropping undeclared keys is normalization, so it happens before the seal (§6.7), as in an `.implAssoc` member that runs a schema with
ArkType's `"+": "delete"`. Such a schema rebuilds each object where it is set to drop them, even one with no undeclared key, so a seal that returns
its output changes the identity of the subtrees a patch did not touch. `withSchema` ignores the schema's output, so under `"+": "delete"` the seal keeps
undeclared keys. The schema's definition decides whether an undeclared key is an error.

**Rejected: brand the output of Zod or Valibot with `Val.of.nocopy` in the seal, 2026-12-23** (user). It removes the copy that the default seal
makes of the schema's output, but the subtrees still lose their identity. It is also unsafe with a schema that returns the input's own objects,
such as `z.unknown()`. `no-bypassed-companion` reports the `Val.of.nocopy` call. The use is too narrow for the book. A Valibot or Zod user passes the schema to `withSchema`, and accepts the cost of the copy that the check makes.

**Rejected: an API that builds a companion or a Val's type from a schema, 2026-12-23** (user). It would have to follow the releases of each library. An API that derives the type from the companion also makes a member circular where it writes that type. An API that builds only the seal was rejected with it, and adopted the same day as `withSchema`.

Validation in the seal is where valof differs from zod's `.brand()`. zod checks once, at parse time, and a value derived from the result, such as `{ ...user, name: "" }`, keeps the branded type without being checked again. valof's `patch` goes through the seal again. **The README does not spell out this comparison.** It goes too far into detail, so the README gets one line ("the schema runs on every derived value"), and the comparison goes to a promotional article.

**Decoding the wire format does not go in the seal.** `CheckedSeal` rejects `seal(json: string)` (§6.7). Parse the format in a separate function before the seal.

```ts
export function parseUser(json: string): SchemaResult<User> {
  return User.sealRaw(JSON.parse(json));
}
```

A type whose values always arrive already validated registers no custom seal, and lifts the value with `Val.of` at the boundary (§6.5). Its `patch` then rebuilds by copying and validates nothing again.

**Only a path whose two ends ship in the same deployment can be trusted**: RSC / Server Functions, JSON-RPC between processes of the same app, and Electron's IPC between chromium and node. What separates trusted from untrusted is not the owner but **time**.

**Do not trust database rows. Corrected 2026-09-09.** This used to list "decoders, database rows". Even a row your own app wrote may have been written by an older version. Rows outlive code, so the persistence layer always validates.

## 8.4 Fields to keep out of the update path

An ID generated in the constructor, `createdAt`, a version number. `create` generates them, the seal seals them, and `Unpatchable` (§6.12) excludes them from the update path.

```ts
type Fields = Omit<SeedOf<User>, "id">;

export const User = Val.companion<User, [Unpatchable<"id">]>()
  .implSeal((u, seal): User | undefined => (isValid(u) ? seal(u) : undefined))
  .implCreate((f: Fields): SeedOf<User> => ({ id: crypto.randomUUID(), ...f }));

User.patch(user, { name: "sue" }); // OK
User.patch(user, { id: "forged" }); // type error
```

`seal` takes the whole payload, so the caller can write the `id` themselves. Adding `PrivateSeal` removes `seal` from the type (§6.12), and `create` becomes the only way to build a `User`.

**This is still not private.** `user.id` is readable, `readonly` disappears at run time, and `Val.of<User>({ id: "forged", … })` forges a value. All this buys is that the normal update path cannot change `id`. To prevent forgery too, keep `id` outside the value.

## 8.5 Framework state containers, measured 2026-09-09

**Conclusion: React / Solid can hold a plain value as is. Svelte / Vue need a shallow container (`$state.raw` /
`shallowRef`).** The table is in README §Framework state.

The danger is not the deep proxy itself but that **dev does not reproduce it**. The dev freeze (§7.1) changes the behavior.

Measured with svelte 5.57.0 / vue 3.5.42 / solid-js 1.9.15 (`dist/index.mjs`, under both `NODE_ENV` values).

|                               | dev (with freeze)                                 | production (no freeze)                       |
| ----------------------------- | ------------------------------------------------- | -------------------------------------------- |
| Vue `ref(v)`                  | **no proxy**. `ref.value === v`                   | deep proxy. `ref.value !== v`                |
| Vue write through `ref`       | `TypeError`                                       | succeeds. **The original value changes**     |
| Svelte `$state`               | proxies the top level only, skips frozen children | proxies every node                           |
| Svelte write through `$state` | `TypeError` (proxy invariant)                     | succeeds. The original value is intact       |
| Solid `createSignal`          | the value as is                                   | the value as is                              |
| Solid `createStore` children  | proxy                                             | proxy                                        |
| Solid `setStore` / `produce`  | **no exception**, the original value is intact    | **no exception**. The original value changes |

- Vue does not make a frozen object reactive, so in dev `ref` looks the same as `shallowRef`.
  Tests and development both pass, and the deep proxy appears only in the production build
- Solid's store throws in neither build. It breaks most silently of the three. The initial
  assumption that `produce` would fail under the dev freeze was wrong
- Passing a value taken out of `$state` back to `patch` loses structural sharing in production (the proxy
  returns a different object, not a node valof owns, so valof copies it again). In dev the frozen children are skipped,
  so their identity survives. Here too dev and production disagree

**A trap when measuring.** Node resolves the `node` condition of `solid-js`, so a bare import
measures the non-reactive SSR build (no proxies, and writes pass straight through). It needs `node --conditions=browser`.
`--conditions=development` selects Solid's build. It is independent of `NODE_ENV`, which decides valof's freeze.

## 8.6 Integers beyond 2^53

Since 2026-11-18, a payload may hold a `bigint` (§7.8), and a JSON route converts it to a decimal string in the response body. Where the value is a decimal integer string everywhere, as an ID that only crosses JSON, wrap a string as in §8.2 and enforce its form in the seal.

~~This replaces bigint, which §7.8 removed.~~ Withdrawn 2026-11-18. This is now one form beside bigint, not a replacement.

```ts
export type BigInteger = Val<"BigInteger", string>;

export const BigInteger = Val.companion<BigInteger>()
  .implSeal((s, seal) => {
    if (!/^(0|-?[1-9]\d*)$/.test(s)) throw new RangeError(`not an integer: ${s}`);
    return seal(s);
  })
  .implAssoc(({ seal }) => ({ fromBigint: (n: bigint): BigInteger => seal(String(n)) }))
  .impl(() => ({
    add(a, b: BigInteger): BigInteger {
      return BigInteger.fromBigint(BigInt(a) + BigInt(b));
    },
    compare(a, b: BigInteger): -1 | 0 | 1 {
      const x = BigInt(a);
      const y = BigInt(b);
      return x < y ? -1 : x > y ? 1 : 0;
    },
  }))
  .build();

BigInteger.add(BigInteger.fromBigint(1n), BigInteger.seal("9007199254740993"));
```

- A regular expression checks the canonical form. `BigInt("010")` returns 10, so passing the string to `BigInt()` cannot reject `"010"`
- Compare with `compare`. The string `<` makes `"10" < "9"` true
- `fromBigint` converts the result of an operation. The seal does not, because it must not change the payload (§6.7)
