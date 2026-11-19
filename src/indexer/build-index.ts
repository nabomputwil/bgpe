import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  classifyDocument,
  detectDuplicates,
  extractTokens,
  finalizeClassification,
  loadTaxonomy,
  normalizeText,
  stripHiddenCharacters,
  type ClassificationResult,
  type Taxonomy,
} from '../classifier/index.ts';
import { decodeDocument } from '../core/parser.ts';
import { cleanText } from '../core/unicode.ts';
import type { InventoryEntry } from '../inventory.ts';
import { checkManifestConsistency, DEFAULT_MANIFEST_PATH } from './validate-manifest.ts';
import type {
  CorpusIndex,
  IndexBuildOptions,
  IndexBuildResult,
  IndexedDocument,
  IndexSummary,
  IndexThemeSummary,
} from './types.ts';

export const INDEX_VERSION = 1;
export const DEFAULT_INDEX_PATH = 'data/index.json';
export const DEFAULT_TAXONOMY_PATH = 'data/taxonomy.json';

/** Extract a clean, bounded title from the filename stem (hidden characters removed). */
export function deriveTitle(path: string, maxChars: number): string {
  const filename = path.split('/').pop() ?? path;
  const stem = stripHiddenCharacters(filename).replace(/\.md$/i, '');
  const cleaned = cleanText(stem.replace(/--[^/]+$/, ''));
  return cleaned.length > maxChars ? cleaned.slice(0, maxChars) : cleaned;
}

/** Build a bounded, single-line snippet from normalized body text. */
export function deriveSnippet(body: string, maxChars: number): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length > maxChars ? flat.slice(0, maxChars) : flat;
}

/** Decode a corpus file leniently for indexing (BOM and hidden characters allowed). */
export function readIndexableText(root: string, entry: InventoryEntry): { title: string; body: string } {
  const buffer = readFileSyncSafe(root, entry.path);
  const { text } = decodeDocument(buffer, entry.path);
  return { title: text.split(/\r\n|\n|\r/)[0] ?? '', body: text };
}

function readFileSyncSafe(root: string, relativePath: string): Buffer {
  // Synchronous read is intentionally avoided; callers use the async wrapper below.
  throw new Error(`Unreachable: ${root} ${relativePath}`);
}

/** Assemble inverted indexes and summary counts from indexed documents. */
