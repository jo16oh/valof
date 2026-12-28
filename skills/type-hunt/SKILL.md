---
name: type-hunt
description:
  Hunt for holes in the public types. It probes each type a diff adds or changes with the inputs
  that broke valof's types before, and reports what the type accepts but should reject, what it
  rejects but should accept, and where the error lands away from the declaration. Run it after
  adding or changing a type a user writes against.
---

# Type hunt

One pass over the public types, separate from writing them. Report findings; fix them only on a
go-ahead.

The question every finding answers: **which declaration or call reaches a user with the wrong
verdict?** A finding is a probe that `tsc` accepts and should reject, rejects and should accept, or
reports on a line away from the declaration.

## Scope

The types the diff adds or changes that a user writes against: a type argument of `Val`,
`Val.Record`, `Trait`, `Enum` or `Tag`, a companion's type arguments and options, the arguments of a
companion's members (the payload of `seal` and `create`, the recipe of `patch`, the handlers of
`match`, the companion and value of `dyn`), and an exported type such as `Patch` or `Impl`. The user
can name a type instead.

## Run it in a separate agent

Another agent runs the hunt, on the same model as the session that launches it.
`skills/test-audit/SKILL.md` describes how.

Give it the sections below, the scope and the diff. It writes the probes, runs them, and returns the
report.

## Probe

Write each case as one line. Put `// @ts-expect-error` above a line that should be rejected, and
nothing above one that should pass. Run:

```sh
node_modules/.bin/tsc --ignoreConfig --noEmit --declaration --strict --exactOptionalPropertyTypes \
  --allowImportingTsExtensions --module esnext --moduleResolution bundler probe.ts
```

Read which line reports an error, not only whether one does. Pattern 4 checks which line it is.

Probe against `main` too, checked out in another worktree. A hole that `main` already has is still a
finding, but say so.

## Principles

These are by design. Do not report them as holes:

- Valof accepts a meaningless declaration where it does no harm and rejecting it would not prevent a
  common mistake, because each check adds to the cost of type checking (pattern 14). Harm is, for
  example, a value that does not match its type, or a companion's function that throws or returns a
  wrong result. `(string[] & Named) | string[]`, with `Named` a trait, passes in a field, does no
  harm, and is not something a user writes by mistake.
- `seal` accepts a Val as its whole argument, since sealing a Val again returns it. Below the root,
  a field declared as a plain object accepts no Val, in a `seal` argument or a recipe.
- In a recipe's draft, every plain object field is writable, at any depth. A nested Val and an array
  are read-only in it, and a recipe replaces them by assigning a new value.
- An `any` that only the user could have written is outside what Valof guarantees, as a cast is. An
  `any` that type inference can bring into a payload is a finding, because a value of any type then
  passes (pattern 3). A payload inferred from a schema's output or from the return type of a
  function that calls `JSON.parse` can hold such an `any`.
- An `any` in the output of a schema passed to the `schema` plugin is not a finding. The schema's
  author is responsible for validating what the schema outputs.
- `never` is not a finding, written or inferred. No value fits it, so it lets no wrong value in.
- The types TypeScript's standard library and other libraries declare are outside what Valof
  guarantees, as a cast is. A value one of them types wrongly is not a finding, such as the entries
  `Object.entries` returns for a narrowed variable, which can bring unlisted values into a record.
  An `any` that they bring into a payload is still a finding.
- A cast and an upcast are outside what Valof guarantees. A write through `as`, a `delete` through a
  cast, and a write through a variable of a wider type, such as a nested Val held as a plain object,
  are not holes.
- A project without `exactOptionalPropertyTypes` is outside what Valof guarantees (pattern 11).
- Valof does not check a key that reaches the prototype, such as `__proto__`. Such a key is not a
  finding.

## Patterns

Try every pattern on every type in scope. A declaration that should be rejected is a finding only
under the principles above.

### 1. A union or a wide type where one is expected

A name, a key or a type argument meant to be one thing: a union (`"A" | "B"`), `string`, or a
template (`` `X${string}` ``). The same for a structure: a union of member records, of shared
fields, of a companion's type arguments.

