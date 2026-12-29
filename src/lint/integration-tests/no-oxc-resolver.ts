import { registerHooks } from "node:module";

// Makes `import("oxc-resolver")` fail the way an absent install does, so the instruction to
// install it can be tested on a machine that has it.
registerHooks({
  resolve: (specifier, context, next) => {
    if (specifier !== "oxc-resolver") return next(specifier, context);
    throw Object.assign(new Error("Cannot find package 'oxc-resolver'"), {
      code: "ERR_MODULE_NOT_FOUND",
    });
  },
});
