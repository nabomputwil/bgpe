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
