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
