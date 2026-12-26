# Plugins

A plugin packages companion steps, so that several types can use them. `createCompanionPlugin`
creates one from a function that takes the steps, calls the ones it needs, and returns the result.
`.use` applies it:

```ts
import { createCompanionPlugin, Val } from "valof";

type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
declare function ok<T>(value: T): Result<T, never>;
declare function err<E>(error: E): Result<never, E>;
// ---cut---
const nonEmpty = createCompanionPlugin<string>()((b) =>
  b.implSeal((value, seal) =>
    value === "" ? err(new RangeError("must not be empty")) : ok(seal()),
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

The first type argument of `createCompanionPlugin` is the type a Val must be assignable to: a
primitive, the fields the plugin reads, or the `Impl` of a [trait](traits.md). Without the type
argument, the plugin applies to every Val. With it, `.use` rejects a Val that is not assignable to
that type:

```ts
// @errors: 2345
import { createCompanionPlugin, Val } from "valof";
// ---cut---
const dated = createCompanionPlugin<{ readonly updatedAt: number }>()((b) =>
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

A plugin reads the fields it requires, but cannot change them. A required field may hold a Val, and
a plain value would skip that Val's seal. `patch` rejects an assignment to a required field, and
`seal` rejects a copy with the field replaced:

```ts
// @errors: 2345
import { createCompanionPlugin } from "valof";
// ---cut---
createCompanionPlugin<{ readonly name: string }>()((b) =>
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
import { createCompanionPlugin, Val, type Private, type Unpatchable } from "valof";
// ---cut---
const identified = createCompanionPlugin<{ readonly id: string }>()((b) =>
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
variant. By default, a plugin applies to a Val or a variant. The second type argument of
`createCompanionPlugin` changes that. `"enum"` is for a plugin applied to the enum itself, and
`"record"` for one applied to a [`Val.Record`](records.md):

```ts
import { createCompanionPlugin, Enum, Val } from "valof";
// ---cut---
const measured = createCompanionPlugin<{ readonly r: number }>()((b) =>
  b.impl(() => ({ diameter: (self) => self.r * 2 })),
);
const tagged = createCompanionPlugin<{ readonly _tag: string }, "enum">()((b) =>
  b.impl(() => ({ label: (self) => self._tag.toLowerCase() })),
);

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
const Shape = Enum.companion<Shape>().Circle.use(measured).use(tagged).build();

const circle = Shape.Circle.create({ r: 2 });
Shape.Circle.diameter(circle); // 4
Shape.label(circle); // "circle"

const summed = createCompanionPlugin<Record<string, number>, "record">()((b) =>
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

For `"record"`, the first type argument describes the entries, as `Record<string, number>`.

For a plugin that applies to more than one kind, write a union as the second type argument, such as
`"val" | "enum"`. With `"record"` in the union, the first type argument does not describe a record's
entries, so leave it `unknown`.

An enum has no `.implSeal` or `.implCreate` of its own. Apply a plugin that registers a seal or
`create` to each variant.

## Annotate what a step returns

TypeScript usually infers a step's return type. Where you want to annotate a return type that
depends on the companion the plugin is applied to, such as a `Result` whose value is the Val,
declare the type parameter `S` on the function passed to `createCompanionPlugin`.
`Val.CompanionBuilder<S>` is the type of the builder the function receives, and `S` is its state.
`S["sealed"]` is what `seal` returns:

```ts
import { createCompanionPlugin, Val } from "valof";

type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
declare function ok<T>(value: T): Result<T, never>;
// ---cut---
const succeeds = createCompanionPlugin()(
  <S extends Val.CompanionBuilderState>(b: Val.CompanionBuilder<S>) =>
    b.implSeal((_value, seal): Result<S["sealed"], RangeError> => ok(seal())),
);
```

[`Val.CompanionBuilderState`](api.md#plugin-types) lists every key of `S`. A plugin that requires
fields declares them in the first type argument and on `S`. On `S`, put them under `val` for `.impl`
members, and also under `readPayload` where `.implSeal` reads them:

```ts
import { createCompanionPlugin, Val } from "valof";
// ---cut---
type Named = { readonly name: string };
const named = createCompanionPlugin<Named>()(
  <S extends Val.CompanionBuilderState & { val: Named; readPayload: Named }>(
    b: Val.CompanionBuilder<S>,
  ) =>
    b.implSeal((value, seal): S["sealed"] | undefined => (value.name === "" ? undefined : seal())),
);
```

## Type a plugin without `createCompanionPlugin`

`CompanionPlugin` is the type of a plugin. It takes the same type arguments as
`createCompanionPlugin`. Write it after `satisfies`, or as the constraint of a type parameter, in a
function that takes a plugin:

```ts
import { type CompanionPlugin, Val } from "valof";
// ---cut---
type Named = { readonly name: string };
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

Without a type argument, `CompanionPlugin` accepts only a plugin that applies to every Val.

A function that takes a plugin through such a type parameter, as `logged` does, can return the
plugin, but cannot pass it to `.use`, because `.use` needs the concrete plugin type to track what
the plugin adds.

Do not annotate a variable with `CompanionPlugin`, as in `const greets: CompanionPlugin<Named> = …`.
The annotation drops what the plugin adds, and `.use` rejects the variable.
