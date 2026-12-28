import { ErrorFactory } from "@praha/error-factory";

/** A key under `settings.valof` that the plugin does not take. `under` is the object it is in. */
export class UnknownPluginSettingError extends ErrorFactory({
  name: "UnknownPluginSettingError",
  message: ({ under, setting, known }) =>
    `valof-lint: no setting called ${JSON.stringify(setting)} in ${under}\n  known settings: ${known.join(", ")}`,
  fields: ErrorFactory.fields<{ under: string; setting: string; known: readonly string[] }>(),
}) {}

/** A setting of a type the plugin does not take, such as `constraints: "true"`. */
export class SettingTypeError extends ErrorFactory({
  name: "SettingTypeError",
  message: ({ setting, expected, given }) =>
    `valof-lint: ${setting} must be ${expected}, not ${JSON.stringify(given)}`,
  fields: ErrorFactory.fields<{ setting: string; expected: string; given: unknown }>(),
}) {}

export type SettingsError = UnknownPluginSettingError | SettingTypeError;
