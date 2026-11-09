/** Deterministic classification and review-flag types for corpus indexing. */

export type Severity = 'low' | 'medium' | 'high';

export interface TaxonomyTheme {
  id: string;
  label: string;
  weight: number;
  keywords: string[];
}

export interface TaxonomyFlagRule {
  id: string;
  label: string;
  severity: Severity;
  description: string;
  rule: 'keyword' | 'duplicate';
  keywords?: string[];
}

export interface TaxonomyDuplicateConfig {
  /** Number of leading lines used to build a reusable boilerplate fingerprint. */
  boilerplateTopLines: number;
  /** Minimum Jaccard similarity of character bigrams for near-duplicates. */
  similarityThreshold: number;
}

export interface TaxonomyLimits {
  maxTitleChars: number;
  maxSnippetChars: number;
  maxTokensPerDocument: number;
  maxMatchesPerFlag: number;
}

