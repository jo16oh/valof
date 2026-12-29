# 6. Smart constructors and updates

## 6.1 A constructor that does not exist cannot be bypassed

**2026-10-21: `Val.sealer` is removed (§6.12).** No companion is callable any more, and `X.seal` is the only entry point. What follows records the time when the sealer existed.

Constructor generation moves to `Val.sealer`, separate from `companion`.

```ts
Val.sealer<Tags>(); // constructor (+ default behavior)
Val.sealer<User>().impl({ greet }); // constructor + behavior
Val.companion<Age>().implSeal(check); // behavior only. Not callable
```

**Origin, not detection,** decides whether a companion is callable. A sealer is a constructor, so whatever is built from it stays a constructor, and a companion built without a sealer is not a function at all.

```ts
export const Age = Val.companion<Age>().implSeal((n: number, seal) =>
  n >= 0 ? ok(seal(n)) : err("negative"),
);

Age(30); // This expression is not callable
Age.seal(30); // ← the only entry point
```

**Rejected: the gate approach.** The original plan was "do not return a constructor when the companion receives `from` or `new`". `HasSmartCtor<M>` detected whether the key was present and swapped the call signature.

```ts
(...args: ["User has a smart constructor. Use User.from() instead."]): never
```

It was implemented and worked, but deciding by origin removes the need for detection. `HasSmartCtor<M>`, `SmartCtorGuard`, the gate-only `new` and the return-type constraint on `CompanionMethods` all went away. The guarantee is stronger too. Under the gate approach, **the type error appeared, but the function existed and threw at run time**. Now no constructor exists, so there is nothing to bypass.

The two entry points differ only in their first call (`Val.sealer` or `Val.companion`). `.impl()` is the one way to add behavior, and the only choice left is the meaningful one: "does this type need a constructor?" §13.1 explains the two-step call.

## 6.2 `patch`

**There is no free-function `Val.patch`.** The runtime cannot identify the type, so it cannot dispatch to that type's seal. `patch` is a method on the companion instead.

```ts
User.patch(user, patch);
// internally, returns seal({ ...user, ...patch }) as is
```

- No custom seal → it goes through the default seal (a copy), so it returns `User`
- A custom seal → it returns `ReturnType<typeof seal>`

This closes the hole where "`patch` bypasses the smart constructor". It is part of the §6.8 invariant that every path that creates a value goes through the seal.

### No `patch` on a primitive or array Val

`Patch<T>` returns `never` for anything other than an object. At first that `never` passed straight through, so even the companion of `Val<"IsoDate", string>` had `patch`. **It appeared in completions although its `never` argument made it uncallable.** At run time it only threw a `TypeError`: a mistake the types should have stopped was deferred to run time.

`patch` becomes a conditional property, and the type drops it entirely when there is nothing to patch.

```ts
type PatchMethod<V, M> = [Patch<SeedOf<V>>] extends [never]
  ? Record<never, never>
  : { patch: ... };
```

The wrapped form `[...] extends [never]` stops the conditional type from distributing over `never` (distribution would collapse the whole conditional to `never`).

- The run-time `TypeError` guard stays. A call from JS that skips the types still needs it. Its role only drops from "main defence" to "last safety net"
- An array Val gets the same treatment. `Patch` cannot express an element-wise patch, so the right path is to rebuild the whole value with the constructor or `seal` (§6.4)

### `undefined` in a patch means "delete"

**Reversed, 2026-11-17.** `{ k: undefined }` and a function returning `undefined` set the field to `undefined`, and the key
stays. A key cannot be optional, so nothing is left to delete (§3.5 "Every key is required"). An entry of a `Record` is
removed by replacing the record.

| patch form         | meaning     |
| ------------------ | ----------- |
| key left out       | leave as is |
| `{ k: undefined }` | **delete**  |
| `{ k: value }`     | set         |

A patch is a `Partial`, so leaving out a key already expresses "leave as is". If `undefined` meant the same, **the same operation would have two forms, and nothing would express deletion**.

§3.5 removed `undefined` from the value space, so it is **the only value usable as a sentinel**. That one sentinel goes to "delete", which has no other way to be expressed.

The implementation gets simpler too. Spreading `{ ...user, ...patch }` produces "the key exists and its value is `undefined`", so **dropping the `undefined` keys after the merge is the deletion**. The patch needs no cleanup before the merge.

For reference: JSON Merge Patch (RFC 7386) uses `null` to mean deletion. This library allows `null` as a legitimate value, so it cannot do the same, but the idea of using a value outside the value space as the deletion sentinel is shared.

### Guarding against accidental deletion

Several layers guard against an unintended deletion in `patch(u, { nickname: form.nickname })` when `form.nickname` happens to be `undefined`.

**1. `undefined` on a required key is a type error.** The patch type splits optional and required keys.

```ts
type Patch<T> = { [K in Exclude<keyof T, OptionalKeys<T>>]?: PatchValue<T[K]> } & {
  [K in OptionalKeys<T>]?: T[K] | undefined;
};
```

**2. Deleting an optional key is a legitimate operation.** The field was declared as "may or may not be present", so deleting it is expected.

**3. With EOPT off, the seal still catches it.** With EOPT off, the types do not stop `undefined` on a required key. The result breaks the invariant, so a custom seal returns `Err`. **It fails loudly instead of breaking silently.**

A hole remains only for the combination "EOPT off and no custom seal". This is the same setup as §3.5, and the README's EOPT recommendation applies here too.

### A patch reaches any depth

With a shallow optional `Patch`, every deep update needs one spread per level of depth.

```ts
User.patch(u, { profile: { name: "x" } }); // type error: age is missing
User.patch(u, { profile: { ...u.profile, name: "x" } }); // written every time
```

React state updates do this every day, so a library that advertises interop has to close this gap. `Patch` became recursive, and `patch` became a deep merge.

```ts
type PatchValue<T> = [Patch<T>] extends [never] ? T : Patch<T>;
```

**A type with nothing to patch (a Val, an array, a primitive) is not merged.** An array or a primitive takes a value or a function, and a Val is replaced through a function (see "A function replaces", 2026-11-17). The optional / required split applies at every level through the recursion, so the guard against accidental deletion and the excess property check work the same at depth. No extra machinery was needed.

**Stopping the recursion at a Val follows from §6.8.** If a patch reached inside a nested value, it would produce a payload that the nested value's seal never received. The outer `patch` seals only the outer value.

The writer loses nothing. A nested value can be derived with its own type's `patch`, which goes through its own seal and keeps the references of untouched subtrees.

```ts
Shop.patch(shop, { city: (city) => City.patch(city, { name: "Osaka" }) });
```

The function returns the new value, and `patch` puts it in place without merging. It reaches the same result as a deep patch without skipping a single seal.

### Only an existing node can be merged

The recursive `Patch` allows a partial on the assumption that a node exists at that position. If none exists, the runtime replaces instead of merging, so **the partial becomes the value as is**.

```ts
Place.patch(place, { at: { x: 1 } }); // at is optional and currently absent
// { name: "p", at: { x: 1 } }        at.y is typed number, undefined at run time
```

A missing `Record` entry is the same. A node can be missing in three ways, and the discriminated union (§3.6) was one of them.

An optional key and a `Record` entry take **the whole value, through a function** (2026-11-17). The type does not know whether the node exists, so it errs on the safe side.

```ts
Place.patch(place, { at: (at) => ({ ...at, x: 1, y: at?.y ?? 0 }) });
```

`OptionalKeys` classifies a `Record` key as optional (`{}` is assignable to an index signature), so one place closes both cases. A required key always has a node, so it merges as before. The cost is that a partial update of an existing node writes the whole value too.

Until 2026-11-17 the type took the whole value as a plain object, and the runtime merged it into the node when one existed. A replacement that left out an inner optional key kept the old one, and under `exactOptionalPropertyTypes` nothing could remove it. The function makes the replacement explicit, so the runtime no longer merges there.

### The run-time boundary is `owned`. Withdrawn 2026-11-17

The brand is a phantom, so the runtime cannot read "this is a Val". It can read only where a node came from, and the copy in §4.1 already records that.

**An owned node is a value, not a patch, so it is replaced, not merged.** This is the run-time counterpart of "stop at a Val" in the types. The same rule replaces an existing subtree passed in, as in `{ owner: other.owner }`. That matches the intent.

In a payload that lost its record (one that went through `structuredClone` or a JSON round trip), a nested value falls back to a merge. The only breakage is "a replacement that leaves behind optional keys it should have removed", and correctness otherwise holds. The right fix is to seal the payload again before passing it.

**Withdrawn, because the mark records where a node came from, not the type of the field it is passed to.** This left two holes.

- **A merge into a nested Val.** A Val cloned by `structuredClone` has no mark, so it merged into the Val already there. The result is a payload the nested Val's seal never received, which breaks §6.8. "Correctness otherwise holds" above was wrong
- **A replacement by a partial subtree.** A subtree taken from another value has the mark, so it replaced the field. Where that subtree's type leaves keys out, required keys disappear while the type still declares them

```ts
type Settings = Val<"Settings", { theme: { color: string; font: string } }>;
type Overrides = Val<"Overrides", { theme: { color?: string; font?: string } }>;
Settings.patch(settings, { theme: overrides.theme }); // {"theme":{"color":"blue"}}: font is missing
```

### A recipe assigns to a draft, 2026-11-17

Replaces the patch object below ("A function replaces", "A patch reaches any depth", "Only an existing node can be merged").
`patch` takes a function that assigns to a draft of the payload, and seals what it assembled.

```ts
Shop.patch(shop, (s) => {
  s.owner.contact.email = "e@example.com";
  s.city = City.patch(s.city, (c) => {
    c.name = "Osaka";
  });
});
```

**A patch object could hide a key, and an assignment cannot.** A patch argument is partial by nature, so every key of the
payload is optional in its type, and a variable whose type leaves a key out can carry any value there. `rename(shop, input)`
forwarding `input: { name: string }` passed a hidden `city: { name: "raw" }` into a field typed `City`, and no seal of City
ran. Required keys (§3.5) close the hole in `seal` alone. An assignment is checked key by key, and the draft takes no object
argument to hide a key in.

