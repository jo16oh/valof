# 20. Detecting development

`src/lib/env.ts` decides `development`, which gates freezing, the class-instance check, the
`.implCreate.noseal` check and the hidden default and rest parameter check (§6.11, §7.1).

## Decision, 2026-12-07

```ts
export const development = process.env.NODE_ENV !== "production";
```

- **The expression is spelled `process.env.NODE_ENV` in full, with nothing evaluated before it.** A
  bundler's `define` replaces that spelling. Vite's dev server replaces it only in a file that
  contains the literal dot spelling, so a file with `process.env["NODE_ENV"]` alone is served unchanged
- **Node: unset or any value but `production` is development.** `NODE_ENV=production` is production
- **A bundler that defines it as `"production"` folds every development branch.** `check-dist`
  (§16, `DevCodeKeptError`) passes
- **No `process` and no define: importing throws `process is not defined`.** Throwing is chosen because the
  alternative is silent. Every check is off and nothing shows it.
  Valof's users write TypeScript, and a browser build of TypeScript almost always goes through a
  bundler or a dev server, which replaces the expression. The case that reaches the throw is a
  `tsc` output loaded through an import map, which is rare

## The bug

The earlier `typeof process === "undefined" ? false : process.env["NODE_ENV"] !== "production"`
decided on `typeof process` before the replaced expression. In a browser `process` is undefined, so
the result was `false` under the Vite dev server, plain browser ESM and Workers. Reproduced by
serving `env.ts` from a Vite dev server and running the served module where there is no `process`.
A file with only the bracket spelling was served unreplaced.

## Rejected

- **`typeof process === "undefined" ? true : …`.** Correct in development, wrong in a browser production
  build: `process` is undefined there, so the result is `true` and the branch is not folded
- **`try { process.env.NODE_ENV !== "production" } catch { true }`**, as an expression or a function.
  It gives the right value everywhere, but the minifier keeps the `try`. Production and development
  bundles came out the same size, which is what `DevCodeKeptError` reports
- **A default of off where nothing supplies `NODE_ENV`.** It is the old behaviour, and it fails silently
- **A default of on without throwing.** It cannot be written so that a production build folds it. Every form that does not throw
  has a guard or a `try` in front of the replaced expression
- **`import.meta.env.DEV` / `PROD`.** Only Vite defines them. Another bundler needs `process` anyway,
  so it adds a second path and gains nothing the first lacks

## Verification

No browser could be run in the sandbox. `env.test.ts`
serves `env.ts` from a Vite dev server and builds it with `define` and runs each result in a
`node:vm` context with no `process`, as a browser has none. A run in a real browser has not been done.
