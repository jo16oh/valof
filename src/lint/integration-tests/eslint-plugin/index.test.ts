import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { build, type UserConfig } from "vite-plus/pack";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

import config from "../../../../vite.config.ts";
import plugin from "../../eslint-plugin/index.ts";
import { KINDS } from "../../rules/index.ts";
import { inProject, json, misuse, reExport, USER, write } from "../resolver/project.ts";
import { keeping } from "../support.ts";

// The rules are called here with a context holding only what they read. `src/lint/integration-tests/hosts` runs
// them in ESLint and oxlint.

type Where = { line: number; column: number };

/** A fixture by its name, or a file elsewhere by its absolute path. */
function at(name: string): string {
  return isAbsolute(name) ? name : fileURLToPath(new URL(`fixtures/${name}`, import.meta.url));
}
const PROJECT = at("*.ts");

function context(
  name: string,
  text?: string,
  reports: string[] = [],
  read: string | string[] = PROJECT,
) {
  return {
    filename: at(name),
    settings: { valof: { project: read } },
    sourceCode: { text: text ?? readFileSync(at(name), "utf8") },
    report: ({ loc, message }: { loc: { start: Where; end: Where }; message: string }) =>
      void reports.push(`${loc.start.line}:${loc.start.column}-${loc.end.column}  ${message}`),
  };
}

/** Every rule over one file, as a host runs them. */
function run(name: string, text?: string, read?: string | string[]): string[] {
  const reports: string[] = [];
  const one = context(name, text, reports, read);
  for (const rule of Object.values(plugin.rules)) rule.create(one).Program();
  return reports;
}

/** The same in a host process of its own, started in `cwd`. */
function host(cwd: string, name: string, env = process.env) {
  const script = fileURLToPath(new URL("host.ts", import.meta.url));
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, name], {
    cwd,
    env,
    encoding: "utf8",
    // A host that never exits is a failure, not a run that never ends.
    timeout: 10_000,
  });
  return { status, stdout, stderr };
}

test("reports on the file it was called for, having read the whole project", () => {
  expect(run("money.ts")).toEqual(["6:2-8  Money.format is never read"]);
});

test("takes a list for the project, and leaves out what one entry excludes, however each is spelled", () => {
  const finding = "6:2-8  Money.format is never read";
  const spelled = (path: string): string => relative(process.cwd(), path);
  // `reader/show.ts` reads the member, so the finding goes only when the list keeps that file.
  expect(run("money.ts", undefined, [PROJECT, at("reader/*.ts")])).toEqual([]);
  expect(
    run("money.ts", undefined, [PROJECT, spelled(at("reader/*.ts")), `!${at("reader/show.ts")}`]),
  ).toEqual([finding]);
  expect(
    run("money.ts", undefined, [PROJECT, at("reader/*.ts"), `!${spelled(at("reader/show.ts"))}`]),
  ).toEqual([finding]);
});

