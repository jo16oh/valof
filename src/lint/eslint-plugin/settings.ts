import { Result as R } from "@praha/byethrow";
import { type } from "arktype";

import { Val, type Private } from "../../lib/index.ts";
import { Patterns } from "../shared/files.ts";
import { DATA_TYPE_SETTINGS, DataTypeSettings } from "../shared/options.ts";
import { PluginSettingsError } from "./errors.ts";

const RULE = "no-data-type-outside-valof";

/** The settings by their paths under `settings.valof`, as an error lists them. */
const KNOWN: readonly string[] = [
  "project",
  ...DATA_TYPE_SETTINGS.map((setting) => `${RULE}.${setting}`),
];

// An array satisfies an object schema, so the schemas refuse the key every array has. A `narrow`
// could check for one, but makes the built plugin 19 kB larger.
const NO_LENGTH = type("undefined").describe("absent: write an object, not an array");

// The key `settings` puts it at the start of a path in an error.
const HOST = type({
  "settings?": type({
    "valof?": type({
      "+": "reject",
      "length?": NO_LENGTH,
      "project?": "string | string[] | undefined",
      [`${RULE}?`]: type({
        "+": "reject",
        "length?": NO_LENGTH,
        ...({
          "constraints?": "boolean | undefined",
          "extraction?": "boolean | undefined",
        } satisfies Record<`${keyof DataTypeSettings}?`, "boolean | undefined">),
      }).or("undefined"),
    }).or("undefined"),
  }).or("undefined"),
});

/** What the plugin reads from the host's `settings.valof`. */
export type Settings = Val<"Settings", { patterns: Patterns; model: DataTypeSettings }>;
export const Settings = Val.companion<Settings>()
  .option<Private<"seal">>()
  .implAssoc(({ seal }) => ({
    /**
     * Reads the host's `settings`, which a host may leave out. Neither ESLint nor Oxlint checks
     * them, so this fails on a key or a type the plugin does not take.
     */
    fromHost: (settings: unknown): R.Result<Settings, PluginSettingsError> => {
      const host = HOST({ settings });
      if (host instanceof type.errors)
        return R.fail(new PluginSettingsError({ summary: host.summary, known: KNOWN }));

      const { project = "src/**/*.ts", [RULE]: model } = host.settings?.valof ?? {};

      return R.succeed(
        seal({
          patterns: Patterns.fromProject(project),
          model: DataTypeSettings.create(model),
        }),
      );
    },
  }))
  .build();
