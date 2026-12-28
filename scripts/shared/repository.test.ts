import { afterEach, expect, test, vi } from "vite-plus/test";

import { output, run, within } from "./repository.ts";

let grandchild: number | undefined;

afterEach(() => {
  vi.useRealTimers();
  // A grandchild that `within` failed to stop runs forever.
  if (grandchild !== undefined && alive(grandchild)) process.kill(grandchild, "SIGKILL");
  grandchild = undefined;
});

test("reports what a failed process printed, or the error where it printed nothing", () => {
  expect(output({ stdout: "a\n", stderr: "b\n" })).toBe("a\nb\n");
  expect(output(Object.assign(new Error("spawn ENOENT"), { stdout: "", stderr: "" }))).toBe(
    "Error: spawn ENOENT",
  );
});

test("past its limit, stops a process and the one it waits for", async () => {
  const forever = "console.log(process.pid); setInterval(() => {}, 1000)";
  const running = run(process.execPath, [
    "-e",
    `require("node:child_process").execFileSync(process.execPath, ["-e", ${JSON.stringify(forever)}], { stdio: "inherit" })`,
  ]);
  grandchild = await new Promise<number>((resolve) => {
    running.child.stdout!.once("data", (pid) => resolve(Number(pid)));
  });

  await expect(within(running, 1, () => new Error("late"))).rejects.toThrow("late");
  expect(running.child.signalCode).toBe("SIGKILL");
  await expect.poll(() => alive(grandchild!)).toBe(false);
});

test("within its limit, a process succeeds or fails as it does without one, and no timer remains", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const node = (code: string) =>
    within(run(process.execPath, ["-e", code]), 60_000, () => new Error("late"));
  await expect(node("console.log(1)")).resolves.toMatchObject({ stdout: "1\n" });
  await expect(node("console.log(2); process.exit(1)")).rejects.toMatchObject({ stdout: "2\n" });
  expect(vi.getTimerCount()).toBe(0);
});

function alive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}
