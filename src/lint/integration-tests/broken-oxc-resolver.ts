import { registerHooks } from "node:module";

// Makes `import("oxc-resolver")` fail for a reason other than a missing install.
registerHooks({
  resolve: (specifier, context, next) => {
    if (specifier !== "oxc-resolver") return next(specifier, context);
    throw Object.assign(new Error("the resolver's binding failed to load"), {
      code: "ERR_DLOPEN_FAILED",
    });
  },
});
