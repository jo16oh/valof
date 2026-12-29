import { join } from "node:path";

import { expect, test } from "vite-plus/test";

import { Options } from "../shared/options.ts";
import { inProject, json, misuse, USER, write } from "./resolver/project.ts";
import {
  BypassedCompanion,
  cliKeepingIn,
  CompanionMismatch,
  DataTypeOutsideValof,
  DetachedVariant,
  HiddenOptional,
  lint,
  UnnecessaryAlias,
  UnusedMember,
} from "./support.ts";

/** The files of a project by name, without a directory or an extension. */
type Sources = Record<string, string>;

/** The findings of a run over `sources`, as `name:line kind`. */
async function found(sources: Sources): Promise<string[]> {
  const files = Object.fromEntries(
    Object.entries(sources).map(([name, text]) => [`${name}.ts`, text]),
  );
  const findings = await inProject({ files }, (dir) =>
    lint(
      Object.keys(files).map((path) => join(dir, path)),
      Options.create({ enable: { "no-data-type-outside-valof": {} } }),
    ),
  );
  return findings.map(
    ({ file, at: { line }, kind }) => `${file.replace(/^.*\/(.*)\.ts$/, "$1")}:${line} ${kind}`,
  );
}

/** What `app` reports where the `User` it imports from `./index` is the one `user` declares. */
const FOLLOWED = [`app:3 ${BypassedCompanion}`, `app:4 ${UnnecessaryAlias}`];

const APP = misuse("./index");

/** Another `User`, which has no companion. */
const OTHER = "export class User {}\n";

test.each<{ form: string; sources: Sources }>([
  { form: "one star", sources: { index: 'export * from "./user";' } },
  { form: "`export type *`", sources: { index: 'export type * from "./user";' } },
  {
    form: "a chain of stars",
    sources: { index: 'export * from "./barrel";', barrel: 'export * from "./user";' },
  },
  {
    form: "a named re-export of a star",
    sources: { index: 'export { User } from "./barrel";', barrel: 'export * from "./user";' },
  },
  {
    form: "a star over a named re-export under another name",
    sources: {
      index: 'export * from "./barrel";',
      barrel: 'export { Member as User } from "./member";',
      member: 'export { User as Member } from "./user";',
    },
  },
  {
    form: "an import that is exported again",
    sources: {
      index: 'export * from "./barrel";',
      barrel: 'export { User };\nimport { User } from "./user";',
    },
  },
  {
    form: "two stars that lead to one declaration",
    sources: {
      index: 'export * from "./one";\nexport * from "./two";',
      one: 'export * from "./user";',
      two: 'export { User } from "./user";',
    },
  },
  {
    form: "stars that form a cycle",
    sources: {
      index: 'export * from "./barrel";',
      barrel: 'export * from "./index";\nexport * from "./user";',
    },
  },
  {
    form: "a star beside one that leads outside the run",
    sources: { index: 'export * from "some-package";\nexport * from "./user";' },
  },
  {
    form: "a star beside a module that does not export the name",
    sources: {
      index: 'export * from "./other";\nexport * from "./user";',
      other: "class User {}\nexport class Other {}",
    },
  },
  {
    form: "a star over a named re-export of a star, beside a star without the name",
    sources: {
      index: 'export * from "./other";',
      other: 'export { User } from "./barrel";',
      barrel: 'export * from "./deep";\nexport * from "./more";',
      deep: 'export * from "./user";',
      more: 'export * from "./nothing";',
      nothing: "export class Other {}",
    },
  },
  {
    form: "a star beside a named re-export of what it leads to",
    sources: {
      index: 'export * from "./barrel";\nexport * from "./other";',
      other: 'export { User } from "./barrel";',
      barrel: 'export * from "./user";',
    },
  },
])("follows $form", async ({ sources }) => {
  expect(await found({ user: USER, app: APP, ...sources })).toEqual(FOLLOWED);
});

test.each([
  { form: "a class", own: "export class User {}" },
  { form: "a type", own: "export interface User {}" },
  { form: "a function", own: "export function User(): void {}" },
  { form: "an overload", own: "export declare function User(): void;" },
  { form: "a destructured const", own: "export const { a: [User = 1] } = source;" },
  { form: "a later name of a const", own: "export const one = 1,\n  User = 2;" },
  { form: "an enum", own: "export enum User {}" },
  { form: "a namespace", own: "export namespace User {}" },
  { form: "a dotted namespace", own: "export namespace User.Inner {}" },
  { form: "an `import =`", own: "export import User = other.User;" },
  { form: "an export list", own: "class Local {}\nexport { Local as User };" },
  { form: "a named re-export", own: 'export { User } from "./other";' },
  { form: "`export * as`", own: 'export * as User from "./other";' },
])("lets $form shadow a name from a star", async ({ own }) => {
  const sources = { user: USER, app: APP, other: OTHER, index: `export * from "./user";\n${own}` };
  expect((await found(sources)).filter((one) => one.startsWith("app:"))).toEqual([]);
});

