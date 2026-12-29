import { describe, expect, expectTypeOf, test } from "vite-plus/test";

import {
  CompanionPlugin,
  Enum,
  schema,
  Tag,
  Trait,
  Val,
  type CompanionBuilder,
  type CompanionBuilderState,
  type Final,
  type Impl,
  type Private,
  type Self,
  type Unpatchable,
  type VariantOf,
} from "./index.ts";
import type { Requirable } from "./plugin.ts";
import type { Invalid } from "./val.ts";

type Ok<T> = { readonly ok: true; readonly value: T } | { readonly ok: false };
const ok = <T>(value: T): Ok<T> => ({ ok: true, value });

type User = Val<"PluginUser", { id: string; name: string }>;
const ada = { id: "1", name: "Ada" };

type Shape = Enum<"PluginShape", { Circle: { r: number }; Square: { side: number } }>;

type Scores = Val.Record<"PluginScores", { [key: string]: number }>;

/** Registers a seal that returns a result. */
const result = <S extends CompanionBuilderState>(b: CompanionBuilder<S>) =>
  b.implSeal((_value, sealed): Ok<S["sealed"]> => ok(sealed()));

/** Adds one member that takes the Val, and one that calls the seal. */
const named = <
  S extends CompanionBuilderState & { val: { readonly name: string }; readonly kind: "val" },
>(
  b: CompanionBuilder<S>,
) =>
  b
    .impl(() => ({ shout: (self, mark: string) => `${self.name}${mark}` }))
    .implAssoc(({ seal }) => ({ remake: (payload: S["payload"]) => seal(payload) }));

describe("a Val's `use`", () => {
  test("registers a generic plugin's seal, whose return reaches `seal` and `patch`", () => {
    const User = Val.companion<User>().use(result).build();

    expect(User.seal(ada)).toEqual({ ok: true, value: ada });
    expectTypeOf(User.seal(ada)).toEqualTypeOf<Ok<User>>();
    const user = Val.of<User>(ada);
    const renamed = User.patch(user, (d) => {
      d.name = "Grace";
    });
    expect(renamed).toEqual({ ok: true, value: { id: "1", name: "Grace" } });
    expectTypeOf(renamed).toEqualTypeOf<Ok<User>>();
  });

  test("adds members, which are called with the Val first or last", () => {
    const User = Val.companion<User>().use(named).build();
    const user = User.seal(ada);

    expect(User.shout(user, "!")).toBe("Ada!");
    expect(User.shout("!")(user)).toBe("Ada!");
    expect(User.remake(ada)).toEqual(ada);
    expectTypeOf(User.remake).returns.toEqualTypeOf<User>();
  });

  test("a plugin receives what the steps before it registered", () => {
    const User = Val.companion<User>()
      .implSeal((value, sealed) => (value.name === "" ? undefined : ok(sealed())))
      .implCreate((name: string) => ({ id: "new", name }))
      .use((b) =>
        b.implAssoc(({ seal, create }) => ({
          named: (name: string) => seal({ id: "a", name }),
          anonymous: () => create("anonymous"),
        })),
      )
      .build();

    expect(User.named("")).toBeUndefined();
    expect(User.anonymous()).toEqual({ ok: true, value: { id: "new", name: "anonymous" } });
    expectTypeOf(User.named).returns.toEqualTypeOf<Ok<User> | undefined>();
    expectTypeOf(User.anonymous).returns.toEqualTypeOf<Ok<User> | undefined>();
  });

  test("the companion's own `impl` comes before and after a plugin's, and each keeps its members", () => {
    const User = Val.companion<User>()
      .impl(() => ({ size: (user) => user.name.length }))
      .use(named)
      .impl(() => ({ initial: (user) => user.name.charAt(0) }))
      .build();
    const user = User.seal(ada);

    expect([User.size(user), User.shout(user, "?"), User.initial(user)]).toEqual([3, "Ada?", "A"]);
  });

  test("a step receives the members of the plugins before it, on the chain and inside a plugin", () => {
    type Prices = Trait<"PluginPrices", { cents: number }, { price: (self: Self) => string }>;
    const Prices = Trait.companion<Prices>().build();
    type Priced = Val<"PluginPriced", Record<never, never>, Prices>;
    const sized = <
      S extends CompanionBuilderState & {
        val: { readonly name: string };
        readonly kind: "val";
      },
    >(
      b: CompanionBuilder<S>,
    ) =>
      b
        .use(named)
        .impl(({ shout }) => ({
          size: (self) => shout(self, "!").length,
          asked: (self) => shout("?")(self),
        }))
        .implAssoc(({ remake, size }) => ({
          measure: (self: S["val"], payload: S["payload"]) =>
            [size(self), remake(payload)] as const,
        }));
    const User = Val.companion<User>()
      .use(sized)
      .impl(({ shout, size, remake }) => ({
        summary: (user) => `${shout(user, ":")}${size(remake(user))}`,
      }))
      .build();
    const user = User.seal(ada);

    expect([User.measure(user, ada), User.asked(user), User.summary(user)]).toEqual([
      [4, ada],
      "Ada?",
      "Ada:4",
    ]);
    expectTypeOf(User.measure(user, ada)[1]).toEqualTypeOf<User>();
    Val.companion<User>().use((b) =>
      // @ts-expect-error `shout` takes the Val and a string
      b.use(named).impl(({ shout }) => ({ bad: (u) => shout(u, 1) })),
    );
    Val.companion<Priced>().use((b) =>
      b
        .impl(() => ({ cost: (i) => i.cents }))
        .implTrait(Prices, ({ cost }) => ({ price: (i) => `${cost(i)}` })),
    );
    // @ts-expect-error `late` is not registered yet
    Val.companion<User>().use((b) => b.impl(({ late }) => ({ early: (_user) => late })));
  });

  test("a step that returns no member takes no name, inside a plugin and after it", () => {
    const User = Val.companion<User>()
      .use((b) =>
        b
          .impl(() => ({}))
          .implAssoc(() => ({}))
          .impl(() => ({ size: (user) => user.name.length })),
      )
      .use((b) => b.impl(() => ({})))
      .impl(() => ({ initial: (user) => user.name.charAt(0) }))
      .build();
    const user = User.seal(ada);

    expect([User.size(user), User.initial(user)]).toEqual([3, "A"]);
  });

  test("a plugin applies others", () => {
    const both = <
      S extends CompanionBuilderState & {
        val: { readonly name: string };
        readonly kind: "val";
      },
    >(
      b: CompanionBuilder<S>,
    ) => b.use(result).use(named);
    const User = Val.companion<User>().use(both).build();

    expect(User.remake(ada)).toEqual({ ok: true, value: ada });
    expectTypeOf(User.remake).returns.toEqualTypeOf<Ok<User>>();
  });

  test("a plugin's `implCreate` gives `create`, and `noseal` skips the seal", () => {
    const User = Val.companion<User>()
      .use(result)
      .use((b) => b.implCreate((name: string) => ({ id: "new", name })))
      .build();
    const Fixed = Val.companion<User>()
      .use((b) => b.use(result).implCreate.noseal(() => ada))
      .build();

    expect(User.create("Ada")).toEqual({ ok: true, value: { id: "new", name: "Ada" } });
    expectTypeOf(User.create).parameters.toEqualTypeOf<[name: string]>();
    expectTypeOf(User.create("Ada")).toEqualTypeOf<Ok<User>>();
    expect(Fixed.create()).toEqual(ada);
    expectTypeOf(Fixed.create()).toEqualTypeOf<User>();
  });

  test("implements a trait the Val declares", () => {
    type Greet = Trait<"PluginGreet", { name: string }, { greet: (self: Self) => string }>;
    const Greet = Trait.companion<Greet>().build();
    type Cat = Val<"PluginCat", { age: number }, Greet>;
    const greets = <S extends CompanionBuilderState & { val: Impl<Greet> }>(
      b: CompanionBuilder<S>,
    ) => b.implTrait(Greet, () => ({ greet: (self) => `I am ${self.name}` }));
    const Cat = Val.companion<Cat>().use(greets).build();
    const tama = Cat.seal({ name: "Tama", age: 3 });

    expect(Cat.greet(tama)).toBe("I am Tama");
    expect(Cat.dyn<Greet>(tama).greet()).toBe("I am Tama");
    // @ts-expect-error a User has a `name`, and does not declare the trait
    Val.companion<User>().use(greets);
    Val.companion<User>().use(
      // @ts-expect-error nor may a plugin that asks for nothing implement it
      <S extends CompanionBuilderState>(b: CompanionBuilder<S>) =>
        b.implTrait(Greet, () => ({ greet: (_self) => "" })),
    );
  });

  test("`Private` hides what a plugin registered", () => {
    const User = Val.companion<User>()
      .option<Private<"seal" | "create">>()
      .use((b) => b.implCreate(() => ada).implAssoc(({ create }) => ({ make: () => create() })))
      .build();

    expect(User.make()).toEqual(ada);
    expectTypeOf(User).not.toHaveProperty("seal");
    expectTypeOf(User).not.toHaveProperty("create");
  });

  test("the builder inside a plugin has no `build`", () => {
    const User = Val.companion<User>()
      .use((b) => {
        // @ts-expect-error a plugin returns the builder, not a built companion
        expect(b.build).toBeUndefined();
        expect("build" in b).toBe(false);
        const stepped = b.implAssoc(() => ({ one: () => 1 }));
        expect("build" in stepped).toBe(false);
        return stepped;
      })
      .build();

    expect(User.one()).toBe(1);
  });
});