- **A plain object field is a draft**, made when the recipe first reads it. A nested Val, an array and a primitive are
  returned as they are, and are read-only in the type. Assigning is the only way to change a value inside a recipe, which
  reads more plainly than a draft that also takes `push` (user)
- **A Val is no draft.** Its own seal never saw an edit inside it. The draft stops at a node the `Root` mark marks, and a
  write into it throws in development, where the node is frozen
- **Only the changed path is rebuilt.** A recipe that changed nothing returns the value itself. A draft inside an assigned
  value, as from `{ ...s.street }`, is swapped for the node it stands for, so an unchanged subtree stays shared
- **A draft is revoked after the recipe.** `delete` on one is a type error, since every key is required. A `delete` past a
  cast does nothing: the draft carries no trap for it, which saved 10 B (user, 2026-11-18). A cast that breaks a value is
  outside what Valof guarantees, so neither the runtime nor valof-lint checks it (user, 2026-11-18)
- **An async recipe is a type error.** Its writes after an `await` would land on a revoked draft. The recipe is a type
  parameter `F`, and `F & Invalid<…>` where it returns a `PromiseLike`. `Dual` cannot carry a generic function, so `patch` is
  written as two overloads (`PatchFn`). Rejected: a return type of `undefined` (rejects a named function returning `void`),
  `void & { then?: never }` (rejects a block body), and `R extends void` (accepts an async function).
  `F` is constrained to return `void`. The `PromiseLike` check stays, because a function returning a promise still fits
  that constraint. With `unknown` in the constraint, a return typed `unknown` passed (2026-11-18, §9)
- **`Unpatchable` keys are read-only in the draft**, and still readable
- **A recipe goes inline in the `patch` call** (user, 2026-11-18). `Draft` is not exported from the entry, as `Patch` is
  not. A recipe declared apart from the call needs its parameter's type written out, and that type can make writable a
  key the draft keeps read-only. To reuse a change, write a member that calls `patch` (`.impl(({ patch }) => …)`). A `Draft<User>`
  written with the Val itself had matched the draft only where no key was read-only, and the error did not name the fault
  - The type fixtures dropped their recipe declared apart, so core went 13,166 → 12,892 instantiations and enum 58,308 → 58,195
- **`Object.assign(draft, data)` is not checked.** TypeScript types its source as anything. valof-lint is to report it (§9)
- **A union of objects stays rejected.** A recipe sets one field at a time, so it could leave a value that is neither variant
- **`exactOptionalPropertyTypes` is no longer recommended.** It only mattered for `{ k: undefined }` in a patch object.
  Recommended again (user, 2026-11-18), because what goes wrong only without it is outside the guarantees (§1)
- **Cost.** Val 1.01 → 1.25 kB gzipped, so its budget went from 1.10 to 1.30 kB. core 9,598 → 9,288, trait 24,966
  → 24,966, enum 46,751 → 45,666 instantiations, `index.d.ts` 106.82 → 105.65 kB. Proxy access is slower than the spread
  merge: a shallow patch 209 → 272 ns, one level down 324 → 642 ns (Node 26, production). For a hot path, `seal` a spread of the value
- Writes are recorded in a `Map`. A null-prototype object was slower, and `{}` with `Object.hasOwn` was no faster. Sharing
  one handler across drafts saved about 5% for +40 B
- **Rejected: a function per field only** (`{ name: () => "b" }`). A spread of data beside a function (`{ ...extra, name: () => "b" }`)
  and a narrowed variable mixing both still hide a key, so the runtime still needs a check. A function hidden in a key runs
- **Rejected: a key passed as an argument** (`Shop.patch(shop, "name", () => "b")`). It closes the hole too, but seals once per
  field, and a deep change takes nested calls
- **Rejected: `patch` detached from the companion** (`Val.patch(shop, recipe)`, `patch(Shop, shop, recipe)`). The Val's type
  carries neither `Unpatchable` nor the custom seal's return type, and a value `Val.of` built has no record of its seal. The
  bundle would save only the draft (user, 2026-11-17)

### A function replaces, 2026-11-17. Withdrawn 2026-11-17

Replaced by "A recipe assigns to a draft" above.

**The caller says which operation it wants. A function receives the field's current value, and `patch` replaces the field with what it returns. An object merges.** The runtime checks `typeof value === "function"`, and reads no mark. A payload never holds a function (§3), so the two cannot be confused.

```ts
Shop.patch(shop, { city: (city) => City.patch(city, { name: "Osaka" }) }); // a nested Val
Shop.patch(shop, { staff: () => computed }); // shrinks the object
Shop.patch(shop, { tags: (tags) => [...tags, "new"] }); // from the current value
```

- A nested Val, and an object in an optional key, a `Record` entry or a field that may be `null`, take a function only. The type adds an `Invalid` member, so the error message shows the fix, `() => value`
- A primitive and an array take a value or a function. The same operation gets two forms, which "Rejected options" below once ruled out. The function form is accepted as the way to build a value from the current one (user)
- An optional key's function receives `undefined` where the key is absent, and returning `undefined` deletes the key
- **The function form closes** both holes above. It also closes the inner optional keys that an optional key's replacement could not remove, and the cost "a nested object cannot shrink" below
- **The function form costs** a breaking change. A Val passed as it is to a Val field is a type error. Setting a Val field to a value built elsewhere takes `() =>`: valof-lint's `CompanionSite.patch(site, { nameAt: () => Lines.at(lines, id.start) })`
- A plain object field takes no Val, in a `seal` argument or a patch (`NotVal`, a `?: never` on `PhantomBrand`). This reverses §9's 2026-11-06 items (user, 2026-11-17). A payload that needs a Val in a plain field is modelled wrong, and copying the Val's fields into a plain object costs little

**Adopted: a mark on a Val's root, as a safety net** (2026-11-17). A seal marks what it returns. A merge that reaches a marked node throws. The types reject a patch that merges an object into a Val, so only a path the types missed reaches the throw: a key that a narrower static type hid, or a Val held in a plain field after an upcast.

```ts
const view: { name: string } = other.owner; // owner.city: City is hidden
Shop.patch(shop, { owner: view }); // the merge reaches owner.city, and throws
```

The mark no longer chooses between merging and replacing, so the upcast that kept the second hole open below does not matter. It cannot tell a hidden key from a Val held in a plain field, so a plain object field takes no Val (above). A seal that receives a node another value holds copies the node's top level, so the mark is never set on a shared node. Development and production then agree.

One hole remains. A hidden key can still put an unsealed object where the value holds nothing to merge into, such as an absent optional key. `seal` has the same hole. The runtime does not know which fields hold a Val, so closing it takes a runtime schema (§9).

**Rejected: a mark on a Val's root, choosing between merging and replacing** (2026-11-16). It replaces only a node that a seal returned, so a subtree merges. A Val's root holds every key its own type declares, but not every key the field declares. A Val upcast to a partial plain type still replaces, so the second hole stays open. A seal that receives a subtree returns that node unchanged, so the root mark would be set on a shared node, or on none where the development build has frozen the node. Development and production then disagree. Every seal paid +10 to 20 ns for the extra private field (Node 26, production: seal 180 → 200 ns, nocopy 29 → 41 ns).

**Rejected: a lens** (`Settings.lens(s).theme.replace(t)`, `.connection.patch(p)`). It closes the same holes, but only if each `patch` is shallow. Otherwise `patch` must again choose between merging and replacing, one level down. That undoes "A patch reaches any depth". It also seals once per field, so an invariant across two fields fails between the calls, and its `patch` and `replace` can collide with field names.

**Rejected: a wrapper** (`{ city: Val.replace(city) }`). It reads as an operation run in place rather than a mark on the value, and it is longer than `() =>`.

### Cost: a nested object cannot shrink. Closed 2026-11-17

A function replaces the object (`{ staff: () => computed }`, see "A function replaces").

With merge as the default, an object cannot be replaced with one that has fewer keys. The Record-as-Map pattern in §8 suffers most.

```ts
Shop.patch(shop, { staff: computed }); // old entries remain
Shop({ ...shop, staff: computed }); // replacement goes through the constructor (§6.4)
```

No new API is added. `patch` merges plain objects all the way down and deletes with `undefined`. Replacing the whole value uses the paths that create values.

`{ staff: { u1: undefined } }` deletes a single entry, so the Map use case is easier to write than before.

### How the name became `patch`

Renamed from `with`. A breaking change in 0.4.0.

`Array.prototype.with` (ES2023) and the Records & Tuples proposal use `with` with the same meaning, so `with` looked right as JS vocabulary. **It reads correctly only when there is a receiver.**

```ts
arr.with(0, 9); // "arr, with index 0 set to 9"
Order.with(order, {}); // the preposition's subject moves into an argument and is left hanging
```

§1 decided to keep behavior outside the value, so a companion's first argument is the value. A word made for method syntax cannot be carried over unchanged.

`patch` is an imperative, so its verb form matches `equals` / `create` / `seal` / `of` / `unwrap`, and the name matches the argument type `Patch<T>`. A function named `with` no longer takes a `Patch`.

**The word also means a partial update, which is a further benefit.** HTTP `PATCH`, JSON Merge Patch (RFC 7386) and `git patch` all mean "apply a diff instead of sending the whole", which matches the deep-merge implementation. `with` said nothing about partial or whole. Only the deletion sentinel differs: `null` in merge patch, `undefined` in valof (§3.5).

### Rejected: the past tense (`patched`)

This option shows immutability in the name.

- **The companion form does not sound mutating.** `user.patch(...)` looks as if it changes the receiver, but in `User.patch(user, p)` `user` is an argument, and nothing in the call reads as the thing that changes. Nobody reads `Object.keys(x)` as changing `x`
- **The past tense helps only when a mutable twin exists.** Python's and Swift's `sorted()` mean something because `sort()` sits next to them. valof has no twin, so the name only makes the reader ask "is there a mutable version somewhere?". Scala's case class also uses `copy()`, not a past tense
- One member alone would be a past participle, breaking the consistent verb form

### Rejected options

- **An updater function as a patch value** (`{ profile: (p) => ... }`). The sugar works for one level only, and the same operation gets two forms. Adopted on 2026-11-17 as the only way to replace an object (see "A function replaces")
- **A path API** (`patch(u, "profile.name", x)`). Template literal types slow type checking and use up the d.ts budget, and the API grows. `path` (§15.3), a v2 candidate with companions in place of the string, was rejected on 2026-12-28

