import { createHash } from 'node:crypto';
import { normalizeKeyword, normalizeText, tokenize } from './normalize.ts';
import type {
  ClassificationResult,
  KeywordMatch,
  ReviewFlag,
  Severity,
  Taxonomy,
  TaxonomyFlagRule,
  ThemeAssignment,
} from './types.ts';

export interface ClassifyInput {
  path: string;
  title: string;
  body: string;
}

const SEVERITY_RANK: Record<Severity, number> = { low: 0, medium: 1, high: 2 };

export function sha256Text(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Locate all occurrences of a keyword in normalized text, ordered by offset. */
export function findKeywordMatches(
  normalizedText: string,
  keyword: string,
  field: 'title' | 'body',
  lineOffset = 0,
): KeywordMatch[] {
  const matches: KeywordMatch[] = [];
  if (keyword.length === 0) {
    return matches;
  }
  let from = 0;
  while (from <= normalizedText.length - keyword.length) {
    const offset = normalizedText.indexOf(keyword, from);
    if (offset === -1) {
      break;
    }
    const line = lineOffset + normalizedText.slice(0, offset).split('\n').length;
    matches.push({ keyword, offset, line, field });
    from = offset + keyword.length;
  }
  return matches;
}

/** Build a normalized representation of the leading boilerplate lines of a document. */
export function boilerplateFingerprint(normalizedBody: string, topLines: number): string {
  return normalizedBody
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, topLines)
    .join('\n');
}

/** Resolve overlapping keywords by preferring the longest, then earliest match. */
