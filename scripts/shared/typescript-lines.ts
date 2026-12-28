// Shared by the types and compat checks of `vp run check-dist`: how to get a `tsc` for a TypeScript
// line, by its alias in `node_modules`.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ErrorFactory } from "@praha/error-factory";

import { ROOT, run, within } from "./repository.ts";

export class TscTimeoutError extends ErrorFactory({
  name: "TscTimeoutError",
  message: ({ version, args, limit }) =>
    `typescript@${version} did not finish \`tsc ${args.join(" ")}\` in ${limit / 1000} s`,
  fields: ErrorFactory.fields<{ version: string; args: string[]; limit: number }>(),
}) {}

export type Tsc = (args: string[], cwd?: string) => Promise<{ stdout: string }>;

export function version(alias: string): string {
  const manifest = join(ROOT, "node_modules", alias, "package.json");
  return (JSON.parse(readFileSync(manifest, "utf8")) as { version: string }).version;
}

/**
 * `memory` raises Node's heap limit, in megabytes. A run that takes longer than `limit`
 * milliseconds is stopped, and fails with a {@link TscTimeoutError}.
 */
export function tsc(
  alias: string,
  { memory, limit }: { memory?: number; limit?: number } = {},
): Tsc {
  const heap = memory === undefined ? [] : [`--max-old-space-size=${memory}`];
  const bin = join(ROOT, "node_modules", alias, "bin/tsc");

  return (args, cwd = ROOT) => {
    const running = run(process.execPath, [...heap, bin, ...args], { cwd });
    return limit === undefined
      ? running
      : within(running, limit, () => new TscTimeoutError({ version: version(alias), args, limit }));
  };
}
