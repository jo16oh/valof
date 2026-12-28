# Validation Libraries

`schema` is a built-in [plugin](plugins.md) that adds a seal and `fromRaw` from any validation
library that implements [Standard Schema](https://standardschema.dev).

## Validate and normalize with `schema`

```ts
import { type } from "arktype";
import { schema, Val } from "valof";

const UserSchema = type({ "+": "reject", name: "string.trim", age: "number.integer >= 0" });
type User = Val<"User", typeof UserSchema.infer>;
const User = Val.companion<User>().use(schema(UserSchema)).build();

User.seal({ name: "alice", age: 20 }); // { value: { name: "alice", age: 20 } }
User.seal({ name: "alice", age: -1 }); // { issues: […] }, "must be non-negative"
User.seal({ name: " alice ", age: 20 }); // { issues: […] }, the schema trims the name
User.fromRaw({ name: " alice ", age: 20 }); // { value: { name: "alice", age: 20 } }
```

- `seal` checks the payload. It returns an issue where the schema reports one, or where the schema's
  output differs from the payload. `create` and `patch` pass their payloads to it.
- `fromRaw` normalizes. It takes the schema's input, and brands the schema's output without checking
  it again. `fromRaw.nocopy` does the same without copying the output. `Private<"seal" | "fromRaw">`
  removes `seal` and `fromRaw` from the companion.

The schema must accept the payload as its input. It must also be synchronous, or `seal` and
`fromRaw` throw. A schema that parses a string into a number is a type error on a Val that holds the
number. A payload has no optional keys, so a schema with one does not fit. In the schema, declare
the key as required, with `T | undefined`.

We recommend [ArkType](https://arktype.io), because it validates the input without copying it.

`"+": "reject"` makes undeclared keys an error. With `"+": "delete"`, `fromRaw` drops them, and
`seal` returns an issue where the payload has any.

## Convert the return type

The second argument of `schema` converts what `seal` and `fromRaw` return into your own type:

```ts
import { type } from "arktype";
import { schema, Val, type SchemaIssue, type SchemaResult } from "valof";

type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
declare function ok<T>(value: T): Result<T, never>;
declare function err<E>(error: E): Result<never, E>;

const UserSchema = type({ name: "string.trim", age: "number.integer >= 0" });
type User = Val<"User", typeof UserSchema.infer>;
// ---cut---
const toResult = <T>(result: SchemaResult<T>): Result<T, readonly SchemaIssue[]> =>
  result.issues ? err(result.issues) : ok(result.value);

const User = Val.companion<User>().use(schema(UserSchema, toResult)).build();

User.seal({ name: "alice", age: 20 }); // Ok(…)
User.fromRaw({ name: "alice", age: -1 }); // Err(…)
```

## Make a schema from a companion with `toSchema`

`toSchema` makes a Standard Schema that calls a companion's `fromRaw`. The schema's output is the
Val:

```ts
import { type } from "arktype";
import { schema, toSchema, Val } from "valof";

const MoneySchema = type({ yen: "number.integer >= 0", note: "string.trim" });
type Money = Val<"Money", typeof MoneySchema.infer>;
const Money = Val.companion<Money>().use(schema(MoneySchema)).build();

const ItemSchema = type({ name: "string", price: toSchema(Money) });
type Item = Val<"Item", typeof ItemSchema.infer>; // `price` is a `Money`
const Item = Val.companion<Item>().use(schema(ItemSchema)).build();

Item.fromRaw({ name: "apple", price: { yen: 120, note: " sale " } }); // { value: … }
Item.fromRaw({ name: "apple", price: { yen: -1, note: "" } }); // { issues: […] }
```

Pass the schema to any library that takes a Standard Schema. In tRPC, it can be a procedure's input.
The client sends the payload, and the server receives an `Item`:

```ts
import type { StandardSchemaV1 } from "@standard-schema/spec";
import { type } from "arktype";
import { schema, toSchema, Val } from "valof";

const MoneySchema = type({ yen: "number.integer >= 0", note: "string.trim" });
type Money = Val<"Money", typeof MoneySchema.infer>;
const Money = Val.companion<Money>().use(schema(MoneySchema)).build();

const ItemSchema = type({ name: "string", price: toSchema(Money) });
type Item = Val<"Item", typeof ItemSchema.infer>;
const Item = Val.companion<Item>().use(schema(ItemSchema)).build();

declare const t: {
  procedure: {
    input<I, O>(
      schema: StandardSchemaV1<I, O>,
    ): {
      mutation(resolve: (options: { input: O }) => void): unknown;
    };
  };
};
const sent = toSchema(Item);
declare const client: {
  addItem: { mutate(input: StandardSchemaV1.InferInput<typeof sent>): Promise<void> };
};
declare function save(item: Item): void;
declare const item: Item;
// ---cut---
// server: `input` is an `Item`
const addItem = t.procedure.input(toSchema(Item)).mutation(({ input }) => save(input));

// client
await client.addItem.mutate(Val.unwrap(item));
```

Send `Val.unwrap(item)`, not `item`, because
[a payload crosses the boundary, not a Val](patterns.md#return-payloads-across-serialization-boundaries).

Zod and Valibot do not accept a Standard Schema inside their own schemas. There, call
`Money.fromRaw` in a custom schema.

`fromRaw` must return `{ value }` or `{ issues }`, as it does without the second argument of
`schema`. An enum's companion has no `fromRaw` by default, so register one with
[`.implAssoc`](custom-constructors.md#define-other-constructors-with-implassoc), or pass a variant
that has one, as in `toSchema(Shape.Circle)`.

`toSchema` does not keep the structure of the original schema, so a library cannot generate a JSON
Schema from it.

## Nested Vals, records and enums

Where the payload holds another Val, the schema's output must hold that Val. Use `toSchema` where
the Val's companion has `fromRaw`. Otherwise, call the companion inside the schema:

```ts
import { type } from "arktype";
import { schema, Val } from "valof";

type Money = Val<"Money", { yen: number }>;
const Money = Val.companion<Money>()
  .implSeal((money, sealed) => (money.yen >= 0 ? sealed() : undefined))
  .build();
// ---cut---
const MoneySchema = type({ yen: "number" }).pipe(
  (money, ctx) => Money.seal(money) ?? ctx.error("a valid amount"),
);
const ItemSchema = type({ name: "string", price: MoneySchema });

type Item = Val<"Item", typeof ItemSchema.infer>;
const Item = Val.companion<Item>().use(schema(ItemSchema)).build();

Item.fromRaw({ name: "apple", price: { yen: 120 } }); // { value: … }
Item.fromRaw({ name: "apple", price: { yen: -1 } }); // { issues: […] }
```

`MoneySchema` takes a sealed `Money` or its payload.

On a [`Val.Record`](records.md) keyed by a Val, the schema's output must be a `Record` with that Val
as its key, so the schema seals each key:

```ts
import { type } from "arktype";
import { schema, Val } from "valof";

type Email = Val<"Email", string>;
const Email = Val.companion<Email>()
  .implSeal((text, sealed) => (text.includes("@") ? sealed() : undefined))
  .build();
// ---cut---
const ScoresSchema = type("Record<string, number>").pipe((scores, ctx) => {
  const sealed: Record<Email, number> = {};
  for (const [key, score] of Object.entries(scores)) {
    const email = Email.seal(key);
    if (!email) return ctx.error("keyed by email addresses");
    sealed[email] = score;
  }
  return sealed;
});
type Scores = Val.Record<"Scores", typeof ScoresSchema.infer>;
const Scores = Val.Record.companion<Scores>().use(schema(ScoresSchema)).build();

Scores.fromRaw({ "alice@example.com": 1 }); // { value: … }
Scores.fromRaw({ alice: 1 }); // { issues: […] }
```

On an [enum](enums.md#check-the-payload), `schema` applies to a variant, not to the enum, as in
`.Circle.use(schema(CircleSchema))`. The variant's schema must include the tag field.
