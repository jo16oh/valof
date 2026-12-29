import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/** The files of a project by their paths, and its symlinks, each with the path it points at. */
export type Tree = { files: Record<string, string>; links?: Record<string, string> };

/**
 * Runs `act` in a directory holding `tree`, and deletes the directory afterwards. Written at test
 * time, because a workspace package is a symlink in `node_modules`, which git ignores.
 */
export async function inProject<T>(
  { files, links = {} }: Tree,
  act: (dir: string) => T | Promise<T>,
): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "valof-resolver-"));
  try {
    for (const [path, content] of Object.entries(files)) {
      write(join(dir, path), content);
    }
    for (const [path, target] of Object.entries(links)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      symlinkSync(join(dir, target), join(dir, path));
    }
    return await act(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Writes a file and the directories above it. */
export function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

/** A module declaring `User` and its companion. */
export const USER = `import { Val } from "valof";
export type User = Val<"User", { id: string }>;
export const User = Val.companion<User>().build();
`;

/** A module re-exporting them from `from`. */
export function reExport(from: string): string {
  return `export { User } from "${from}";\n`;
}

/** A module that builds a `User` around its companion on line 3, and renames it on line 4. */
export function misuse(from: string): string {
  return `import { User } from "${from}";
import { Val } from "valof";
export const one = Val.of<User>({ id: "1" });
export type Account = User;
`;
}

export function json(value: unknown): string {
  return JSON.stringify(value);
}