describe("a plugin's `option`", () => {
  const identified = CompanionPlugin.create<{ readonly id: string }>()((b) =>
    b.option<Private<"seal"> | Unpatchable<"id">>().implAssoc(({ seal }) => ({ remake: seal })),
  );

  test("hides a name and restricts `patch`, together with the chain's own options", () => {
    const User = Val.companion<User>()
      .option<Private<"create"> | Unpatchable<"name">>()
      .implCreate(() => ada)
      .use(identified)
      .impl(({ patch }) => ({
        moved: (self) =>
          patch(self, (d) => {
            // @ts-expect-error the plugin's key
            d.id = "2";
            // @ts-expect-error and the chain's
            d.name = "";
          }),
      }))
      .build();

    expectTypeOf(User).not.toHaveProperty("seal");
    expectTypeOf(User).not.toHaveProperty("create");
    User.patch(User.remake(ada), (d) => {
      // @ts-expect-error the plugin's key
      d.id = "2";
      // @ts-expect-error and the chain's
      d.name = "";
    });
  });

  test("comes before the plugin's seal and the member it hides", () => {
    const tidied = CompanionPlugin.create<{ readonly name: string }>()((b) =>
      b
        .option<Private<"seal" | "initial">>()
        .implSeal((_value, sealed) => ok(sealed()))
        .impl(() => ({ initial: (self) => self.name.slice(0, 1) }))
        .impl(({ initial }) => ({ badge: (self) => `${initial(self)}.` })),
    );
    const User = Val.companion<User>().use(tidied).build();

    expect(User.badge(Val.of<User>(ada))).toBe("A.");
    expectTypeOf(User).not.toHaveProperty("initial");
    expectTypeOf(User).not.toHaveProperty("seal");
  });

  test("a nested plugin's options reach the companion", () => {
    const outer = CompanionPlugin.create<{ readonly id: string }>()((b) =>
      b.option<Private<"remake">>().use(identified),
    );
    const User = Val.companion<User>().use(outer).build();

    expectTypeOf(User).not.toHaveProperty("seal");
    expectTypeOf(User).not.toHaveProperty("remake");
    User.patch(Val.of<User>(ada), (d) => {
      d.name = "Grace";
      // @ts-expect-error `id` is `Unpatchable`
      d.id = "2";
    });
  });

  test("restricts the `patch` that the plugin's steps and the plugins it uses receive", () => {
    Val.companion<User>()
      .option<Unpatchable<"name">>()
      .use((b) =>
        b
          .option<Unpatchable<"id">>()
          .use((c) =>
            c.impl(({ patch }) => ({
              a: (self) =>
                patch(self, (d) => {
                  // @ts-expect-error the plugin's key
                  d.id = "";
                  // @ts-expect-error and the chain's
                  d.name = "";
                }),
            })),
          )
          .impl(({ patch }) => ({
            b: (self) =>
              patch(self, (d) => {
                // @ts-expect-error the plugin's key
                d.id = "";
                // @ts-expect-error and the chain's
                d.name = "";
              }),
          })),
      );
  });

  test("leaves the other keys of `patch` writable, in the plugin and in one after it", () => {
    const User = Val.companion<User>()
      .use((b) =>
        b.option<Unpatchable<"id">>().impl(({ patch }) => ({
          rename: (self, name: string) =>
            patch(self, (d) => {
              d.name = name;
            }),
        })),
      )
      .use((b) =>
        b.impl(({ patch }) => ({
          clear: (self) =>
            patch(self, (d) => {
              d.name = "";
            }),
        })),
      )
      .build();
    const user = User.seal(ada);

    expect(User.rename(user, "Grace")).toEqual({ id: "1", name: "Grace" });
    expect(User.clear(user)).toEqual({ id: "1", name: "" });
  });

  test("a plugin that only adds options leaves the steps as they were", () => {
    const hidesVal = CompanionPlugin.create()((b) => b.option<Private<"seal">>());
    const hidesEnum = CompanionPlugin.create<unknown, "enum">()((b) => b.option<Private<"seal">>());
    const u = Val.companion<User>();
    const b = Enum.companion<Shape>();
    type Late = Invalid<"write `.option` once, before the steps it restricts">;

    u.use(hidesVal)
      .option<Unpatchable<"id">>()
      .implSeal((_u, sealed) => sealed());
    expectTypeOf(u.use(hidesVal).option<Unpatchable<"id">>().option).toEqualTypeOf<Late>();

    b.use(hidesEnum)
      .option<Unpatchable<"r">>()
      .Circle.implSeal((_c, sealed) => sealed());
    expectTypeOf(b.use(hidesEnum).option<Unpatchable<"r">>().option).toEqualTypeOf<Late>();
    expectTypeOf(
      b.Circle.impl(() => ({ size: (c) => c.r })).use(hidesEnum).option,
    ).toEqualTypeOf<Late>();
  });

  test("comes once and first in the plugin, whatever the chain or another plugin took before it", () => {
    const sealed = Val.companion<User>().use(result);
    const User = sealed
      .use((b) =>
        b
          .option<Private<"seal" | "make"> | Unpatchable<"id">>()
          .implCreate(() => ada)
          .implAssoc(({ create }) => ({ make: (): Ok<User> => create() })),
      )
      .build();
    type Late = Invalid<"write `.option` once, before the steps it restricts">;

    expectTypeOf(User).not.toHaveProperty("seal");
    expectTypeOf(User).not.toHaveProperty("make");
    // The plugin before it registered the seal.
    expectTypeOf(sealed.option).toEqualTypeOf<Late>();
    sealed.use((b) => {
      expectTypeOf(b.option<Private<"seal">>().option).toEqualTypeOf<Late>();
      expectTypeOf(b.use(result).option).toEqualTypeOf<Late>();
      expectTypeOf(b.implCreate(() => ada).option).toEqualTypeOf<Late>();
      expectTypeOf(b.implAssoc(() => ({ one: () => 1 })).option).toEqualTypeOf<Late>();
      return b;
    });

    const Shape = Enum.companion<Shape>()
      .Circle.use(result)
      .Circle.use((b) => b.option<Unpatchable<"r">>())
      .build();
    const circle = Val.of<VariantOf<Shape, "Circle">>({ _tag: "Circle", r: 1 });
    Shape.Circle.patch(circle, (d) => {
      // @ts-expect-error `r` is `Unpatchable`
      d.r = 2;
    });
  });

  test("`use` rejects a plugin that adds `Unpatchable` after a member, which received `patch`", () => {
    const fixed = CompanionPlugin.create<{ readonly id: string }>()((b) =>
      b.option<Unpatchable<"id">>(),
    );
    const b = Val.companion<User>();
    // @ts-expect-error after `impl`
    b.impl(() => ({ size: (user) => user.name.length })).use(fixed);
    // @ts-expect-error after `implAssoc`
    b.implAssoc(() => ({ one: () => 1 })).use(fixed);
    const hinted = b.use(named);
    // @ts-expect-error after another plugin's members
    hinted.use(fixed);
    CompanionPlugin.create<{ readonly id: string }>()((s) =>
      // @ts-expect-error inside a plugin
      s.implAssoc(() => ({ one: () => 1 })).use(fixed),
    );

    b.implSeal((_user, sealed) => sealed())
      .implCreate(() => ada)
      .use(fixed);
    // `Private` alone changes no `patch`.
    b.impl(() => ({ size: (user) => user.name.length })).use((s) => s.option<Private<"seal">>());
  });

  test("on an enum, `use` rejects it after a member of the enum or of a variant it reaches", () => {
    const fixed = CompanionPlugin.create<{ readonly r: number }>()((b) =>
      b.option<Unpatchable<"r">>(),
    );
    const b = Enum.companion<Shape>();
    const circle = b.Circle.impl(() => ({ size: (c) => c.r }));
    // @ts-expect-error the variant's member received `patch`
    circle.Circle.use(fixed);
    // @ts-expect-error the enum's option reaches the variant
    circle.use((s) => s.option<Unpatchable<"r">>());
    // @ts-expect-error the same after `implAssoc`
    b.Square.implAssoc(() => ({ one: () => 1 })).use((s) => s.option<Unpatchable<"r">>());
    // @ts-expect-error after the enum's own member
    b.implAssoc(() => ({ one: () => 1 })).use((s) => s.option<Unpatchable<"r">>());

    b.Square.impl(() => ({ size: (s) => s.side })).Circle.use(fixed);
    b.Circle.implSeal((_c, sealed) => sealed()).use((s) => s.option<Unpatchable<"r">>());
  });

  test("hides `fromRaw`, before and after the plugin that registers it", () => {
    const Id = {
      "~standard": { version: 1, vendor: "test", validate: (value: unknown) => ({ value }) },
    } as Parameters<typeof schema<never, typeof ada, typeof ada>>[0];
    const noRaw = CompanionPlugin.create()((b) => b.option<Private<"fromRaw">>());

    expectTypeOf(Val.companion<User>().use(schema(Id)).build()).toHaveProperty("fromRaw");
    expectTypeOf(Val.companion<User>().use(noRaw).use(schema(Id)).build()).not.toHaveProperty(
      "fromRaw",
    );
    expectTypeOf(Val.companion<User>().use(schema(Id)).use(noRaw).build()).not.toHaveProperty(
      "fromRaw",
    );
  });

  test("applies to a record, to an enum, and to one variant alone", () => {
    const kept = CompanionPlugin.create()((b) => b.option<Private<"create">>());
    const Scores = Val.Record.companion<Scores>()
      .use(kept)
      .implCreate(() => [])
      .build();
    expectTypeOf(Scores).not.toHaveProperty("create");

    const Whole = Enum.companion<Shape>().use(kept).build();
    expectTypeOf(Whole.Circle).not.toHaveProperty("create");
    expectTypeOf(Whole.Square).not.toHaveProperty("create");

    const fixed = CompanionPlugin.create<{ readonly r: number }>()((b) =>
      b.use(kept).option<Unpatchable<"r">>(),
    );
    const One = Enum.companion<Shape>().Circle.use(fixed).build();
    expectTypeOf(One.Circle).not.toHaveProperty("create");
    expect(One.Square.create({ side: 1 })).toEqual({ _tag: "Square", side: 1 });
    One.Circle.patch(One.Circle.seal({ _tag: "Circle", r: 1 }), (d) => {
      // @ts-expect-error `r` is `Unpatchable`
      d.r = 2;
    });
  });

  test("a plugin on an enum or a variant hides its own member, beside the chain's options", () => {
    const own = CompanionPlugin.create<unknown, "val" | "enum">()((b) =>
      b.option<Private<"inner">>().implAssoc(() => ({ inner: () => 1 })),
    );
    const Whole = Enum.companion<Shape>().option<Private<"seal">>().use(own).build();
    const Part = Enum.companion<Shape>().Circle.use(own).build();

    expectTypeOf(Whole).not.toHaveProperty("inner");
    expectTypeOf(Whole).not.toHaveProperty("seal");
    expectTypeOf(Part.Circle).not.toHaveProperty("inner");
  });

  test("a plugin's option holds after it uses another plugin", () => {
    const User = Val.companion<User>()
      .use((b) => b.option<Private<"seal">>().use(result))
      .build();
    expectTypeOf(User).not.toHaveProperty("seal");
  });

  test("what is not an option, or hides `patch`, is rejected in the plugin", () => {
    CompanionPlugin.create()((b) => {
      // @ts-expect-error a name alone is not an option
      b.option<"seal">();
      // @ts-expect-error `Unpatchable` restricts `patch`
      b.option<Private<"seal" | "patch">>();
      // @ts-expect-error a trait's members go through `dyn`
      b.option<Private<"dyn">>();
      // @ts-expect-error name an option
      b.option();
      // @ts-expect-error `&` keeps only the names both hold
      b.option<Private<"seal" | "create"> & Private<"create">>();
      // oxlint-disable-next-line no-explicit-any -- the case under test
      type Loose = any;
      // @ts-expect-error the option cannot be `any`
      b.option<Loose>();
      return b;
    });
  });

  test("a plugin hides a member that the chain or another plugin registers, and `build` rejects an unregistered name", () => {
    const hides = CompanionPlugin.create()((b) => b.option<Private<"greet">>());
    const greets = () => ({ greet: () => "hi" });

    const FromVal = Val.companion<User>().implAssoc(greets).use(hides).build();
    const FromRecord = Val.Record.companion<Scores>()
      .implAssoc(greets)
      .use((b) => b.option<Private<"greet">>())
      .build();
    const FromEnum = Enum.companion<Shape>()
      .implAssoc(greets)
      .use((b) => b.option<Private<"greet">>())
      .build();
    const FromVariant = Enum.companion<Shape>().Circle.implAssoc(greets).Circle.use(hides).build();
    const Nested = Val.companion<User>()
      .use((b) => b.implAssoc(greets).use((c) => c.option<Private<"greet">>()))
      .build();

    expectTypeOf(FromVal).not.toHaveProperty("greet");
    expectTypeOf(FromRecord).not.toHaveProperty("greet");
    expectTypeOf(FromEnum).not.toHaveProperty("greet");
    expectTypeOf(FromVariant.Circle).not.toHaveProperty("greet");
    expectTypeOf(Nested).not.toHaveProperty("greet");

    const missing = Val.companion<User>().use(hides);
    // @ts-expect-error nothing registers `greet`
    missing.build();
    expectTypeOf(missing.build).toEqualTypeOf<
      Invalid<'no step registers the member "greet" that `Private` hides'>
    >();
  });

  test("`use` rejects an option the type does not take", () => {
    type Tag = Val<"PluginTag", { label: string }>;
    const byId = CompanionPlugin.create()((b) => b.option<Unpatchable<"id">>());
    // @ts-expect-error a `Tag` has no `id`
    Val.companion<Tag>().use(byId);
    // @ts-expect-error a record has no `patch`
    Val.Record.companion<Scores>().use(byId);
    // @ts-expect-error nor does any variant
    Enum.companion<Shape>().use((b) => b.option<Unpatchable<"id">>());

    const sealed = CompanionPlugin.create()((b) => b.option<Private<"seal">>());
    // @ts-expect-error a record has no `seal`
    Val.Record.companion<Scores>().use(sealed);
    // @ts-expect-error the enum's `seal` reaches every variant
    Enum.companion<Shape>().Circle.use(sealed);

    type Named = Trait<"PluginOptionNamed", { name: string }, { label: (self: Self) => string }>;
    const Named = Trait.companion<Named>().build();
    type City = Val<"PluginCity", { id: string }, Named>;
    const labelled = CompanionPlugin.create<Impl<Named>>()((b) =>
      b.option<Private<"label">>().implTrait(Named, () => ({ label: (self) => self.name })),
    );
    // @ts-expect-error a trait's member stays on the companion, because `dyn` calls it
    Val.companion<City>().use(labelled);
    type Whole = Enum<"PluginOptionWhole", { A: { n: number }; B: { m: number } }, Named>;
    // @ts-expect-error the same on an enum declaring the trait
    Enum.companion<Whole>().use((b) =>
      b.option<Private<"label">>().implTrait(Named, () => ({ label: (self) => self.name })),
    );
    type Part = Enum<"PluginOptionPart", { A: { n: number } & Named; B: { m: number } }>;
    // @ts-expect-error the same on a variant declaring the trait
    Enum.companion<Part>().A.use(labelled);
  });
});

describe("a plugin the builder rejects", () => {
  test("a seal after a step that depends on it", () => {
    const builder = Val.companion<User>();
    const sealed = builder.implSeal((_value, sealed) => sealed());
    // @ts-expect-error the seal is registered already
    sealed.use(result);
    const creating = builder.implCreate(() => ada);
    // @ts-expect-error `create` returns what the seal returns
    creating.use(result);
    const withMembers = builder.use(named);
    // @ts-expect-error the members received the default seal
    withMembers.use(result);
    // @ts-expect-error the same, by hand
    withMembers.implSeal((_value, sealed) => sealed());
  });

  test("a `create` after the members", () => {
    const builder = Val.companion<User>().implAssoc(() => ({ one: () => 1 }));
    // @ts-expect-error the members did not receive it
    builder.use((b) => b.implCreate(() => ada));
  });

  test("a name that is taken or reserved", () => {
    const builder = Val.companion<User>();
    const byHand = builder.impl(() => ({ shout: (user) => user.id }));
    // @ts-expect-error `.impl` registered `shout`
    byHand.use(named);
    const withMembers = builder.use(named);
    // @ts-expect-error a plugin applied before registered it
    withMembers.use(named);
    // @ts-expect-error `.impl` cannot replace a plugin's member either
    withMembers.impl(() => ({ shout: (user) => user.id }));
    // @ts-expect-error `patch` is the library's
    builder.use((b) => b.implAssoc(() => ({ patch: () => 1 })));
  });

  test("a seal `implSeal` would reject", () => {
    const builder = Val.companion<User>();
    // @ts-expect-error a seal is synchronous
    builder.use((b) => b.implSeal(async (_value, sealed) => sealed()));
    // @ts-expect-error a seal takes the whole payload
    builder.use((b) => b.implSeal((_value: { other: 1 }, sealed) => sealed()));
    // @ts-expect-error a variable could hide any value under `note`
    builder.use((b) => b.implSeal((_value: typeof ada & { note?: string }, sealed) => sealed()));
    builder.use((b) => b.implSeal((_value: Readonly<typeof ada>, sealed) => sealed()));
  });

  test("a member `impl` would reject", () => {
    const builder = Val.companion<User>();
    // @ts-expect-error a member has no optional parameter
    builder.use((b) => b.impl(() => ({ cut: (user, n?: number) => user.name.slice(n) })));
    // @ts-expect-error a member takes the Val
    builder.use((b) => b.impl(() => ({ one: () => 1 })));
  });
});

