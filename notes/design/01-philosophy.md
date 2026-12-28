# 1. Design philosophy

> **Values are plain data. Behavior lives outside them.**

Every design decision follows from this one line.

Restricting values to plain objects, arrays and primitives guarantees the following.

- Data that crosses JSON or `structuredClone` intact seals into an equal Val again. Neither boundary carries the
  brand, so the receiver seals the data again
- They fit directly in React state or a Redux store
- Immutable updates do not lose the prototype
- The brand is a phantom type, so it leaves no cost and no trace at runtime

The constructor deep-copies its argument by default (§4.1). This is not zero-cost. It is the minimum price for making "values are data" hold at runtime too. `.nocopy` can remove it, only where ownership can be confirmed separately.

Companion members are dual, data-first / data-last (§6.11). Values have no methods, so this is what lets you write `pipe(u, User.rename("x"))`. Each call pays a few ns. Unlike the copy, this price buys ergonomics, not correctness.

A class gives none of these. §7 collects what was given up to keep this principle.

**An `any` that type inference brings in is rejected** (user, 2026-12-27). A payload inferred from a schema's output or from the return type of a function that calls
`JSON.parse` can hold an `any` that nobody wrote, and a value of any type then passes the seal. The types reject it in a payload, at any depth, in a trait's shape and in an enum. §9 "An `any` that still passes" lists the exceptions. The output of a schema passed to `schema` is not checked for an `any`, because the schema is responsible for its output (§22).

**`any` written as a type is otherwise outside the guarantees** (user, 2026-11-18). Placing it where a type argument names a Val, a trait, a key or an
option is visibly wrong to anyone who knows TypeScript, and a linter can find it, as it finds a cast.

**`never` is outside the guarantees, written or inferred** (user, 2026-11-18, 2026-12-27). No value fits it, so it lets no wrong value in.

**A meaningless declaration is accepted where it does no harm and is not a common mistake** (user, 2026-12-27). Each check adds to the cost of type checking.
Harm is, for example, a value that does not match its type, or a companion's function that throws or returns a wrong result.

**A project without `exactOptionalPropertyTypes` is outside the guarantees** (user, 2026-11-18). The book recommends it
beside `strict`. Without it, an optional key accepts `undefined`, which no type can reject. The function a `Val.Record` with listed
keys registers with `.implSeal` can pass `{ a: undefined }` to the seal it receives. A hole that only the missing option opens is not a bug.

**`structuredClone` is outside the guarantees** (2026-11-18). Within one thread, TypeScript types
`structuredClone<T>(value: T): T`, so a clone has the Val's type. The seal never received it, it is not frozen, and it
has lost the ownership record (§4.1). Valof does not reject it, just as it does not reject a cast. The allowed types
happen to pass through it. Valof promises nothing more.

**Types Valof does not declare are outside the guarantees** (user, 2026-11-18). Valof takes the types of TypeScript's
standard library and of other libraries as they are declared. A value whose declared type is wrong reaches a seal under
that type, and the seal's types accept it as they would a cast. `Object.entries` and `Object.values` return the properties a narrowed variable hides, and give them the type of its listed values, or `any` for an interface. A record built from them can hold values its type does not describe (§3 "No index signature"). The book warns about this hole. A hole of this kind is in those declarations, not in a type Valof declares, so Valof does not close it.
