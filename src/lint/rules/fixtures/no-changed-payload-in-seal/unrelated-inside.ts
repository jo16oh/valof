import { createCompanionPlugin, Val } from "valof";
import * as valof from "valof";

// Another library's builder, beside a companion and inside a plugin.
type Named = { readonly name: string };
type Builder = {
  implSeal: (f: (value: Named, seal: (value: Named) => Named) => Named) => Builder;
  impl: (f: (gates: { seal: (value: Named) => Named }) => object) => Builder;
  use: (f: (b: Builder) => Builder) => Builder;
};
declare const builder: Builder;
type User = Val<"User", { name: string }>;

export const inPlugin = createCompanionPlugin<Named>()((b) => {
  const other = builder
    .implSeal((v, seal) => seal({ ...v, name: "" }))
    .impl(({ seal }) => ({ clear: (v: Named) => seal({ ...v, name: "" }) }));
  return b.impl(() => ({ other: (_self) => other }));
});

export const inUse = Val.companion<User>()
  .use((b) => {
    builder.implSeal((v, seal) => seal({ ...v, name: "" }));
    return b;
  })
  .build();

export const inMember = Val.companion<User>()
  .implAssoc(() => ({ other: () => builder.implSeal((v, seal) => seal({ ...v, name: "" })) }))
  .build();

// `b` holds a companion's builder here, and another library's below.
export function held() {
  const b = Val.companion<User>();
  return b.build();
}
export const sameName = builder.use((b) => b.implSeal((v, seal) => seal({ ...v, name: "" })));

const Kit = Val.companion<User>()
  .implAssoc(() => ({ kit: () => builder }))
  .build();
export const returned = Kit.kit().implSeal((v, seal) => seal({ ...v, name: "" }));
export const inline = Val.companion<User>()
  .implAssoc(() => ({ kit: () => builder }))
  .build()
  .kit()
  .implSeal((v, seal) => seal({ ...v, name: "" }));

// A parameter shadows the import.
type Creates = () => (f: (b: Builder) => Builder) => Builder;
export const shadowedVal = (Val: { companion: () => Builder }) =>
  Val.companion().implSeal((v, seal) => seal({ ...v, name: "" }));
export const shadowedCreate = (createCompanionPlugin: Creates) =>
  createCompanionPlugin()((b) => b.implSeal((v, seal) => seal({ ...v, name: "" })));
export const shadowedNamespace = (valof: { createCompanionPlugin: Creates }) =>
  valof.createCompanionPlugin()((b) => b.implSeal((v, seal) => seal({ ...v, name: "" })));
export type Imported = valof.Payload<{ name: string }>;
