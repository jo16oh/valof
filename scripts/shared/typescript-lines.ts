// Shared by the types and compat checks of `vp run check-dist`: how to get a `tsc` for a TypeScript
// line, by its alias in `node_modules`.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ROOT, run } from "./repository.ts";

export type Tsc = (args: string[], cwd?: string) => Promise<{ stdout: string }>;

export function version(alias: string): string {
  const manifest = join(ROOT, "node_modules", alias, "package.json");
  return (JSON.parse(readFileSync(manifest, "utf8")) as { version: string }).version;
}

/** `memory` raises Node's heap limit, in megabytes. */
export function tsc(alias: string, memory?: number): Tsc {
  const heap = memory === undefined ? [] : [`--max-old-space-size=${memory}`];
  const bin = join(ROOT, "node_modules", alias, "bin/tsc");

  return (args, cwd = ROOT) => run(process.execPath, [...heap, bin, ...args], { cwd });
}
