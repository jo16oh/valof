import { registerHooks } from "node:module";

// Makes loading oxc-parser fail, while its path still resolves. The stored scans are kept under that
// path, so the other hooks would discard them.
registerHooks({
  load: (url, context, next) => {
    if (url.includes("/oxc-parser/")) throw new Error("loaded the parser");
    return next(url, context);
  },
});
