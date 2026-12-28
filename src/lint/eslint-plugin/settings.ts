import { Result as R } from "@praha/byethrow";

import { Val, type Private } from "../../lib/index.ts";
import { Patterns } from "../shared/files.ts";
import { DATA_TYPE_SETTINGS, DataTypeSettings } from "../shared/options.ts";
import { SettingTypeError, UnknownPluginSettingError, type SettingsError } from "./errors.ts";

const RULE = "no-data-type-outside-valof";

/** What the plugin reads from the host's `settings.valof`. */
export type Settings = Val<"Settings", { patterns: Patterns; model: DataTypeSettings }>;
export const Settings = Val.companion<Settings>()
  .option<Private<"seal">>()
  .implAssoc(({ seal }) => ({
    /**
     * Reads the host's `settings`, which a host may leave out. Neither ESLint nor Oxlint checks
     * them, so this fails on a key or a type the plugin does not take.
     */
    fromHost: (settings: unknown): R.Result<Settings, SettingsError> => {
      const valof = object((settings as { valof?: unknown } | undefined)?.valof, "settings.valof", [
        "project",
        RULE,
      ]);
      if (R.isFailure(valof)) return valof;

      const { project = "src/**/*.ts", [RULE]: rule } = valof.value;
      if (!isProject(project))
        return R.fail(
          new SettingTypeError({
            setting: "settings.valof.project",
            expected: "a path or a list of paths",
            given: project,
          }),
        );

      const under = `settings.valof["${RULE}"]`;
      const model = object(rule, under, DATA_TYPE_SETTINGS);
      if (R.isFailure(model)) return model;
      const wrong = Object.entries(model.value).find(
        ([, value]) => value !== undefined && typeof value !== "boolean",
      );
      if (wrong)
        return R.fail(
          new SettingTypeError({
            setting: `${under}.${wrong[0]}`,
            expected: "true or false",
            given: wrong[1],
          }),
        );

      return R.succeed(
        seal({
          patterns: Patterns.fromProject(project),
          model: DataTypeSettings.create(model.value as Partial<Record<string, boolean>>),
        }),
      );
    },
  }))
  .build();

/** `value` as an object with no key but the `known` ones, or an empty one where it is left out. */
function object<K extends string>(
  value: unknown,
  under: string,
  known: readonly K[],
): R.Result<{ [_ in K]?: unknown }, SettingsError> {
  if (value === undefined) return R.succeed({});
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return R.fail(new SettingTypeError({ setting: under, expected: "an object", given: value }));

  const unknown = Object.keys(value).find((key) => !(known as readonly string[]).includes(key));
  if (unknown !== undefined)
    return R.fail(new UnknownPluginSettingError({ under, setting: unknown, known }));

  return R.succeed(value);
}

function isProject(value: unknown): value is string | readonly string[] {
  return (
    typeof value === "string" ||
    (Array.isArray(value) && value.every((path) => typeof path === "string"))
  );
}
