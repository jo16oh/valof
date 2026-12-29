import { Trait, Val, type Self } from "valof";
import * as valof from "valof";

type Counted = Trait<
  "Counted",
  Record<never, never>,
  {
    count: (self: Self) => number;
    empty: (self: Self) => boolean;
    full: (self: Self) => boolean;
    hidden: (self: Self) => string;
  }
>;
const Counted = Trait.companion<Counted>()
  .impl(() => ({ empty: (_c) => false, full: (_c) => true, hidden: (_c) => "" }))
  .build();

type Tags = Val.Record<"Tags", { [tag: string]: true }, Counted>;
const Tags = Val.Record.companion<Tags>()
  .implTrait(Counted, ({ keys }) => ({
    count: (t) => keys(t).length,
    // Overrides the default, and nothing reads it.
    hidden: (t) => keys(t).join(),
  }))
  .build();

type Loud = Trait<
  "Loud",
  Record<never, never>,
  { shout: (self: Self) => string; mute: (self: Self) => string }
>;
const Loud = Trait.companion<Loud>()
  .impl(() => ({ shout: (_l) => "a", mute: (_l) => "b" }))
  .build();

type Soft = Trait<"Soft", Record<never, never>, { sigh: (self: Self) => string }>;
const Soft = Trait.companion<Soft>()
  .impl(() => ({ sigh: (_s) => "c" }))
  .build();

// The declaration alone tells which traits a plugin implements.
type Notes = Val.Record<"Notes", { [title: string]: string }, Loud>;
const Notes = Val.Record.companion<Notes>()
  .use((b) => b.implTrait(Loud))
  .build();

type Sighs = valof.Val.Record<"Sighs", { [title: string]: string }, Soft>;
const Sighs = valof.Val.Record.companion<Sighs>()
  .use((b) => b.implTrait(Soft))
  .build();

const tags = Tags.fromEntries([["a", true]]);
export const read = [
  Tags.count(tags),
  Tags.empty(tags),
  Tags.dyn<Counted>(tags).full(),
  Notes.shout(Notes.fromEntries([])),
  Sighs.sigh(Sighs.fromEntries([])),
];
