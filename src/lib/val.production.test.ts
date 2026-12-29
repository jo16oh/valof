import { afterAll, describe, expect, test, vi } from "vite-plus/test";

import type { Enum as EnumOf, Self, Trait as TraitOf, Val as Value } from "./index.ts";

const previousNodeEnv = vi.hoisted(() => {
  const previous = process.env["NODE_ENV"];
  process.env["NODE_ENV"] = "production";
  return previous;
});

import { Enum, Trait, Val } from "./index.ts";

afterAll(() => {
  if (previousNodeEnv === undefined) delete process.env["NODE_ENV"];
  else process.env["NODE_ENV"] = previousNodeEnv;
});

describe("Val nocopy in production", () => {
  type Item = Value<"ProductionItem", { label: string }>;
  type Document = Value<
    "ProductionDocument",
    { item: Item; metadata: { version: number }; note: string }
  >;
  const Document = Val.companion<Document>().build();

  test("indexes adopted descendants lazily and preserves an unchanged subtree", () => {
    const item = { label: "kept" } as Item;
    const metadata = { version: 1 } as const;
    const seed = { item, metadata, note: "before" } as const;
    const document = Document.seal.nocopy(seed);

    // This is also a guard that the test loaded val.ts through its production branch.
    expect(Object.isFrozen(seed)).toBe(false);

    const changed = Document.patch(document, (d) => {
      d.note = "after";
    });
    expect(changed.metadata).toBe(metadata);

    // `patch` indexed `item` as an already-owned nested Val. A normal seal can now reuse it.
    expect(Document.seal({ ...changed, note: "again" }).item).toBe(item);
  });

  test("copies an external object introduced by a patch", () => {
    const document = Document.seal.nocopy({
      item: { label: "kept" } as Item,
      metadata: { version: 1 },
      note: "before",
    });
    const external = { version: 2 } as const;

    const changed = Document.patch(document, (d) => {
      d.metadata = external;
    });
    expect(changed.metadata).toEqual(external);
    expect(changed.metadata).not.toBe(external);
  });

  test("adopts the same payload twice and returns the same value", () => {
    const seed = {
      item: { label: "kept" } as Item,
      metadata: { version: 1 },
      note: "before",
    } as const;
    const first = Document.seal.nocopy(seed);

    expect(Document.seal.nocopy(seed)).toBe(first);
  });

  test("copies a frozen payload once, and shares that copy's nodes from then on", () => {
    const seed = Object.freeze({
      item: Object.freeze({ label: "kept" }) as Item,
      metadata: Object.freeze({ version: 1 }),
      note: "before",
    });
    const document = Document.seal.nocopy(seed);

    expect(document).not.toBe(seed);
    expect(document).toEqual(seed);
    expect(
      Document.patch(document, (d) => {
        d.note = "after";
      }).metadata,
    ).toBe(document.metadata);
  });

  test("indexes an adopted graph holding a value sealed elsewhere, and keeps that value", () => {
    type Product = Value<"ProductionProduct", { label: string }>;
    const Product = Val.companion<Product>().build();
    type Cart = Value<"ProductionCart", { product: Product; count: number }>;
    const Cart = Val.companion<Cart>().build();
    const product = Product.seal({ label: "kept" });
    const cart = Cart.seal.nocopy({ product, count: 1 } as const);

    expect(
      Cart.patch(cart, (d) => {
        d.count = 2;
      }).product,
    ).toBe(product);
  });

  test("finishes indexing an adopted graph containing a cycle", () => {
    type Counter = Value<"ProductionCounter", { count: number }>;
    const Counter = Val.companion<Counter>().build();
    const seed: { count: number; self?: unknown } = { count: 1 };
    seed.self = seed;
    const counter = Counter.seal.nocopy(seed);

    const changed = Counter.patch(counter, (d) => {
      d.count = 2;
    });
    expect(changed.count).toBe(2);
  });
});

describe("patch in production", () => {
  // Without the guard, the spread seals an object: a string becomes a character map.
  test("throws on a Val that is not object-shaped", () => {
    type ProductionId = Value<"ProductionId", string>;
    const ProductionId = Val.companion<ProductionId>().build() as unknown as {
      patch: (...args: unknown[]) => unknown;
    };
    expect(() => ProductionId.patch("a1b2c3", () => {})).toThrow(TypeError);
  });

  test("lets a nested node of an adopted value be reused once a seal has indexed it", () => {
    type Meta = { v: number };
    type Doc = Value<"ProductionDoc", { meta: Meta }>;
    const Doc = Val.companion<Doc>().build();
    type Holder = Value<"ProductionHolder", { doc: Doc }>;
    const adopted = Doc.seal.nocopy({ meta: { v: 1 } });
    Val.companion<Holder>().build().seal({ doc: adopted });
    expect(Doc.seal({ meta: adopted.meta }).meta).toBe(adopted.meta);
  });
});

