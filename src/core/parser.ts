import { detectEncoding, type DetectedEncoding } from '../inventory.ts';
import { DocumentValidationError } from '../errors/validation-errors.ts';
import { parseDatePrefix, validateCalendarDate, type ParsedDatePrefix } from './dates.ts';
import { parseFrontMatter, serializeFrontMatter, type FrontMatter } from './frontmatter.ts';
import { cleanText, findHiddenCharacters, stripHiddenCharacters } from './unicode.ts';

export interface ParsedDocument {
  /** Source path (POSIX relative path or synthetic test path). */
  path: string;
  /** Stable document identifier (slug or explicit `id` front matter field). */
  id: string;
  /** Document title from front matter, first heading, or filename stem. */
  title: string;
  /** Leading date from front matter or title prefix, in ISO `YYYY-MM-DD` form. */
  date: string | null;
  /** Date prefix details when the title begins with a date. */
  datePrefix: ParsedDatePrefix | null;
  /** Source suffix extracted from the `--来源` filename convention. */
  source: string | null;
  /** Parsed front matter block, or null when absent. */
  frontMatter: FrontMatter | null;
  /** Markdown body with front matter removed. */
  body: string;
  /** Detected text encoding of the raw bytes. */
  encoding: DetectedEncoding;
  /** Raw byte length of the document. */
  bytes: number;
}

export interface ParseOptions {
  /** Source path used in diagnostics and identifier derivation. */
  path?: string;
  /** Expected encoding; mismatches raise `ENCODING_INVALID` or `UNSUPPORTED_ENCODING`. */
  expectedEncoding?: DetectedEncoding;
  /** Allow UTF-8 BOM instead of raising `BOM_PRESENT` (default false). */
  allowBom?: boolean;
  /** Allow invisible Unicode characters instead of raising `HIDDEN_CHARACTER` (default false). */
  allowHiddenCharacters?: boolean;
}

const SOURCE_SUFFIX = /--([^--]+)\.md$/i;
const HEADING = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/;

/** Decode bytes using the detected text encoding, rejecting invalid or unsupported encodings. */
