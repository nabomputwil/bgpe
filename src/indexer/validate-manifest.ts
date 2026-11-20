import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildInventory, type BaselineInventory } from '../inventory.ts';
import type { IndexConsistencyIssue } from './types.ts';

export const DEFAULT_MANIFEST_PATH = 'data/baseline-inventory.json';

/** Validate the shape of a baseline inventory object. */
