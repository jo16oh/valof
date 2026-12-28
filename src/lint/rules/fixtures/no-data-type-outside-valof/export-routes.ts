type Listed = { id: string };
type Renamed = { id: string };
interface Defaulted {
  id: string;
}
export { type Listed, type Renamed as Public };
// @ts-expect-error `verbatimModuleSyntax` takes a value here
export default Defaulted;
export type Direct = { id: string };
