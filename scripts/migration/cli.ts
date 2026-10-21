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