### Cost

Production gzip +43 B, d.ts +0.52 kB. The existing loop in `patch` becomes the recursive function `patched` as is, so the net increase is small.

At every level, `patched` returns the original node when nothing changed, so it preserves reference identity at a finer grain than before.

## 6.3 No Result type

neverthrow, Effect and fp-ts already exist, so this library does not provide one.

**`patch` works without one.** `patch` does not need to unwrap the seal's return value (the old value is already valid, so it merges and passes the result to the seal). Inferring the return type as `ReturnType<typeof seal>` is enough, and the library never needs to know what is inside a `Result`. It works with any Result implementation, home-made ones included.

## 6.4 Remove `update`

`update` and `patch` differed only in the shape they took. Both passed a payload to the same seal. Paths that pass the whole payload already exist: the constructor, and `seal` on a type with a custom seal.

```ts
User({ ...user, name: user.name.toUpperCase() });
Age.seal(age + 1);
const nearby = Path(path.filter((point) => point.y <= 5));
```

The boundary of `patch` stays. Only a plain object that can be deep-merged gets it, and an array, tuple or primitive does not.

**A bare companion offers no way to rebuild the whole value.** A companion that is neither a `Val.sealer` nor has `.implSeal` has no public construction path, yet `update` alone could replace the whole payload through the internal default seal. That was inconsistent as a capability boundary, and removing `update` makes it consistent. A type that creates values chooses a callable sealer or a custom seal.

Removed: `UpdateMethod`, `NoExtra`, the run-time `target.update` and the boolean `Ctors.fixed`. `fixed` became a type-argument-only operation (§6.10). Production gzip -30 B, d.ts -1.1 kB.

Users may now name a member `update`. It is no longer `never` in `.impl` and no longer in the linter's BUILTIN.

**The cost.** On a type with `fixed`, `update` kept the optional keys the callback left out (because the blind merge at the root had no key names). This behavior is not carried over. Delete with `patch(v, { k: undefined })`.

