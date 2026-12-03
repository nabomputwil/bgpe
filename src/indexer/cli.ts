import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildCorpusIndex, DEFAULT_INDEX_PATH, DEFAULT_TAXONOMY_PATH } from './build-index.ts';
import { assertValidIndexSchema, validateIndexSchema } from './artifact-schema.ts';
import { DEFAULT_MANIFEST_PATH } from './validate-manifest.ts';

export const EXIT_CODES = {
  OK: 0,
  USAGE_ERROR: 2,
  SCHEMA_ERROR: 3,
  FATAL_ERROR: 4,
} as const;

export interface IndexCliOptions {
  root?: string;
  taxonomyPath?: string;
  manifestPath?: string;
  outputPath?: string;
  generatedAt?: string;
  allowManifestMismatch?: boolean;
  checkOnly?: boolean;
  dryRun?: boolean;
}

export interface IndexCliResult {
  exitCode: number;
  fileCount: number;
  violations: string[];
  written: boolean;
}

const HELP_TEXT = `Usage: node src/indexer/cli.ts [options]

Build the deterministic full-text / theme index from the baseline inventory and
taxonomy, validate its artifact schema and write data/index.json.

Options:
  --root <dir>                  Workspace root (default: current directory)
  --taxonomy <path>             Taxonomy path (default: data/taxonomy.json)
  --manifest <path>             Baseline manifest path (default: data/baseline-inventory.json)
  --output <path>               Index output path (default: data/index.json)
  --generated-at <iso>          Fixed ISO timestamp for deterministic output
  --allow-manifest-mismatch     Build even when disk files differ from the manifest
  --check-only                  Validate schema without writing the index file
  --dry-run                     Preview without writing any file
  --help                        Print this help message

Exit codes:
  0  Index built (or previewed) and schema validated
  2  Invalid CLI usage
  3  Generated artifact failed schema validation
  4  Fatal I/O or internal failure
`;

const VALUE_FLAGS: Record<string, keyof IndexCliOptions> = {
  '--root': 'root',
  '--taxonomy': 'taxonomyPath',
  '--manifest': 'manifestPath',
  '--output': 'outputPath',
  '--generated-at': 'generatedAt',
};

/** Parse index CLI arguments, throwing a descriptive error on invalid input. */
export function parseIndexArgs(argv: readonly string[]): { options: IndexCliOptions; help: boolean } {
  const options: IndexCliOptions = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      return { options, help: true };
    }
    if (arg === '--allow-manifest-mismatch') {
      options.allowManifestMismatch = true;
      continue;
    }
    if (arg === '--check-only') {
      options.checkOnly = true;
      continue;
    }
    if (arg === '--dry-run') {
      options.dryRun = true;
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
