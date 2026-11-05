import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runPipeline } from './run-pipeline.ts';
import { EXIT_CODES, type ExitCode } from './types.ts';

export interface PipelineCliArgs {
  options: {
    root?: string;
    sourceDir?: string;
    destinationDir?: string;
    quarantineDir?: string;
    reportsDir?: string;
    sourcePrefix?: string;
    generatedAt?: string;
    dryRun?: boolean;
    disableLogFile?: boolean;
  };
  help: boolean;
}

export const PIPELINE_HELP = `Usage: node src/pipeline/cli.ts [options]

Validate every Markdown source document, isolate invalid documents in the
quarantine directory and write deterministic reports and structured logs.
