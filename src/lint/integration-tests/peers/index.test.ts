import { fileURLToPath } from "node:url";

import { expect, test } from "vite-plus/test";

import { cliWithPeers, moduleWithPeers, type Peers } from "../support.ts";

const FIXTURES = "src/lint/integration-tests/command/fixtures";
const PLUGIN = fileURLToPath(new URL("plugin.ts", import.meta.url));

const OLD = "valof-lint needs oxc-resolver 11.25 or later, and the installed version is older.";

test.each<{ installed: string; peers: Peers; message: string }>([
  {
    installed: "neither",
    peers: { parser: "no", resolver: "no" },
    message:
      "valof-lint needs oxc-parser and oxc-resolver, which valof does not install for you.\n" +
      "  pnpm add -D oxc-parser oxc-resolver",
  },
  {
    installed: "only oxc-parser",
    peers: { resolver: "no" },
    message:
      "valof-lint needs oxc-resolver, which valof does not install for you.\n" +
      "  pnpm add -D oxc-resolver",
  },
  {
    installed: "only oxc-resolver",
    peers: { parser: "no" },
    message:
      "valof-lint needs oxc-parser, which valof does not install for you.\n" +
      "  pnpm add -D oxc-parser",
  },
  {
    installed: "an old oxc-resolver",
    peers: { resolver: "old" },
    message: `${OLD}\n  pnpm add -D oxc-resolver@latest`,
  },
  {
    installed: "an old oxc-resolver and no oxc-parser",
    peers: { parser: "no", resolver: "old" },
    message:
      "valof-lint needs oxc-parser, which valof does not install for you.\n" +
      `${OLD}\n  pnpm add -D oxc-parser oxc-resolver@latest`,
  },
])("with $installed, the command and the plugin say what to install", ({ peers, message }) => {
  expect(cliWithPeers(peers, FIXTURES)).toEqual({ status: 2, stdout: "", stderr: message });
  expect(moduleWithPeers(peers, PLUGIN).stdout).toBe(`Error ${message}\n`);
});

test.each(["parser", "resolver"] as const)(
  "lets another failure to load the %s surface as itself",
  (peer) => {
    const failure = `the ${peer}'s binding failed to load`;
    const { status, stderr } = cliWithPeers({ [peer]: "broken" }, FIXTURES);
    expect(status).toBe(1);
    expect(stderr).toContain(failure);
    expect(stderr).not.toContain("pnpm add");
    expect(moduleWithPeers({ [peer]: "broken" }, PLUGIN).stdout).toBe(
      `Error valof-lint: Error: ${failure}\n`,
    );
  },
);
