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

export interface MigrationReport {
  dryRun: boolean;
  manifestPath: string;
  destinationDir: string;
  manifest: CorpusManifest;
  copied: number;
  verified: number;
}

/** Ensure a user-supplied relative path stays inside the workspace root. */
export function assertInsideRoot(root: string, relativePath: string, label: string): string {
  if (relativePath.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(relativePath)) {
    throw new Error(`${label} must be a relative path: ${relativePath}`);
  }
  const target = resolve(root, relativePath);
  const rootWithSep = root.endsWith(sep) ? root : `${root}${sep}`;
  if (target !== root && !target.startsWith(rootWithSep)) {
    throw new Error(`${label} escapes workspace root: ${relativePath}`);
  }
  return target;
}

/** List root-level Markdown source files matching the configured prefix. */
export async function discoverSourceFiles(root: string, sourcePrefix: string): Promise<string[]> {
  if (typeof sourcePrefix !== 'string' || sourcePrefix.length === 0 || sourcePrefix.includes('/') || sourcePrefix.includes('\\')) {
    throw new Error(`Invalid sourcePrefix: ${JSON.stringify(sourcePrefix)}`);
  }
  const dirents = await readdir(root, { withFileTypes: true });
  return dirents
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.toLowerCase().endsWith('.md') &&
        entry.name.startsWith(sourcePrefix) &&
        entry.name !== 'README.md' &&
        entry.name !== 'CHANGELOG.md',
    )
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