Rejected options: extending `patch` to arrays (`{}` would be a no-op and `[]` a whole replacement, so the meaning would depend on the payload's shape); making `undefined` in an array the deletion sentinel (it overlaps with the standard `filter` / `map`, and the spec would grow a distinction between holes and optional elements); letting `patch` take both a value and a callback (the same operation would have two forms).

## 6.5 Fix the first parameter of a method to the Val (`impl` / `implSeal`)

The `: User` in `greet(u: User)` was boilerplate on every method of every companion. Typing the index signature of `impl` as **a single function type** that starts with the Val turns on contextual typing, and the annotation becomes unnecessary.

```ts
type CompanionFns<V extends AnyVal> = {
  equals?: never;
  patch?: never;
  seal?: never;
  create?: never;
  [key: string]: ((value: V, ...rest: any[]) => unknown) | NonMethod;
};
```

`...rest` is `any[]` rather than `never[]` so that unannotated parameters after the first are not inferred as `never`. Assignability holds either way.

### Only "a single function type" works

Only one shape keeps contextual typing alive. Every alternative failed when measured:

| shape                                                  | result                                                                                                                           |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| add `AnyFn` to a union to let `from` through           | two candidate signatures, and contextual typing disappears                                                                       |
| an F-bounded mapped constraint `M extends Table<V, M>` | validation works, but contextual typing disappears                                                                               |
| an intersection `{ from?: AnyFn } & Record<string, …>` | the `Record` side checks every property, so there is no exception                                                                |
| overloads (strict → loose, two of them)                | including `from` makes the other methods implicit any too, and the loose side accepts anything, so validation disappears as well |

Moreover, **giving `M` a default type argument is enough to turn off contextual typing**. With `impl: <M extends CompanionFns<V> = Record<never, never>>(fns?: M) => …`, TS stops using the constraint as the contextual type, and the first parameter of every method falls to implicit any. An overload keeps `.impl()` with no argument.

```ts
impl: {
  (): Sealed<V, Record<never, never>>;
  <M extends CompanionFns<V>>(fns: M): Sealed<V, M>;
};
```

### Constructors go to `.implSeal` / `.implCreate`

A function whose first parameter is not the Val fails this constraint. A smart constructor's first parameter is "what to seal", not the Val, so it cannot go in the method table. It becomes a builder step.

```ts
export const Age = Val.companion<Age>()
  .implSeal((n: number): Result<Age> => …)
  .impl({
    next(a) { … }, // a is Age
  });
```

An options argument (`Val.companion<Age>({ seal })`) is not possible. TS cannot infer type arguments partially, so once `V` is explicit, the function's type is not inferred and falls to the default.

**The name is `implSeal`.** It avoids the pun of `.seal(fn)` (registering) and `Age.seal(x)` (calling) sharing a name. `smart` / `ctor` are short, but the name does not say what the added method is. Passing it as the second argument of `impl` removes the naming problem, but then only the position carries the meaning, and the most important function, the constructor, looks like an accessory. §6.9 tells how the name settled on `seal`.

### Writing a wiring target in `.impl` is a type error

With a primitive payload, `V` can be assignable to the first parameter's type (`seal(n: number)` for `Val<"Age", number>`). Then **the function passes the constraint and is added as a plain method, and `patch` is not wired to it** (for `create`, **a creation path that skips the seal appears**). It is a silent accident, and we hit it during the migration. Declaring `seal?: never` / `create?: never` rejects it.

We also tried putting a message in the type (`seal?: "use .implSeal() …"`), but chose `never`. The error text reads worse. The optional modifier makes the type `never | undefined`, so TS says:

```
Type '(n: number) => Age' is not assignable to type 'undefined'.
```

Where the only place for information is a parameter type, an embedded message is needed. Here the key name `seal` itself shows what the user tried to do, and `implSeal` sits right next to it in the API. We prefer the form that states the type's intent directly ("`seal` cannot go here").

`equals` / `patch` are `never` for the same reason. The accident takes another shape for them: **the member is added, but the wiring is lost** (the third argument of `equals` never arrives, and the return value of `patch` skips the seal). §7.7 explains why they moved to dedicated steps.

**Keys that start with `__valof_` are `never` too.** Besides the five names, the type declares ``[key: `__valof_${string}`]: never``. `attach` sets `target.__valof_traits = traits` before registering the members, so `.impl({ __valof_traits: fn })` would overwrite the record, and none of a `dyn` box's members would be bound (measured: `Greetable.dyn(...).greet is not a function`). `Declarable` on the `Trait` side rejects the same prefix, so adding internal keys adds no checks.

**The `impl` prefix also belongs to the library.** `.impl({ implTrait: fn })` overwrites nothing, because `.impl(fns)` builds and returns a new object from `base()`, and the step methods are not assigned to it. The types `Sealed` / `Companion` have no steps either. The chain has ended, so nothing can collide. It is rejected anyway, because `User.implTrait(u)` reads as a step. Reserving the whole prefix means a new step never collides with a user's name. `fixed` is not rejected. It is a legitimate member name, as in `Money.fixed(m)`, and nothing can collide with it.

### Rejected: `implSeal` on a sealer

**2026-10-21: the sealer itself is removed (§6.12).**

**A sealer is the default seal itself.** A checked seal next to it would turn the first seal into "a hole that bypasses the check" (§6.1). `implSeal` is for a companion only.

### `implSeal` is not required

Should `Val.companion<V>().impl({…})` be allowed without a custom seal? **Yes.**

1. **Requiring it closes no hole.** `Val.of` is public API, and `Val.of<Age>(-1)` passes whether or not a seal exists
2. **It cannot be made consistent.** `Val.companion<V>()` is already a usable Companion as is (with `equals` / `patch`). Requiring a seal on `.impl` alone leaves the earlier step open
3. **It forces a fake seal.** A pass-through rubber stamp, `(v) => Val.of<V>(v)`, appears. A seal that reads as validation and does nothing is worse than no seal

A companion without a custom seal is a meaningful form too. For a type whose values come from a boundary (a decoder, a DB row, an external API), the right design bundles only behavior, has no constructor, and builds values with `Val.of`.

### No omittable parameters

A member with no parameters, an optional parameter, a default parameter or a rest parameter is a type error. Members are dual, so a call that leaves out an argument cannot be told apart from data-last (§6.11). A trailing `a: T | void` counts as optional. `a: T | undefined` is accepted.

### What is lost

A helper factory whose first parameter is not the Val (`Money.fromCents(n)` / `IsoDate.parse(s)`) cannot go in `.impl`. It is not "behavior on a value", so it makes more sense as a separate plain exported function. A constructor with several parameters (`Point.create(x, y)`) is covered by `implCreate`, so it is unaffected.

→ On 2026-10-26, the `implAssoc` step made room for these (§6.13).

## 6.6 `patch` cannot be overridden

**The vocabulary is a contract.** On any type, `Foo.patch(v, p)` means "deep merge, delete with `undefined`, go through the seal". As long as it can be overridden, this is no promise, and the reader has to check the definition type by type. The benefit of a small fixed surface is lost there.

A derivation with different rules **gets its own name**. Write it in `.impl`, and call the type's own seal inside.

```ts
const Money = Val.companion<Money>()
  .implSeal((m, seal) => {
    if (!Number.isInteger(m.amount)) throw new RangeError("amount must be an integer");
    return seal(m);
  })
  .impl({
    scale: (m, by: number): Money => Money.seal({ ...m, amount: Math.round(m.amount * by) }),
  });
```

The return type annotation is required. The member references `Money` inside its own initializer, so without it TS reports TS7022 / TS7023 (implicitly has type 'any'). This is a general TypeScript fact, not something specific to valof, so neither the README nor the JSDoc mentions it.

### Rejected: `implPatch` (added once, then removed)

We once added an override step. It had three motives, and **each was already solved elsewhere**.

| motive at the time                               | now                                                                                                                      |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| keep a generated `id` out of the update path     | `Unpatchable` (§6.10, §6.12)                                                                                             |
| the seal's argument is narrower than the payload | `CheckedSeal` rejects it when `implSeal` registers it (§6.10)                                                            |
| add `patch` to a primitive Val                   | nothing to fix. `patch` on a type with nothing to merge is a lie. Rebuild an array with the constructor or `seal` (§6.4) |

**"A custom derivation cannot reach the seal" was solved too.** At the time we decided "`YourVal.seal(...)` cannot be written, because the companion is still initializing", and passed the seal as the third argument. In fact, **with a return type annotation, the seal can be called from inside `.impl`**. At run time, the function body runs after initialization, so it always worked. Only the circular type inference stopped it. The same holds for a type whose custom seal returns a `Result`.

The `Point` example in the README (truncate in `implSeal`, `seal({ ...p, ...patch })` in `implPatch`) **was a rubber stamp**. With it removed, the default `patch` returns the same answer:

```
default patch:  {"x":3,"y":2}   // the seal truncated 3.7
```

§6.6 added this step to stop people writing rubber stamps, yet its only example was one.

Removed with it: the type arguments `W` / `U` (threaded through all four of `Companion` / `Sealed` / `Sealer` / `CompanionBuilder`), `WithoutSeal<T>`, `DeriveImpl<V, F>`, two fields of `Ctors` and two branches of `attach`.

**Production gzip -40 B, d.ts -1.90 kB.** Removing two type arguments shows up strongly in the d.ts.

`patch` stays `never` in `CompanionFns`. "Cannot be overridden" is separate from "a pass-through function of the same name can be added", and the latter would overwrite the default at run time.

## 6.7 Separate seal and create

The default `patch` still had a hole the types could not close. "The constructor accepts the payload" is **a necessary condition, not a sufficient one**.

```ts
.implSeal((input: Fields): User => make({ id: crypto.randomUUID(), ...input }))
```

`SeedOf<User>` (`{id, name, email}`) is assignable to `Fields` (`{name, email}`), so the types accept `patch`. But what actually runs is `seal({ id, name, email })`, and this function discards the `id` it receives and assigns a new one. **The ID changes on every call, with no type error.**

The structure cannot reject this. Requiring "the argument is exactly the payload" would rule out `seal(input: object)`, a legitimate zod form (`Record<string, unknown>` since 2026-11-18, below). `object` and `Fields` are both proper supertypes of `SeedOf<V>`, and nothing tells them apart. Since 2026-12-24 a parameter wider than the payload is rejected (below).

### Convention: a seal is idempotent (generation goes to `create`)

A seal "seals a payload", so **`seal(the payload of v)` must return `v`**. Generating an ID, a timestamp or a sequence number breaks this law, so it goes to `create`. Each is registered in its own step.

| step            | constraint                                                                  | adds     |
| --------------- | --------------------------------------------------------------------------- | -------- |
| `implSeal(f)`   | `f: SealImpl<V>` (`(value: SeedOf<V>, sealed: () => V) => unknown`)         | `seal`   |
| `implCreate(f)` | `f: (...args: never[]) => SourceOf<V>`. Any parameters, returns the payload | `create` |

1. **The error appears where the mistake is.** A constructor with several parameters is rejected **when `implSeal` registers it**. Before, the error appeared ten lines below, at `Point.patch(...)`. The branch that explained "write your own patch" became unnecessary and was removed
2. **`create` and the seal can coexist.** This is exactly DDD's split between create and reconstitute. `create` generates the payload, the seal seals it, and `patch` goes through the seal, so `create` does not run again. The ID example for which §6.6 said "you have to write your own `patch`" works correctly with the defaults
3. **`create` alone also adds `patch`.** The default seal (a copy) is a payload function too, so the `id` that `create` assigned is copied and kept. `Rebuild` lost its branch

```ts
type Rebuild<V, F, Arg> = (value: V, arg: Arg) => Constructed<V, F>;
```

The subset form (`seal(f: { name: string })`) still passes the `SealImpl<V>` constraint (rejected since 2026-12-24, below). As with `seal?: never`, the types do not close this, and they cannot express idempotence either. A separate `create` step gives generation a place of its own, so **following the convention becomes the easy path**. That is the guarantee.

**The name is `create`.** `new` is a legal property name (`User.new(...)` works), but writing `{ new(x: number): Y }` in a type literal parses as a construct signature, which is a trap, and `new` is a reserved word too.

### A seal does not normalize, 2026-12-23 (user)

Normalizing drops or creates values, so it builds a new payload, as `create` does. A seal passes the payload through and adds the brand. The two roles are
different, so every normalization happens before the seal, and the book no longer recommends normalizing in the seal.

The book recommends an `.implAssoc` member named `from*` for it. That is a recommendation, not a convention (user): neither the place nor the name is required.

- The seal rejects a payload that is not canonical. Without that check, `seal` and `patch` could build two Vals that mean the same value and are not
  `equals`
- A `patch` that breaks the canonical form returns the seal's failure, where a normalizing seal would have corrected it
- A seal that does not rebuild the payload keeps the identity of the subtrees a patch did not touch (§8.3)
- ~~The types cannot reject a seal that changes the payload.~~ Since 2026-12-25 the default seal takes no argument (below), so a seal has no place to pass a changed payload

**`Val.of` or `Val.of.nocopy` in the member avoids the second validation** (user). A schema that normalizes has already validated its output, and the seal validates it
again. The book describes this in a footnote and does not recommend it (user). The author must ensure that the member's checks cover every check in the seal,
and `no-bypassed-companion` reports both calls. §8.3 rejects a different use, `Val.of.nocopy` in the seal. `patch` calls the seal, so the subtrees a patch did
not touch would lose their identity.

### The default seal takes no argument, 2026-12-25 (user)

The default seal that `.implSeal` passes used to take a payload. Now `sealed()` brands and copies the payload that the custom seal received:

```ts
.implSeal((text, sealed) => (text.includes("@") ? sealed() : undefined))
```

- **The reason.** A seal checks what it received and brands it unchanged (above). The default seal has no parameter for another value, so the API follows that convention
- **The parameter is named `sealed`** (user, 2026-12-26). It takes no argument, while the `seal` of a companion takes one, so one name for both was confusing. `seal(value)` is an action on a value, and `sealed()` is its result.
  **Rejected:** `brand`, which does not say that the value is immutable (user), and `takeSealed`, which is long and reads as removing the value from somewhere
- **It closes a hole in every Val.** `seal({ ...user, name: "" })` was accepted, so a seal could brand a value that no check had read
- **It protects a Val held inside the payload.** TypeScript assigns a `Record<string, V>` to a record keyed by a Val, so a record's seal could brand keys that the key's own seal never received (§3 "Rejected: mark the payload of a record")
- **Building another record is not the seal's work** (user). An `.implAssoc` member calls `fromEntries`
- **Only the seal that `.implSeal` receives changes.** The companion's `seal`, and the one that `impl`, `implTrait` and `implAssoc` receive, build a new value, so they take a payload
- **The development check for a payload changed during the seal compares the received payload alone.** It used to compare the passed one too. It still compares before the copy, so that `nocopy` does not freeze a changed payload, and after it, because a getter can return another value during the copy
- **Under `.implCreate.noseal`, development no longer compares a passed payload with the one `create` returned.** It throws where the seal does not call `sealed()`, or where the payload changes while the seal runs

**The types accept two seals that pass an argument** (user: outside what Valof guarantees, so nothing is done about them):

- `parse(value).map(sealed)`. A function with no parameters is assignable to a callback that receives an argument
- `(text: string, sealed: (text: string) => Email) => sealed(text)`, where the author annotates `sealed` with a parameter

In both, the default seal brands the payload that the custom seal received, and ignores the argument.

**The types accept a second parameter annotated by hand as another type that the default seal fits** (type-hunt). This is not fixed (user, 2026-12-28). It occurs only where the author writes the wrong annotation, and a check costs 80 instantiations in core, 262 in enum, and 0.26 kB in `index.d.ts`. Two forms are accepted:

- A function without parameters, as in `(text: string, generate: () => string) => text || generate()`. `() => Email` is assignable to `() => string`, and `generate` is the default seal at run time
- An object type that a function satisfies, as in `(user, other: { name: string }) => other.name`. Every function has a `name`

**Rejected: compare the argument with the payload in development, and throw where they differ** (user). It would exist only for the two seals above that pass an argument.

Cost: core 14,335 → 14,324, enum 61,592 → 61,569 instantiations, `index.d.ts` 124.00 → 123.94 kB. The production `Val` bundle grows by 3 B gzipped.

### A seal's parameter is read-only, 2026-12-26 (user)

A parameter with no annotation was already deeply read-only, because it is `SeedOf<V>`. An annotation could remove that. TypeScript ignores a `readonly` property when it checks assignability, so the types accepted this:

```ts
Val.companion<User>().implSeal((user: { name: string }, sealed) => {
  user.name = "";
  return sealed();
});
```

- **What it did.** Development threw. Production changed the object that the caller passed, and branded the changed payload
- **`OfPayload` rejects a writable key at every depth.** It compares each object with its `Readonly` version for identity. `SealImpl` already rejected a writable array, because `readonly T[]` is not assignable to `T[]`
- **The companion's `seal` still takes a mutable payload,** and copies it
- **A wider parameter and a writable one get the same message.** It recommends `SeedOf<V>`, which is right for both
- **Each member of a union has to match a member of the payload's union** (review). For the payload `{ r: [{ a: 1 }] | [{ b: 1; c: number | undefined }, 1] }`, the first tuple's element could be `{ readonly a: 1; readonly c?: number }`, because the check read the keys and values of all the members together
- **A Val in the parameter has to be identical to the payload's** (review). The check stopped at a Val after comparing its keys, so `City & { readonly loc: { x: number } }` made `x` writable, where `City` has the field `loc`
- **Since 2026-12-27, the comparison is the type `mismatched`, in `src/lib/types/shared/mismatched.ts`.** Its tests are in `mismatched.test.ts`, and pass it a parameter's
  type and a payload's type. The tests of `implSeal` keep the cases that check the message and the use of `mismatched`
- **`mismatched` compares the keys of the whole unions first,** though `matchesMember` compares them again for each member. Without the first comparison, the type of a builder is not identical to the one its `.d.ts` declares, and `check-dist --compat` fails

**What stays open.** A seal can pass its parameter to a function whose own parameter is writable, as `rename(user)`, or write through a cast. TypeScript accepts both, so only the development check catches them.

A read-only array intersected with a writable index passes too, as `readonly string[] & { [n: number]: string }` (type-hunt).

**What we lost.** `(user: { name: string }, sealed) => …`, an interface with writable fields, and a generic helper whose parameter is a schema's mutable output type are rejected. Remove the annotation, or write `SeedOf<V>`. A helper takes `Readonly<O>` where the output has one level. A tuple that merges two members of the payload's union, as `readonly [1 | 2, string]` for `[1, string] | [2, string]`, is rejected too.

Cost: core 14,324 → 13,958, enum 61,569 → 61,383 instantiations, `index.d.ts` 123.96 → 124.32 kB. The instantiations fall because a parameter identical to `SeedOf<V>` now skips the comparison at every depth.

Cost of comparing each member of a union and each Val (review): `index.d.ts` 124.32 → 124.68 kB. The instantiation counts do not change.

### A seal's parameter is the payload, 2026-12-24 (user)

Until this change, a custom seal's parameter could be wider than the payload, and the companion's `seal` took that wider type. Now the parameter has to be the payload's type, and
the companion's `seal` takes the payload. So do `seal.nocopy`, an enum's `seal`, a record's `fromEntries` (the record's entries), and the `seal` a step or a plugin receives.

