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

/** Validate and normalize a parsed taxonomy object, failing fast on malformed rules. */
export function validateTaxonomy(value: unknown): Taxonomy {
  if (!isRecord(value)) {
    throw new TaxonomyError('Taxonomy root must be an object');
  }
  const version = assertPositiveInteger(value['version'], 'version');
  const normalization = parseNormalization(value['normalization']);
  const base: Taxonomy = {
    version,
    normalization,
    themes: [],
    reviewFlags: [],
    duplicateDetection: { boilerplateTopLines: 12, similarityThreshold: 0.75 },
    limits: { maxTitleChars: 120, maxSnippetChars: 160, maxTokensPerDocument: 400, maxMatchesPerFlag: 30 },
  };
  base.themes = parseThemes(value['themes'], base);
  base.reviewFlags = parseReviewFlags(value['reviewFlags'], base);

  const duplicate = value['duplicateDetection'];
  if (!isRecord(duplicate)) {
    throw new TaxonomyError('duplicateDetection must be an object');
  }
  const boilerplateTopLines = assertPositiveInteger(duplicate['boilerplateTopLines'], 'duplicateDetection.boilerplateTopLines');
  const similarityThreshold = assertFiniteNumber(duplicate['similarityThreshold'], 'duplicateDetection.similarityThreshold');
  if (similarityThreshold <= 0 || similarityThreshold > 1) {
    throw new TaxonomyError('duplicateDetection.similarityThreshold must be within (0, 1]');
  }
  base.duplicateDetection = { boilerplateTopLines, similarityThreshold };

  const limits = value['limits'];
  if (!isRecord(limits)) {
    throw new TaxonomyError('limits must be an object');
  }
  base.limits = {
    maxTitleChars: assertPositiveInteger(limits['maxTitleChars'], 'limits.maxTitleChars'),
    maxSnippetChars: assertPositiveInteger(limits['maxSnippetChars'], 'limits.maxSnippetChars'),
    maxTokensPerDocument: assertPositiveInteger(limits['maxTokensPerDocument'], 'limits.maxTokensPerDocument'),
    maxMatchesPerFlag: assertPositiveInteger(limits['maxMatchesPerFlag'], 'limits.maxMatchesPerFlag'),
  };

  if (typeof value['description'] === 'string') {
    base.description = value['description'];
  }
  return base;
}

/** Load and validate a taxonomy JSON file from disk. */
export async function loadTaxonomy(
  root: string = process.cwd(),
  taxonomyPath: string = DEFAULT_TAXONOMY_PATH,
): Promise<Taxonomy> {
  const absolute = resolve(root, taxonomyPath);
  const raw = await readFile(absolute, 'utf-8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new TaxonomyError(`Invalid taxonomy JSON in ${taxonomyPath}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return validateTaxonomy(parsed);
}
