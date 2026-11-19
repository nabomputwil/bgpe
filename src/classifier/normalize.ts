import { stripHiddenCharacters } from '../core/unicode.ts';
import type { Taxonomy } from './types.ts';

/** Basic CJK-tolerant tokenization: runs of letters/digits, plus individual Han characters. */
export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  const pattern = /[\p{L}\p{N}]+/gu;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const segment = match[0];
    if (/^[\u3400-\u9fff\uf900-\ufaff]+$/u.test(segment)) {
      for (const char of segment) {
        tokens.push(char);
      }
    } else {
      tokens.push(segment);
    }
  }
  return tokens;
}

/** Normalize text for deterministic keyword matching and tokenization. */
export function normalizeText(text: string, options: Taxonomy['normalization']): string {
  let result = options.stripHiddenCharacters ? stripHiddenCharacters(text) : text;
  if (options.foldWidth) {
    result = result.normalize('NFKC');
  }
  if (options.lowercase) {
    result = result.toLowerCase();
  }
  return result.replace(/\s+/g, ' ').trim();
}

/** Normalize a keyword using the same pipeline as document text. */
export function normalizeKeyword(keyword: string, options: Taxonomy['normalization']): string {
  return normalizeText(keyword, options);
}

/** Build a set of character bigrams for near-duplicate similarity comparison. */
export function bigrams(text: string): Set<string> {
  const compact = text.replace(/\s+/g, '');
  const result = new Set<string>();
  for (let index = 0; index < compact.length - 1; index += 1) {
    result.add(compact.slice(index, index + 2));
  }
  return result;
}

/** Jaccard similarity of two character-bigram sets, rounded to 4 decimals. */
export function bigramSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) {
    return 1;
  }
  if (a.size === 0 || b.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const gram of a) {
    if (b.has(gram)) {
      intersection += 1;
    }
  }
  const union = a.size + b.size - intersection;
  return Math.round((intersection / union) * 10000) / 10000;
}
