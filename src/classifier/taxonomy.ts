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

function parseNormalization(value: unknown): Taxonomy['normalization'] {
  if (!isRecord(value)) {
    throw new TaxonomyError('normalization must be an object');
  }
  for (const key of ['stripHiddenCharacters', 'foldWidth', 'lowercase'] as const) {
    if (typeof value[key] !== 'boolean') {
      throw new TaxonomyError(`normalization.${key} must be a boolean`);
    }
  }
  return {
    stripHiddenCharacters: value['stripHiddenCharacters'] as boolean,
    foldWidth: value['foldWidth'] as boolean,
    lowercase: value['lowercase'] as boolean,
  };
}

function parseThemes(value: unknown, taxonomy: Taxonomy): TaxonomyTheme[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new TaxonomyError('themes must be a non-empty array');
  }
  const seen = new Set<string>();
  return value.map((item, index) => {
    if (!isRecord(item)) {
      throw new TaxonomyError(`themes[${index}] must be an object`);
    }
    const id = item['id'];
    const label = item['label'];
    const weight = assertFiniteNumber(item['weight'], `themes[${index}].weight`);
    const keywords = item['keywords'];
    if (typeof id !== 'string' || !THEME_ID.test(id)) {
      throw new TaxonomyError(`themes[${index}].id must be a lowercase slug`);
    }
    if (seen.has(id)) {
      throw new TaxonomyError(`Duplicate theme id: ${id}`);
    }
    seen.add(id);
    if (typeof label !== 'string' || label.trim().length === 0) {
      throw new TaxonomyError(`themes[${index}].label must be a non-empty string`);
    }
    if (!Array.isArray(keywords) || keywords.length === 0) {
      throw new TaxonomyError(`themes[${index}].keywords must be a non-empty array`);
    }
    const normalizedKeywords = keywords.map((keyword, keywordIndex) => {
      if (typeof keyword !== 'string' || normalizeKeyword(keyword, taxonomy.normalization).length === 0) {
        throw new TaxonomyError(`themes[${index}].keywords[${keywordIndex}] must be a non-empty string`);
      }
      return normalizeKeyword(keyword, taxonomy.normalization);
    });
    return { id, label, weight, keywords: [...new Set(normalizedKeywords)] };
  });
}

function parseReviewFlags(value: unknown, taxonomy: Taxonomy): TaxonomyFlagRule[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new TaxonomyError('reviewFlags must be a non-empty array');
  }
  const seen = new Set<string>();
  return value.map((item, index) => {
    if (!isRecord(item)) {
      throw new TaxonomyError(`reviewFlags[${index}] must be an object`);
    }
    const id = item['id'];
    const label = item['label'];
    const severity = item['severity'];
    const description = item['description'];
    const rule = item['rule'];
    if (typeof id !== 'string' || !FLAG_ID.test(id)) {
      throw new TaxonomyError(`reviewFlags[${index}].id must be a lowercase slug`);
    }
    if (seen.has(id)) {
      throw new TaxonomyError(`Duplicate review flag id: ${id}`);
    }
    seen.add(id);
    if (typeof label !== 'string' || label.trim().length === 0) {
      throw new TaxonomyError(`reviewFlags[${index}].label must be a non-empty string`);
    }
    if (typeof severity !== 'string' || !SEVERITIES.includes(severity as Severity)) {
      throw new TaxonomyError(`reviewFlags[${index}].severity must be one of ${SEVERITIES.join(', ')}`);
    }
    if (typeof description !== 'string' || description.trim().length === 0) {
      throw new TaxonomyError(`reviewFlags[${index}].description must be a non-empty string`);
    }
    if (rule !== 'keyword' && rule !== 'duplicate') {
      throw new TaxonomyError(`reviewFlags[${index}].rule must be "keyword" or "duplicate"`);
    }
    const out: TaxonomyFlagRule = {
      id,
      label,
      severity: severity as Severity,
      description,
      rule,
    };
    if (rule === 'keyword') {
      const keywords = item['keywords'];
      if (!Array.isArray(keywords) || keywords.length === 0) {
        throw new TaxonomyError(`reviewFlags[${index}].keywords must be a non-empty array`);
      }
      out.keywords = [...new Set(
        keywords.map((keyword, keywordIndex) => {
          if (typeof keyword !== 'string' || normalizeKeyword(keyword, taxonomy.normalization).length === 0) {
            throw new TaxonomyError(`reviewFlags[${index}].keywords[${keywordIndex}] must be a non-empty string`);
          }
          return normalizeKeyword(keyword, taxonomy.normalization);
        }),
      )];
    }
    return out;
  });
}
