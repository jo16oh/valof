import type { InvalidKey, RefusedKey } from "../../keys.ts";

/**
 * Marker surfaced in the type when a declaration violates the allowed-type rules. Its key is a
 * symbol the package does not export, so no payload a user writes has this shape.
 */
export type Invalid<Msg extends string> = { readonly [InvalidKey]: Msg };

/**
 * An {@link Invalid} found in a payload. `Payload` leaves an `Invalid` in place of each part
 * that breaks a rule. `Validate` maps an `Invalid` to a `Refused` and a `Refused` back to an
 * `Invalid`, so a payload wrapped in `Payload` any number of times fails with the rule's message.
 */
export type Refused<Msg extends string> = { readonly [RefusedKey]: Msg };

// Spelled without an escaped backtick, which the declaration bundler drops the whole file over.
// oxlint-disable-next-line typescript/no-unnecessary-template-expression -- see above
export type Code<S extends string> = `${"`"}${S}${"`"}`;
