import { Result as R } from "@praha/byethrow";

import { pipe } from "../../../shared/pipe/index.ts";
import { run } from "../../run/index.ts";
import { ScanCache } from "../../scan/cache.ts";
import { Resolver } from "../../scan/resolver.ts";
import { ScanStore } from "../../scan/store.ts";
import { Configs, FilePath } from "../../shared/files.ts";
import { Options, Overlay } from "../../shared/options.ts";
import { Answer, LinterWorker, WorkerFailure } from "../linter-worker.ts";

// The worker the plugin asks, one project state at a time. Each run walks again only the files
// whose text changed since the last, unless the files in the run changed. The store keeps the scans
// for the next process. The worker writes it after a run over a buffer that disk holds, before
// answering, because the host may exit as soon as it has the answer.
function main(): void {
  const store = ScanStore.open();
  const cache = new ScanCache(store);

  LinterWorker.serve(
    async ({ project, overlay, model, saved }) => {
      const resolver = await Resolver.load();
      if (R.isFailure(resolver))
        return R.fail(WorkerFailure.seal({ message: resolver.error.message }));

      const read = [...project, ...Overlay.keys(overlay).map((file) => FilePath.seal(file))];
      const configs = resolver.value.configs(read);
      const stamp = Configs.stat(configs);

      const ran = await run(
        project,
        Options.create({
          overlay: Overlay.entries(overlay),
          enable: { "no-data-type-outside-valof": model },
        }),
        cache,
      );
      if (saved) {
        store.save();
      }

      // The message the command prints, so a user of the plugin gets the same instruction.
      return pipe(
        ran,
        R.map((findings) => Answer.seal({ findings, configs, stamp })),
        R.mapError((error) => WorkerFailure.seal({ message: error.message })),
      );
    },
    (error) => R.fail(WorkerFailure.seal({ message: `valof-lint: ${String(error)}` })),
  );
}

main();
