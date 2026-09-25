import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

/** Supported encodings detected for baseline Markdown files. */
export type DetectedEncoding = 'utf-8' | 'utf-8-bom' | 'utf-16le' | 'utf-16be' | 'binary';

export interface InventoryEntry {
  /** POSIX-style path relative to the workspace root. */
  path: string;
  /** File size in bytes. */
  bytes: number;
  /** Hex-encoded SHA-256 digest of the raw file bytes. */
  sha256: string;
  /** Detected text encoding (or "binary" when no text encoding applies). */
  encoding: DetectedEncoding;
}

export interface BaselineInventory {
  version: number;
  generatedAt: string;
  root: string;
  fileCount: number;
  totalBytes: number;
  entries: InventoryEntry[];
}

export interface ScanOptions {
  /** Directory to scan (defaults to process.cwd()). */
  root?: string;
  /** File extension filter (defaults to ".md"). */
  extension?: string;
  /** ISO timestamp override for deterministic output. */
  generatedAt?: string;
  /** Additional relative POSIX paths to exclude from the scan. */
  exclude?: readonly string[];
}

const DEFAULT_EXTENSION = '.md';

/** Project documentation files that are not part of the content corpus. */
export const DEFAULT_EXCLUDES: readonly string[] = ['README.md', 'CHANGELOG.md'];

export function toPosixPath(value: string): string {
  return value.split(sep).join('/');
}

/**
 * Heuristically detect the encoding of a raw byte buffer.
 * BOMs take precedence, followed by NUL-byte patterns for UTF-16 and a
 * strict UTF-8 validation pass; undecodable content is reported as binary.
 */
export function detectEncoding(buffer: Buffer): DetectedEncoding {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return 'utf-8-bom';
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return 'utf-16le';
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return 'utf-16be';
  }
  if (buffer.length >= 4 && buffer[0] === 0x00 && buffer[2] === 0x00 && buffer[1] !== 0x00) {
    return 'utf-16be';
  }
  if (buffer.length >= 4 && buffer[1] === 0x00 && buffer[3] === 0x00 && buffer[0] !== 0x00) {
    return 'utf-16le';
  }
  if (buffer.includes(0x00)) {
    return 'binary';
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return 'utf-8';
  } catch {
    return 'binary';
  }
}

export function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

/** Recursively collect matching file paths, sorted deterministically. */
export async function collectFiles(
  root: string,
  extension: string = DEFAULT_EXTENSION,
  excludes: readonly string[] = DEFAULT_EXCLUDES,
): Promise<string[]> {
  const normalizedExt = extension.startsWith('.') ? extension.toLowerCase() : `.${extension.toLowerCase()}`;
  const excluded = new Set(excludes.map((p) => toPosixPath(p)));
  const results: string[] = [];

  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === '.git' || entry.name === 'node_modules') {
        continue;
      }
      const fullPath = join(dir, entry.name);
      const relPath = toPosixPath(relative(root, fullPath));
      if (excluded.has(relPath)) {
        continue;
      }
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(normalizedExt)) {
        results.push(relPath);
      }
    }
  }

  await walk(root);
  return results.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Build an inventory entry for a single file. */
export async function inspectFile(root: string, relativePath: string): Promise<InventoryEntry> {
  const absolutePath = resolve(root, relativePath);
  const info = await stat(absolutePath);
  if (!info.isFile()) {
    throw new Error(`Not a regular file: ${relativePath}`);
  }
  const buffer = await readFile(absolutePath);
  return {
    path: toPosixPath(relativePath),
    bytes: buffer.length,
    sha256: sha256(buffer),
    encoding: detectEncoding(buffer),
  };
}

/** Scan the target directory and produce a complete baseline inventory. */
export async function buildInventory(options: ScanOptions = {}): Promise<BaselineInventory> {
  const root = resolve(options.root ?? process.cwd());
  const extension = options.extension ?? DEFAULT_EXTENSION;
  const excludes = options.exclude ?? DEFAULT_EXCLUDES;
  const paths = await collectFiles(root, extension, excludes);
  const entries: InventoryEntry[] = [];

  for (const filePath of paths) {
    entries.push(await inspectFile(root, filePath));
  }

  return {
    version: 1,
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    root: '.',
    fileCount: entries.length,
    totalBytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
    entries,
  };
}
