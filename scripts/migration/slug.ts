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
