# 21. Plugins: `use`

2026-12-24. `.use(plugin)` applies a function that takes the builder's steps and returns the result of the ones it calls. `CompanionPlugin.create` creates a plugin.

```ts
const result = CompanionPlugin.create()((b) => b.implSeal((_v, seal) => ok(seal())));
const greets = CompanionPlugin.create<{ name: string }>()((b) =>
  b.impl(() => ({ hello: (self) => `hi ${self.name}` })),
);

const User = Val.companion<User>().use(result).use(greets).impl(…).build();
```

The requirement (user): whatever can be written by hand in a chain can be written in a plugin too. So a plugin calls the same steps, with the same checks, and its functions receive the same `seal`, `create` and `patch`.

## `CompanionPlugin.create`

2026-12-24 (user). Without it, a plugin declares its own type parameter, `<S extends CompanionBuilderState & { … }>(b: CompanionBuilder<S>) =>` (`CompanionBuilderState<C>` since 2026-12-29), which is long.

- The function is typed through `F extends CompanionPlugin<C, Kind>`, which is `<S extends …>(builder: CompanionBuilder<S>) => Plugged<unknown>`, so TypeScript makes the function generic over `S`. What its seal returns is inferred for each companion, with no annotation. Confirmed on TypeScript 5.9, 6.0 and 7.0
- The first type argument constrains `val`, and `readPayload` with the same fields, so that a seal can read them. An `Impl` or a Val constrains `readPayload` to the same type without its brand. `CompanionBuilderState<C, Kind>` applies `DeepReadonlyRequirement` to `readPayload`, `readValue`, and structural `val` requirements (2026-12-26), so users write `{ name: string }` without `readonly`, and mutating fields in `impl` or `implSeal` is a type error. `payload` stays unconstrained (see "A generic plugin cannot write a field")
- The second type argument is `CompanionBuilderState`'s `kind`, inferred from `C` (2026-12-26): `"val" | "record" | "enum"` when `C` is `unknown`, `"enum"` for a whole enum (`IsWholeEnum`), `"record"` for a `Val.Record` or an indexed type, and `"val"` otherwise. `ValidKind<C>` constrains explicit overrides without circularity by unioning `InferKind<C>` with `"enum"` for non-Val, non-indexed requirements
- For `"record"`, the first type argument describes the entries, as `Record<string, number>`, and constrains `key`, `readValue` and `readPayload`. `CompanionBuilderState<C, Kind>` constrains `readPayload` to a mapped type over the keys of `C` (2026-12-28), so the function passed to `implSeal` can read the entries. Every key holds the union of the values, without `undefined`, as in the `SeedOf` of a record.
- **Rejected: give each key in `readPayload` its own value type.** `.use` rejected a record whose patterns hold different types, and an entry could be read as a type it does not have
- A `Val.Record` as the argument constrains `val` too, so another record with the same entries is rejected. A `Val.Record`'s own type reads each value as possibly `undefined`, because a key can be absent. `readValue` excludes that `undefined` (2026-12-28), because `values` and `entries` return only the entries present, and a record cannot declare `undefined` as a value (§3.5)
- **Rejected: constrain `val` for every record.** What a record is assignable to depends on its keys: `number | undefined` under a string key, and a class instance for a key Val
- **A plugin for a record can call `implTrait` (2026-12-29),** as one for a Val can. `use` rejects it on a record that does not declare the trait. The function passed to `implTrait` cannot return a member with a name that a record's companion has, in a plugin of any kind (§15.1)
- **An `Impl` as the first type argument cannot take `"record"` as the kind,** because `"record"` reads the argument as entries. A `Val.Record` that declares the trait can be the argument, and the plugin then applies to that record alone. `CompanionBuilderState<unknown, "record"> & { val: Impl<Tr> }` accepts every record that declares the trait
- There is no type argument for the draft (see "A generic plugin cannot write a field")
- `CompanionBuilderState` and `CompanionBuilder` are exported at the top level (2026-12-26; previously under `Val.*`), for an annotation such as `S["sealed"]` and for a function that wraps `schema` (§22)
- `CompanionPlugin` is exported as a merged type and namespace (`src/lib/namespace/plugin.ts`), matching `Val`, `Enum` and `Trait` (§18, 2026-12-26). **Withdrawn 2026-12-26: `createCompanionPlugin`**