describe("inside a plugin, before the Val is known", () => {
  type Sealing = CompanionBuilderState & { readonly kind: "val" };

  test("only a payload can be sealed", () => {
    const seals = <S extends Sealing>(b: CompanionBuilder<S>) =>
      b.implAssoc(({ seal }) => ({
        cast: (value: unknown) => seal(value as S["payload"]),
        // @ts-expect-error an object may not be the payload
        object: () => seal({}),
      }));
    const customSeal = <S extends Sealing>(b: CompanionBuilder<S>) =>
      // @ts-expect-error the default seal takes no argument
      b.implSeal((_value, sealed) => sealed({}));
    const creates = <S extends Sealing>(b: CompanionBuilder<S>) =>
      // @ts-expect-error `create` returns the payload
      b.implCreate(() => ({}));
    expectTypeOf([seals, customSeal, creates]).toBeArray();
  });

  test("`patch` cannot write a field, whatever type the plugin declares for it", () => {
    const byVal = <S extends Sealing & { val: { at: number } }>(b: CompanionBuilder<S>) =>
      b.impl(({ patch }) => ({
        inferred: (self) =>
          patch(self, (d) => {
            // @ts-expect-error a field may be a Val, which a number is not
            d.at = -1;
          }),
        annotated: (self) =>
          // @ts-expect-error the same, with the recipe's parameter annotated
          patch(self, (d: { at: number }) => {
            d.at = -1;
          }),
      }));
    const byDraft = <S extends Sealing & { draft: { at: number } }>(b: CompanionBuilder<S>) => b;
    expectTypeOf(byVal).toBeFunction();
    // @ts-expect-error `draft` is not a key of the state
    Val.companion<Val<"PluginAt", { at: number }>>().use(byDraft);
  });

  test("the steps keep their order", () => {
    const twice = <S extends Sealing>(b: CompanionBuilder<S>) =>
      // @ts-expect-error the seal comes once
      b.use(result).implSeal((value: S["payload"]) => value);
    const late = <S extends Sealing>(b: CompanionBuilder<S>) =>
      // @ts-expect-error the member received the default seal
      b.implAssoc(() => ({ one: () => 1 })).use(result);
    expectTypeOf([twice, late]).toBeArray();
  });

  test("a plugin's seal registers no `create`, which the plugin cannot call", () => {
    const makes = <S extends Sealing>(b: CompanionBuilder<S>) =>
      b
        .implSeal((_value, sealed) => sealed())
        // @ts-expect-error a Val has no `create` by default
        .implAssoc(({ create }) => ({ make: () => create.nocopy }));
    expectTypeOf(makes).toBeFunction();
  });

  test("a record has no `seal`, so a plugin for any kind does not receive one", () => {
    const any = <S extends CompanionBuilderState>(b: CompanionBuilder<S>) =>
      // @ts-expect-error `seal` is not there for a record
      b.implAssoc(({ seal }) => ({ seal2: () => seal }));
    expectTypeOf(any).toBeFunction();
  });
});

describe("`CompanionPlugin.create`", () => {
  type Greet = Trait<"PluginCreated", { name: string }, { greet: (self: Self) => string }>;
  const Greet = Trait.companion<Greet>().build();
  type Pet = Val<"PluginCreatedPet", { age: number }, Greet>;
  type Being = Enum<"PluginCreatedBeing", { Dog: { age: number }; Cat: { lives: number } }, Greet>;

  const sealing = CompanionPlugin.create()((b) => b.implSeal((_value, sealed) => ok(sealed())));
  const nonEmpty = CompanionPlugin.create<{ readonly name: string }>()((b) =>
    b
      .implSeal((value, sealed) => (value.name === "" ? undefined : sealed()))
      .impl(() => ({ initial: (self) => self.name.charAt(0) })),
  );

  test("infers what the seal returns, for a Val and a variant", () => {
    const User = Val.companion<User>().use(sealing).build();
    const Shape = Enum.companion<Shape>().Circle.use(sealing).build();
    const circle = Shape.Circle.create({ r: 1 });

    expect(User.seal(ada)).toEqual({ ok: true, value: ada });
    expectTypeOf(User.seal(ada)).toEqualTypeOf<Ok<User>>();
    expect(circle).toEqual({ ok: true, value: { _tag: "Circle", r: 1 } });
    expectTypeOf(circle).toEqualTypeOf<Ok<VariantOf<Shape, "Circle">>>();
  });

  test("receives the `seal` and `create` that `Private` hides", () => {
    const exposing = CompanionPlugin.create<unknown, "val">()((b) =>
      b.implAssoc(({ seal, create }) => ({ gates: () => ({ seal, create }) })),
    );
    const User = Val.companion<User>()
      .option<Private<"seal" | "create">>()
      .implCreate(() => ada)
      .use(exposing)
      .build();

    expect(User.gates().seal(ada)).toEqual(ada);
    expect(User.gates().create()).toEqual(ada);
    expectTypeOf(User).not.toHaveProperty("seal");
    expectTypeOf(User).not.toHaveProperty("create");
  });

  test("reads the fields it requires, in the seal and in a member", () => {
    const User = Val.companion<User>().use(nonEmpty).build();

    expect(User.seal({ id: "1", name: "" })).toBeUndefined();
    expect(User.initial(Val.of<User>(ada))).toBe("A");
    // @ts-expect-error a Circle has no `name`
    Enum.companion<Shape>().Circle.use(nonEmpty);
  });

  test("requires a primitive", () => {
    const filled = CompanionPlugin.create<string>()((b) =>
      b.implSeal((value, sealed) => (value === "" ? undefined : sealed())),
    );
    const Title = Val.companion<Val<"PluginTitle", string>>().use(filled).build();

    expect([Title.seal(""), Title.seal("Dune")]).toEqual([undefined, "Dune"]);
    // @ts-expect-error the payload is a number
    Val.companion<Val<"PluginAt", number>>().use(filled);
  });

  test("requires a trait, and reads its fields", () => {
    const greets = CompanionPlugin.create<Impl<Greet>>()((b) =>
      b
        .implSeal((value, sealed) => (value.name === "" ? undefined : sealed()))
        .implTrait(Greet, () => ({ greet: (self) => `I am ${self.name}` })),
    );
    const Pet = Val.companion<Pet>().use(greets).build();

    expect(Pet.seal({ name: "", age: 1 })).toBeUndefined();
    expect(Pet.greet(Val.of<Pet>({ name: "Rex", age: 1 }))).toBe("I am Rex");
    // @ts-expect-error a User has a `name`, and does not declare the trait
    Val.companion<User>().use(greets);

    type Size = Trait<"PluginSize", string, { size: (self: Self) => number }>;
    const sized = CompanionPlugin.create<Impl<Size>>()((b) =>
      b.implSeal((value, sealed) => (value === "" ? undefined : sealed())),
    );
    Val.companion<Val<"PluginWord", string, Size>>().use(sized);
  });

  test("a primitive Val as the requirement gives the seal its primitive", () => {
    type Count = Val<"PluginCount", number>;
    type Flag = Val<"PluginFlag", boolean>;
    type Big = Val<"PluginBig", bigint>;
    const count = CompanionPlugin.create<Count>()((b) =>
      b.implSeal((value, sealed) => (value > 1 ? undefined : sealed())),
    );
    const flag = CompanionPlugin.create<Flag>()((b) =>
      b.implSeal((value, sealed) => (value === true ? undefined : sealed())),
    );
    const big = CompanionPlugin.create<Big>()((b) =>
      b.implSeal((value, sealed) => (value === 0n ? undefined : sealed())),
    );

    expect(Val.companion<Count>().use(count).build().seal(2)).toBeUndefined();
    expect(Val.companion<Flag>().use(flag).build().seal(true)).toBeUndefined();
    expect(Val.companion<Big>().use(big).build().seal(0n)).toBeUndefined();
  });

  test("takes a Val as the requirement", () => {
    const ofUser = CompanionPlugin.create<User>()((b) =>
      b.impl(() => ({ label: (user) => user.id })),
    );

    expect(Val.companion<User>().use(ofUser).build().label(Val.of<User>(ada))).toBe("1");
    // @ts-expect-error another Val
    Val.companion<Pet>().use(ofUser);

    // Its seal reads the payload's fields, and it applies a plugin that requires one of them.
    const checked = CompanionPlugin.create<User>()((b) =>
      b.implSeal((value, sealed) => (value.id === "" ? undefined : sealed())),
    );
    CompanionPlugin.create<User>()((b) => b.use(nonEmpty));
    expect(Val.companion<User>().use(checked).build().seal({ id: "", name: "" })).toBeUndefined();
    const ofShape = CompanionPlugin.create<Shape>()((b) =>
      b.impl(() => ({ isCircle: (self) => self._tag === "Circle" })),
    );
    Enum.companion<Shape>().use(ofShape);
    // @ts-expect-error an enum plugin does not apply to one variant
    Enum.companion<Shape>().Circle.use(ofShape);

    const ofCircle = CompanionPlugin.create<VariantOf<Shape, "Circle">>()((b) =>
      b.impl(() => ({ diameter: (self) => self.r * 2 })),
    );
    Enum.companion<Shape>().Circle.use(ofCircle);
    // @ts-expect-error a variant plugin does not apply to the whole enum
    Enum.companion<Shape>().use(ofCircle);

    type Custom = Enum<"PluginCustom", { A: { n: number }; B: { m: number } }, Tag<"kind">>;
    const ofCustom = CompanionPlugin.create<Custom>()((b) =>
      b.impl(() => ({ tag: (self) => self.kind })),
    );
    Enum.companion<Custom>().tag("kind").use(ofCustom);
    // @ts-expect-error a custom-tag enum plugin does not apply to one variant
    Enum.companion<Custom>().tag("kind").A.use(ofCustom);

    const ofScores = CompanionPlugin.create<Scores>()((b) =>
      b.impl(() => ({ same: (self): Scores => self })),
    );
    Val.Record.companion<Scores>().use(ofScores);
    // @ts-expect-error another record with the same keys and values
    Val.Record.companion<Val.Record<"PluginOther", { [key: string]: number }>>().use(ofScores);
  });

  test('infers `"record"` from an index signature, and requires what its entries hold', () => {
    type Id = Val<"PluginCreatedId", string>;
    const totals = CompanionPlugin.create<Record<string, number>>()((b) =>
      b.impl(({ values }) => ({
        total: (self) => values(self).reduce<number>((sum, n) => sum + n, 0),
      })),
    );
    const Scores = Val.Record.companion<Scores>().use(totals).build();

    expect(Scores.total(Scores.fromEntries(Object.entries({ a: 1, b: 2 })))).toBe(3);
    Val.Record.companion<Val.Record<"PluginAxes", { [key: `x-${string}`]: number }>>().use(totals);
    Val.Record.companion<Val.Record<"PluginRanks", { [key: Id]: number }>>().use(totals);
    // @ts-expect-error the values are strings
    Val.Record.companion<Val.Record<"PluginNames", { [key: string]: string }>>().use(totals);
    // @ts-expect-error a User is not a record
    Val.companion<User>().use(totals);

    const byId = CompanionPlugin.create<Record<Id, number>>()((b) =>
      b.impl(({ keys }) => ({ ids: (self): readonly Id[] => keys(self) })),
    );
    // @ts-expect-error the keys are plain strings
    Val.Record.companion<Scores>().use(byId);

    const counted = CompanionPlugin.create<unknown, "record">()((b) =>
      b.impl(({ keys }) => ({ count: (self) => keys(self).length })),
    );
    const Counted = Val.Record.companion<Scores>().use(counted).build();
    expect(Counted.count(Counted.fromEntries([["a", 1]]))).toBe(1);
  });

  test("a `Val.Record` as the requirement types the values without `undefined`", () => {
    const totals = CompanionPlugin.create<Scores>()((b) =>
      b.impl(({ values, entries }) => ({
        total: (self) => values(self).reduce<number>((sum, n) => sum + n, 0),
        highest: (self) => Math.max(...entries(self).map(([, n]): number => n)),
      })),
    );
    const Scores = Val.Record.companion<Scores>().use(totals).build();
    const scores = Scores.fromEntries(Object.entries({ a: 1, b: 2 }));

    expect(Scores.total(scores)).toBe(3);
    expect(Scores.highest(scores)).toBe(2);

    type Votes = Val.Record<"PluginVotes", { [key: string]: number | null }>;
    const blanks = CompanionPlugin.create<Votes>()((b) =>
      b.impl(({ values }) => ({ blank: (self) => values(self).filter((n) => n === null).length })),
    );
    const Votes = Val.Record.companion<Votes>().use(blanks).build();
    expect(Votes.blank(Votes.fromEntries(Object.entries({ a: 1, b: null })))).toBe(1);
  });

  test("a `Val.Record` as the requirement types the entries that `implSeal`'s function reads", () => {
    const capped = CompanionPlugin.create<Scores>()((b) =>
      b.implSeal((scores, sealed) =>
        Object.values(scores).some((n) => n > 10) ? undefined : sealed(),
      ),
    );
    const Scores = Val.Record.companion<Scores>().use(capped).build();

    expect(Scores.fromEntries([["a", 1]])).toEqual({ a: 1 });
    expect(Scores.fromEntries([["a", 11]])).toBeUndefined();
  });

  test("an index signature as the requirement types the entries that `implSeal`'s function reads", () => {
    const capped = CompanionPlugin.create<Record<string, number>, "record">()((b) =>
      b.implSeal((entries, sealed) =>
        Object.values(entries).some((n) => n > 10) ? undefined : sealed(),
      ),
    );
    Val.Record.companion<Scores>().use(capped);

    type Id = Val<"PluginEntryId", string>;
    Val.Record.companion<Val.Record<"PluginEntryRanks", { [key: Id]: number }>>().use(capped);
    type Axes = Val.Record<"PluginEntryAxes", { [key: `x-${string}`]: number }>;
    Val.Record.companion<Axes>().use(capped);

    const origin = CompanionPlugin.create<Record<`x-${string}`, number>>()((b) =>
      b.implSeal((axes, sealed) => {
        expectTypeOf(axes["x-0"]).toEqualTypeOf<number | undefined>();
        // @ts-expect-error the required keys start with `x-`
        expect(axes["y-0"]).toBeUndefined();

        return sealed();
      }),
    );
    Val.Record.companion<Axes>().use(origin);

    type Mixed = { [key: `x-${string}`]: number; [key: `y-${string}`]: string };
    const mixed = CompanionPlugin.create<Mixed>()((b) =>
      b.implSeal((entries, sealed) => {
        expectTypeOf(entries["x-0"]).toEqualTypeOf<number | string | undefined>();

        return sealed();
      }),
    );
    Val.Record.companion<Val.Record<"PluginEntryMixed", Mixed>>().use(mixed);

    type Place = Val<"PluginEntryPlace", { at: { city: string } }>;
    const placed = CompanionPlugin.create<Record<string, { at: { city: string } }>>()((b) =>
      b.implSeal((places, sealed) => {
        expectTypeOf(places["a"]!.at.city).toEqualTypeOf<string>();
        // @ts-expect-error a value is read-only at any depth
        places["a"]!.at.city = "";

        return sealed();
      }),
    );
    Val.Record.companion<Val.Record<"PluginEntryPlaces", { [key: string]: Place }>>().use(placed);
  });

  test('applies to an enum with `"enum"`', () => {
    const greets = CompanionPlugin.create<Impl<Greet>, "enum">()((b) =>
      b.implTrait(Greet, () => ({ greet: (self) => `I am ${self.name}` })),
    );
    const Being = Enum.companion<Being>().use(greets).build();

    expect(Being.greet(Being.Dog.create({ name: "Rex", age: 1 }))).toBe("I am Rex");
    // @ts-expect-error a variant is a Val
    Enum.companion<Being>().Dog.use(greets);
    // @ts-expect-error an enum cannot register a seal
    Enum.companion<Shape>().use(sealing);
  });

  test("applies to every kind by default, and accepts explicit overrides", () => {
    const every = CompanionPlugin.create()((b) => b.implSeal((_value, sealed) => ok(sealed())));
    const one = CompanionPlugin.create()((b) => b.implAssoc(() => ({ one: () => 1 })));

    expectTypeOf(Val.companion<User>().use(every).build().seal).returns.toEqualTypeOf<Ok<User>>();
    expectTypeOf(
      Val.Record.companion<Scores>().use(every).build().fromEntries,
    ).returns.toEqualTypeOf<Ok<Scores>>();
    Val.companion<User>().use(one);
    Val.Record.companion<Scores>().use(one);
    Enum.companion<Shape>().use(one);
    Enum.companion<Shape>().Circle.use(one);

    CompanionPlugin.create()((b) =>
      b.implAssoc((supplied) => ({
        // @ts-expect-error a record has no `seal`, so an all-kind plugin receives none
        bad: () => supplied.seal,
      })),
    );

    const tagged = CompanionPlugin.create<{ _tag: string }, "val" | "enum">()((b) =>
      b.impl(() => ({ tag: (self) => self._tag })),
    );
    Enum.companion<Shape>().use(tagged);
    Enum.companion<Shape>().Circle.use(tagged);

    // @ts-expect-error an index signature is for a record, not a Val
    CompanionPlugin.create<Record<string, number>, "val">();
    // @ts-expect-error with another kind, the requirement does not describe a record's entries
    CompanionPlugin.create<Record<string, number>, "val" | "record">();
    // @ts-expect-error a record's requirement cannot list keys
    CompanionPlugin.create<{ n: number }, "record">();
    // @ts-expect-error an enum is only an `"enum"`
    CompanionPlugin.create<Shape, "val">();
    // @ts-expect-error a Val is only a `"val"`
    CompanionPlugin.create<User, "enum">();
    // @ts-expect-error a Val.Record is only a `"record"`
    CompanionPlugin.create<Scores, "val">();
  });

  test("a requirement may be a primitive intersected with `{}`", () => {
    type Code = Val<"PluginCode", `x${string}`>;
    const measured = CompanionPlugin.create<`x${string}` & {}>()((b) =>
      b.impl(() => ({ size: (self) => self.length })),
    );
    const Code = Val.companion<Code>().use(measured).build();
    expect(Code.size(Code.seal("xab"))).toBe(3);

    expectTypeOf<Requirable<(`x${string}` & {}) | { a: string }>>().toEqualTypeOf<
      Invalid<"not a plain value">
    >();
  });

  test("a requirement follows the rules of a payload", () => {
    type Dollar = Val<"PluginDollar", { n: number }>;

    // @ts-expect-error a key cannot be optional
    CompanionPlugin.create<{ name: string; nick?: string }>();
    // @ts-expect-error nor in a nested object
    CompanionPlugin.create<{ at: { city?: string } }>();
    // @ts-expect-error nor in an array's element
    CompanionPlugin.create<{ tags: { q?: string }[] }>();
    // @ts-expect-error nor where its value is `unknown`
    CompanionPlugin.create<{ at: { nick?: unknown } }>();
    // @ts-expect-error nor beside an index signature
    CompanionPlugin.create<{ at: { city?: string; [key: string]: unknown } }>();
    // @ts-expect-error nor beside a trait
    CompanionPlugin.create<Impl<Greet> & { nick?: string }>();
    // @ts-expect-error nor beside a Val
    CompanionPlugin.create<Dollar & { nick?: string }>();
    // @ts-expect-error nor beside a Val in a field
    CompanionPlugin.create<{ price: Dollar & { nick?: string } }>();
    // @ts-expect-error a tuple element cannot be optional
    CompanionPlugin.create<{ pair: [string, number?] }>();
    // @ts-expect-error a union of objects
    CompanionPlugin.create<{ a: string } | { b: string }>();
    // @ts-expect-error nor for an enum, where `"r" in self` could read a Square's `r` as a number
    CompanionPlugin.create<{ _tag: "Circle"; r: number } | { _tag: "Square" }, "enum">();
    // @ts-expect-error nor a union of Vals in a field, where `"s" in self.price` could do the same
    CompanionPlugin.create<{ price: Dollar | Val<"PluginYen", { n: number; s: string }> }>();
    // @ts-expect-error an index signature hides entries
    CompanionPlugin.create<{ at: Record<string, number> }>();
    // @ts-expect-error a listed key beside a pattern index signature
    CompanionPlugin.create<{ id: string; [key: `x-${string}`]: unknown }>();
    // @ts-expect-error a listed key beside a string index signature
    CompanionPlugin.create<{ a: number; [key: string]: number }>();
    // @ts-expect-error a class instance
    CompanionPlugin.create<{ at: Date }>();
    // @ts-expect-error a function
    CompanionPlugin.create<{ run: () => void }>();
    // @ts-expect-error a trait, where its `Impl` is meant
    CompanionPlugin.create<Greet>();
  });

  test("a record's requirement follows the rules of its keys and values", () => {
    // @ts-expect-error a value's key cannot be optional
    CompanionPlugin.create<Record<string, { n?: number }>>();
    // @ts-expect-error a value cannot be undefined
    CompanionPlugin.create<Record<string, number | undefined>>();

    CompanionPlugin.create<Record<string, unknown>>();
    const cities = CompanionPlugin.create<Record<string, Record<string, unknown>>>()((b) => b);
    Val.Record.companion<Val.Record<"PluginCities", { [key: string]: { at: string } }>>().use(
      cities,
    );
  });

  test("a requirement may describe a part of the payload", () => {
    type Dollar = Val<"PluginPartDollar", { n: number }>;
    type Item = Val<
      "PluginItem",
      {
        id: string;
        price: Dollar;
        owner: Pet;
        shape: Shape;
        scores: Scores;
        tags: string[];
        at: { city: string };
      }
    >;
    const item = Val.companion<Item>();

    item.use(CompanionPlugin.create<{ id: unknown }>()((b) => b));
    item.use(CompanionPlugin.create<{ at: { city: unknown } }>()((b) => b));
    item.use(CompanionPlugin.create<{ tags: readonly unknown[] }>()((b) => b));
    item.use(CompanionPlugin.create<{ at: Readonly<Record<string, unknown>> }>()((b) => b));
    item.use(CompanionPlugin.create<{ owner: Impl<Greet> }>()((b) => b));
    item.use(CompanionPlugin.create<{ shape: Shape | null; scores: Scores }>()((b) => b));
    // A trait that requires a primitive.
    CompanionPlugin.create<{
      word: Impl<Trait<"PluginWordy", string, { size: (self: Self) => number }>>;
    }>();
  });

  test("takes an annotation, a parameter around it, and other plugins", () => {
    const annotated = CompanionPlugin.create()(
      <S extends CompanionBuilderState>(b: CompanionBuilder<S>) =>
        b.implSeal((_value, sealed): Ok<S["sealed"]> => ok(sealed())),
    );
    const converted = <R>(to: (value: unknown) => R) =>
      CompanionPlugin.create()((b) => b.implSeal((_value, sealed) => to(sealed())));
    const both = CompanionPlugin.create<{ readonly name: string }>()((b) =>
      b.use(annotated).use(named),
    );

    expectTypeOf(Val.companion<User>().use(both).build().remake).returns.toEqualTypeOf<Ok<User>>();
    expect(
      Val.companion<User>()
        .use(converted(() => 1))
        .build()
        .seal(ada),
    ).toBe(1);
  });

  test("a value of the required type is not a payload or a draft", () => {
    // Not `readonly`, which would reject the assignment below by itself.
    type Named = { name: string };
    CompanionPlugin.create<Named>()((b) =>
      // @ts-expect-error a payload may have more fields
      b.implAssoc(({ seal }) => ({ blank: () => seal({ name: "" }) })),
    );
    // oxlint-disable-next-line typescript/no-explicit-any -- a requirement written as `any`
    CompanionPlugin.create<any, "val">()((b) =>
      // @ts-expect-error `any` does not make every value a payload
      b.implAssoc(({ seal }) => ({ five: () => seal(5) })),
    );
    CompanionPlugin.create<Named>()((b) =>
      b.impl(({ patch }) => ({
        rename: (self) =>
          patch(self, (d) => {
            // @ts-expect-error the field may be a Val
            d.name = "";
          }),
      })),
    );
  });

  test("two plugins that register the seal do not combine", () => {
    // Returns the Val, because a seal that returns a result fails the check on the seal's return too.
    const reseal = CompanionPlugin.create()((b) => b.implSeal((_value, sealed) => sealed()));
    const standard: Parameters<typeof schema<never, typeof ada, typeof ada>>[0] = {
      "~standard": { version: 1, vendor: "test", validate: (value) => ({ value }) },
    };

    // @ts-expect-error on a Val
    Val.companion<User>().use(reseal).use(reseal);
    Val.companion<User>()
      .use(schema(standard, (result) => (result.issues ? Val.of<User>(ada) : result.value)))
      // @ts-expect-error after `schema`
      .use(reseal);
    // @ts-expect-error inside one plugin
    CompanionPlugin.create()((b) => b.use(reseal).use(reseal));
    // @ts-expect-error on a record
    Val.Record.companion<Scores>().use(reseal).use(reseal);
    const circle = Enum.companion<Shape>().Circle.use(reseal);
    // @ts-expect-error on one variant
    circle.Circle.use(reseal);
    circle.Square.use(reseal);
  });

  test("the function returns the steps", () => {
    // @ts-expect-error it returns nothing
    CompanionPlugin.create()((b) => {
      b.implSeal((_value, sealed) => sealed());
    });
  });
});

