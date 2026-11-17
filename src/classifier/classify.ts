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
function selectMatches(keywords: readonly string[], title: string, body: string, lineOffset: number): KeywordMatch[] {
  const candidates: KeywordMatch[] = [];
  for (const keyword of keywords) {
    candidates.push(...findKeywordMatches(title, keyword, 'title'));
    candidates.push(...findKeywordMatches(body, keyword, 'body', lineOffset));
  }
  candidates.sort((a, b) => {
    const aLength = a.keyword.length;
    const bLength = b.keyword.length;
    if (aLength !== bLength) {
      return bLength - aLength;
    }
    if (a.field !== b.field) {
      return a.field === 'title' ? -1 : 1;
    }
    return a.offset - b.offset || (a.keyword < b.keyword ? -1 : a.keyword > b.keyword ? 1 : 0);
  });

  const selected: KeywordMatch[] = [];
  const claimed: Array<{ field: 'title' | 'body'; start: number; end: number }> = [];
  for (const candidate of candidates) {
    const end = candidate.offset + candidate.keyword.length;
    const overlaps = claimed.some(
      (range) => range.field === candidate.field && candidate.offset < range.end && end > range.start,
    );
    if (overlaps) {
      continue;
    }
    claimed.push({ field: candidate.field, start: candidate.offset, end });
    selected.push(candidate);
  }
  selected.sort((a, b) => {
    if (a.field !== b.field) {
      return a.field === 'title' ? -1 : 1;
    }
    return a.offset - b.offset || (a.keyword < b.keyword ? -1 : a.keyword > b.keyword ? 1 : 0);
  });
  return selected;
}

/** Assign taxonomy themes based on weighted unique keyword hits. */
export function assignThemes(taxonomy: Taxonomy, title: string, body: string): ThemeAssignment[] {
  const assignments: ThemeAssignment[] = [];
  for (const theme of taxonomy.themes) {
    const keywords = theme.keywords.map((keyword) => normalizeKeyword(keyword, taxonomy.normalization));
    const matches = selectMatches(keywords, title, body, 1);
    const unique = [...new Set(matches.map((match) => match.keyword))].sort();
    if (unique.length === 0) {
      continue;
    }
    assignments.push({
      id: theme.id,
      label: theme.label,
      score: Math.round(unique.length * theme.weight * 100) / 100,
      matchedKeywords: unique,
    });
  }
  return assignments.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Evaluate keyword-driven review flags for a single document. */
export function evaluateKeywordFlags(
  taxonomy: Taxonomy,
  title: string,
  body: string,
): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  for (const rule of taxonomy.reviewFlags) {
    if (rule.rule !== 'keyword' || !rule.keywords) {
      continue;
    }
    const keywords = rule.keywords.map((keyword) => normalizeKeyword(keyword, taxonomy.normalization));
    const matches = selectMatches(keywords, title, body, 1);
    if (matches.length === 0) {
      continue;
    }
    const unique = [...new Set(matches.map((match) => match.keyword))].sort();
    const capped = unique.slice(0, taxonomy.limits.maxMatchesPerFlag);
    flags.push({
      id: rule.id,
      label: rule.label,
      severity: rule.severity,
      reason: `${rule.description}（命中 ${unique.length} 个词：${capped.join('、')}${unique.length > capped.length ? ' 等' : ''}）`,
      matches: capped,
    });
  }
  return flags;
}

/** Combine keyword flags and duplicate flags, computing the highest risk level. */
export function finalizeClassification(
  taxonomy: Taxonomy,
  themes: ThemeAssignment[],
  keywordFlags: ReviewFlag[],
  duplicateFlags: ReviewFlag[],
  contentHash: string,
  boilerplateHash: string,
): ClassificationResult {
  const flags = [...keywordFlags, ...duplicateFlags].sort((a, b) => {
    const rankDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    return rankDiff !== 0 ? rankDiff : (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
  let riskLevel: Severity | null = null;
  for (const flag of flags) {
    if (riskLevel === null || SEVERITY_RANK[flag.severity] > SEVERITY_RANK[riskLevel]) {
      riskLevel = flag.severity;
    }
  }
  return { themes, flags, contentHash, boilerplateHash, riskLevel };
}

/** Classify one document using normalized title/body text and taxonomy rules. */
export function classifyDocument(
  taxonomy: Taxonomy,
  input: ClassifyInput,
): ClassificationResult {
  const title = normalizeText(input.title, taxonomy.normalization);
  const body = normalizeText(input.body, taxonomy.normalization);
  const contentHash = sha256Text(`${title}\n${body}`);
  const boilerplateHash = sha256Text(boilerplateFingerprint(body, taxonomy.duplicateDetection.boilerplateTopLines));
  const themes = assignThemes(taxonomy, title, body);
  const flags = evaluateKeywordFlags(taxonomy, title, body);
  return finalizeClassification(taxonomy, themes, flags, [], contentHash, boilerplateHash);
}

/** Extract capped token list for the full-text index. */
export function extractTokens(taxonomy: Taxonomy, text: string): string[] {
  const normalized = normalizeText(text, taxonomy.normalization);
  const counts = new Map<string, number>();
  for (const token of tokenize(normalized)) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, taxonomy.limits.maxTokensPerDocument)
    .map(([token]) => token);
}
