import { Val } from "valof";

import type * as types from "./type.ts";

export const Tags = Val.Record.companion<types.Tags>().build();
