import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { detectEncoding, inspectFile, sha256, toPosixPath, type DetectedEncoding } from '../../src/inventory.ts';
import { createSlugCandidate, resolveSlugCollisions } from './slug.ts';

export const DEFAULT_SOURCE_PREFIX = '2026';
export const DEFAULT_DESTINATION_DIR = 'content/corpus';
export const DEFAULT_MANIFEST_PATH = 'data/corpus-manifest.json';

export interface CorpusEntry {
  /** Original POSIX path relative to the repository root. */
  source: string;
  /** Destination POSIX path relative to the repository root. */
  destination: string;
  /** Normalized, collision-free slug (without extension). */
  slug: string;
  /** Human-readable document title. */
  title: string;
  /** File size in bytes (identical to source). */
  bytes: number;
  /** Hex-encoded SHA-256 digest of the copied bytes. */
  sha256: string;
  /** Detected text encoding. */
  encoding: DetectedEncoding;
}

export interface CorpusManifest {
  version: number;
  generatedAt: string;
  root: string;
  sourcePrefix: string;
  destinationDir: string;
  fileCount: number;
  totalBytes: number;
  entries: CorpusEntry[];
}

export interface MigrateOptions {
  /** Workspace root (defaults to process.cwd()). */
  root?: string;
  /** Only copy root-level `.md` files whose name starts with this prefix. */
  sourcePrefix?: string;
  /** Destination directory relative to root. */
  destinationDir?: string;
  /** Manifest output path relative to root. */
  manifestPath?: string;
  /** ISO timestamp override for deterministic manifest output. */
  generatedAt?: string;
  /** Preview the migration without writing any files. */
  dryRun?: boolean;
}
