type Named = { readonly name: string };
export type Builder = {
  implSeal: (f: (value: Named, seal: (value: Named) => Named) => Named) => Builder;
  impl: (f: () => object) => Builder;
};
export type Step = (b: Builder) => Builder;
export declare const builder: Builder;
export declare function plugin(): (f: Step) => Step;
