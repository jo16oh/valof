import { expect, test } from "vite-plus/test";

import { tsc, version } from "./typescript-lines.ts";

test("names the TypeScript version and the command that ran past the limit", async () => {
  await expect(tsc("typescript-5", { limit: 1 })(["-p", "docs"])).rejects.toThrow(
    `typescript@${version("typescript-5")} did not finish \`tsc -p docs\` in 0.001 s`,
  );
});