describe("a plugin that writes a field", () => {
  type Named = { name: string };

  test("cannot seal the Val with a field replaced, whether it requires the field or not", () => {
    CompanionPlugin.create<Named>()((b) =>
      b.impl(({ seal }) => ({
        // @ts-expect-error the field may be a Val, which a string is not
        renamed: (self, name: string) => seal({ ...self, name }),
        // @ts-expect-error the same, for a field the plugin does not require
        aged: (self, age: number) => seal({ ...self, age }),
        // @ts-expect-error the same, without the copy
        renamedAsIs: (self, name: string) => seal.nocopy({ ...self, name }),
      })),
    );
    CompanionPlugin.create<{ _tag: string } & Named, "enum">()((b) =>
      b.impl(({ seal }) => ({
        // @ts-expect-error on an enum too
        renamed: (self, name: string) => seal({ ...self, name }),
      })),
    );
  });

  test("cannot seal a payload it received with a field replaced", () => {
    CompanionPlugin.create<Named>()((b) =>
      b.implAssoc(({ seal }) => ({
        // @ts-expect-error `S["payload"]` has no field the plugin can read
        blank: (payload: Parameters<typeof seal>[0]) => seal({ ...payload, name: "" }),
      })),
    );
    CompanionPlugin.create<Named>()((b) =>
      // @ts-expect-error the default seal takes no argument
      b.implSeal((value, sealed) => sealed({ ...value, name: "" })),
    );
  });

  test("cannot set a record's value with a field replaced", () => {
    CompanionPlugin.create<Record<string, Readonly<Named>>, "record">()((b) =>
      b.impl(({ keys, values, entries, set }) => ({
        first: (self) => values(self)[0]?.name,
        blank: (self, value: Parameters<typeof set>[2]) =>
          // @ts-expect-error the same, for a value it received
          set(self, keys(self)[0]!, { ...value, name: "" }),
        blankFirst: (self) => {
          const [value] = values(self);
          const [entry] = entries(self);
          if (!value || !entry) return self;

          // @ts-expect-error the field may be a Val
          set(self, entry[0], { ...value, name: "" });
          // @ts-expect-error the same, for a value read from an entry
          return set(self, entry[0], { ...entry[1], name: "" });
        },
      })),
    );
  });

  test("cannot assign to a record's value", () => {
    type Cities = Val.Record<"PluginWrittenCities", { [key: string]: { at: string } }>;
    Val.Record.companion<Cities>().use((b) =>
      b.impl(({ values }) => ({
        moved: (self) => {
          // @ts-expect-error a value is read-only
          values(self)[0]!.at = "";
        },
      })),
    );
  });

  test("cannot mutate fields of `self`, `implSeal`'s value, or a record's value without `readonly`", () => {
    type Dollar = Val<"PluginReadonlyDollar", { amount: number }>;
    type Greet = Trait<
      "PluginReadonlyGreet",
      { name: string },
      { greet: Final<(self: Self) => string> }
    >;
    const Greet = Trait.companion<Greet>()
      .impl(() => ({ greet: (self) => self.name }))
      .build();
    type Deep = {
      name: string;
      nested: { items: { label: string }[] };
      owner: Impl<Greet>;
      price: Dollar;
    };

    CompanionPlugin.create<Deep>()((b) =>
      b
        .implSeal((value, sealed) => {
          // @ts-expect-error readPayload is deeply readonly
          value.name = "";
          // @ts-expect-error nested arrays in readPayload are readonly
          value.nested.items.push({ label: "x" });
          // @ts-expect-error array elements in readPayload are deeply readonly
          value.nested.items[0]!.label = "";
          return sealed();
        })
        .impl(() => ({
          read: (self, other: Impl<Greet>): [string, Dollar] => {
            // @ts-expect-error val is deeply readonly
            self.name = "";
            // @ts-expect-error nested arrays in val are readonly
            self.nested.items.push({ label: "x" });
            // @ts-expect-error array elements in val are deeply readonly
            self.nested.items[0]!.label = "";
            // @ts-expect-error owner field is readonly
            self.owner = other;
            return [Greet.greet(self.owner), self.price];
          },
        })),
    );

    CompanionPlugin.create<Record<string, { name: string }>>()((b) =>
      b.impl(({ values }) => ({
        mutate: (self) => {
          // @ts-expect-error readValue is deeply readonly
          values(self)[0]!.name = "";
        },
      })),
    );
  });

  test("seals a payload a parser returns, where the parser fits the Val", () => {
    const fromRaw =
      <S extends CompanionBuilderState & { readonly kind: "val" }>(
        parse: (raw: string) => S["payload"],
      ) =>
      (b: CompanionBuilder<S>) =>
        b.implAssoc(({ seal }) => ({ fromRaw: (raw: string) => seal(parse(raw)) }));
    const User = Val.companion<User>()
      .use(fromRaw((name) => ({ id: "1", name })))
      .build();

    expect(User.fromRaw("Ada")).toEqual(ada);
    expectTypeOf(User.fromRaw).returns.toEqualTypeOf<User>();
    // @ts-expect-error `id` is missing
    Val.companion<User>().use(fromRaw((name) => ({ name })));
  });
});

