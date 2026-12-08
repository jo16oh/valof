# Allowed Types

Only these can be a payload:

| Type                 | Allowed                         |
| -------------------- | ------------------------------- |
| `string`             | anywhere                        |
| `number`             | anywhere                        |
| `boolean`            | anywhere                        |
| `bigint`             | anywhere                        |
| `null`               | in a field or an element        |
| `undefined`          | in a field                      |
| `allowed[]`          | anywhere                        |
| `[allowed, allowed]` | anywhere, as a tuple            |
| `{ k: allowed }`     | anywhere, with every key listed |
| a Val                | in a field or an element        |

A record keyed by any string, such as `Record<string, Money>`, is not a payload. Declare a
[`Val.Record`](patterns.md#map--set) for it.

Since [`equals`](utilities.md#equals) compares structurally, a field has these limits:

- A field holding a Val may be a union only with `null` or `undefined`, as `User | null`.
- A field cannot hold an [`Impl`](traits.md#implement-it-on-a-val).

In a field typed `Dollar | Yen`, `equals` would find a `Dollar` of 1 equal to a `Yen` of 1. Declare
an [enum](enums.md) of those types instead of their union. Its tag distinguishes the variants. An
`Impl` field has the same problem, since any Val implementing its trait fits it.

In a field that holds no Val, a union may combine `null`, primitives and arrays, or `null`,
primitives and one object type, as `string[] | null`, `string | string[]` or `string[] | number[]`.
A union of two object types, or of an array and an object type, is rejected.

- **Every key is required.** Type a field that may hold nothing as `T | undefined` or `T | null`, so
  the key stays present on the value.
- **Defaulting `undefined` fields.** Where a payload has many `T | undefined` fields that callers
  usually pass as `undefined`, a [`create`](custom-constructors.md#generate-fields-with-create) can
  set those fields so callers pass only the other fields.
- **No `undefined` in arrays.** An array element cannot be `undefined`, since `JSON.stringify`
  writes it as `null` without an error.
- **Fixed-length tuples.** A tuple keeps its positions and its length. For a tuple whose last
  elements may be missing, declare a union of tuples, as
  `[number, number] | [number, number, number]`.

```ts
// @errors: 2344
import { Val } from "valof";

// ---cut---
type Profile = Val<"Profile", { name: string; bio: string | undefined }>; // ✓
type Draft = Val<"Draft", { name: string; bio?: string }>; // a key cannot be optional
```

A payload cannot contain a type parameter, and a Val's brand cannot be one.

To declare several Vals with the same payload, share it with `Payload`:

```ts
import { Val, type Payload } from "valof";

type Contact = Payload<{ name: string; email: string }>;
type Customer = Val<"Customer", Contact>;
type Supplier = Val<"Supplier", Contact>;
```

## Write the payload plain

`Val` makes the payload deeply readonly on its own, so `readonly` in the definition changes nothing
about the value. Writing it makes [`Val.unwrap`](utilities.md#valunwrap) return a readonly payload,
which is what `unwrap` exists to avoid.

```ts
import { Val } from "valof";

declare const post: Post;
// ---cut---
type Post = Val<"Post", { tags: string[] }>; // not `readonly string[]`

post.tags; // still readonly string[]
Val.unwrap(post).tags.sort(); // ✓ returns a mutable `string[]`
```

## Classes and functions

Neither a class instance nor a function can be a payload. `Date`, the `Temporal` types, `Map` and
`Set` are all classes. See [Dates](patterns.md#dates) and [Map / Set](patterns.md#map--set) instead.

Because TypeScript is structurally typed, the type checker cannot reject every class. `seal` accepts
an instance of any class whose fields match the payload, and a payload type can name a class with no
methods as a field's type. The copy that `seal` and `patch` make would drop a getter, and the types
do not show which classes have one, so sealing any class instance throws in
[development](installation.md#development-and-production).

## A type that references itself

A tree holds trees. Write the self-reference as `Rec<Tree>`.

```ts
import { Val, type Rec } from "valof";

// ---cut---
type Tree = Val<"Tree", { value: number; children: Rec<Tree>[] }>;
const Tree = Val.companion<Tree>().build();

const leaf = Tree.seal({ value: 1, children: [] });
const root = Tree.seal({ value: 2, children: [leaf] });

root.children[0]; // Tree
```

`Rec` is erased. The value holds a `Tree`, and the constructor takes one. It exists for the
declaration alone.

Without it, the declaration is a type error.

```ts
// @errors: 2615
import { Val } from "valof";

// ---cut---
type Tree = Val<"Tree", { value: number; children: Tree[] }>;
```