**Rejected: `Val.plugin`, `Val.Record.plugin` and `Enum.plugin`** (user). Most functions in the `Val` namespace work on a Val, and none works on a companion, as a plugin does. `schema` is a free function too.

**Rejected: one call, `createCompanionPlugin(f)`.** TypeScript does not infer `F` where the caller gives the first type argument.

## `CompanionBuilderState<C, Kind>`

2026-12-29 (user). `CompanionBuilderState` takes the type arguments of `CompanionPlugin.create`, with the same check and the same default for `Kind`. Before, a record plugin that declared its own `S` constrained `key`, `readValue` and `readPayload` by hand. Without `readPayload`, it could not `use` a plugin created for the same record.

```ts
<S extends CompanionBuilderState<Record<string, number>, "record">>(b: CompanionBuilder<S>) => …
<S extends CompanionBuilderState<{ name: string }>>(b: CompanionBuilder<S>) => …
<S extends CompanionBuilderState<unknown, "enum">>(b: CompanionBuilder<S>) => …
```

- For a record, it takes one record type, as `Val.Record` does, not a key and a value (user)
- Without arguments, it constrains nothing, as before. A key that the arguments do not cover is still intersected by hand
- A field of a `val` intersected by hand is writable unless it is declared `readonly`, as before (type-hunt). The type arguments add `readonly` at every depth, and `api.md` says that an intersection does not
- It replaces the internal `StateFor`, so `CompanionPlugin` and a handwritten `S` share one constraint. The interface with the `never` write types is the internal `AnyState`
- valof-lint's `no-data-type-outside-valof` accepts a data type or a `Payload<…>` alias in its type arguments, as in those of `CompanionPlugin` (§15.1)
- **Rejected: type parameters on the interface itself.** TypeScript then compared two states by their type arguments, and `CompanionPlugin<C, Kind>` failed to compile, because `unknown` is not assignable to a `C` that is not known yet
- **Rejected: derive what the function passed to `implSeal` receives from `val`,** as `Unbranded<S["val"]>`, and drop `readPayload` for a Val. A plugin that constrains `readPayload` alone no longer compiled, and a record still needed `readPayload`
- **Rejected: derive a record's `readPayload` from `key` and `readValue`,** as `{ readonly [K in S["key"]]: S["readValue"] }`. `S["key"]` is not known inside a plugin, so the entries read as `unknown`
- **Rejected: derive `key` and `readValue` from `readPayload`.** `readValue` can be derived, and `key` cannot. Inside a plugin, `keyof S["readPayload"]` is not known to extend the required key, so for a record keyed by a Val `Id`, `keys(self)` is not an `Id[]`, and `use` accepted a plugin that requires `Record<Id, number>` on a record with plain string keys

## `CompanionPlugin`

2026-12-25 (user). The entry exports the type of a plugin, for a plugin written without `createCompanionPlugin`. It takes the same type arguments, with the same check (`Requirable`), and `createCompanionPlugin` constrains its function with it.

- `(…) satisfies CompanionPlugin<C>` infers `b` and `self`, and keeps what the plugin adds
- `<P extends CompanionPlugin<C>>(plugin: P): P` types a function that takes a plugin. Without `C`, it rejects a plugin that requires anything of the Val
- **`use` rejects a variable annotated with it.** The function type returns `Plugged<unknown>`, so what the plugin adds is lost. The JSDoc and the book say so

The internal `Plugin<S, A>` keeps its name. It takes the builder's state, which a user does not write.

## What a plugin requires follows the rules of a payload

2026-12-24 (user). The first type argument of `createCompanionPlugin` is what the plugin requires of a Val. It is checked by the rules of a Val's payload (§3), with the same messages except for an index signature at the root (below):

