// `#valof`, which the scripts import, resolves to a build of the commit `package.json` pins
// under `valof-pinned-for-scripts-commit`. A half-written `src` then cannot break the scripts.
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Result as R } from "@praha/byethrow";
import { ErrorFactory } from "@praha/error-factory";

import { ROOT, run } from "../shared/repository.ts";

const FIELD = "valof-pinned-for-scripts-commit";

/** What `devDependencies.valof-pinned-for-scripts` links to. Inside `node_modules`, so tsc skips it. */
const TARGET = join(ROOT, "node_modules/.valof-pinned-for-scripts");

/**
 * What the runtime in `dist` is built from. `package.json` stays out: it holds the pin, and a
 * release bumps its version. Valof has no runtime dependency, so nothing else in it reaches `dist`.
 */
const INPUTS: readonly string[] = ["src", "tsconfig.json", "tsconfig.build.json"];

export class MissingPinError extends ErrorFactory({
  name: "MissingPinError",
  message: `package.json has no "${FIELD}"`,
}) {}

export async function pinned(cwd = ROOT): R.ResultAsync<string, MissingPinError> {
  const manifest = JSON.parse(await readFile(join(cwd, "package.json"), "utf8")) as {
    [FIELD]?: string;
  };
  const commit = manifest[FIELD];
  if (commit === undefined) return R.fail(new MissingPinError());

  return R.succeed(commit);
}

/** Whether the working tree builds the `dist` that `commit` builds. */
export async function matches(commit: string, cwd = ROOT): Promise<boolean> {
  try {
    await run("git", ["diff", "--quiet", commit, "--", ...INPUTS], { cwd });
    return true;
  } catch (error) {
    if ((error as { code?: unknown }).code === 1) return false;
    throw error;
  }
}

/** Whether two commits build the same `dist`. False where one of them cannot be read. */
export async function buildsSame(a: string, b: string, cwd = ROOT): Promise<boolean> {
  try {
    await run("git", ["diff", "--quiet", a, b, "--", ...INPUTS], { cwd });
    return true;
  } catch {
    return false;
  }
}

/**
 * Builds the runtime of `commit` into `out`, unless it is already there. The scripts import the
 * root entry alone, so tsc builds it and the linter is left out. The working tree's toolchain then
 * never reads the pinned commit's `vite.config.ts`, which an older toolchain may have written.
 */
export async function build(commit: string, cwd = ROOT, out = TARGET): Promise<void> {
  const stamp = join(out, ".commit");
  const built = await readFile(stamp, "utf8").catch(() => undefined);
  if (built === commit) return;

  await fetched(commit, cwd);
  const tree = await mkdtemp(join(tmpdir(), "valof-pinned-"));
  try {
    const archive = join(tree, "tree.tar");
    await run("git", ["archive", "--output", archive, commit], { cwd });
    await run("tar", ["-xf", archive, "-C", tree]);
    // The toolchain of the working tree builds it. Only the source is the pinned one.
    await symlink(join(ROOT, "node_modules"), join(tree, "node_modules"));
    await run(join(ROOT, "node_modules/.bin/tsc"), ["-p", "tsconfig.build.json"], { cwd: tree });

    await rm(out, { recursive: true, force: true });
    await mkdir(out);
    await cp(join(tree, "dist"), join(out, "dist"), { recursive: true });
    await cp(join(tree, "package.json"), join(out, "package.json"));
    await writeFile(stamp, commit);
  } finally {
    await rm(tree, { recursive: true, force: true });
  }
  console.log(`valof ${commit.slice(0, 7)} built for #valof`);
}

/** Rewrites the one line, so the rest of `package.json` keeps its formatting. */
export async function pin(commit: string, cwd = ROOT): R.ResultAsync<void, MissingPinError> {
  const file = join(cwd, "package.json");
  const text = await readFile(file, "utf8");
  const line = new RegExp(`("${FIELD}": )"[0-9a-f]*"`);
  if (!line.test(text)) return R.fail(new MissingPinError());

  await writeFile(file, text.replace(line, `$1"${commit}"`));
  console.log(`pinned valof to ${commit}`);
  return R.succeed();
}

// CI checks out one commit, so the pinned one is fetched on demand.
async function fetched(commit: string, cwd: string): Promise<void> {
  try {
    await run("git", ["cat-file", "-e", `${commit}^{commit}`], { cwd });
  } catch {
    await run("git", ["fetch", "--quiet", "--depth=1", "origin", commit], { cwd });
  }
}
