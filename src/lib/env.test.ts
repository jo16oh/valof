import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

import { build, createServer, type Rolldown } from "vite-plus";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

const LIB = new URL(".", import.meta.url).pathname;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** Reads `development` from `env.ts` as Node runs it. */
async function importDevelopment(): Promise<boolean> {
  vi.resetModules();
  return (await import("./env.ts")).development;
}

/** Runs the script, which ends in the value to read, where there is no `process`, as in a browser. */
function runWithoutProcess(script: string): unknown {
  return runInNewContext(script, {});
}

/** The source of `env.ts` with its types erased and no bundler in front of it. */
async function rawSource(): Promise<string> {
  const { stripTypeScriptTypes } = await import("node:module");
  return stripTypeScriptTypes(await readFile(`${LIB}env.ts`, "utf8"));
}

describe("development in Node", () => {
  test("is on while NODE_ENV is unset", async () => {
    vi.stubEnv("NODE_ENV", undefined);
    expect(await importDevelopment()).toBe(true);
  });

  test.each(["development", "test"])("is on while NODE_ENV is %s", async (mode) => {
    vi.stubEnv("NODE_ENV", mode);
    expect(await importDevelopment()).toBe(true);
  });

  test("is off while NODE_ENV is production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(await importDevelopment()).toBe(false);
  });
});

describe("development where a bundler replaces NODE_ENV and there is no process", () => {
  test("is on under the Vite dev server", async () => {
    const server = await createServer({
      root: LIB,
      configFile: false,
      logLevel: "silent",
      appType: "custom",
      // `strict` is off so a checkout under `.git/` (a worktree) still loads.
      server: { middlewareMode: true, ws: false, fs: { strict: false } },
    });
    try {
      const served = await server.transformRequest("/env.ts");
      const script = served!.code
        .replace("export const development", "const development")
        .concat("\ndevelopment");
      expect(runWithoutProcess(script)).toBe(true);
    } finally {
      await server.close();
    }
  });

  test.each([
    ["production", false],
    ["development", true],
  ] as const)("is %s in a build that defines NODE_ENV", async (mode, expected) => {
    const output = await build({
      root: LIB,
      configFile: false,
      logLevel: "silent",
      define: { "process.env.NODE_ENV": JSON.stringify(mode) },
      build: {
        write: false,
        minify: true,
        lib: { entry: `${LIB}env.ts`, formats: ["iife"], name: "env" },
      },
    });
    const bundle = (Array.isArray(output) ? output[0] : output) as Rolldown.RolldownOutput;
    const [chunk] = bundle.output;
    expect(runWithoutProcess(`${(chunk as { code: string }).code}\nenv.development`)).toBe(
      expected,
    );
  });
});

describe("development where there is no process and no define", () => {
  test("throws at import, so the checks are never silently off", async () => {
    const script = (await rawSource())
      .replace("export const development", "const development")
      .concat("\ndevelopment");
    expect(() => runWithoutProcess(script)).toThrow("process is not defined");
  });
});
