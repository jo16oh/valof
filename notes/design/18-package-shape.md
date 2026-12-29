# 18. The shape of the package, 2026-10-19

**`Val` / `Enum` / `Trait` became namespaces,** the same shape as byethrow's `Result`. While they were objects, a
user's bundler cannot drop unused members. As a namespace, `Val.sealer` becomes a direct reference,
and unread members are removed.

To share the name with the type, import the namespace and export it together with a local type of
the same module.

```ts
// src/val.ts
import * as Val from "./namespace/val.ts"; // export { companion, of, unwrap } from "../val.ts"
type Val<K extends string, T, Tr extends AnyTrait = never> = /* … */;
export { Val };
```

- **`export * as Val` and `export type { Val }` cannot coexist.** TS2300
- **`export type Val` and `import * as Val` do not merge either.** TS2395. Make it a local
  declaration and export it with `export { Val }`
- **`val.ts` and `namespace/val.ts` import each other circularly.** Namespace members are read only at call
  time, so evaluation order causes no problem

## 18.1 tsc emits the runtime entries file by file

**Bundling with Rolldown makes it bigger.** The library build turns the namespace into an object with
getters (`__exportAll({...})`), and the user's bundler cannot drop its members. Measured, the base went
from 925 to 997 B (+72 B). `unbundle: true` still goes through `__exportAll`.

**Bundling the `.d.ts` changes type names.** The merged type and namespace become `val_d_exports`,
which shows up in users' type errors.

```
Type 'val_d_exports<"X", { a: number; }>' is not assignable to type '0'.
```

`index` and `experimental` are emitted by `tsc -p tsconfig.build.json`. The lint side stays on
`vp pack`. `customExports` adds the two to the `exports` that `vp pack` writes. In tsc's output,
`import * as Val` stays as written, and type errors still say `Val<…>` (5.9 / 7.0). Instantiations
do not change (core 5,814 → 5,810).

| Production gzip        | Before  | After   | Diff |
| ---------------------- | ------- | ------- | ---- |
| `sealer` + `companion` | 925 B   | 884 B   | -41  |
| + `Val.of`             | 939 B   | 906 B   | -33  |
| + the two `Enum` ones  | 1,418 B | 1,377 B | -41  |
| + `Trait.companion`    | 1,016 B | 973 B   | -43  |

The `Enum` and `Trait` increments barely change (-2 B or less), because every member only calls the
same internal function. We aligned them anyway. There is one shape, and members added later cost
only those who use them.

- **Rejected: exporting the namespace as a const (`export const Val = …`).** The namespace materializes as an object, growing to 979 B
- **Rejected: keep Rolldown, with a plugin that makes `src/namespace/*.ts` separate entries and treats them
  as external.** The type and namespace merge would move to a type alias in `index.ts`, duplicating
  the JSDoc
- **Rejected: ship `.ts` instead of emitting `.d.ts`.** `skipLibCheck` does not apply to `.ts`, so
  the library's source would be checked under the user's settings. valof's types assume
  `exactOptionalPropertyTypes` (§3.5). Node's type stripping refuses `.ts` in `node_modules`

**The library moved to `src/lib`, 2026-11-14.** `src` holds `src/lib` (the library), `src/lint` (the linter) and
`src/shared`, as `lib.rs` and `main.rs` sit side by side in a Rust crate. `tsconfig.build.json`
takes `rootDir: "src/lib"`, so `dist` keeps its layout. `dist/index.js` and the `internal/*` paths
that users' declaration output references do not move.

## 18.2 The bundle-size base is `Val.companion`

`Val.of` is an escape hatch, so it stays out of the base. `Val.of` and `Val.unwrap` were added to
every bundle. On 2026-10-21 `Val.sealer` was removed (§6.12), and the base became `Val.companion`
alone.

An entry reads a member, as in `Val.companion`. `console.log(Val)` keeps the whole namespace and
pulls in Rolldown's runtime too, measuring a shape that differs from users' code.

