import * as lib from "./lib.ts";
import { builder } from "./lib.ts";

export const chain = builder
  .impl(() => ({}))
  .implSeal((v, seal) => seal({ ...v, name: "" }));

export const created = lib.plugin()((b) => b.implSeal((v, seal) => seal({ ...v, name: "" })));

export const satisfied = ((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }))) satisfies lib.Step;
