import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildInventory, type BaselineInventory } from './inventory.ts';

export interface VerificationIssue {
  path: string;
  kind: 'missing' | 'added' | 'modified';
  detail: string;
}

