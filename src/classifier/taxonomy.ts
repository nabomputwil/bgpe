import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { normalizeKeyword } from './normalize.ts';
import type { Severity, Taxonomy, TaxonomyFlagRule, TaxonomyTheme } from './types.ts';

export const DEFAULT_TAXONOMY_PATH = 'data/taxonomy.json';

const SEVERITIES: readonly Severity[] = ['low', 'medium', 'high'];
const THEME_ID = /^[a-z][a-z0-9-]*$/;
const FLAG_ID = /^[a-z][a-z0-9-]*$/;

export class TaxonomyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TaxonomyError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertFiniteNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TaxonomyError(`${label} must be a finite number`);
  }
  return value;
}

function assertPositiveInteger(value: unknown, label: string): number {
  const num = assertFiniteNumber(value, label);
  if (!Number.isInteger(num) || num <= 0) {
    throw new TaxonomyError(`${label} must be a positive integer`);
  }
  return num;
}