test.each<{ form: string; sources: Sources }>([
  {
    form: "two stars that lead to different declarations",
    sources: { index: 'export * from "./user";\nexport * from "./other";', other: OTHER },
  },
  {
    form: "two such stars one level down",
    sources: {
      index: 'export * from "./barrel";\nexport * from "./user";',
      barrel: 'export * from "./user";\nexport * from "./other";',
      other: OTHER,
    },
  },
  {
    form: "a star over a package's type beside one over a declaration",
    sources: {
      index: 'export * from "./user";\nexport * from "./other";',
      other: 'export { User } from "some-package";',
    },
  },
  {
    form: "a star over a type hidden behind a package's star, beside one over a declaration",
    sources: {
      index: 'export * from "./user";\nexport * from "./other";',
      other: 'export { User } from "./hidden";',
      hidden: 'export * from "some-package";',
    },
  },
  {
    form: "a star that leads outside the run",
    sources: { index: 'export * from "some-package";' },
  },
  {
    form: "stars that only lead to each other",
    sources: { index: 'export * from "./barrel";', barrel: 'export { User } from "./index";' },
  },
  {
    form: "a hidden type that another star reached first",
    sources: {
      index: 'export * from "./user";\nexport * from "./hidden";\nexport * from "./other";',
      other: 'export { User } from "./hidden";',
      hidden: 'export * from "some-package";',
    },
  },
  {
    form: "a hidden type behind a cycle of stars",
    sources: {
      index: 'export * from "./user";\nexport * from "./other";',
      other: 'export { User } from "./hidden";',
      hidden: 'export * from "./cycle";',
      cycle: 'export * from "./hidden";\nexport * from "some-package";',
    },
  },
  {
    form: "`export * as` under another name",
    sources: { index: 'export * as users from "./user";' },
  },
])("gives a name no declaration through $form", async ({ sources }) => {
  expect(await found({ user: USER, app: APP, ...sources })).toEqual([]);
});

test.each(['export * from "./user";', 'export { User } from "./user";'])(
  "tells a type that a file does not export from the one it exports with `%s`",
  async (reExport) => {
    const index = `import { Val } from "valof";
${reExport}
class User {}
export const own = Val.of<User>({});
`;
    expect(await found({ user: USER, app: APP, index })).toEqual(FOLLOWED);
  },
);

test("does not carry `default` through a star", async () => {
  const sources = {
    user: `${USER}export { User as default };\n`,
    app: misuse("./index").replace("{ User }", "{ default as User }"),
  };
  expect(await found({ ...sources, index: 'export { default } from "./user";' })).toEqual(FOLLOWED);
  expect(await found({ ...sources, index: 'export * from "./user";' })).toEqual([]);
});

test("follows `default` to an interface that `export default` declares", async () => {
  const user = `import { Val } from "valof";
export default interface User extends Val<"User", { id: string }> {}
export const User = Val.companion<User>().build();
`;
  const app = APP.replace("{ User }", "{ default as User }");
  expect(await found({ user, app, index: 'export { default } from "./user";' })).toContain(
    `app:3 ${BypassedCompanion}`,
  );
});

test("reports the same through a star as through the declaring module, in every rule", async () => {
  const model = `import { Enum, Trait, Val, type Payload } from "valof";
export type Named = Payload<{ name: string }>;
export type Shape = Enum<"Shape", { Circle: { r: number }; Square: { w: number } }>;
export const Shape = Enum.companion<Shape>().build();
export type Show = Trait<"Show", { show: () => string; hide: () => string }>;
export const Show = Trait.companion<Show>().build();
export type Item = Val<"Item", { id: string }, Show>;
export const Item = Val.companion<Item>()
  .implTrait(Show, () => ({ show: (self) => self.id, hide: () => "" }))
  .build();
type Join = (self: Item, separator?: string) => string;
export const join: Join = (self, separator = ",") => self.id + separator;
`;
  const app = (from: string): string => `import { Val } from "valof";
import { Item, Named, Shape, Show, join } from "${from}";
export const { Circle } = Shape;
export const Round = Shape.Square;
export const shown = (item: Item): string => Val.dyn<Show>(item).show();
export const named = (row: Named): string => row.name;
export type Box = Val<"Box", { id: string }>;
export const Box = Val.companion<Box>().impl(() => ({ join })).build();
export const joined = (box: Box): string => Box.join(box);
`;
  const direct = await found({ model, app: app("./model") });
  expect(direct).toEqual([
    `app:3 ${DetachedVariant}`,
    `app:4 ${CompanionMismatch}`,
    `app:6 ${DataTypeOutsideValof}`,
    `model:9 ${UnusedMember}`,
    `model:12 ${HiddenOptional}`,
  ]);
  const index = 'export * from "./model";';
  expect(await found({ model, index, app: app("./index") })).toEqual(direct);
});

test("applies an edit to a barrel to the stored scans of the files that import through it", async () => {
  const files = {
    "node_modules/.keep": "",
    "src/user.ts": USER,
    "src/other.ts": OTHER,
    "src/index.ts": 'export * from "./other";\n',
    "src/app.ts": APP,
  };
  await inProject({ files }, (dir) => {
    expect(cliKeepingIn(dir).status).toBe(0);
    write(join(dir, "src/index.ts"), 'export * from "./user";\n');
    expect(cliKeepingIn(dir).stdout).toContain(BypassedCompanion);
  });
});

test("walks a stored barrel again once a tsconfig sends its star elsewhere", async () => {
  const files = {
    "node_modules/.keep": "",
    "tsconfig.json": "{}",
    "src/user.ts": USER,
    "src/index.ts": 'export * from "~user";\n',
    "src/app.ts": APP,
  };
  await inProject({ files }, (dir) => {
    expect(cliKeepingIn(dir).status).toBe(0);
    write(
      join(dir, "tsconfig.json"),
      json({ compilerOptions: { paths: { "~user": ["./src/user.ts"] } } }),
    );
    expect(cliKeepingIn(dir).stdout).toContain(BypassedCompanion);
  });
});
