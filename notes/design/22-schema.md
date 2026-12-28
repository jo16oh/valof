# 22. Schemas: `schema` and `fromRaw`

2026-12-24. `schema(standard, to?)` is a plugin (§21) that builds a seal and `fromRaw` from a Standard Schema.

```ts
const User = Val.companion<User>().use(schema(UserSchema, toResult)).build();

User.seal(payload); // checks
User.fromRaw(input); // normalizes
```

It applies to a Val, a `Val.Record` or an enum's variant.

## `seal` checks, and `fromRaw` normalizes (user, 2026-12-23)

- `seal` returns an issue where the schema's output differs from the payload, a dropped key included. The helper that `patterns.md` used to show ignored the output. With a schema that trims a string, its seal then sealed the untrimmed string, which no check had accepted
- `seal` seals the payload, not the output, so the subtrees a patch did not touch keep their identity (§8.3)
- `fromRaw` brands the schema's output. It does not compare the output with the input, and does not check it again. The schema is responsible for its output. The output can share objects with the input, so `fromRaw` copies it, and `fromRaw.nocopy` does not
- `to` converts the result of both. Without it, they return `{ value }` or `{ issues }`

**Rejected: `sealRaw`, 2026-12-23** (user), which gave the public seal and the registered one different parameters (#314). `fromRaw` replaces it.

**Rejected: a seal function, `.implSeal(withSchema(UserSchema))`, 2026-12-23** (user). A seal cannot add `fromRaw`.

**Rejected: `companionWithSchema`, and a `.map` that converts the result, 2026-12-23** (user). `use` and `to` make both unnecessary.

**Rejected: the name `useSchema`** (user). React's lint rules treat it as a hook. `withSchema` was the working name.

## The checks on the schema's types

The payload must fit the schema's input as it is, because `seal` passes it to the schema. The output must fit the payload.

- The check is on the plugin's own parameter, `CompanionBuilder<S> & Fitting<…>`. TypeScript infers `S` from the builder, then resolves the check, and the error appears at `.use`. `Pluggable` needs no case for this check
- `S["payload"]` is deep-readonly, and a schema's input declares mutable arrays. `Thawed` removes the `readonly` before the comparison. **Rejected: compare with `PayloadOf`.** It keeps a `readonly` written in the declaration, so `Val<"Post", { tags: readonly string[] }>` rejected every schema
- `Thawed` turns a nested Val into the intersection of the Val and its payload, so a schema can take either
- `Thawed` reads a nested Val's payload through `SeedOf`. **Rejected: `PayloadOf` here.** It adds `undefined` to a record's values, so it rejected a schema that takes a nested `Val.Record` as a plain object
- `Thawed` widens the keys of a nested `Val.Record` to `string` (type-hunt, 2026-12-28). TypeScript does not assign a `Val.Record` keyed by a pattern or a Val to a type keyed by `string`, not even when it is intersected with its payload. So a nested record keyed by either rejected an input of `Record<string, number>`, which the same record accepts at the root. Now a nested record keyed by `` `x-${string}` `` also accepts an input keyed by `` `y-${string}` ``. At worst, the seal then returns the schema's issues. The output must still hold the branded record
- A schema with an optional key is rejected on a payload that declares the key as `T | undefined`, because the output can lack a key the payload requires. The book says to declare the key as required
- `Fitting` stays unresolved inside a plugin generic over `S`, so such a plugin cannot call `schema` with a schema of its own. A wrapper that shares one `to` declares `S` and passes it to `schema`: `<S extends Val.CompanionBuilderState & { readonly kind: "val" | "record" }, I, O>(s: StandardSchemaV1<I, O>) => schema<S, I, O, Out<S["val"]>>(s, toOut)`, where `toOut` is the shared `to` and `Out<V>` is what it returns
- `schema(…)` is called inside `.use(…)`. Stored in a variable first, it has no builder to infer `S` from, and `.use` rejects it
- A union of schemas whose inputs differ is accepted where one of them takes the payload. Where a schema that does not take the payload runs, the seal can return issues
- A schema that declares no types is rejected, because its output is `unknown`
- A record keyed by a Val takes a schema whose output is keyed by that Val, such as `Record<Email, number>`, or is the record itself
- A record keyed by a pattern takes a schema whose output has only keys that match the pattern. The schema's input can be a `Record<string, number>`
- **A record's keys and values are compared, not its payload, 2026-12-25.** TypeScript assigns a `Record<string, number>` to a payload keyed by `Email`, and `{ z: string }` to one keyed by a pattern. With the payload compared, `schema` accepted both, and `fromRaw` branded keys that no seal checked. An output that is the record itself passes
- **A record's values are compared with the schema's input under a `string` key, and its key type with the input's keys, 2026-12-26.** Neither check is enough alone. TypeScript compares no key that a pattern does not match, so `{ [key: string]: number }` fits ``Record<`y-${string}`, number>``. With the values alone compared, `schema` accepted that input type on a record keyed by `` `x-${string}` ``
- An input that declares no key, such as `unknown` or `object`, takes a record with any keys. An input that declares only some keys, such as `{ a?: number }`, does not take a record keyed by `string`
- An input that declares an optional key beside an index signature is not checked at that key (type-hunt, 2026-12-28). `{ [key: string]: number } & { a?: string }` is accepted on a record of numbers, because TypeScript does not compare an index signature with an optional key. The seal then returns issues for a number under `a`. This is not fixed. It lets no wrong value in, and is not a common mistake (§1)
- Each member of a union input is checked by itself. Otherwise ``Record<`y-${string}`, number> | Record<`x-${string}`, string>`` would take a record with `` `x-${string}` `` keys and `number` values, with the keys from one member and the values from the other
- A schema can declare an output type its values do not have. `type({ "[string]": "number" }).pipe((r): Record<Email, number> => r)` needs no `as`, because TypeScript assigns a `Record<string, number>` to a `Record<Email, number>`. `fromRaw` then brands keys that `Email.seal` never checked. Accepted (user, 2026-12-24), because the schema is responsible for its output
- **Rejected: a check for an `any` in the schema's output, 2026-12-28 (user).** Without it, where a payload declares `n: number` and the schema's output types `n` as `any`, `.use(schema(s))` accepts the schema, and `fromRaw` can return a Val whose `n` holds a string
  - Such an `any` is written in the schema, as `z.any()`, or comes from a step that does not validate, as `.transform((s) => JSON.parse(s))` in Zod. A schema is there to validate what `JSON.parse` returns, so a schema author who parses in a transform is responsible for validating the result. `.pipe(z.number())` after the transform validates it
  - #395 implemented the check and was closed without merging. It read each `any` in the output as `unknown`. It rejected a plugin generic over `S` that passes `schema` a schema whose output is `S["val"]`, and it cost 136 instantiations in plugin and 0.37 kB in `index.d.ts`

## `fromRaw` is registered in `assoc`, leaving `implCreate` open

2026-12-27. `SchemaPlugin` puts `FromRaw<I, R>` in `Additions["assoc"]` while setting `steps` to `"implSeal"`, so `implCreate` stays available after `schema`.

- **No separate `raw` key in `Additions` (2026-12-27).** Earlier, `Additions` held a `raw` key apart from `assoc`, because `Enum`'s `VariantStep` derived `"members"` from the presence of `${N}:assoc`, and `Private` hardcoded `"fromRaw"`. Tracking `"members"` on a variant through `${N}:closed` lets `Additions["assoc"]` hold `fromRaw` like any other associated member
- **At run time, `schema` returns `fromRaw` from `.implAssoc(() => ({ fromRaw }))` (2026-12-27).** `createMembers` copies enumerable own properties from each member function onto the wrapped or bound function with `Object.assign`, so `fromRaw.nocopy` is preserved without assigning directly to the companion. Own properties on any `impl` or `implAssoc` member function are copied without inspection, matching `Dual` and `Loose`
- `Pluggable` checks the name `fromRaw` along with the names of the plugin's members, so on a Val that declares a trait with a member named `fromRaw`, `.use(schema(…))` is a type error
- `Private<"fromRaw">` removes `fromRaw` like any other registered member. `fromRaw` builds the Val from outside, so a caller could use it to pass an id of their own. `PrivateSeal` removed it together with `seal` until `Private` replaced it (§6.12, 2026-12-24)

## An enum takes no schema

`.use(schema(…))` on the enum itself is a type error. A schema of the whole union is not accepted (user). An enum's `fromRaw`, for an enum whose every variant has a schema, is on hold (user).

## Cost

- `schema` adds 330 B to `Val.companion` (down from 336 B after removing the direct assignment to the companion, 2026-12-27), so its budget is 352 B. `equals` is 167 B of it. The first version was 378 B. `Object.assign` in `createMembers` took `Val` from 1.28 to 1.29 kB gzipped (budget 1.30 kB)
- `equals` went from 200 to 167 B. It returns the same results
- **Rejected: a budget of 256 B.** With the shortest message, and the schema's own result passed to `to`, it is still 327 B
