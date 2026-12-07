# TypeScript Problems Valof Addresses

This chapter explains the TypeScript problems behind individual Valof features. The other chapters
show how to use the library.

## Branding

Two values can have the same representation but different meanings:

```ts
type UserId = string;
type OrderId = string;

declare const userId: UserId;
let orderId: OrderId;

orderId = userId; // allowed: both types are string
```

A [brand](val.md) lets TypeScript distinguish them without changing their runtime representation. A
branded type normally needs a constructor that contains a type assertion. This keeps assertions out
of callers, but every branded type still needs the same constructor boilerplate, including an `as`
cast. A companion's `seal` is that constructor. Declare the type and its companion together.
[Val](val.md#define-branded-types) covers names, construction and the rules that keep the brand
intact:

```ts
import { Val } from "valof";

// ---cut---
type UserId = Val<"UserId", string>;
const UserId = Val.companion<UserId>().build();

const id = UserId.seal("u1");
```

## Immutability

`Readonly<T>` is shallow. TypeScript has no built-in `DeepReadonly`, and a mutable original
reference can still change a readonly view. A recursive `DeepReadonly` type protects nested fields,
but updating one immutably still means rebuilding each object on the path.

Valof makes these conventions the default. `Val` applies `DeepReadonly`, its constructor copies the
input to remove mutable aliases, `patch` rebuilds only the paths it changes, and `.nocopy` is the
explicit escape hatch for a payload that already has no mutable aliases.
[Immutability](immutability.md) shows the copy and `.nocopy` contracts:

```ts
import { Val } from "valof";

// ---cut---
type Profile = Val<"Profile", { name: string; address: { city: string } }>;
const Profile = Val.companion<Profile>().build();

const profile = Profile.seal({ name: "alice", address: { city: "Osaka" } });
const changed = Profile.patch(profile, (p) => {
  p.address.city = "Tokyo";
});
```

## Companion objects

Typical TypeScript code without classes looks like this:

```ts
type User = { id: string; name: string; nickname?: string };

function getUserDisplayName(user: User) {
  return user.nickname ?? user.name;
}

function formatUserLabel(user: User, separator: string) {
  return user.id + separator + getUserDisplayName(user);
}
```

The type name appears in each function name to keep related functions recognizable. Each function
also repeats the type annotation for its first parameter.

A class provides a namespace for its functions, but also turns each value into a class instance.
Keeping its instances immutable requires `readonly` on every field and nested property. An instance
passed through JSON or `structuredClone` becomes a plain object without its methods, so code that
receives one must rebuild the instance.

A [companion object](adding-functions.md) collects the constructor and functions under the type's
name while values remain plain data. `Val.companion<V>().impl(() => ({ ... })).build()` creates it.
The result exposes `seal` and the registered members:

```ts
import { Val } from "valof";

// ---cut---
type User = Val<"User", { name: string }>;
const User = Val.companion<User>()
  .impl(() => ({ greeting: (user) => `Hi, ${user.name}` }))
  .build();

User.greeting(User.seal({ name: "alice" }));
```

## Parse, don't validate

Valof makes parsing a convention, in two steps. An `.implAssoc` member decodes a wire format into
the payload, and the seal turns the payload into a Val. A companion has one `seal`, and `create`,
`patch` and the `.implAssoc` members pass their payloads to it.[^noseal] A custom seal returns a
validated, normalized Val or its failure, so the result type records that parsing succeeded.

Start with `Val.companion<V>()` and register the checks with `.implSeal`.
[Custom Constructors and Invariants](custom-constructors.md) explains schemas, normalization,
generated fields and `.implAssoc`:

```ts
import { Val } from "valof";

// ---cut---
type Age = Val<"Age", number>;
const Age = Val.companion<Age>()
  .implSeal((value, seal) => (value >= 0 ? seal(value) : new Error("age must not be negative")))
  .build();

const age = Age.seal(30); // Age | Error
```

## Enums

An [enum](enums.md) keeps a closed set of variants in one declaration and requires a handler for
every variant, or `_` for the rest.

### A hand-written union scatters the set

TypeScript already models a closed set as a discriminated union, and an intersection adds the fields
every variant holds:

```ts
type Base = { id: string };
type Circle = { _tag: "Circle"; r: number };
type Square = { _tag: "Square"; side: number };
type Shape = Base & (Circle | Square);
```

Adding `Triangle` takes two edits, a new type and a new arm on the union. `Circle` alone lacks `id`,
so the parameter of a function that takes one variant is typed `Base & Circle`. In an enum, a new
variant is one key in its declaration, and [`VariantOf`](enums.md#use-a-variants-type) includes the
shared fields.

### A new variant breaks a `switch` silently

A `switch` on the tag narrows, and a missing case is an error where the return type is annotated and
every arm returns. A `switch` that runs side effects has neither, so adding `Triangle` compiles:

```ts
type Circle = { _tag: "Circle"; r: number };
type Square = { _tag: "Square"; side: number };
declare function drawCircle(c: Circle): void;
declare function drawSquare(s: Square): void;
// ---cut---
type Triangle = { _tag: "Triangle"; base: number; height: number };
type Shape = Circle | Square | Triangle;

function draw(shape: Shape) {
  switch (shape._tag) {
    case "Circle":
      drawCircle(shape);
      break;
    case "Square":
      drawSquare(shape);
      break;
  }
}
```

A triangle draws nothing, and no type error reports it. You write the check yourself:
`assertNever(shape)` under a `default`, and a `break` closing every case. `strict` reports neither a
missing case nor a missing `break`. `noFallthroughCasesInSwitch` catches the second, and the lint
rule `switch-exhaustiveness-check`, in typescript-eslint and in Oxlint, catches the first. Both are
off until you enable them.

Declare variants in `Enum<...>` and create their companion with `Enum.companion<E>().build()`.
`Shape.match(value, handlers)` requires a handler for every variant, or `_` for the rest.
[Enums](enums.md#declare-the-variants) covers shared fields, custom seals and tags:

```ts
import { Enum } from "valof";

// ---cut---
type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
const Shape = Enum.companion<Shape>().build();

const area = Shape.match(Shape.Circle.create({ r: 2 }), {
  Circle: (circle) => Math.PI * circle.r * circle.r,
  Square: (square) => square.side * square.side,
});
```

## Traits

A [trait](traits.md) declares the fields and functions that several Vals share.

### A function does not declare a contract

A function can accept the fields it reads, and every type holding them fits:

```ts
type User = { id: string; name: string };
type Admin = { name: string; level: number };

function greet(greetable: { name: string }): string {
  return `Hi, ${greetable.name}`;
}
```

The parameter is the contract, written again in every function that needs it. Rename a field and
both the type and the function remain valid. Only a call fails.

The error lands away from the type that broke it:

```ts
// @errors: 2345
function greet(greetable: { name: string }): string {
  return `Hi, ${greetable.name}`;
}

type User = { id: string; nickname: string };

declare const user: User;
// ---cut---
greet(user); // type error: User has no `name` any more
```

Where each type extends a named interface, the type declares the contract. A function taking that
interface still accepts any value holding a `name`.

A companion collects one Val's functions, but does not declare behavior shared by other Vals:

```ts
// @errors: 2345
import { Val } from "valof";

// ---cut---
type User = Val<"User", { id: string; name: string }>;
const User = Val.companion<User>()
  .impl(() => ({
    greet: (u) => `Hi, ${u.name}`,
  }))
  .build();

type Admin = Val<"Admin", { name: string; level: number }>;
const Admin = Val.companion<Admin>().build();
// ---cut---
const admin = Admin.seal({ name: "root", level: 9 });

User.greet(admin); // type error: greet belongs to User
```

`Admin` holds the `name` that `greet` reads, yet `User.greet` rejects it. Collecting behavior and
sharing it are still two different things.

A trait declares shared fields and functions once. Each implementing Val lists the trait in its
type, so a renamed field fails at the Val that broke the contract. A function taking
[`Impl<Describable>`](traits.md#implement-it-on-a-val) accepts only a Val that declares
`Describable`. Declare a `Trait`, add it to a Val's third type argument, then register its members
with `.implTrait`. [Traits](traits.md#declare-what-vals-share) covers defaults, enums and `dyn`:

```ts
import { Trait, Val, type Self } from "valof";

// ---cut---
type Describable = Trait<"Describable", { name: string }, { describe: (self: Self) => string }>;
const Describable = Trait.companion<Describable>().build();

type User = Val<"User", { id: string }, Describable>;
const User = Val.companion<User>()
  .implTrait(Describable, () => ({ describe: (user) => user.name }))
  .build();
```

[^noseal]: In production, `create` skips the seal where `.implCreate.noseal` registered it.
