import { Enum, type PrivateCreate, type Unpatchable, Val, type VariantOf } from "valof";

type Age = Val<"Age", number>;

const Age = Val.companion<Age>()
  .implSeal((n, seal) => (n < 0 ? undefined : seal(n)))
  .option<PrivateCreate>()
  .build();

export const zero = (): Age => Val.of<Age>(0);

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
export const Shape = Enum.companion<Shape>()
  .Circle.implSeal((c, seal) => (c.r < 0 ? undefined : seal(c)))
  .Circle.option<Unpatchable<"r">>()
  .build();

export const point = () => Val.of<VariantOf<Shape, "Circle">>({ _tag: "Circle", r: 0 });
