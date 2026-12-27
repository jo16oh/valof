import { Val } from "valof";

import type { Order as O } from "./order.js";
// @ts-expect-error `nodenext` rejects a directory import, which a bundler resolves
import type { User as U } from "./user";

export const order = Val.of<O>({ id: "" });
export const user = Val.of<U>({ id: "" });
