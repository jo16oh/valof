import { Enum, type Private, Val } from "valof";

type Label = Val<"Label", string>;
export const Label = Val.companion<Label>()
  .option<Private<"create">>()
  .impl(() => {
    const suffix = "!";
    return { loud: (l) => l + suffix };
  })
  .build();
export const read = Label.loud;

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
const Shape = Enum.companion<Shape>()
  .Circle.option<Private<"create">>()
  .Circle.impl(() => {
    const two = 2;
    return { diameter: (c) => c.r * two };
  })
  .build();
export const readVariant = Shape.Circle.diameter;
