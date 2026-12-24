/**
 * `@crafter/bridge`: the Node wrapper around FreeCAD's headless `freecadcmd` and the jobs it runs
 * (guidelines section 7). See this package's README for the job contract.
 */
import { importModel, type ImportInput, type ImportOutcome } from './import.ts';
import { createJobRunner, type BridgeOptions, type JobRunner } from './runner.ts';

export * from './geometry.ts';
export * from './glb.ts';
export * from './import.ts';
export * from './outcome.ts';
export * from './result-file.ts';
export * from './runner.ts';

export interface Bridge {
  /** The queue every job goes through. */
  readonly runner: JobRunner;
  /** Run `import` on one model; see {@link importModel}. */
  importModel(input: ImportInput): Promise<ImportOutcome>;
}

/** A bridge with its own one-job-at-a-time queue. */
export function createBridge(options: BridgeOptions): Bridge {
  const runner = createJobRunner(options);
  return {
    runner,
    importModel: (input) => importModel(runner, input),
  };
}
