import { ErrorFactory } from "@praha/error-factory";

/** A `settings.valof` with an unknown key or a value of the wrong type. `summary` gives the path. */
export class PluginSettingsError extends ErrorFactory({
  name: "PluginSettingsError",
  message: ({ summary, known }) => `valof-lint: ${summary}\n  known settings: ${known.join(", ")}`,
  fields: ErrorFactory.fields<{ summary: string; known: readonly string[] }>(),
}) {}
