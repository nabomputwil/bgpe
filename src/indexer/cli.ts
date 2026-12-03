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