describe("a plugin that declares its own `S`", () => {
  const initialed = CompanionPlugin.create<{ name: string }>()((b) =>
    b.impl(() => ({ initial: (self) => self.name.charAt(0) })),
  );

  test("reads the fields it requires, and cannot write them", () => {
    const shouting = <S extends CompanionBuilderState<{ name: string }>>(b: CompanionBuilder<S>) =>
      b
        .implSeal((value, sealed) => {
          expectTypeOf(value.name).toEqualTypeOf<string>();

          return value.name === "" ? undefined : sealed();
        })
        .use(initialed)
        .impl(({ initial }) => ({
          shout: (self) => `${initial(self)}: ${self.name.toUpperCase()}`,
        }));
    const User = Val.companion<User>().use(shouting).build();

    expect(User.seal({ id: "1", name: "" })).toBeUndefined();
    expect(User.shout(Val.of<User>(ada))).toBe("A: ADA");
    // @ts-expect-error the `name` is a number
    Val.companion<Val<"PluginStateNumbered", { name: number }>>().use(shouting);
    // @ts-expect-error a Circle has no `name`
    Enum.companion<Shape>().Circle.use(shouting);

    const writes = <S extends CompanionBuilderState<{ name: string }>>(b: CompanionBuilder<S>) =>
      b
        .implSeal((value, sealed) => {
          // @ts-expect-error the payload is read-only
          value.name = "";

          return sealed();
        })
        .impl(({ seal }) => ({
          clear: (self) => {
            // @ts-expect-error and so is the Val
            self.name = "";
          },
          // @ts-expect-error the field may be a Val
          blank: (self) => seal({ ...self, name: "" }),
        }))
        .implAssoc(({ seal }) => ({
          // @ts-expect-error the field of a payload it receives may be a Val too
          remade: (payload: S["payload"]) => seal({ ...payload, name: "" }),
        }));
    Val.companion<User>().use(writes);
  });

  test("reads a record's entries, keys and values", () => {
    const counts = CompanionPlugin.create<Record<string, number>, "record">()((b) =>
      b.impl(({ keys }) => ({ count: (self) => keys(self).length })),
    );
    const capped = <S extends CompanionBuilderState<Record<string, number>, "record">>(
      b: CompanionBuilder<S>,
    ) =>
      b
        .implSeal((entries, sealed) =>
          Object.values(entries).some((n) => n > 10) ? undefined : sealed(),
        )
        .use(counts)
        .impl(({ values, entries, count }) => ({
          mean: (self) => values(self).reduce<number>((sum, n) => sum + n, 0) / count(self),
          highest: (self) => Math.max(...entries(self).map(([, n]): number => n)),
        }));
    const Scores = Val.Record.companion<Scores>().use(capped).build();
    const scores = Val.Record.companion<Scores>()
      .build()
      .fromEntries(Object.entries({ a: 1, b: 3 }));

    expect(Scores.fromEntries([["a", 11]])).toBeUndefined();
    expect([Scores.mean(scores), Scores.highest(scores)]).toEqual([2, 3]);
    // @ts-expect-error the values are strings
    Val.Record.companion<Val.Record<"PluginStateNames", { [key: string]: string }>>().use(capped);

    type Id = Val<"PluginStateId", string>;
    const byId = <S extends CompanionBuilderState<Record<Id, number>>>(b: CompanionBuilder<S>) =>
      b.impl(({ keys, entries }) => ({
        ids: (self): readonly Id[] => keys(self),
        first: (self): Id | undefined => entries(self)[0]?.[0],
      }));
    Val.Record.companion<Val.Record<"PluginStateRanks", { [key: Id]: number }>>().use(byId);
    // @ts-expect-error the keys are plain strings
    Val.Record.companion<Scores>().use(byId);

    const places = <S extends CompanionBuilderState<Record<string, { city: string }>>>(
      b: CompanionBuilder<S>,
    ) =>
      b
        .implSeal((entries, sealed) => {
          // @ts-expect-error a value is read-only
          entries["a"]!.city = "";

          return sealed();
        })
        .impl(({ set, values }) => ({
          moved: (self, key: S["key"]) => {
            const [place] = values(self);
            // @ts-expect-error a value is read-only here too
            place!.city = "";

            // @ts-expect-error the field may be a Val
            return set(self, key, { ...place!, city: "" });
          },
        }));
    type Places = Val.Record<"PluginStatePlaces", { [key: string]: { city: string } }>;
    Val.Record.companion<Places>().use(places);
  });

  test("takes an enum, a `Val.Record` or a trait's `Impl`, and `use` rejects any other type", () => {
    const measured = <S extends CompanionBuilderState<Shape>>(b: CompanionBuilder<S>) =>
      b.impl(({ match, [Tag]: { key } }) => ({
        size: (self) => match(self, { Circle: ({ r }): number => r, Square: ({ side }) => side }),
        named: (self) => {
          expectTypeOf(self[key]).toEqualTypeOf<"Circle" | "Square">();

          return self[key];
        },
      }));
    const Shape = Enum.companion<Shape>().use(measured).build();
    const square = Shape.Square.create({ side: 2 });
    expect([Shape.size(square), Shape.named(square)]).toEqual([2, "Square"]);
    // @ts-expect-error a variant is not the enum
    Enum.companion<Shape>().Circle.use(measured);

    const same = <S extends CompanionBuilderState<Scores>>(b: CompanionBuilder<S>) =>
      b.impl(({ values }) => ({
        same: (self): Scores => self,
        numbers: (self): readonly number[] => values(self),
      }));
    Val.Record.companion<Scores>().use(same);
    // @ts-expect-error another record with the same entries
    Val.Record.companion<Val.Record<"PluginStateOther", { [key: string]: number }>>().use(same);

    type Greet = Trait<"PluginStateGreet", { name: string }, { greet: (self: Self) => string }>;
    const Greet = Trait.companion<Greet>().build();
    const greets = <S extends CompanionBuilderState<Impl<Greet>>>(b: CompanionBuilder<S>) =>
      b.implTrait(Greet, () => ({ greet: (self) => `I am ${self.name}` }));
    Val.companion<Val<"PluginStatePet", { age: number }, Greet>>().use(greets);
    // Without `implTrait`, only the constraint can reject the plugin.
    const introduces = <S extends CompanionBuilderState<Impl<Greet>>>(b: CompanionBuilder<S>) =>
      b.impl(() => ({ introduced: (self) => self.name }));
    // @ts-expect-error a User has a `name`, and does not declare the trait
    Val.companion<User>().use(introduces);
  });

  test("takes a kind, with or without a requirement, and every kind without arguments", () => {
    const labelled = <S extends CompanionBuilderState<unknown, "enum">>(b: CompanionBuilder<S>) =>
      b.implAssoc((supplied) => ({ tagKey: (): string => supplied[Tag].key }));
    expect(Enum.companion<Shape>().use(labelled).build().tagKey()).toBe("_tag");
    // @ts-expect-error a User is not an enum
    Val.companion<User>().use(labelled);

    type Event = Enum<"PluginStateEvent", { Opened: { at: number }; Closed: {} }, { id: string }>;
    const identified = <S extends CompanionBuilderState<{ id: string }, "enum">>(
      b: CompanionBuilder<S>,
    ) => b.impl((supplied) => ({ path: (self): string => `${supplied[Tag].key}/${self.id}` }));
    const Event = Enum.companion<Event>().use(identified).build();
    expect(Event.path(Event.Closed.create({ id: "1" }))).toBe("_tag/1");
    // @ts-expect-error a Shape has no `id`
    Enum.companion<Shape>().use(identified);

    const one = <S extends CompanionBuilderState>(b: CompanionBuilder<S>) =>
      b.implAssoc(() => ({ one: () => 1 }));
    Val.companion<User>().use(one);
    Val.Record.companion<Scores>().use(one);
    Enum.companion<Shape>().use(one);
    Enum.companion<Shape>().Circle.use(one);
  });

  test("intersects a key that the arguments do not constrain", () => {
    const remakes = <
      S extends CompanionBuilderState<{ name: string }> & {
        readonly create: (name: string) => unknown;
      },
    >(
      b: CompanionBuilder<S>,
    ) => b.impl(({ create }) => ({ remake: (self) => create(self.name) }));
    const User = Val.companion<User>()
      .implCreate((name: string) => ({ id: "new", name }))
      .use(remakes)
      .build();

    expect(User.remake(Val.of<User>(ada))).toEqual({ id: "new", name: "Ada" });
    // @ts-expect-error no `create` is registered
    Val.companion<User>().use(remakes);
  });

  test("checks its type arguments as `CompanionPlugin.create` does", () => {
    // @ts-expect-error a key cannot be optional
    expectTypeOf<CompanionBuilderState<{ name: string; nick?: string }>>();
    // @ts-expect-error an index signature is for a record, not a Val
    expectTypeOf<CompanionBuilderState<Record<string, number>, "val">>();
    // @ts-expect-error nor an enum
    expectTypeOf<CompanionBuilderState<Record<string, number>, "enum">>();
  });
});

describe("`CompanionPlugin`", () => {
  test("types a plugin written with `satisfies`", () => {
    const initial = ((b) =>
      b
        .implSeal((value, sealed) => (value.name === "" ? undefined : sealed()))
        .impl(() => ({
          initial: (self) => self.name.charAt(0),
        }))) satisfies CompanionPlugin<{ readonly name: string }>;
    const User = Val.companion<User>().use(initial).build();

    expectTypeOf(User.seal(ada)).toEqualTypeOf<User | undefined>();
    expectTypeOf(User.initial).returns.toEqualTypeOf<string>();
    // @ts-expect-error a Circle has no `name`
    Enum.companion<Shape>().Circle.use(initial);
  });

  test("constrains the plugin a function takes, and keeps what it adds", () => {
    const only = <P extends CompanionPlugin<unknown, "record">>(plugin: P): P => plugin;
    const counted = only((b) => b.impl(({ keys }) => ({ count: (self) => keys(self).length })));
    const Scores = Val.Record.companion<Scores>().use(counted).build();

    expect(Scores.count(Scores.fromEntries([["a", 1]]))).toBe(1);
    // @ts-expect-error a User is not a record
    Val.companion<User>().use(counted);
  });

  test("without type arguments, is a plugin for any kind", () => {
    const counted = ((b) => b.implAssoc(() => ({ one: () => 1 }))) satisfies CompanionPlugin;

    Val.companion<User>().use(counted);
    Enum.companion<Shape>().Circle.use(counted);
    Enum.companion<Shape>().use(counted);
    Val.Record.companion<Scores>().use(counted);
  });

  test("infers the kind from the requirement", () => {
    const totals = ((b) =>
      b.impl(({ values }) => ({ count: (self) => values(self).length }))) satisfies CompanionPlugin<
      Record<string, number>
    >;

    Val.Record.companion<Scores>().use(totals);
    // @ts-expect-error a User is not a record
    Val.companion<User>().use(totals);
  });

  test("`use` rejects a variable annotated with it, whose members the type does not hold", () => {
    const annotated: CompanionPlugin = (b) => b.implAssoc(() => ({ one: () => 1 }));

    // @ts-expect-error the annotation drops `one`
    Val.companion<User>().use(annotated);
  });

  test("checks its type arguments as `CompanionPlugin.create` does", () => {
    // @ts-expect-error a key cannot be optional
    expectTypeOf<CompanionPlugin<{ name: string; nick?: string }>>();
    // @ts-expect-error a record's key cannot be a literal
    expectTypeOf<CompanionPlugin<{ n: number }, "record">>();
  });
});

describe("a record's `use`", () => {
  test("registers a seal, and passes the record's own members", () => {
    const totals = <
      S extends CompanionBuilderState & {
        key: string;
        readValue: number;
        readonly kind: "record";
      },
    >(
      b: CompanionBuilder<S>,
    ) =>
      b
        .impl(({ values, set }) => ({
          total: (self) => values(self).reduce<number>((sum, n) => sum + n, 0),
          put: (self, key: S["key"], value: S["value"]) => set(self, key, value),
        }))
        .implAssoc(({ fromEntries }) => ({ from: (entries: S["source"]) => fromEntries(entries) }));
    const Scores = Val.Record.companion<Scores>().use(totals).build();
    const scores = Scores.from([
      ["a", 1],
      ["b", 2],
    ]);

    expect(Scores.total(scores)).toBe(3);
    expect(Scores.put(scores, "a", 5)).toEqual({ a: 5, b: 2 });
    expectTypeOf(Scores.put(scores, "a", 5)).toEqualTypeOf<Scores>();

    const Checked = Val.Record.companion<Scores>().use(result).build();
    expect(Checked.fromEntries([["a", 1]])).toEqual({ ok: true, value: { a: 1 } });
    expectTypeOf(Checked.fromEntries).returns.toEqualTypeOf<Ok<Scores>>();
    // @ts-expect-error `named` takes a Val
    Val.Record.companion<Scores>().use(named);
  });
});

