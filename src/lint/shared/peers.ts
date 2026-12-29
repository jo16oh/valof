import { ErrorFactory } from "@praha/error-factory";

/**
 * A peer dependency that a run needs is absent or too old. Both are optional, so a run can start
 * without them.
 */
export class PeersError extends ErrorFactory({
  name: "PeersError",
  message: ({ missing, old }) =>
    [
      ...(missing.length > 0
        ? [`valof-lint needs ${missing.join(" and ")}, which valof does not install for you.`]
        : []),
      ...(old
        ? ["valof-lint needs oxc-resolver 11.25 or later, and the installed version is older."]
        : []),
      `  pnpm add -D ${[...missing, ...(old ? ["oxc-resolver@latest"] : [])].join(" ")}`,
    ].join("\n"),
  fields: ErrorFactory.fields<{
    missing: readonly ("oxc-parser" | "oxc-resolver")[];
    /** Whether oxc-resolver is installed in a version before 11.25. */
    old: boolean;
  }>(),
}) {}
