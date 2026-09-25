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
