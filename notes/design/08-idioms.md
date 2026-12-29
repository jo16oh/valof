# 8. Idioms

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
  .implSeal((s: string, sealed) => {
    /* validate */
  })
  .impl({
    toTemporal(d) {
      return Temporal.Instant.from(d);
    },
  });
```

This demonstrates the core feature, a brand plus a smart constructor. The README used it as its main example.

## 8.3 Using a schema library alongside

With validation in the seal, both the update path (`patch`) and the creation path (`create`) go through it (§6.2 / §6.8). A seal's parameter is the payload (§6.7, 2026-12-24).

```ts
export const User = Val.companion<User>()
  .implSeal((user, sealed): Result<User, readonly StandardSchemaV1.Issue[]> => {
    const result = UserSchema["~standard"].validate(user);
    if (result instanceof Promise) throw new TypeError("the schema must be synchronous");
    return result.issues ? err(result.issues) : ok(sealed());
  })
  .impl({ greet(u) { … } });
```

A project with many such Vals used to write a helper, `.implSeal(bySchema(UserSchema))`, which `patterns.md` had. §6.7 has the types that let its seal return the Val (2026-12-23). `schema` (§22) replaced the helper on 2026-12-24. The entries below about the helper and the book's examples are the earlier record.

**`Val.Record<B, R>` takes the record type, 2026-12-24** (user). It replaces `Val.Record<B, K, V>` and `Val.Record.From<B, R>`, which was never released:

```ts
type Prices = Val.Record<"Prices", { [name: string]: number }>;
type Contacts = Val.Record<"Contacts", { [id: UserId]: PhoneNumber }>;
type Synced = Val.Record<"Synced", typeof Schema.infer>;
```

- **One form instead of two.** `Val.Record` took the key and value types separately, because one record type cannot describe a record keyed by a Val that holds literals. Such a key is a type error since
  2026-12-24 (§3), so the two forms declared the same records
- **The name of an index signature's key says what the key is,** as `id` or `email`. The book writes every record this way. A `Record<string, V>`, an interface
  and the type inferred from a schema pass too
- **The checks are those of `From`,** in `CheckedRecord`. The entries below about `From` describe them. The messages no longer mention `From`
- **The error is on the whole record type.** With three arguments it was on the key or the value. The message still states the same fault, and an object value's error still names the field
- **An `any` value is now an error on the declaration.** With three arguments only the companion reported it, because `any` satisfies every constraint. The record type
  `{ [key: string]: any }` does not satisfy `CheckedRecord`. A record type that is `any` itself is still reported by the companion alone
- **A declaration in the old form, `Val.Record<B, K, V>`,** failed with "requires 2 type argument(s)" until 2026-12-29. Since the third argument declares traits, the error is that the record type needs an index signature
- **Rejected: a third type parameter that only carries a message.** The error already points at the declaration
- **valof-lint** reads the second argument of `Val.Record` as it reads a payload. `no-readonly-payload` now follows the value type of a `Record<K, V>`, in every payload,
  so `Record<string, readonly string[]>` is still reported. `no-data-type-outside-valof` accepts an object nested in the record type, as in any payload (§3, "A nested object
  is allowed")
- **An enum and a record that hold each other without `Rec` get a message that does not mention `Rec`.** For `type J = Enum<"J", { O: { v: JO }; P: { n: number } }>` and `type JO = Val.Record<"JO", { [k: string]: J }>`,
  the record's line says "only null and undefined can share a field with a Val; declare an Enum". The enum's line reports "circularly references itself" (TS2615). With three arguments and the enum declared first,
  the record's line said "circularly references itself" (TS2456). `Val<"A", J[]>` in place of the record gives the same message
- **A module that exports a record can fail with TS4023** where the record's companion comes from another module and its record type is an unexported interface, as in `Val.Record.companion<Val.Record<"A", Priv>>()`.
  Declaring the record as an exported alias avoids it. `Val<"B", Priv>` has the same limit. With three arguments, the emitted declaration wrote out the key and value types, so it did not reference the interface
- **Cost.** core 14,532 → 14,828 instantiations, `index.d.ts` 150.07 → 149.63 kB. The core budget goes from 14,540 to 14,840. The core fixture declares a record, and each declaration now runs every check of `CheckedRecord`.
  Removing any one check saves 74 instantiations at most, and removing all of them saves 386

**`Val.Record<B, R, Tr>` takes traits, 2026-12-29** (user, 2026-12-23). The third type argument declares traits whose shape has no fields. A record does not list its keys, so a trait's fields cannot be added to its payload. §15.1 has the rules, and the member names a trait cannot use.

**Withdrawn 2026-12-24: `Val.Record.From<B, R>`, 2026-12-23** (user). A schema library can describe a record, so declaring the key and value types
again would be a second source of truth. `From` takes the record type inferred from the schema. It takes the type, not the schema, so it works with any library and with a hand-written type.

`R` is a record type with an index signature, and not a union (user). Taking the keys and values out of any other type can lose information. A union keeps only the keys every member has, a numeric key is dropped, the value types of listed keys merge
into one, and `Record<Mode, V>`, with `Mode` a Val holding literals, has already lost the literals. `Val.Record` rejects such a key since 2026-12-24 (§3). The restriction also rejects the type of an object schema, which would leave the keys it does not list unchecked. It also rejects keys listed beside a `string` index signature, because `keyof` does not show those keys. It also rejects index signatures of different value types (§3). The keys go through `RecordKey`, and the values
through `RecordValue`, which rejects `undefined`. `From` cannot go through `ValRecord`, because TypeScript cannot check
`keyof R` against its key constraint. `R`'s constraint does `ValRecord`'s key and value checks instead.

**An interface keyed by a pattern or a Val, 2026-12-24** (user). `From` accepts one, as it does the same type declared with `type`:

```ts
interface Headers {
  [key: `x-${string}`]: string;
}
type Sent = Val.Record.From<"Sent", Headers>;
```

- **The cause.** `R`'s constraint included `Readonly<Record<string, unknown>>`, and TypeScript does not assign an interface to it unless the
  interface has a `string` index signature. The error did not say that the same type declared with `type` was accepted
- **The constraint is `CheckedRecord<R>` alone.** It rejects a primitive, `null` and `unknown` too, because none of them has an index signature with string keys. The error now states the fault without mentioning `Readonly<Record<string, unknown>>`
- **A function that has an index signature is rejected.** `keyof` hides a call signature and a construct signature, so the record would drop them.
  Before, `From` accepted such a function if it had a `string` index signature
- **A Val, a Trait or an `Impl` is rejected, alone or intersected with an index signature.** `keyof` hides the brand, so the record would drop it. Before, `From` accepted
  an intersection with a trait or an empty Val if it had a `string` index signature. A Val alone was rejected already, but the error was about an `undefined` value
- **The constraint compares the value type with the result of `RecordValue`, under the record's keys.** Before, it compared the record itself with that result. For `{ [key: string]: { at: Date } }`, the error reported `at` as missing from the record, and ``{ [key: `y-${string}`]: { [key: `x-${string}`]: string } }`` was accepted, because TypeScript assigns a type literal to a type
  with an index signature if no key of the literal matches that signature
- **Rejected: `object & CheckedRecord<R>`.** It rejects nothing that `CheckedRecord<R>` alone accepts, and `object &` makes the error longer
- **A class with no public member but index signatures is accepted,** as one with a `string` index signature already was. The record drops a private or protected member. `keyof` hides such a member, and no check like those for a function, a Val and a Trait is known for it
- **On TypeScript 5.9 and 6.0, the error for a record that holds itself directly is not on the declaration.** With `interface S { [key: string]: Rec<R> }` and `type R = Val.Record.From<"R", S>`, the error is at the first `fromEntries` with an entry. TypeScript 7 reports it on the declaration, with the message for a type that has no index signature. A record holding itself goes through a Val (§3)
- **Cost.** `index.d.ts` 153.04 → 153.29 kB. The instantiations do not change, because no fixture uses `From`

valof-lint read `From` as a Val's declaration. It did not read `R` as a payload literal, but it reported a `readonly` in `R`.

- **Rejected: take any record type.** Taking the keys and values out of it can lose information, as above
- **Rejected, then adopted on 2026-12-24 (above): one record type as the argument of `Val.Record` itself.** A record keyed by a Val that holds literals could not be declared that way
- **Rejected: a function that takes a key schema and a value schema** and checks each entry. It would declare the record a
  second time, and the record schema already checks each entry
- **Rejected: the name `WithSchema`.** The argument is a type, not a schema

**The book recommends ArkType, 2026-12-23** (user). `patch` passes the whole payload to the seal. A seal that returns the output of
Valibot, Zod or Effect gives the subtrees a patch did not touch a new identity, so a dependency array detects a change where nothing changed
(§8.5). Their check-only calls, such as `v.is` and Zod's `validate`, avoid that, because the seal then keeps the
input itself. But they return no errors, and the calls of Valibot and Zod take as long as a parse, unless the Zod schema goes through `z.compile`.
ArkType validates the input without copying it, unless the schema transforms it. TypeBox's `Check` keeps the
input too, but it returns only a boolean, and TypeBox's bundle is 42 kB. `patterns.md` no longer has a table of each library's validation call, because the point is to pass the input itself to the seal (user).
The examples use only the Standard Schema interface (user), so they work with any library that implements it. They reject an input whose transformed value fails a later check. ArkType's `allows` accepts such an input. They ignore the schema's output and seal the input, so a transform does not change the sealed value. The helper's parameter type, `StandardSchemaV1<T, T>`, rejects a schema whose transform changes a type. An issue has only `message` and `path`, so ArkType's `summary` is not available. The book has no bundle sizes or timings, because it does not take responsibility for benchmark results (user). The examples in `custom-constructors.md` and `enums.md` keep undeclared keys, as the default seal does.

**Rejected: recommend Typia too, 2026-12-23** (user). Typia generates the check from a type, so the output type of a Typia schema carries the
brand of a child Val, and TypeScript accepts a seal that passes the input to the default seal. The check never runs the child's seal. With Typia
15.7.0, the seal accepted a `User` holding a `Money` with a negative amount, although `Money.seal` rejects that amount. A schema that infers its type
from its definition, such as ArkType's, has an unbranded output type for that child, so the same seal was a type error. Since 2026-12-25 `sealed()` takes no input (§6.7), so no schema makes it one.

**The helper only checks, 2026-12-23** (user). Dropping undeclared keys is normalization, so it happens before the seal (§6.7), as in an `.implAssoc` member that runs a schema with
ArkType's `"+": "delete"`. Such a schema rebuilds each object where it is set to drop them, even one with no undeclared key, so a seal that returns
its output changes the identity of the subtrees a patch did not touch. The helper ignores the schema's output, so under `"+": "delete"` the seal keeps
undeclared keys. The schema's definition decides whether an undeclared key is an error.

Since 2026-12-25 the default seal takes no argument (§6.7), so a seal cannot brand the schema's output with it.

**Rejected: brand the output of Zod or Valibot with `Val.of.nocopy` in the seal, 2026-12-23** (user). It removes the copy that the default seal
makes of the schema's output, but the subtrees still lose their identity. It is also unsafe with a schema that returns the input's own objects,
such as `z.unknown()`. `no-bypassed-companion` reports the `Val.of.nocopy` call. The use is too narrow for the book. A Valibot or Zod user passes the schema to the helper, and accepts the cost of the copy that the check makes.

**Rejected: an API or an adapter for schema libraries, 2026-12-23** (user), such as a companion built from a schema. **Overturned by `schema` (§22), 2026-12-24.** The reasons were: it would have to follow the releases of each library, and the helper is a few lines. An API that derives the type from the companion also makes a member circular where it writes that type.

Validation in the seal is where valof differs from zod's `.brand()`. zod checks once, at parse time, and a value derived from the result, such as `{ ...user, name: "" }`, keeps the branded type without being checked again. valof's `patch` goes through the seal again. **The README does not spell out this comparison.** It goes too far into detail, so the README gets one line ("the schema runs on every derived value"), and the comparison goes to a promotional article.

**Decoding the wire format does not go in the seal.** `CheckedSeal` rejects `seal(json: string)` (§6.7). Parse the format in a separate function before the seal.

```ts
export function parseUser(json: string): Result<User, readonly StandardSchemaV1.Issue[]> {
  return User.seal(JSON.parse(json));
}
```

A type whose values always arrive already validated registers no custom seal, and lifts the value with `Val.of` at the boundary (§6.5). Its `patch` then rebuilds by copying and validates nothing again.

**Only a path whose two ends ship in the same deployment can be trusted**: RSC / Server Functions, JSON-RPC between processes of the same app, and Electron's IPC between chromium and node. What separates trusted from untrusted is not the owner but **time**.

**Do not trust database rows. Corrected 2026-09-09.** This used to list "decoders, database rows". Even a row your own app wrote may have been written by an older version. Rows outlive code, so the persistence layer always validates.

## 8.4 Fields to keep out of the update path

An ID generated in the constructor, `createdAt`, a version number. `create` generates them, the seal seals them, and `Unpatchable` (§6.12) excludes them from the update path.

```ts
type Fields = Omit<SeedOf<User>, "id">;

