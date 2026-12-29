import { join } from "node:path";

import { Result as R } from "@praha/byethrow";
import { beforeAll, expect, test } from "vite-plus/test";

import { inProject } from "../integration-tests/resolver/project.ts";
import { Parser } from "../parse/parser.ts";
import { FilePath } from "../shared/files.ts";
import { ScanCache } from "./cache.ts";
import { Modules } from "./modules.ts";
import { Resolver } from "./resolver.ts";

const RESOLVER = R.unwrap(await Resolver.load());
let parser: Parser;

beforeAll(async () => {
  parser = R.unwrap(await Parser.load());
});

/** How many times any cache has asked for the parser, across the tests. */
let loads = 0;

/** The scans `cache` returns for `files`, counting in {@link loads} each time it asks for the parser. */
async function scanned(
  cache: ScanCache,
  files: readonly (readonly [FilePath, string])[],
  modules: Modules,
) {
  return R.unwrap(
    await cache.scan(
      async () => {
        loads++;
        return R.succeed(parser);
      },
      files,
      modules,
    ),
  );
}

/** The files of a project, all on disk, where the resolver looks. */
type Files = { a: FilePath; b: FilePath; c: FilePath; d: FilePath };

function inFiles(act: (files: Files) => Promise<void>): Promise<void> {
  const files = { "a.ts": "", "b.ts": "", "c.ts": "", "d.ts": "" };
  return inProject({ files }, (dir) => {
    const at = (name: string): FilePath => FilePath.seal(join(dir, name));
    return act({ a: at("a.ts"), b: at("b.ts"), c: at("c.ts"), d: at("d.ts") });
  });
}

// `a` imports `./c`, which resolves to `c.ts` only while the run includes `c.ts`.
function sources({ a, b }: Files, text = 'import { x } from "./c";\n'): [FilePath, string][] {
  return [
    [a, text],
    [b, "export {};\n"],
  ];
}

test("walks a file again when its text changes, and keeps the others", async () => {
  await inFiles(async (files) => {
    const cache = new ScanCache();
    const modules = new Modules([files.a, files.b], RESOLVER);
    const [first, other] = await scanned(cache, sources(files), modules);
    const [same, untouched] = await scanned(cache, sources(files), modules);
    expect(same).toBe(first);
    expect(untouched).toBe(other);

    const changedText = sources(files, 'import { y } from "./c";\n');
    const [changed, still] = await scanned(cache, changedText, modules);
    expect(changed).not.toBe(first);
    expect(Object.keys(changed?.imported ?? {})).toEqual(["y"]);
    expect(still).toBe(other);
  });
});

test.each([
  ["an import", 'import { y } from "./b";\nimport { x } from "./c";\n'],
  ["a re-export", 'export { x } from "./c";\n'],
])("walks a file again when the files in the run change what %s resolves to", async (_, text) => {
  await inFiles(async (files) => {
    const { a, b, c } = files;
    const cache = new ScanCache();
    const run = sources(files, text);
    const [before, other] = await scanned(cache, run, new Modules([a, b], RESOLVER));
    const [after, untouched] = await scanned(cache, run, new Modules([a, b, c], RESOLVER));
    expect(after).not.toBe(before);
    expect(after?.resolved["./c"]).toBe(c);
    expect(untouched).toBe(other);
  });
});

test("keeps every scan when a file no import resolves to joins the run", async () => {
  await inFiles(async (files) => {
    const { a, b, d } = files;
    const cache = new ScanCache();
    const [first, other] = await scanned(cache, sources(files), new Modules([a, b], RESOLVER));
    const joined = new Modules([a, b, d], RESOLVER);
    const [same, untouched] = await scanned(cache, sources(files), joined);
    expect(same).toBe(first);
    expect(untouched).toBe(other);
  });
});

test("loads the parser only when a file has to be walked", async () => {
  await inFiles(async (files) => {
    const cache = new ScanCache();
    const before = loads;
    await scanned(cache, sources(files), new Modules([files.a, files.b], RESOLVER));
    expect(loads).toBe(before + 1);
    await scanned(cache, sources(files), new Modules([files.a, files.b], RESOLVER));
    expect(loads).toBe(before + 1);
  });
});
