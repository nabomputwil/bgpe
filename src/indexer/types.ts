import type { InventoryEntry } from '../inventory.ts';
import type { ClassificationResult, ReviewFlag, Severity } from '../classifier/types.ts';

/** One indexed document: manifest metadata plus normalized classification output. */
export interface IndexedDocument {
  path: string;
  bytes: number;
  sha256: string;
  encoding: InventoryEntry['encoding'];
  /** Cleaned display title (truncated to taxonomy limit). */
  title: string;
  /** Normalized snippet of the body (truncated to taxonomy limit). */
  snippet: string;
  /** Frequency-ranked normalized tokens used for full-text search. */
  tokens: string[];
  /** Theme identifiers assigned to this document, sorted by descending score. */
  themes: string[];
  /** Theme score by theme id. */
  themeScores: Record<string, number>;
  /** Review flags for manual review, sorted by descending severity. */
  flags: ReviewFlag[];
  /** Highest severity among flags, or null when unflagged. */
  riskLevel: Severity | null;
  /** SHA-256 of normalized title + body for exact duplicate detection. */
  contentHash: string;
  /** SHA-256 of normalized leading boilerplate lines. */
  boilerplateHash: string;
}

export interface IndexThemeSummary {
  id: string;
  label: string;
  documentCount: number;
}

export interface IndexSummary {
  themes: Record<string, number>;
  flags: Record<string, number>;
  riskLevels: Record<Severity, number>;
  flaggedDocuments: number;
  duplicateGroups: number;
  exactDuplicates: number;
  nearDuplicates: number;
}

/** Deterministic, absolute-path-free full-text + theme index. */
export interface CorpusIndex {
  version: number;
  generatedAt: string;
  root: string;
  taxonomyPath: string;
  taxonomyVersion: number;
  manifestPath: string;
  fileCount: number;
  totalBytes: number;
  /** True when the current on-disk files matched the baseline manifest at build time. */
  manifestMatches: boolean;
  summary: IndexSummary;
  themeCatalog: IndexThemeSummary[];
  documents: IndexedDocument[];
  /** Sorted token -> sorted ascending document indices into `documents`. */
  invertedIndex: Record<string, number[]>;
  /** Theme id -> sorted ascending document indices. */
  themeIndex: Record<string, number[]>;
  /** Review flag id -> sorted ascending document indices. */
  flagIndex: Record<string, number[]>;
}

export interface IndexConsistencyIssue {
  path: string;
  kind: 'missing' | 'added' | 'modified';
  detail: string;
}

export interface IndexBuildOptions {
  root?: string;
  taxonomyPath?: string;
  manifestPath?: string;
  outputPath?: string;
  generatedAt?: string;
  /** Skip strict manifest consistency check (e.g. when rebuilding a baseline concurrently). */
  allowManifestMismatch?: boolean;
}

export interface IndexBuildResult {
  index: CorpusIndex;
  outputPath: string;
  consistencyIssues: IndexConsistencyIssue[];
  classifications: Map<string, ClassificationResult>;
}

export interface IndexQuery {
  /** Free-text terms; all terms must appear in the document tokens (AND semantics). */
  terms?: readonly string[];
  /** Restrict to documents carrying all specified theme ids. */
  themes?: readonly string[];
  /** Restrict to documents carrying all specified review flag ids. */
  flags?: readonly string[];
  /** Restrict to a specific risk level. */
  risk?: Severity;
  /** Substring match on document path. */
  path?: string;
  /** Maximum number of results (default 50). */
  limit?: number;
  /** Offset into the ordered result set (default 0). */
  offset?: number;
}

export interface IndexQueryHit {
  path: string;
  title: string;
  themes: string[];
  riskLevel: Severity | null;
  flagIds: string[];
  score: number;
}

export interface IndexQueryResult {
  total: number;
  offset: number;
  limit: number;
  hits: IndexQueryHit[];
}
