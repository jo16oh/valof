import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Self, Trait } from "../../index.ts";
import type { Collection } from "../../val.ts";
import type { Fits } from "./verdict.ts";

type Named = Trait<"Named", { name: string; nick: string }, { greet: (self: Self) => string }>;
type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;

describe("Fits", () => {
  test("names the redeclared field alone, not the others of the payload or the trait", () => {
    expectTypeOf<
      Fits<{ id: string; name: string }, Named>
    >().toEqualTypeOf<"a payload cannot redeclare the trait's field `name`; the trait already adds it">();
  });

  test("reports a union of traits", () => {
    expectTypeOf<
      Fits<{ id: string }, Named | Weighed>
    >().toEqualTypeOf<"declare several traits with `&`, not `|`">();
  });

  test("names each of a record's own members that the traits take", () => {
    type Lookup = Trait<
      "Lookup",
      Record<never, never>,
      {
        has: (self: Self) => boolean;
        set: (self: Self) => string;
        delete: (self: Self) => string;
        find: (self: Self) => string;
      }
    >;
    type Bag = Trait<
      "Bag",
      Record<never, never>,
      {
        keys: (self: Self) => string;
        values: (self: Self) => string;
        entries: (self: Self) => string;
        fromEntries: (self: Self) => string;
      }
    >;
    expectTypeOf<Fits<Collection, Lookup & Bag>>().toEqualTypeOf<
      | "a record's companion has its own `has`; rename the trait's member"
      | "a record's companion has its own `set`; rename the trait's member"
      | "a record's companion has its own `delete`; rename the trait's member"
      | "a record's companion has its own `keys`; rename the trait's member"
      | "a record's companion has its own `values`; rename the trait's member"
      | "a record's companion has its own `entries`; rename the trait's member"
      | "a record's companion has its own `fromEntries`; rename the trait's member"
    >();
  });
});