- **The reason.** A seal checks its input and brands it unchanged (above), so what it receives has to be the payload (user). The wider parameter existed so that a schema library could validate data from outside. `schema` and `fromRaw`
  do that now (§22), and an `.implAssoc` member does it by hand
- **`create` and `patch` always pass the payload.** Only a call from outside used the wider type
- **`OfPayload` replaces every earlier check on the parameter:** the ban on `string`, on `object` (`ReadsAny`) and on an optional key (`HidesKey`). There is one message, which says to remove the annotation or write the payload's type (`SeedOf<V>` since 2026-12-26)
- **It compares two things at every depth.** The parameter's type and the payload are assignable to each other, and the parameter has no key the payload lacks. Since 2026-12-26 it also rejects a writable key (above). Assignability alone is not enough, because `{ name: string; nick?: string }`, `{ name: string; nick?: never }` and
  `{ name: string } | { name: string; nick: string }` are all assignable to `{ name: string }` and back
- **The keys are compared per union member, 2026-12-26** (review). The first version read the keys of a union's members together, so it accepted a key of one member added to another. For the payload
  `{ r: [{ a: 1 }] | [{ b: 1; c: number | undefined }] }`, the parameter `{ r: readonly [{ a: 1; c?: number }] | readonly [{ b: 1; c: number | undefined }] }` passed. `mismatched` now compares each member of the parameter with its counterparts: the payload's
  members that are assignable to it. Where no payload member is, as with the parameter's member `{ at: "left" }` for the payload `{ at: "left" | "right" }`, the counterparts are the payload's members that the parameter's member is assignable to
- **The counterparts have to accept the parameter's member too** (test-audit). For the payload `{ r: [{ a: 1 | 2 }] | [{ a: 1; c: number | undefined }] }`, the only counterpart of `[{ a: 1; c?: number | undefined }]` is the second member, which has the key `c`. A value of
  the first member can still hide a value under `c`. Every payload key is required, so a member with `c?` is not assignable to the counterpart, and is rejected
- **A parameter that merges variants and splits a field at once is rejected,** even where it has no key the payload lacks. For an enum whose variants `Todo` and `Done` both hold `{ on: boolean }`, no variant is assignable to `{ _tag: "Todo" | "Done"; on: true }`, and that member is not assignable to any variant
- **Checking `[P] extends [S]` on its own, before the keys are compared, fails `check-dist --compat`.** A builder's emitted declaration then differs from its source. `OfPayload` and `mismatchedIn` compare a two-element tuple instead
- **`mismatched` stops at a pair of types it has already compared, 2026-12-26** (type-hunt). For a payload that references itself without `Rec`, as `interface Node { v: 1; next: Node | null }`, the comparison was circular, and even a seal with no annotation was rejected. `mismatched` now carries the pairs it has compared
  as `Seen`. It compares them by identity, because a type with an extra optional key is assignable to the one without it. Core 14,359 → 14,475 instantiations, and its budget goes from 14,400 to 14,550
- **Rejected: carry the parameter's types alone** (type-hunt). For the payload `{ v: 1; z: number | undefined; next: { v: 1 } | null }`, the parameter `interface Mark { v: 1; z: number | undefined; next: Mark | { v: 1 } | null }` passed. `Mark` was compared at the root, so its `z` was not compared with the payload's `next`
- **Arrays are not carried** (type-hunt). TypeScript can treat a deeply nested array from a generic alias, such as `List<List<List<List<List<T>>>>>`, as identical to the arrays inside it, so an optional key that the payload's element lacks passed
- **Rejected: build the comparison as an object type and compare it with a type that references itself.** TypeScript handles the recursion there, but it accepted an undeclared key seven levels deep, and `check-dist --compat` failed
- **What passes:** no annotation, `SeedOf<V>`, an interface with the same fields (read-only since 2026-12-26), a plugin's `S["payload"]`, and `any`
- **A generic helper takes the payload too,** as `<V>(input: O, sealed: () => V) => …`, where `O` is read-only since 2026-12-26. One whose parameter is `Record<string, unknown>` can be called inside the seal
- **The development check for a payload changed during the seal keeps its fallback** for an input it cannot copy. A class instance, a cyclic object whose cycle is under a key the type leaves out, and an object with a getter that throws under such a key all fit the payload's type, and reach the custom seal

**Rejected: accept a wider annotation, with the companion's `seal` taking the payload.** The first version did. A direct call could then hide a value under a key the payload lacks (type-hunt):

```ts
const Name = Val.companion<Val<"Name", { name: string }>>()
  .implSeal((v: Record<string, string>, seal) => seal({ name: v["nick"] ?? v["name"]! }))
  .build();
const other = { name: "a", nick: 5 };
Name.seal(other); // branded { name: 5 }
```

A parameter with `nick?: never` had the same hole. Before the change, the wide type of `seal` rejected the call in both cases. `HidesKey` was kept in that version for `nick?: string`.

**What stays open.**

- A seal that is generic in its parameter, `<T extends { name: string; nick?: string }>(v: T, …)`. TypeScript infers `T` as the payload, so the check does not read the constraint
- A named key intersected into a record's payload, `Record<string, { l: 1 }> & { q?: { l: 1; z?: 1 } }`. `keyof` gives `string` alone, so the check does not reach `q`
- A parameter's member that merges variants, with a nested key that only one of them has (type-hunt). For the enum `{ A: { r: [{ x: 1 }] }; B: { r: [{ x: 1 }] | [{ x: 1; y: number | undefined }] } }`, the parameter
  `{ _tag: "A" | "B"; r: readonly [{ x: 1 }] | readonly [{ x: 1; y: number | undefined }] }` passes, so the seal can read a `y` hidden in an `A`. Comparing with each counterpart separately rejects it, but also rejects an unannotated seal for `{ r: [[{ x: 1 }] | [{ x: 1; y: number | undefined }]] | [[{ x: 1 }]] }`
- A payload whose type grows at each level, as `interface G<T> { t: T; next: G<readonly T[]> | null }` (test-audit). No pair repeats, so the comparison does not end, and even a seal with no annotation is rejected

**What we lost.**

- A seal that narrows, `(s: string, sealed) => (isHex(s) ? sealed() : undefined)`, and one that reads part of the payload, as `(u: { id: string }) => …`, are rejected. Remove the annotation
- The companion's `seal` no longer takes a `string` or a `Record<string, unknown>`, and `fromEntries` no longer takes untyped entries, which reverses a decision of 2026-11-18 (§3.5). An `.implAssoc` member replaces both
- `Val.CompanionBuilderState` no longer has `input`

Cost: core 14,369 → 14,532, enum 63,126 → 63,401, plugin 64,554 → 65,888 instantiations, `index.d.ts` 153.29 → 150.07 kB. The core budget goes from 14,370 to 14,540, and the `index.d.ts` budget from 154 to 151 kB. No bundle changes.

### Upper bound on the seal's argument: it must not accept `string`. Withdrawn 2026-12-24

A seal's parameter is the payload now (above). The record of the earlier checks:

`SealImpl<V>` sets only the lower bound (it must accept `SeedOf<V>`). `CheckedSeal<V, A, R>` applies that bound, then checks the upper one and makes it **a type error when the parameter accepts `string`**.

```ts
.implSeal((json: string, seal) => seal(JSON.parse(json))); // type error
.implSeal((input: unknown, seal) => seal(schema.parse(input))); // type error
.implSeal((input: Record<string, unknown>, seal) => seal(schema.parse(input))); // OK
```

`patch` passes the payload back to the seal (§6.8), so a wire-format decoder in the seal breaks the moment a value is derived from another value. The check rejects `unknown` and `{}`. `Record<string, unknown>` is wide enough for a schema library.

**`object` is rejected too, 2026-11-18** (user). `Object.entries` of an `object` resolves to lib's overload `entries(o: {}): [string, any][]`, so a value the seal reads is `any` and needs no check to use. From a `Record<string, unknown>` it is `unknown`. `CheckedSeal` in both `val.ts` and `enum.ts` rejects a parameter that accepts every `object` (`ReadsAny`). That covers `Record<string, any>` as well. The message recommends `Record<string, unknown>`. The check is guidance, not a guarantee (user, 2026-11-18). `any` written as a type is outside the guarantees, and so are the types Valof does not declare, such as lib's `Object.entries` (§1). The check closes neither hole. A seal that takes `Record<string, unknown>` can still cast a value to `any`, and the check reads only the parameter's type. It steers a seal toward `Record<string, unknown>` because the check is cheap, as §1 has the types reject `any` written as a type where that is cheap. The payload of a `Val.Record` with literal keys accepted every `object` too, but read each value as the record's value type, so a seal typed by that payload passed. A parameter with an optional key has been rejected since 2026-12-24 (below). The first version of the check had an exemption for a payload that every `object` fits. The exemption applied to a `Val.Record`, so its seal could take `object`. It never applied to an empty payload, whose seed was `EmptyField | AnyVal` until 2026-12-29 (§9). The cost is that a Val's public `seal` rejects a value typed by an interface. A value from `JSON.parse` is `any`, which `seal` accepts, so the cost affects only a caller that holds an interface-typed value. The fallback was a lint rule, in case the types could not distinguish `object` from `Record<string, unknown>` (user). `[object] extends [P]` distinguishes them, so no rule is needed.

