import { Val } from "valof";

type Age = Val<"Age", number>;

const Age = Val.companion<Age>().implSeal((n, seal) => (n < 0 ? undefined : seal(n))).build();

export const zero = (): Age => Val.of<Age>(0);
