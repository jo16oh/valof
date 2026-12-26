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
const dated = CompanionPlugin.create<{ updatedAt: number }>()((b) =>
  b.impl(() => ({
    isNewerThan: (self, time: number) => self.updatedAt > time,
  })),
);

type Post = Val<"Post", { text: string; updatedAt: number }>;
const Post = Val.companion<Post>()
  .use(dated)
  .impl(() => ({ length: (post) => post.text.length }))
  .build();

const post = Post.seal({ text: "hello", updatedAt: 2 });
Post.isNewerThan(post, 1); // true
Post.length(post); // 5

type User = Val<"User", { name: string }>;
Val.companion<User>().use(dated); // type error: a User has no updatedAt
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

In a plugin, `Private` takes `"seal"`, `"create"` and the members that the plugin registered. `.use`
rejects a type that lacks a key listed in `Unpatchable`.

## Order the plugins

A plugin's steps follow [the order of the chain](api.md#val-companion-builder). A plugin that calls
`.implSeal` comes before `.implCreate` and before every member. A companion has one seal. Within a
plugin, `.use` applies another plugin.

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
`Val.Record`.

An enum has no `.implSeal` or `.implCreate` of its own. Apply a plugin that registers a seal or
`create` to each variant.

## Annotate what a step returns

TypeScript usually infers a step's return type. Where you want to annotate a return type that
depends on the companion the plugin is applied to, such as a `Result` whose value is the Val,
declare the type parameter `S` on the function passed to `CompanionPlugin.create`.
`CompanionBuilder<S>` is the type of the builder the function receives, and `S` is its state.
`S["sealed"]` is what `seal` returns:

```ts
import { CompanionPlugin, type CompanionBuilder, type CompanionBuilderState } from "valof";

type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
declare function ok<T>(value: T): Result<T, never>;
// ---cut---
const succeeds = CompanionPlugin.create()(
  <S extends CompanionBuilderState>(b: CompanionBuilder<S>) =>
    b.implSeal((_value, sealed): Result<S["sealed"], RangeError> => ok(sealed())),
);
```

[`CompanionBuilderState`](api.md#plugin-types) lists every key of `S`. A plugin that requires fields
declares them in the first type argument and on `S`. On `S`, put them under `val` for `.impl`
members, and also under `readPayload` where `.implSeal` reads them:

```ts
import { CompanionPlugin, type CompanionBuilder, type CompanionBuilderState } from "valof";
// ---cut---
type Named = { name: string };
const named = CompanionPlugin.create<Named>()(
  <S extends CompanionBuilderState & { val: Named; readPayload: Named }>(b: CompanionBuilder<S>) =>
    b.implSeal((value, sealed): S["sealed"] | undefined =>
      value.name === "" ? undefined : sealed(),
    ),
);
```

## Type a plugin without `CompanionPlugin.create`

`CompanionPlugin` is also the type of a plugin. It takes the same type arguments as
`CompanionPlugin.create`. Write it after `satisfies`, or as the constraint of a type parameter, in a
function that takes a plugin:

```ts
import { type CompanionPlugin, Val } from "valof";
// ---cut---
type Named = { name: string };
const greets = ((b) =>
  b.impl(() => ({
    greet: (self) => `Hi, ${self.name}`,
  }))) satisfies CompanionPlugin<Named>;

const logged = <P extends CompanionPlugin<Named>>(label: string, plugin: P): P => {
  console.log(`plugin: ${label}`);

  return plugin;
};

type User = Val<"User", { name: string }>;
const User = Val.companion<User>().use(logged("greets", greets)).build();

User.greet(User.seal({ name: "Sue" })); // "Hi, Sue"
```

Without a type argument, `CompanionPlugin` accepts a plugin that applies to every kind.

A function that takes a plugin through such a type parameter, as `logged` does, can return the
plugin, but cannot pass it to `.use`, because `.use` needs the concrete plugin type to track what
the plugin adds.

Do not annotate a variable with `CompanionPlugin`, as in `const greets: CompanionPlugin<Named> = …`.
The annotation drops what the plugin adds, and `.use` rejects the variable.
