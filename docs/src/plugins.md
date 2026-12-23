# Plugins

A plugin packages companion steps, so that several types can use them. It is a function that takes
the steps, calls the ones it needs, and returns the result. `.use` applies it:

```ts
import { Val } from "valof";

type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
declare function ok<T>(value: T): Result<T, never>;
declare function err<E>(error: E): Result<never, E>;
// ---cut---
const nonEmpty = <S extends Val.BuilderState & { payload: string }>(b: Val.Steps<S>) =>
  b.implSeal((value, seal): Result<S["sealed"], RangeError> =>
    value === "" ? err(new RangeError("must not be empty")) : ok(seal(value)),
  );

type Title = Val<"Title", string>;
const Title = Val.companion<Title>().use(nonEmpty).build();

type Tag = Val<"Tag", string>;
const Tag = Val.companion<Tag>().use(nonEmpty).build();

Title.seal("Dune"); // Result<Title, RangeError>
Tag.seal(""); // Result<Tag, RangeError>
```

`Val.Steps<S>` has the same steps as a companion's builder, and each step takes the same function:
`.implSeal`, `.implCreate`, `.impl`, `.implTrait`, `.implAssoc` and `.use`.

## Read the type the plugin is applied to

`S` describes the companion under construction. Read its keys where a step needs a type:

- `S["val"]` is the Val itself, and `S["payload"]` is its payload.
- `S["sealed"]` is what `seal` returns. With no custom seal, that is the Val.

[`Val.BuilderState`](api.md#plugin-types) lists every key.

## Require what the plugin needs

Intersect `Val.BuilderState` with the keys the plugin needs. `.use` rejects a Val that lacks them:

```ts
import { Val } from "valof";
// ---cut---
const touchable = <S extends Val.BuilderState & { draft: { updatedAt: number }; kind: "val" }>(
  b: Val.Steps<S>,
) =>
  b.impl(({ patch }) => ({
    touch: (self, now: number) =>
      patch(self, (draft) => {
        draft.updatedAt = now;
      }),
  }));

type Post = Val<"Post", { text: string; updatedAt: number }>;
const Post = Val.companion<Post>()
  .use(touchable)
  .impl(() => ({ length: (post) => post.text.length }))
  .build();

const post = Post.seal({ text: "hello", updatedAt: 0 });
Post.touch(post, 1); // { text: "hello", updatedAt: 1 }
Post.length(post); // 5
```

`kind: "val"` limits the plugin to Vals and enum variants. A member that calls `patch` needs it,
because only those companions have `patch`. A member that calls `seal` needs at least
`kind: "val" | "enum"`, because a `Val.Record`'s companion has no `seal`.

`.impl` stays available after a plugin that calls it. A later step cannot add a member under a name
the plugin added.

## Order the plugins

A plugin's steps follow [the order of the chain](api.md#val-companion-builder). A plugin that calls
`.implSeal` comes before `.implCreate` and before every member. A companion has one seal. Within a
plugin, `.use` applies another plugin.

## Apply a plugin to an enum

`.use` on an enum's builder applies the plugin to the enum, and `.Circle.use` applies it to one
variant:

```ts
import { Enum, Val } from "valof";
// ---cut---
const measured = <S extends Val.BuilderState & { val: { readonly r: number } }>(b: Val.Steps<S>) =>
  b.impl(() => ({ diameter: (self) => self.r * 2 }));

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
const Shape = Enum.companion<Shape>().Circle.use(measured).build();

Shape.Circle.diameter(Shape.Circle.create({ r: 2 })); // 4
```
