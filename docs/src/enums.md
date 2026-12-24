# Enums

An enum is a discriminated union declared in one place. Each variant is a [Val](val.md), and the
enum is the union of those Vals. The variants form a closed set, so TypeScript can check that every
variant is handled.

> For the limits of a hand-written discriminated union, see
> [TypeScript Problems Valof Addresses](typescript-problems.md#enums).

## Declare the variants

```ts
import { Enum, equals } from "valof";

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;

const Shape = Enum.companion<Shape>().build();

const circle = Shape.Circle.create({ r: 2 }); // { r: 2, _tag: "Circle" }

Shape.Circle.patch(circle, (c) => {
  c.r = 5;
}); // { r: 5, _tag: "Circle" }, the tag stays
equals(circle, Shape.Circle.seal({ _tag: "Circle", r: 2 })); // true
```

Each key of the second type argument is a variant, and its value is that variant's payload. Valof
derives the union and each variant's brand from this one declaration. To add a variant, add a key to
this declaration.

Call a variant through the companion, as in `Shape.Circle.create(…)`.

The default `create` takes every field except the tag. It adds the tag field and passes the payload
to the variant's seal. The seal takes a payload that includes the tag field. To build a value from a
tag alone, see [`Shape[Tag].match`](#build-a-value-from-a-payload-or-a-tag).

`patch` cannot change the tag, so it cannot turn a value into another variant.

## Match on the tag

```ts
import { Enum } from "valof";

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
const Shape = Enum.companion<Shape>().build();
declare const shape: Shape;
// ---cut---
const area = Shape.match(shape, {
  Circle: (c) => Math.PI * c.r * c.r,
  Square: (s) => s.side * s.side,
});
```

Each handler receives its own variant. Without `_`, `match` requires a handler for every variant.
Adding a variant to the declaration then causes a type error here until the variant has a handler,
rather than falling through at runtime. You write no `break` or `assertNever`, and enable no lint
rule. `match` returns the union of the handlers' return types.

`_` handles the variants that have no handler of their own.[^otherwise] Its argument is narrowed to
those variants:

```ts
import { Enum } from "valof";

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
const Shape = Enum.companion<Shape>().build();
declare const shape: Shape;
// ---cut---
const size = Shape.match(shape, {
  Circle: (c) => c.r,
  _: (rest) => rest.side,
});
```

`_` also handles a variant added to the declaration later, with no type error.

## Build a value from a payload or a tag

An enum value can be built from three kinds of input, and each has its own call:

| When you have                                                  | Use                               |
| -------------------------------------------------------------- | --------------------------------- |
| the fields of a variant you already know                       | `Shape.Circle.create(fields)`     |
| a payload including its tag, such as a schema library's output | `Shape.seal(payload)`             |
| the tag alone, with the fields kept elsewhere                  | `Shape[Tag].match(tag, handlers)` |

The default `Shape.seal(payload)` reads the tag, selects that variant, and passes the payload to the
variant's seal. When you know which variant the payload is, call that variant's seal, as in
`Shape.Circle.seal(payload)`.

When you have the tag alone, `Shape[Tag].match` calls the handler for that tag. For example, the
first argument on a command line is a subcommand, and the subcommand decides how to read the
remaining arguments:[^empty-payload]

```ts
import { Enum, Tag } from "valof";
// ---cut---
type Command = Enum<
  "Command",
  { New: { name: string }; Rename: { from: string; to: string }; Check: Record<never, never> }
>;
const Command = Enum.companion<Command>().build();
// The subcommand, already normalized to its tag, and the arguments after it.
declare const input: { tag: "New" | "Rename" | "Check"; args: readonly string[] };

const command = Command[Tag].match(input.tag, {
  New: () => Command.New.create({ name: input.args[0] ?? "" }),
  Rename: () => Command.Rename.create({ from: input.args[0] ?? "", to: input.args[1] ?? "" }),
  Check: () => Command.Check.create({}),
});
```

As with `match`, every tag in the argument's type needs a handler, or `_` handles the rest. Without
`_`, adding a variant to the declaration causes a type error here too.

## Share fields across variants

The third type argument of `Enum` is the shape, which lists the fields that every variant has. A
[trait](traits.md) takes a shape too, as its second type argument.

```ts
import { Enum } from "valof";
// ---cut---
type Task = Enum<"Task", { Todo: { text: string }; Done: { at: number } }, { id: string }>;
const Task = Enum.companion<Task>().build();

const todo = Task.Todo.create({ id: "t1", text: "write the docs" });
console.log(todo.id); // t1
```

Every variant's `create` and seal require those fields. A value of the union type has them, so you
can read them without narrowing it. A variant cannot declare a key that the shared fields declare.
Give the variant's field another key.

The third type argument also declares the [traits](traits.md) that the enum implements. See
[Implement traits on an enum](traits.md#implement-traits-on-an-enum).

## Rename the tag

The tag is real data, not a phantom type like the brand. It is serialized with the value, so you can
rename it to the field name that an API already uses:

```ts
import { Enum, Tag } from "valof";
// ---cut---
type Event = Enum<"Event", { Click: { x: number }; Key: { code: string } }, Tag<"kind">>;
const Event = Enum.companion<Event>().tag("kind").build();

Event.Click.create({ x: 1 }); // { x: 1, kind: "Click" }
Event[Tag].key; // "kind"
```

`Tag` is declared in the third type argument, beside the shared fields, because every variant has
the tag field. `.tag` is required for a renamed tag, and it rejects a misspelled name. With the
default tag, the builder has no `.tag`.

`Event[Tag].key` returns the tag field's name. Pass it to a schema library that asks for the
discriminator.

## Build the companion

You build the companion in one chain. [`.tag`](#rename-the-tag) comes first if the enum has a custom
tag key. Each variant's steps come next, under the variant's name, as in `.Circle.impl(…)`. The
enum's own steps come after them, and `.build()` ends the chain.

```ts
import { Enum } from "valof";
// ---cut---
type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;

const Shape = Enum.companion<Shape>()
  .Circle.impl(() => ({ diameter: (c) => c.r * 2 }))
  .impl(() => ({
    // Annotate the return type of a member that uses `match`, a variant or another member
    // through the companion. Without it, the return type is an implicit `any`. The same applies
    // to a variant's member.
    area: (s): number =>
      Shape.match(s, {
        Circle: (c) => Math.PI * c.r * c.r,
        Square: (q) => q.side * q.side,
      }),
  }))
  .build();

Shape.Circle.diameter(Shape.Circle.create({ r: 2 })); // 4
```

A variant with no steps keeps the default companion. The builder enforces this order:

1. `.tag` first, if the enum has a custom tag key.
2. Each variant's steps, grouped per variant and in the
   [same order as in `Val.companion`](default-companion.md). Once another variant's step follows,
   the chain no longer offers the earlier variant.
3. The enum's own steps, in the same order. After the first enum step, the chain no longer offers
   any variant's steps.
4. `.build()` at the end.

## Check the payload

A variant's `.implSeal` replaces the variant's seal, as
[on a Val](custom-constructors.md#validate-in-the-seal). The tag is a field of the payload, so the
seal can check it like any other field:

```ts
import { Enum } from "valof";
// ---cut---
type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;

const Shape = Enum.companion<Shape>()
  .Circle.implSeal((c, seal) => (c.r > 0 ? seal(c) : new Error("r must be positive")))
  .build();

Shape.Circle.create({ r: 2 }); // VariantOf<Shape, "Circle"> | Error
Shape.Square.create({ side: 1 }); // VariantOf<Shape, "Square">
```

Register the enum's `.implSeal` to check a payload that has not been validated, such as an object
from `JSON.parse`. It runs in `Shape.seal` before the tag selects a variant, so it can also reject a
tag that selects no variant:

```ts
import { type } from "arktype";
import { Enum } from "valof";

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;

const ShapeSchema = type({ _tag: "'Circle'", r: "number" }).or({
  _tag: "'Square'",
  side: "number",
});

const Shape = Enum.companion<Shape>()
  .implSeal((input: Record<string, unknown>, seal) => {
    const result = ShapeSchema["~standard"].validate(input);
    if (result instanceof Promise) throw new TypeError("the schema must be synchronous");
    return result.issues ?? seal(input as typeof ShapeSchema.infer);
  })
  .build();

Shape.seal(JSON.parse('{ "_tag": "Triangle" }')); // readonly StandardSchemaV1.Issue[]
```

The `seal` that the enum's `.implSeal` receives selects the variant and runs that variant's seal. A
variant's own `seal`, `create` and `patch` do not run the enum's `.implSeal`.

[`schema`](patterns.md#schema-libraries) applies to a variant, not to the enum, as in
`.Circle.use(schema(CircleSchema))`. The variant's schema must include the tag field.

## Create a payload

Unlike its variants, the enum has no default `create`.
[`.implCreate`](custom-constructors.md#generate-fields-with-create) replaces a variant's `create`,
or adds one to the enum.

A function given to a variant's `.implCreate` returns a payload without the tag field. Valof adds
the tag field before the variant's seal receives the payload. A function given to the enum's
`.implCreate` returns a payload with the tag field, and the enum's seal receives it:

```ts
import { Enum } from "valof";
// ---cut---
type Task = Enum<"Task", { Todo: { text: string }; Done: { at: number } }, { id: string }>;

const Task = Enum.companion<Task>()
  .Todo.implCreate((text: string) => ({ id: crypto.randomUUID(), text }))
  .implCreate((at: number) => ({ _tag: "Done" as const, id: crypto.randomUUID(), at }))
  .build();

Task.Todo.create("write the docs"); // VariantOf<Task, "Todo">
Task.create(Date.now()); // Task
```

[`.implCreate.noseal`](custom-constructors.md#bypass-the-seal-in-create) also works on the enum.

## Restrict the companion with options

`Enum.companion` takes the same
[options](custom-constructors.md#restrict-the-companion-with-options) as `Val.companion`, in its
second type argument. `Unpatchable<"id">` makes `id` read-only in `patch` on every variant that has
it:

```ts
import { Enum, type Unpatchable, type VariantOptions } from "valof";
// ---cut---
type Order = Enum<
  "Order",
  { Pending: { note: string }; Shipped: { note: string; shippedAt: number } },
  { id: string }
>;

const Order = Enum.companion<
  Order,
  [Unpatchable<"id">, VariantOptions<"Shipped", [Unpatchable<"shippedAt">]>]
>().build();
```

`VariantOptions<"Shipped", […]>` applies the options in its list to `Shipped` alone.
`VariantOptions` accepts `Unpatchable` and `Private`. There, `Private` removes `create`, `fromRaw`
or one of the variant's own members. `VariantOptions` does not accept `Private<"seal">`, because
`Order.seal` can build any variant from its tag.

`Private<"seal">` removes `Order.seal` and every variant's `seal`. `Private<"fromRaw">` removes
every variant's `fromRaw`. In `VariantOptions`, it removes that variant's `fromRaw`.
`Private<"create">` removes `create`, whether it is the default one or one registered with
`.implCreate`. On the enum, it removes `Order.create` and every variant's `create`. In
`VariantOptions`, it removes that variant's `create`. On the enum, `Private` with a member's name
removes the enum's own member, and not a variant's member of the same name.

Each variant's default `create` takes every field except the tag, `id` included, so
`Private<"seal">` alone does not stop callers from choosing an `id`. Remove `create` too, with
`Private<"seal" | "create">`, or register a `create` that generates the `id` for each variant with
`.implCreate`. On a variant with a [schema](patterns.md#schema-libraries), remove `fromRaw` too.

## Use a variant's type

`VariantOf` is the type of one variant, or of several.

```ts
import { Enum, type VariantOf } from "valof";

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
// ---cut---
const area = ({ r }: VariantOf<Shape, "Circle">) => r * r * Math.PI;
```

[^otherwise]:
    For an enum that has a variant named `_`, write `[Otherwise]` in place of `_` to handle the
    rest. `Otherwise` is a symbol exported from `valof`.

[^empty-payload]:
    `Record<never, never>` represents an empty object payload, because `{}` in TypeScript accepts
    any non-nullish value.
