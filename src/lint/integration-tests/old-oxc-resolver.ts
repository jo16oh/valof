import { registerHooks } from "node:module";

// Replaces oxc-resolver with one older than the versions valof takes, which a package manager can
// put within reach for another package. It has `resolveFileSync`, and no `findTsconfigSync`.
const OLD = `data:text/javascript,${encodeURIComponent(`
  export class ResolverFactory {
    resolveFileSync() { throw new Error("asked the old resolver"); }
    resolveDtsSync() { throw new Error("asked the old resolver"); }
  }
`)}`;

registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "oxc-resolver"
      ? { url: OLD, format: "module", shortCircuit: true }
      : next(specifier, context),
});