## 18.3 The declaration budget goes to 96 kB

tsc indents with four spaces, and tsdown used tabs. The same types went from 64.1 to 64.7 kB, 686 B
over 64 kB. Following §16's "what we want to catch is a multiplying accident", we raise it. Enum and
path (§15.3) would force a raise anyway.

- **Rejected: post-process leading spaces into tabs.** At 64,972 B it fits in 64 kB, but it saves
  only about 1.1 kB, and that affects only download and parse time
- **Rejected: minify the `.d.ts`.** Removing JSDoc brings it to 26.7 kB, but the hover explanations
  disappear. Squeezing only whitespace makes the declarations unreadable when go-to-definition opens
  them

**The declaration budget goes to 146 kB, from 144 kB, 2026-12-24.** `Val.Record.From` (§8.3) takes `index.d.ts` from 143.93 to 145.51 kB.

**The declaration budget goes to 150 kB, from 146 kB, 2026-12-24.** `schema` (§22) takes `index.d.ts` from 145.93 to 149.54 kB.

**The declaration budget goes to 156 kB, from 154 kB, 2026-12-27 (user).** Each file of types moved out of `val.ts` (§9) adds its own imports and
exports to the declarations. `mismatched.ts` adds 156 B. Together with `kind.ts` (#385), it takes `index.d.ts` to 154.04 kB, over the old
budget. More files will follow, so the budget leaves room for them.

**The declaration budget goes to 159 kB, from 156 kB, 2026-12-28.** The move of the types out of `val.ts` (§9) takes `index.d.ts` from 153.89 to 158.44 kB.
The 15 new files add imports and exports, and no new type.

**The declaration budget goes to 161 kB, from 159 kB, 2026-12-28.** The move of the types out of `enum.ts` (§9) takes `index.d.ts` to 160.48 kB.

**The declaration budget goes to 162 kB, from 161 kB, 2026-12-28.** The move of the types out of `trait.ts` (§9) takes `index.d.ts` to 161.91 kB.

**The declaration budget goes to 164 kB, from 162 kB, 2026-12-28.** `toSchema` (§22) takes `index.d.ts` to 163.35 kB.

## 18.4 The `internal/*` that users' declaration output references, 2026-10-25

**With `declaration: true`, exporting a companion was enough to make a user's declaration output
fail.** It happened with `moduleResolution` set to `bundler` and to `nodenext` alike. The inferred
type references types that no entry exports.

- Companions and builders of Enum, Trait and `implTrait` failed with TS2742 / TS2883, on
  `Unbound`, `Unsealed`, `CallBuildFirst` and others
- A companion given `PrivateSeal` failed with TS4094

**`exports` gained `"./internal/*": "./dist/*.js"`.** A user's declaration output then reads:

```ts
readonly dyn: import("valof/internal/val").CallBuildFirst;
```

The build regenerates `exports` in `package.json`, so the entry goes in `customExports` in
`vite.config.ts`. This subpath is outside semver, and users are not meant to import from it.

**It stays out of the user docs.** Its absence from the docs itself shows that it is not public API.
We first wrote "outside semver" in `api.md`, then removed it because it does not concern users.

**Rejected: export the referenced types from an entry.** Internal paths are easier to see as one line
in `package.json`'s `exports`. An entry's exports stay the list of public names. This was not decided
after a deep comparison.

**`PrivateSeal` and `PrivateCreate` became the classes themselves.** They used to be type aliases of
an unexported class (`PrivateSealPhantom`). Declaration output expands an alias without type
arguments into the class, and a user's `.d.ts` cannot name an unexported class, so it becomes an
anonymous class with a private member and fails with TS4094. `Unpatchable<K>` has a type argument and
is emitted as an alias (`[Unpatchable<"id">]`, confirmed on 7.0). `PrivateCreate` came in with the
same shape in #87, so it got the same fix.

On 2026-12-24, `Private<K>` replaced both (§6.12). It is a class the entry exports, and declaration output writes it by name. `VariantOptions` was removed from the entry the same day.

The check changed too (§10.1).

## 18.5 Keep users' declaration output from cutting types to `any`, 2026-11-03

**On TypeScript 7.1, exporting `Trait.companion<…>().impl(…)` failed with TS7056.** When a printed
type nests deeper than 10 levels, 7.1 now reports an error where it used to silently write
`/*elided*/ any` (microsoft/TypeScript#64461, an intended change). In users' `.d.ts` on 5.9 / 6.0 /
7.0, that spot had become `any`.

**It happens only when a builder without `.build()` is exported with its inferred type.** A companion
after `.build()` was emitted by name even before the fix. Holding the builder under another name
triggers `companion-mismatch`, so in code that passes lint, the only case left is an export with the type's
name that forgot `.build()`. Code that uses it gets a type error with the `CallBuildFirst` guidance, but
in a file that only exports, TS7056 appeared on the definition line before the guidance.

- **Trait**: `TraitBuilder` was `{…} & (Open extends true ? { impl } : unknown)`. After `impl`, the
  intersection collapsed to one member and lost its alias name, so it was printed structurally.
  `implAssoc` returns itself, so each step nested one level deeper
- **Enum**: the variant steps (`Shape.Circle`, after `.Circle.implSeal(…)` and so on) had failed with
  TS7056 since 5.9. Each step's return was wrapped in an unexported alias `After`. A user's `.d.ts`
  cannot name `After`, so it expanded and nested. The fixture exported variant steps only in the
  shape closed by an enum step, so the failure was hidden

**The fix: make them print by name.**

- `TraitBuilder` became a conditional type that picks between two interfaces by `Open`:
  `TraitSteps` (the steps every state has) and `TraitImplStep`, which extends it and adds `impl`. A
  user's declaration shows `import("valof/internal/trait").TraitSteps<…>` (§18.4)
- `After` was removed, and steps return `EnumBuilder<…>` directly. `VariantSteps` is now exported
  (`valof/internal/enum`)
- Type cost did not change (trait +5, enum -12 instantiations, `index.d.ts` +0.19 kB). The
  declaration emitted for ts-compatibility's `declarations.ts` went from 16.9 kB to 8.2 kB

**Rejected: an `extends` in which `TraitImplStep` overrides `implAssoc` as well.** Redeclaring a
generic `implAssoc` that differs only in its return type in the derived interface fails with TS2430.
Instead, the base takes `Open`, and `implAssoc` returns `TraitBuilder<Tr, G, Open, …>`.

**What we lost.** Before `impl`, hovers and errors show the builder as `TraitImplStep<…>`, not
`TraitBuilder<…>`. The error for writing `impl` twice shows only the name `TraitSteps<…>`, not a
structure listing the remaining steps. We considered renaming it `TraitBuilderBeforeImpl`, but
showing the name `TraitImplStep` as it is reads more clearly (the user's decision).

**Rejected: stop exporting the builders in the fixture.** The TS7056 for a forgotten `.build()` would
remain, and we could no longer have a check that watches for depth truncation.

**Rejected: put `impl?: never` on the closed state so the intersection does not collapse.** `impl`
would show up in completion, and the error for calling it would no longer say it does not exist.

**Remaining expansion.** Once every variant step is closed (after `.impl` and so on), the `VariantSteps` intersection in `Shape.Circle`
collapses to one member, so it is printed structurally. The steps
inside print by name as `EnumBuilder<…>`, so it does not nest, and it passes.

**Members print by name, 2026-11-18.** A member taken off a companion printed structurally. `Nocopy`
was not exported, so declaration emit could not reference it through `valof/internal/val` and printed its
recursive check in full. `export const seal = User.seal` emitted 504 kB on 7.0, and failed with TS7056 on 5.9 and 6.0, or
did not finish in a smaller program (§9). `patch` printed `Sync` and `Drafts` in full too, and changed its type
on the 7.0 round trip. `Nocopy`, `Sync` and `Drafts` are exported. `export const seal = User.seal` now emits 0.3–0.4 kB on
every TypeScript line, and a hover still shows the call signatures.

- **Rejected: name the default `seal` and `patch` as interfaces** (`DefaultSeal<V>`, `PatchOverloads<V, R, D>`).
  Emit passes on every line with them too, but a hover over `User.seal` would show `DefaultSeal<User>` in
  place of the call signature. Once `Nocopy`, `Sync` and `Drafts` were exported, neither interface was needed
- **The fixture.** `declarations.ts` exports `User.seal`, `User.seal.nocopy` and `User.patch`. Without the
  `Nocopy` export, `userSeal` and `userNocopy` fail. Without the `Sync` and `Drafts` exports, `userPatch` fails
- **Cost.** Instantiations unchanged, `index.d.ts` 121.21 → 121.23 kB

**The payload that a `Rec` references prints by name, 2026-12-28.** A member or function that returns `Val.unwrap(tree)`, where `tree` is a `Tree` (§3.7), with no return
annotation had `children: any[]` in its `.d.ts`, with no error. `Opened` wrote the payload out, and TypeScript cut the recursion
to `any`. For a `Rec` of a Val whose payload is an object, `Opened` now returns `RecPayload<Tree>`, and for a `Rec` of an enum, `RecEnumPayload<Expr>`.

- **A hover over `Val.unwrap(tree)` still shows the fields.** Only the payload of a `Rec` inside the payload shows as a name, where the hover used to show `...`.
  A hover over `Val.unwrap(tree).children` shows `RecPayload<Tree>[]`, where it used to show the fields of the first level
- **`RecPayload` maps over `keyof Declared<V>`.** A mapped type over a type parameter `T`, applied to `Declared<V>`, loses the name `RecPayload`
- **`RecEnumPayload` is a union with a member that always resolves to `never`.** Without that member, the `.d.ts` writes each variant out, with its phantom types
- **Remaining: an array payload that references its own Val,** as `Val<"List", Rec<List>[]>`, still becomes `any`, and so does a `Val.Record` whose values
  reference the record itself, as `Kids` with the entries `{ [k: string]: { sub: Rec<Kids> | null } }`. `Opened` writes both out with no name. TypeScript keeps no alias name for an array. An annotated return type, as `PayloadOf<List>`, avoids both
- **`VariantsIn` is exported.** `RecEnumPayload<Item>` references the enum `Item`. Where the module of `Item` does not export it, the `.d.ts` writes `Item` out, and 5.9 and 6.0
  failed with TS4023 on `VariantsIn`. Returning the enum itself failed the same way before. `hidden-type.test.ts` covers it, because the declaration
  of such an enum contains `any`, which the round trip rejects
- **What we lost.** On 7.1, for a `Rec<VariantOf<Item, "B">>` of an enum `Item` that its module does not export, the `any` starts one level earlier than before
- **Rejected: print the whole return type as `PayloadOf<Tree>`.** A mapped type at the root of `PayloadOf` would keep the name, but a hover over any `Val.unwrap` call would show `PayloadOf<…>` in place of the fields
- **Rejected: document that the user must annotate the return type.** The `any` is silent, so a user would not know to read about it
- **A function generic over the Val,** as `<V extends Tree | User>(value: V) => Val.unwrap(value)`, failed to emit, with TS7056 on 7.1 and a stack overflow of the compiler on 5.9 and 6.0.
  `Opened` was not exported. It moved to a file of its own, which exports it (#410), and the function's `.d.ts` now references it
- **The fixture.** `declarations.ts` exports `treePayload`, `exprPayload` and `payload`. Without `RecPayload` and `RecEnumPayload`, `treePayload` and `exprPayload` fail on 5.9, 6.0 and 7.1
- **Cost.** Instantiations unchanged, `index.d.ts` 163.63 → 163.97 kB

**The check.** ts-compatibility's fixture `builders.ts` exports every state of every builder with its
inferred type. If declaration output changes an export's type, the check fails that TypeScript line even with no compile error
(§10.1 "Declaration round trip"). At first the check searched the `.d.ts` for the string
`/*elided*/`.

**7.1 has been in the compatibility check since 2026-12-28.** The `typescript` devDependency, which the check runs as its 7.x
line (§10.1), moved from 7.0.2 to 7.1.2 (#398). Until then, the check left it out, at first because 7.1 was in beta. The spots
that 7.1 turns into TS7056 appear as `/*elided*/` on the earlier lines, so the check above caught them.

## 18.6 `AnyVal`, `AnyEnum` and `AnyTrait` are no longer exported from the entry, 2026-11-12

**No user code needs to know that a value is a Val without knowing which one.** A store or a
serializer that does not care which Val it holds takes the payload `Val.unwrap(v)` returns, which
fits a JSON type the user writes. The Val itself does not fit `{ readonly [k: string]: Json }`,
because the classes it carries (`Phantom` and `Verdict`) have no implicit index signature. A
primitive Val fits `Json`, and any Val fits `object`. Code that cares which Val it holds references
the Val's type, or calls its companion.

No user code needs an enum or a trait without knowing which one either. Code that uses a trait
references it, as in `Impl<Greetable>` or `Dyn<Greetable>`.

**What we lost: a generic over every Val, enum or trait.** `<V extends AnyVal>(v: V) => Val.unwrap(v)`
can no longer be written against the entry. `equals` and `Val.unwrap` still take any Val.

**A user's declaration output is unaffected.** Exporting `equals` or `Val.unwrap` under a name of
the user's own emits `import("valof/internal/val").AnyVal` (§18.4). ts-compatibility checks that
output for `equals` on every TypeScript line.

We found no other inferred type in a user's exports that references one of the three. Exporting
`Enum.companion` itself does, but it already fails with TS4023 on `EnumKey`.

## 18.7 The entry exports only the types a user writes, 2026-11-18

The entry stopped exporting `Companion`, `CompanionBuilder` (now `ValBuilder`, §21), `EnumBuilder`, `EnumCompanion`,
`TraitBuilder`, `TraitCompanion`, `Members`, `NameOf`, `SharedOf`, `TagOf` and `SeedFor` (user).
`Draft` was removed from the entry the same day (§6.2 "A recipe goes inline").

**The builder and companion types were exported for a user's declaration output, which no longer
needs them.** The comment in `index.ts` said that without a name TypeScript inlines the structure.
Since §18.4 a user's `.d.ts` references them through `valof/internal/*` instead. A probe that dropped the
six builder and companion types from the entry found the consumer's `.d.ts` 229 B longer, from the longer paths, with nothing
inlined. ts-compatibility passes on every TypeScript line. Its fixture wrote four of them, and `Members`, `SharedOf` and `TagOf`, by name only to guard the
exports. Those lines were removed with the exports.

**The others only restate a declaration.** `NameOf`, `SharedOf` and `TagOf` return types the
declaration already states. `Members` constrains the members a user writes inside `Trait<…>`. `SeedFor` is a variant's `create` input. A variant's seal input is
`SeedOf<VariantOf<E, N>>`, written the way a Val's is, and `api.md` lists that type in place of `SeedFor`.
`VariantsOf` stays, for `keyof VariantsOf<E>`.

**`Empty` is exported, 2026-12-29** (§12.5). Where an export's inferred type contains `Empty`, the `.d.ts` prints `import("valof").Empty`, which
resolves on every TypeScript line. A Val whose alias is not exported is written out in the `.d.ts`, where its payload is still
`Record<never, never>`, which `DeepReadonly` returns for an empty payload.