**Withdrawn 2026-12-24: accept an interface whose keys are all optional.** An interface has no implicit index signature, so `ReadsAny` takes `interface Point { x?: number; y?: number }` for `object`. For part of one day `ReadsAny` accepted such an interface, because the payload of a `Val.Record` with literal keys had only optional keys. No payload has an optional key now, and the check below rejects the interface. `ReadsAny` is `[object] extends [P]` alone since then, because no payload's own type accepts every `object`.

**An optional key in the parameter is rejected, 2026-12-24** (user). `OfPayload` replaced this check the same day (above), and also rejects the first three and the fifth of the forms listed under "What still passes". §3.5 "Every key is required" rejects one in a payload, and the same reason applies here. A variable typed without the key fits the parameter and hides a value there:

```ts
const Shop = Val.companion<Shop>()
  .implSeal((v: { name: string; home?: City | undefined }, seal) =>
    seal({ name: v.name, home: v.home }),
  )
  .build();
const full = { name: "s", home: { name: "" } };
const narrow: { name: string } = full;
Shop.seal(narrow); // accepted before, though City.seal rejects { name: "" }
```

`HidesKey` compares the parameter with `AllRequired`, the same type with every key required, and rejects a parameter that is not assignable to it. A type alias and an interface get the same answer. The message was the payload's, "a key cannot be optional; write `k: T | undefined`". `HidesKey` ran before `ReadsAny`, whose message would have recommended `Record<string, unknown>` for an interface whose keys are all optional.

- **Nested objects are checked too.** A nested key hides a value the same way. The walk stops at a Val, whose own seal checked it
- **A record needs no exemption.** Its payload has an index signature and no optional key
- **A key typed `?: never` is exempt.** An enum's payload excludes the other variants' fields with it, and a nested object excludes a Val with it
- **An index signature is not an optional key.** `Record<string, unknown>` and `{ name: string; [key: string]: unknown }` pass, because `AllRequired` leaves an index signature as it is. A value hidden there reads as `unknown`
- **An array is checked by its element type, not mapped by its keys.** With `{ [I in keyof P]: … }` over an array, `Json = string | Json[]` recurses without end (TS2589), and an interface that extends `ReadonlyArray` is rejected (type-hunt)
- **An optional tuple element passes.** A tuple's length is part of its type, so a longer tuple is not assignable to a shorter one, and nothing is hidden

**What still passes.** Each line below is accepted (type-hunt):

```ts
// Payload: { at: { a: string; b: string | undefined } }
at.implSeal((v: { at: { a: string } | { a: string; b?: string | undefined } }) => v);
// Payload: { a: City; b: City | undefined }
two.implSeal((v: Readonly<Record<string, City | undefined>>) => v["b"]);
// Payload: { home: City }
home.implSeal((v: { home: City & { x?: string } }) => v.home.x);
// Payload: { name: string }
name.implSeal(<T extends { name: string; nick?: string }>(v: T) => v.nick);
// Payload: { tags: { q: string | undefined }[] }
tagged.implSeal((v: { tags: Iterable<{ q?: string | undefined }> }) => v.tags);
```

- **A nested union where one member fits another.** Each member of the parameter itself is compared on its own, but a nested union is compared whole. A payload holds no union of objects (§3.6), so only a parameter written wider than the payload has one
- **An index signature whose values are not `unknown`.** A variable typed `{ a: City }` fits and hides `b`
- **A Val intersected with an optional key.** The walk stops at a Val. Walking into Vals adds about 1,000 instantiations to core
- **A generic seal.** TypeScript infers `T` as the payload, so the check does not read the constraint of `T`
- **A key reached only through a method's return.** The walk does not read what a function returns
- **The constraint of a plugin that declares its own type parameter.** §9 has the example. `createCompanionPlugin` rejects an optional key in its first type argument (§21)

**Rejected: collect the optional keys through a mapped type indexed by its keys.** With an index signature, the lookup returns the signature's type and loses the named keys, so `{ name?: string; [key: string]: unknown }` would pass. On an interface that references itself, the mapped type is circular (TS2615), and `HidesKey` is not.

**Rejected: check the top level alone.** It leaves the nested hole open, and saved only 61 instantiations.

Cost: core 14,035 → 14,270, enum 64,665 → 65,383, plugin 65,146 → 65,646 instantiations, `index.d.ts` 152.18 → 152.78 kB. The core budget goes from 14,100 to 14,300. Skipping the check where the parameter is the payload itself was tried to save instantiations, and raised the count.

A Val whose payload is itself a `string` (`Val<"Email", string>`) is exempt. The types have no way to tell the payload from the wire format.

**The exemptions depend on the payload's type, 2026-11-18** (type-hunt). The checks above rejected a parameter that three payloads need:

- **An array or a tuple.** `Record<string, unknown>` does not take `readonly number[]`, so the recommended parameter failed `SealImpl`'s lower bound. The message recommends `readonly unknown[]` for an array payload
- **An empty payload.** Its seed was `EmptyField | AnyVal` until 2026-12-29 (§9), and a Val has no index signature, so `Record<string, unknown>` failed too. An empty payload has no value to read, so the check does not run for it, and a parameter typed `object` passes, as it did before the `ReadsAny` check
- **A literal union or a template literal type.** For `Val<"Color", "red" | "blue">`, `CheckedSeal` rejected `(c: string, seal)` as a wire format. Every payload whose type has a string member is exempt now: `string`, a string literal type or a template literal type, alone or in a union. The first version of this fix exempted only a payload assignable to `string`. It rejected the seal of `Val<"Code", string | number>`, which the check before it, `[string] extends [SeedOf<V>]`, had exempted (type-hunt). A primitive payload has no `patch`, so no derived value reaches the seal

Cost: core 13,121 → 13,161 instantiations, `index.d.ts` about +300 B, leaving 11 B of the 120 kB budget.

### A seal returns synchronously, 2026-10-14

The seal's return type was `unknown`, so the types accepted an async seal. It is now forbidden.

```ts
.implSeal(async (r, seal) => seal(await normalize(r))); // type error
```

- **Every derivation becomes async.** `patch` returns the seal's return value as is, so both `seal` and `patch`
  return `Promise<V>`
- **Async usually means I/O, which conflicts with the idempotence convention.** A uniqueness check rejects an existing value's own payload.
  Hashing twice gives a different value. Fetch values outside the seal and pass the result as an argument
- **An await comes between the check and the copy.** The copy happens in the default seal at the end (§6.8). During the await,
  the caller can modify the input. Still, such a modification is visible in the code. Development detects it with
  `changedDuringSeal`, and production does not check

`Synchronous<R, Checked>` rejects a seal whose return type includes `PromiseLike`, through `Invalid<…>`.
It applies to `Val.companion`, `Enum.companion` and a variant's `implSeal`. It does not exempt a Val whose payload is
a `string` either. Only the argument check exempts them.

The type looks for `PromiseLike`, not any type with `then`. An object whose `then` signature does not match
passes.

**A seal whose return type is `any` passes.** `any` also matches `PromiseLike`, so without the exemption a synchronous seal
would get a false error, "a seal is synchronous".

`create` could never be async. The generator's return type is `SeedOf<V>`, and a `Promise` is not assignable to it.
An empty payload is the same. `SeedOf` narrows an empty payload to an object that is not a promise (§9, 2026-10-19).

**Rejected: in development, throw when the default seal is called after the custom seal has returned.** It catches lazy
evaluation that passes the types (`(r, seal) => () => seal(r)`) and an async seal whose return type is `any`. It was added once and
removed as overly defensive. Anyone who knows that a seal only checks and brands writes neither. Modification of the input during
an await is still detected in development by `changedDuringSeal`.

The production bundle does not change (852 B gzip). Type instantiations: core 5,665 → 5,781, enum
33,264 → 33,537.

### `implSeal` infers the parameters and the return separately, 2026-12-23

A helper that builds a seal from a schema is generic in the Val, because it takes the Val's type from the `seal` it receives:

```ts
function bySchema<O>(schema: StandardSchemaV1<unknown, O>) {
  return <V>(input: Record<string, unknown>, seal: (value: O) => V) =>
    Result.pipe(Result.parse(schema, input), Result.map(seal));
}

const User = Val.companion<User>().implSeal(bySchema(UserSchema)).build();
User.seal(input); // Result<User, …>. Before, Result<unknown, …>
```

This helper seals the schema's output. Since 2026-12-24 its parameter has to be the payload (above), so `.implSeal` rejects it. Since 2026-12-25 the default seal takes no argument either (above). The one `patterns.md` had until `schema` (§22) sealed the input (§8.3).

`implSeal` used to infer the whole function as one type argument, `G extends SealImpl<V>`. A generic function stayed generic in
`G`, and reading its return with `infer R` gave `unknown` for `V`. Only a helper declared with the Val as its own type argument avoided this, called as `bySchema<User>(…)`. Now the
parameter list `A` and the return `R` are type arguments of their own, so TypeScript infers `V` at the call:

```ts
implSeal: <A extends readonly unknown[] = [value: SeedOf<V>, sealed: () => V], R = unknown>(
  seal: ((...args: A) => R) & NoInfer<CheckedSeal<V, A, R>>,
) => ValBuilder<V, N, (...args: A) => R, …>;
```

- `CheckedSeal` resolves to `unknown` for a valid seal, and otherwise to an `Invalid<…>`, or to a function returning one
  where the signature does not fit `SealImpl<V>`. That function's `Invalid<…>` has a new text, "a seal is one function taking the payload, and the default seal alone after it". The other texts are the same as before
- The default of `A` types the parameters of a seal written without annotations
- A variant's `implSeal` and the enum's have the same shape
- A call that writes the type argument, `implSeal<G>(…)`, no longer compiles. In this repository, only the tests wrote one
- Checked with zod 4.6.7 and valibot 1.6.0 on TypeScript 5.9.3, 6.0.3 and 7.0.2

