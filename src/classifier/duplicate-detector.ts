import type { ClassificationResult, ReviewFlag, Taxonomy, TaxonomyFlagRule } from './types.ts';
import { bigrams, bigramSimilarity } from './normalize.ts';

/** Inputs for duplicate detection across a batch of classified documents. */
export interface DuplicateCandidate {
  path: string;
  title: string;
  body: string;
  classification: ClassificationResult;
}

export interface DuplicateDetectionResult {
  /** Map from document path to its duplicate-content review flags. */
  flagsByPath: Map<string, ReviewFlag[]>;
  /** Number of documents that are exact duplicates. */
  exactCount: number;
  /** Number of documents that are near duplicates. */
  nearCount: number;
}

function findDuplicateRule(taxonomy: Taxonomy): TaxonomyFlagRule {
  const rule = taxonomy.reviewFlags.find((flag) => flag.rule === 'duplicate');
  if (!rule) {
    throw new Error('Taxonomy is missing a duplicate review flag rule');
  }
  return rule;
}

function makeFlag(
  rule: TaxonomyFlagRule,
  duplicateOf: string,
  kind: 'exact' | 'near',
  similarity: number,
): ReviewFlag {
  return {
    id: rule.id,
    label: rule.label,
    severity: rule.severity,
    reason:
      kind === 'exact'
        ? `正文与 ${duplicateOf} 完全一致（规范化 SHA-256 相同）`
        : `正文与 ${duplicateOf} 高度相似（字符二元组相似度 ${similarity.toFixed(4)}）`,
    matches: [],
    duplicateOf,
    duplicateKind: kind,
    similarity,
  };
}

/**
 * Group documents by normalized content hash, then by boilerplate fingerprint.
 * Within each boilerplate group, exact duplicates are flagged against the first
 * document in sorted path order, and near duplicates are flagged when their
 * character-bigram similarity meets the configured threshold.
 */
