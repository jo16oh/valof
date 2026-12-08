import { Result as R } from "@praha/byethrow";
import { expect, test, vi } from "vite-plus/test";

import { CompatCheck, CompatReport, LineResult, redirectImports } from "./index.ts";

const pinned = vi.hoisted(() => ({ missing: false }));
vi.mock(import("../../../pin-valof/index.ts"), async (original) => {
  const { MissingPinError } = await original();
  return {
    MissingPinError,
    pinned: async () =>
      pinned.missing
        ? R.fail(new MissingPinError())
        : R.succeed("8d32b2ae3ab76618b3c577cc19b25da177c4242f"),
    matches: async () => false,
  };
});

// Records each write instead of making it, so a check that reaches `dist` shows here.
const writes = vi.hoisted((): string[] => []);
vi.mock(import("node:fs/promises"), async (original) => {
  const record =
    (name: string) =>
    async (...args: unknown[]) => {
      writes.push(`${name} ${String(args[0])}`);
    };
  return {
    ...(await original()),
    rm: record("rm"),
    mkdir: record("mkdir"),
    cp: record("cp"),
    copyFile: record("copyFile"),
    writeFile: record("writeFile"),
  } as typeof import("node:fs/promises");
});

test("a release fails on a pin that builds a different dist, before it copies dist", async () => {
  const result = await CompatCheck.run(CompatCheck.create({ release: true, lines: [] }));
  expect(R.isFailure(result) && result.error.message).toBe(
    "valof 8d32b2a builds a different dist; run `vp run pin-valof origin/main`",
  );
  expect(writes).toEqual([]);
});

test("fails on a `package.json` with no pin, before it copies dist", async () => {
  pinned.missing = true;
  const result = await CompatCheck.run(CompatCheck.create({ release: false, lines: [] }));
  pinned.missing = false;
  expect(R.isFailure(result) && result.error.message).toBe(
    'package.json has no "valof-pinned-for-scripts-commit"',
  );
  expect(writes).toEqual([]);
});

const PIN = "8d32b2ae3ab76618b3c577cc19b25da177c4242f";
const PASSING = LineResult.seal({ version: "5.9.3", failures: [] });
const FAILING = LineResult.seal({ version: "6.0.3", failures: ["    the declaration changes x"] });

test("fails on a TypeScript line with a failure, naming its version", () => {
  const report = CompatReport.seal({
    blocks: 1,
    fixtures: 1,
    pin: PIN,
    scripts: 1,
    lines: [PASSING, FAILING],
  });
  expect(CompatReport.passed(report)).toBe(false);
  expect(CompatReport.render(report).split("\n")).toContain(
    "the declarations do not typecheck, or change a type, on 6.0.3",
  );
  expect(
    CompatReport.passed(
      CompatReport.seal({ blocks: 1, fixtures: 1, pin: PIN, scripts: 1, lines: [PASSING] }),
    ),
  ).toBe(true);
});

test("says whether it checked the scripts, or skipped them on a pin that builds another dist", () => {
  const report = (scripts?: number) =>
    CompatReport.render(
      CompatReport.seal({
        blocks: 68,
        fixtures: 2,
        pin: PIN,
        scripts,
        lines: [FAILING],
      }),
    );
  expect(report(3).split("\n").slice(0, 4)).toEqual([
    "  68 blocks from the book, 2 fixtures",
    "  3 scripts on valof 8d32b2a",
    "  typescript@6.0.3  fail",
    "    the declaration changes x",
  ]);
  expect(report()).toContain("  scripts skipped: valof 8d32b2a builds a different dist");
});

test("points a copied script's imports that leave `scripts/` back at the original files", () => {
  const code = [
    'import { output } from "../../../shared/repository.ts";',
    'import { flow, pipe } from "../../../../src/shared/pipe/index.ts";',
  ].join("\n");
  expect(redirectImports(code, "check-dist/check/size/suite.ts").split("\n")).toEqual([
    'import { output } from "../../../shared/repository.ts";',
    'import { flow, pipe } from "../../../../../../../src/shared/pipe/index.ts";',
  ]);
});