```ts
// type error: a key cannot be optional; write `k: T | undefined`
const guard = createCompanionPlugin<{ name: string; nick?: string }>()((b) =>
  b.implSeal((v, seal) => (v.nick === "a" ? undefined : seal())),
);
```

Before, `use` accepted this plugin on a `Val<"Name", { name: string }>`, and `v.nick` could hold any value. The optional key is rejected in a plugin that does not call `.implSeal` too, because rejecting it loses nothing (user).

The check is the constraint of the type argument (`Requirable`), so the error is reported there. A requirement describes a part of a payload, so `Loose` first removes what a payload cannot declare and a Val can satisfy without hiding a value:

- `unknown` at any depth, as in `{ id: unknown }` and `{ tags: readonly unknown[] }`
- a nested index signature of `unknown`, as in `{ at: Record<string, unknown> }`
- an `Impl`, at the root or in a field

The other rules apply unchanged. Four results need a reason:

- **An index signature at the root infers `"record"` (2026-12-26),** and `Requirable` checks it as a record's entries, rejecting any listed key beside it. Where its key is a `number` or a `symbol` and its value `unknown`, only `use` rejects it
- **For `"record"`, the check reads each key and value** as `Val.Record` does (§3.5), and accepts a value of `unknown`. Listed keys are rejected, because no record satisfies them
- **A type parameter is rejected,** as in `<C extends { name: string }>() => createCompanionPlugin<C>()`. `Payload` rejects one too. A type parameter as the kind is rejected too, unless the first type argument is `unknown`
- **`SeedOf<User>` is rejected where the payload has a nested object,** with a message about symbol keys, because `SeedOf` adds a symbol key to that object. `Payload` rejects it too. Pass `User` itself

**Rejected: accept a union of objects for an enum, and a union of Vals in a field** (type-hunt). If `createCompanionPlugin` accepted the union below, `use` would report no error either, and `size` would throw at run time on a Square:

```ts
type Two = Enum<"Two", { Circle: { r: number }; Square: { r: string } }>;
const reads = createCompanionPlugin<{ _tag: "Circle"; r: number } | { _tag: "Square" }, "enum">()(
  (b) => b.impl(() => ({ size: (self) => ("r" in self ? self.r.toFixed(1) : "none") })),
);
Enum.companion<Two>().use(reads);
```

A Square has an `r` that the requirement does not mention, and `"r" in self` narrows `self` to the Circle. A union of Vals narrows the same way. The first version accepted both, because an enum's value is one of its variants, and because a Val can satisfy `{ price: Dollar | Yen }`. To branch on the variants, pass the enum itself as the requirement.

**Rejected: `plugin: F & NoInfer<HidesKey<C, unknown>>`.** It costs less (plugin +129 instantiations, `index.d.ts` +0.05 kB), but reports the error on the function, and checks optional keys alone. `HidesKey` was removed later that day (§6.7).

Cost: plugin 64,021 → 64,540 instantiations, `index.d.ts` 152.01 → 152.93 kB, within the budgets.

## A builder type without conditionals on the Val

A generic plugin is checked before its Val is known. `ValBuilder` is an intersection of conditional types over `V`, and TypeScript leaves those unresolved, so `seal` is not visible inside a generic plugin that takes a `ValBuilder`. `CompanionBuilder<S, A>` (`src/lib/plugin.ts`) is a second description of the same steps:

