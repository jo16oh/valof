# Other Functions

## `equals`

`equals` compares two Vals of the same type structurally and deeply:

```ts
import { equals, Val } from "valof";

type User = Val<"User", { id: string; profile: { name: string } }>;
const User = Val.companion<User>().build();

const a = User.seal({ id: "a", profile: { name: "alice" } });
const b = User.seal({ id: "a", profile: { name: "alice" } });

a === b; // false
equals(a, b); // true
```

The comparison:

- compares array elements in order
- is independent of object key order
- ignores keys whose value is `undefined` (`{ a: undefined }` equals `{}`)
- treats `NaN` as equal to `NaN`, and `-0` as equal to `0`

The two arguments must be Vals of the same type.

`equals` always compares the stored structure. When different inputs mean the same value, normalize
them in a [`from*` member](custom-constructors.md#normalize-in-a-from-member). When the comparison
means something other than value equality, give it a name in the companion.

## `Val.of`

`Val.of` brands a payload with the type given as its type argument.

```ts
import { Val } from "valof";

type User = Val<"User", { id: string; name: string }>;
// ---cut---
Val.of<User>({ id: "a", name: "alice" });
```

If the type has a companion, use its `seal` instead. **`Val.of` is an escape hatch that skips the
seal's checks.** [Linting](linting.md) reports misuse of it, such as calling `Val.of` on a type that
has a companion or omitting the type argument.

## `Val.unwrap`

`Val.unwrap` returns a plain, mutable deep copy of the payload, for code that does not know about
`readonly`. It strips the brand at every depth.

```ts
// @errors: 2339
import { Val } from "valof";

type Post = Val<"Post", { title: string; tags: string[] }>;
const Post = Val.companion<Post>().build();
// ---cut---
const post = Post.seal({ title: "t", tags: ["a"] });

post.tags.sort(); // ✗ readonly string[] has no sort
Val.unwrap(post).tags.sort(); // ✓
```

It returns the payload as the type declares it, so a `readonly` written there survives the unwrap.
Write the payload plain. See [Allowed Types](allowed-types.md#write-the-payload-plain).
