// `.use` under `vp run check-dist --types`: a generic plugin on a Val, a variant and an enum, and an
// inline one that calls every step.
import {
  CompanionPlugin,
  Enum,
  Val,
  type CompanionBuilder,
  type CompanionBuilderState,
} from "valof";

type User = Val<"User", { id: string; name: string; at: number }>;
type Shape = Enum<"Shape", { Circle: { name: string; r: number }; Rect: { w: number } }>;

const checked = CompanionPlugin.create()((b) => b.implSeal((_value, seal) => ({ value: seal() })));

const named = CompanionPlugin.create<{ name: string }>()(
  <S extends CompanionBuilderState & { val: { readonly name: string }; readonly kind: "val" }>(
    b: CompanionBuilder<S>,
  ) =>
    b
      .impl(() => ({ upper: (self, mark: string) => self.name.toUpperCase() + mark }))
      .implAssoc(({ seal }) => ({ again: (payload: S["payload"]) => seal(payload) })),
);

export const User = Val.companion<User>()
  .use(checked)
  .use((b) => b.implCreate((name: string) => ({ id: "a", name, at: 0 })))
  .use(named)
  .use((b) =>
    b.impl(({ patch }) => ({
      touch: (self, at: number) =>
        patch(self, (d) => {
          d.at = at;
        }),
    })),
  )
  .build();

export const Shape = Enum.companion<Shape>()
  .Circle.use(checked)
  .Circle.use(named)
  .use((b) => b.implAssoc(({ seal }) => ({ unit: () => seal({ _tag: "Rect", w: 1 }) })))
  .build();
