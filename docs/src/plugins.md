# Plugins

A plugin packages companion steps, so that several types can use them. `CompanionPlugin.create`
creates one from a function that takes the steps, calls the ones it needs, and returns the result.
`.use` applies it:

```ts
import { CompanionPlugin, Val } from "valof";

type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
declare function ok<T>(value: T): Result<T, never>;
declare function err<E>(error: E): Result<never, E>;
// ---cut---
const nonEmpty = CompanionPlugin.create<string>()((b) =>
  b.implSeal((value, sealed) =>
    value === "" ? err(new RangeError("must not be empty")) : ok(sealed()),
  ),
);

type Title = Val<"Title", string>;
const Title = Val.companion<Title>().use(nonEmpty).build();

type Tag = Val<"Tag", string>;
const Tag = Val.companion<Tag>().use(nonEmpty).build();

Title.seal("Dune"); // Ok("Dune")
Tag.seal(""); // Err(RangeError)
```

The function receives the steps that a companion's builder has, and each step takes the same
function as on the builder: `.implSeal`, `.implCreate`, `.impl`, `.implTrait`, `.implAssoc` and
`.use`. The function also receives `.option`.

## Require what the plugin needs

The first type argument of `CompanionPlugin.create` is the type a value must be assignable to: a
primitive, the fields the plugin reads, a record's entries, an enum, or the `Impl` of a
[trait](traits.md). Without the type argument, the plugin applies to every companion: Vals,
variants, records and enums. With it, `.use` rejects a type that is not assignable to it:

```ts
// @errors: 2345
import { CompanionPlugin, Val } from "valof";
// ---cut---
const timestamped = CompanionPlugin.create<{ updatedAt: number }>()((b) =>
  b.impl(() => ({
    isNewerThan: (self, time: number) => self.updatedAt > time,
  })),
);

type Post = Val<"Post", { text: string; updatedAt: number }>;
const Post = Val.companion<Post>()
  .use(timestamped)
  .impl(() => ({ length: (post) => post.text.length }))
  .build();

const post = Post.seal({ text: "hello", updatedAt: 2 });
Post.isNewerThan(post, 1); // true
Post.length(post); // 5

type User = Val<"User", { name: string }>;
Val.companion<User>().use(timestamped); // type error: a User has no updatedAt
```

A plugin reads the fields it requires, but cannot change them. Required fields are deeply read-only
in `impl` and `implSeal`, even without `readonly` in the type argument. A required field may hold a
Val, and a plain value would skip that Val's seal. `patch` rejects an assignment to a required
field, and `seal` rejects a copy with the field replaced:

```ts
// @errors: 2345
import { CompanionPlugin } from "valof";
// ---cut---
CompanionPlugin.create<{ name: string }>()((b) =>
  b.impl(({ seal }) => ({
    rename: (self, name: string) => seal({ ...self, name }), // type error
  })),
);
```

A member that changes a field belongs in each companion's own `.impl`.

The function passed to a later step receives the members the plugin added. A later step cannot add a
member under a name the plugin added.

## Restrict the companion from a plugin

A plugin adds [options](custom-constructors.md#restrict-the-companion-with-options) with `.option`.
They apply together with the options that the companion's own chain adds:

```ts
// @errors: 2339 2540
import { CompanionPlugin, Val, type Private, type Unpatchable } from "valof";
// ---cut---
const identified = CompanionPlugin.create<{ id: string }>()((b) =>
  b.option<Private<"seal"> | Unpatchable<"id">>(),
);

type User = Val<"User", { id: string; name: string }>;
const User = Val.companion<User>()
  .use(identified)
  .implCreate((name: string) => ({ id: crypto.randomUUID(), name }))
  .build();

const user = User.create("sue"); // User
User.seal({ id: "forged", name: "sue" }); // type error
User.patch(user, (u) => {
  u.id = "forged"; // type error
});
```

In a plugin, `Private` takes any name the companion can hide, including members registered by the
chain or another plugin. `.use` rejects a plugin whose `Unpatchable` lists a key the type lacks, or
whose `Private` lists a name the companion cannot hide. `.build` rejects a name in `Private` that no
step registered.

Write `.option` before the plugin's other steps. Only the plugin's own steps count for this order,
so a plugin can add options after another plugin registered the seal:

```ts
import { CompanionPlugin, Val, type Private } from "valof";

type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
declare function ok<T>(value: T): Result<T, never>;
type User = Val<"User", { id: string; name: string }>;
// ---cut---
const succeeds = CompanionPlugin.create()((b) => b.implSeal((_value, sealed) => ok(sealed())));
const hidesSeal = CompanionPlugin.create()((b) => b.option<Private<"seal">>());

const User = Val.companion<User>()
  .use(succeeds)
  .use(hidesSeal)
  .implCreate((name: string) => ({ id: crypto.randomUUID(), name }))
  .build();
```

A plugin that adds `Unpatchable` comes before the members, because `Unpatchable` cannot restrict the
`patch` that an earlier step received. `.use` rejects such a plugin after `.impl`, `.implTrait` or
`.implAssoc`, and after a plugin that calls one of them. On an enum, it also comes before the
members of every variant.

## Order the plugins

Apart from `.option`, a plugin's steps follow
[the order of the chain](api.md#val-companion-builder). A plugin that calls `.implSeal` comes before
`.implCreate` and before every member. A companion has one seal. Within a plugin, `.use` applies
another plugin.

## Choose what the plugin applies to

`.use` on an enum's builder applies a plugin to the enum, and `.Circle.use` applies it to one
variant. `CompanionPlugin.create` infers the kind from its first type argument:

- omitted: `"val" | "record" | "enum"` (every kind)
- an enum: `"enum"`
- a [`Val.Record`](records.md) or an index signature such as `Record<string, number>`: `"record"`
- anything else: `"val"` (a Val or a variant)

Pass a second type argument to override the inferred kind, such as `"enum"` or `"val" | "enum"`:

```ts
import { CompanionPlugin, Enum, Val } from "valof";
// ---cut---
const measured = CompanionPlugin.create<{ r: number }>()((b) =>
  b.impl(() => ({ diameter: (self) => self.r * 2 })),
);
const tagged = CompanionPlugin.create<{ _tag: string }, "enum">()((b) =>
  b.impl(() => ({ label: (self) => self._tag.toLowerCase() })),
);

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
const Shape = Enum.companion<Shape>().Circle.use(measured).use(tagged).build();

const circle = Shape.Circle.create({ r: 2 });
Shape.Circle.diameter(circle); // 4
Shape.label(circle); // "circle"

const summed = CompanionPlugin.create<Record<string, number>>()((b) =>
  b.impl(({ values }) => ({
    total: (self) => values(self).reduce((sum, n) => sum + n, 0),
  })),
);

type Scores = Val.Record<"Scores", { [name: string]: number }>;
const Scores = Val.Record.companion<Scores>().use(summed).build();

Scores.total(
  Scores.fromEntries([
    ["alice", 1],
    ["bob", 2],
  ]),
); // 3
```

For `"record"`, the first type argument describes the entries, as `Record<string, number>`, or is a
`Val.Record`. It cannot be an `Impl`. A plugin that takes a `Val.Record` applies to that record
alone. To accept every record that declares a trait `Tr`, write the plugin as a function with its
own type parameter, constrained with
[`CompanionBuilderState<unknown, "record"> & { val: Impl<Tr> }`](api.md#plugin-types).

An enum has no `.implSeal` or `.implCreate` of its own. Apply a plugin that registers a seal or
`create` to each variant.
