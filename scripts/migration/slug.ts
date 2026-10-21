import { createHash } from 'node:crypto';
import type { DetectedEncoding } from '../../src/inventory.ts';

/** Invisible format characters, BOMs and other zero-width marks found in corpus filenames. */
const INVISIBLE_CHARS = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\uffa0\ufff9-\ufffb]/g;

/** Characters that are not safe or meaningful in a POSIX slug. */
const NON_SLUG_CHARS = /[^\p{L}\p{N}]+/gu;

export interface SlugCandidate {
  /** POSIX-safe basename without the .md extension. */
  slug: string;
  /** Human-readable title derived from the source file. */
  title: string;
}

/** Decode raw bytes using the detected encoding, stripping any BOM. */
export function decodeCorpusText(buffer: Buffer, encoding: DetectedEncoding): string {
  switch (encoding) {
    case 'utf-8':
    case 'utf-8-bom':
      return buffer.toString('utf8').replace(/^\ufeff/, '');
    case 'utf-16le':
      return (buffer[0] === 0xff && buffer[1] === 0xfe ? buffer.subarray(2) : buffer).toString('utf16le');
    case 'utf-16be': {
      const body = buffer[0] === 0xfe && buffer[1] === 0xff ? buffer.subarray(2) : buffer;
      const swapped = Buffer.from(body);
      swapped.swap16();
      return swapped.toString('utf16le');
    }
    default:
      throw new Error('Unsupported encoding for corpus migration: binary');
  }
}

/** Remove zero-width and control characters, then collapse whitespace. */
export function cleanTitleText(value: string): string {
  return value.replace(INVISIBLE_CHARS, '').replace(/\s+/g, ' ').trim();
}

/**
 * Build a deterministic, lowercase Unicode-safe slug from a Markdown filename.
 * Invisible characters and the extension are removed, separators collapse into
 * single hyphens, and trailing/leading hyphens are trimmed.
 */
export function slugifyFilename(filename: string): string {
  const stem = cleanTitleText(filename).replace(/\.md$/i, '');
  return stem
    .normalize('NFKC')
    .toLowerCase()
    .replace(NON_SLUG_CHARS, '-')
    .replace(/^-+|-+$/g, '');
}

/** Extract the first Markdown ATX heading, or null when none exists. */
export function extractMarkdownHeading(text: string): string | null {
  for (const line of text.split(/\r\n|\n|\r/)) {
    const match = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (match) {
      const title = cleanTitleText(match[1]);
      if (title.length > 0) {
        return title;
      }
    }
  }
  return null;
}

/** Produce a stable slug/title pair for a source Markdown file. */
export function createSlugCandidate(sourcePath: string, buffer: Buffer, encoding: DetectedEncoding): SlugCandidate {
  const filename = sourcePath.split('/').pop() ?? sourcePath;
  const slug = slugifyFilename(filename);
  if (slug.length === 0) {
    throw new Error(`Cannot derive a non-empty slug from filename: ${sourcePath}`);
  }

  const heading = extractMarkdownHeading(decodeCorpusText(buffer, encoding));
  const title = heading ?? cleanTitleText(filename.replace(/\.md$/i, ''));
  if (title.length === 0) {
    throw new Error(`Cannot derive a non-empty title from file: ${sourcePath}`);
  }

  return { slug, title };
}

/**
 * Resolve slug collisions deterministically by appending a short hash of the
 * source path to every conflicting candidate, sorted by source path.
 */
export function resolveSlugCollisions(candidates: Array<{ source: string; slug: string }>): Map<string, string> {
  const counts = new Map<string, number>();
  for (const candidate of candidates) {
    counts.set(candidate.slug, (counts.get(candidate.slug) ?? 0) + 1);
  }

  const resolved = new Map<string, string>();
  for (const candidate of [...candidates].sort((a, b) => (a.source < b.source ? -1 : a.source > b.source ? 1 : 0))) {
    if ((counts.get(candidate.slug) ?? 0) === 1) {
      resolved.set(candidate.source, candidate.slug);
      continue;
    }
    const suffix = createHash('sha256').update(candidate.source).digest('hex').slice(0, 8);
    resolved.set(candidate.source, `${candidate.slug}-${suffix}`);
  }
  return resolved;
}
