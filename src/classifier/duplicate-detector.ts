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