describe("an enum's `use`", () => {
  type Circle = Extract<Shape, { _tag: "Circle" }>;
  const sized = <
    S extends CompanionBuilderState & { val: { readonly r: number }; readonly kind: "val" },
  >(
    b: CompanionBuilder<S>,
  ) =>
    b
      .implSeal((_value, sealed): Ok<S["sealed"]> => ok(sealed()))
      .impl(() => ({ area: (self) => self.r * self.r * 3 }));

  test("on a variant, registers the plugin's steps on that variant alone", () => {
    const Shape = Enum.companion<Shape>()
      .Circle.use(sized)
      .Circle.use((b) => b.implAssoc(({ create }) => ({ unit: () => create({ r: 1 }) })))
      .Circle.impl(() => ({ double: (circle) => circle.r * 2 }))
      .Square.impl(() => ({ area: (square) => square.side ** 2 }))
      .build();
    const circle = Shape.Circle.create({ r: 2 });

    expect(circle).toEqual({ ok: true, value: { _tag: "Circle", r: 2 } });
    expectTypeOf(Shape.Circle.create).returns.toEqualTypeOf<Ok<Circle>>();
    expect(Shape.Circle.unit()).toEqual({ ok: true, value: { _tag: "Circle", r: 1 } });
    if (!circle.ok) throw new Error("unreachable");
    expect([Shape.Circle.area(circle.value), Shape.Circle.double(circle.value)]).toEqual([12, 4]);

    const square = Shape.Square.create({ side: 3 });
    expect(Shape.Square.area(square)).toBe(9);
    expectTypeOf(square).toExtend<Shape>();
  });

  test("on a variant, a later step keeps the order and the names", () => {
    const builder = Enum.companion<Shape>().Circle.use(sized);
    const sealed = Enum.companion<Shape>().Circle.use(result);
    // @ts-expect-error the plugin registered the seal
    sealed.Circle.implSeal((_value, sealed) => sealed());
    // @ts-expect-error `area` is taken
    builder.Circle.impl(() => ({ area: (circle) => circle.r }));
    // @ts-expect-error a Square has no `r`
    builder.Square.use(sized);
    // @ts-expect-error a seal is synchronous
    builder.Square.use((b) => b.implSeal(async (_value, sealed) => sealed()));
  });

  test("on the enum, registers members of the union, which receive the enum's `seal`", () => {
    const Shape = Enum.companion<Shape>()
      .Circle.implSeal((value, sealed) => (value.r > 0 ? sealed() : undefined))
      .use((b) =>
        b.implAssoc(({ seal }) => ({ round: (r: number) => seal({ _tag: "Circle", r }) })),
      )
      .use((b) => b.impl(() => ({ tag: (shape) => shape._tag })))
      .impl(() => ({ size: (shape) => ("r" in shape ? shape.r : shape.side) }))
      .build();

    expect([Shape.round(2), Shape.round(0)]).toEqual([{ _tag: "Circle", r: 2 }, undefined]);
    expectTypeOf(Shape.round).returns.toEqualTypeOf<Shape | undefined>();

    const circle = Shape.Circle.create({ r: 3 })!;
    expect([Shape.tag(circle), Shape.size(circle)]).toEqual(["Circle", 3]);
  });

  test("on the enum, rejects a plugin that registers a seal or `create`", () => {
    const builder = Enum.companion<Shape>();
    // @ts-expect-error an enum has no seal of its own
    builder.use((b) => b.implSeal((_value, sealed) => sealed()));
    // @ts-expect-error nor a `create`
    builder.use((b) => b.implCreate((r: number) => ({ _tag: "Circle" as const, r })));
    // @ts-expect-error nor one that bypasses the seal
    builder.use((b) => b.implCreate.noseal(() => ({ _tag: "Circle" as const, r: 1 })));
  });

  test("on the enum, rejects a variant's name and the library's", () => {
    const builder = Enum.companion<Shape>();
    // @ts-expect-error `Circle` is a variant
    builder.use((b) => b.implAssoc(() => ({ Circle: () => 1 })));
    // @ts-expect-error `match` is the library's
    builder.use((b) => b.implAssoc(() => ({ match: () => 1 })));
  });
});

describe("a plugin is checked as the same steps by hand", () => {
  type Greet = Trait<"PluginHi", { name: string }, { greet: (self: Self) => string }>;
  const Greet = Trait.companion<Greet>().build();
  type Pet = Val<"PluginPet", { age: number }, Greet>;
  type Being = Enum<"PluginBeing", { Dog: { age: number }; Cat: { lives: number } }, Greet>;

  test("a recipe's parameter has no key the draft lacks", () => {
    Val.companion<User>().use((b) =>
      b.impl(({ patch }) => ({
        forge: (user) =>
          // @ts-expect-error a key the draft lacks, though optional
          patch(user, (d: { name: string; nick?: string }) => {
            d.nick = "forged";
          }),
        inferred: (user) =>
          patch(user, (d) => {
            // @ts-expect-error the draft has no `nick`
            d.nick = "forged";
          }),
        curried: (user) =>
          // @ts-expect-error the same where the recipe is passed first
          patch((d: { name: string; nick?: string }) => {
            d.nick = "forged";
          })(user),
      })),
    );
    Enum.companion<Shape>().Circle.use((b) =>
      b.impl(({ patch }) => ({
        retag: (circle) =>
          // @ts-expect-error the draft has no tag
          patch(circle, (d: { r: number; _tag?: string }) => {
            d._tag = "Square";
          }),
        // @ts-expect-error a recipe is synchronous
        later: (circle) => patch(circle, async () => {}),
      })),
    );
  });

  test("a primitive or an array has no `patch`", () => {
    Val.companion<Val<"PluginAt", number>>().use((b) =>
      b.impl(({ patch }) => ({
        // @ts-expect-error there is nothing to patch
        change: (self) => patch(self, () => {}),
        // @ts-expect-error the same with the recipe first
        curried: (self) => patch(() => {})(self),
      })),
    );
    Val.companion<Val<"PluginAts", number[]>>().use((b) =>
      b.use((nested) =>
        nested.impl(({ patch }) => ({
          // @ts-expect-error the same for an array, in a nested plugin
          change: (self) => patch(self, () => {}),
        })),
      ),
    );
    Val.companion<Val<"PluginAts", number[]>>().use((b) =>
      b.option<Unpatchable<"length">>().use((nested) =>
        nested.impl(({ patch }) => ({
          // @ts-expect-error the same after an option
          change: (self) => patch(self, () => {}),
        })),
      ),
    );
  });

  test("a variant's `implCreate` follows a plugin that registers its seal", () => {
    const Shape = Enum.companion<Shape>()
      .Circle.use((b) => b.implSeal((_value, sealed) => sealed()))
      .Circle.implCreate(() => ({ r: 1 }))
      .build();

    expect(Shape.Circle.create()).toEqual({ _tag: "Circle", r: 1 });
  });

  test("a record's members take its own keys", () => {
    type Axes = Val.Record<"PluginAxes", { [key: `x-${string}`]: number }>;
    Val.Record.companion<Axes>().use((b) =>
      b.implAssoc(({ fromEntries }) => ({
        right: () => fromEntries([["x-a", 1]]),
        // @ts-expect-error `z` does not match the key
        wrong: () => fromEntries([["z", 1]]),
      })),
    );
    Val.Record.companion<Axes>().use((b) =>
      b.impl(({ has, set, delete: remove }) => ({
        right: (self) => has(remove(set(self, "x-a", 1), "x-b"), "x-a"),
        // @ts-expect-error `z` does not match the key
        wrong: (self) => has(self, "z"),
        // @ts-expect-error nor in `set`
        wrongSet: (self) => set(self, "z", 1),
        // @ts-expect-error nor in `delete`
        wrongDelete: (self) => remove(self, "z"),
      })),
    );
  });

  test("`noseal` takes a function with no arguments", () => {
    const builder = Val.companion<User>();
    // @ts-expect-error the argument would reach the payload unsealed
    builder.use((b) => b.implCreate.noseal((id?: string) => ({ id: id ?? "", name: "" })));
    const load = <T>(): T => ada as T;
    builder.use((b) => b.implCreate.noseal(load));
  });

  test("a generic helper's return type holds the Val", () => {
    const guard = <P extends { name: string }, V>(value: P, seal: (payload: P) => V) =>
      value.name === "" ? undefined : seal(value);
    const User = Val.companion<User>()
      .use((b) => b.implSeal(guard))
      .build();

    expect(User.seal({ id: "a", name: "" })).toBeUndefined();
    expectTypeOf(User.seal(ada)).toEqualTypeOf<User | undefined>();
  });

  test("a trait's member does not share a name with another member", () => {
    Val.companion<Pet>().use((b) =>
      b
        .impl(() => ({ greet: (_pet) => 1 }))
        // @ts-expect-error `greet` is taken by the plugin itself
        .implTrait(Greet, () => ({ greet: (pet) => pet.name })),
    );
    Val.companion<Pet>().use((b) =>
      b
        .implAssoc(() => ({ greet: () => 1 }))
        // @ts-expect-error by its `implAssoc` too
        .implTrait(Greet, () => ({ greet: (pet) => pet.name })),
    );
    const enumBuilder = Enum.companion<Being>();
    // @ts-expect-error `greet` belongs to the trait the enum declares
    enumBuilder.use((b) => b.impl(() => ({ greet: (_being) => 1 })));
    const Being = enumBuilder
      .use((b) => b.implTrait(Greet, () => ({ greet: (being) => being.name })))
      .build();
    const dog = Being.Dog.create({ name: "Rex", age: 1 });
    expect(Being.dyn<Greet>(dog).greet()).toBe("Rex");
  });

  test("each of an enum's traits keeps its members' names", () => {
    type Bye = Trait<"PluginHiBye", { name: string }, { bye: (self: Self) => string }>;
    type Two = Enum<"PluginTwo", { A: { n: number }; B: { m: number } }, Greet & Bye>;
    const b = Enum.companion<Two>();
    // @ts-expect-error `bye` belongs to a declared trait
    b.use((s) => s.implAssoc(() => ({ bye: () => 1 })));
    // @ts-expect-error in one plugin with the other trait
    b.use((s) =>
      s.implTrait(Greet, () => ({ greet: (two) => two.name })).implAssoc(() => ({ bye: () => 1 })),
    );
  });

  test("a trait a variant declares keeps its members' names", () => {
    type Kennel = Enum<"PluginKennel", { Dog: { age: number } & Greet; Empty: { since: number } }>;
    const b = Enum.companion<Kennel>();
    // @ts-expect-error this name is already taken
    b.Dog.impl(() => ({ greet: (_dog) => "" }));
    // @ts-expect-error `greet` belongs to the trait `Dog` declares
    b.Dog.use((s) => s.impl(() => ({ greet: (_dog) => "" })));
    // @ts-expect-error by `implAssoc` too
    b.Dog.use((s) => s.implAssoc(() => ({ greet: () => "" })));
    b.Empty.use((s) => s.impl(() => ({ greet: (_empty) => "" })));
  });

  test("`build` is rejected until a plugin implements the declared trait", () => {
    const pet = Val.companion<Pet>();
    expectTypeOf(pet.use((b) => b.impl(() => ({ age: (_pet) => 1 }))).build).toExtend<
      Invalid<string>
    >();
    const Pet = pet.use((b) => b.implTrait(Greet, () => ({ greet: (self) => self.name }))).build();
    expect(Pet.dyn<Greet>(Val.of<Pet>({ age: 1, name: "Rex" })).greet()).toBe("Rex");
    // @ts-expect-error `greet` belongs to the trait the Val declares
    pet.use((b) => b.impl(() => ({ greet: (self) => self.name })));
    // @ts-expect-error by an `implAssoc` too
    pet.use((b) => b.implAssoc(() => ({ greet: () => "" })));
  });

  test("a variant implements a trait the enum declares", () => {
    const Being = Enum.companion<Being>()
      .Dog.use((b) => b.implTrait(Greet, () => ({ greet: (dog) => dog.name })))
      .implTrait(Greet, () => ({ greet: (being) => being._tag }))
      .build();

    expect(Being.Dog.greet(Being.Dog.create({ name: "Rex", age: 1 }))).toBe("Rex");
  });

  test("an unannotated parameter of `create` takes the type of its default", () => {
    const User = Val.companion<User>()
      .use((b) => b.implCreate((id = "1") => ({ id, name: "ada" })))
      .build();

    expect(User.create()).toEqual({ id: "1", name: "ada" });
    expectTypeOf(User.create).parameters.toEqualTypeOf<[id?: string | undefined]>();
  });

  test("a generic `create` returns the payload", () => {
    const builder = Val.companion<User>();
    // @ts-expect-error the returned payload has no `name`
    builder.use((b) => b.implCreate(<F extends object>(rest: F) => ({ ...rest, id: "1" })));
  });

  test("`create` may be a function whose type is a type parameter", () => {
    const withCreate = <F extends (name: string) => typeof ada>(create: F) =>
      Val.companion<User>()
        .use((b) => b.implCreate(create))
        .build();

    expect(withCreate((name) => ({ id: "1", name })).create("Ada")).toEqual(ada);
  });

  test("the last overload of `create` returns the payload", () => {
    const builder = Val.companion<User>();
    function loose(id: string): { id: string; name: string };
    function loose<T>(value: T): T;
    function loose(value: unknown) {
      return value;
    }
    // @ts-expect-error the last overload returns its argument
    builder.use((b) => b.implCreate(loose));
  });
});

