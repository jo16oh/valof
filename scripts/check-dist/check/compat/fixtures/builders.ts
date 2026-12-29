// Every state of every builder, each exported with its type inferred. Where a builder's type loses
// its name, the compiler prints the builder's steps again inside each step. The nesting either
// exceeds what the compiler serializes (TS7056) or is truncated to `/*elided*/ any`, which
// `round-trip.ts` rejects.
import {
  CompanionPlugin,
  Enum,
  Tag,
  Trait,
  Val,
  schema,
  toSchema,
  type CompanionBuilder,
  type CompanionBuilderState,
  type Final,
  type Impl,
  type Private,
  type Self,
  type Unpatchable,
} from "valof";

export type Greetable = Trait<
  "Greetable",
  { name: string },
  { greet: (self: Self) => string; shout: Final<(self: Self) => string> }
>;
export type Plain = Trait<"Plain", { name: string }, { hello: (self: Self) => string }>;

export const traitStart = Trait.companion<Greetable>();
export const traitImpl = traitStart.impl(() => ({ shout: (g) => g.name }));
export const traitImplAssoc = traitImpl.implAssoc(() => ({ a: () => 1 }));
export const traitAssoc = traitStart.implAssoc(() => ({ a: () => 1 }));
const traitAssocImpl = traitAssoc
  .impl(() => ({ shout: (g) => g.name }))
  .implAssoc(() => ({ b: () => 1 }));
export const Greetable = traitAssocImpl.build();
export const Plain = Trait.companion<Plain>().build();

export type User = Val<"User", { id: string }, Greetable & Plain>;
export const valStart = Val.companion<User>();
export const valSeal = valStart.implSeal((_u, sealed) => sealed());
export const valCreate = valSeal.implCreate(() => ({ id: "a", name: "b" }));
export const valNoseal = valSeal.implCreate.noseal(() => ({ id: "a", name: "b" }));
export const valImpl = valCreate.impl(() => ({ rename: (u, name: string) => ({ ...u, name }) }));
export const valTrait = valImpl.implTrait(Greetable, () => ({ greet: (u) => u.name }));
export const valAssoc = valTrait
  .implTrait(Plain, () => ({ hello: (u) => u.name }))
  .implAssoc(() => ({ a: () => 1 }))
  .implAssoc(() => ({ b: () => 1 }));
export const valAssocFirst = valStart.implAssoc(() => ({ a: () => 1 })).impl(() => ({}));
export const User = valAssoc.build();

export type Shape = Enum<"Shape", { Circle: { r: number }; Rect: { w: number } }, Greetable>;
export const enumStart = Enum.companion<Shape>();
export const variantStart = enumStart.Circle;
export const variantSeal = enumStart.Circle.implSeal((_c, sealed) => sealed());
export const variantCreate = variantSeal.Circle.implCreate(() => ({ r: 1, name: "c" }));
export const variantNoseal = enumStart.Circle.implCreate.noseal(() => ({ r: 1, name: "c" }));
export const variantImpl = variantCreate.Circle.impl(() => ({ d: (c) => c.r * 2 }));
export const variantDone = variantImpl.Circle.implAssoc(() => ({ unit: () => 1 }));
export const variantDoneSteps = variantDone.Circle;
export const variantAssoc = variantDone.Rect.implAssoc(() => ({ a: () => 1 })).Rect.implAssoc(
  () => ({ b: () => 1 }),
);
export const enumImpl = variantAssoc.impl(() => ({ tag: (s) => s._tag }));
export const enumTrait = enumImpl.implTrait(Greetable, () => ({ greet: (s) => s.name }));
export const enumAssoc = enumTrait
  .implAssoc(() => ({ a: () => 1 }))
  .implAssoc(() => ({ b: () => 1 }));
export const Shape = enumAssoc.build();

export type Event = Enum<"Event", { Click: { x: number }; Key: { code: string } }, Tag<"kind">>;
export const tagStart = Enum.companion<Event>();
export const tagged = tagStart.tag("kind");
export const Event = tagged.Click.implSeal((_c, sealed) => sealed()).build();

export type Animal = Enum<"Animal", { Dog: Plain; Cat: { lives: number } }>;
export const variantTrait = Enum.companion<Animal>().Dog.implTrait(Plain, () => ({
  hello: (d) => d.name,
}));
export const Animal = variantTrait.build();

