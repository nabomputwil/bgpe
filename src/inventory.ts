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

