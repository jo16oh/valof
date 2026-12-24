# Adding Functions to the Companion

> For the limits of standalone functions and classes, see
> [TypeScript Problems Valof Addresses](typescript-problems.md#companion-objects).

## Add functions that take the Val

Valof collects the constructor and functions under a value with the same name as the type:

```ts
import { Val } from "valof";

// ---cut---
type User = Val<"User", { id: string; name: string; nickname: string | undefined }>;

const User = Val.companion<User>()
  .impl(() => ({
    displayName(user) {
      return user.nickname ?? user.name;
    },
    // A member referencing `User` itself annotates its return type, to avoid an implicit `any`.
    formatLabel(user, separator: string): string {
      return user.id + separator + User.displayName(user);
    },
  }))
  .build();
```

`.impl(() => ({ ... }))` adds member functions to the companion. Every `.impl` member takes its Val
first, so Valof infers that parameter as `User`. You only annotate the parameters that follow it,
and the return type where a member references `User` itself.

The function passed to `.impl` receives `seal`, `create` where
[`.implCreate`](custom-constructors.md#generate-fields-with-create) registered one, and `patch` for
a Val that holds an object payload. It also receives the members that earlier steps registered.
Write `.impl` again to call them:

```ts
import { Val } from "valof";

type User = Val<"User", { id: string; name: string; nickname: string | undefined }>;
// ---cut---
const User = Val.companion<User>()
  .impl(() => ({ displayName: (user) => user.nickname ?? user.name }))
  .impl(({ displayName }) => ({
    formatLabel: (user, separator: string) => user.id + separator + displayName(user),
  }))
  .build();
```

A member calling what the function receives does not reference `User`, so its return type needs no
annotation.

The companion exposes `seal` and the members:

```ts
import { Val } from "valof";

type User = Val<"User", { id: string; name: string; nickname: string | undefined }>;
const User = Val.companion<User>()
  .impl(() => ({
    displayName(user) {
      return user.nickname ?? user.name;
    },
    formatLabel(user, separator: string): string {
      return user.id + separator + User.displayName(user);
    },
  }))
  .build();
// ---cut---
const user = User.seal({ id: "a", name: "bob", nickname: undefined });

User.displayName(user);
User.formatLabel(user, ": ");
```

## Add functions that do not take the Val

`.implAssoc` registers a function that does not take the Val as its first argument:

```ts
import { Val } from "valof";

// ---cut---
type User = Val<"User", { id: string; name: string }>;

const User = Val.companion<User>()
  .implAssoc(() => ({
    names: (users: readonly User[]) => users.map((user) => user.name),
  }))
  .build();

User.names([User.seal({ id: "a", name: "bob" })]); // ["bob"]
```

The function passed to `.implAssoc` receives the same `seal`, `create`, `patch` and earlier members
as the one passed to `.impl`, so its members can build the Val. A member that builds the Val is a
constructor. See
[Define other constructors with `implAssoc`](custom-constructors.md#define-other-constructors-with-implassoc).

To add the same functions to several companions, with `.impl` or `.implAssoc`, write a
[plugin](plugins.md).

## Hide a member

`Private` removes a member from the companion. A later step still receives it:

```ts
import { Val, type Private } from "valof";

type User = Val<"User", { id: string; name: string }>;
// ---cut---
const User = Val.companion<User, [Private<"initial">]>()
  .impl(() => ({ initial: (user) => user.name.slice(0, 1) }))
  .impl(({ initial }) => ({ badge: (user) => `${initial(user)}-${user.id}` }))
  .build();

User.badge(User.seal({ id: "a", name: "bob" })); // "b-a"
```

`.build()` is a type error where `Private` names a member that no `.impl` or `.implAssoc`
registered. A trait's member cannot be hidden, because [`dyn`](traits.md) still calls it.

## Call a member with the value last

Vals are plain data, and their companions are collections of members, so companion members cannot be
chained like class methods. Instead, pass the value through a `pipe` function (Valof ships none, so
use one from a library or write your own).

An `.impl` member taking more than one argument can be called with the value last, which is the form
`pipe` expects. `patch`, a trait's member taking more than one argument, an enum's `match` and
`[Tag].match` can be called either way too. An `.implAssoc` member taking more than one argument can
be called with its first argument last. A member taking only the value is passed as it is:

```ts
import { Val } from "valof";

declare function pipe<A, B, C>(a: A, ab: (a: A) => B, bc: (b: B) => C): C;
type User = Val<"User", { id: string; name: string; nickname: string | undefined }>;
const User = Val.companion<User>()
  .impl(() => ({
    displayName(user) {
      return user.nickname ?? user.name;
    },
    formatLabel(user, separator: string): string {
      return user.id + separator + User.displayName(user);
    },
  }))
  .build();
const user = User.seal({ id: "a", name: "bob", nickname: undefined });
// ---cut---
User.formatLabel(user, ": "); // "a: bob"
User.formatLabel(": ")(user); // "a: bob"

pipe(
  user,
  User.patch((u) => {
    u.nickname = "b";
  }),
  User.displayName,
); // "b"
```

A member cannot have optional, default, or rest parameters. Pass `undefined` where an argument has
no value.
