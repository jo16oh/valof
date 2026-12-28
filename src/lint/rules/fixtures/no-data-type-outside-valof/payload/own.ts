// @ts-expect-error no such package is installed
import type { Named as Packaged } from "some-package";

interface Named {
  name: string;
}
export const own = (named: Named): string => named.name;
export const packaged = (named: Packaged): string => named.name;
