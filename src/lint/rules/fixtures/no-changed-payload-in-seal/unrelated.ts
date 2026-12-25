// Another library's builder, with steps of the same names.
type Named = { readonly name: string };
type Builder = {
  implSeal: (f: (value: Named, seal: (value: Named) => Named) => Named) => Builder;
  impl: (f: (gates: { seal: (value: Named) => Named }) => object) => Builder;
  use: (f: (b: Builder) => Builder) => Builder;
};
type CompanionPlugin = (b: Builder) => Builder;
declare namespace Val {
  type CompanionBuilder<S> = Builder & { state?: S };
}
declare function createCompanionPlugin(): (f: CompanionPlugin) => CompanionPlugin;
declare const Val: { companion: () => Builder };
declare const kit: { createCompanionPlugin: typeof createCompanionPlugin };
declare const builder: Builder;

export const own = builder
  .implSeal((v, seal) => seal({ ...v, name: "" }))
  .impl(({ seal }) => ({ clear: (v: Named) => seal({ ...v, name: "" }) }));

export const created = createCompanionPlugin()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })),
);

export const satisfied = ((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }))) satisfies CompanionPlugin;

export const annotated = <S>(b: Val.CompanionBuilder<S>) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }));

export const used = builder.use((b) => b.implSeal((v, seal) => seal({ ...v, name: "" })));

export const companion = Val.companion().implSeal((v, seal) => seal({ ...v, name: "" }));

export const member = kit.createCompanionPlugin()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })),
);
