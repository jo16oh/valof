# 3. Allowed types

The constructor and `Val.of` accept only the following types.

```ts
type Primitive = string | number | boolean | bigint;
```

`undefined` is allowed only as a field's value (§3.5). `bigint` was removed on 2026-10-28 and allowed again on 2026-11-18 (§7.8).
`null` is allowed inside objects and arrays but not at the top level (§9), because its intersection with the brand
is `never`, so it cannot be told apart as a distinct Val.

A payload may hold a nested plain object that is not a Val.

### A nested object is allowed, corrected 2026-12-28

```ts
type Profile = Val<"Profile", { name: string; address: { city: string } }>;
```

This section used to say "Plain nested objects are forbidden. Nesting must always be a Val." The types never enforced
that. `Validate` has recursed into a nested object since the first implementation (#1, 2026-09-04), and the book nests objects
in its examples. Make a nested object a Val where it needs a name, a seal or an `equals` of its own.

**Withdrawn: `no-data-type-outside-valof` reports a nested object** (user, 2026-12-28). The rule reported an object nested in
the payload of a Val or a variant, and was about to report one in a `Val.Record` too. Rust needs a name for every struct,
because it has no anonymous ones. TypeScript has anonymous object types, so forbidding them gains little and makes a declaration
longer. The rule still reports an exported data type declared outside Valof (§14.31).

### Criteria for an allowed type, 2026-11-18

A type is allowed if it meets both criteria.

1. **It is immutable.** A value that changes after the seal breaks `equals` and the ownership record (§4.1)
2. **valof can see its value.** It is a primitive, or an object that holds its data in its own properties, so valof's copy and `equals` work on it

| Type                                             | 1. Immutable | 2. Value visible             | Verdict                |
| ------------------------------------------------ | ------------ | ---------------------------- | ---------------------- |
| bigint                                           | ✓            | ✓ (a primitive)              | Allowed (§7.8)         |
| `ArrayBuffer`, typed arrays, `SharedArrayBuffer` | ✗            | ✓                            | Forbidden              |
| `Blob`                                           | ✓            | ✗ (read only asynchronously) | Forbidden              |
| Temporal                                         | ✓            | ✗ (held in internal slots)   | Forbidden              |
| `Date`, `Map`, `Set`, `URL`, `RegExp`            | ✗            | ✗                            | Forbidden (§7.2, §7.3) |
| symbol                                           | ✓            | ✓                            | Forbidden (below)      |

Crossing JSON is not a criterion. Whether a value crosses a boundary depends on the route, not on its type (§1).

- **Binary types.** Another worker can write to a `SharedArrayBuffer`, so `equals(a, b)` changes over time. Copying it in the seal removes the sharing, and not copying it breaks the ownership record. `Object.freeze` throws on a typed array, so the development freeze breaks. **Rejected: a wrapper type.** WebGL, WebGPU, wasm and codecs take the raw buffer, so the wrapper protects nothing once the buffer is passed. Keep a buffer in a class, and model what it means, and the messages that carry it, as Vals
- **Temporal.** It has no own properties, so `equals` reads every Temporal value as `{}` and returns `true`, and the seal's spread copies it to `{}`. `structuredClone` throws, and RSC turns it into a string whose type is still a Temporal. Allowing it would need a branch per type in the copy and `equals`. §8.2 stays the recommendation
- **Blob.** It is immutable and `structuredClone` carries it, but its content is read asynchronously, and it has no own properties to compare
- **symbol stays forbidden.** `equals` compares a symbol by identity, and `Symbol("k")` is not equal to the original after any boundary. `structuredClone` throws on it. `Symbol.for("k")` stays equal, but it gains nothing over the string `"k"`, and RSC carries it only from the server to the client

## Why this restriction

1. **Structural equality is well-defined.** There are no prototypes or cycles to consider
2. **Data crosses serialization boundaries.** JSON and `structuredClone` carry a payload intact, and the receiver seals it again. A clone within one thread is outside the guarantees (§1)

Arrays are checked recursively. Without that, `string[][]` (matrices, grids) could not be written. A record keyed by any string is a `Val.Record` (§3.5).

## Do not write `readonly` in a payload

`Val<K, T>` is `DeepReadonly<Checked<T>>`, so a payload written as mutable becomes readonly too, whether it is an array, a tuple or an object. So does `SeedOf`, and so do `Patch` (via `Derivable`) and `EqImpl`, which build on it. The API is the same whether the payload writes `readonly` or not.

**Writing it costs you.** `Val.unwrap` returns `PayloadOf<V>`, which is the type as written.

```ts
type R = Val<"R", { tags: readonly string[] }>;
Val.unwrap(v).tags.sort(); // ✗ readonly string[] has no sort
```

The purpose of unwrap, "a mutable copy to pass to code that does not know about readonly", is defeated by the `readonly` in the definition. The docs used to recommend `ReadonlyArray` / `Readonly<Record>` in both the allowed-types table and the examples, so both now use the plain form.

Since 2026-11-18, valof-lint's `no-readonly-payload` reports a `readonly` written in a payload (§14.29).

## Migration friction

A nested object from an API response or existing code can be passed as is where the payload declares it as a plain object. Where
the payload declares a Val, the child has to be sealed before the parent (§4.1).

## Wrapping primitives directly

```ts
export type IsoDate = Val<"IsoDate", string>;
```

An important use case (§8.2).

### A primitive cannot be intersected with an object type, 2026-12-22

```ts
type Uuid = string & { format?: "uuid" }; // a tag, as type-level validators declare it

type User = Val<"User", { id: Uuid }>; // passed before
type UserId = Val<"UserId", Uuid>; // TS2344 before, on `toString`
```

`Validate` rejects a primitive intersected with an object type that holds a key the primitive lacks, or narrows a member the primitive has. It does so at the root, in
a field, in an enum's variants and shared fields, and in a trait's shape, with "a primitive cannot be intersected with an object type; write the plain type". The message avoids "tag", which names an enum's discriminant (user, 2026-12-22).

- **A Val's brand already tells values apart, and the seal does not check the format.** The tag made a value look checked when
  nothing had checked it
- **Rejected: allow a tagged primitive at the root too** (the first form of this change). A tagged primitive extends `object`,
  so each check that tells a primitive from an object read it as an object. A recipe's draft, a field holding it beside an
  object or an array, an enum's variant, a trait's shape and the parameter of `.implSeal` each needed a fix. Together they
  added 181 instantiations to core, and unions of tagged primitives that `equals` cannot tell apart stayed open
- **A tag may narrow a member the primitive has,** such as `string & { length: 5 }` and `true & { valueOf(): true }`. The check compares the members of `T` with the plain primitive's, because TypeScript infers the object part of a literal or a template literal type as the whole type. It also tests whether the plain primitive fits the object part, since an overloaded member, such as `toLocaleString`, fits a narrower one in the comparison.
- **A key every object has is not a tag.** `string & Object` and `string & { constructor: Function }` fit a plain `string`
- **`string & {}` is a `string`.** It holds no key beyond those of `string`, and it keeps an editor offering the literals of
  `"a" | (string & {})`. At the root, `Allowed` checked the methods of such a type as fields. It now accepts any primitive that `Validate` accepts
- **A validator that reads tags from a type, as typia does, checks the tagged type in the seal.** The payload holds the plain type: `.implSeal((user, sealed) => (typia.is<UserInput>(user) ? sealed() : undefined))`
- **Rejected: export a type that strips the tags** (user, 2026-12-22). Only typia's users need it, and each can write it
- **The check runs only where the type includes a primitive.** Run on every value, it added 157 instantiations to core, not 23
- **`Tagged` splits its two checks into separate aliases.** In the branch of `T extends object`, a check of `T` against a primitive reads `string & object`, which is `never`
- **Breaking change.** A field or a trait's shape typed with a tagged primitive passed before, and is now rejected. It ships as a fix, because such a payload is rare
  (user, 2026-12-22)
- **Cost.** core 13,073 → 13,096, trait 27,455 → 27,476, enum 58,397 → 58,450 instantiations, `index.d.ts` 121.28 → 122.25 kB
- **What the check missed, 2026-12-22.** The type hunts found four cases, and each is now rejected or accepted as it should be
  - **A Val holding a primitive, intersected with a tag,** as `UserId & { format?: "uuid" }`. `Validate` read a Val by its brand alone, and `Tag` left every Val out. Now `Validate` tests a Val holding a primitive with `Tagged` too. `Tag` reads as a tag a key the Val's public members lack, or a member the object part narrows. For a Val, `Tag` skips the test of whether the plain primitive fits the object part, since the brand is an object part no primitive fits
  - **`` `x${string}` & {} `` at the root,** which was rejected with the expanded constraint of `Allowed`. `keyof` of such a type
    stays unresolved, so the conditional type in `IsRec` stayed deferred. `IsRec` now reads the object part of a primitive alone
    - **2026-12-27: `IsRec` no longer reads `keyof`.** ``(`x${string}` & {}) | "a"`` was still rejected at the root, and a union with an object left `keyof` unresolved.
      `IsRec` now tests whether `T` is assignable to an object with the key of `Rec` and a value of `unknown`. That does not read the type argument
      of the `Rec`, so a type that references itself still resolves
  - **A tagged key of a `Val.Record`.** `Val.Record` now constrains its key with `RecordKey`, which tests it with `Tagged`. An alias whose key is a type parameter, such as `type G<K extends string> = Val.Record<"G", Record<K, number>>`, is now rejected, as an alias whose value is a type parameter already was
  - **An enum's variant whose payload is `string & {}`.** `VariantsFault` tested `[P] extends [object]` first, and such a type
    extends `object`. It now tests `Primitive` first, so the declaration is rejected with "a variant's payload must be a record of fields". Since 2026-12-27,
    `kindOf` gives it the kind `"primitive"` (§9)
  - **Cost.** core 13,114 → 13,294, trait 27,492 → 27,820, enum 58,460 → 59,438 instantiations, `index.d.ts` 122.38 →
    123.09 kB. Testing every primitive with `Tagged` in `IsRec` added about 4,000 to trait. Inferring the object part instead adds a tenth of that
- **A primitive intersected with `{}` was read as an object in other places, 2026-12-27.** `string & {}` extends both `Primitive` and `object`, and `keyof` of
  `` `x${string}` & {} `` stays unresolved, so a check must test `Primitive` first
  - **In a field, `(string & {}) | string[]` and `(string & {}) | { a: string }` were rejected** as unions of objects. `ValidateMixed` now reads such a union as a primitive beside one other
    kind, and `DeepReadonlyValue` and `Opened` separate the primitive from the rest before they read a key. At the root, such a union is still rejected, now with "not a plain value"
  - **A recipe could not read a field of `string & {}` as a string,** because `Drafted` mapped it as an object. It could not assign a field of `` `x${string}` & {} `` either
  - **A plugin that required `` `x${string}` & {} `` could not read `self.length`.** `InferKind` read `keyof`, so the plugin's kind stayed unresolved. A union of that type with an object is still rejected as a requirement, now with "not a plain value"
  - **`` `x${string}` & (() => void) `` and `"x" & (() => void)` were accepted,** because a function type adds no key for `Tag` to find. `TaggedObject` now tests for a function first
  - **Rejected: testing `[T] extends [AnyVal | Primitive]` at the top of `DeepReadonlyValue`.** The tests' type check did not finish on TypeScript 7
  - Cost: core 14,389 → 14,325, trait 28,375 → 28,380, enum 65,384 → 65,358, plugin 69,410 → 69,193 instantiations. Giving a name, `HasRecKey`, to the type that `IsRec`
    compares with saved 86 in core

## 3.5 `null` and `undefined`

|                        | Verdict                                                                        |
| ---------------------- | ------------------------------------------------------------------------------ |
| Nested `null`          | Allowed                                                                        |
| Top-level `null`       | **Forbidden**                                                                  |
| `?` (absent key)       | ~~Allowed~~ **Forbidden**, 2026-11-17 (below)                                  |
| `undefined` as a value | ~~Forbidden~~ **Allowed on a required key**, 2026-11-17 (below)                |
| `undefined` in a patch | ~~Reserved to mean **delete the property**~~ sets the field, 2026-11-17 (§6.2) |

### Why "no `undefined` as a value" rather than "no `undefined`"

Only "the key exists but its value is `undefined`" breaks.

```ts
JSON.parse(JSON.stringify({ a: undefined })); // {}: the key disappears
structuredClone({ a: undefined }); // { a: undefined }: the key stays
```

The two serialization paths disagree. That is the real reason to forbid it.

Optional properties themselves are harmless. If the key does not exist, `JSON.stringify` does not emit it, and after `parse` the key still does not exist. `structuredClone` behaves the same, so the round trip is symmetric.

In TS, `?` is by far the most idiomatic form, so forbidding optional properties outright and forcing `nickname: string | null` is not acceptable. So an absent key is fine, and `undefined` as a value is forbidden.

### Checking with types

Optional keys can be detected.

```ts
type OptionalKeys<T> = {
  [K in keyof T]-?: {} extends Pick<T, K> ? K : never;
}[keyof T];
```

`-?` is needed to keep `undefined` out of the mapped value type.

`Validate` uses it to strip `undefined` from the optional keys only, then checks.

```ts
type Invalid<Msg extends string> = { readonly __valError: Msg };

type Validate<T> = [T] extends [Primitive]
  ? T
  : [T] extends [AnyVal]
    ? T
    : [T] extends [ReadonlyArray<infer E>]
      ? ReadonlyArray<Validate<E>>
      : [T] extends [Function]
        ? Invalid<"functions are not allowed">
        : [T] extends [object]
          ? {
              [K in keyof T]: K extends OptionalKeys<T>
                ? Validate<Exclude<T[K], undefined>> | undefined
                : undefined extends T[K]
                  ? Invalid<"required property cannot be undefined; use null or make it optional">
                  : Validate<T[K]>;
            }
          : Invalid<"not a plain value">;
```

The non-distributive form `[T] extends [X]` checks a union such as `string | null` as a whole. This rejects `Val<"User", { nickname: string | undefined }>`.

### A type alias cannot have a self-referencing constraint

The original plan was a self-referencing constraint, `T extends Validate<T>`, to "raise the error at the type definition". On a type alias, that gives **TS2313 "Type parameter 'T' has a circular constraint"** (a generic function's type parameter can have one, but `Val` is a type alias). A conditional type runs the same check instead.

```ts
type Val<K extends string, T> = [T] extends [Validate<T>]
  ? DeepReadonly<T> & Brand<K>
  : Validate<T>;
```

On a violation, it resolves to a `Validate<T>` that contains `Invalid<Msg>`. That does not satisfy `AnyVal`, so passing it to `Val.of` / `Val.sealer` / `Val.companion` is an error.

```
Property '[__brand]' is missing in type
  '{ nickname: Invalid<"required property cannot be undefined; use null or make it optional"> }'
but required in type 'AnyVal'.
```

**The error moves back from the type definition to the first use.** The message comes out as intended. The check applies once, from `Val<K, T>`, so the inference cost advantage holds.

**2026-11-04: report on the type definition line too.** `Val<K, T extends ValidateFields<T>, Tr>`. `ValidateFields` is the object branch of `ValidateValue` extracted as a mapped type, and it is the same constraint as `Payload`'s (§9 "Add the payload rule checks to `Payload`"). A mapped type does not give TS2313. A Val that references itself through `Rec` does not cycle either (TypeScript 5.9.3 / 7.0.2). The conditional type above (the verdict) stays.

- **What the type definition line does not catch.** ~~Root `null`, `bigint`, `symbol`, functions, numeric keys, unions of valid objects.~~ → The top level is now reported on the type definition line too (`Allowed` below). Only conflicts with a trait remain. The constraint reads only `T`
- **`Allowed<T, Owner>`, 2026-11-04.** The constraint of `Val` and `Payload`. Given a whole Val as a type argument, it returns a dedicated `Invalid`. If `Validate<T>` returns an `Invalid` at the top level, it returns that. If it returns `Refused` (a `Payload` whose top level was refused, that is, an `Invalid` itself), it returns `Refused`. With `Invalid` as the constraint, an `Invalid` type argument would satisfy it. The rest goes through `ValidateFields<T>`, field by field (the message names the field), except a primitive, which is accepted as is since 2026-12-22 (§3 "A primitive cannot be intersected with an object type")
  - **Reading `Validate<T>` inside a conditional type does not cycle.** `T extends Validate<T>` is TS2313, but using the result of `[Validate<T>] extends [Invalid<infer M>] ? … : …` as the constraint does not cycle (TypeScript 5.9.3 / 7.0.2). §9 left this out because "it would hold the root rules twice", but reading `Validate` directly does not duplicate them
  - **A whole Val as a type argument is refused.** `Val<"UserId", Id>` was already `never` on main, with two brands colliding. `Payload<User>` takes out the shape the way `PayloadOf<User>` does, but it makes the dependency run Val ← Payload. Define the common shape first with `Payload<T>` and use it in the Val (Payload ← Val). The wording is the user's (on the `Payload` side, the subject is `a Payload's`): `a Val cannot be used as {another Val's | a Payload's} type. Define common shape using \`Payload<T>\`, and use it in Val's declaration.`
  - ~~**No branch for `Rec`.** `Val<"Top", Rec<Other>>` passes without one (confirmed by a test-audit mutation). A self-referencing `Val<"Self", Rec<Self>>` is TS2456 with or without the branch~~ → Reversed, 2026-12-21 (§3.7 "A `Rec` is not a payload")
  - **What leaked when the constraint was `ValidateFields` alone.** Passing a whole primitive or array Val made `ValidateFields` map the Val type itself, which gave a confusing TS2344. An object Val passed through and became `never`
- **A Val whose payload contains a type parameter cannot be written.** `type Page<T> = Val<"Page", { items: T[] }>` is TS2344. `Val<K, string>`, with only the brand as a type parameter, passes. `Page<User>` and `Page<Post>` sharing one brand goes against nominal typing, so rejecting it is fine. `type Branded<K, T> = Val<K, T>` (§14.7) can no longer be written either
- **Enum Variants are not constrained.** `Enum` and `VariantOf` build the Variant Vals generically, so they use `UncheckedVal`, which has no constraint. Hovers and error output still print `Val<…>` / `VariantOf<…>`. Reporting a Variant's payload on the Enum declaration line has not been started
- **Breaking change.** Vals whose payload contains a type parameter, and code that declares a payload that breaks the rules without using it
- **Cost.** Instantiations core +249, trait +223, enum +145, `index.d.ts` +0.91 kB (mostly JSDoc; TypeScript 5.9.3, against #123). Of that, `Allowed` accounts for core +194, trait +171, enum +102 and +0.26 kB

### The `exactOptionalPropertyTypes` wall

**Recommended again, 2026-11-18.** It was dropped on 2026-11-17, because every key is required (below) and `patch` takes
a recipe (§6.2), so neither a payload nor a patch holds an optional key for EOPT to check. The recommendation came back
(§6.2), because a hole that opens only without it is outside the guarantees (§1).

With EOPT **off** (the TS default), `{ a?: string }` and `{ a?: string | undefined }` are literally the same type, and the language has no way to tell them apart. So the following cannot be detected.

```ts
const raw: { nickname?: string } = { nickname: undefined }; // legal with EOPT:false
User(raw); // passes the type check. The key exists and its value is undefined
```

With EOPT on, `Record<K, undefined> extends Pick<T, K>` can detect it. Enabling it can produce many errors in existing code, so **it is not required**.

When freeze was cut (§7.1), the argument was "breaking it needs `as any`". This one **leaks from ordinary code with no cast**. So this guarantee is weaker.

### Defuse it in two layers

1. Remove `undefined` from `Primitive`
2. Add the `Validate` above
3. **Strongly recommend EOPT: true** in the README, without requiring it
4. `patch` reads an `undefined` key in a patch as deletion and drops it after the merge (§6.2)
5. **The default deep equals ignores keys whose value is `undefined`** (§5)

Item 5 does the work. If `{ a: undefined }` and `{}` are equal, the disagreement between the two serialization paths **can no longer be observed**. The runtime cost is almost zero, and it comes along with the implementation that makes the comparison independent of key order.

Types prevent most of it, and equals defuses the rest. This balances adoption cost and guarantees better than requiring EOPT to close the gap fully in types.

### Interop friction

`undefined` comes from many places in TS (`Array.prototype.find`, `Map.get`, index access with `noUncheckedIndexedAccess` on, OpenAPI/GraphQL codegen, form libraries, destructuring defaults). More places need a `?? null` before passing to seal.

That is **exactly where a smart constructor should normalize** (before the seal since 2026-12-23, §6.7), consistent with §5's principle of "construct in canonical form". The README states it as the message "normalize at the boundary".

### A side benefit

`undefined` cannot exist as a value, so `undefined` in a `patch`'s patch **can serve as a deletion sentinel** (§6.2).

```ts
User.patch(user, { nickname: undefined }); // deletes nickname
```

If both `null` and `undefined` were allowed as values, this sentinel would not work. A dedicated sentinel would be needed to tell "set it to `null`" from "delete it".

In this library, updating a value always creates a new object, so "assign `undefined` to a property" never happens in the first place. Removing `undefined` from the value space loses no expressiveness.

Likewise, deep equals never faces the awkward question of whether `{ a: undefined }` equals `{}`.

### Every key is required, 2026-11-17

Reverses this section's verdict on `?` and on `undefined` as a value. A key cannot be optional, and a required key may be typed
`T | undefined`. The value keeps the key holding `undefined`.

**An optional key let a hidden key through `seal`.** TypeScript has no exact types. A variable whose static type leaves a key
out is assignable to a payload where that key is optional, and the value it holds there reaches the seal unchecked (type-hunt,
2026-11-17).

```ts
type Shop = Val<"Shop", { name: string; home?: City }>;
const full = { name: "s", home: { name: "kyoto" } };
const narrow: { name: string } = full;
Shop.seal(narrow); // home is typed City, and City.seal never ran
```

A required key cannot be left out of the static type, so no key can be hidden from the seal. Every field's value is checked against its type. Since 2026-12-24, the parameter of a custom seal cannot have an optional key either (§6.7).

- **A key holding `undefined` is better than a type that does not match the value.** `Object.keys` lists the key and `in` finds it, which matches
  the type. With the key absent, `"k" in v` would narrow to `never` on the branch the runtime takes (user, 2026-11-17)
- **The `JSON.stringify` and `structuredClone` disagreement above stays.** `equals` already reads a key holding `undefined` as
  absent (§5), so two values on either side of a JSON round trip still compare equal
- **An array element and a tuple element still cannot be `undefined`.** JSON writes one as `null`. An optional tuple element is
  rejected too (§4.2). A union of tuples, `readonly [number, number] | readonly [number, number, number]`, writes the same JSON
- **The whole payload cannot be `undefined`**, as before
- **Both reasons stand after §1 was re-based (2026-11-18).** The JSON round trip is no longer guaranteed, but JSON rewrites an `undefined` element to `null` without an error, and the receiver seals a value its type does not describe. A bigint makes `JSON.stringify` throw instead (§7.8). The whole payload is rejected for the reason a top-level `null` is: its intersection with the brand is `never`
- **A record's key is not optional.** `Record<never, never> extends Pick<T, K>` is true for an index signature as well, so a key
  that is not a literal (`string`, a pattern, a branded string) is read as an index signature first
- **Rejected: `Val.Option<T>`.** A marker type, required in the type, whose `undefined` the seal drops so the key is absent. Once
  `T | undefined` is allowed, the marker adds a name and no behaviour, since the runtime drops by value, not by field. The probe
  cost core +852, trait +1,282 and enum +2,607 instantiations
- **Rejected: `?:` in the value and a required key in the seal's input.** `in` would match the type, but `Shop.seal({ ...shop })`,
  `Shop.seal(shop)` and a `Replacer` returning its argument would all be type errors
- **Rejected: a sentinel such as `Val.Option.Undefined`.** Every boundary would convert `undefined` to it, and `nocopy` would
  leave it in the value
- **Breaking change.** A payload with `k?: T` is a type error whose message gives the fix. valof-lint's own `Rule.optIn` and `Enabled` now type the
  field `T | undefined` or required
- **Cost.** Val 1.04 → 1.01 kB gzipped (`patch` no longer deletes). core 9,724 → 9,598, trait 25,024 → 24,966, enum
  47,475 → 46,751 instantiations

### No index signature, 2026-11-17

A record keyed by any string (`Record<string, V>`, a pattern, a branded string, `{ [k: string]: V }`) is a type error in
a payload, whose message names `Val.Record`. A payload may be a mapped type over literal keys, since that lists every entry.

**An index signature lets a narrowed variable hide entries.** It claims a `V` under keys it never lists, and TypeScript
assigns a type listing some entries to it. The seal took the hidden ones unchecked, at any depth, the root included.

```ts
type PriceTable = Val<"PriceTable", Record<string, Money>>;
const known: { apple: Money } = full; // full also holds fig: { amount: "raw" }
PriceTable.seal(known); // fig is typed Money, and Money.seal never ran
```

**`Val.Record` replaces it.** It is a Val whose companion comes from `Val.Record.companion`, since types are
erased, and at run time a record's input looks like an array Val's. Its type arguments are a brand and a record type since 2026-12-24 (§8.3). Before,
they were a brand, a key type and a value type. Below, `K` is the key type and `V` the value type.

- **`fromEntries` takes an iterable of entries, never a plain object.** An entry is a `readonly [K, V]` tuple, and a tuple has
  no hidden elements. A later entry with the same key wins, as in `new Map` and `Object.fromEntries`
  - **`Object.entries` of a narrowed variable hides entries again** (user, 2026-11-18). lib types `Object.entries(o)` by the
    implicit index signature of `o`'s type, so the entries of `const b: { a: string } = { a: "a", b: 1 }` are typed
    `[string, string][]` and hold `["b", 1]`. An interface type gives `[string, any][]`. Either reaches `fromEntries` with no
    error. The types cannot distinguish these entries from checked ones. `Object.values` types every value the same way.
    The book warns about both
  - **The book warns about it, and Valof's types stay as they are** (user, 2026-11-18). The hole is in how TypeScript
    types `Object.entries` and `Object.values`, not in Valof's types
  - **Rejected: a lint rule that follows `Object.entries` to `fromEntries`.** Without types it follows the result only
    within one function: the direct argument, a method chain, a `const`, `new Map(…)`. A value passed through a
    parameter, a return or an array is out of its reach, and a rule that catches some forms reads as a guarantee (user).
    Types do not help, because the entries' type does not record where they came from
  - **Rejected: an opt-in override typing `Object.entries` and `Object.values` as `unknown`.** It closes the hole, but
    it changes every call in the application. ts-reset does not change the types of `Object.keys` and `Object.entries`,
    and users of better-typescript-lib, which types `Object.entries` this way, report it as a bug
    (uhyo/better-typescript-lib#56)
  - **Rejected: `fromEntries` takes only a `Map`.** `new Map(Object.entries(x))` is typed `Map<string, V>`, so `new Map`
    carries the same hole
  - **Rejected: forbidding `Object.entries`.** Data from outside, such as parsed JSON or a parser's nodes, arrives as a
    plain object, and `Object.entries` of a type with an index signature is sound
- **The companion has no `seal`, and builds a record through `fromEntries`** (user, 2026-11-18). A seal checks a payload and
  brands it, and returns the value itself for its own payload (§6.7). A seal that took entries changed its argument, and
  `seal(the payload of v)` was rejected. A public seal that took the object would reopen the hole above
  - `.implSeal` stays. The function it registers receives the object the entries fold into, so a check counts a repeated key
    once. `fromEntries`, `create`, `set` and `delete` go through it
  - **Withdrawn 2026-12-24: `fromEntries` takes any string-keyed entries where the seal takes any string-keyed object** (user, 2026-11-18). `fromEntries` now takes the record's typed entries, because a companion's `seal` takes the payload (§6.7). An `.implAssoc` member checks data from outside and passes the entries to `fromEntries`. The earlier reasoning:
    A seal registered as `(input: Record<string, unknown>, seal) => …` or `(input: object, …)` has to check every value at run time, so `fromEntries` takes `Iterable<readonly [string, unknown]>`, and data from outside reaches that seal with
    no cast. A Val's public `seal` widens with its registered seal the same way. With the default seal, or one that
    takes the record's own object, `fromEntries` takes the record's typed entries alone. Keys are typed `string` rather than `K`, because the entries come from outside and the seal checks a branded `K` at run time
  - `.implCreate`'s function returns entries, and `create` folds them. Returning an object would reopen the hole
  - `fromEntries` and `create` coexist. `create` runs the function the type's author registers, and `fromEntries` is a fixed
    conversion. Both pass their result to the seal
  - The only option is `Private`, which takes `"create"`, `"fromRaw"` or a member's name (§6.12). A record has no `seal` to hide, and no `patch` for `Unpatchable`
    to restrict. Hiding `fromEntries` is open in §9
  - The steps' functions receive `fromEntries`, `set`, `delete`, `has`, `keys`, `values` and `entries` in place of
    `seal` and `patch` (user, 2026-11-18). `attach` puts them on the companion before it calls the steps' functions, so destructuring
    them works. A member that reads the record through them references no companion, so it needs no return type
    annotation (§9, §15.4)
  - **Rejected: the companion's seal takes the object, typed by the record's payload marker.** Only a record's own value
    would fit, so the hole would stay closed. A seal no caller can use with a new object has no reason to be public
  - **Rejected: `.implFromEntries` in place of `.implSeal`.** Its function would receive entries, and count a repeated key
    twice. A seal over the folded object keeps one meaning of `implSeal` across Vals
  - **Rejected: `set` checks only the value it adds, and `delete` skips the seal** (user, 2026-11-18). A seal that
    checks each value would still work. A seal that checks the whole record would miss a violation: a cap on the number
    of entries, a minimum of one entry, or a relation between values. The function `.implSeal` registers receives the
    whole object, so a check on one entry would need an API of its own. A value type that is a Val keeps `set` cheap.
    The record's default seal does not check a Val value again, because the Val's own seal checked it when it was made.
    A custom seal then needs to check only rules that involve more than one entry
  - **Rejected: renaming `fromEntries` to `sealEntries`** (user, 2026-11-18). It would put `seal` in the name of a function that folds its argument, which a seal does not do. `create`, `set` and `delete` go through the seal too, with no `seal` in their names. `fromEntries` keeps the meaning of `Object.fromEntries`
- **The value is a frozen plain object keyed by `K`.** Reading `prices[key]` gives `V | undefined`. `equals`, JSON and
  `structuredClone` treat it as any object
- **A set is a `Val.Record` of `true`** (`Val.Record<"Tags", { [tag: string]: true }>`, §8.1)
- **`fromEntries`, `set`, `delete` and `has` are the companion's members**, reserved only on a record's companion, in
  both `impl` and `implAssoc`. Each except `has` goes through the seal, and `set` and `delete` return the value itself where
  nothing changes. There is no `patch`. `set` and `delete` change an entry
- **`has` takes a `K`, never a `string`** (user, 2026-11-18). A wider key would accept an `OrderId` in a record keyed by
  `UserId`, which the brand exists to reject. A string from outside is checked with `Object.hasOwn(record, key)`, and
  `has`'s JSDoc says so. `key in record` is also true for an inherited key such as `toString`. valof-lint's `KindSet`
  checks a rule name from a disable comment with a `find` of its own in place of `has`. `find` returns the `Kind`
  - **Rejected: `has(record, key: string): key is K`.** The guard would brand a string without running the seal. A key
    the record holds passed the seal once, but a brand is easier to trust when only the seal applies it
- **`keys`, `values` and `entries` return its keys and values typed `K` and `V`** (user, 2026-11-18). `Object.keys` gives `string[]` and loses
  a branded `K`, and `Object.values` and `Object.entries` add `undefined` from the optional value type. They return
  readonly arrays in `Object.keys`'s order. Not added: `size`, `get` and `forEach`, which `Object.keys(r).length`, `r[key]`
  and `entries(r).forEach` cover
- **`V` is any payload type** (user, 2026-11-17). Restricting it to Vals guarded nothing more once the seal took entries,
  and the linter's own tables of strings and arrays would each have needed a newtype
- **`Val.companion` and `Val.of` reject a record**, whose value they would build from the wrong input
- **A record holding itself goes through a Val.** `Val.Record<"Self", { [name: string]: Rec<Self> }>` is circular (TS2456), because a
  type alias resolves its type arguments first. `Node = Val<"Node", { kids: Kids }>` with
  `Kids = Val.Record<"Kids", { [name: string]: Rec<Node> }>` works, since `Kids` sits inside `Node`'s object literal
- **Rejected: `Val.Map` and `Val.Set`** (the first form of this change, renamed 2026-11-18, user). `Record` says the value
  is a plain object. A set built on one cannot do set operations as fast as a JS `Set`, so a type of its own claimed a speed
  it did not have
- **Rejected: the root alone holds a record, and `patch` does not merge it.** A narrowed variable reaches the root `seal`
  too
- **Rejected: a runtime check that each value is a sealed Val.** Typed entries already check each value
- **Rejected: a member that builds an empty record** (user, 2026-11-18). `fromEntries([])` builds one, and valof-lint
  needs one in three places. Each member of a record's companion reserves its name in `.impl` and `.implAssoc`. `has`
  is one of them, so valof-lint's `KindSet` could not keep its own `has`, which took any string. An empty record is not
  valid for every record type, because its seal may require one entry or more. A shared constant would skip that seal, and a member that runs
  the seal is `fromEntries([])` under another name. An author who wants one registers `.implCreate(() => [])`, and
  `create()` returns an empty record
- ~~**Rejected: a `fromEntries` member.** It repeats the seal and reserves another name.~~ Adopted, 2026-11-18, once the
  seal stopped taking entries (above). A `fromObject` would still reopen the hole
- **Rejected: exporting the payload marker** (`RecordOf`, first `MapOf`), which let `Val<"X", MapOf<…>>` declare a record outside
  `Val.Record`
- **Breaking change.** A payload's `Record<string, V>` becomes a `Val.Record`. valof-lint recognizes its declarations and
  companions, and its own tables moved to it
- **Cost.** Val 1.25 → 1.22 kB gzipped (with the draft's delete trap removed, §6.2): the record code is in `Val.Record.companion`'s own builder, so a bundle without it leaves it
  out. The rules cost core 9,288 → 9,727 instantiations, and the fixture's record another 1,687 (11,414), so the core
  budget went from 10,000 to 12,000. `index.d.ts` 105.65 → 109.85 kB, budget 108 → 112 kB
  - **2026-11-18, `fromEntries`.** Val 1.22 → 1.24 kB gzipped: `attach` adds the record's members before it calls the steps.
    core 11,414 → 11,459, trait 25,699 → 25,970 (budget 26,000), enum 47,790 → 48,040. `index.d.ts` 109.48 → 111.06 kB.
    The record branch is one conditional in `Supplied` and one in `Companion`. Testing for a record separately in each of
    `SealMethod`, `PatchMethod` and `FromEntriesMethod` put trait at 26,113, over its budget

### A record's key is not a literal, 2026-12-24

`Val.Record<"Titles", Record<"en" | "ja", Title>>` is a type error (user). Where the keys are known in advance, a Val lists them:

```ts
type Titles = Val<"Titles", { [L in Locale]: Title | undefined }>;
```

- **A record is for keys not known in advance.** A record with literal keys had optional keys, so each check on a record's seal needed
  a case for them
- **What the Val lacks.** Its companion has no `has`, `keys`, `entries`, `set` or `delete`. The value always holds every key, and `undefined` stands for no value
- **A key Val that holds a literal is rejected too,** as `Mode`, a `Val<"Mode", "on" | "off">`. The keys of such a record are known in advance as well. In a mapped type,
  TypeScript drops a literal intersected with the brand, so `{ [M in Mode]: number }` has no property and is a type error in a payload.
  The book says to write the union of literals
- **A literal beside another key is rejected,** as in `` "x" | `data-${string}` ``. `RecordKey` checks each member of the union, because
  `string` absorbs a literal beside it once a key Val is opened, as in `ArticleId | "all"`
- **A key Val intersected with a literal is rejected too,** as `ArticleId & "x"`. A mapped type drops such a key, so the record would have no readable key
- **`string & {}` and a union of patterns pass,** because `{}` fits a `Record` keyed by either. It does not fit one keyed by a literal
- **`Val.Record` rejects a listed key that a pattern beside it matches,** as in ``{ "x-a": number; [key: `x-${string}`]: number }``. `keyof` hides such a key, so
  `ListedKeys` maps over the type instead
- **`Val.Record` accepts index signatures of different value types,** as in ``{ [key: `x-${string}`]: number; [key: `y-${string}`]: string }``, since 2026-12-27. A record has
  one value type, here `number | string`, and a value read under any of its keys has that union as its type. It was rejected before, since a string under an `x-` key passes. The types show the union wherever a value is read, so the check was dropped (§9)
- **What stays open.** `` `x-${Mode}` `` passes, because TypeScript reads a literal intersected with a brand inside a template as a pattern. A key
  type of `never` passed until `Val.Record` took a record type (§8.3). `Record<never, V>` is `{}`, which has no index signature
- **Rejected: accept literals held by a key Val.** The branches for literal keys would all stay, for a type a Val can replace
- **Breaking change.** No record in the scripts, valof-lint or the book had a literal key
- **Cost.** core 14,059 → 14,035, trait 29,203 → 28,389, enum 65,454 → 64,665, plugin 65,960 → 65,146 instantiations,
  `index.d.ts` 153.30 → 152.18 kB

### A key Val holding literals keeps its keys, 2026-12-22. Withdrawn 2026-12-24

A mapped type drops a literal intersected with the brand, so `Val.Record<"S", Mode, number>` had no key, and a seed `{ x: 1 }`
passed. The fix mapped the value, its seal and `PayloadOf` over the literals the key Val holds, for 92 instantiations in core. A record now rejects such a key (above).

- **`PayloadOf` maps over the string a key Val holds,** as it opens every other Val. This stays

### `PayloadOf` of a record does not add `undefined`, 2026-12-28

`PayloadOf<Stock>`, for a `Val.Record` of numbers, was `{ [x: string]: number | undefined }`, and `Val.unwrap` returned the same type. Both are now `{ [x: string]: number }`.

- **The `undefined` made it a type error to send a `PayloadOf`, which is the convention at a boundary (§22).** `toSchema(Stock)`, `fromRaw`, `fromEntries(Object.entries(…))` and any function that takes a `Record<string, number>` rejected a `PayloadOf<Stock>`
- **It came from a `?` in the mapped type,** added with `Val.Record` (#247). No reason was recorded
- **The change opens no hole beyond the one TypeScript has for every index signature.** Without `noUncheckedIndexedAccess`, a missing key of a `PayloadOf` now reads as `number`, as it already did in a `SeedOf`. A key read from the Val itself still gives `number | undefined`, whether the option is on or off
- **The change closes one hole.** `{ a: undefined }` was assignable to the payload, although a record's value cannot be `undefined`
- **Breaking change: a record, or a Val that holds one, is no longer assignable to its `PayloadOf`.** A key read from the Val can be `undefined`. `Val.unwrap` returns a copy that fits, as for a payload with an array
- **No key needs the `?`.** A record's key is never a literal, so a mapped type over it lists no key that the record may lack
- **These results were checked** on TypeScript 5.9 and 7.1, with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` each on and off. The two versions gave the same results
- **Rejected: drop the `undefined` from `PayloadOf` alone, and keep it in what `Val.unwrap` returns.** A key read from the copy still gives `number | undefined`, but the copy then does not fit `PayloadOf` or `toSchema`, and only a cast turns a record into its `PayloadOf`
- **Rejected: keep the `undefined` in `PayloadOf`, and let the input of `toSchema` take it.** The Val stays assignable to its `PayloadOf`, but `fromRaw`, `fromEntries` and a hand-written schema still reject the payload. A client can also send `{ a: undefined }`, which the schema then reports as an issue

### Rejected: mark the payload of a record, 2026-12-25 (user)

TypeScript assigns a `Record<string, V>` to a record keyed by a branded string, and a `{ z: string }` to a ``Record<`x-${string}`, number>``. While the default seal took an argument, a custom seal could brand
such an object, with keys that the key's own seal never received:

```ts
Val.Record.companion<Scores>().implSeal((scores, seal) =>
  seal({ "not an email": 1 } as Record<string, number>),
);
```

One design typed the payload of such a record as a class with a protected field, `SealedKeys`, which a plain object does not have. Under it, the default seal took the marked payload, a sealed record, or entries. The design was never released.

- It is not intuitive (user). `seal(Object.freeze(received))` and `seal({ ...received, "x-a": 1 })` were type errors
- It covered records alone. A default seal without an argument (§6.7) closes the same hole for every Val
- `Object.assign({}, received, other)` and a spread of a type parameter kept the mark, so the hole stayed open for them
- It needed a default seal that takes entries, for a seal that builds a new record. Building one is not the seal's work

## 3.6 Forbid unions of objects

`patch` merges into the node that already exists. With a different variant, there is nothing to merge into, and the old variant's keys remain.

```ts
type State = Val<
  "State",
  { kind: "loading"; startedAt: number } | { kind: "loaded"; value: string }
>;

State.patch(loading, { kind: "loaded", value: "ok" });
// { kind: "loaded", value: "ok", startedAt: 1 }
```

The object branch of `Validate` rejects the union. Unions of primitives (`"a" | "b"`, `string | null`, `boolean`) pass as is.

```ts
type IsUnion<T, U = T> = true extends (T extends unknown ? ([U] extends [T] ? false : true) : false)
  ? true
  : false;
```

The `[T] extends [Primitive]` branch comes first, so `boolean` (= `true | false`) is not caught. The check applies at every level as a consequence of `Validate`'s recursion. Checking only the root would leave the same hole in nested values.

Only unions of objects used to pass. `Point | null` and `string | Point` do not satisfy `[T] extends [object]`, and they already failed with `Invalid<"not a plain value">`. Unions of arrays still pass through the array branch, but arrays are replaced whole, so they leave no hole in `patch`.

Sum types go to `Enum`, not `Val` (§9).

### A field holding Vals of different types, 2026-11-12

`equals` compares structure, so it finds two Vals of different types with the same fields equal.

```ts
type Order = Val<"Order", { money: Dollar | Yen }>;
equals(Order.seal({ money: dollar(1) }), Order.seal({ money: yen(1) })); // true
```

JSON does not record which type the field held either. A field typed `Impl<Priced>` has the same problem without a union. It holds any Val implementing the trait.

- `Validate` rejects both below the root, and the message points to an Enum. An enum's tag distinguishes the variants in `equals` and in JSON
- **The check compares brands, or an enum's name, not member types.** A Val with a boolean payload is `V<true> | V<false>` under one brand. An enum's variants carry different brands but one name, so it compares the enum's `NameOf`. Two enums, or an enum and a Val, are rejected
- **An `Impl` is rejected alone, not only in a union.** This withdraws "A union of `Impl`s can be written in a field" (§15.1, 2026-11-04). `Impl` stays the type for a variable or a parameter
- **Rejected: a runtime brand that `equals` compares** (§5). The type rule rejects such a field at no runtime cost
- **`Rec<Dollar> | Rec<Yen>` is rejected too.** `Validate` reads a `Rec` by its keys alone, so the check counts each `Rec` as a type of its own
  - **A type that references itself gives TS2615, not the message.** In `Val<"Tree2", { kid: Rec<Tree2> | Rec<Tree> }>`, with `Tree` from §3.7, the check compares the two `Rec`s' type arguments to tell them apart, and that resolves `Tree2` while it is being declared. The declaration is still rejected, on the type definition line. Moving the check to the verdict, which is read lazily, would need a flag passed through `Validate`. By estimate, not measured, that would put `index.d.ts` over its budget
- ~~**A union of objects, or of a Val and another kind, reports each broken constituent's message.** `Clash` runs `Validate` on each constituent. `Dollar | Date` gets "not a plain value", and `Impl<Greetable> | Dollar` the `Impl` message. With no broken constituent, a union holding a Val or a `Rec` gets the Enum message, and any other the message about `patch`. On `main`, both got the `patch` message~~ → A union holding a Val gets one message, below
- **`IsUnion` returned `boolean` for a union with a constituent the others are assignable to.** `Dollar | { amount: number }` and `{ a: number } | { a: number; b: string }` passed, since `boolean extends true` is false. `main` had the hole. `IsUnion` now returns `true` when any constituent differs from the whole
- **`IsUnion` also missed two objects each assignable to the other.** `{ a: number } | { a: number; b?: string }` passed, in a field, a payload, an enum's shared fields and a trait's members. In an enum's shared fields, `SharedOf` became `Pick<…, "a">`, so `b` was lost. `main` had the hole. `IsUnion` now compares each constituent's keys with the whole's too
- **A Val with a primitive payload passed beside `null` or a primitive.** `Celsius | Fahrenheit | null`, both `Val<…, number>`, passed, because a primitive Val extends `Primitive` and the branch that allows `null` beside one other kind counted it as the primitive. On `main`, `Celsius | Fahrenheit` passed too, without `null`. `Beside` now sends the Vals to `Validate`, and rejects a primitive that a Val's payload holds, as `Celsius | number`
- **`DeepReadonlyValue` no longer maps `Impl`.** No payload holds one now, so the branch that kept a `Dyn` box out of an `Impl` field (§15.1, 2026-11-04) was dead
- **A union of arrays of Vals of different types passed.** `Dollar[] | Yen[]` and `[Dollar] | [Yen]` passed, in a field, an enum's variants and shared fields, and a trait's shape. `[dollar(1)]` equals `[yen(1)]`. §3.6 above says a union of arrays leaves no hole in `patch`, and that still holds, but `equals` has one. `main` had the hole. The array branch now runs `Validate` on the elements of a union of arrays, and rejects it where that gives the Enum message
  - It rejects `[Dollar, Yen] | [Dollar]`, though the lengths tell the two apart. Telling them apart would need a check per position
- **A Val with an array payload beside an array got the expanded mapped type.** `Ids | number[]`, with `Ids` a `Val<…, number[]>`, was rejected, but the message showed the array's methods mapped to `Invalid`. `main` had it. The array branch's new check now gives the Enum message where a Val is one of the arrays
- ~~**A primitive Val passed beside a literal its payload holds.** `Label | "none"`, with `Label` a `Val<…, string>`, and `Celsius | 0` passed. JSON cannot tell `"none"` held by `Label` from `"none"`. `main` had the hole. `Beside` now compares the primitive with the Val's payload type, not with the Val~~ → A Val stands beside `null` alone, below
- ~~**A Val beside an array got the Enum message from the `Clash` above.** `Dollar | Dollar[]` has one Val type, and `equals` tells an object from an array. `Clash` now gives the Enum message only where those that are not arrays are a union that includes a Val or a `Rec`. The others get the `patch` message, as on `main`~~ → the same message as any other union holding a Val, below
- **`Rec<Dollar | Yen>` and `Rec<Impl<Priced>>` passed until 2026-12-27.** A constraint on `Rec` rejects them (§3.7)
- Cost: core 8,893 → 9,078, trait 24,668 → 24,633, enum 46,391 → 46,754, `index.d.ts` 103.73 → 105.12 kB. The budget went from 104 to 106 kB. The check reuses `NameOf` rather than a new helper, and the `Rec` and Val branches share one check. A tuple test (`[IsRec<T>, T] extends …`) and `true extends IsRec<T> | …` were shorter but cost core +300 to +450 instantiations

### A Val stands beside `null` alone, 2026-11-12

**A union that holds a Val is rejected unless its only other member is `null`.** Each earlier rule
allowed some unions with a Val and rejected others, and each rule gave its own message. Together,
the rules could not be stated in one sentence. One rule gives one message:

```
only null can share a field with a Val; declare an Enum
```

**2026-12-24: the message names `undefined` too.** The rule has allowed `Dollar | undefined` as a field since
2026-11-17 (§3.5), so the message now starts with "only null and undefined can share a field with a Val".

- **What it newly rejects.** `Mode | "none"` (`Mode` a `Val<…, "on" | "off">`), `Dollar | string` and `Dollar[] | number[]` were
  allowed. `Size | string` (`Size` a `Val<…, "s" | "m" | "l">`) and `Zero | number` (`Zero` a
  `Val<…, 0>`) passed through a hole, since `Beside` rejected a primitive only where the Val's
  payload held it. An Enum gives each variant a
  tag and `match` (user)
- **Unions without a Val keep the rule that a field holds `null` or a primitive beside one other
  kind (#125, §9).** `string | string[]` and `string | { b: number }`
  pass. A field that takes external input may need such a union. With no Val in it, `equals` and a
  JSON round trip can tell its members apart (user)
- **A union of arrays is checked by its elements.** `Dollar[] | Yen[]` and `Dollar[] | number[]`
  get the message. `string[] | number[]` passes, and so does the tuple `[Dollar, Yen]`, which is not a union
- **Objects that hold a value in common once each Val is read as its payload get "a union cannot hold objects `equals` cannot tell apart".** `{ x: Dollar } | { x: Yen }` had the `patch` message, and
  `{ x: Dollar }[] | { x: Yen }[]` passed. `Clash` reads each Val as its payload and compares the
  constituents (`Collides`). `{ x: Dollar } | { y: Yen }` keeps the `patch` message, and arrays of
  it pass. `main` had the hole
  - The message first said "Vals of different types", but `{ x: Dollar } | { x: { amount: number } }` holds one Val and gets the message too
  - It then said "a field", but a payload gets it too, as in `Val<"V", { x: Dollar } | { x: Yen }>`
  - **`Collides` first checked assignability in one direction.** An object holding every field of another was assignable to it, so
    `{ x: Dollar; y: number }[] | { x: Yen }[]` and `{ x: Dollar }[] | { x: Money }[]` (`Money` an Enum) were
    rejected, though `equals` tells them apart and `main` accepted them. Requiring each to be assignable to the other then let
    `{ x: Money }[] | { x: Other }[]` pass, where `Other` holds the payload of `Money`'s `Dollar` variant. The enum's payload is the union of its variants' payloads, which is not assignable to `Other`
  - **`Collides` now asks whether two constituents hold a value in common.** `equals` cannot tell which of the two holds such a value. `Collides` reads an enum variant by variant. Two objects hold a value in common where neither requires a key the other lacks, and, for each key that one of them requires, the two value types hold a value in common. Two primitives hold one where their intersection is not `never`. Two arrays count as holding a value in common unless both are tuples. `Collides` compares two tuples by the union of their elements, not position by position, so `{ t: [Dollar] } | { t: [Yen, Yen] }` gets the message too. The union is rejected either way; only the message differs
  - **Two `Rec`s count as holding a value in common, and a `Rec` and anything else as not.** Opening a `Rec` recursed without end on two types of the same shape that reference themselves, and raised TS2615. The one-way assignability check above also treated two `Rec`s as matching
  - **A union of objects with no Val in them that hold a value in common gets this message too,** as `{ x?: number } | { y?: string }`, both of which hold `{}`. It got the `patch` message before. The union is rejected either way; only the message differs
- **An `Impl` beside a Val gets the message above, not the `Impl` message.** Both point to an Enum
- **A Val whose brand equals an enum's name passed beside the enum.** The check compared an enum's name and a Val's brand as plain strings, so `Money | Namesake`, with `Money` an enum named `"Money"` and `Namesake` a `Val<"Money", …>`, passed. The check now labels each by its kind, as `EnumName<"Money">` and `ValBrand<"Money">`. A tuple around the enum's name alone also rejected `Money | Namesake`, but cost enum +600 instantiations. The labels cost enum +36. A separate PR makes valof-lint's `duplicate-brand` report a Val and an Enum with the same name
- **The check runs where `Validate` handles a union:** at its top for a union made only of Vals
  or `Rec`s, and in `Beside`, `Clash` and the union of arrays.
  Checking every field at the top of `Validate` cost core +450 and enum +1,700 instantiations
- **Open: `{ x: Rec<Tree> }[] | { x: Dollar }[]` passes (§9).** `Collides` does not read a `Rec` as the Val
  it refers to, since that is circular for a type that references itself
- **`any` in a field passed,** because `Val<"V", { a: any }>` satisfies `[T] extends [Validate<T>]` whatever `Validate` maps `a` to. It is rejected
  since 2026-12-27 (§1, §9)
- Cost: core 9,078 → 9,269, trait 24,633 → 24,746, enum 46,754 → 47,105, `index.d.ts` 105.12 → 106.79 kB, over the 106 kB budget. The budget went to 108 kB, which also leaves room for the 0.3 kB the checks on `Patch`, `Unpatchable` and `PayloadOf` add in a separate PR

## 3.7 Self-reference: `Rec`

You can write a `Tree` that holds a `Tree`. Insert a marker that appears only in the declaration.

```ts
export type Tree = Val<"app/Tree", { value: number; children: Rec<Tree>[] }>;
export type Node = Val<"app/Node", { value: number; next?: Rec<Node> }>;
```

**Not one line of runtime code changes.** Structural sharing produces a DAG, not a cycle (§4.1). A child exists before
its parent, so neither a tree nor a linked list can form a cycle without mutation. `copy` and `equals` both stop at nested Vals.
The only obstacle is the order in which type aliases resolve. A reference to an interface does not demand resolution, so `Rec` breaks the cycle there.

Without `Rec`, **the declaration compiles and the first use fails**, with TS2615 naming the cyclic property.
Arrays gave TS2589, but once `Validate` walked arrays with a mapped type, they gave TS2615 too (2026-11-03, §9).
Alias resolution itself got lighter with the verdict (§11.2), so the old TS2456 no longer appears.

`DeepReadonly` opens `Rec<V>` to `V` (§4.3), so **`Rec` is visible only on the declaration line**. It does not remain
in the value, the seed or `patch`. `PayloadOf` opens it too, but to `PayloadOf<Tree>`, not `Tree`
(as with nested Vals, §4.1 "Known friction"). Without that, the elements of the payload that `Val.unwrap` returns would stay
`Rec<Tree>` and be unreadable. `SeedOf` runs the declaration straight through `DeepReadonly`, so it does not walk it twice.

```ts
const leaf = Tree({ value: 1, children: [] });
const root = Tree({ value: 2, children: [leaf, leaf] });
root.children[0]; // Tree
```

Write the payload plain (§3). Writing `readonly Rec<Tree>[]` makes `Val.unwrap` return a readonly array.

Enum Variants are written the same way. `Enum<"Tree", { Leaf: …; Branch: { kids: Rec<Tree>[] } }>`
works through declaration, construction and `match`.

`Rec` alone was not enough. `Checked` and `Brand` compare the payload against its own image while the alias resolves,
so they need the type that is being resolved. The check moved to the type of a private field (§11.2).

| Shape                                 | Result |
| ------------------------------------- | ------ |
| `DeepReadonly<T> & Phantom<K, T>`     | Passes |
| `DeepReadonly<Validate<T>> & Phantom` | Passes |
| `DeepReadonly<Checked<T>> & Phantom`  | TS2456 |
| `DeepReadonly<Checked<T>> & Brand`    | TS2456 |

### The type argument is not constrained to a Val

`Rec<V extends AnyVal>` makes the constraint check force `V` to resolve, which brings back the cycle. So `Rec<number>` passes and
opens to `number`, and `Rec<Other>` (a `Rec` that is not self-referencing) opens to `Other`. **There is no need to block it in a field.** The opened type is identical to writing `number` or `Other`, so it does no harm (§14.26). As the payload itself, it is rejected (below).

### A `Rec` of a union of different Vals, an `Impl` or a trait is rejected, 2026-12-27

```ts
type Price = Val<"Price", { price: Rec<Dollar | Yen> }>; // was accepted, and `equals` cannot tell the two apart
```

- **`Rec` constrains its argument, `Rec<V extends RecArgument<V>>`.** The message is "a `Rec` references one Val or enum; declare an Enum". `Rec<number>`, `Rec<Other>` and `Rec<Tree | null>` still pass.
  TypeScript checks this constraint after the declaration resolves, so a type that references itself is not circular. The error appears at the argument
- **The constraint compares the names of Vals and enums, not the argument with `AnyVal`.** A Val whose declaration is broken does not extend `AnyVal`, so comparing with `AnyVal` gave it a second error at its `Rec`
- **`DeepReadonly` matches a `Rec` by its key, not as `Rec<infer V>`.** With `Rec<infer V>`, TypeScript checks the inferred `V` against the constraint, and `Val<"C", Rec<C>[]>` and `Val<"C", (Rec<C> | null)[]>` gave TS2589
- **The constraint tests `[V] extends [never]` first.** Without that test, `type Kids<T> = { kids: Rec<T>[] }` is rejected
- **Rejected: checking the argument in `Validate`.** Every type that references itself then gives TS2615 or TS2589, because `Validate` runs while the type is being declared
- **How it was checked.** About 5,800 declarations, including cycles of two and three, were compiled with and without the constraint on TypeScript 5.9, 6.0 and 7.0. Only a `Rec` whose argument is a union of different Vals or enums, or
  contains an `Impl` or a trait, is newly rejected. None is newly accepted
- **Cost.** core unchanged, trait 27,914 → 27,811, enum 64,431 → 64,147, plugin 68,991 → 68,541 instantiations, `index.d.ts` 153.29 → 153.94 kB

### A `Rec` is not a payload, 2026-12-21

`Val<"A", Rec<Money>>` was accepted and resolved to `never`, because the brand of `Money` collides with the outer one, as it
does for `Val<"A", Money>` (§3.5 "A type alias cannot have a self-referencing constraint"). The declaration passed, and the first use failed, as at `Val.companion` or `Val.of`. `Allowed` now rejects it, and a `Payload` of it, with "a payload cannot be a `Rec`; write its fields, and use `Rec` in one of them". At the root, `Val<"B", string & Rec<Money>>` gets the `Rec` message too, instead of the one from §3 "A primitive cannot be intersected with an object type".

- **It reads the keys alone, as `IsRec` does,** because opening the `Rec` is circular for a type that references itself. So it
  also rejects `Val<"A", Rec<string>>`, which worked as `Val<"A", string>`
- **A self-reference is unaffected.** In a field, as `Val<"Tree", { children: Rec<Tree>[] }>`, it passes. As the payload
  itself, `Val<"Self", Rec<Self>>` is TS2456, as before
- **Cost.** core 13,096 → 13,114, trait 27,476 → 27,492, enum 58,450 → 58,460 instantiations, `index.d.ts` 122.25 → 122.38 kB

### A Val or a `Rec` intersected with an object type, and an array that references its own Val, 2026-12-22

- **A Val or a `Rec` intersected with an object type that adds a key is rejected in a field,** with "a Val cannot be
  intersected with an object type; write the Val alone" or "a `Rec` cannot be intersected with an object type; write the `Rec`
  alone". `Val<"H", { a: Rec<UserId> & { length: 5 } }>` and `{ a: Money & { x: 1 } }` passed, and `PayloadOf` dropped the key.
  `Validate` compares the field's keys with those of the Val's payload or of `Rec<unknown>`, and skips a `Val.Record`, whose keys the
  payload does not list. A function type adds no key, so a Val or a `Rec` intersected with one is checked apart, and is rejected with the same message. The check on a Val costs 78 instantiations in core
- **An array payload can reference its own Val,** as `Val<"C", Rec<C>[]>`. It was TS2456. `DeepReadonly` and `Opened` compared the
  array with `readonly unknown[]`, which reads the element and resolves the Val being declared. They now read `length` by index, and `Opened` checks for a `push` key and builds the array with `Array`, whose type argument is deferred. `Opened` reads each member of a union separately, and tells a plain array from a tuple with a rest element by `E[] extends T`, since both have a `number` length. A tuple stays TS2456, because a mapped type over a tuple resolves each element
- **Cost.** core 13,305 → 13,374, trait 28,003 → 27,977, enum 59,822 → 59,569 instantiations, `index.d.ts` 125.35 → 126.10 kB.
  Reading `length` by index costs less than `Extract`

### Rejected shapes

- **`interface Tree extends Val<"app/Tree", TreeShape> {}`** → TS2310. Getting the base members requires the type
  itself. The usual trick of breaking a cycle through an interface does not work here
- **Reusing the existing `Self`** → not possible. The deferral relies on **the marker carrying the name in a type argument**.
  `Self` has no type argument, so `Val` would build the self-reference inside its own definition, and the cycle would be
  `Val`'s definition itself, not `Tree`. Users who never write recursive types would be caught in it too
- **Recursing through the brand string** (`Rec<"app/Tree">` + declaration merging into a global registry) → not verified.
  Unneeded once `Rec<Tree>` worked. Making users write `declare module` is already too expensive
