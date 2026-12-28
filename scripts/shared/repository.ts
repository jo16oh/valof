// The repository the scripts run in, and the child processes they start there.
import { execFile, execFileSync, type PromiseWithChild } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

/** The repository's root, which every path the scripts read is relative to. */
export const REPOSITORY = new URL("../../", import.meta.url);

export const ROOT = fileURLToPath(REPOSITORY);

export const run = promisify(execFile);

/**
 * What `running` resolves to, a process `run` started. After `limit` milliseconds, stops it and
 * every process it started, and fails with the error `late` returns.
 */
export async function within<T>(
  running: PromiseWithChild<T>,
  limit: number,
  late: () => Error,
): Promise<T> {
  const stopped = new AbortController();
  const timer = setTimeout(() => {
    stopped.abort();
    stopTree(running.child.pid!);
  }, limit);

  try {
    return await running;
  } catch (error) {
    throw stopped.signal.aborted ? late() : error;
  } finally {
    clearTimeout(timer);
  }
}

/** What a failed child process printed, or the error itself where it printed nothing. */
export function output(error: unknown): string {
  const { stdout = "", stderr = "" } = error as { stdout?: string; stderr?: string };
  return `${stdout}${stderr}` || String(error);
}

/** Writes `value` as indented JSON, ending in a newline. */
export function writeJson(file: string | URL, value: unknown): Promise<void> {
  return writeFile(file, `${JSON.stringify(value, undefined, 2)}\n`);
}

/**
 * Kills a process and its descendants. A process group would need `detached`, and Ctrl-C does not
 * reach a detached process.
 */
function stopTree(root: number): void {
  const processes = execFileSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8" })
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/).map(Number));

  const tree = [root];
  // The loop also visits each child it adds.
  for (const parent of tree) {
    tree.push(...processes.filter(([, ppid]) => ppid === parent).map(([pid]) => pid!));
  }

  for (const pid of tree) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // It ended after `ps` listed it.
    }
  }
}