- `S` holds what the chain has set up where the plugin is applied. `A` holds what the plugin has registered, and is concrete even inside a generic plugin, so the order of the steps and the names are checked there
- What needs the Val (the seal's parameter, the traits it declares, the names already taken) is checked by `use`, in `Pluggable`. While `A` is being inferred, `Pluggable` must return `unknown`. Any other result keeps TypeScript from inferring the type parameter of a generic plugin
- Which functions a step passes depends on `S["kind"]`, looked up in an interface (`Gates`), because a lookup by key resolves once the plugin constrains `kind`, and a conditional does not. `patch`, and `create` after `implSeal`, are conditionals on `S` all the same (see "What a step inside a plugin receives")

**Rejected: pass an object `{ implSeal, implCreate, … }`.** A generic seal's return type is lost, and reads as `unknown`.

**Rejected: write no `use`, and pass each part of a plugin to its step** (`.implSeal(p.seal).implAssoc(p.members)`). TypeScript accepts it today, and every use repeats the wiring.

**Rejected: one type parameter for each part, `<V, P, R, C>`** (user). A plugin would list the ones it does not use.

## The write type of a `CompanionBuilderState` key is `never`

TypeScript checks a value assigned to `S["payload"]` against the constraint's property, not against `S`. With `payload: unknown`, a generic plugin could call `seal(5)`. Each key is an accessor pair, `get payload(): unknown; set payload(value: never)`, and the assignment is checked against the setter. Separate type parameters do not have this hole, since nothing is assignable to a bare one.

## What a step inside a plugin receives

A step inside a plugin receives the members of the plugin's earlier steps. The chain's own members are not in its types, because the plugin is written before the chain is known.

`impl` can be written any number of times (§15.4), so the chain can still call `impl` after a plugin that calls it. Until 2026-12-24, `impl` came once, and a plugin's was recorded as `implAssoc` so that two plugins with members could be combined.

The types of `create` and `patch` depend on what the plugin is applied to (2026-12-26):

- **After the plugin's `implSeal`, `create` is `undefined` on a Val or a record,** which has no default `create`. Until 2026-12-26, it was typed as a function that takes no valid argument, so `create.nocopy` was accepted and threw at run time. The type is a conditional on `S["args"]`, so a generic plugin that calls `implSeal` cannot call `create` without registering one, not even for a variant, which has a default `create`
- **An inline plugin cannot call `patch` on a Val whose payload is a primitive or an array,** which has no `patch` at run time. A generic plugin still can (see "A generic plugin cannot write a field"). Its type is `never`, not `undefined`, because with `undefined` every call of `patch` in a generic plugin is an error

## `option` in a plugin

`b.option<Private<"seal"> | Unpatchable<"id">>()` adds options to the companion, as the chain's own `.option` does (§6.12, 2026-12-24).

- **In the plugin, `Private` takes any name the companion can hide (2026-12-27),** including members registered by the chain or another plugin, with no special case for `"fromRaw"`. `b.option` comes before the plugin's other steps, whatever the chain took before the plugin (2026-12-26, §6.12). Until 2026-12-27, `.use` restricted a plugin's `Private` to `"seal"`, `"create"`, `"fromRaw"` and the plugin's own members
- **`use` checks the keys and names it cannot hide, and `build` checks registration.** `Pluggable` rejects `Unpatchable` after a member (2026-12-26, §6.12), a key of `Unpatchable` that the payload lacks, `Private<"seal">` on a record or a variant, and `Private` with a trait's member. `Unregistered` in `build` rejects a name in `Private` that no step registered. The plugin's own declaration does not compare the keys with `CompanionPlugin.create`'s first type argument, so a plugin that gives no type argument can still list `id`
- **The plugin's later steps, and the plugins it uses, receive a `patch` without the `Unpatchable` keys.** An inline plugin knows the Val, so its recipe could otherwise write them. `Without` reads only what the plugin registered, so it resolves before the Val is known
- A plugin on a variant adds its options to that variant alone. On an enum, the enum's `Private` hides a member on the enum and on every variant that registers it (except a variant's trait member, 2026-12-27)

## At run time

A variant's step returns the enum's builder, so a plugin given the variant's builder would continue on the enum. `use` passes a separate builder with no `build` method. The builder stores what its steps record under a module-private symbol (2026-12-27; previously a `build` method returned the recorded state), and `use` registers the recorded state.

## A generic plugin cannot write a field

A plugin that declares a field's type can be wrong about it. With `{ n: number }`, it applies to a Val whose `n` is an `Age`, and an assignment to `n` in `patch` would skip `Age`'s seal. `use` receives the plugin's result, not its constraint, so it cannot check this.

