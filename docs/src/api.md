# API Reference

## Functions

| API                                      | Description                                                                                                                                                                             |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `equals(a, b)`                           | deeply compares two Vals of the same type                                                                                                                                               |
| `Val.of<V>(value)`                       | applies the default seal, branding the value as `V`                                                                                                                                     |
| `Val.of.nocopy<V>(value)`                | the same, without copying the payload                                                                                                                                                   |
| `Val.unwrap(value)`                      | returns a mutable copy of the payload                                                                                                                                                   |
| `schema(UserSchema, to?)`                | a [plugin](plugins.md) that adds a seal and `fromRaw` from a [schema](validation-libraries.md). `to` converts what they return                                                          |
| `toSchema(User)`                         | makes a [Standard Schema](validation-libraries.md#make-a-schema-from-a-companion-with-toschema) that calls `User.fromRaw`                                                               |
| `CompanionPlugin.create<C?, Kind?>()(f)` | creates a [plugin](plugins.md) from a function over the steps. `C` is what the value must be assignable to. `Kind` is inferred from `C`, and defaults to every kind when `C` is omitted |

## Val Companion Builder

| Step                        | Description                                                   |
| --------------------------- | ------------------------------------------------------------- |
| `Val.companion<V>()`        | starts a companion, with the default seal                     |
| `Val.Record.companion<R>()` | starts a [`Val.Record`](#valrecord)'s companion               |
| `.implSeal(f)`              | registers a custom seal                                       |
| `.implCreate(f)`            | registers a function that creates a payload                   |
| `.implCreate.noseal(f)`     | the same, bypassing the seal for a payload it always accepts  |
| `.impl(f)`                  | adds the members `f` returns                                  |
| `.implTrait(Tr, f?)`        | implements a trait the type declares                          |
| `.implAssoc(f)`             | adds the members `f` returns, which do not take the Val first |
| `.use(plugin)`              | applies a [plugin](plugins.md)                                |
| `.option<O>()`              | adds the [options](#val-companion-options) `O`                |
| `.build()`                  | ends the chain, and returns the companion                     |

`option` comes first, then `implSeal`, then `implCreate`. `impl`, `implTrait` and `implAssoc` come
next, in any order. `option`, `implSeal` and `implCreate` are written at most once, `implTrait` once
per trait, and `impl` and `implAssoc` any number of times. `use` can be written anywhere in the
chain, as long as the steps the plugin calls, other than `option`, fit this order. `option` cannot
follow a plugin that calls one of the other steps. A plugin that adds `Unpatchable` comes before
`impl`, `implTrait` and `implAssoc`.

The function passed to `impl`, `implTrait` and `implAssoc` receives `seal`, `create`, `patch`, and
the members that earlier steps registered, a plugin's included. It receives them even where
`Private` removes them from the companion. It receives `create` only where `implCreate` registered
one, and `patch` only for a Val that holds an object payload.

## Val Companion Options

`option` takes one of the options below as its type argument, or several joined with `|`, as in
`.option<Private<"seal"> | Unpatchable<"id">>()`.

| Option           | Description                                                                                                                                               |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Private<K>`     | removes `K` from the companion. `K` is `"seal"`, `"create"`, `"fromRaw"`, the name of a member that `.impl` or `.implAssoc` registers, or a union of them |
| `Unpatchable<K>` | makes keys `K` read-only in the companion's `patch`, and in the `patch` that the companion's steps receive                                                |

## Val Companion

`User` stands for the companion that belongs to the `User` type.

| API                             | Description                                                                                                                             |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `User.seal(value)`              | applies the seal registered with `.implSeal(f)`, or the default one. Can be removed by `Private<"seal">`                                |
| `User.seal.nocopy(value)`       | the same, without copying the payload                                                                                                   |
| `User.fromRaw(input)`           | applies the schema registered with `.use(schema(UserSchema))`, and brands its output. Can be removed by `Private<"fromRaw">`            |
| `User.fromRaw.nocopy(input)`    | the same, without copying the schema's output                                                                                           |
| `User.create(...args)`          | creates a payload with the function registered with `.implCreate(f)`, then passes it to the seal. Can be removed by `Private<"create">` |
| `User.create.nocopy(...args)`   | the same, without copying the payload                                                                                                   |
| `User.dyn<Tr>(user)`            | boxes `user` with this companion's implementation of `Tr`. The box's `value` returns `user`. Only for a type that declares a trait      |
| `User.patch(user, recipe)`      | runs the recipe on a draft of the payload, then seals the result. Only for an object payload                                            |
| `User.patch(recipe)(user)`      | the same, with the Val last                                                                                                             |
| `User.[member](first, ...rest)` | runs a member registered with `.impl(f)`, `.implTrait(Tr, f?)` or `.implAssoc(f)`                                                       |
| `User.[member](...rest)(first)` | the same, with the first argument last, for a member taking more than one argument                                                      |

### `Val.Record`

A `Val.Record`'s builder takes every step of `Val.companion`. Its companion has no `seal` and no
`patch`. The seal registered with `.implSeal` receives the object the entries fold into, and the
function passed to `.implCreate` returns entries. `option` accepts only `Private<K>`, and `K` cannot
be `"seal"`. The function passed to `impl`, `implTrait` and `implAssoc` receives the members below,
`create` where `implCreate` registered one, and the members that earlier steps registered. `Prices`
stands for a `Val.Record`'s companion. It has these members:

| API                               | Description                                                                                                                                                      |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Prices.fromEntries(entries)`     | folds the entries into an object, then passes it to the seal                                                                                                     |
| `Prices.fromRaw(input)`           | applies the schema registered with `.use(schema(PricesSchema))`, and brands its output. Can be removed by `Private<"fromRaw">`                                   |
| `Prices.fromRaw.nocopy(input)`    | the same, without copying the schema's output                                                                                                                    |
| `Prices.create(...args)`          | creates entries with the function registered with `.implCreate(f)`, folds them into an object, then passes it to the seal. Can be removed by `Private<"create">` |
| `Prices.create.nocopy(...args)`   | the same, without copying the payload                                                                                                                            |
| `Prices.set(record, key, value)`  | returns the record with the value under the key, through the seal                                                                                                |
| `Prices.delete(record, key)`      | returns the record without the key, through the seal                                                                                                             |
| `Prices.has(record, key)`         | whether the record holds the key                                                                                                                                 |
| `Prices.set(key, value)(record)`  | the same as `set`, with the record last                                                                                                                          |
| `Prices.delete(key)(record)`      | the same as `delete`, with the record last                                                                                                                       |
| `Prices.has(key)(record)`         | the same as `has`, with the record last                                                                                                                          |
| `Prices.keys(record)`             | the keys, typed as the record type declares them                                                                                                                 |
| `Prices.values(record)`           | the values, typed as the record type declares them                                                                                                               |
| `Prices.entries(record)`          | the entries, as `[key, value]` tuples                                                                                                                            |
| `Prices.dyn<Tr>(record)`          | boxes `record` with this companion's implementation of `Tr`. The box's `value` returns `record`. Only for a type that declares a trait                           |
| `Prices.[member](first, ...rest)` | runs a member registered with `.impl(f)`, `.implTrait(Tr, f?)` or `.implAssoc(f)`                                                                                |
| `Prices.[member](...rest)(first)` | the same, with the first argument last, for a member taking more than one argument                                                                               |

## Val Types

| Type                    | Description                                                                                                                 |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `Val<K, T, Tr?>`        | a branded value type, optionally implementing traits `Tr`                                                                   |
| `SeedOf<V>`             | the payload accepted by seals                                                                                               |
| `PayloadOf<V>`          | the payload, with the brand removed at every depth                                                                          |
| `Payload<T>`            | marks a type as meant for a payload, and checks it against the allowed-type rules                                           |
| `Rec<V>`                | a Val's reference to itself, in its own payload                                                                             |
| `Empty`                 | a payload, or a trait's shape, with no fields                                                                               |
| `Val.Record<K, R, Tr?>` | a Val of the record type `R`, such as `{ [name: string]: number }`, optionally implementing traits `Tr` that have no fields |

## Enum Companion Builder

| Step                                  | Description                                                                   |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| `Enum.companion<E>()`                 | starts an enum's companion                                                    |
| `.tag(key)`                           | names the tag field the companion writes                                      |
| `.impl(f)`                            | adds the members `f` returns, which take the union first                      |
| `.implTrait(Tr, f?)`                  | implements a trait the enum declares                                          |
| `.implAssoc(f)`                       | adds the members `f` returns, which do not take the union first               |
| `.use(plugin)`                        | applies a [plugin](plugins.md) to the enum                                    |
| `.option<O>()`                        | adds the [options](#enum-companion-options) `O` to the enum and every variant |
| `.[VariantName].implSeal(f)`          | replaces that variant's seal                                                  |
| `.[VariantName].implCreate(f)`        | replaces that variant's `create`                                              |
| `.[VariantName].implCreate.noseal(f)` | the same, bypassing the seal for a payload it always accepts                  |
| `.[VariantName].impl(f)`              | adds the members `f` returns, which take that variant                         |
| `.[VariantName].implTrait(Tr, f?)`    | implements a trait that variant declares                                      |
| `.[VariantName].implAssoc(f)`         | adds the members `f` returns, which do not take that variant first            |
| `.[VariantName].use(plugin)`          | applies a [plugin](plugins.md) to that variant                                |
| `.[VariantName].option<O>()`          | adds the [options](#enum-companion-options) `O` to that variant               |
| `.build()`                            | ends the chain, and returns the companion                                     |

`.tag` comes first if the enum has a custom tag key, and the enum's `option` comes next. Each
variant's steps follow, together and in the same order as `Val.companion`'s. The enum's other steps
come after them, in any order. Another variant's step removes the steps of the variant before it,
and the first of the enum's other steps removes every variant's. `use` can be written anywhere after
`.tag`, as long as the steps the plugin calls, other than `option`, fit this order. A plugin that
adds `Unpatchable` to the enum comes before every member, a variant's included.

The function passed to the enum's `impl`, `implTrait` and `implAssoc` receives `seal`, `match`,
`[Tag]` and the members that the enum's earlier steps registered. The function passed to a variant's
`impl`, `implTrait` and `implAssoc` receives that variant's `seal`, `create` and `patch`, and the
members that the variant's earlier steps registered.

## Enum Companion Options

The enum's `option` accepts the [companion options](#val-companion-options). They apply to the enum
and every variant. A variant's `option` accepts `Unpatchable<K>`, and `Private<K>` where `K` is not
`"seal"`.

## Enum Companion

`E` stands for an enum's companion, and `[VariantName]` for the name of one of its variants.

| API                                                   | Description                                                                                                                                   |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `E.match(value, handlers)`                            | matches on a variant's tag field, exhaustively or with `_` for the rest                                                                       |
| `E.match(handlers)(value)`                            | the same, with the value last                                                                                                                 |
| `E.match(value, { [Otherwise]: f })`                  | the same as `_`, for an enum with a variant named `_`                                                                                         |
| `E[Tag].match(tag, handlers)`                         | matches on a tag string, the same way                                                                                                         |
| `E[Tag].match(handlers)(tag)`                         | the same, with the tag last                                                                                                                   |
| `E[Tag].key`                                          | the tag field's name                                                                                                                          |
| `E.seal(payload)`                                     | builds the variant that the payload's tag selects. Can be removed by `Private<"seal">`                                                        |
| `E.[member](first, ...rest)`                          | runs a member registered for the union with `.impl(f)`, `.implTrait(Tr, f?)` or `.implAssoc(f)`                                               |
| `E.[member](...rest)(first)`                          | the same, with the first argument last, for a member taking more than one argument                                                            |
| `E.[VariantName].seal(payload)`                       | builds that variant from a payload including its tag. Can be removed by `Private<"seal">`                                                     |
| `E.[VariantName].seal.nocopy(payload)`                | the same, without copying the payload                                                                                                         |
| `E.[VariantName].fromRaw(input)`                      | applies the schema registered with `.[VariantName].use(schema(VariantSchema))`, and brands its output. Can be removed by `Private<"fromRaw">` |
| `E.[VariantName].fromRaw.nocopy(input)`               | the same, without copying the schema's output                                                                                                 |
| `E.[VariantName].create(fields)`                      | writes the tag and passes the payload to that variant's seal. Can be removed by `Private<"create">`                                           |
| `E.[VariantName].create(...args)`                     | the same, with the arguments of the function registered with `.[VariantName].implCreate(f)`                                                   |
| `E.[VariantName].create.nocopy(...args)`              | either `create`, without copying the payload                                                                                                  |
| `E.dyn<Tr>(value)` / `E.[VariantName].dyn<Tr>(value)` | boxes a value with the implementation of a trait the enum, or the variant, declares                                                           |
| `E.[VariantName].patch(value, recipe)`                | derives a value of that variant, keeping the tag                                                                                              |
| `E.[VariantName].patch(recipe)(value)`                | the same, with the value last                                                                                                                 |
| `E.[VariantName].[member](first, ...rest)`            | runs a member registered for that variant with `.[VariantName].impl(f)`, `.[VariantName].implTrait(Tr, f?)` or `.[VariantName].implAssoc(f)`  |
| `E.[VariantName].[member](...rest)(first)`            | the same, with the first argument last, for a member taking more than one argument                                                            |

## Enum Types

| Type                      | Description                                 |
| ------------------------- | ------------------------------------------- |
| `Enum<K, D, X>`           | a closed set of variants, as one union      |
| `Tag<T>`                  | names the tag field, intersected into `X`   |
| `VariantOf<E, N>`         | the type of one variant, or of several      |
| `SeedOf<E>`               | the payload accepted by `E.seal`            |
| `SeedOf<VariantOf<E, N>>` | the payload accepted by that variant's seal |
| `VariantsOf<E>`           | the declared variants                       |

## Trait Companion Builder

| Step                    | Description                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `Trait.companion<Tr>()` | starts a trait's companion                                                           |
| `.impl(f)`              | implements the members `f` returns                                                   |
| `.implAssoc(f)`         | adds the members `f` returns, which do not take a value implementing the trait first |
| `.build()`              | ends the chain, and returns the companion                                            |

`implTrait` does not copy the members registered with `implAssoc` onto a Val's companion.

## Trait Companion

| API                           | Description                                                                              |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| `Tr.[member](first, ...rest)` | runs a `Final` member registered with `.impl(f)`, or one registered with `.implAssoc(f)` |
| `Tr.[member](...rest)(first)` | the same, with the first argument last, for a member taking more than one argument       |

## Trait Types

| Type                 | Description                                         |
| -------------------- | --------------------------------------------------- |
| `Trait<K, Shape, M>` | a contract Vals share                               |
| `Impl<Tr>`           | a value implementing the trait                      |
| `Self`               | the implementing Val, as a member's first parameter |
| `Final<F>`           | marks a member no Val may replace                   |
| `Dyn<Tr>`            | a boxed value, without its concrete type            |

## Schema Types

| Type              | Description                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `SchemaResult<T>` | `{ value: T }` or `{ issues: readonly SchemaIssue[] }`, which `seal` and `fromRaw` return where `schema` is called without `to` |
| `SchemaIssue`     | a problem a schema reports: a `message` and an optional `path`                                                                  |

## Plugin Types

| Type                               | Description                                                                                                                                                                                           |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CompanionBuilder<S>`              | the builder a [plugin](plugins.md) receives, with the state `S`. It has no `.build()`                                                                                                                 |
| `CompanionBuilderState<C?, Kind?>` | the state of the builder at the point where a plugin is applied. A plugin that declares its own type parameter `S` constrains it with this type. `C` and `Kind` are those of `CompanionPlugin.create` |
| `CompanionPlugin<C?, Kind?>`       | the type of a plugin, for `satisfies` or the constraint of a type parameter. `C` and `Kind` are those of `CompanionPlugin.create`                                                                     |

A plugin declares its own `S` where an annotation references the state:

```ts
import { Val, type CompanionBuilder, type CompanionBuilderState } from "valof";
// ---cut---
const batched = <S extends CompanionBuilderState<{ name: string }>>(b: CompanionBuilder<S>) =>
  b
    .implSeal((value, sealed) => (value.name === "" ? undefined : sealed()))
    .implAssoc(({ seal }) => ({
      sealAll: (payloads: readonly S["payload"][]) => payloads.map((one) => seal(one)),
    }));

type User = Val<"User", { id: string; name: string }>;
const User = Val.companion<User>().use(batched).build();

User.sealAll([{ id: "1", name: "Ada" }]);
```

To constrain a key that the type arguments do not cover, intersect `CompanionBuilderState` with it,
as in `CompanionBuilderState<{ name: string }> & { readonly create: (name: string) => unknown }`.
The type arguments make every field read-only. In an intersection, write `readonly` yourself.

`CompanionBuilderState` has these keys:

| Key           | Description                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `val`         | the Val, the enum or the variant                                                                                                        |
| `payload`     | the payload `seal` takes                                                                                                                |
| `readPayload` | the payload as the function passed to `implSeal` reads it. A plugin that reads a field in `implSeal` constrains this key, not `payload` |
| `sealed`      | what `seal` returns                                                                                                                     |
| `source`      | what the function passed to `implCreate` returns                                                                                        |
| `create`      | the registered `create`, or a variant's default one. `undefined` where there is neither                                                 |
| `args`        | the arguments of a variant's default `create`                                                                                           |
| `key`         | a `Val.Record`'s key                                                                                                                    |
| `value`       | a `Val.Record`'s value, as `set` takes it                                                                                               |
| `readValue`   | a `Val.Record`'s value, as `values` and `entries` return it                                                                             |
| `match`       | an enum's `match`                                                                                                                       |
| `[Tag]`       | an enum's `[Tag]`, holding `match` on a tag string and `key`                                                                            |
| `kind`        | `"val"` for a Val or a variant, `"record"` for a `Val.Record`, `"enum"` for an enum                                                     |
