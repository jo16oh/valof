# Records

A record is a branded, immutable map over a plain object, declared with `Val.Record`.

## Declare a record

```ts
import { Val } from "valof";

type Money = Val<"Money", { amount: number; currency: string }>;
const Money = Val.companion<Money>().build();
// ---cut---
type PriceTable = Val.Record<"PriceTable", { [name: string]: Money }>;
const PriceTable = Val.Record.companion<PriceTable>().build();

const table = PriceTable.fromEntries([["apple", Money.seal({ amount: 120, currency: "JPY" })]]);
table["apple"]; // Money | undefined
const priced = PriceTable.set(table, "fig", Money.seal({ amount: 300, currency: "JPY" }));
const figs = PriceTable.delete(priced, "apple");
PriceTable.keys(figs); // readonly string[]

// For a set, hold `true` under each key.
type Tags = Val.Record<"Tags", { [tag: string]: true }>;
const Tags = Val.Record.companion<Tags>().build();

const tags = Tags.fromEntries(["new", "sale"].map((tag) => [tag, true] as const));
Tags.has(tags, "new"); // true
const more = Tags.set(tags, "rare", true);
```

- Write the second type argument as an index signature, such as `{ [name: string]: Money }`. A
  `Record<string, Money>` fits too. Any type with an index signature fits, including a type inferred
  from a [schema](validation-libraries.md).
- `fromEntries` takes an iterable of entries, such as an array or a JS `Map`, not a plain object.
- An entry's value cannot be `undefined`. Leave the key out. A later entry replaces an earlier one
  with the same key.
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

## Validate in the seal

A seal registered with `.implSeal` receives the object the entries fold into. `fromEntries`, `set`
and `delete` all pass the resulting record to it:

```ts
import { Val } from "valof";

// ---cut---
type Cart = Val.Record<"Cart", { [sku: string]: number }>;
const Cart = Val.Record.companion<Cart>()
  .implSeal((items, sealed) => (Object.keys(items).length > 0 ? sealed() : undefined))
  .build();

const cart = Cart.fromEntries([["apple", 2]]); // { apple: 2 }
Cart.fromEntries([]); // undefined
if (cart) {
  Cart.delete(cart, "apple"); // undefined
}
```

## Parse and normalize entries

`fromEntries` takes entries of the record's own key and value types. To take data from outside, add
an [`.implAssoc`](custom-constructors.md#define-other-constructors-with-implassoc) member that
checks each entry and passes the entries to `fromEntries`. Where the key is a Val, seal each key
with that Val's companion:

```ts
import { Val } from "valof";

type Email = Val<"Email", string>;
const Email = Val.companion<Email>()
  .implSeal((text, sealed) => (text.includes("@") ? sealed() : undefined))
  .build();
// ---cut---
type Scores = Val.Record<"Scores", { [email: Email]: number }>;
const Scores = Val.Record.companion<Scores>()
  .implAssoc(({ fromEntries }) => ({
    parse: (input: Record<string, unknown>): Scores | undefined => {
      const entries: [Email, number][] = [];
      for (const [key, score] of Object.entries(input)) {
        const email = Email.seal(key);
        if (!email || typeof score !== "number") return undefined;
        entries.push([email, score]);
      }
      return fromEntries(entries);
    },
  }))
  .build();

Scores.parse({ "alice@example.com": 1 }); // { "alice@example.com": 1 }
Scores.parse({ alice: 1 }); // undefined
```

To normalize the entries, define an `.implAssoc` member that passes the normalized entries to
`fromEntries`, as in [Normalize before sealing](custom-constructors.md#normalize-before-sealing):

```ts
import { Val } from "valof";

// ---cut---
type HeaderName = `x-${string}`;
type Headers = Val.Record<"Headers", { [name: HeaderName]: string }>;
const Headers = Val.Record.companion<Headers>()
  .implAssoc(({ fromEntries }) => ({
    fromRawEntries: (entries: readonly (readonly [HeaderName, string])[]) =>
      fromEntries(entries.map(([key, value]) => [key, value.trim()] as const)),
  }))
  .build();

Headers.fromRawEntries([["x-id", " a1 "]]); // { "x-id": "a1" }
```

## Implement traits on a record

A record declares its [traits](traits.md) in the third type argument, and its companion implements
them as a Val's does:

```ts
import { Trait, Val, type Dyn, type Empty, type Self } from "valof";

type Countable = Trait<"Countable", Empty, { count: (self: Self) => number }>;
const Countable = Trait.companion<Countable>().build();

type Tags = Val.Record<"Tags", { [tag: string]: true }, Countable>;
const Tags = Val.Record.companion<Tags>()
  .implTrait(Countable, ({ keys }) => ({ count: (tags) => keys(tags).length }))
  .build();

type Note = Val<"Note", { text: string }, Countable>;
const Note = Val.companion<Note>()
  .implTrait(Countable, () => ({ count: (note) => note.text.length }))
  .build();

const counted: Dyn<Countable>[] = [
  Tags.dyn<Countable>(Tags.fromEntries([["new", true]])),
  Note.dyn<Countable>(Note.seal({ text: "hello" })),
];
counted.map((box) => box.count()); // [1, 5]
```

`dyn` [boxes a record](traits.md#hold-values-of-different-types-together) as it boxes a Val, so both
can be stored in one array.

- A record can declare only a trait that requires no fields, such as one whose shape is `Empty`. To
  implement a trait with fields, hold the record in a field of a Val that declares the trait.
- A trait that a record declares cannot have a member named `set`, `delete`, `has`, `keys`,
  `values`, `entries` or `fromEntries`, because the record's companion has its own.

## Keys and self-reference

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
type Kids = Val.Record<"Kids", { [name: string]: Rec<Node> }>;
```
