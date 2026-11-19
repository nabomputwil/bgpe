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
export function detectDuplicates(
  taxonomy: Taxonomy,
  candidates: readonly DuplicateCandidate[],
): DuplicateDetectionResult {
  const rule = findDuplicateRule(taxonomy);
  const sorted = [...candidates].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const flagsByPath = new Map<string, ReviewFlag[]>();
  let exactCount = 0;
  let nearCount = 0;

  const byContent = new Map<string, DuplicateCandidate[]>();
  for (const item of sorted) {
    const group = byContent.get(item.classification.contentHash) ?? [];
    group.push(item);
    byContent.set(item.classification.contentHash, group);
  }
  for (const group of byContent.values()) {
    if (group.length < 2) {
      continue;
    }
    const canonical = group[0];
    for (const item of group.slice(1)) {
      const list = flagsByPath.get(item.path) ?? [];
      list.push(makeFlag(rule, canonical.path, 'exact', 1));
      flagsByPath.set(item.path, list);
      exactCount += 1;
    }
  }

  const exactPaths = new Set(flagsByPath.keys());
  const byBoilerplate = new Map<string, DuplicateCandidate[]>();
  for (const item of sorted) {
    if (exactPaths.has(item.path)) {
      continue;
    }
    const group = byBoilerplate.get(item.classification.boilerplateHash) ?? [];
    group.push(item);
    byBoilerplate.set(item.classification.boilerplateHash, group);
  }

  const threshold = taxonomy.duplicateDetection.similarityThreshold;
  for (const group of byBoilerplate.values()) {
    if (group.length < 2) {
      continue;
    }
    const profiles = group.map((item) => ({
      item,
      grams: bigrams(`${item.title}\n${item.body}`),
    }));
    const representatives: Array<{ item: DuplicateCandidate; grams: Set<string> }> = [];
    for (const profile of profiles) {
      let best: { item: DuplicateCandidate; similarity: number } | null = null;
      for (const rep of representatives) {
        const similarity = bigramSimilarity(profile.grams, rep.grams);
        if (similarity >= threshold && (best === null || similarity > best.similarity)) {
          best = { item: rep.item, similarity };
        }
      }
      if (best !== null) {
        const list = flagsByPath.get(profile.item.path) ?? [];
        list.push(makeFlag(rule, best.item.path, 'near', best.similarity));
        flagsByPath.set(profile.item.path, list);
        nearCount += 1;
      } else {
        representatives.push(profile);
      }
    }
  }

  return { flagsByPath, exactCount, nearCount };
}