export const User = Val.companion<User>()
  .option<Unpatchable<"id">>()
  .implSeal((u, seal): User | undefined => (isValid(u) ? seal() : undefined))
  .implCreate((f: Fields): SeedOf<User> => ({ id: crypto.randomUUID(), ...f }));

User.patch(user, { name: "sue" }); // OK
User.patch(user, { id: "forged" }); // type error
```

`seal` takes the whole payload, so the caller can write the `id` themselves. Adding `Private<"seal">` removes `seal` from the type (§6.12), and `create` becomes the only way to build a `User`.

**This is still not private.** `user.id` is readable, `readonly` disappears at run time, and `Val.of<User>({ id: "forged", … })` forges a value. All this buys is that the normal update path cannot change `id`. To prevent forgery too, keep `id` outside the value.

## 8.5 Framework state containers, measured 2026-09-09

**Conclusion: React / Solid can hold a plain value as is. Svelte / Vue need a shallow container (`$state.raw` /
`shallowRef`).** The table is in `patterns.md`, under "Framework state".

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
  .implSeal((s, sealed) => {
    if (!/^(0|-?[1-9]\d*)$/.test(s)) throw new RangeError(`not an integer: ${s}`);
    return sealed();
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
- `fromBigint` converts the result of an operation. The seal does not, because it cannot change the payload (§6.7)
