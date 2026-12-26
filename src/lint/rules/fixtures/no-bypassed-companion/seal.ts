import { Val } from "valof";

type Age = Val<"Age", number>;

const Age = Val.companion<Age>().implSeal((n, sealed) => (n < 0 ? undefined : sealed())).build();

export const zero = (): Age => Val.of<Age>(0);