**Rejected: a type argument for the first parameter alone,** `<I, R>(seal: (value: I, seal: …) => R)`. It is shorter, but the
helper's seal then takes `SeedOf<V>` instead of its own `Record<string, unknown>`. That reason no longer applies since 2026-12-24, because the parameter has to be the payload (above). When the argument is a generic function, TypeScript keeps a type parameter of
`implSeal` open only where it types a rest parameter.

**Rejected: constrain `A` to `[value?: any, seal?: Nocopy<V>]`.** The first trial used it. A seal with an optional third
parameter, or whose `seal` parameter is optional, failed. `readonly unknown[]` accepts both.

**Rejected: put the check in a rest parameter,** `(seal, ...fault: [Invalid<…>])`. The error reads "Expected 2 arguments", and the reason
does not appear.

**Rejected: return `SealImpl<V>` where the signature does not fit** (type-hunt). The first version did. Two kinds of seal do not
extend `SealImpl<V>` in `CheckedSeal`, yet were assignable to the intersection with it. They were accepted, and no other check ran on them:

- A second parameter whose keys are all optional, as in `async (u, options?: { strict?: boolean }) => …`
- An overload whose last signature does not take the payload. The companion's `seal` had the type of that signature then

A function returning `Invalid<…>` rejects both, and the error for a parameter of the wrong type still points at that parameter.

**Rejected: intersect `SealImpl<V>` directly,** in place of the branch in `CheckedSeal` for a signature that does not fit. It costs fewer instantiations (core
13,422), but the parameter then has two call signatures. The helper's return is `unknown` again, and the wire format
check misses `(x: unknown, seal) => …`.

`NoInfer` is for the type cost. Without it, inference gives the same types, and enum grows to 72,720 instantiations.

**`Phantom`, `RecordOf`, `TraitPhantom` and `EnumPhantom` are exported from `valof/internal/*`** (type-hunt). For a helper generic in the Val on its outer call,
`<V, O>() => (input: O, sealed: () => V) => …`, TypeScript infers `V` without its alias. Before the export, a user's `.d.ts`
wrote the Val as `any`. `RecordOf` is the same case for a `Val.Record`, `TraitPhantom` for a Val with a trait, and `EnumPhantom` for a variant. The compat fixture
`declarations.ts` has this helper for all four.

**What we lost** (type-hunt):

- A union of two seals with unrelated returns, `implSeal(strict ? f : g)`, is rejected, because `R` is inferred from one of
  them. `(u, sealed) => (strict ? f : g)(u, sealed)` passes
- In such a union, where one seal's return is typed `object`, an async seal beside it is accepted
- Where the seal is written as a type guard, the companion's `seal` returns `boolean`, not the type predicate

**Cost.** core 13,466 → 13,537, enum 59,623 → 60,598 instantiations, `index.d.ts` 126.71 → 127.66 kB. The core budget goes from
13,500 to 13,600. The production bundle does not change.

### `implCreate` checks the return of a generic function, 2026-12-24

A generic `create` could return a payload with a field missing:

```ts
type User = Val<"User", { id: string; name: string }>;
const User = Val.companion<User>()
  .implCreate(<F extends object>(f: F) => ({ ...f, id: "1" })) // Before, accepted. Now a type error
  .build();
User.create({}); // a User with no `name`
```

`implCreate` infers the whole function as one type argument, `G extends (...args: never[]) => SourceOf<V>`. To check a generic
function against that constraint, TypeScript infers `F` as `never`, and the return `never & { id: string }` is assignable to
any payload. `CheckedCreate` checks the function again with its own parameters, and TypeScript then checks the return with `F` as
its constraint, `object`:

```ts
type CheckedCreate<S, G extends AnyFn> = G extends unknown
  ? G & ((...args: Parameters<G>) => S) & CheckedOverload<S, G>
  : never;

implCreate: {
  <G extends (...args: never[]) => SourceOf<V>>(create: CheckedCreate<SourceOf<V>, G>): ValBuilder<V, G, …>;
  <A extends readonly unknown[], R>(
    create: ((...args: A) => R) & ((...args: A) => SourceOf<V>) & CheckedReturn<SourceOf<V>, R>,
  ): ValBuilder<V, (...args: A) => unknown, …>;
};
```

- `SourceOf<V>` is the payload, or the entries for a `Val.Record`. A variant's `implCreate` and the enum's have the same shape
- The conditional type keeps the type of an unannotated parameter with a default (see the third rejected form below). It also distributes
  over a union of functions, so each is checked with its own parameters
- The second signature accepts a function whose type is a type parameter, as in `<F extends (id: string) => SeedOf<User>>(f: F) => ….implCreate(f)`.
  `CheckedCreate` stays deferred there, and nothing is assignable to it
- With two signatures, the error starts with "No overload matches this call". The missing field is named below it

`CheckedOverload` and `CheckedReturn` check the last overload, which gives `create` its parameters. TypeScript replaces type parameters
with `any` when it compares an overloaded function, so the function below was accepted, and its `create` took any value:

```ts
declare function make(id: string): SeedOf<User>;
declare function make<T>(value: T): T;
Val.companion<User>().implCreate(make); // Before, accepted. Now a type error
```

The check runs only where the last two signatures differ, with each type parameter read as its constraint. If it ran on every function,
it would reject `(id: string) => ({ id, name })` inside a function generic in the type of `name`, because the conditional type stays
deferred there. The parameters and the returns are each compared both ways. Comparing the two functions one way skipped the check on
`<T>(x: T, y?: 1): T` followed by `<T>(x: T): T`.

**Rejected: the second signature alone.** The first version of this change used it. An unannotated parameter was then typed `unknown`, and
`(id = "1") => ({ id, name: "x" })` was a type error. TypeScript gives such a parameter the type of its default only where the
contextual type is assignable to the default's type, and the default's type is not assignable to the contextual type. `never` meets both
conditions, and `unknown` does not. It also rejected a union of functions with
different parameters, a constraint that refers to itself, and a call that writes `implCreate<G>(…)`.

**Rejected: the first signature alone.** Its errors are shorter, but it rejects the function whose type is a type parameter.

**Rejected: `G & ((...args: Parameters<G>) => S)` with no conditional type.** An unannotated parameter with a default gives a `create`
that takes `never`.

**Rejected: check `ReturnType<G>` against the payload** in a conditional type (type-hunt).

- Inside a function generic in `R`, a valid `create` whose return mentions `R` was rejected, because the conditional type stays deferred
- `ReturnType` gives `any` for some generic functions that return a mapped type, such as one over `F & { id: string }`, so the hole
  stayed open there

**Accepted holes:**

- A type parameter that appears only in the return, as in `<T>() => ({}) as T`. TypeScript infers `T` from the payload, and `.noseal` accepts it
  too. The function needs a cast, which is outside what Valof guarantees
- A constraint where a payload field has the type of the type parameter itself, as in `<T extends { name: T }>(x: T) => ({ ...x, id: "1" })`.
  TypeScript reads the inner `T` as `any`, so `create` takes `{ name: any }`
- An overloaded function whose last two signatures are the same with each type parameter read as its constraint, as in `<T>(x: T): unknown`
  followed by `<T>(x: T): T`. The check does not run there

**What we lost:** an overloaded function declared inside a generic function, where the return of the last overload mentions a type parameter of
the enclosing function. The check of the last overload stays deferred. An arrow function that calls it passes.

**Cost.** core 13,537 → 13,848, trait 28,056 → 28,389 instantiations. enum does not change. `index.d.ts` 127.65 → 128.80 kB. The core
budget goes from 13,600 to 14,000, and the declaration budget from 128 to 132 kB. The production bundle does not change.

### Rejected: `create` on a sealer

**2026-10-21: the sealer itself is removed (§6.12).**

A sealer is callable, so adding `create` removes no construction path, and **all it gains is a namespace**. The problem is that **the name makes a promise it cannot keep**.

```ts
const Task = Val.sealer<Task>().implCreate((t: Fields) => ({ id: uuid(), ...t }));

Task.create({ title: "x" }); // id is assigned
Task({ id: "forged", … });   // ← passes right next to it
```

A companion's `create` means something as part of "generation is `create`, sealing is the seal, and no other path makes a value" (§6.7 / §6.8). The same name on a sealer would make the same `create` differ in strength by type: it reads as a guard and guards nothing. `.fixed` (§6.10) is also a companion builder step, so the sealer would get only half the toolset.

If all you want is an alternative constructor with several parameters (`Point.create(x, y)`), a plain exported function is enough. And **"I want `create` on a sealer" usually signals that you want a companion**: if there are fields to generate, not just anyone should be able to pass a raw payload. Leaving `create` off the sealer pushes users toward a companion.

This step can be added in a backward-compatible way, so we can reconsider once real examples accumulate.

## 6.8 Make the seal the only gate

**`create`'s return value goes to the seal.** `create`'s return type is fixed to `SeedOf<V>`, and the public `create` becomes `seal(create(...args))`.

```ts
.implCreate((f: Fields) => ({ id: crypto.randomUUID(), ...f })) // only builds the payload
.implSeal((u: SeedOf<User>): Result<User> => check(u)) // the only place that seals
User.create(fields); // → Result<User>
```

- **A single path makes values.** "A payload becomes a Val only through the seal" becomes a library invariant, and `create` shrinks to "build a payload from the arguments". The exception is `.implCreate.noseal`, which skips the seal in production (§9)
- **Return types line up.** Before, `create` could return `User` while `from` returned `Result<User>`. Now both return `Constructed<V, F>`
- **User code has one fewer `Val.of`**
- **Without a custom seal, it falls back to the default seal (a copy).** If the `implCreate` constraint depended on whether `F` is present, the type of `create` would depend on registration order. So it always requires `SeedOf<V>`, and the runtime decides which seal to use

The cost is that **`create` itself can no longer fail**. If it returned `Result<SeedOf<V>>`, the library would have to bind it, which violates "the library does not know `Result`" (§6.3). Move checks on input that may be invalid to the seal (`seal(v: object)` passes the constraint, so the zod form works as is; rejected since 2026-12-24, §6.7). Anything that must fail while building the payload goes to a plain exported function. → Since 2026-10-26, it goes in an `implAssoc` member, which calls the `seal` it receives itself (§6.13).

