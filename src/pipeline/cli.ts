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

Options:
  --dry-run                 Preview without writing files, reports or logs
  --root <dir>              Workspace root (default: current directory)
  --source-dir <dir>        Source directory (default: content/corpus)
  --destination-dir <dir>   Accepted documents (default: content/processed)
  --quarantine-dir <dir>    Invalid documents (default: content/quarantine)
  --reports-dir <dir>       Reports and logs (default: data/reports)
  --source-prefix <prefix>  Only process files with this basename prefix
  --generated-at <iso>      Fixed ISO timestamp for deterministic reports
  --no-log-file             Do not write the JSON-lines log file
  --help                    Print this help message

Exit codes:
  0  All documents valid (or --dry-run)
  1  Batch completed with quarantined documents
  2  Invalid CLI usage or configuration error
  3  Fatal I/O or internal failure
`;

const VALUE_FLAGS: Record<string, keyof Omit<PipelineCliArgs['options'], 'dryRun' | 'disableLogFile'>> = {
  '--root': 'root',
  '--source-dir': 'sourceDir',
  '--destination-dir': 'destinationDir',
  '--quarantine-dir': 'quarantineDir',
  '--reports-dir': 'reportsDir',
  '--source-prefix': 'sourcePrefix',
  '--generated-at': 'generatedAt',
};

/** Parse pipeline CLI arguments; throws on unknown flags or missing values. */
export function parsePipelineArgs(argv: readonly string[]): PipelineCliArgs {
  const options: PipelineCliArgs['options'] = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      return { options, help: true };
    }
    if (arg === '--dry-run') {
      options.dryRun = true;
      continue;
    }
    if (arg === '--no-log-file') {
      options.disableLogFile = true;
      continue;
    }
    const key = VALUE_FLAGS[arg];
    if (key !== undefined) {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new Error(`Missing value for ${arg}`);
      }
      if (key === 'generatedAt' && Number.isNaN(Date.parse(value))) {
        throw new Error(`Invalid --generated-at timestamp: ${value}`);
      }
      (options as Record<string, unknown>)[key] = value;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return { options, help: false };
}
