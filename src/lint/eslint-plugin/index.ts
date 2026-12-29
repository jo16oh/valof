import { resolve } from "node:path";

import { Result as R } from "@praha/byethrow";
import type { Rule } from "eslint";

import { RULES } from "../rules/index.ts";
import { LinterWorker, Query } from "./linter-worker.ts";
import { PassCache } from "./pass-cache.ts";
import { ProjectCache } from "./project-cache.ts";
import { Settings } from "./settings.ts";
import { Underline } from "./underline.ts";

/**
 * The plugin, with the state that outlives one file or that a file's rules share: the worker, the
 * answer a file's rules share, and the globbed projects. The host creates every rule once per file.
 */
// What a config file needs of the plugin, written out so ESLint's types stay out of the declaration.
function valof(): {
  meta: { name: string };
  rules: Record<
    string,
    {
      meta: { type: "problem"; docs: { description: string } };
      create(context: unknown): { Program(): void };
    }
  >;
  configs: { recommended: { rules: Record<string, "error" | "warn"> } };
} {
  const worker = new LinterWorker(import.meta.url);
  const projects = new ProjectCache();
  const pass = new PassCache();

  return {
    meta: { name: "valof" },
    // One rule per kind, so a project sets the severity of each and turns off what it does not
    // want. They share one run all the same: the linter reports on every kind at once, and `worker`
    // passes the same result to every rule of every file. What a rule adds is which findings it
    // reports: its own kind, in its own file.
    rules: Object.fromEntries(
      RULES.map(({ value: { kind, description } }) => [
        kind,
        {
          meta: {
            type: "problem" as const,
            docs: { description },
            // The project to read is one setting for all of them, since repeating it per rule
            // lets the copies disagree. See `Settings.fromHost`.
            schema: [],
          },
          create: (context: Rule.RuleContext) => {
            // Thrown rather than reported, so the run fails even where the rule only warns.
            const { patterns, model } = R.unwrap(Settings.fromHost(context.settings));
            // The worker imports the linter while this thread globs the project and reads the file.
            worker.start();
            return {
              Program(): void {
                const file = resolve(context.filename);
                const findings = pass.findings(
                  `${file}\n${JSON.stringify(context.settings)}\n${context.sourceCode.text}`,
                  () => worker.lint(Query.read(context, projects.glob(patterns), model)),
                );
                for (const finding of findings) {
                  if (finding.kind === kind && resolve(finding.file) === file) {
                    context.report({
                      loc: Underline.fromFinding(finding, context.sourceCode.text),
                      // No kind in the message: the rule the host names is the kind, and every
                      // host that renders a finding renders the rule name with it.
                      message: finding.message,
                    });
                  }
                }
              },
            };
          },
        },
      ]),
    ),
    configs: {
      /**
       * Every default rule, at the severity each rule carries: a finding about code that does
       * nothing warns, and one about code that is wrong errors. Opt-in rules are excluded.
       */
      recommended: {
        // `as const` for the severities: an array literal infers as `string[]`, and an index
        // signature of `string` does not fit the rule map Oxlint's `defineConfig` declares, so
        // `extends: [valof.configs.recommended]` would not typecheck for a caller.
        rules: Object.fromEntries(
          RULES.filter(({ value: { optIn } }) => !optIn).map(
            ({ value: { kind, warns } }) => [`valof/${kind}`, warns ? "warn" : "error"] as const,
          ),
        ),
      },
    },
  };
}

export default valof();
