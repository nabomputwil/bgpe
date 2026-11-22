import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildInventory, type BaselineInventory } from '../inventory.ts';
import type { IndexConsistencyIssue } from './types.ts';

export const DEFAULT_MANIFEST_PATH = 'data/baseline-inventory.json';

/** Validate the shape of a baseline inventory object. */
export function assertValidManifest(manifest: unknown, label: string): BaselineInventory {
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    throw new Error(`Invalid ${label}: root must be an object`);
  }
  const candidate = manifest as Record<string, unknown>;
  if (!Array.isArray(candidate['entries'])) {
    throw new Error(`Invalid ${label}: entries must be an array`);
  }
  if (typeof candidate['fileCount'] !== 'number' || candidate['fileCount'] !== candidate['entries'].length) {
    throw new Error(`Invalid ${label}: fileCount does not match entries.length`);
  }
  const seen = new Set<string>();
  for (const [index, entry] of candidate['entries'].entries()) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(`Invalid ${label}: entries[${index}] must be an object`);
    }
    const item = entry as Record<string, unknown>;
    if (typeof item['path'] !== 'string' || item['path'].length === 0) {
      throw new Error(`Invalid ${label}: entries[${index}].path must be a non-empty string`);
    }
    if (seen.has(item['path'])) {
      throw new Error(`Invalid ${label}: duplicate path ${item['path']}`);
    }
    seen.add(item['path']);
    if (typeof item['sha256'] !== 'string' || !/^[0-9a-f]{64}$/.test(item['sha256'])) {
      throw new Error(`Invalid ${label}: entries[${index}].sha256 must be a 64-char hex digest`);
    }
    if (typeof item['bytes'] !== 'number' || !Number.isInteger(item['bytes']) || item['bytes'] < 0) {
      throw new Error(`Invalid ${label}: entries[${index}].bytes must be a non-negative integer`);
    }
  }
  return manifest as BaselineInventory;
}

/** Read and validate a baseline manifest from the workspace. */
export async function loadManifest(
  root: string,
  manifestPath: string = DEFAULT_MANIFEST_PATH,
): Promise<BaselineInventory> {
  const absolute = resolve(root, manifestPath);
  const raw = await readFile(absolute, 'utf-8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid manifest JSON at ${manifestPath}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return assertValidManifest(parsed, manifestPath);
}

/**
 * Compare the manifest against the on-disk Markdown corpus using the same
 * inventory rules as `verify-baseline`, returning sorted consistency issues.
 */
export async function checkManifestConsistency(
  root: string,
  manifestPath: string = DEFAULT_MANIFEST_PATH,
): Promise<{ manifest: BaselineInventory; issues: IndexConsistencyIssue[] }> {
  const manifest = await loadManifest(root, manifestPath);
  const current = await buildInventory({ root });
  const expected = new Map(manifest.entries.map((entry) => [entry.path, entry]));
  const actual = new Map(current.entries.map((entry) => [entry.path, entry]));
  const issues: IndexConsistencyIssue[] = [];

  for (const [path, baselineEntry] of expected) {
    const found = actual.get(path);
    if (!found) {
      issues.push({ path, kind: 'missing', detail: 'Manifest entry is missing on disk' });
    } else if (found.sha256 !== baselineEntry.sha256 || found.bytes !== baselineEntry.bytes) {
      issues.push({ path, kind: 'modified', detail: 'Raw bytes or SHA-256 differ from manifest' });
    }
  }
  for (const path of actual.keys()) {
    if (!expected.has(path)) {
      issues.push({ path, kind: 'added', detail: 'File on disk is not listed in manifest' });
    }
  }
  issues.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { manifest, issues };
}