test("shares one answer among the rules of a file, and asks again once the call stack empties", async () => {
  const dir = mkdtempSync(join(tmpdir(), "valof-plugin-"));
  try {
    cpSync(at("money.ts"), join(dir, "money.ts"));
    writeFileSync(
      join(dir, "show.ts"),
      readFileSync(at("reader/show.ts"), "utf8").replace("../money.ts", "./money.ts"),
    );
    const lint = (): string[] => run(join(dir, "money.ts"), undefined, join(dir, "*.ts"));

    // The finding comes back only from a new run, so an emptied answer cannot pass for one.
    expect(lint()).toEqual([]);
    writeFileSync(join(dir, "show.ts"), "export {};\n");
    // A second rule of the same file gets the same answer, though show.ts changed on disk, because
    // the host runs a file's rules before the call stack empties.
    expect(lint()).toEqual([]);
    await Promise.resolve();
    expect(lint()).toEqual(["6:2-8  Money.format is never read"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("keeps linting a project a file is deleted from or added to", async () => {
  const dir = mkdtempSync(join(tmpdir(), "valof-plugin-"));
  try {
    cpSync(at("money.ts"), join(dir, "money.ts"));
    const reader = readFileSync(at("reader/show.ts"), "utf8").replace("../money.ts", "./money.ts");
    writeFileSync(join(dir, "show.ts"), reader);
    const lint = (): string[] => run(join(dir, "money.ts"), undefined, join(dir, "*.ts"));

    expect(lint()).toEqual([]);
    rmSync(join(dir, "show.ts"));
    await Promise.resolve();
    expect(lint()).toEqual(["6:2-8  Money.format is never read"]);
    writeFileSync(join(dir, "other.ts"), reader);
    await Promise.resolve();
    expect(lint()).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const PATHS = { compilerOptions: { paths: { "~model": ["./src/index.ts"] } } };

// `~model` leads nowhere until the change. No file of the project changes, so only the configuration
// file can tell the plugin that its last answer is stale.
test.each([
  {
    change: "a tsconfig is edited",
    before: { "tsconfig.json": "{}" },
    after: { "tsconfig.json": json(PATHS) },
  },
  { change: "a tsconfig is added", before: {}, after: { "tsconfig.json": json(PATHS) } },
  { change: "a jsconfig is added", before: {}, after: { "jsconfig.json": json(PATHS) } },
  {
    change: "a tsconfig that did not parse is fixed",
    before: { "tsconfig.json": "{ nope" },
    after: { "tsconfig.json": json(PATHS) },
  },
  {
    change: "the tsconfig of a file outside the project is edited",
    app: "tools/app.ts",
    before: { "tools/tsconfig.json": "{}" },
    after: {
      "tools/tsconfig.json": json({
        compilerOptions: { paths: { "~model": ["../src/index.ts"] } },
      }),
    },
  },
  {
    change: "a tsconfig that another extends is edited",
    before: { "tsconfig.json": json({ extends: "./config/base.json" }), "config/base.json": "{}" },
    after: {
      "config/base.json": json({ compilerOptions: { paths: { "~model": ["../src/index.ts"] } } }),
    },
  },
  {
    change: "a package.json is edited",
    before: {
      "tsconfig.json": json({ compilerOptions: { paths: { "~model": ["./src/inner.ts"] } } }),
      "src/inner.ts": reExport("#model"),
      "package.json": "{}",
    },
    after: { "package.json": json({ imports: { "#model": "./src/index.ts" } }) },
  },
])("asks again once $change", async ({ app = "src/app.ts", before, after }) => {
  const files: Record<string, string> = {
    "src/index.ts": USER,
    [app]: misuse("~model"),
    ...before,
  };
  await inProject({ files }, async (dir) => {
    const lint = (): string[] => run(join(dir, app), undefined, join(dir, "src/**/*.ts"));
    expect(lint()).toEqual([]);

    for (const [path, content] of Object.entries(after)) {
      write(join(dir, path), content);
    }
    await Promise.resolve();
    expect(lint()).toEqual([
      "4:12-19  Account is a second name for User; use User",
      "3:26-30  Val.of<User> bypasses User.seal, the constructor for it",
    ]);
  });
});

test("reads src/**/*.ts when no project is set", () => {
  expect(host(at("default"), "src/orders.ts")).toMatchObject({
    status: 0,
    stdout: 'Ref claims the brand "Ref", and so does another type\n',
  });
});

test("keeps the worker's scans under node_modules/.cache, and reports the same findings with them", () => {
  const dir = mkdtempSync(join(tmpdir(), "valof-plugin-"));
  try {
    cpSync(at("default"), dir, { recursive: true });
    mkdirSync(join(dir, "node_modules"));
    const first = host(dir, "src/orders.ts", keeping());
    expect(existsSync(join(dir, "node_modules", ".cache", "valof-lint", "scans.json"))).toBe(true);
    expect(host(dir, "src/orders.ts", keeping())).toEqual(first);
    expect(first.stdout).toBe('Ref claims the brand "Ref", and so does another type\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("keeps the scan of a saved file outside the project", () => {
  const dir = mkdtempSync(join(tmpdir(), "valof-plugin-"));
  try {
    cpSync(at("default"), dir, { recursive: true });
    mkdirSync(join(dir, "node_modules"));
    writeFileSync(join(dir, "outside.ts"), "export {};\n");
    host(dir, "outside.ts", keeping());
    const store = join(dir, "node_modules", ".cache", "valof-lint", "scans.json");
    const { scans } = JSON.parse(readFileSync(store, "utf8")) as { scans: object };
    expect(Object.keys(scans)).toContain(join(realpathSync(dir), "outside.ts"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("says nothing about a file that holds no finding of its own", () => {
  expect(run("order.ts")).toEqual([]);
});

test("takes the buffer over the file, so a fix lands before the save", () => {
  const changed =
    'import { Val } from "valof";\n' +
    'export type Order = Val<"Order", { id: string }>;\n\n' +
    "export const Order = Val.companion<Order>().impl(() => ({\n  label: (order) => order.id,\n})).build();\n";
  // In one tick, as ESLint's `--fix` lints the fixed text again before the call stack empties.
  expect(run("order.ts")).toEqual([]);
  expect(run("order.ts", changed)).toEqual(["5:2-7  Order.label is never read"]);
});

test("carries one kind each, so a project turns a rule off by leaving it out", () => {
  const reports: string[] = [];
  const one = context("money.ts", undefined, reports);
  plugin.rules["no-unused-member"]!.create(one).Program();
  expect(reports).toEqual(["6:2-8  Money.format is never read"]);
  plugin.rules["no-duplicate-brand"]!.create(one).Program();
  expect(reports).toEqual(["6:2-8  Money.format is never read"]);
});

test("underlines the whole directive, which has no name to point at", () => {
  // A directive begins with `//`, which is no word, so the comment itself is underlined.
  expect(run("silenced.ts")).toEqual([
    "5:0-75  valof-lint-disable-next-line names no-unused-member, which reports nothing here",
  ]);
});

test("names every rule, under the plugin's own name", () => {
  expect(Object.keys(plugin.rules)).toEqual([...KINDS]);
  expect(plugin.configs.recommended.rules).toEqual({
    // The members work, but what the step declares gives them state they share and no reader sees.
    "valof/no-hidden-shared-state-in-impl": "warn",
    "valof/no-aliased-draft": "error",
    "valof/no-hidden-optional": "error",
    "valof/no-detached-variant": "warn",
    // The payload is readonly either way; what the spelling costs is the copy `Val.unwrap` returns.
    "valof/no-readonly-payload": "warn",
    "valof/no-unnecessary-alias": "error",
    "valof/no-brand-mismatch": "error",
    // The seal it skips is what keeps the Val's invariants, so the Val can be broken.
    "valof/no-bypassed-companion": "error",
    "valof/no-companion-mismatch": "error",
    "valof/no-duplicate-brand": "error",
    "valof/no-vague-disable": "error",
    "valof/no-split-companion": "error",
    "valof/no-internal-import": "error",
    // The lift is sound; what it costs is the name that makes it greppable.
    "valof/no-inferred-val-of": "warn",
    // Dead weight, not a defect: the code around either of these works.
    "valof/no-unused-disable": "warn",
    "valof/no-unused-member": "warn",
  });
});

describe("the settings", () => {
  // The build replaces the schema with a compiled validator, so both are checked.
  const plugins: { source: typeof plugin; built?: typeof plugin } = { source: plugin };
  let outDir: string;
  beforeAll(async () => {
    // Inside the repository, so the built files resolve `oxc-parser`.
    outDir = mkdtempSync(
      fileURLToPath(new URL("../../../../node_modules/.valof-plugin-", import.meta.url)),
    );
    await build({
      ...(config.pack as UserConfig),
      config: false,
      dts: false,
      exports: false,
      logLevel: "warn",
      outDir,
    });
    const url = pathToFileURL(join(outDir, "eslint-plugin/index.mjs")).href;
    plugins.built = ((await import(url)) as { default: typeof plugin }).default;
  }, 60_000);
  afterAll(() => rmSync(outDir, { recursive: true, force: true }));

  test("are checked in the built plugin without ArkType's parser, which takes 700 kB", () => {
    expect(statSync(join(outDir, "eslint-plugin/index.mjs")).size).toBeLessThan(32 * 1024);
  });

  const under = 'settings.valof["no-data-type-outside-valof"]';

  describe.each(["source", "built"] as const)("in the %s plugin", (name) => {
    test.each([
      {
        valof: { "no-data-type-outside-valof": { classes: true } },
        message: `${under}.classes must be removed`,
      },
      {
        valof: { "no-data-type-outside": { constraints: true } },
        message: 'settings.valof["no-data-type-outside"] must be removed',
      },
      {
        valof: { "no-data-type-outside-valof": { constraints: "true" } },
        message: `${under}.constraints must be undefined, false or true`,
      },
      {
        valof: { "no-data-type-outside-valof": { extraction: null } },
        message: `${under}.extraction must be undefined, false or true`,
      },
      {
        valof: { "no-data-type-outside-valof": true },
        message: `${under} must be an object or undefined`,
      },
      {
        valof: { "no-data-type-outside-valof": [] },
        message: `${under}.length must be absent: write an object, not an array`,
      },
      { valof: { project: ["src", 1] }, message: "settings.valof.project[1] must be a string" },
      {
        valof: { project: null },
        message: "settings.valof.project must be a string, an array or undefined",
      },
      { valof: null, message: "settings.valof must be an object or undefined" },
      {
        valof: [],
        message: "settings.valof.length must be absent: write an object, not an array",
      },
    ])("every rule refuses what it cannot read: $message", ({ valof, message }) => {
      for (const rule of Object.values(plugins[name]!.rules)) {
        expect(() => rule.create({ ...context("money.ts"), settings: { valof } })).toThrow(
          `valof-lint: ${message}\n  known settings: project, no-data-type-outside-valof.constraints, no-data-type-outside-valof.extraction`,
        );
      }
    });

    test.each([
      { name: "no settings", settings: undefined },
      { name: "settings.valof as undefined", settings: { valof: undefined } },
      {
        name: "each setting as undefined",
        settings: { valof: { project: undefined, "no-data-type-outside-valof": undefined } },
      },
      {
        name: "each setting of the rule as undefined",
        settings: {
          valof: {
            "no-data-type-outside-valof": { constraints: undefined, extraction: undefined },
          },
        },
      },
      {
        name: "another plugin's settings",
        settings: { valof: { project: ["src"] }, "import/resolver": { node: true } },
      },
    ])("takes $name", ({ settings }) => {
      const rule = plugins[name]!.rules["no-unused-member"]!;
      expect(() => rule.create({ ...context("money.ts"), settings })).not.toThrow();
    });

    test("runs no-data-type-outside-valof with the settings under its name, and not from an older run's", () => {
      const file = at("model/row.ts");
      const text = readFileSync(file, "utf8");
      const reported = (model?: {
        constraints?: boolean | undefined;
        extraction?: boolean;
      }): string[] => {
        const reports: string[] = [];
        plugins[name]!.rules["no-data-type-outside-valof"]!.create({
          filename: file,
          settings: {
            valof: { project: file, ...(model ? { "no-data-type-outside-valof": model } : {}) },
          },
          sourceCode: { text },
          report: ({ loc, message }: { loc: { start: Where }; message: string }) =>
            void reports.push(`${loc.start.line}:${message}`),
        }).Program();
        return reports;
      };
      const row = "1:Row declares a data type outside Valof; model it as a Val, an Enum or a Trait";
      expect(reported()).toEqual([row]);
      expect(reported({ constraints: undefined })).toEqual([row]);
      expect(reported({ constraints: true })).toEqual([
        row,
        "3:this constraint declares a data shape; write a Trait or an Enum",
      ]);
      expect(reported({ extraction: true })).toEqual([
        row,
        "5:Picked takes its type out of a value; declare a Val instead",
      ]);
    });
  });
});
