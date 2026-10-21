import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { migrateCorpus, type MigrateOptions } from './migrate-corpus.ts';

export interface CliArgs {
  options: MigrateOptions;
  help: boolean;
}

const HELP_TEXT = `Usage: node scripts/migration/cli.ts [options]

Copy root-level 2026*.md reports into content/corpus/ using normalized slugs
and write data/corpus-manifest.json.

Options:
  --dry-run                 Preview migration without writing files
  --root <dir>              Workspace root (default: current directory)
  --prefix <prefix>         Source filename prefix (default: 2026)
  --output-dir <dir>        Destination directory (default: content/corpus)
  --manifest <path>         Manifest path (default: data/corpus-manifest.json)
  --generated-at <iso>      Fixed ISO timestamp for deterministic manifests
  --help                    Print this help message
`;

/** Parse CLI arguments, throwing a descriptive error on invalid input. */
export function parseCliArgs(argv: readonly string[]): CliArgs {
  const options: MigrateOptions = {};
  const valueFlags: Record<string, keyof MigrateOptions> = {
    '--root': 'root',
    '--prefix': 'sourcePrefix',
    '--output-dir': 'destinationDir',
    '--manifest': 'manifestPath',
    '--generated-at': 'generatedAt',
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      return { options, help: true };
    }
    if (arg === '--dry-run') {
      options.dryRun = true;
      continue;
    }
    const key = valueFlags[arg];
    if (key) {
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

const isDirectRun = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  try {
    const { options, help } = parseCliArgs(process.argv.slice(2));
    if (help) {
      console.log(HELP_TEXT);
    } else {
      const report = await migrateCorpus(options);
      const verb = report.dryRun ? 'Dry run complete' : 'Corpus migration complete';
      console.log(`${verb}: ${report.manifest.fileCount} file(s), ${report.manifest.totalBytes} bytes`);
      if (report.dryRun) {
        console.log(`Would write ${report.destinationDir}/ and ${report.manifestPath}`);
      } else {
        console.log(`Wrote ${report.copied} file(s) to ${report.destinationDir}/ and manifest to ${report.manifestPath}`);
      }
    }
  } catch (error) {
    console.error(`Migration failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
