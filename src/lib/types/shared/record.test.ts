import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Invalid } from "../../val.ts";
import type { CheckedRecord } from "./record.ts";

describe("CheckedRecord", () => {
  test("names the fault where the keys are listed", () => {
    expectTypeOf<CheckedRecord<{ s: number; l: number }>>().toEqualTypeOf<
      Invalid<"a record type needs an index signature with string keys, as in `{ [key: string]: V }`; for listed keys, declare a Val">
    >();
  });

  test("names the fault where the record type is a union", () => {
    expectTypeOf<CheckedRecord<Record<string, number> | Record<string, string>>>().toEqualTypeOf<
      Invalid<"a record is declared from one record type, not a union">
    >();
  });
});
