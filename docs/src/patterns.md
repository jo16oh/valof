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
to the seal, so the schema also runs on the subtrees the patch did not touch. If the schema rebuilds
them and the seal keeps the rebuilt ones, a dependency array detects a change where nothing changed.

**We recommend [ArkType](https://arktype.io) or [Typia](https://typia.io).** One call returns either
the input as is or the errors. With their build steps, their bundles are among the smallest here,
and no other library validates faster:

| library              | call that keeps the input   | bundle   | validation | build step                                       |
| -------------------- | --------------------------- | -------- | ---------- | ------------------------------------------------ |
| ArkType              | `schema(input)`             | 129.5 kB | 0.05 µs    | none                                             |
| ArkType, precompiled | `schema(input)`             | 2.0 kB   | 0.05 µs    | [`@ark/aot`](https://arktype.io/docs/precompile) |
| Typia                | `validate(input)`           | 1.8 kB   | 0.1 µs     | [`ttsc`](https://typia.io/docs/setup/)           |
| TypeBox, `Compile`   | `schema.Check(input)`       | 42.2 kB  | 0.1 µs     | none                                             |
| Valibot              | `v.is(schema, input)`       | 2.0 kB   | 1.0 µs     | none                                             |
| Zod                  | `schema.validate(input)`    | 26.4 kB  | 0.5 µs     | none                                             |
| Zod, `z.compile`     | `schema.validate(input)`    | 33.9 kB  | 0.1 µs     | none                                             |
| Zod Mini             | `z.validate(schema, input)` | 7.0 kB   | 1.9 µs     | none                                             |
| Effect Schema        | `Schema.is(schema)(input)`  | 27.9 kB  | 1.2 µs     | none                                             |

The bundle holds the library and one schema, minified and gzipped. The validation time is for the
same schema, which has eight fields, with a nested object and an array of ten objects, on
Node.js 26. The versions measured are ArkType 3.0.11, Typia 15.7.0, TypeBox 1.4.12, Valibot 1.6.0,
Zod 4.6.7 and Effect 4.2.1.

- **ArkType** works without a build step. Its definitions read like TypeScript types. Add the
  precompiler where the bundle size matters.
- **Typia** generates the validator from a TypeScript type, so there is no schema to write. Code
  that uses it compiles only with `ttsc`, not `tsc`, and needs TypeScript 7.1 or later.
- With **TypeBox, Valibot, Zod and Effect Schema**, the call in the table returns only a boolean and
  does not apply the schema's transforms. When it returns `false`, get the errors from a second
  call, such as Zod's `safeParse`.

With ArkType, derive the payload type from a schema, and build the seal from the same schema with a
helper. ArkType returns the input itself, so `output` below is the input:

```ts
import { type } from "arktype";
import { Val } from "valof";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
declare function ok<T>(value: T): Result<T>;
declare function err(message: string): Result<never>;
// ---cut---
function bySchema<T>(schema: (input: unknown) => T | type.errors) {
  return <V>(input: Record<string, unknown>, seal: (payload: T) => V): Result<V> => {
    const output = schema(input);
    return output instanceof type.errors ? err(output.summary) : ok(seal(output));
  };
}

const UserSchema = type({ name: "string", age: "number.integer >= 0" });

type User = Val<"User", typeof UserSchema.infer>;
const User = Val.companion<User>().implSeal(bySchema(UserSchema)).build();

User.seal({ name: "alice", age: 20 }); // Ok(…)
User.seal({ name: "alice", age: -1 }); // Err("age must be non-negative")
```

- A payload cannot have an optional key. Write `age: "number | undefined"`, not `"age?": "number"`.
- ArkType keeps an undeclared key, as the default seal does. Add `"+": "reject"` to each object in
  the schema to reject it.
- A transform such as `string.trim`, or `"+": "delete"`, makes ArkType rebuild the object that holds
  it and that object's parents. `patch` then does not keep them by reference.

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

A record cannot reference itself with `Rec`. Put the record in a Val's field, and reference that
Val:

```ts
import { Val, type Rec } from "valof";

// ---cut---
type Node = Val<"Node", { kids: Kids }>;
type Kids = Val.Record<"Kids", string, Rec<Node>>;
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