The draft's key in `CompanionBuilderState` is therefore a symbol that the entry does not export (user, 2026-12-24), and its type stays unresolved inside a generic plugin. A recipe there cannot read or assign a field, unless it narrows the draft itself, as with `typeof d === "object" && d !== null && "age" in d`. An inline plugin, `.use((b) => …)`, knows the Val, and its recipe is checked as by hand, except that `"id" in d` brings back a key `Unpatchable` removed, typed `unknown`. A member that changes a field belongs in the companion's own `impl` (below). **Withdrawn 2026-12-25: it belongs in a trait's implementation** (user).

**Withdrawn 2026-12-24: a public `draft` key.** Its JSDoc told the user to write each field's exact type, and nothing checked it. The draft leaves out the `Unpatchable` keys, rather than holding them read-only, because a read-only property is assignable to a writable one. With read-only keys, a plugin constrained to `{ draft: { id: string } }` could have written an `Unpatchable` `id`.

### `seal` and a record's `set` do not take a field the plugin wrote, 2026-12-25 (user)

`seal` had the same hole. With `{ readonly name: string }`, `seal({ ...self, name })` was accepted, and skipped the seal of a `name` that is a Val. TypeScript types the spread as `S["val"] & { name: string }`, and `seal` took `S["payload"] | S["val"]`. A field the plugin did not declare passed too.

- **`seal` takes `S["payload"]` alone, and `payload` stays unconstrained.** No object a generic plugin builds from `self` is assignable to it
- **The function passed to `implSeal` receives `S["readPayload"]`,** which the requirement constrains. A plugin cannot seal another value there, because the default seal takes no argument (§6.7)
- **`values` and `entries` return `S["readValue"]`, and `set` takes `S["value"]`.** Only a plugin for `"record"` alone receives `set`. Before, `set` accepted `{ ...value, name: "" }`, where `value` came from `values(self)`
- **A plugin can still seal a payload it receives from outside,** as a schema's output typed `S["payload"]`. `use` compares the schema's output type with the Val's payload
- **What it costs.** `seal(self)` is a type error, and so is a `set` of a value read from `values`. Neither call would check anything new
- **A member that changes a field belongs in the companion's own `impl`.** A trait can declare it, but a trait's member cannot return `Self` (§15.1), so the plugin that calls it does not get the Val

What stays open:

- A generic plugin that calls `patch` is accepted on a Val whose payload is a primitive or an array, and the call throws at run time. `use` receives what the plugin registered, not which functions its members call
- `seal` accepts `Object.assign({}, payload, { name: "" })`, and a spread after `typeof payload === "object"`, where `payload` is typed `S["payload"]`. `patch` has the same hole through narrowing, and so does a record's `set` with a value typed `S["value"]` (type-hunt, 2026-12-29)
- A plugin that constrains `payload`, `sealed` or `source` itself and is passed to `use` without `CompanionPlugin.create`. The JSDoc says to constrain `readPayload`
- `{ ...self, name }` is still an `S["val"]` (type-hunt), so a member can return it as the Val, or pass it to `patch` or to a record's `delete`. A generic function written by hand, `<T extends { name: string }>(x: T) => ({ ...x, name: "" })`, has the same hole

**Rejected: compare the plugin's declaration with the field's type in `use`.** It does not see a field the plugin replaced without declaring it, and rejects a plugin that only reads `name`.

**Rejected: pass no `seal` to a plugin's steps** (user). A plugin could not add `fromRaw`.

**Rejected: find the spread in valof-lint.** The types reject it.

**Rejected: a `seal` generic over its argument,** which compares it with the payload by identity. It left the record's `set` open.

**Rejected: treat `"record"` alone as `"val" | "record"`** (user), so that no plugin receives `set`. A plugin could pass `"record"` as the kind, but could write almost no member that reads the entries.

## The declaration must compare equal to the builder

`check-dist --compat` compares each builder with its emitted declaration (§18.5). Three forms broke it:

