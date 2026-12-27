import { Enum, type Private, type Unpatchable, Val, type VariantOf } from "valof";

type Age = Val<"Age", number>;

const Age = Val.companion<Age>()
  .option<Private<"create">>()
  .implSeal((n, sealed) => (n < 0 ? undefined : sealed()))
  .implCreate(() => 0)
  .build();

export const zero = (): Age => Val.of<Age>(0);

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
export const Shape = Enum.companion<Shape>()
  .Circle.option<Unpatchable<"r">>()
  .Circle.implSeal((c, sealed) => (c.r < 0 ? undefined : sealed()))
  .build();

export const point = () => Val.of<VariantOf<Shape, "Circle">>({ _tag: "Circle", r: 0 });
