import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  classifyDocument,
  detectDuplicates,
  extractTokens,
  finalizeClassification,
  loadTaxonomy,
  normalizeText,
  stripHiddenCharacters,
  type ClassificationResult,
  type Taxonomy,
} from '../classifier/index.ts';
import { decodeDocument } from '../core/parser.ts';
import { cleanText } from '../core/unicode.ts';
import type { InventoryEntry } from '../inventory.ts';
import { checkManifestConsistency, DEFAULT_MANIFEST_PATH } from './validate-manifest.ts';
import type {
  CorpusIndex,
  IndexBuildOptions,
  IndexBuildResult,
  IndexedDocument,
  IndexSummary,
  IndexThemeSummary,
} from './types.ts';

export const INDEX_VERSION = 1;
export const DEFAULT_INDEX_PATH = 'data/index.json';
export const DEFAULT_TAXONOMY_PATH = 'data/taxonomy.json';

/** Extract a clean, bounded title from the filename stem (hidden characters removed). */
export function deriveTitle(path: string, maxChars: number): string {
  const filename = path.split('/').pop() ?? path;
  const stem = stripHiddenCharacters(filename).replace(/\.md$/i, '');
  const cleaned = cleanText(stem.replace(/--[^/]+$/, ''));
  return cleaned.length > maxChars ? cleaned.slice(0, maxChars) : cleaned;
}

/** Build a bounded, single-line snippet from normalized body text. */
export function deriveSnippet(body: string, maxChars: number): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length > maxChars ? flat.slice(0, maxChars) : flat;
}

/** Decode a corpus file leniently for indexing (BOM and hidden characters allowed). */
export function readIndexableText(root: string, entry: InventoryEntry): { title: string; body: string } {
  const buffer = readFileSyncSafe(root, entry.path);
  const { text } = decodeDocument(buffer, entry.path);
  return { title: text.split(/\r\n|\n|\r/)[0] ?? '', body: text };
}

function readFileSyncSafe(root: string, relativePath: string): Buffer {
  // Synchronous read is intentionally avoided; callers use the async wrapper below.
  throw new Error(`Unreachable: ${root} ${relativePath}`);
}