**What breaks.** `Pick` keeps the common keys of a union, and a mapped type distributes over it, so
the type weakens with no error.

**Fix.** Require one literal (`IsOneLiteral`) or no union (`IsUnion`).

### 2. An intersection that drops a declaration

Two traits with a member of the same name, a shared field and a variant field of the same name, a
trait and a payload that declare the same field.

**What breaks.** The two declarations merge into one, and a companion or a value can hold only one
of them.

**Fix.** Reject the declaration. An intersection that only resolves to `never`, such as
`{ a: string } & { a: number }`, is not a finding (see Principles).

### 3. `any`

`any` in every position that can hold an inferred type: a payload, a field at any depth, an element
of an array or a tuple, a `Val.Record`'s value, a trait's shape and its members, an enum's variants
and shared fields.

**What breaks.** `any` satisfies every constraint but `never`, so a constraint rejects it only where
a check looks for it. Otherwise a value of any type passes the seal.

**Fix.** Map an `any` to `never` or to a message in the constraint, where the check reads the field.
Where the whole type argument is `any`, check it in the type itself, in the private field that every
use reads.

### 4. An error away from the declaration

Each broken declaration from patterns 1 to 3, with no companion and no use. Then with them.

**What breaks.** The declaration passes, and the error appears only where the type is used, or
nowhere when nothing uses it.

**Fix.** Move the check into the type argument's constraint, so the error lands on the declaration.
A constraint that passes its own parameter to a conditional type is circular (TS2313). Read it
through `[T] extends [infer X]` instead.

Some checks cannot reach the declaration. Report them only when the use site reports nothing too:

- `any`, from pattern 3. When a later type argument's constraint reads the earlier one, `tsc` still
  reports on the declaration, as at `M` in `Trait<"T", any, M>`. With no later argument, as in
  `Val<"V", any>`, only the use site reports.
- What depends on the implementation, such as a trait member left unimplemented, or an `impl` member
  with the name of a trait member. The declaration does not see the companion.
- A check that a self-referencing declaration makes circular (pattern 10).

A type argument that contains a type parameter is rejected on the declaration, since the constraint
cannot be decided there. This is intended. Share a shape with `Payload`, not with a generic alias.

### 5. Gaps in TypeScript's structural checks

- An argument passed through a variable, not a literal. It skips the excess property check, so a key
  the parameter excludes passes. **Fix.** Exclude the key with `?: never`.
- The same variable sharing no key with the parameter. The weak type check still rejects it, except
  on an intersection where one side is a mapped type with no keys, such as
  `T & Record<never, never>`. **Fix.** Write the parameter as one mapped type.
- A class instance where the type is `{}` or `object`. **Fix.** An index signature, which a class
  instance does not have.

### 6. Silently dropped

Something the user wrote that the type ignores: a trait intersected into a payload rather than
declared, a numeric key that `Extract<keyof T, string>` drops. Check that each part of the input
changes the result.

### 7. Rejected but valid

Every check added risks this. Try the valid forms next to the check:

- an explicit index signature (`keyof` is `string | number`)
- a nullable array, tuple or recursive field (`Rec<Node> | null`)
- a name that is a key of `Object.prototype`, such as `"toString"`
- the declaration combined with the other features: traits, a tag, shared fields

### 8. Broken only in the `.d.ts`

Export each declaration and what the user builds from it: a companion, a value, a function returning
one. Without `--declaration`, `tsc` does not report TS4094 or TS4023. Try the smallest form of each
declaration, such as an enum with one variant. A mapped type indexed by its only key resolves to
that property's type, which has no alias, so the `.d.ts` writes the type out in full, private
members included.

To check against the installed package, copy the probe into
`scripts/check-dist/check/compat/fixtures/` and run `vp run check-dist --compat`.

### 9. Another check's message

Each input from patterns 1 and 3, `unknown`, an object with methods such as a `Date`, and a type of
the wrong kind: a Val where a trait is expected, a trait or an enum where a Val is. Read the message
`tsc` reports, not only that it reports one.

**What breaks.** A check written for something else rejects the input. A conditional type over `any`
takes both branches, a check earlier in the chain fails first, or no message states the fault, and
`tsc` prints only the expanded constraint.

