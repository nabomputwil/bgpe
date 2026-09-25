import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildInventory } from '../src/inventory.ts';

export interface GenerateBaselineOptions {
  root?: string;
  output?: string;
  extension?: string;
  generatedAt?: string;
}
