# 12. Naming

## 12.1 Package name: `valof`

**Why it was adopted:**

- **The association with `valueOf` is accurate.** Java/Kotlin's `Integer.valueOf()` is the idiom for building a value from a raw representation, nearly a synonym for smart constructor
- **It fits FP's `of` too.** `Array.of` / the applicative `of` lift a raw value into a type. That is exactly `Val.of`
- **The package name appears in the API.** `import { Val } from "valof"` → `Val.of(...)`
- **One pronunciation.** It can only be read as "val-of". `valob` / `valobe` had no settled reading and were hard to say aloud

**Known weaknesses:**

- Search engines auto-correct it to `valueOf`. This was judged acceptable, since clicking "search instead for" avoids it
- One typo away from `valor` (already taken on npm). With one letter different, a different package installs without warning
- The naming centres on `Val.companion`, but `valof` comes from `Val.of`. Read as the general idea "value of", it is consistent

**Trademark search** (based on web searches, not a formal clearance):

- No exact match for "VALOF" found
- Near: **VALOFE Co., Ltd.** (a Korean game developer and publisher in Seoul, 364 employees, founded 2007. It filed and registered VFUN in the US in 2019, and runs `forums.valofe.com`). One letter different and in software, so the trademark classes may overlap
- The audiences are entirely different, and **free OSS hardly counts as commercial use**, so the practical risk was judged low
- The other near words (VALOU = jewellery, VALOIE = cosmetics, VALO = game controllers, VALUT = vodka, VALFLEUR = wine) are all in unrelated classes
- **Revisit before commercializing or incorporating**

**Rejected candidates:** `valob` / `valobe` (no settled reading), `valcase` (clear but sounds weak), `valeur` (an everyday French word, hard to search for), `valcom` (how it sounds), the scoped `@user/val` (hard to discover)

## 12.2 Type name: `Val`

**Kept.** It is short, so the declaration `Val<"User", {...}>` adds no noise. Using one name for both the type and the namespace (the `Val` type + `Val.of` / `Val.companion`) is also idiomatic TypeScript.

The concern that "Kotlin/Scala's `val` means immutability of the binding (TypeScript's `const`), not of the value, so the analogy is off" was rejected. TypeScript programmers know that `const` means no reassignment, so there is little room for confusion. Even a confused reader stops at "why do I need a library when I have `const`?", so the README's opening clears up the misunderstanding by itself. A note about it would give the reader a concern they did not have.

A known weakness is that `Val` is a common three-letter word, so it easily collides with local identifiers. Until it is as well known as `_` (lodash) or `z` (zod), some users may have to work around it with `import { Val as V }`.

**Rejected candidates:** `Value` (accurate, but long, and collides worse), `Vo` (cryptic), `Nominal` (does not feel like a value object), `Data` (clashes with Effect)

## 12.3 Function name: `Val.unwrap`, 2026-11-18

**Kept** (user).

- **It pairs with `seal` as a metaphor.** `seal` closes the package with the brand as a sticker, and `unwrap` opens it
- **The two words are not a mechanical pair,** so they do not suggest `X.seal(Val.unwrap(v))` as the normal round trip. `unwrap` is not a way to derive values (§4.1). It copies twice. Nested Vals lose their brands, so for a payload that holds one, the round trip is a type error
- **It warns the reader.** In Rust and in Result libraries, `unwrap` marks a call that can panic or throw. Data in a codebase that uses valof travels as Vals, so `Val.unwrap` marks where a value leaves the guarantees: the brand, `readonly` and the invariants the seal checked. The danger differs, but the reader should stop and check why in both cases
- **The call is always namespaced,** so `Val.unwrap` and byethrow's `R.unwrap` do not collide (§4.1)

`unwrap` does not convey the copy. The JSDoc says it.

**Rejected names:**

- **`unseal`.** A mechanical pair with `seal` presents the discouraged round trip as the normal path. `unwrap` is the inverse of `Val.of`, not of `seal`, which validates and may return a `Result`. `unseal` also reads as opening the value in place, and is close to `.implCreate.noseal` and the internal `Unsealed`, which mean that `create` skips the seal. §6.12 rejected `unsealable` because readers can confuse it with `Val.unwrap`
- **`toMutable`.** Long, and reads as "make a mutable Val"
- **`detach`** (the internal name in `src/lib/val.ts`), **`unpack`** and **`peel`.** They sound harmless, so they drop the warning. `detach` also reads as removing something in place, like jQuery's `.detach()`, and `peel` as stripping the brand in place
- **`thaw`.** Production does not freeze (§7.1)
- **`copy`** and **`clone`.** They read as returning a Val of the same type
- **`toPlain`.** It hides the reason the function exists, the `readonly` friction of §4.1
- **`payload`.** A noun that reads as a free accessor
- **`extract`.** It says nothing about the copy

## 12.4 Chapter title: "Adding Functions to the Companion", 2026-10-28

The title of the book's chapter on `.impl` and `.implAssoc` (user, #101).

**Rejected titles:**

- **"Members" and "Constructors".** They do not convey what the chapter holds, and TypeScript users are not familiar with "member"
- **"Operations".** The book does not use the word
- **"Invariants".** It does not fit, because the material also included `create`
- **"Implement behaviors of a Val".** It can suggest that a Val is mutable
- **"Related functions".** "Related" and "associated" are synonyms, so it overlaps with `implAssoc`. In Rust, associated functions are the wider term
- **"Companion functions".** It can suggest that companions are declared side by side at the top level
- **"Functions on the companion".** It reads as if the functions were already there
- **"Additional functions on the companion", "User functions on the companion" and "Custom functions on the companion".** None of the three adjectives fits
- **"Functions you add to the companion".** It has "you" as a subject. The gerund avoids that

**Rejected: a parent page, "Companion objects".** It would nest the sidebar three levels deep.

## 12.5 The type with no fields: `Empty`, 2026-12-20

**Adopted** (user). `Empty` is `Record<never, never>`, exported from the entry as a type. It is a payload, of a Val or a variant, or a
trait's shape, with no fields.

```ts
type Strategy = Trait<"Strategy", Empty, { run: (self: Self, n: number) => number }>;
type Fast = Val<"Fast", Empty, Strategy>;
type Cmd = Enum<"Cmd", { New: { name: string }; Check: Empty }>;
```

`Record<never, never>` is long to write for a strategy object, a Val with no fields. `{}` is safe in a payload too, because `SeedOf` narrows it to an
object, but a lint rule rejects each of them. Tried on oxlint 1.99.0, 2026-12-29:

- `typescript/no-empty-object-type` reports `{}`, and neither `Record<never, never>` nor `Empty`
- `typescript/no-generated-empty-object-type`, which needs type information, reports `Record<never, never>`, and neither `{}` nor `Empty`

**Rejected names:**

- **`NoFields`.** It reads correctly in `Val<"Crate", NoFields, Greetable>`, where the trait adds fields, but it is longer
- **`Unit`.** It matches Rust's unit struct and unit variant, but collides with a unit in the user's domain, and does not fit a Val whose trait adds fields
- **`Val.Empty`.** A file that declares only a Trait or an Enum would have to import `Val`
- **`Val.Unit<"Fast", Strategy>`.** The shortest declaration of an empty Val, but it covers neither a Trait's shape nor a variant, and valof-lint would have to
  recognize one more way to declare a Val
