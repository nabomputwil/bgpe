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

function checkFlag(flag: unknown, path: string, violations: SchemaViolation[]): void {
  if (!isRecord(flag)) {
    violations.push({ path, message: 'flag must be an object' });
    return;
  }
  if (typeof flag['id'] !== 'string' || flag['id'].length === 0) {
    violations.push({ path: `${path}.id`, message: 'flag.id must be a non-empty string' });
  }
  if (typeof flag['label'] !== 'string') {
    violations.push({ path: `${path}.label`, message: 'flag.label must be a string' });
  }
  if (typeof flag['severity'] !== 'string' || !SEVERITIES.has(flag['severity'])) {
    violations.push({ path: `${path}.severity`, message: 'flag.severity must be low, medium or high' });
  }
  if (typeof flag['reason'] !== 'string') {
    violations.push({ path: `${path}.reason`, message: 'flag.reason must be a string' });
  }
}

function checkDocument(doc: unknown, path: string, violations: SchemaViolation[]): void {
  if (!isRecord(doc)) {
    violations.push({ path, message: 'document must be an object' });
    return;
  }
  if (typeof doc['path'] !== 'string' || doc['path'].length === 0) {
    violations.push({ path: `${path}.path`, message: 'document.path must be a non-empty string' });
  }
  if (!POSITIVE_INTEGER(doc['bytes'])) {
    violations.push({ path: `${path}.bytes`, message: 'document.bytes must be a non-negative integer' });
  }
  if (typeof doc['sha256'] !== 'string' || !SHA256_RE.test(doc['sha256'])) {
    violations.push({ path: `${path}.sha256`, message: 'document.sha256 must be a 64-char lowercase hex digest' });
  }
  if (typeof doc['encoding'] !== 'string' || !ENCODINGS.has(doc['encoding'])) {
    violations.push({ path: `${path}.encoding`, message: 'document.encoding is not a known encoding' });
  }
  if (typeof doc['title'] !== 'string') {
    violations.push({ path: `${path}.title`, message: 'document.title must be a string' });
  }
  if (typeof doc['snippet'] !== 'string') {
    violations.push({ path: `${path}.snippet`, message: 'document.snippet must be a string' });
  }
  if (!isStringArray(doc['tokens'])) {
    violations.push({ path: `${path}.tokens`, message: 'document.tokens must be an array of strings' });
  }
  if (!isStringArray(doc['themes'])) {
    violations.push({ path: `${path}.themes`, message: 'document.themes must be an array of strings' });
  }
  if (!isStringNumberMap(doc['themeScores'])) {
    violations.push({ path: `${path}.themeScores`, message: 'document.themeScores must map strings to numbers' });
  }
  if (!Array.isArray(doc['flags'])) {
    violations.push({ path: `${path}.flags`, message: 'document.flags must be an array' });
  } else {
    doc['flags'].forEach((flag, index) => checkFlag(flag, `${path}.flags[${index}]`, violations));
  }
  if (doc['riskLevel'] !== null && (typeof doc['riskLevel'] !== 'string' || !SEVERITIES.has(doc['riskLevel']))) {
    violations.push({ path: `${path}.riskLevel`, message: 'document.riskLevel must be null, low, medium or high' });
  }
  if (typeof doc['contentHash'] !== 'string' || !SHA256_RE.test(doc['contentHash'])) {
    violations.push({ path: `${path}.contentHash`, message: 'document.contentHash must be a 64-char lowercase hex digest' });
  }
  if (typeof doc['boilerplateHash'] !== 'string' || !SHA256_RE.test(doc['boilerplateHash'])) {
    violations.push({ path: `${path}.boilerplateHash`, message: 'document.boilerplateHash must be a 64-char lowercase hex digest' });
  }
}

function checkThemeSummary(item: unknown, path: string, violations: SchemaViolation[]): void {
  if (!isRecord(item)) {
    violations.push({ path, message: 'themeCatalog entry must be an object' });
    return;
  }
  if (typeof item['id'] !== 'string' || item['id'].length === 0) {
    violations.push({ path: `${path}.id`, message: 'themeCatalog entry id must be a non-empty string' });
  }
  if (typeof item['label'] !== 'string') {
    violations.push({ path: `${path}.label`, message: 'themeCatalog entry label must be a string' });
  }
  if (!POSITIVE_INTEGER(item['documentCount'])) {
    violations.push({ path: `${path}.documentCount`, message: 'themeCatalog entry documentCount must be a non-negative integer' });
  }
}

/**
 * Validate the structural schema and cross-field invariants of a generated
 * corpus index. Returns all violations instead of throwing on the first one.
 */