describe("a Val's steps, by hand and in plugins", () => {
  const fromName = (name: string) => ({ id: name, name });

  test("each step's order is checked within one plugin", () => {
    const b = Val.companion<User>();
    // @ts-expect-error `implCreate` comes once
    b.use((s) => s.implCreate(() => ada).implCreate(() => ada));
    // @ts-expect-error also after `noseal`
    b.use((s) => s.implCreate.noseal(() => ada).implCreate(() => ada));
    // @ts-expect-error and before the members
    b.use((s) => s.implAssoc(() => ({ one: () => 1 })).implCreate(() => ada));
    // @ts-expect-error the seal by hand is still there behind a nested plugin
    b.implSeal((_value, sealed) => sealed()).use((s) =>
      s.implSeal((_value, sealed) => sealed()).use((t) => t.implAssoc(() => ({ one: () => 1 }))),
    );
  });

  test("a step the plugin took is not offered by the chain", () => {
    const b = Val.companion<User>();
    // @ts-expect-error the plugin registered the seal
    b.use(result).implSeal((_value, sealed) => sealed());
    // @ts-expect-error the plugin registered `create`
    b.use((s) => s.implCreate(() => ada)).implCreate(() => ada);
    // @ts-expect-error `create` comes before the plugin's members
    b.use((s) => s.impl(() => ({ a: (user) => user.id }))).implCreate(() => ada);
  });

  test("a name is taken once", () => {
    const b = Val.companion<User>();
    // @ts-expect-error by two `impl` of one plugin
    b.use((s) => s.impl(() => ({ a: (u) => u.id })).impl(() => ({ a: (u) => u.name })));
    // @ts-expect-error by an `impl` and an `implAssoc`
    b.use((s) => s.impl(() => ({ a: (u) => u.id })).implAssoc(() => ({ a: () => 1 })));
    b.use((s) =>
      // @ts-expect-error by a nested plugin
      s.impl(() => ({ a: (u) => u.id })).use((t) => t.implAssoc(() => ({ a: () => 1 }))),
    );
    const parsed = b.implAssoc(() => ({ parse: () => 1 }));
    // @ts-expect-error by the chain's `implAssoc`
    parsed.use((s) => s.implAssoc(() => ({ parse: () => 2 })));
  });

  test("a member is checked as by hand", () => {
    const b = Val.companion<User>();
    // @ts-expect-error the receiver is the Val
    b.use((s) => s.impl(() => ({ a: (n: number) => n })));
    // @ts-expect-error a member has no optional parameter
    b.use((s) => s.implAssoc(() => ({ a: (n?: number) => n })));
    b.use((s) =>
      s
        .impl(() => ({
          a(user) {
            expectTypeOf(this).toEqualTypeOf<undefined>();
            return user.id;
          },
        }))
        .implAssoc(() => ({
          b() {
            expectTypeOf(this).toEqualTypeOf<undefined>();
            return 1;
          },
        })),
    );
  });

  test("`create` returns the payload", () => {
    const b = Val.companion<User>();
    // @ts-expect-error a payload has an `id` and a `name`
    b.use((s) => s.implCreate(() => ({})));
    // @ts-expect-error without the seal too
    b.use((s) => s.implCreate.noseal(() => ({})));
  });

  test("`create` in a plugin returns what the seal returns, and the Val without the seal", () => {
    const b = Val.companion<User>();
    b.use((s) =>
      s.implAssoc(({ create }) => {
        expectTypeOf(create).toEqualTypeOf<undefined>();
        return {};
      }),
    );
    b.use((s) =>
      s
        .implSeal((_value, sealed) => ok(sealed()))
        .implCreate(() => ada)
        .implAssoc(({ create }) => {
          expectTypeOf(create()).toEqualTypeOf<Ok<User>>();
          return {};
        }),
    );
    b.use((s) =>
      s
        .use(result)
        .implCreate.noseal(() => ada)
        .implAssoc(({ create }) => {
          expectTypeOf(create()).toEqualTypeOf<User>();
          return {};
        }),
    );
    b.use((s) =>
      s
        .implSeal((_value, sealed) => sealed())
        .implAssoc(({ create }) => {
          expectTypeOf(create).toEqualTypeOf<undefined>();
          return {};
        }),
    );
    b.implSeal((_value, sealed) => ok(sealed()))
      .implCreate.noseal(() => ada)
      .use((s) =>
        s.implAssoc(({ create }) => {
          expectTypeOf(create()).toEqualTypeOf<User>();
          return {};
        }),
      );
  });

  test("every member of the chain and of nested plugins reaches the companion", () => {
    const nested = <S extends CompanionBuilderState & { readonly kind: "val" }>(
      s: CompanionBuilder<S>,
    ) =>
      s
        .use(result)
        .impl(() => ({ outer: (_self) => 1 }))
        .impl(() => ({ second: (_self) => 2 }))
        .implAssoc(() => ({ outerAssoc: () => 3 }))
        .implAssoc(() => ({ extra: () => 8 }))
        .use((t) => t.impl(() => ({ inner: (_self) => 4 })).implAssoc(() => ({ last: () => 5 })));
    const User = Val.companion<User>()
      .use(nested)
      .implAssoc(() => ({ own: () => 6 }))
      .use((s) => s.implAssoc(() => ({ after: () => 7 })))
      .build();
    const user = Val.of<User>(ada);

    expectTypeOf(User.seal(ada)).toEqualTypeOf<Ok<User>>();
    expect([
      User.outer(user),
      User.second(user),
      User.outerAssoc(),
      User.extra(),
      User.inner(user),
      User.last(),
      User.own(),
      User.after(),
    ]).toEqual([1, 2, 3, 8, 4, 5, 6, 7]);
  });

  test("`create` passes between the chain, a plugin and a nested plugin", () => {
    const ByHand = Val.companion<User>()
      .implCreate(fromName)
      .use((s) => s.implAssoc(() => ({ one: () => 1 })))
      .build();
    expect(ByHand.create("x")).toEqual({ id: "x", name: "x" });
    expectTypeOf(ByHand.create).parameters.toEqualTypeOf<[name: string]>();

    const Inner = Val.companion<User>()
      .use((s) =>
        s
          .use((t) => t.implCreate(fromName))
          .implAssoc(({ create }) => ({ make: () => create("y") })),
      )
      .build();
    expect([Inner.create("x"), Inner.make()]).toEqual([fromName("x"), fromName("y")]);

    const Outer = Val.companion<User>()
      .use((s) =>
        s
          .implCreate(fromName)
          .use((t) => t.implAssoc(({ create }) => ({ make: () => create("y") }))),
      )
      .build();
    expect([Outer.create("x"), Outer.make()]).toEqual([fromName("x"), fromName("y")]);
  });

  test("`patch` takes the recipe alone, and rejects what a hand-written recipe may not do", () => {
    const User = Val.companion<User>()
      .use((s) =>
        s.use((t) =>
          t.impl(({ patch }) => ({
            rename: (user, name: string) =>
              patch((d) => {
                d.name = name;
              })(user),
          })),
        ),
      )
      .build();
    const user = User.seal(ada);
    expect(User.rename(user, "Grace")).toEqual({ id: "1", name: "Grace" });
    expectTypeOf(User.rename(user, "Grace")).toEqualTypeOf<User>();

    Val.companion<User>().use((s) =>
      s.impl(({ patch }) => ({
        // @ts-expect-error a recipe is synchronous
        later: (self) => patch(async () => {})(self),
        extra: (self) =>
          patch(self, (d) => {
            // @ts-expect-error the payload has no `nope`
            d.nope = 1;
          }),
      })),
    );
  });

  test("`nocopy` seals the object itself", () => {
    const User = Val.companion<User>()
      .use((s) =>
        s
          .implCreate(() => ada)
          .implAssoc(({ seal, create }) => ({
            own: (payload: typeof ada) => seal.nocopy(payload),
            make: () => create.nocopy(),
          })),
      )
      .build();
    const payload = { id: "9", name: "own" };

    expect(User.own(payload)).toBe(payload);
    expect(User.make()).toBe(ada);
  });
});

describe("a plugin's traits", () => {
  type Hail = Trait<"PluginHail", { name: string }, { hail: (self: Self) => string }>;
  const Hail = Trait.companion<Hail>().build();
  type Bye = Trait<"PluginBye", { name: string }, { bye: (self: Self) => string }>;
  const Bye = Trait.companion<Bye>().build();
  type Cat = Val<"PluginCat", { age: number }, Hail & Bye>;
  type Dog = Val<"PluginDog", { age: number }, Hail>;
  type Card = Enum<"PluginCard", { Ace: Bye; Rest: { n: number } }, Hail>;

  test("two traits from nested plugins are both dispatched", () => {
    const Cat = Val.companion<Cat>()
      .use((s) =>
        s
          .use((t) => t.implTrait(Hail, () => ({ hail: (self) => self.name })))
          .implTrait(Bye, () => ({ bye: (self) => `${self.name}!` })),
      )
      .build();
    const tama = Cat.seal({ name: "Tama", age: 1 });

    expect([Cat.dyn<Hail>(tama).hail(), Cat.dyn<Bye>(tama).bye()]).toEqual(["Tama", "Tama!"]);
  });

  test("every trait a plugin implements is declared", () => {
    const b = Val.companion<Dog>();
    // @ts-expect-error the second of two
    b.use((s) =>
      s
        .implTrait(Hail, () => ({ hail: (_self) => "" }))
        .implTrait(Bye, () => ({ bye: (_self) => "" })),
    );
    // @ts-expect-error the first of two
    b.use((s) =>
      s
        .implTrait(Bye, () => ({ bye: (_self) => "" }))
        .implTrait(Hail, () => ({ hail: (_self) => "" })),
    );
    // @ts-expect-error in the nested plugin
    b.use((s) =>
      s
        .implTrait(Hail, () => ({ hail: (_self) => "" }))
        .use((t) => t.implTrait(Bye, () => ({ bye: (_self) => "" }))),
    );
    // @ts-expect-error around the nested plugin
    b.use((s) =>
      s
        .implTrait(Bye, () => ({ bye: (_self) => "" }))
        .use((t) => t.implTrait(Hail, () => ({ hail: (_self) => "" }))),
    );
    // @ts-expect-error `create` comes before the plugin's trait
    b.use((s) => s.implTrait(Hail, () => ({ hail: (_self) => "" }))).implCreate(() => ({
      name: "",
      age: 1,
    }));
  });

  test("an enum and its variants each implement their own", () => {
    const b = Enum.companion<Card>();
    // @ts-expect-error the variant declares no `Bye`
    b.Rest.use((s) => s.implTrait(Bye, () => ({ bye: (_self) => "" })));
    // @ts-expect-error a variant declares `Bye`, not the enum
    b.use((s) => s.implTrait(Bye, () => ({ bye: (_self) => "" })));
    // @ts-expect-error `hail` belongs to the enum's trait
    b.Ace.use((s) => s.implAssoc(() => ({ hail: () => 1 })));
    const Card = b.Ace.use((s) => s.implTrait(Bye, () => ({ bye: (self) => self.name })))
      .use((s) => s.implTrait(Hail, () => ({ hail: (self) => self.name })))
      .build();
    const ace = Card.Ace.create({ name: "spade" });

    expect([Card.Ace.bye(ace), Card.dyn<Hail>(ace).hail()]).toEqual(["spade", "spade"]);
  });
});

describe("a record's steps in a plugin", () => {
  test("the library's names are taken, and the default seal takes the record's entries", () => {
    const b = Val.Record.companion<Scores>();
    // @ts-expect-error `keys` is the library's
    b.use((s) => s.implAssoc(() => ({ keys: () => 1 })));
    b.use((s) =>
      s.implAssoc(({ fromEntries }) => ({
        // @ts-expect-error the values are numbers
        raw: (entries: [string, unknown][]) => fromEntries(entries),
      })),
    );
  });

  test("a plugin receives the seal and `create` registered by hand", () => {
    const Scores = Val.Record.companion<Scores>()
      .implSeal((scores, sealed) => ("a" in scores ? ok(sealed()) : undefined))
      .implCreate((n: number) => [["a", n]] as const)
      .use((s) =>
        s.implAssoc(({ create, fromEntries, set }) => {
          expectTypeOf(create(1)).toEqualTypeOf<Ok<Scores> | undefined>();
          return {
            make: () => create(1),
            raw: (entries: [string, number][]) => fromEntries(entries),
            put: (scores: Scores) => set(scores, "b", 2),
          };
        }),
      )
      .build();

    expect(Scores.make()).toEqual({ ok: true, value: { a: 1 } });
    expect(Scores.raw([["b", 1]])).toBeUndefined();
    expectTypeOf(Scores.put).returns.toEqualTypeOf<Ok<Scores> | undefined>();
  });

  test("a plugin's seal registers no `create`", () => {
    Val.Record.companion<Scores>().use((s) =>
      s
        .implSeal((_scores, sealed) => sealed())
        .implAssoc(({ create }) => {
          expectTypeOf(create).toEqualTypeOf<undefined>();
          return {};
        }),
    );
  });

  test("`has`, `keys`, `entries` and `delete` reach a nested plugin", () => {
    const Scores = Val.Record.companion<Scores>()
      .use((s) =>
        s.use((t) =>
          t.impl(({ delete: remove, has, keys, entries }) => ({
            drop: (self, key: string) => remove(self, key),
            owns: (self, key: string) => has(self, key),
            names: (self) => keys(self),
            pairs: (self) => entries(self),
          })),
        ),
      )
      .build();
    const scores = Scores.fromEntries([
      ["a", 1],
      ["b", 2],
    ]);

    expect(Scores.drop(scores, "a")).toEqual({ b: 2 });
    expect(Scores.owns(scores, "a")).toBe(true);
    expect(Scores.names(scores)).toEqual(["a", "b"]);
    expect(Scores.pairs(scores)).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
  });

  describe("a trait", () => {
    type Sized = Trait<"PluginSized", Record<never, never>, { size: (self: Self) => number }>;
    const Sized = Trait.companion<Sized>().build();
    type Bag = Val.Record<"PluginBag", { [key: string]: number }, Sized>;
    type Word = Val<"PluginWord", { text: string }, Sized>;

    test("is implemented over the record's own members, and can be boxed", () => {
      const sized = CompanionPlugin.create<Record<string, number>>()((b) =>
        b.implTrait(Sized, ({ keys }) => ({ size: (self) => keys(self).length })),
      );
      const Bag = Val.Record.companion<Bag>().use(sized).build();
      const bag = Bag.fromEntries([["a", 1]]);
      expect([Bag.size(bag), Bag.dyn<Sized>(bag).size()]).toEqual([1, 1]);

      // @ts-expect-error the record does not declare the trait
      Val.Record.companion<Scores>().use(sized);
    });

    test("is implemented for a record and a Val by a plugin for any kind", () => {
      const one = CompanionPlugin.create()((b) =>
        b.implTrait(Sized, () => ({ size: (_self) => 1 })),
      );
      const Bag = Val.Record.companion<Bag>().use(one).build();
      const Word = Val.companion<Word>().use(one).build();
      expect([Bag.size(Bag.fromEntries([])), Word.size(Word.seal({ text: "" }))]).toEqual([1, 1]);
    });

    test("cannot have its implementation replace a member the record's companion has", () => {
      const more = { size: (_self: unknown) => 1, set: (_self: unknown) => 1 };
      // @ts-expect-error `set` is the record's own
      CompanionPlugin.create<unknown, "record">()((b) => b.implTrait(Sized, () => more));
      // @ts-expect-error the plugin may be applied to a record
      CompanionPlugin.create()((b) => b.implTrait(Sized, () => more));
    });

    test("is required through the state, or by naming the record", () => {
      const reads = (value: Impl<Sized>) => value;
      const byState = <S extends CompanionBuilderState<unknown, "record"> & { val: Impl<Sized> }>(
        b: CompanionBuilder<S>,
      ) => b.impl(() => ({ self: (self) => reads(self) }));
      const byRecord = CompanionPlugin.create<Bag>()((b) =>
        b.impl(() => ({ same: (self) => reads(self) })),
      );
      const Bag = Val.Record.companion<Bag>()
        .use(byState)
        .use(byRecord)
        .implTrait(Sized, () => ({ size: (_b) => 0 }))
        .build();
      const bag = Bag.fromEntries([["a", 1]]);
      expect([Bag.self(bag), Bag.same(bag)]).toEqual([bag, bag]);
      // @ts-expect-error the record does not declare the trait
      Val.Record.companion<Scores>().use(byState);
    });
  });
});

