import { INDEX_VERSION } from './build-index.ts';
import type { CorpusIndex, IndexedDocument, IndexThemeSummary } from './types.ts';

export interface SchemaViolation {
  /** JSON path of the offending field, e.g. `documents[3].tokens`. */
  path: string;
  /** Human-readable reason describing the expected shape. */
  message: string;
}

export interface SchemaCheckResult {
  valid: boolean;
  violations: SchemaViolation[];
}

const SHA256_RE = /^[0-9a-f]{64}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const ENCODINGS = new Set(['utf-8', 'utf-8-bom', 'utf-16le', 'utf-16be', 'binary']);
const SEVERITIES = new Set(['low', 'medium', 'high']);
const POSITIVE_INTEGER = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isStringNumberMap(value: unknown): value is Record<string, number> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'number' && Number.isFinite(item));
}

function isIndexArrayMap(value: unknown, size: number): value is Record<string, number[]> {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (postings) =>
        Array.isArray(postings) &&
        postings.every((index) => Number.isInteger(index) && index >= 0 && index < size),
    )
  );
}

