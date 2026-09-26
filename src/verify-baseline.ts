import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildInventory, type BaselineInventory } from './inventory.ts';

export interface VerificationIssue {
  path: string;
  kind: 'missing' | 'added' | 'modified';
  detail: string;
}

export interface VerificationResult {
  ok: boolean;
  checked: number;
  issues: VerificationIssue[];
}

/** Compare the current files against a stored baseline inventory. */
export async function verifyBaseline(
  baselinePath: string,
  root: string = process.cwd(),
): Promise<VerificationResult> {
  const absoluteRoot = resolve(root);
  const raw = await readFile(resolve(absoluteRoot, baselinePath), 'utf-8');
  const baseline = JSON.parse(raw) as BaselineInventory;
  if (!Array.isArray(baseline.entries)) {
    throw new Error('Invalid baseline inventory: entries must be an array');
  }

  const current = await buildInventory({ root: absoluteRoot });
  const baselineMap = new Map(baseline.entries.map((entry) => [entry.path, entry]));
  const currentMap = new Map(current.entries.map((entry) => [entry.path, entry]));
  const issues: VerificationIssue[] = [];

  for (const [path, expected] of baselineMap) {
    const actual = currentMap.get(path);
    if (!actual) {
      issues.push({ path, kind: 'missing', detail: 'File listed in baseline no longer exists' });
    } else if (actual.sha256 !== expected.sha256 || actual.bytes !== expected.bytes) {
      issues.push({ path, kind: 'modified', detail: 'Content checksum or size differs from baseline' });
    }
  }
  for (const path of currentMap.keys()) {
    if (!baselineMap.has(path)) {
      issues.push({ path, kind: 'added', detail: 'File not present in baseline inventory' });
    }
  }

  issues.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { ok: issues.length === 0, checked: baselineMap.size, issues };
}
