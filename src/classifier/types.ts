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
