# Patterns

## Framework state

A value is a plain object, so a state container holds it as is. Replace it whole. The untouched
subtrees keep their identity, so a dependency array detects no change.

```ts
import { Val } from "valof";

declare function useState<T>(initial: T): [T, (next: T) => void];
declare function useEffect(effect: () => void, deps: readonly unknown[]): void;

type City = Val<"City", { name: string }>;
type Shop = Val<"Shop", { owner: { email: string }; city: City }>;
const Shop = Val.companion<Shop>().build();

declare const owner: { email: string };
declare const city: City;
declare const showMap: (city: City) => void;
// ---cut---
const [shop, setShop] = useState(Shop.seal({ owner, city }));
setShop(
  Shop.patch(shop, (s) => {
    s.owner.email = "e@example.com";
  }),
);

useEffect(() => showMap(shop.city), [shop.city]); // the patch did not touch `city`: no re-run
```

Solid works the same way with `createSignal`, and accepts `equals` as its comparison:
`createSignal(user, { equals })`.

**Svelte and Vue are deeply reactive by default, so ask for a shallow container.** A deep one gives
your code a proxy in place of the value. `patch` rebuilds a changed value and its parents, and keeps
the untouched branches by reference. Given a proxy, it copies those branches as well.

Values are frozen in [development](installation.md#development-and-production), so Vue skips them
and `ref` behaves like `shallowRef` until you build for production. In production, a write through
Vue's `ref` or Solid's `createStore` mutates the value instead of throwing.

| framework |                                       |
| --------- | ------------------------------------- |
| React     | `useState`                            |
| Solid     | `createSignal`, **not** `createStore` |
| Svelte 5  | `$state.raw`, **not** `$state`        |
| Vue       | `shallowRef`, **not** `ref`           |

## Schema libraries

**Seal the input itself, not a new object that a schema returns.** `patch` passes the whole payload
to your seal, so the schema also validates the subtrees of the payload that the patch did not touch.
Sealing a deep copy that the schema returns breaks the structural sharing that `patch` ensures, so a
dependency array detects a change where nothing changed.

`schema` is a [plugin](plugins.md) that registers such a seal. It takes a schema from any library
that implements [Standard Schema](https://standardschema.dev):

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

The schema must accept the payload as its input. It must also be synchronous, or `seal` and
`fromRaw` throw. A schema that parses a string into a number is a type error on a Val that holds the
number. A payload has no optional keys, so a schema with one does not fit. In the schema, declare
the key as required, with `T | undefined`.

We recommend [ArkType](https://arktype.io), because it validates the input without copying it.

`"+": "reject"` makes undeclared keys an error. With `"+": "delete"`, `fromRaw` drops them, and
`seal` returns an issue where the payload has any.

Where the payload holds another Val, the schema's output must hold that Val, so call its companion
inside the schema. `MoneySchema` takes a sealed `Money` or its payload:

```ts
import { type } from "arktype";
import { schema, Val } from "valof";

type Money = Val<"Money", { yen: number }>;
const Money = Val.companion<Money>()
  .implSeal((money, seal) => (money.yen >= 0 ? seal(money) : undefined))
  .build();
// ---cut---
const MoneySchema = type({ yen: "number" }).pipe(
  (money, ctx) => Money.seal(money) ?? ctx.error("a valid amount"),
);
const ItemSchema = type({ name: "string", price: MoneySchema });

type Item = Val<"Item", { name: string; price: Money }>;
const Item = Val.companion<Item>().use(schema(ItemSchema)).build();

Item.fromRaw({ name: "apple", price: { yen: 120 } }); // { value: … }
Item.fromRaw({ name: "apple", price: { yen: -1 } }); // { issues: […] }
```

## Return payloads across serialization boundaries

**Return the payload, not the value.** A generated client derives its response type from the
handler, so a Val the handler returns arrives on the other side already typed as one, without having
passed through the seal.

```ts
import { Val, type PayloadOf } from "valof";

type User = Val<"User", { name: string }>;

declare const user: User;
declare const app: {
  get(path: string, handler: (c: { json(body: unknown): Response }) => Response): void;
};
// ---cut---
app.get("/user/:id", (c) => {
  const body: PayloadOf<User> = user; // the brand drops, the object is the same one
  return c.json(body);
});
```

Now the other side cannot use what arrives until it seals it:

```ts
// @errors: 2322
import { Val, type PayloadOf } from "valof";

type User = Val<"User", { name: string }>;
const User = Val.companion<User>().build();

declare const res: { json(): Promise<PayloadOf<User>> };
// ---cut---
const plain = await res.json(); // the generated client types this as PayloadOf<User>
const bad: User = plain; // type error: the brand is missing
const user = User.seal(plain); // sealed, and now it is a User
```

`PayloadOf<V>` removes the brand from the type, not from the value, so it costs nothing at runtime.
A Val whose payload contains an array cannot be assigned to its `PayloadOf`. The value's array is
readonly, while `PayloadOf` keeps the mutable array the type declares. Return the copy that
`Val.unwrap` makes instead:

```ts
// @errors: 2322
import { Val, type PayloadOf } from "valof";

declare const post: Post;
// ---cut---
type Post = Val<"Post", { title: string; tags: string[] }>;

const body: PayloadOf<Post> = post; // type error: tags is readonly
const copy: PayloadOf<Post> = Val.unwrap(post);
```

`PayloadOf` and `Val.unwrap` both remove the brand of a nested Val.

Seal at the boundary, because the two sides deploy separately. The value was sealed by whichever
build the server is running, and that seal may be older than yours.

Persistence helpers can also return a value typed as a Val that never passed through the seal.
[Jotai's `atomWithStorage`](https://github.com/pmndrs/jotai/blob/main/docs/utilities/storage.mdx),
for example, parses stored JSON and returns it as the type inferred from its initial value. Store a
`PayloadOf<User>`, then seal it after reading.

## Map / Set

Declare a `Val.Record` with a companion of its own. A `Record<string, T>` is a type error in a
payload, because a variable whose type lists fewer entries can hold unchecked values under the keys
it leaves out. For a set, hold `true` under each key.

```ts
import { Val } from "valof";

type Money = Val<"Money", { amount: number; currency: string }>;
const Money = Val.companion<Money>().build();
// ---cut---
type PriceTable = Val.Record<"PriceTable", string, Money>;
const PriceTable = Val.Record.companion<PriceTable>().build();

const table = PriceTable.fromEntries([["apple", Money.seal({ amount: 120, currency: "JPY" })]]);
table["apple"]; // Money | undefined
const priced = PriceTable.set(table, "fig", Money.seal({ amount: 300, currency: "JPY" }));
const figs = PriceTable.delete(priced, "apple");
PriceTable.keys(figs); // readonly string[]

type Tags = Val.Record<"Tags", string, true>;
const Tags = Val.Record.companion<Tags>().build();

const tags = Tags.fromEntries(["new", "sale"].map((tag) => [tag, true] as const));
Tags.has(tags, "new"); // true
const more = Tags.set(tags, "rare", true);
```

- `fromEntries` takes an iterable of entries, such as an array or a JS `Map`, not a plain object.
- An entry's value cannot be `undefined`; leave the key out instead. A later entry replaces an
  earlier one with the same key.
- A record's companion has no `seal`. A seal registered with `.implSeal` receives the object the
  entries fold into.
- `set` and `delete` pass the new value to the seal and return what it returns. Where nothing
  changes, they pass the value they received, so without a seal registered with `.implSeal` they
  return that same value.
- The value is a plain object keyed by its keys, so `equals` and JSON treat it as a plain object.
- Read it with `keys`, `values` and `entries`, which keep the key and value types that
  `Object.keys`, `Object.values` and `Object.entries` lose.

<!-- prettier-ignore -->
> [!WARNING]
> `Object.entries` and `Object.values` return every property an object holds, including those its
> static type leaves out. They type every value using only the listed properties (or as `any` for an
> interface), so a record built from either can hold values its type does not describe, even after
> `new Map(…)`. Build entries from sealed values, such as another record's `entries`, and check each
> entry of external data, such as parsed JSON.

To take data from outside, register a seal that takes a `Record<string, unknown>`, as on a Val
([Validate in the seal](custom-constructors.md#validate-in-the-seal)). `fromEntries` then takes
entries with any string key and any value, and the seal has to check each value. Where the record's
key type is narrower than `string`, the seal has to check each key too.

Where the key is a Val, such a seal passes entries to the default seal, with each key sealed by that
Val's companion:

```ts
import { Val } from "valof";

type Email = Val<"Email", string>;
const Email = Val.companion<Email>()
  .implSeal((text, seal) => (text.includes("@") ? seal(text) : undefined))
  .build();
// ---cut---
type Scores = Val.Record<"Scores", Email, number>;
const Scores = Val.Record.companion<Scores>()
  .implSeal((input: Record<string, unknown>, seal): Scores | undefined => {
    const entries: [Email, number][] = [];
    for (const [key, score] of Object.entries(input)) {
      const email = Email.seal(key);
      if (!email || typeof score !== "number") return undefined;
      entries.push([email, score]);
    }
    return seal(entries);
  })
  .build();

Scores.fromEntries([["alice@example.com", 1]]); // { "alice@example.com": 1 }
Scores.fromEntries([["alice", 1]]); // undefined
```

A seal that takes the record's own payload can pass it to the default seal:
`.implSeal((scores, seal) => seal(scores))`.

With [`schema`](#schema-libraries), the schema's output must be a `Record<Email, number>`, so the
schema calls `Email.seal` on each key:

```ts
import { type } from "arktype";
import { schema, Val } from "valof";

type Email = Val<"Email", string>;
const Email = Val.companion<Email>()
  .implSeal((text, seal) => (text.includes("@") ? seal(text) : undefined))
  .build();
type Scores = Val.Record<"Scores", Email, number>;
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
const Scores = Val.Record.companion<Scores>().use(schema(ScoresSchema)).build();

Scores.fromRaw({ "alice@example.com": 1 }); // { value: … }
Scores.fromRaw({ alice: 1 }); // { issues: […] }
```

Where the key is a pattern, a seal that builds a new payload passes entries to the default seal too.
Passing it a new object is a type error, because TypeScript accepts a variable whose type has keys
that do not match the pattern:

```ts
import { Val } from "valof";

// ---cut---
type HeaderName = `x-${string}`;
type Headers = Val.Record<"Headers", HeaderName, string>;
const Headers = Val.Record.companion<Headers>()
  .implSeal((headers, seal) =>
    // `Object.entries` types each key as a `string`.
    seal(Object.entries(headers).map(([key, value]) => [key as HeaderName, value.trim()])),
  )
  .build();

Headers.fromEntries([["x-id", " a1 "]]); // { "x-id": "a1" }
```

A record's key cannot be a literal, such as `"en" | "ja"`. Where the keys are known in advance,
declare a Val with a field for each key:

```ts
import { Val } from "valof";

type Title = Val<"Title", string>;
// ---cut---
type Locale = "en" | "ja";
type Titles = Val<"Titles", { [L in Locale]: Title | undefined }>;
```

Declare `Locale` as a union of literals, not as a Val. TypeScript drops the keys of a mapped type
over a Val such as `Val<"Locale", "en" | "ja">`.

A record cannot reference itself with `Rec`. Put the record in a Val's field, and reference that
Val:

```ts
import { Val, type Rec } from "valof";

// ---cut---
type Node = Val<"Node", { kids: Kids }>;
type Kids = Val.Record<"Kids", string, Rec<Node>>;
```

### Declare a record from a schema

`Val.Record.From` declares a record from the type a schema infers, so the key and value types are
written once:

```ts
import { type } from "arktype";
import { Val } from "valof";

const PricesSchema = type("Record<string, number>");
type Prices = Val.Record.From<"Prices", typeof PricesSchema.infer>;
const Prices = Val.Record.companion<Prices>().build();

Prices.fromEntries([["apple", 120]]); // Prices
```

`From` takes a record type with an index signature, such as `Record<string, number>`. It rejects a
type with listed keys, such as `{ apple: number }`, because an object schema does not check the
entries under keys it does not list. For listed keys, declare a Val.

To check data from outside with the same schema, add `.use(schema(PricesSchema))` as
[Schema libraries](#schema-libraries) shows. `Prices.fromEntries` then checks the entries, and
`Prices.fromRaw` takes a plain object. An ArkType schema that constrains the keys checks only the
entries whose keys match. To reject the other keys, add `"+": "reject"`:

```ts
import { type } from "arktype";

// ---cut---
const HeadersSchema = type({ "+": "reject", "[/^x-/]": "string" });
```

## Dates

`Date` and the `Temporal` types are classes, so a Val cannot hold them. Hold the time as a number,
such as milliseconds since the epoch, and convert it in a companion member:

```ts
import { Val } from "valof";

declare const Temporal: {
  Instant: { fromEpochMilliseconds(ms: number): { toLocaleString(): string } };
};
// ---cut---
export type UnixEpochMs = Val<"UnixEpochMs", number>;

export const UnixEpochMs = Val.companion<UnixEpochMs>()
  .impl(() => ({
    showLocal(d) {
      return Temporal.Instant.fromEpochMilliseconds(d).toLocaleString();
    },
  }))
  .build();
```

## Large integers

A payload may hold a `bigint`. `JSON.stringify` throws on `bigint`, so on a JSON route convert it to
a decimal string in the response body.

```ts
import { Val, type PayloadOf } from "valof";

declare const app: {
  get(path: string, handler: (c: { json(body: unknown): Response }) => Response): void;
};
declare const account: Account;
// ---cut---
type Account = Val<"Account", { owner: string; balanceWei: bigint }>;

type AccountJson = Omit<PayloadOf<Account>, "balanceWei"> & { balanceWei: string };

app.get("/account/:id", (c) => {
  const body: AccountJson = { ...Val.unwrap(account), balanceWei: String(account.balanceWei) };
  return c.json(body);
});
```

The receiver converts the string back with `BigInt()` before it seals the payload. RSC, Nuxt and
SvelteKit carry a `bigint` in page data without the conversion.