**Fix.** Run a check only on the input it is written for, as the tag-clash check only on a literal
tag. Check `any` before the other checks. Require a key whose name states the fault.

Test the message only for these inputs, where another check could reject them too. For an input that
only one check can reject, a test that it is rejected is enough.

### 10. A declaration that references itself

Each check, on a `Payload` that references itself through `Rec`, and on an enum whose variant has a
field of the enum type.

**What breaks.** The check reads the type it is part of, and `tsc` reports it as circular (TS2456,
TS2313). A comparison too deep for `tsc` (TS2321) appears only when the emitted `.d.ts` is compiled
again, with `vp run check-dist --compat` from pattern 8.

**Fix.** Read the argument through `infer`, as in pattern 4. Where that is still circular, the check
cannot reach the declaration. Move it to the private field that every use reads.

### 11. The user's compiler options

Valof assumes `strict` and `exactOptionalPropertyTypes`, and the probe command above sets both. Do
not run the probes without them. Without `exactOptionalPropertyTypes`, an optional key accepts
`undefined`, and no type can reject it. A hole that opens only then is not a finding.

### 12. Two types that `equals` cannot distinguish

`equals` compares structure, and a JSON round trip keeps only the structure. Probe each field that
can hold a Val, in a Val, an enum variant, an enum's shared fields, a trait's shape and a `Payload`,
with two types whose values can have the same payload. Probe each field also inside an array, a
`Val.Record`'s value, a tuple, a `T | undefined` field and `| null`. These must be rejected:

- two Vals with the same fields (`Dollar | Yen`)
- a union of two enums, and of an enum and a Val
- `Rec<Dollar> | Rec<Yen>`
- an `Impl`, alone or in a union
- a `Dyn`

Pattern 7 applies too. These must pass: a field holding one enum, a field holding a Val with a
`boolean` payload (`V<true> | V<false>` under one brand), and `Impl` as the type of a variable or a
parameter.

**What breaks.** The declaration passes, and `equals` finds a `Dollar` of 1 equal to a `Yen` of 1. A
value read back from JSON holds nothing that distinguishes the two types.

**Fix.** Reject the field, and suggest an enum in the message, because an enum's tag distinguishes
its variants.

### 13. A recipe that writes past its draft

`patch` passes a draft of the payload to the recipe, and `patch` builds the new value from the
writes to the draft. Try every kind of `patch`: a Val's, a variant's, one with `Unpatchable` keys,
and one whose payload has a `Val.Record` field. Give each one these recipes:

- one whose parameter is annotated: a type with a key the payload lacks (the tag), one making an
  `Unpatchable` key writable, `Patch<SeedOf<V>>`, and a type with fewer keys
- each recipe as a named function, and passed before the value (`V.patch(recipe)(v)`)
- writes into the draft: a Val into a plain object field, an object into a nested Val's field, an
  element of an array, a field of a nested Val, and a key of a `Val.Record` field
- an async recipe, one that returns a value, and one that only throws
- the draft under another name: bound to a variable, passed to a function, put in an array or an
  object, given to `Object.assign` or `Reflect.set`

**What breaks.** A write that the draft's type accepts reaches a key that `patch` excludes, or
replaces a nested Val with a value its seal never checked. Under another name, the draft's type no
longer keeps a key read-only.

**Fix.** Keep the draft's own type strict, and check the recipe in `PatchFn`. valof-lint's
`aliased-draft` rule reports a write that the draft's type cannot reject, such as a write through
the draft under another name. Say which of the two fixes each finding.

### 14. The cost of the fix

Measure each proposed fix with `vp run check-dist --types`.

**What breaks.** A check adds instantiations to each declaration it runs on, and bytes to the
`.d.ts` that every user loads. A fix over budget fails `vp run check-dist --types`.

## Report

One line per finding: the probe, what `tsc` does, what it should do, the pattern, and its fix. For a
declaration that should be rejected, add the harm it does or the mistake a user would make. Mark the
ones `main` already has, and give each fix's instantiation and `.d.ts` size change from
`vp run check-dist --types`. End with the totals: probes run, findings per pattern.
