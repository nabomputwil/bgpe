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