/** Assemble inverted indexes and summary counts from indexed documents. */
export function buildIndexStructures(
  documents: readonly IndexedDocument[],
  taxonomy: Taxonomy,
  metadata: {
    generatedAt: string;
    taxonomyPath: string;
    manifestPath: string;
    totalBytes: number;
    manifestMatches: boolean;
  },
): CorpusIndex {
  const invertedIndex: Record<string, number[]> = {};
  const themeIndex: Record<string, number[]> = {};
  const flagIndex: Record<string, number[]> = {};
  const themeCounts: Record<string, number> = {};
  const flagCounts: Record<string, number> = {};
  const riskLevels: Record<'low' | 'medium' | 'high', number> = { low: 0, medium: 0, high: 0 };
  let flaggedDocuments = 0;
  const exactHashes = new Map<string, string>();

  for (const theme of taxonomy.themes) {
    themeIndex[theme.id] = [];
    themeCounts[theme.id] = 0;
  }
  for (const rule of taxonomy.reviewFlags) {
    flagIndex[rule.id] = [];
    flagCounts[rule.id] = 0;
  }

  documents.forEach((doc, index) => {
    for (const token of doc.tokens) {
      const postings = invertedIndex[token] ?? [];
      if (postings[postings.length - 1] !== index) {
        postings.push(index);
      }
      invertedIndex[token] = postings;
    }
    for (const themeId of doc.themes) {
      if (themeIndex[themeId] === undefined) {
        themeIndex[themeId] = [];
        themeCounts[themeId] = 0;
      }
      themeIndex[themeId].push(index);
      themeCounts[themeId] += 1;
    }
    for (const flag of doc.flags) {
      if (flagIndex[flag.id] === undefined) {
        flagIndex[flag.id] = [];
        flagCounts[flag.id] = 0;
      }
      flagIndex[flag.id].push(index);
      flagCounts[flag.id] += 1;
    }
    if (doc.riskLevel !== null) {
      riskLevels[doc.riskLevel] += 1;
      flaggedDocuments += 1;
    }
    const owners = exactHashes.get(doc.contentHash);
    exactHashes.set(doc.contentHash, owners === undefined ? doc.path : `${owners},${doc.path}`);
  });

  const summary: IndexSummary = {
    themes: themeCounts,
    flags: flagCounts,
    riskLevels,
    flaggedDocuments,
    duplicateGroups: [...exactHashes.values()].filter((value) => value.includes(',')).length,
    exactDuplicates: documents.filter((doc) =>
      doc.flags.some((flag) => flag.duplicateKind === 'exact'),
    ).length,
    nearDuplicates: documents.filter((doc) =>
      doc.flags.some((flag) => flag.duplicateKind === 'near'),
    ).length,
  };

  const themeCatalog: IndexThemeSummary[] = taxonomy.themes.map((theme) => ({
    id: theme.id,
    label: theme.label,
    documentCount: themeCounts[theme.id] ?? 0,
  }));

  return {
    version: INDEX_VERSION,
    generatedAt: metadata.generatedAt,
    root: '.',
    taxonomyPath: metadata.taxonomyPath,
    taxonomyVersion: taxonomy.version,
    manifestPath: metadata.manifestPath,
    fileCount: documents.length,
    totalBytes: metadata.totalBytes,
    manifestMatches: metadata.manifestMatches,
    summary,
    themeCatalog,
    documents,
    invertedIndex: Object.fromEntries(Object.entries(invertedIndex).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
    themeIndex: Object.fromEntries(Object.entries(themeIndex).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
    flagIndex: Object.fromEntries(Object.entries(flagIndex).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
  };
}

/** Build the deterministic full-text index from the baseline manifest and taxonomy. */
export async function buildCorpusIndex(options: IndexBuildOptions = {}): Promise<IndexBuildResult> {
  const root = resolve(options.root ?? process.cwd());
  const taxonomyPath = options.taxonomyPath ?? DEFAULT_TAXONOMY_PATH;
  const manifestPath = options.manifestPath ?? DEFAULT_MANIFEST_PATH;
  const outputPath = options.outputPath ?? DEFAULT_INDEX_PATH;

  const taxonomy = await loadTaxonomy(root, taxonomyPath);
  const { manifest, issues } = await checkManifestConsistency(root, manifestPath);
  if (issues.length > 0 && options.allowManifestMismatch !== true) {
    throw new Error(
      `Manifest consistency check failed (${issues.length} issue(s)); ` +
      `first: ${issues[0].kind} ${issues[0].path}. Run npm run baseline to refresh the manifest.`,
    );
  }

  const classifications = new Map<string, ClassificationResult>();
  const drafts: Array<{ entry: InventoryEntry; title: string; body: string; text: string }> = [];

  for (const entry of manifest.entries) {
    const buffer = await readFile(resolve(root, entry.path));
    const { text } = decodeDocument(buffer, entry.path);
    const title = deriveTitle(entry.path, taxonomy.limits.maxTitleChars);
    const body = normalizeText(text, taxonomy.normalization);
    const classification = classifyDocument(taxonomy, { path: entry.path, title, body });
    classifications.set(entry.path, classification);
    drafts.push({ entry, title, body, text });
  }

  const duplicateResult = detectDuplicates(
    taxonomy,
    drafts.map((draft) => ({
      path: draft.entry.path,
      title: draft.title,
      body: draft.body,
      classification: classifications.get(draft.entry.path)!,
    })),
  );

  const documents: IndexedDocument[] = drafts.map((draft) => {
    const classification = classifications.get(draft.entry.path)!;
    const duplicateFlags = duplicateResult.flagsByPath.get(draft.entry.path) ?? [];
    const final = finalizeClassification(
      taxonomy,
      classification.themes,
      classification.flags,
      duplicateFlags,
      classification.contentHash,
      classification.boilerplateHash,
    );
    const tokens = extractTokens(taxonomy, `${draft.title} ${draft.body}`);
    return {
      path: draft.entry.path,
      bytes: draft.entry.bytes,
      sha256: draft.entry.sha256,
      encoding: draft.entry.encoding,
      title: draft.title,
      snippet: deriveSnippet(draft.body, taxonomy.limits.maxSnippetChars),
      tokens,
      themes: final.themes.map((theme) => theme.id),
      themeScores: Object.fromEntries(final.themes.map((theme) => [theme.id, theme.score])),
      flags: final.flags,
      riskLevel: final.riskLevel,
      contentHash: final.contentHash,
      boilerplateHash: final.boilerplateHash,
    };
  });

  const index = buildIndexStructures(documents, taxonomy, {
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    taxonomyPath,
    manifestPath,
    totalBytes: manifest.totalBytes,
    manifestMatches: issues.length === 0,
  });

  return { index, outputPath, consistencyIssues: issues, classifications };
}