describe("a custom seal in production", () => {
  test("`sealed()` copies the received payload, and adopts it under `nocopy`", () => {
    type Count = Value<"ProductionCount", { n: number }>;
    const Count = Val.companion<Count>()
      .implSeal((c, sealed) => (c.n > 0 ? sealed() : undefined))
      .build();
    const raw = { n: 1 };

    expect(Count.seal(raw)).toEqual({ n: 1 });
    expect(Count.seal(raw)).not.toBe(raw);
    expect(Count.seal.nocopy(raw)).toBe(raw);
  });

  test("a variant with a custom seal and one without both build the variant", () => {
    type Step = EnumOf<"ProductionStep", { Move: { n: number }; Stop: {} }>;
    const Step = Enum.companion<Step>()
      .Move.implSeal((m, sealed) => (m.n > 0 ? sealed() : undefined))
      .build();

    expect(Step.Move.create({ n: 1 })).toEqual({ n: 1, _tag: "Move" });
    expect(Step.Stop.create({})).toEqual({ _tag: "Stop" });
  });
});

describe("implCreate.noseal in production", () => {
  test("skips the custom seal", () => {
    type SectionId = Value<"ProductionSectionId", string>;
    let seals = 0;
    const SectionId = Val.companion<SectionId>()
      .implSeal((_text, sealed): SectionId | undefined => {
        seals += 1;
        return sealed();
      })
      .implCreate.noseal(() => "0123abcd")
      .build();

    expect(SectionId.create()).toBe("0123abcd");
    expect(SectionId.create.nocopy()).toBe("0123abcd");
    expect(seals).toBe(0);
  });
});

describe("a member in production", () => {
  // The check costs nothing there, and a member it would have caught still runs data-first.
  test("hiding its parameters is not checked", () => {
    type Named = Value<"ProductionNamed", { name: string }>;
    const greet = (n: Named, greeting: string) => `${greeting}, ${n.name}`;
    const Named = Val.companion<Named>()
      .impl(() => ({
        greet: (...args: [Named, string]) => greet(...args),
      }))
      .build();
    expect(Named.greet(Named.seal({ name: "bob" }), "Hi")).toBe("Hi, bob");
  });

  test("of `implAssoc` hiding its parameters is not checked either", () => {
    type Money = Value<"ProductionMoney", { cents: number }>;
    const Money = Val.companion<Money>()
      .implAssoc(({ seal }) => ({
        fromCents: (...args: [number]) => seal({ cents: args[0] }),
      }))
      .build();
    expect(Money.fromCents(5)).toEqual({ cents: 5 });
  });
});

describe("an enum variant in production", () => {
  // Without the check, the spread that adds the tag turns a string into a character map.
  test("throws on a payload that is not an object", () => {
    type Signal = EnumOf<"ProductionSignal", { Stop: {}; Go: { speed: number } }>;
    const Signal = Enum.companion<Signal>().build();
    expect(() => Signal.Stop.seal("text" as never)).toThrow(TypeError);
  });
});

describe("a variant's implCreate.noseal in production", () => {
  test("returns the variant without running the seal", () => {
    type Task = EnumOf<"ProductionTask", { Done: { at: number }; Todo: { text: string } }>;
    const Task = Enum.companion<Task>()
      .Done.implSeal((d, sealed) => (d.at > 0 ? sealed() : new RangeError("at must be positive")))
      .Done.implCreate.noseal(() => ({ at: 0 }))
      .build();
    expect(Task.Done.create()).toEqual({ at: 0, _tag: "Done" });
  });
});

describe("a record's trait in production", () => {
  test("is called through the companion and through a box", () => {
    type Sized = TraitOf<
      "ProductionSized",
      {},
      { size: (self: Self) => number; empty: (self: Self) => boolean }
    >;
    const Sized = Trait.companion<Sized>()
      .impl(() => ({ empty: (_s) => false }))
      .build();
    type Tags = Value.Record<"ProductionTags", { [tag: string]: true }, Sized>;
    const Tags = Val.Record.companion<Tags>()
      .implTrait(Sized, ({ keys }) => ({ size: (t) => keys(t).length }))
      .build();
    const tags = Tags.fromEntries([["a", true]]);
    const box = Tags.dyn<Sized>(tags);
    expect([Tags.size(tags), box.size(), box.empty()]).toEqual([1, 1, false]);
    expect(box.value).toBe(tags);
  });
});