export const named = CompanionPlugin.create<{ name: string }>()((b) =>
  b
    .implSeal((_value, sealed) => ({ sealed: sealed() }))
    .impl(() => ({ upper: (self) => self.name.toUpperCase() })),
);
export const greets = CompanionPlugin.create<Impl<Greetable>, "enum">()((b) =>
  b.implTrait(Greetable, () => ({ greet: (s) => s.name })),
);
export type Scores = Val.Record<"Scores", { [key: string]: number }>;
export const totals = CompanionPlugin.create<Record<string, number>>()((b) =>
  b.impl(({ values }) => ({ count: (self) => values(self).length })),
);
export const scoresUsed = Val.Record.companion<Scores>().use(totals);
export const Scores = scoresUsed.build();
export type Pet = Val<"Pet", { name: string }>;
export const petUsed = Val.companion<Pet>().use(named);
export const Pet = petUsed.build();
export const variantUsed = enumStart.Circle.use(named);
export const enumUsed = variantUsed.use((b) => b.implAssoc(() => ({ two: () => 2 }))).use(greets);
export const Used = enumUsed.build();
export const restricted = CompanionPlugin.create<{ name: string }>()((b) =>
  b.option<Private<"seal"> | Unpatchable<"name">>(),
);
export const satisfied = ((b) =>
  b.impl(() => ({ lower: (self) => self.name.toLowerCase() }))) satisfies CompanionPlugin<{
  name: string;
}>;
export const PetSatisfied = Val.companion<Pet>().use(satisfied).build();
export const petOption = Val.companion<Pet>().option<Private<"seal"> | Unpatchable<"name">>();
// `build` waits for the steps that register the hidden members.
export const petPending = Val.companion<Pet>().option<Private<"lower">>();
export const PetPending = petPending
  .impl(() => ({ lower: (self) => self.name.toLowerCase() }))
  .build();
export const variantPending = enumStart.Circle.option<Private<"area">>();
export const enumPending = enumStart.option<Private<"two">>();
export const petRestricted = Val.companion<Pet>().use(restricted);
export const PetRestricted = petRestricted.build();
export const scoresOption = Val.Record.companion<Scores>().option<Private<"create">>();
export const variantOption = enumStart.Circle.option<Private<"create"> | Unpatchable<"r">>();
export const enumOption = enumStart
  .option<Private<"seal"> | Unpatchable<"name">>()
  .Circle.option<Private<"create"> | Unpatchable<"r">>()
  .use(greets);
export const Restricted = enumOption.build();
export const petNoseal = Val.companion<Pet>().use((b) =>
  b.implCreate.noseal(() => ({ name: "Tama" })),
);
export const PetNoseal = petNoseal.build();

type PetRaw = { name: string };
type CircleRaw = { _tag: "Circle"; r: number; name: string };
declare const PetSchema: Parameters<typeof schema<never, PetRaw, PetRaw>>[0];
declare const CircleSchema: Parameters<typeof schema<never, CircleRaw, CircleRaw>>[0];
export const petSchema = Val.companion<Pet>().use(schema(PetSchema, (result) => ({ result })));
export const petSchemaCreate = petSchema.implCreate(() => ({ name: "Tama" }));
export const PetSchemed = petSchemaCreate.build();
export const petFromRaw = PetSchemed.fromRaw;
export const variantSchema = enumStart.Circle.use(schema(CircleSchema));
export const petStandard = toSchema(Val.companion<Pet>().use(schema(PetSchema)).build());
// The declared input holds the record's own keys.
export type Headers = Val.Record<"Headers", { [key: `x-${string}`]: { a: number }[] }>;
type Lines = { a: number }[];
declare const HeadersSchema: Parameters<
  typeof schema<never, Record<string, Lines>, Record<`x-${string}`, Lines>>
>[0];
export const headersStandard = toSchema(
  Val.Record.companion<Headers>().use(schema(HeadersSchema)).build(),
);
// Not exported. The declaration writes out a key that is a Val, and `Equal` tells it from the alias,
// although each type is assignable to the other.
type Sku = Val<"Sku", string>;
type Stock = Val.Record<"Stock", { [sku: Sku]: number }>;
declare const StockSchema: Parameters<
  typeof schema<never, Record<string, number>, Record<Sku, number>>
>[0];
const stockStandard = toSchema(Val.Record.companion<Stock>().use(schema(StockSchema)).build());
type Depot = Val<"Depot", { stock: Stock }>;
// As ArkType infers the schema of an object that holds another schema, with each type written out.
type Standard<I, O> = Parameters<typeof schema<never, I, O>>[0];
type Flat<T> = T extends object ? { [K in keyof T]: Flat<T[K]> } : T;
declare const holding: <K extends string, I, O>(
  key: K,
  standard: Standard<I, O>,
) => Standard<{ [P in K]: Flat<I> }, { [P in K]: O }>;
export type Request = Val<"Request", { headers: Headers }>;
export const Request = Val.companion<Request>()
  .use(schema(holding("headers", headersStandard)))
  .build();
Val.companion<Depot>().use(schema(holding("stock", stockStandard)));
export const VariantSchemed = variantSchema
  .implTrait(Greetable, () => ({ greet: (s) => s.name }))
  .build();
export const withPet = <
  S extends CompanionBuilderState & { readonly kind: "val"; payload: PetRaw },
>(
  b: CompanionBuilder<S>,
) => b.implAssoc(() => ({ zero: () => 0 }));
export const PetBoth = petSchema.use(withPet).build();
export const stated = <S extends CompanionBuilderState<Record<string, number>, "record">>(
  b: CompanionBuilder<S>,
) => b.impl(({ values }) => ({ size: (self) => values(self).length }));
export const Stated = Val.Record.companion<Scores>().use(stated).build();
