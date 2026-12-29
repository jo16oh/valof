// Exports the book does not show. Each inferred type references a type or key no entry exports, so
// its `.d.ts` emits only when the package exposes that type by a path a consumer can import, or
// when the type is written by an exported name.
import {
  Enum,
  equals,
  Tag,
  Trait,
  Val,
  type Final,
  type Impl,
  type Payload,
  type Private,
  type Rec,
  type Self,
  type Unpatchable,
  type VariantsOf,
} from "valof";

export type Greetable = Trait<
  "Greetable",
  { name: string },
  { greet: (self: Self) => string; shout: Final<(self: Self) => string> }
>;
export const greetableBuilder = Trait.companion<Greetable>().impl(() => ({
  greet: (g) => g.name,
  shout: (g) => g.name.toUpperCase(),
}));
export const Greetable = greetableBuilder.build();

export type User = Val<"User", { id: string }, Greetable>;
export const userBuilder = Val.companion<User>().implTrait(Greetable);
export const User = userBuilder.build();
export const user = User.seal({ id: "a", name: "alice" });
export const boxed = User.dyn<Greetable>(user);
export const partial = (u: User): Partial<User> => u;
// A member taken off a companion.
export const userSeal = User.seal;
export const userNocopy = User.seal.nocopy;
export const userPatch = User.patch;

export type Session = Val<"Session", { id: string; token: string }>;
export const Session = Val.companion<Session>()
  .option<Private<"seal"> | Unpatchable<"id">>()
  .implCreate(() => ({ id: crypto.randomUUID(), token: "t" }))
  .build();
export const Unsealed = Val.companion<Session>()
  .implCreate.noseal(() => ({ id: "s", token: "t" }))
  .build();

export type Token = Val<"Token", { value: string }>;
export const Token = Val.companion<Token>()
  .option<Private<"create">>()
  .implCreate(() => ({ value: "t" }))
  .build();
// What each `Private` leaves. The published class keeps the names it was given.
export const tokenSeal = Token.seal;
export const sessionCreate = Session.create;

export type Tree = Val<"Tree", { value: number; children: Rec<Tree>[] }>;
export const Tree = Val.companion<Tree>().build();
export const children = (tree: Tree) => tree.children;
// `any` in the `.d.ts` where the payload a `Rec` references has no name.
export const treePayload = (tree: Tree) => Val.unwrap(tree);
export type Expr = Enum<"Expr", { Num: { n: number }; Neg: { of: Rec<Expr> } }>;
export const exprPayload = (expr: Expr) => Val.unwrap(expr);
// Generic in the Val, so the `.d.ts` writes the conditional type that computes the payload.
export const payload = <V extends Tree | User>(value: V) => Val.unwrap(value);

export type Shape = Enum<"Shape", { Circle: { r: number }; Rect: { w: number } }, Greetable>;
export const shapeBuilder = Enum.companion<Shape>()
  .Circle.impl(() => ({ diameter: (c) => c.r * 2 }))
  .implTrait(Greetable, () => ({ greet: (s) => s._tag }));
export const Shape = shapeBuilder.build();
export const byTag = Shape[Tag];
export const circle = Shape.Circle;

// One variant is a member type, not a union, so the alias reaches the `.d.ts` only where the enum's
// phantom sits outside the indexed access.
export type Lonely = Enum<"Lonely", { Only: { n: number } }>;
export const Lonely = Enum.companion<Lonely>()
  .Only.impl(() => ({ double: (o) => o.n * 2 }))
  .build();
export const only = Lonely.Only.create({ n: 1 });
export const unwrap = (lonely: Lonely) => Lonely.match(lonely, { Only: (o) => o });

export type Money = Val<"Money", { cents: number }>;
export const Money = Val.companion<Money>()
  .implAssoc(({ seal }) => ({ fromCents: (cents: number) => seal({ cents }) }))
  .build();
export const Sized = Enum.companion<Shape>()
  .Circle.implAssoc(({ create }) => ({ unit: () => create({ name: "c", r: 1 }) }))
  .implAssoc(({ seal }) => ({ rect: (w: number) => seal({ _tag: "Rect", name: "r", w }) }))
  .implTrait(Greetable, () => ({ greet: (s) => s._tag }))
  .build();
export const Greeting = Trait.companion<Greetable>()
  .implAssoc(() => ({ names: (gs: readonly Impl<Greetable>[]) => gs.map((g) => g.name) }))
  .build();

// Written by name, so each import above fails once the root stops exporting it.
export type ShapeVariants = VariantsOf<Shape>;

// Types that reference themselves, with fields the union rules compare. Emitting and re-reading
// their declarations raised TS2615 until `Meets` stopped opening a pair of `Rec`s.
export type Chain = Enum<"Chain", { Link: { head: number; tail: Rec<Chain> }; End: { end: true } }>;
export type Ledger = Val<
  "Ledger",
  {
    shape: Shape | null;
    owner: User | null;
    next: Rec<Ledger> | null;
    chain: Chain;
    rows: { user: User }[];
    pairs: { x: Rec<Ledger>; t: 1 }[] | { x: Rec<Ledger>; t: 2 }[];
  }
>;
export const Ledger = Val.companion<Ledger>().build();
export type LedgerRow = Payload<{ owner: User | null; next: Rec<Ledger> | null }>;

// A helper generic in the Val on its outer call. TypeScript infers the Val without its alias, so the
// `.d.ts` writes the Val's phantom out.
declare function sealing<V, O>(): (
  input: O,
  sealed: () => V,
) => { ok: true; value: V } | { ok: false };
export type Name = Val<"Name", { text: string }>;
export const Name = Val.companion<Name>().implSeal(sealing()).build();
export const named = Name.seal({ text: "a" });
export type Prices = Val.Record<"Prices", { [key: string]: number }>;
export const Prices = Val.Record.companion<Prices>().implSeal(sealing()).build();
export const priced = Prices.fromEntries([["a", 1]]);
export type Counted = Trait<"Counted", Record<never, never>, { count: (self: Self) => number }>;
export const Counted = Trait.companion<Counted>().build();
export type Stocked = Val.Record<"Stocked", { [key: string]: number }, Counted>;
export const Stocked = Val.Record.companion<Stocked>()
  .implSeal(sealing())
  .implTrait(Counted, ({ keys }) => ({ count: (s) => keys(s).length }))
  .build();
export const stocked = Stocked.fromEntries([["a", 1]]);
export const boxedStock = (stock: Stocked) => Stocked.dyn<Counted>(stock);
// A record and the Val it holds reference each other. With the record declared first, a circular
// declaration is an error on TypeScript 5 and 6 alone.
export type Shelf = Val.Record<"Shelf", { [key: string]: Book }>;
export type Book = Val<"Book", { shelf: Rec<Shelf> | null }>;
export const Shelf = Val.Record.companion<Shelf>().build();
export type CountedShelf = Val.Record<"CountedShelf", { [key: string]: CountedBook }, Counted>;
export type CountedBook = Val<"CountedBook", { shelf: Rec<CountedShelf> | null }>;
export type Titled = Val<"Titled", { id: string }, Greetable>;
export const Titled = Val.companion<Titled>().implSeal(sealing()).implTrait(Greetable).build();
export const titled = Titled.seal({ id: "a", name: "alice" });
export const SealedCircle = Enum.companion<Shape>()
  .Circle.implSeal(sealing())
  .implTrait(Greetable, () => ({ greet: (s) => s.name }))
  .build();
export const sealedCircle = SealedCircle.Circle.seal({ r: 1, name: "c", _tag: "Circle" });

// Its type references `AnyVal`, which the root does not export.
export const same = equals;
