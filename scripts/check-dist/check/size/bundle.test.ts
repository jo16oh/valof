import { expect, test } from "vite-plus/test";

import { Imports } from "./bundle.ts";

test("merges the names under each module, keeping one of each, and adds the other modules", () => {
  const base = Imports.fromEntries([
    ["./dist/index.js", ["Val.companion", "equals"]],
    ["./base.js", ["y"]],
  ]);
  const added = Imports.fromEntries([
    ["./dist/index.js", ["Val.companion", "Enum.companion"]],
    ["./other.js", ["x"]],
  ]);

  expect(Imports.merge(base, added)).toEqual({
    "./dist/index.js": ["Val.companion", "equals", "Enum.companion"],
    "./base.js": ["y"],
    "./other.js": ["x"],
  });
});
