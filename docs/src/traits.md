# Traits

> For the contract that a trait adds, see
> [TypeScript Problems Valof Addresses](typescript-problems.md#traits).

## Declare what Vals share

A trait declares the fields and functions that several Vals share:

```ts
import { Trait, type Self } from "valof";

type Greetable = Trait<
  "Greetable",
  { name: string },
  {
    greet: (self: Self) => string;
    toWire: (self: Self, sep: string) => string;
  }
>;
```

The second type argument is the shape: the fields every implementing Val holds. It follows the same
rules as a payload, so a shape no Val could ever hold is an error where it is written.

The third declares the functions. They become members of every companion that implements the trait,
and they take the value first.

`Self` stands for the implementing Val, and may appear only as a member's first parameter. A member
cannot be generic, because dynamic dispatch ([`dyn`](#hold-values-of-different-types-together))
gives each member a single signature.

## Implement it on a Val

A Val declares its traits in the third type argument, and its companion implements them:

```ts
// @errors: 2322
import { Trait, Val, type Impl, type Self } from "valof";

type Greetable = Trait<
  "Greetable",
  { name: string },
  { greet: (self: Self) => string; toWire: (self: Self, sep: string) => string }
>;
// ---cut---
const Greetable = Trait.companion<Greetable>().build();

type User = Val<"User", { id: string }, Greetable>;
const User = Val.companion<User>()
  .implTrait(Greetable, () => ({
    greet: (u) => `Hi, ${u.name}`,
    toWire: (u, sep) => `${u.id}${sep}${u.name}`,
  }))
  .build();

User.greet(User.seal({ id: "a", name: "alice" })); // "Hi, alice"

const greeter: Impl<Greetable> = User.seal({ id: "a", name: "alice" });
const duck: Impl<Greetable> = { name: "duck" }; // type error: only a Val declaring Greetable is assignable
```

Writing `Greetable` itself as a value's type is a type error.

`Trait.companion<Greetable>().build()` creates the trait's companion, even for a trait that
implements nothing itself. `implTrait` takes it as the first argument, and a function returning the
trait's members as the second.

A trait adds the fields it requires to the payload, so the `User` payload includes `name` without
listing it. A payload cannot list one of them again.

The companion must implement every trait its type declares. Until it does, `.build()` is a type
error that says which trait is missing.

## Give a default implementation

Every Val writing its own `greet` repeats the same line. A trait can implement a member itself, from
the shape alone. That implementation becomes the default for every Val that does not replace it:

```ts
import { Trait, Val, type Self } from "valof";

type Greetable = Trait<
  "Greetable",
  { name: string },
  { greet: (self: Self) => string; toWire: (self: Self, sep: string) => string }
>;
// ---cut---
const Greetable = Trait.companion<Greetable>()
  .impl(() => ({ greet: (g) => `Hi, ${g.name}` }))
  .build();

type User = Val<"User", { id: string }, Greetable>;
const User = Val.companion<User>()
  .implTrait(Greetable, () => ({
    toWire: (u, sep) => `${u.id}${sep}${u.name}`,
  }))
  .build();

type Admin = Val<"Admin", { level: number }, Greetable>;
const Admin = Val.companion<Admin>()
  .implTrait(Greetable, () => ({
    toWire: (a, sep) => `admin${sep}${a.name}`,
    greet: (a) => `Sir ${a.name}`,
  }))
  .build();

User.greet(User.seal({ id: "a", name: "alice" })); // "Hi, alice"
Admin.greet(Admin.seal({ name: "root", level: 9 })); // "Sir root"
```

The function passed to `implTrait` returns the members the trait does not implement, as both Vals
return `toWire`. It may also return a member the trait implements, to replace the default, as
`Admin` replaces `greet`.

## Forbid replacing a default with `Final`

Mark a member `Final`:

```ts
import { Trait, Val, type Final, type Self } from "valof";

// ---cut---
type Greetable = Trait<
  "Greetable",
  { name: string },
  {
    greet: (self: Self) => string;
    shout: Final<(self: Self) => string>;
  }
>;

const Greetable = Trait.companion<Greetable>()
  .impl(() => ({
    greet: (g) => `Hi, ${g.name}`, // a Val may replace this one
    shout: (g) => g.name.toUpperCase(), // declared Final: no Val may
  }))
  .build();

type User = Val<"User", { id: string }, Greetable>;
const User = Val.companion<User>().implTrait(Greetable).build();
```

The trait implements both, so `implTrait` needs no second argument. A Val may still return `greet`
from the function to replace it. Returning `shout` is an error.

The trait's companion exposes its `Final` members, but not its defaults. `Greetable.shout(user)` can
be called, and `Greetable.greet` is a type error, because calling a default through the trait would
run it even for a Val that replaced it. Call a default through the Val's companion instead, which
runs that Val's implementation.

A default calling a `Final` member references the trait and annotates its return type:

```ts
import { Trait, type Final, type Self } from "valof";

type Greetable = Trait<
  "Greetable",
  { name: string },
  {
    greet: (self: Self) => string;
    shout: Final<(self: Self) => string>;
  }
>;
// ---cut---
const Greetable = Trait.companion<Greetable>()
  .impl(() => ({
    shout: (g): string => g.name.toUpperCase(),
    // A member referencing `Greetable` itself annotates its return type, to avoid an implicit `any`.
    greet: (g): string => `Hi, ${Greetable.shout(g)}`,
  }))
  .build();
```

## Implement traits on an enum

An [enum](enums.md) implements each trait it declares over the union, with one `implTrait` per
trait. What differs per variant is handled with `match` inside the implementation:

```ts
import { Enum, Trait, type Self } from "valof";
// ---cut---
type Describable = Trait<"Describable", { id: string }, { describe: (self: Self) => string }>;
const Describable = Trait.companion<Describable>().build();

type Cmd = Enum<"Cmd", { Add: { n: number }; Del: { at: number } }, Describable>;
const Cmd = Enum.companion<Cmd>()
  .implTrait(Describable, () => ({
    describe: (c): string => Cmd.match(c, { Add: (a) => `add ${a.n}`, Del: (d) => `del ${d.at}` }),
  }))
  .build();

Cmd.describe(Cmd.Add.create({ id: "c1", n: 2 })); // "add 2"
```

A trait's fields become fields every variant shares. `id` comes from `Describable`, and `Cmd.Add`
requires it.

A trait intersected into one variant's payload applies to that variant alone, and that variant
implements it:

```ts
import { Enum, Trait, type Self } from "valof";
// ---cut---
type Named = Trait<"Named", { label: string }, { named: (self: Self) => string }>;
const Named = Trait.companion<Named>().build();

type Item = Enum<"Item", { Book: { pages: number } & Named; Pen: { ink: string } }>;
const Item = Enum.companion<Item>()
  .Book.implTrait(Named, () => ({ named: (b) => `${b.label}, ${b.pages} pages` }))
  .build();

Item.Book.named(Item.Book.create({ label: "Dune", pages: 412 })); // "Dune, 412 pages"
```

## Hold values of different types together

A companion's `dyn` pairs a value with the companion's implementation of a trait, so values of
different types can be stored in one array. `dyn` takes the trait as its type argument, as in
`User.dyn<Greetable>(user)`. The box it returns drops the concrete type and keeps only the trait.
This is inspired by Rust's `Box<dyn Trait>`:

```ts
import { Trait, Val, type Dyn, type Self } from "valof";

type Greetable = Trait<
  "Greetable",
  { name: string },
  { greet: (self: Self) => string; toWire: (self: Self, sep: string) => string }
>;
const Greetable = Trait.companion<Greetable>()
  .impl(() => ({ greet: (g) => `Hi, ${g.name}` }))
  .build();

type User = Val<"User", { id: string }, Greetable>;
const User = Val.companion<User>()
  .implTrait(Greetable, () => ({
    toWire: (u, sep) => `${u.id}${sep}${u.name}`,
  }))
  .build();

type Admin = Val<"Admin", { level: number }, Greetable>;
const Admin = Val.companion<Admin>()
  .implTrait(Greetable, () => ({
    toWire: (a, sep) => `admin${sep}${a.name}`,
    greet: (a) => `Sir ${a.name}`,
  }))
  .build();
// ---cut---
const party: Dyn<Greetable>[] = [
  User.dyn<Greetable>(User.seal({ id: "a", name: "alice" })),
  Admin.dyn<Greetable>(Admin.seal({ name: "root", level: 9 })),
];

party.map((p) => p.greet()); // ["Hi, alice", "Sir root"]
party.map((p) => p.value.name); // ["alice", "root"]: the value, typed as the trait
```

A box already holds the value, so its members take only the arguments after it. `p.value` returns
the value, typed `Impl<Greetable>`. The trait's fields are readable on it, and the Val's own fields
are not: `p.value.id` is a type error, because `dyn` drops the concrete type.

Rules for `dyn` and boxes:

- A box is not a Val. It has no `patch`, and a payload cannot hold one.
- `dyn` takes only a value of the companion's own type, and only a trait that type declares. A
  companion whose type declares no trait has no `dyn`.
- A trait member cannot be named `value`, and neither `.impl` nor `.implTrait` can register a member
  named `dyn`.
- An enum boxes a trait it declares through its own companion:
  `Cmd.dyn<Describable>(Cmd.Add.create({ id: "c1", n: 2 }))`. A trait one variant declares is boxed
  through that variant: `Item.Book.dyn<Named>(book)`. A variant cannot declare a trait that the enum
  already declares, so each trait has one implementation to box.
- A function over boxes is registered on the trait's companion, with `.implAssoc`. `implTrait` does
  not copy it onto a Val.

## Implement several traits

Intersect them in the declaration, and implement each in its own step:[^empty-payload]

```ts
import { Trait, Val, type Self } from "valof";

type Greetable = Trait<"Greetable", { name: string }, { greet: (self: Self) => string }>;
const Greetable = Trait.companion<Greetable>()
  .impl(() => ({ greet: (g) => `Hi, ${g.name}` }))
  .build();
// ---cut---
type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;
const Weighed = Trait.companion<Weighed>()
  .impl(() => ({ heavy: (w) => w.kg > 10 }))
  .build();

type Crate = Val<"Crate", Record<never, never>, Greetable & Weighed>;
const Crate = Val.companion<Crate>().implTrait(Greetable).implTrait(Weighed).build();

const crate = Crate.seal({ name: "box", kg: 20 });
Crate.dyn<Greetable>(crate).greet(); // "Hi, box"
Crate.dyn<Weighed>(crate).heavy(); // true
```

Write `&`, not `|`, inside `Impl`. `Impl<Greetable & Weighed>` accepts a value implementing both.
`Impl<Greetable> | Impl<Weighed>` accepts a value implementing either.

Intersect the traits in `dyn`'s type argument to box a value for several at once.
`Crate.dyn<Greetable & Weighed>(crate)` has the members of both, and is assignable to a
`Dyn<Greetable>`. No two traits on one Val may declare the same member name.

[^empty-payload]:
    `Record<never, never>` represents an empty object payload, because `{}` in TypeScript accepts
    any non-nullish value.
