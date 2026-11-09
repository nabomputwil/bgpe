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

export interface Taxonomy {
  version: number;
  description?: string;
  normalization: {
    stripHiddenCharacters: boolean;
    foldWidth: boolean;
    lowercase: boolean;
  };
  themes: TaxonomyTheme[];
  reviewFlags: TaxonomyFlagRule[];
  duplicateDetection: TaxonomyDuplicateConfig;
  limits: TaxonomyLimits;
}

/** One occurrence of a taxonomy keyword in a document. */
export interface KeywordMatch {
  keyword: string;
  /** Normalized character offset of the first occurrence (for deterministic ordering). */
  offset: number;
  /** 1-based line number in the normalized text. */
  line: number;
  /** Where the keyword was found. */
  field: 'title' | 'body';
}

export interface ThemeAssignment {
  id: string;
  label: string;
  score: number;
  matchedKeywords: string[];
}

export interface ReviewFlag {
  id: string;
  label: string;
  severity: Severity;
  /** Human-readable reason for manual review. */
  reason: string;
  /** Normalized keywords found (empty for duplicate flags). */
  matches: string[];
  /** For duplicate-content flags: the first document in the duplicate cluster. */
  duplicateOf?: string;
  /** For exact duplicates: "exact" when normalized body hashes match, else "near". */
  duplicateKind?: 'exact' | 'near';
  /** Similarity score in [0, 1] for near duplicates. */
  similarity?: number;
}

/** Result of classifying a single document against the taxonomy. */
export interface ClassificationResult {
  themes: ThemeAssignment[];
  flags: ReviewFlag[];
  /** Normalized body digest used for exact duplicate detection. */
  contentHash: string;
  /** Normalized leading lines digest used for boilerplate fingerprinting. */
  boilerplateHash: string;
  /** Highest severity across all review flags, or null when no flags apply. */
  riskLevel: Severity | null;
}