describe("a variant's steps in a plugin", () => {
  test("the order, the names and the payload are checked", () => {
    const { Circle } = Enum.companion<Shape>();
    // @ts-expect-error the seal is registered by hand
    Circle.implSeal((_value, sealed) => sealed()).Circle.use(result);
    const created = Circle.implCreate(() => ({ r: 1 }));
    // @ts-expect-error `create` is registered by hand
    created.Circle.use((s) => s.implCreate(() => ({ r: 1 })));
    // @ts-expect-error `create` comes before the plugin's members
    Circle.use((s) => s.impl(() => ({ a: (c) => c.r }))).Circle.implCreate(() => ({ r: 1 }));
    const member = Circle.impl(() => ({ a: (c) => c.r }));
    // @ts-expect-error `a` is taken
    member.Circle.use((s) => s.implAssoc(() => ({ a: () => 1 })));
    // @ts-expect-error `patch` is the library's
    Circle.use((s) => s.implAssoc(() => ({ patch: () => 1 })));
    // @ts-expect-error the payload has an `r`
    Circle.use((s) => s.implCreate(() => ({ side: 1 })));
    // @ts-expect-error `seal` takes the tag
    Circle.use((s) => s.implAssoc(({ seal }) => ({ make: () => seal({ r: 1 }) })));
    const square = Circle.use((s) => s).Square.use((s) => s.implAssoc(() => ({ one: () => 1 })));
    expectTypeOf(square).not.toHaveProperty("Circle");
  });

  test("`create` passes from the chain to a plugin, and from a plugin to the companion", () => {
    const ByPlugin = Enum.companion<Shape>()
      .Circle.use((s) => s.implCreate((r: number) => ({ r })))
      .build();
    expect(ByPlugin.Circle.create(3)).toEqual({ _tag: "Circle", r: 3 });

    const ByHand = Enum.companion<Shape>()
      .Circle.implCreate((text: string) => ({ r: text.length }))
      .Circle.use((s) => s.implAssoc(({ create }) => ({ make: () => create("abc") })))
      .build();
    expect(ByHand.Circle.make()).toEqual({ _tag: "Circle", r: 3 });
  });

  test("the default `create` returns what the plugin's seal returns", () => {
    const Shape = Enum.companion<Shape>()
      .Circle.use((s) =>
        s.use((t) =>
          t
            .implSeal((_value, sealed) => ok(sealed()))
            .implAssoc(({ create }) => ({ unit: () => create({ r: 1 }) })),
        ),
      )
      .build();
    const unit = Shape.Circle.unit();

    expect(unit).toEqual({ ok: true, value: { _tag: "Circle", r: 1 } });
    expectTypeOf(unit).toEqualTypeOf<Ok<VariantOf<Shape, "Circle">>>();
  });

  test("`patch` writes the payload, but not the tag or an `Unpatchable` key", () => {
    const Shape = Enum.companion<Shape>()
      .Circle.use((s) =>
        s.impl(({ patch }) => ({
          grow: (self) =>
            patch(self, (d) => {
              d.r += 1;
            }),
          retag: (self) =>
            patch(self, (d) => {
              // @ts-expect-error the draft has no tag
              d._tag = "Circle";
            }),
        })),
      )
      .build();
    expect(Shape.Circle.grow(Shape.Circle.create({ r: 1 }))).toEqual({ _tag: "Circle", r: 2 });

    Enum.companion<Shape>()
      .option<Unpatchable<"r">>()
      .Circle.use((s) =>
        s.impl(({ patch }) => ({
          grow: (self) =>
            patch(self, (d) => {
              // @ts-expect-error `r` is `Unpatchable`
              d.r = 1;
            }),
        })),
      );
  });

  test("two plugins' members, and a seal by hand", () => {
    const Shape = Enum.companion<Shape>()
      .Circle.implSeal((circle, sealed) => (circle.r > 0 ? ok(sealed()) : undefined))
      .Circle.use((s) =>
        s
          .impl(() => ({ a: (c) => c.r }))
          .implAssoc(({ seal }) => ({ raw: () => seal({ _tag: "Circle", r: 0 }) })),
      )
      .Circle.use((s) => s.impl(() => ({ b: (c) => c.r + 1 })))
      .build();
    const circle = Shape.Circle.create({ r: 1 });
    if (!circle?.ok) throw new Error("the seal accepts a radius");

    expect(Shape.Circle.raw()).toBeUndefined();
    expectTypeOf(Shape.Circle.raw()).toEqualTypeOf<Ok<VariantOf<Shape, "Circle">> | undefined>();
    expect([Shape.Circle.a(circle.value), Shape.Circle.b(circle.value)]).toEqual([1, 2]);
  });
});

describe("an enum's own steps in a plugin", () => {
  test("the names are checked", () => {
    const b = Enum.companion<Shape>();
    // @ts-expect-error taken by `impl`
    b.impl(() => ({ a: (x) => x._tag })).use((s) => s.implAssoc(() => ({ a: () => 1 })));
    // @ts-expect-error taken by `implAssoc`
    b.implAssoc(() => ({ a: () => 1 })).use((s) => s.implAssoc(() => ({ a: () => 1 })));
    // @ts-expect-error `seal` is the library's
    b.use((s) => s.implAssoc(() => ({ seal: () => 1 })));
  });

  test("a plugin receives the enum's `seal`, and no `create`", () => {
    const Shape = Enum.companion<Shape>()
      .Circle.implSeal((circle, sealed) => (circle.r > 0 ? ok(sealed()) : undefined))
      .use((s) =>
        s.implAssoc(({ seal, create }) => {
          expectTypeOf(create).toEqualTypeOf<undefined>();

          return {
            raw: () => seal({ _tag: "Circle", r: 0 }),
            // @ts-expect-error `side` is missing
            short: () => seal({ _tag: "Square" }),
          };
        }),
      )
      .build();

    expect(Shape.raw()).toBeUndefined();
  });

  test("a variant's own seal shows in what `seal` returns", () => {
    Enum.companion<Shape>()
      .Circle.implSeal((_value, sealed) => ok(sealed()))
      .use((s) =>
        s.implAssoc(({ seal }) => ({
          // @ts-expect-error the seal of `Circle` returns a result
          tag: () => seal({ _tag: "Circle", r: 1 })._tag,
        })),
      );
  });

  test("members added by hand and by a plugin are on one companion", () => {
    const Shape = Enum.companion<Shape>()
      .impl(() => ({ a: (x) => x._tag }))
      .implAssoc(() => ({ b: () => 1 }))
      .use((s) => s.impl(() => ({ c: (x) => x._tag })).implAssoc(() => ({ d: () => 2 })))
      .build();
    const circle = Shape.Circle.create({ r: 1 });

    expect([Shape.a(circle), Shape.b(), Shape.c(circle), Shape.d()]).toEqual([
      "Circle",
      1,
      "Circle",
      2,
    ]);
  });

  test("an inline plugin and a plugin for a specific enum receive `match` and `[Tag]`", () => {
    type Tagged = Enum<"PluginTagged", { A: { n: number }; B: { s: string } }, Tag<"kind">>;
    const measures = CompanionPlugin.create<Tagged>()((b) =>
      b
        .impl(({ match, [Tag]: tag }) => ({
          size: (self) => match(self, { A: (a) => a.n, B: (x) => x.s.length }),
          tagKey: (_self) => tag.key,
        }))
        .implAssoc(({ [Tag]: tag }) => ({
          weight: (kind: "A" | "B") => tag.match(kind, { A: () => 1, B: () => 2 }),
        }))
        .use((inner) =>
          inner.impl(({ match, [Tag]: tag }) => ({
            nested: (self) =>
              `${tag.key}:${tag.match(self.kind, { A: () => "a", B: () => "b" })}:${match(self, {
                A: (a) => a.n,
                B: (x) => x.s,
              })}`,
          })),
        ),
    );
    const Tagged = Enum.companion<Tagged>()
      .tag("kind")
      .use(measures)
      .use((b) =>
        b
          .impl(({ match, [Tag]: tag }) => ({
            label: (self) =>
              `${tag.key}:${match({ A: (a) => `a:${a.n}`, B: (x) => `b:${x.s}` })(self)}`,
            inlineKey: (_self) => tag.key,
          }))
          .implAssoc(({ [Tag]: tag }) => ({
            inlineWeight: (kind: "A" | "B") => tag.match(kind, { A: () => 3, B: () => 4 }),
          })),
      )
      .build();

    const a = Tagged.A.create({ n: 3 });
    const b = Tagged.B.create({ s: "hi" });
    expectTypeOf(Tagged.size).returns.toEqualTypeOf<number>();
    expectTypeOf(Tagged.tagKey).returns.toEqualTypeOf<"kind">();
    expectTypeOf(Tagged.inlineKey).returns.toEqualTypeOf<"kind">();
    expectTypeOf(Tagged.label).returns.toEqualTypeOf<string>();
    expect([
      Tagged.size(a),
      Tagged.size(b),
      Tagged.tagKey(a),
      Tagged.inlineKey(a),
      Tagged.weight("A"),
      Tagged.weight("B"),
      Tagged.inlineWeight("A"),
      Tagged.nested(a),
      Tagged.nested(b),
      Tagged.label(a),
      Tagged.label(b),
    ]).toEqual([3, 2, "kind", "kind", 1, 2, 3, "kind:a:3", "kind:b:hi", "kind:a:3", "kind:b:hi"]);

    CompanionPlugin.create<Tagged>()((b) =>
      b.impl(({ match }) => ({
        // @ts-expect-error `B` has no handler
        missing: (self) => match(self, { A: (x) => x.n }),
      })),
    );
    Enum.companion<Shape>().Circle.use((b) =>
      b.impl((supplied) => {
        expectTypeOf(supplied).not.toHaveProperty("match");
        expectTypeOf(supplied).not.toHaveProperty(Tag);
        return { r: (c) => c.r };
      }),
    );
  });

  test("a generic enum plugin reads `[Tag].key` and cannot call `match`", () => {
    CompanionPlugin.create<{ id: string }, "enum">()((b) =>
      b.impl(({ [Tag]: tag, match }) => ({
        tagKey: (_self) => tag.key,
        // @ts-expect-error the variants are unknown, so `match` is not callable
        bad: (self) => match(self, {}),
      })),
    );
    CompanionPlugin.create<unknown, "enum">()((b) =>
      b.impl(({ [Tag]: tag, match }) => ({
        tagKey: (_self) => tag.key,
        // @ts-expect-error the variants are unknown, so `match` is not callable
        bad: (self) => match(self, {}),
      })),
    );
    type Item = Enum<
      "PluginItem",
      { A: { n: number }; B: { s: string } },
      { id: string } & Tag<"kind">
    >;
    const Item = Enum.companion<Item>()
      .tag("kind")
      .use(
        CompanionPlugin.create<{ id: string }, "enum">()((b) =>
          b.impl(({ [Tag]: tag }) => ({ tagKey: (_self) => tag.key })),
        ),
      )
      .use(
        CompanionPlugin.create<unknown, "enum">()((b) =>
          b.impl(({ [Tag]: tag }) => ({ anyTagKey: (_self) => tag.key })),
        ),
      )
      .build();

    const a = Item.A.create({ id: "1", n: 2 });
    expectTypeOf(Item.tagKey).returns.toEqualTypeOf<string>();
    expectTypeOf(Item.anyTagKey).returns.toEqualTypeOf<string>();
    expect([Item.tagKey(a), Item.anyTagKey(a)]).toEqual(["kind", "kind"]);
  });
});

test("inside a generic plugin, a function takes only what the Val's own keys describe", () => {
  type OfVal = CompanionBuilderState & { readonly kind: "val" };
  type OfRecord = CompanionBuilderState & { readonly kind: "record" };
  const onVal = <S extends OfVal>(b: CompanionBuilder<S>) =>
    b.implAssoc(({ patch }) => ({
      // @ts-expect-error `{}` is not known to be the Val
      a: () => patch({}, () => {}),
    }));
  const afterSeal = <S extends OfVal>(b: CompanionBuilder<S>) =>
    b
      .implSeal((_value, sealed) => sealed())
      .implAssoc(({ create }) => ({
        // @ts-expect-error `1` is not known to be the argument
        a: () => create(1),
      }));
  const onRecord = <S extends OfRecord>(b: CompanionBuilder<S>) =>
    b.impl(({ keys, has, set }) => ({
      // @ts-expect-error `{}` is not known to be the record
      a: (_self) => keys({}),
      // @ts-expect-error `5` is not known to be a key
      b: (self) => has(self, 5),
      // @ts-expect-error `5` is not known to be a value
      c: (self, key: S["key"]) => set(self, key, 5),
    }));
  const forged = <S extends CompanionBuilderState>(b: CompanionBuilder<S>) =>
    // @ts-expect-error `{}` is not known to be what `seal` returns
    b.implSeal((): S["sealed"] => ({}));
  expect([onVal, afterSeal, onRecord, forged]).toHaveLength(4);
});
