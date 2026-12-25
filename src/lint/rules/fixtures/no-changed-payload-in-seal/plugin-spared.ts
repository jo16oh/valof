import { createCompanionPlugin, Val } from "valof";

type Named = { readonly name: string };
type Optional = Val.CompanionBuilderState & { kind: "val"; payload: { readonly name?: string } };
declare function log(value: Named): void;

export const copied = createCompanionPlugin<Named>()((b) => b.implSeal((v, seal) => seal({ ...v })));

export const defaulted = <S extends Optional>(b: Val.CompanionBuilder<S>) =>
  b.implSeal((v, seal) => seal({ name: "x", ...v }));

export const logged = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => {
    log({ ...v, name: "" });
    return seal(v);
  }),
);

export const passed = createCompanionPlugin<Named>()((b) =>
  b.impl(({ seal }) => ({
    through: (_self, seal: (value: Named) => Named, value: Named) => seal({ ...value, name: "" }),
  })),
);

type User = Val<"User", { name: string }>;
export const User = Val.companion<User>()
  .use((b) => b.implSeal((v, seal) => seal({ ...v, name: v.name.trim() })))
  .build();

const DEFAULTS = { name: "x" };
export const restored = <S extends Optional>(b: Val.CompanionBuilder<S>) =>
  b.implSeal((v, seal) => seal({ ...DEFAULTS, name: "y", ...v }));

type Row = Val<"Row", { name: string; n: number }>;
const Row = Val.companion<Row>().build();
export const other = createCompanionPlugin<Named>()((b) =>
  b.impl((supplied) => ({ row: (self) => Row.seal({ ...self, name: "", n: 0 }) })),
);

export const creates = <
  S extends Val.CompanionBuilderState & { kind: "val"; create: (value: Named) => unknown },
>(
  b: Val.CompanionBuilder<S>,
) =>
  b
    .implAssoc(({ create }) => ({ blank: (v: Named) => create({ ...v, name: "" }) }))
    .implAssoc((supplied) => ({ clear: (v: Named) => supplied.create({ ...v, name: "" }) }));

type RowState = Val.CompanionBuilderState & { val: Row; payload: { name: string; n: number } };
export function known(b: Val.CompanionBuilder<RowState>) {
  return b.implSeal((v, seal) => seal({ ...v, n: 0 }));
}

export const built = createCompanionPlugin<Named>()((b) => {
  const Row = Val.companion<Row>()
    .use((c) => c.implSeal((row, seal) => seal({ ...row, n: 0 })))
    .build();
  return b.impl(() => ({ row: (self) => Row.seal({ name: self.name, n: 1 }) }));
});

export const written = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ name: "" } as typeof v)),
);

export function knownInside<S extends Val.CompanionBuilderState & { payload: Named }>(_: S["payload"]) {
  return (b: Val.CompanionBuilder<RowState>) => b.implSeal((v, seal) => seal({ ...v, n: 0 }));
}

export const unrelated = createCompanionPlugin<Named>()((b) =>
  b.impl((_supplied) => ({
    through: (_self, held: { seal: (value: Named) => Named }, value: Named) => {
      const { seal } = held;
      return seal({ ...value, name: "" });
    },
  })),
);

export const guarded = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...(v.name && {}), name: v.name } as typeof v)),
);
