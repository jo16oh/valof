# Custom Constructors and Invariants

Without `.implSeal`, a companion's `seal` accepts every payload allowed by the type. When
construction has rules of its own, replace it with `.implSeal`. The companion's other constructors
pass their payloads to that seal, except [`.implCreate.noseal`](#bypass-the-seal-in-create) and the
[`fromRaw`](patterns.md#schema-libraries) that `schema` adds.

## Validate in the seal

Write the checks directly in the seal:

```ts
import { Val } from "valof";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
declare function ok<T>(value: T): Result<T>;
declare function err(message: string): Result<never>;
// ---cut---
type Age = Val<"Age", number>;

const Age = Val.companion<Age>()
  .implSeal((value, seal): Result<Age> =>
    value >= 0 && Number.isInteger(value)
      ? ok(seal(value))
      : err("age must be a non-negative integer"),
  )
  .build();
```

The custom seal receives the default seal as its second argument, and brands and copies the payload
through it.

`Age.seal.nocopy(value)` runs the same validation as `Age.seal`, but does not copy the payload
passed to the default `seal` inside the custom seal. It carries the caller contract described in
[Immutability](immutability.md#avoid-a-copy-with-nocopy).

Valof provides no `Result` type. Use one from a library such as
[byethrow](https://github.com/praha-inc/byethrow), or your own. Valof propagates the seal's return
type without inspecting it.

[`schema`](patterns.md#schema-libraries) registers a seal that checks the payload with a schema:

```ts
import { type } from "arktype";
import { schema, Val } from "valof";

const UserSchema = type({ name: "string", age: "number.integer >= 0" });
type User = Val<"User", typeof UserSchema.infer>;
const User = Val.companion<User>().use(schema(UserSchema)).build();

User.seal({ name: "alice", age: 20 }); // { value: { name: "alice", age: 20 } }
```

`schema` takes a schema from any library that implements
[Standard Schema](https://standardschema.dev). The schema runs on every `patch`, not just the first
`seal`.

A custom seal can take a wider input than the payload, and check it before calling the default seal:
`.implSeal((input: Record<string, unknown>, seal) => …)`.[^input]

## Generate fields with `create`

`create` builds a payload, then passes it to the seal:

```ts
import { Val, type SeedOf } from "valof";

type User = Val<"User", { id: string; name: string; email: string }>;
type Result<T> = { ok: true; value: T } | { ok: false; error: string };
declare function ok<T>(value: T): Result<T>;
declare function err(message: string): Result<never>;

type Fields = Omit<SeedOf<User>, "id">;
declare function check(user: SeedOf<User>): Result<User>;
declare const fields: Fields;
// ---cut---
const User = Val.companion<User>()
  .implSeal((user): Result<User> => check(user))
  .implCreate((fields: Fields) => ({ ...fields, id: crypto.randomUUID() }))
  .build();

User.create(fields); // Result<User>
```

`create.nocopy(...args)` reuses the registered create function and seal, but does not copy the
payload. It carries the same caller contract as `seal.nocopy`.

**A seal must not change the payload.** Both `create` and `patch` pass their payloads through your
seal. Sealing a value's own payload must return that value. **Generate an id or timestamp in
`create`, not in `seal`**.

## Bypass the seal in `create`

A `create` whose payload the seal always accepts never fails, but it still returns what the seal
returns. `.implCreate.noseal` bypasses the seal and returns the Val:

```ts
import { Val } from "valof";

declare const UUID: RegExp;
declare const input: string;
// ---cut---
type SessionId = Val<"SessionId", string>;

const SessionId = Val.companion<SessionId>()
  .implSeal((text, seal): SessionId | undefined => (UUID.test(text) ? seal(text) : undefined))
  .implCreate.noseal(() => crypto.randomUUID())
  .build();

SessionId.create(); // SessionId
SessionId.seal(input); // SessionId | undefined
```

`.implCreate.noseal` takes no arguments. A payload that depends on arguments should pass through the
seal to be checked. The function passed to `.noseal` must always return a payload that the seal
accepts. In production, `create` skips the custom seal. It still copies the payload, skipping
anything already inside a Val, as [`seal`](immutability.md#vals-are-immutable) does. In development,
it runs the seal and throws if the seal rejects or changes the payload.

## Define other constructors with `implAssoc`

[`.implAssoc`](adding-functions.md#add-functions-that-do-not-take-the-val) registers a function that
builds the Val from something else, such as a string or several other values:

```ts
import { Val } from "valof";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
declare function ok<T>(value: T): Result<T>;
declare function err(message: string): Result<never>;
declare const yens: readonly Yen[];
// ---cut---
type Yen = Val<"Yen", number>;

const Yen = Val.companion<Yen>()
  .implSeal((yen, seal): Result<Yen> =>
    Number.isSafeInteger(yen) && yen >= 0
      ? ok(seal(yen))
      : err("must be a non-negative safe integer"),
  )
  .implAssoc(({ seal }) => ({
    parse: (text: string): Result<Yen> =>
      /^¥\d+$/.test(text) ? seal(Number(text.slice(1))) : err("expected ¥ followed by digits"),
    sum: (yens: readonly Yen[]) => seal(yens.reduce((total, yen) => total + yen, 0)),
  }))
  .build();

Yen.parse("¥120"); // Ok(…)
Yen.parse("¥99999999999999999"); // Err("must be a non-negative safe integer")
Yen.sum(yens); // Result<Yen>
```

Keep an invariant in the seal, and let a member only convert its input into a payload. `parse`
checks the string's format, and the seal checks the amount. A check written in a member does not run
when another path builds the value, such as `patch` on an object payload.

## Normalize before sealing

A seal checks and brands a payload, and does not change it. Normalizing builds a different payload,
so normalize before you call the seal. We recommend an `.implAssoc` member for this, with a name
such as `fromText`. Let the seal reject a payload that is not normalized:[^revalidate]

```ts
import { Val } from "valof";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
declare function ok<T>(value: T): Result<T>;
declare function err(message: string): Result<never>;
// ---cut---
type Email = Val<"Email", string>;

const normalize = (text: string) => text.trim().toLowerCase();

const Email = Val.companion<Email>()
  .implSeal((value, seal): Result<Email> =>
    value === normalize(value) ? ok(seal(value)) : err("email must be trimmed and lowercase"),
  )
  .implAssoc(({ seal }) => ({
    fromText: (text: string): Result<Email> => seal(normalize(text)),
  }))
  .build();

Email.fromText(" Alice@Example.com "); // Ok("alice@example.com")
Email.seal(" Alice@Example.com "); // Err("email must be trimmed and lowercase")
```

Equivalent inputs then give the same payload, so structural [`equals`](utilities.md#equals) matches
what equality means in your domain.

valof-lint's [`no-changed-payload-in-seal`](linting.md#rules) reports a seal that changes its
payload. It also reports `seal(normalize(value))`, because it cannot tell whether `normalize`
changes the value. If a function you call never changes the value, hold its result in a `const` and
pass the `const` to `seal`.

With a schema that normalizes, [`schema`](patterns.md#schema-libraries) adds such a member, named
`fromRaw`. It does not pass the output to the seal.

## Restrict the companion with options

`.option` restricts what the companion offers callers. It takes an option as its type argument, or
several joined with `|`.

`create` can generate an id. `Private<"seal">` removes `seal` from the companion, so a caller cannot
pass it an id of their own. On a type with a [schema](patterns.md#schema-libraries), `fromRaw`
accepts an id too, so remove both with `Private<"seal" | "fromRaw">`. `Unpatchable` makes keys
read-only in the draft that `patch` passes to its callback, so an id keeps the value `create`
generated:

```ts
// @errors: 2339 2540
import { Val, type Private, type Unpatchable } from "valof";

declare const user: User;
// ---cut---
type User = Val<"User", { id: string; name: string }>;

const User = Val.companion<User>()
  .option<Private<"seal"> | Unpatchable<"id">>()
  .implCreate((name: string) => ({ id: crypto.randomUUID(), name }))
  .build();

User.create("sue"); // User
User.seal({ id: "forged", name: "sue" }); // type error
User.patch(user, (u) => {
  u.name = "sue"; // OK
  u.id = "forged"; // type error
});
```

`Private<"create">` removes `create` from the companion. Use it when callers should build the type
through `seal` or other functions, not `create`. It protects no field, because callers can still
pass every field to `seal`.

`.option` can be written anywhere in the chain, any number of times. The function passed to `.impl`,
[`.implTrait`](traits.md#implement-it-on-a-val) and `.implAssoc` receives `seal` and `create` even
where `Private` removes them, so the companion's own members can build the type. In a member,
`patch` rejects the `Unpatchable` keys only where `.option` is written before the step that adds the
member, so write `Unpatchable` before the members.

## Parse, don't validate

`.implSeal`, `.implCreate` and `.implAssoc` work together to separate decoding from sealing.

A validator checks its input but returns no more precise value:

```ts
declare function isValidInterval(text: string): boolean;
declare const input: string;
// ---cut---
const valid = isValidInterval(input); // boolean; input is still a string
```

The type records nothing that the validator learned. Each consumer must trust that the check ran or
repeat it. This spreads validation through processing code, an anti-pattern called shotgun parsing.

A parser instead turns less precise input into more precise output, or returns a failure. Parsing a
wire format into a Val takes two steps:

1. **Decode** the wire format into the payload's shape: `"1..10"` into `{ min: 1, max: 10 }`. An
   `.implAssoc` member does this.
2. **Seal** the payload into the Val: check the invariants and brand. Only the seal does this,
   because `create`, `patch` and the `.implAssoc` members pass their payloads to it.

`Interval.parse` takes both steps, and `create` and `patch` pass their payloads to the same seal:

```ts
import { Val } from "valof";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
declare function ok<T>(value: T): Result<T>;
declare function err(message: string): Result<never>;
declare const interval: Interval;
// ---cut---
type Interval = Val<"Interval", { min: number; max: number }>;

const Interval = Val.companion<Interval>()
  .implSeal((interval, seal): Result<Interval> =>
    interval.min <= interval.max ? ok(seal(interval)) : err("min must not exceed max"),
  )
  .implCreate((size: number) => ({ min: 0, max: size }))
  .implAssoc(({ seal }) => ({
    parse: (text: string): Result<Interval> => {
      const match = /^(\d+)\.\.(\d+)$/.exec(text);
      return match
        ? seal({ min: Number(match[1]), max: Number(match[2]) })
        : err("expected min..max");
    },
  }))
  .build();

Interval.parse("1..10"); // Ok(…)
Interval.parse("1-10"); // Err("expected min..max")
Interval.parse("10..1"); // Err("min must not exceed max")
Interval.create(5); // Ok(…)
Interval.patch(interval, (i) => {
  i.max = -1;
}); // Err("min must not exceed max")
```

Once a value has been successfully sealed as an `Interval`, its type guarantees that it is validated
wherever it is passed, so downstream code does not need to check it again. The seals on this page
put
[**“parse, don't validate”**](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/)
into practice. They return a validated Val instead of returning facts about the input. Parsing
includes validation, but preserves its result in a more precise type. In Takuto Wada's words,
[parse, don't **(just)** validate](https://speakerdeck.com/twada/growing-reliable-code-php-conference-fukuoka-2025?slide=101).
The `Interval` type can now represent only valid intervals.

[^input]:
    Type the parameter `Record<string, unknown>`, so each value read from it is `unknown` until the
    seal checks it. It cannot be `unknown`, because a seal takes the payload, not a wire format. Nor
    can it be `object`, because `Object.entries` and `Object.values` type each of its values as
    `any`.

[^revalidate]:
    When a member you write also validates the payload, as one that runs a schema does, the seal
    validates it a second time. To validate it once, the member can brand it with
    [`Val.of`](utilities.md#valof) or `Val.of.nocopy`, which skip the seal's checks, so you must
    ensure that the payload passes all of them. `Val.of.nocopy` also skips the copy, so you must
    also ensure that nothing else mutates the payload or anything inside it (see
    [Avoid a copy with `.nocopy`](immutability.md#avoid-a-copy-with-nocopy)).
