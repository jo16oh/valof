import { Val } from "valof";

type Email = Val<"Email", string>;
export const Email = Val.companion<Email>()
  .implSeal((s, seal) => seal(s.trim().toLowerCase()))
  .build();

type Cents = Val<"Cents", number>;
export const Cents = Val.companion<Cents>()
  .implSeal((n: number, seal): Cents | undefined => (n < 0 ? undefined : seal(Math.round(n))))
  .build();

type Next = Val<"Next", number>;
export const Next = Val.companion<Next>()
  .implSeal((n, seal) => seal(n + 1))
  .build();

type Tags = Val<"Tags", string[]>;
export const Tags = Val.companion<Tags>()
  .implSeal((tags, seal) => seal([...tags].sort()))
  .build();

type Slug = Val<"Slug", string>;
export const Slug = Val.companion<Slug>()
  .implSeal((s, seal) => {
    const short = s.length > 9 ? s.slice(0, 9) : s;
    return seal(short);
  })
  .build();

type Nick = Val<"Nick", string>;
export const Nick = Val.companion<Nick>()
  .implSeal((s: string | undefined, seal) => seal(s?.trim() ?? ""))
  .build();

type Span = Val<"Span", [string, string]>;
export const Span = Val.companion<Span>()
  .implSeal((span, seal) => seal([span[0].trim(), span[1]]))
  .build();
