# Installation

```sh
npm install valof
```

The recommended compiler options are `strict` (the default since TypeScript 6) and
`exactOptionalPropertyTypes`. Valof's types assume both.

## Development and production

Valof checks more in development: it freezes values, and it throws on a class instance in a payload
and on a member whose type hides a default or rest parameter. Production skips these checks.

Development is on unless `process.env.NODE_ENV` is `"production"`. In Node, an unset variable counts
as development. For a browser build, the bundler replaces `process.env.NODE_ENV`. Vite does this in
`vite dev` and `vite build`. Another bundler has the `define` option for it. Where there is no
`process` and nothing replaces the expression, importing Valof throws `process is not defined`.
