import type { AnyVal, Declared, Rec, RecordOf } from "../../val.ts";
import type { kindOf } from "../shared/kind.ts";

/** A key Val as the string it holds. */
type OpenedKey<K> = K extends AnyVal ? Declared<K> & string : K;

// Every nested Val and {@link Rec} opened to its payload, and nothing else changed: the `readonly`
// the declaration wrote stays, and so does the mutability `Val.unwrap` hands back. The marker
// is the declaration's, so no type derived from the payload may carry it.
//
// A homomorphic mapped type covers a tuple, and keeps its length, its positions and its mutability.
export type Opened<T> = T extends unknown
  ? kindOf<T> extends "val"
    ? Opened<Declared<T>>
    : kindOf<T> extends "rec"
      ? T extends Rec<infer V>
        ? Opened<Declared<V>>
        : T
      : kindOf<T> extends "collection"
        ? T extends RecordOf<infer K, infer V>
          ? { [P in OpenedKey<K>]?: Opened<V> }
          : never
        : kindOf<T> extends "array"
          ? // Rebuilds an array with `Array`, whose type argument is deferred. A mapped type over the array would resolve a `Rec` of the Val being opened.
            // A tuple with a rest element has a `number` length too, but only an array satisfies `E[] extends T`.
            (T extends readonly (infer E)[] ? (E[] extends T ? true : false) : false) extends true
            ? "push" extends keyof T
              ? Opened<T[number & keyof T]>[]
              : readonly Opened<T[number & keyof T]>[]
            : { [I in keyof T]: Opened<T[I]> }
          : kindOf<T> extends "object"
            ? { [K in keyof T]: Opened<Exclude<T[K], undefined>> | Extract<T[K], undefined> }
            : T
  : never;
