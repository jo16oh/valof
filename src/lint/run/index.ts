import { resolve } from "node:path";

import { Result as R } from "@praha/byethrow";

import { Parser } from "../parse/parser.ts";
import { Context, KindSet, RULES, compile, type Finding } from "../rules/index.ts";
import { ScanCache } from "../scan/cache.ts";
import { DirectiveMap } from "../scan/index.ts";
import { Modules } from "../scan/modules.ts";
import { Resolver } from "../scan/resolver.ts";
import { FilePath } from "../shared/files.ts";
import { Options, Overlay } from "../shared/options.ts";
import type { PeersError } from "../shared/peers.ts";

/** What `lint` reports, with a missing or old peer as a failure rather than a throw. */
// Every file is walked once, by `scan`, and each rule runs over what it collected. There is no
// branch per rule here: a rule is the object in `RULES`, and adding one changes nothing in this
// function.
export async function run(
  files: readonly string[],
  options: Options = Options.create(),
  cache: ScanCache = new ScanCache(),
): R.ResultAsync<Finding[], PeersError> {
  const resolver = await Resolver.load();
  if (R.isFailure(resolver)) return resolver;

  // Paths keep the spelling they came in with, since a finding prints it. An overlaid file the
  // caller did not list joins them, as itself.
  const toScan = [
    ...files,
    ...Overlay.keys(options.overlay).filter((key) => !files.some((file) => resolve(file) === key)),
  ].map((file) => FilePath.seal(file));
  const modules = new Modules(toScan, resolver.value);
  const sources = toScan.map((file) => [file, FilePath.read(file, options.overlay)] as const);
  const scanned = await cache.scan(() => Parser.load(), sources, modules);
  if (R.isFailure(scanned)) return scanned;
  const scans = scanned.value;

  const rules = compile(options.enable);
  // An opt-in rule left off is out of the run as much as a skipped one.
  const notRun = KindSet.create([
    ...KindSet.keys(options.skip),
    ...RULES.filter(({ value: { kind } }) => !rules.some((rule) => rule.value.kind === kind)).map(
      ({ value: { kind } }) => kind,
    ),
  ]);
  // Each rule sees what the rules before it reported, which is what `no-unused-disable` checks.
  const reported: Finding[] = [];
  for (const rule of rules.filter(({ value: { kind } }) => !KindSet.has(notRun, kind))) {
    reported.push(...rule.run(scans, Context.seal({ reported, notRun })));
  }

  const directives = DirectiveMap.from(scans);

  return R.succeed(
    reported
      .filter(
        ({ file, at: { line }, kind }) =>
          FilePath.isTarget(file, options.targets) &&
          !DirectiveMap.silences(directives, file, line, kind),
      )
      .sort(
        (a, b) =>
          a.file.localeCompare(b.file) ||
          a.at.line - b.at.line ||
          a.at.column - b.at.column ||
          a.kind.localeCompare(b.kind),
      ),
  );
}
