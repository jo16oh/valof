# 21. Plugins: `use`

2026-12-24. `.use(plugin)` applies a function that takes the builder's steps and returns the result of the ones it calls.

```ts
const result = <S extends Val.BuilderState>(b: Val.Steps<S>) =>
  b.implSeal((v, seal): Ok<S["sealed"]> => ({ ok: true, value: seal(v) }));

const User = Val.companion<User>().use(result).impl(…).build();
```

The requirement (user): whatever can be written by hand in a chain can be written in a plugin too. So a plugin calls the same steps, with the same checks, and its functions receive the same `seal`, `create` and `patch`.

## A builder type without conditionals on the Val

A generic plugin is checked before its Val is known. `CompanionBuilder` is an intersection of conditional types over `V`, and TypeScript leaves those unresolved, so `seal` is not visible inside a generic plugin that takes a `CompanionBuilder`. `Steps<S, A>` (`src/lib/plugin.ts`) is a second description of the same steps:

- `S` holds what the builder has set up so far. `A` holds what the plugin has registered, and is concrete even inside a generic plugin, so the order of the steps and the names are checked there
- What needs the Val (the seal's parameter, the traits it declares, the names already taken) is checked by `use`, in `Pluggable`. While `A` is being inferred, `Pluggable` must return `unknown`. Any other result keeps TypeScript from inferring the type parameter of a generic plugin
- Which functions a step passes depends on `S["kind"]`, looked up in an interface (`Gates`), because a lookup by key resolves once the plugin constrains `kind`, and a conditional does not

**Rejected: pass an object `{ implSeal, implCreate, … }`.** A generic seal's return type is lost, and reads as `unknown`.

**Rejected: write no `use`, and pass each part of a plugin to its step** (`.implSeal(p.seal).implAssoc(p.members)`). TypeScript accepts it today, and every use repeats the wiring.

**Rejected: one type parameter for each part, `<V, P, R, C>`** (user). A plugin would list the ones it does not use.

## The write type of a `BuilderState` key is `never`

TypeScript checks a value assigned to `S["payload"]` against the constraint's property, not against `S`. With `payload: unknown`, a generic plugin could call `seal(5)`. Each key is an accessor pair, `get payload(): unknown; set payload(value: never)`, and the assignment is checked against the setter. Separate type parameters do not have this hole, since nothing is assignable to a bare one.

## `impl` in a plugin does not use up the chain's `impl`

`impl` comes once in a chain (§15.4), because the only benefit of several calls was reading siblings without annotations. If a plugin used it up, two plugins with members could not be combined (user). `StepsOf` records a plugin's `impl` as `implAssoc`: `implAssoc` ends the first half, because the plugin's members received the seal, and leaves `impl` available.

## At run time

A variant's step returns the enum's builder, so a plugin given the variant's builder would continue on the enum. `use` passes a separate builder whose `build` returns what its steps registered, and registers that.

## `patch` in a generic plugin

`S["draft"]` is the draft without its `Unpatchable` keys, rather than with those keys read-only. A read-only property is assignable to a writable one, so a plugin constrained to `{ draft: { id: string } }` could otherwise write an `Unpatchable` `id`.

## The declaration must compare equal to the builder

`check-dist --compat` compares each builder with its emitted declaration (§18.5). Two forms broke it:

- A variant's state whose keys depend on what the plugin registered. The builder maps over the variants with an `as` clause that reads those keys, and TypeScript compares such an unresolved clause by reference. `VariantAdded` writes every key. `seal`, `create` and `assoc` hold `unknown` where the plugin did not take the step
- `PluginSeal` as a distributive conditional. The declaration writes it out with another `infer`

## Name

- `BuilderState` (user). Its `sealed` changes as the chain goes on, so it describes a state
- **Rejected: `Host`** (user). It does not say what it refers to
- **Rejected: `Target`.** It suggests the finished type, not a state
- **Rejected: a plugin named `use…`,** such as `useSchema`. React's lint rules treat it as a hook

## What a plugin cannot be checked for

- A `draft` constraint wider than the Val's draft. A plugin constrained to `{ draft: { n: number } }` applies to a Val whose `n` is an `Age`, and can write an unsealed number. `use` receives the plugin's result, not its constraint. The JSDoc of `BuilderState` says to write the exact type
- An interface that extends `BuilderState` replaces a key's `never` write type with its own. The JSDoc says to intersect instead

## What valof-lint does not read

valof-lint reads a chain as syntax, and does not read what a plugin's steps register. No finding is wrong because of it. The effects:

- `no-unused-member`, `no-hidden-shared-state-in-impl` and `no-hidden-optional` do not cover a member a plugin adds
- For a Val whose seal a plugin registers, `no-bypassed-companion` says that `User.seal` is "the constructor for it", not that it "checks the payload"
- For a declared trait a plugin implements, `no-unused-member` counts a read for the trait's default (§15.1)

## Cost

- `index.d.ts`: +15 kB, so its budget went from 132 to 144 kB. The comments on the types a user never writes are `//`, which the declaration drops
- `Val.companion`: +23 B gzipped, within the budget. A plugin's builder is the companion's own `builder` with another `build`