### The seal's argument stays immutable, and `Val.of` copies once

We once implemented a mutable seal argument (`PayloadOf<V>`), with the public `seal` deep-copying at the entry. The reasons were that normalization could `sort` an array, and that the payload could go to someone else's function that requires a mutable type. We dropped it:

1. **It becomes an immer-style mutable draft.** That contradicts the style of deriving values from values
2. **ES2023 made it unnecessary.** With `toSorted` / `toSpliced` / `patch` / `toReversed`, normalization can derive instead of mutate
3. **It copies twice.** The deep copy at the entry adds to the deep copy in `Val.of` at the end

With the argument back to `SeedOf<V>`, **the copy at the entry is not needed at all**. A seal that receives a readonly argument does not touch the caller's object (unless it casts), and `Val.of` takes ownership. Without a custom seal, the default seal (`copy`) makes that one copy.

What is lost: passing the payload as is to someone else's function that requires a mutable payload. Put `Val.unwrap` or a spread in between (§4).

The type of the public `seal` is the registered function itself. The zod form (`seal(u: object)`) still accepts wide input. Withdrawn 2026-12-24: the public `seal` takes the payload (§6.7).

### Paths and copy counts

`copy` is a deep copy that walks the whole payload once. A shallow copy (a top-level spread) is counted separately. A nested child Val is included in the deep copy, but **the child's seal does not run again** (no dispatch, §5).

| call                                                         | goes through the custom seal  | shallow copies                 | deep copies                          |
| ------------------------------------------------------------ | ----------------------------- | ------------------------------ | ------------------------------------ |
| `Val.of<V>(x)` / the sealer's callable `V(x)`                | no (this is the default seal) | 0                              | 1                                    |
| `Val.of.nocopy<V>(x)` / `V.nocopy(x)`                        | no (chooses to adopt)         | 0                              | **0**                                |
| `V.seal(x)` (custom seal)                                    | yes                           | 0                              | 1 (the default seal at the end)      |
| `V.seal.nocopy(x)`                                           | yes                           | 0                              | **0** (adopts the received payload)  |
| same, validation fails and returns `Err`                     | yes                           | same                           | **0** (skips the default seal)       |
| `V.patch(v, patch)` (no custom seal)                         | no                            | 1 (merge)                      | 1                                    |
| `V.patch(v, patch)` (custom seal)                            | yes                           | 1 (merge)                      | 1                                    |
| `V.create(args)`                                             | yes                           | what create builds (usually 1) | 1                                    |
| `V.create.nocopy(args)`                                      | yes                           | what create builds (usually 1) | **0** (adopts the received payload)  |
| `V.create()` (`.implCreate.noseal`)                          | not in production             | what create builds (usually 1) | 1 (0 with `.nocopy`)                 |
| a custom `patch` in `.impl` → the seal in the third argument | yes                           | depends on the implementation  | 1                                    |
| a custom `patch` in `.impl` → `Val.of`                       | **no**                        | same                           | 1                                    |
| `Val.unwrap(v)` → transform → `V.seal(...)`                  | yes                           | the transform's                | **2** (once in unwrap, once in seal) |

- The default canonical path deep-copies once, and the matching `.nocopy` zero times. The choice is always made at the final seal, "the moment it becomes a value"
- A failing path does not copy. Input that fails validation does not pay for a copy
- Shallow copies come from the structure of the path itself (the merge, `fn`'s return)
- Only a derivation through `Val.unwrap` copies twice. This is why §4 says "do not use `unwrap` to derive"

**"1 deep copy" counts walks, not the amount walked.** The copy stops at owned nodes (§4.1), so you pay only for the newly built part, not for the size of the value.

Measured on a payload of 101 nodes, production build:

| call                                     | µs/op  |
| ---------------------------------------- | ------ |
| `City({ ...fresh, name })`               | 11.087 |
| `City({ ...city, name })`                | 0.151  |
| `City.patch(city, { name })`             | 0.229  |
| `City.patch(city, { geo: { lat: 36 } })` | 0.439  |

**The origin of the nodes passed in**, not the path, decides the 70x difference. Spread a value and pass it straight to the constructor, and the copy stops at the owned nodes. Assemble an object from outside and pass it, and everything is copied.

Deep patch (§6.2) makes this finer-grained. Only the nodes on the path the patch touched are new, and every sibling passes through as owned.

### Pass the default seal as the second argument

Creating a value inside a custom seal used to require writing `Val.of<Age>(n)` with its type argument. Passing the default seal (brand + copy, which is `Val.of` bound to the type and, since 2026-12-25, to the payload) as the second argument removes it.

```ts
.implSeal((n, sealed) => (n >= 0 ? ok(sealed()) : err("negative")))
```

This mirrors how `equals` passes `deepEquals`. What it receives is **the default** seal, not itself, so there is no recursion. A seal written with one parameter is registered as is. The public `seal` takes the payload alone (§6.7, 2026-12-24).

**`Val.of` stays public anyway.** Removing it would stop `.impl` methods from creating values of their own type, would make a companion without a seal (§6.5) impossible, and would force revalidation through the seal when lifting an already validated value (a JSON round trip, a test fixture). And `payload as Age` remains, so **this is not a hole that can be closed**. `Val.of<Age>(x)` is an escape hatch that grep can find, because the type argument is explicit.

| where the value is created                | means                        |
| ----------------------------------------- | ---------------------------- |
| inside a custom seal                      | the seal in the 2nd argument |
| an `.impl` method / lifting at a boundary | `Val.of`                     |

## 6.9 How the name became `seal`

The registration step was `implFrom`, and the added method was `from`. We dropped names one after another.

- **`from`**: `implFrom` reads as Rust's `impl From<T> for U` (conversion from any type). That is what `create` means now, so **the name pointed at the opposite of what it did**
- **`validate`**: checking is only one of the things a seal does. Normalization (Email in §5) and wrapping in a `Result` are not "validation", and a `validate(x)` that copies its argument is odd. The word also invites misreading it as a predicate that returns a boolean
- **`parse`**: it reads naturally for both the copy and the failure. But parse means "decode loose input into a type", so **the name does not explain why the argument is fixed to the payload**. That constraint is essential for `patch` to go through the seal, and it must not look arbitrary
- **`seal`**: what gets sealed is the contents themselves, so the name says the argument is the payload. It is already library vocabulary (`Val.sealer`), and the three-way split lines up. The verb also conveys the §6.7 convention "do not generate"

|                   | argument | constraint                                 |
| ----------------- | -------- | ------------------------------------------ |
| `Val.sealer<V>()` | payload  | none (brand + copy only)                   |
| `.implSeal(f)`    | payload  | yes                                        |
| `.implCreate(f)`  | any      | builds a payload and passes it to the seal |

**The remaining risk is confusion with `Object.seal` / `sealed class`.** JS's `Object.seal` forbids adding properties at run time, but valof does not freeze (§7.1). In Rust / Scala / Kotlin, `sealed` is an adjective on a type declaration (a closed inheritance hierarchy), while here it is a verb that creates a value. valof has neither subtyping nor variants, so there is little to misread, but one line in the README and the docs rules it out.

## 6.10 `fixed`: keys excluded from the derivation paths

**On 2026-10-22, this moved to the companion type argument `Unpatchable<K>` (§6.12).** What follows records the time when it was a step.

The §8.4 pattern, keeping the `id` that `create` generated away from the derivation paths, could be written only by **overriding `patch`**. The override's body did not differ from the default by a single character. **Its only content was the patch type.** §6.5 / §6.6 decided "do not make people write rubber stamps", yet the most frequent pattern forced one.

A declaration step is added.

```ts
Val.companion<User>()
  .implCreate((f: Fields) => ({ id: crypto.randomUUID(), ...f }))
  .implSeal(seal)
  .fixed<"id">();
```

### Keys are passed as a type argument (they do not exist at run time)

Passing the key as a string, `fixed("id")`, would make it known at run time too, but we chose the type argument alone. That matches the brand being a phantom, and the guarantee is the level §8.4 already accepts ("ordinary update paths cannot touch it. `Val.of` can forge it"). Restoring the old value at run time when the types are bypassed (through `any`, for example) would also hide bugs.

With `update` removed (§6.4), nothing remains at run time. The patch argument of `patch` becomes `Patch<Omit<SeedOf<V>, K>>`, a type-only operation.

### Name

It went through `implProtect` / `implFinal` / `implMinted`, became `unpatchable`, and was then renamed `fixed`.

- No `impl` prefix. `impl*` means "provide an implementation of X", but this step passes no function and only declares something about the type. **Names should tell steps that provide implementations apart from steps that declare properties**
- `final` brings in JVM vocabulary (`final val` / `sealed abstract class`) and invites misreading `seal` as in `sealed trait`. `finalize` reads both as a GC finalizer (`FinalizationRegistry`) and as the end of a builder (`.build()`)
- `minted` fits the role of `create` best, but its meaning is unclear on a type without `create`, and readers outside the English-speaking world find it hard to understand
- `unpatchable` takes its meaning only from the already public `Patch<T>`. It brings in no new metaphor and promises no more than it does

### `unpatchable` → `fixed`

When `with` was renamed to `patch` (§6.2), the stems collided. `unpatchable` restricted both derivation paths of the time, but the old name read as blocking only `patch`. That reading lets through the very forgery it was meant to prevent.

`fixed` shares no stem with `patch` and does not depend on whether `create` exists. It belongs with fixed-point and fixed rate, so it suggests neither inheritance nor visibility.

**It stays an adjective.** The decision above still holds: this step passes no function and only declares a property, and its name sets it apart from `impl*`, which provides implementations. `fix` would be an imperative and erase that distinction, and `.fix()` in a chain reads as "repair".

- **`final`**: still rejected as above. §6.9 names, as `seal`'s remaining risk, JVM vocabulary leading readers to misread `seal` as `sealed trait`, and `final` amplifies it
- **`lock`**: imperative and not misread, but only one boolean remains at run time, so "lock" promises too much
- The internal type `Patchable<V, P>` is renamed `Derivable<V, P>`. It is the surface of all derivation paths, so it should not carry the stem of one of them
