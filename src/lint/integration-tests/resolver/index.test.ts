import { globSync, realpathSync, symlinkSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

import { Options } from "../../shared/options.ts";
import {
  BypassedCompanion,
  DataTypeOutsideValof,
  UnnecessaryAlias,
  cliIn,
  cliKeepingIn,
  cliWithResolver,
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
  { files = glob(dir), overlay = {} }: { files?: string[]; overlay?: Record<string, string> } = {},
): Promise<string[]> {
  const findings = await lint(
    files,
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

test.each(["no", "old"] as const)(
  "with %s oxc-resolver, follows relative imports alone and still runs",
  async (resolver) => {
    await inProject(
      {
        files: {
          ...PATHS_PROJECT.files,
          "src/relative.ts": misuse("./barrel"),
          "src/barrel.ts": reExport("./user.js"),
        },
      },
      (dir) => {
        const reported = (stdout: string): string[] =>
          [...stdout.matchAll(/^(\S+:\d+):\d+ {2}(\S+)/gm)].map(([, at, kind]) => `${at} ${kind}`);
        expect(reported(cliIn(dir).stdout)).toEqual([
          ...both("src/app.ts"),
          ...both("src/relative.ts"),
        ]);

        const { status, stdout, stderr } = cliWithResolver(resolver, dir);
        expect(reported(stdout)).toEqual(both("src/relative.ts"));
        expect(status).toBe(1);
        expect(stderr).toBe("valof-lint: 2 finding(s) in 5 file(s)");
      },
    );
  },
);

test("lets a failure to load the resolver surface as itself", async () => {
  const { status, stderr } = await inProject(PATHS_PROJECT, (dir) =>
    cliWithResolver("broken", dir),
  );
  expect(status).toBe(1);
  expect(stderr).toContain("the resolver's binding failed to load");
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

test("resolves imports from and between buffers that disk does not hold", async () => {
  await inProject(PATHS_PROJECT, async (dir) => {
    const overlay = {
      "src/unsaved.ts": misuse("@/index"),
      "src/unsaved-user.ts": USER.replaceAll("User", "Unsaved"),
      "src/beside.ts": misuse("./unsaved-user").replaceAll("User", "Unsaved"),
    };
    expect(await found(dir, { overlay })).toEqual([
      ...both("src/app.ts"),
      ...both("src/beside.ts"),
      ...both("src/unsaved.ts"),
    ]);
  });
});

test("prefers a buffer to the file on disk that a relative import would otherwise name", async () => {
  const files = { "src/user/index.ts": "export class User {}\n", "src/app.ts": misuse("./user") };
  await inProject({ files }, async (dir) => {
    expect(await found(dir)).toEqual([]);
    expect(await found(dir, { overlay: { "src/user.ts": USER } })).toEqual(both("src/app.ts"));
  });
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

test("walks a stored scan again once a tsconfig sends its imports elsewhere", async () => {
  await inProject(PATHS_PROJECT, (dir) => {
    write(join(dir, "node_modules/.keep"), "");
    write(join(dir, "tsconfig.json"), "{}");
    expect(cliKeepingIn(dir).status).toBe(0);
    write(join(dir, "tsconfig.json"), PATHS);
    expect(cliKeepingIn(dir).stdout).toContain(BypassedCompanion);
  });
});
