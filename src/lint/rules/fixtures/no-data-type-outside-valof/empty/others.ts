// @ts-expect-error no such package is installed
import type { Empty as Packaged } from "some-package";

import * as own from "./own.ts";

type Empty = () => void;
export type FromPackage = Packaged;
export type FromNamespace = own.Empty;
export type FromFile = Empty;
