import { globSync, realpathSync, symlinkSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

import { Options } from "../../shared/options.ts";
import {
  BypassedCompanion,
  DataTypeOutsideValof,
  UnnecessaryAlias,
  cliKeepingIn,
  cliKeepingUnparsedIn,
  lint,
} from "../support.ts";
import { inProject, json, misuse, reExport, USER, write, type Tree } from "./project.ts";

/** Both misuses in a module that {@link misuse} wrote, as `path:line kind`. */
function both(path: string): string[] {
  return [`${path}:3 ${BypassedCompanion}`, `${path}:4 ${UnnecessaryAlias}`];
}

/** The findings of a run over every TypeScript file of `dir`, `dir` left out of their paths. */
async function found(
  dir: string,
  { overlay = {} }: { overlay?: Record<string, string> } = {},
): Promise<string[]> {
  const findings = await lint(
    glob(dir),
    Options.create({
      overlay: Object.entries(overlay).map(([path, text]) => [join(dir, path), text]),
    }),
  );
  return findings.map(
    ({ file, at: { line }, kind }) => `${file.replace(`${dir}/`, "")}:${line} ${kind}`,
  );
}

function glob(dir: string): string[] {
  return globSync(`${dir}/{src,packages/*/src}/**/*.ts`);
}

const PATHS = json({ compilerOptions: { paths: { "@/*": ["./src/*"] } }, include: ["src"] });

const PATHS_PROJECT: Tree = {
  files: {
    "tsconfig.json": PATHS,
    "src/user.ts": USER,
    "src/index.ts": reExport("@/user"),
    "src/app.ts": misuse("@/index"),
  },
};

const IMPORTS_PROJECT: Tree = {
  files: {
    "package.json": json({ type: "module", imports: { "#model/*": "./src/model/*.js" } }),
    "src/model/user.ts": USER,
    "src/model/index.ts": reExport("#model/user"),
    "src/app.ts": misuse("#model/index"),
  },
};

/** An app importing `@acme/user`, a workspace package whose `package.json` holds `entry`. */
function workspace(entry: Record<string, unknown>): Tree {
  return {
    files: {
      "packages/user/package.json": json({ name: "@acme/user", ...entry }),
      "packages/user/src/user.ts": USER,
      "packages/user/src/index.ts": reExport("./user.js"),
      "packages/user/dist/index.d.ts": reExport("./user.js"),
      "packages/user/dist/index.js": "",
      "packages/app/package.json": json({ name: "@acme/app" }),
      "packages/app/src/app.ts": misuse("@acme/user"),
    },
    links: { "node_modules/@acme/user": "packages/user" },
  };
}

const ROUTES = [
  { route: "tsconfig `paths`", tree: PATHS_PROJECT, app: "src/app.ts" },
  { route: "package.json `imports`", tree: IMPORTS_PROJECT, app: "src/app.ts" },
  {
    route: "a workspace package's `exports`",
    tree: workspace({ exports: "./src/index.ts" }),
    app: "packages/app/src/app.ts",
  },
  {
    route: "a workspace package's `types`",
    tree: workspace({ main: "./dist/index.js", types: "./src/index.ts" }),
    app: "packages/app/src/app.ts",
  },
];

test.each(ROUTES)("follows a re-export through $route", async ({ tree, app }) => {
  expect(await inProject(tree, (dir) => found(dir))).toEqual(both(app));
});

test("reads each file's own tsconfig, through `extends` and `references`", async () => {
  // `@/index` names another file in each package, and only the one in `one` leads to a companion.
  const tree: Tree = {
    files: {
      "tsconfig.base.json": json({ compilerOptions: { paths: { "@/*": ["${configDir}/src/*"] } } }),
      "packages/one/tsconfig.json": json({ extends: "../../tsconfig.base.json" }),
      "packages/one/src/index.ts": USER,
      "packages/one/src/app.ts": misuse("@/index"),
      "packages/two/tsconfig.json": json({
        files: [],
        references: [{ path: "./tsconfig.app.json" }],
      }),
      "packages/two/tsconfig.app.json": json({
        extends: "../../tsconfig.base.json",
        include: ["src"],
      }),
      "packages/two/src/index.ts": "export class User {}\n",
      "packages/two/src/app.ts": misuse("@/index"),
      "packages/two/src/member.ts": USER.replaceAll("User", "Member"),
      "packages/two/src/other.ts": misuse("@/member").replaceAll("User", "Member"),
    },
  };
  expect(await inProject(tree, (dir) => found(dir))).toEqual([
    ...both("packages/one/src/app.ts"),
    ...both("packages/two/src/other.ts"),
  ]);
});

test.each(ROUTES)("follows `export *` through $route", async ({ tree, app }) => {
  const files = Object.entries(tree.files).map(([path, text]) => [
    path,
    text.replace("export { User } from", "export * from"),
  ]);
  expect(
    await inProject({ ...tree, files: Object.fromEntries(files) }, (dir) => found(dir)),
  ).toEqual(both(app));
});

test("does not follow a workspace package to its built files", async () => {
  const built = workspace({ exports: { types: "./dist/index.d.ts", import: "./dist/index.js" } });
  expect(await inProject(built, (dir) => found(dir))).toEqual([]);
});

test("follows a package to its source under a condition the tsconfig sets", async () => {
  const { files, links } = workspace({
    exports: { "@acme/source": "./src/index.ts", types: "./dist/index.d.ts" },
  });
  const tree: Tree = {
    files: {
      ...files,
      "tsconfig.json": json({ compilerOptions: { customConditions: ["@acme/source"] } }),
    },
    ...(links ? { links } : {}),
  };
  expect(await inProject(tree, (dir) => found(dir))).toEqual(both("packages/app/src/app.ts"));
});

test.each([
  // The temporary directory is itself behind a symlink on macOS.
  { spelling: "as it was made", spell: (dir: string) => dir },
  { spelling: "by its real path", spell: (dir: string) => realpathSync(dir) },
  {
    spelling: "through a symlink",
    spell: (dir: string) => {
      symlinkSync(dir, join(dir, "link"));
      return join(dir, "link");
    },
  },
])(
  "gives a workspace package one identity in a run that spells it $spelling",
  async ({ spell }) => {
    const reported = await inProject(workspace({ exports: "./src/index.ts" }), (dir) =>
      found(spell(dir)),
    );
    expect(reported).toEqual(both("packages/app/src/app.ts"));
  },
);

test.each(["@/index", "./index"])(
  "follows an import of %s from a buffer that disk does not hold",
  async (from) => {
    await inProject(PATHS_PROJECT, async (dir) => {
      expect(await found(dir, { overlay: { "src/unsaved.ts": misuse(from) } })).toEqual([
        ...both("src/app.ts"),
        ...both("src/unsaved.ts"),
      ]);
    });
  },
);

test.each(["@/user", "./user"])("follows an import of %s to its edited buffer", async (from) => {
  const files = {
    "tsconfig.json": PATHS,
    "src/user.ts": "export class User {}\n",
    "src/app.ts": misuse(from),
  };
  await inProject({ files }, async (dir) => {
    expect(await found(dir)).toEqual([]);
    expect(await found(dir, { overlay: { "src/user.ts": USER } })).toEqual(both("src/app.ts"));
  });
});

test("follows an import of a file that was never saved only where it spells the whole path", async () => {
  const files = { "src/app.ts": misuse("./user"), "src/exact.ts": misuse("./user.ts") };
  await inProject({ files }, async (dir) => {
    expect(await found(dir, { overlay: { "src/user.ts": USER } })).toEqual(both("src/exact.ts"));
    write(join(dir, "src/user.ts"), USER);
    expect(await found(dir)).toEqual([...both("src/app.ts"), ...both("src/exact.ts")]);
  });
});

test("tells apart files outside the run that two directories import by one name", async () => {
  const companion = `import { Val } from "valof";
import type { User as Generated } from "./generated";
export const User = Val.companion<Generated>().build();
`;
  const use = `import { Val } from "valof";
import type { User } from "./generated";
export const one = Val.of<User>({ id: "1" });
`;
  const files = { "src/a/user.ts": companion, "src/a/use.ts": use, "src/b/use.ts": use };
  const reported = await inProject({ files }, (dir) => found(dir));
  expect(reported.filter((one) => one.endsWith(BypassedCompanion))).toEqual([
    `src/a/use.ts:3 ${BypassedCompanion}`,
  ]);
});

test("follows a relative import through a symlinked directory the run does not read", async () => {
  const tree: Tree = {
    files: { "src/real/user.ts": USER, "src/app.ts": misuse("../linked/user") },
    links: { linked: "src/real" },
  };
  expect(await inProject(tree, (dir) => found(dir))).toEqual(both("src/app.ts"));
});

test("keeps a dependency apart from a buffer and a type that share its names", async () => {
  const tree: Tree = {
    files: {
      "node_modules/lib/package.json": json({ name: "lib", types: "./index.d.ts" }),
      "node_modules/lib/index.d.ts": "export type Named = { a: string };\n",
      "src/row.ts":
        'import type { Payload } from "valof";\nexport type Named = Payload<{ a: string }>;\n',
      "src/app.ts":
        'import type { Named as Packaged } from "lib";\nexport function show(row: Packaged): void {}\n',
    },
  };
  const findings = await inProject(tree, (dir) =>
    lint(
      glob(dir),
      Options.create({
        // The only copy is the buffer, so it has no real path to compare with the dependency's.
        overlay: [[join(dir, "src/index.d.ts"), "export {};\n"]],
        enable: { "no-data-type-outside-valof": {} },
      }),
    ),
  );
  expect(findings.filter(({ kind }) => kind === DataTypeOutsideValof)).toEqual([]);
});

test("gives a file that no tsconfig includes the nearest one", async () => {
  const tree: Tree = {
    files: {
      ...PATHS_PROJECT.files,
      "tsconfig.json": json({
        compilerOptions: { paths: { "@/*": ["./src/*"] } },
        include: ["other"],
      }),
    },
  };
  expect(await inProject(tree, (dir) => found(dir))).toEqual(both("src/app.ts"));
});

test.each(["import", "require", "node"])(
  "follows a package to its source under the condition `%s`",
  async (condition) => {
    const tree = workspace({ exports: { [condition]: "./src/index.ts" } });
    expect(await inProject(tree, (dir) => found(dir))).toEqual(both("packages/app/src/app.ts"));
  },
);

test("reads around a tsconfig that does not parse", async () => {
  const { files, links } = workspace({ exports: "./src/index.ts" });
  const tree: Tree = {
    files: { ...files, "packages/app/tsconfig.json": "{ nope" },
    ...(links ? { links } : {}),
  };
  expect(await inProject(tree, (dir) => found(dir))).toEqual(both("packages/app/src/app.ts"));
});

test("recognises Valof where `paths` leads to its source in the run", async () => {
  const files = {
    "src/valof/index.ts": 'export { Val } from "./val.ts";\n',
    "src/valof/val.ts": "export declare const Val: unknown;\n",
    "src/user.ts": USER,
    "src/app.ts": misuse("./user.ts").replace("{ Val }", "{ Val as V }").replace("Val.of", "V.of"),
  };
  const paths = json({ compilerOptions: { paths: { valof: ["./src/valof/index.ts"] } } });
  expect(await inProject({ files }, (dir) => found(dir))).toEqual(both("src/app.ts"));
  expect(
    await inProject({ files: { ...files, "tsconfig.json": paths } }, (dir) => found(dir)),
  ).toEqual(both("src/app.ts"));
});

const VALOF = "export type Empty = Record<never, never>;\n";

test.each<{ route: string; tree: Tree }>([
  {
    route: "`paths`",
    tree: {
      files: {
        "tsconfig.json": json({ compilerOptions: { paths: { valof: ["./src/valof.ts"] } } }),
        "src/valof.ts": VALOF,
      },
    },
  },
  {
    route: "a workspace link",
    tree: {
      files: {
        "packages/valof/package.json": json({ name: "valof", exports: "./src/index.ts" }),
        "packages/valof/src/index.ts": VALOF,
      },
      links: { "node_modules/valof": "packages/valof" },
    },
  },
])(
  "recognises `Empty` from Valof where $route leads to its source in the run",
  async ({ tree }) => {
    const app = 'import type { Empty } from "valof";\nexport type Nothing = Empty;\n';
    const findings = await inProject(
      { ...tree, files: { ...tree.files, "src/app.ts": app } },
      (dir) => lint(glob(dir), Options.create({ enable: { "no-data-type-outside-valof": {} } })),
    );
    expect(findings.map(({ message }) => message)).toContain(
      "Nothing declares a data type outside Valof; model it as a Val, an Enum or a Trait",
    );
  },
);

test("loads no parser where every scan is stored", async () => {
  await inProject(PATHS_PROJECT, (dir) => {
    write(join(dir, "node_modules/.keep"), "");
    expect(cliKeepingUnparsedIn(dir).stderr).toContain("loaded the parser");
    const first = cliKeepingIn(dir);
    expect(first.stdout).toContain(BypassedCompanion);
    expect(cliKeepingUnparsedIn(dir)).toEqual(first);
  });
});

test("walks a stored scan again once a tsconfig sends its imports elsewhere", async () => {
  await inProject(PATHS_PROJECT, (dir) => {
    write(join(dir, "node_modules/.keep"), "");
    write(join(dir, "tsconfig.json"), "{}");
    expect(cliKeepingIn(dir).status).toBe(0);
    write(join(dir, "tsconfig.json"), PATHS);
    expect(cliKeepingIn(dir).stdout).toContain(BypassedCompanion);
  });
});