- A variant's state whose keys depend on what the plugin registered. The builder maps over the variants with an `as` clause that reads those keys, and TypeScript compares such an unresolved clause by reference. `VariantAdded` writes every key. `seal`, `create` and `assoc` hold `unknown` where the plugin did not take the step
- `PluginSeal` as a distributive conditional. The declaration writes it out with another `infer`
- A union that each step adds to, and an `infer` that depends on what a step adds. The first form of the options used both (§6.12)

## Name

- `CompanionBuilder` (user, 2026-12-25), for the builder a plugin receives. The type that `Val.companion` returns had this name, and is now `ValBuilder`. A section written before 2026-12-25 may use `CompanionBuilder` for `ValBuilder`
- **Withdrawn 2026-12-25: `Steps`** (user). The names `Steps` and `BuilderState` do not show how the two differ
- `CompanionBuilderState` (user, 2026-12-25), for the state `S` of a `CompanionBuilder<S>`. Its `sealed` depends on the steps the chain took before the plugin, so it describes a state. The name is long, but a plugin created with `createCompanionPlugin` rarely declares `S`
- **Withdrawn 2026-12-25: `BuilderState`** (user). `CompanionBuilderState` is longer, and clearly the state of a `CompanionBuilder`
- **Rejected: `CompanionBuilder` for the state.** The state has no `.impl` or other step
- **Rejected: `CompanionState`** (user). After `.build()` the companion is fixed, and has no state
- **Rejected: `Host`** (user). It does not say what it refers to
- **Rejected: `Target`.** It suggests the finished type, not a state
- `CompanionPlugin.create` (user, 2026-12-26), matching the merged type and namespace shape of `Val`, `Enum` and `Trait` (§18). Sections written before 2026-12-26 may use `createCompanionPlugin`
- **Withdrawn 2026-12-26: `createCompanionPlugin`** (user, 2026-12-25). A plugin extends a companion under construction, whether of a Val, a record or an enum. Replaced by `CompanionPlugin.create`
- **Withdrawn 2026-12-25: `createPlugin`.** It does not say what the plugin applies to, and valof-lint is a plugin for oxlint and ESLint
- **Rejected 2026-12-26: `createCompanionRecipe`** (user). It was proposed because "Plugin" sounds too grand for a function that only calls the builder's steps. But the docs have a chapter on plugins, and the title "Plugins" is easier to understand than "Companion Recipes". The function passed to `patch` is also called a recipe
- **Rejected: `createCompanionPreset`.** A preset suggests default values that the user can override
- **Rejected: `createCompanionMixin`.** A mixin suggests inheritance, and how a mixin differs from a trait is unclear
- **Rejected: a plugin named `use…`,** such as `useSchema`. React's lint rules treat it as a hook

## What a plugin cannot be checked for

- An interface that extends `CompanionBuilderState` replaces a key's `never` write type with its own. The JSDoc says to intersect instead

## What valof-lint does not read

valof-lint reads a chain as syntax, and does not read what a plugin's steps register. No finding is wrong because of it. The effects:

- `no-unused-member`, `no-hidden-shared-state-in-impl` and `no-hidden-optional` do not cover a member a plugin adds
- For a Val whose seal a plugin registers, `no-bypassed-companion` says that `User.seal` is "the constructor for it", not that it "checks the payload"
- For a declared trait a plugin implements, `no-unused-member` counts a read for the trait's default (§15.1)

## Cost

- `index.d.ts`: +15 kB for `use`, so its budget went from 132 to 144 kB. The comments on the types a user never writes are `//`, which the declaration drops
- `Val.companion`: +23 B gzipped, within the budget. A plugin's builder was the companion's own `builder` with another `build` (replaced with a module-private symbol on 2026-12-27)
- `createCompanionPlugin`: +0.6 kB of `index.d.ts` after shorter JSDoc on `use`, `CompanionBuilderState` and `CompanionBuilder`, so its budget went from 152 to 153 kB. `Val.companion`'s bundle does not change
- `CompanionBuilderState<C, Kind>`: `index.d.ts` 163.97 → 163.99 kB, within the budget, after shorter JSDoc on it. Instantiations of the plugin fixture: 68,703 → 68,712
