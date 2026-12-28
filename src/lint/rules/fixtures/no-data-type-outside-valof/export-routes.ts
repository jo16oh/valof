type Listed = { id: string };
type Renamed = { id: string };
interface Defaulted {
  id: string;
}
class Kept {}
const Expressed = class {};
export { Expressed, Kept, type Listed, type Renamed as Public };
// @ts-expect-error `verbatimModuleSyntax` takes a value here
export default Defaulted;
export type Direct = { id: string };
export const Made = class {};
export const nested = { made: class {} };
