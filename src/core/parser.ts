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
export function decodeDocument(
  buffer: Buffer,
  path = '<document>',
  expectedEncoding?: DetectedEncoding,
): { text: string; encoding: DetectedEncoding } {
  const encoding = detectEncoding(buffer);
  if (encoding === 'binary') {
    throw new DocumentValidationError('ENCODING_INVALID', 'Document is not valid decodable text', {
      path,
      detected: encoding,
      expected: expectedEncoding ?? null,
    });
  }
  if (expectedEncoding !== undefined && encoding !== expectedEncoding) {
    throw new DocumentValidationError('ENCODING_INVALID', 'Document encoding does not match expectation', {
      path,
      detected: encoding,
      expected: expectedEncoding,
    });
  }
  switch (encoding) {
    case 'utf-8':
      return { text: buffer.toString('utf8'), encoding };
    case 'utf-8-bom':
      return { text: buffer.toString('utf8').replace(/^\ufeff/, ''), encoding };
    case 'utf-16le':
      return {
        text: (buffer[0] === 0xff && buffer[1] === 0xfe ? buffer.subarray(2) : buffer).toString('utf16le'),
        encoding,
      };
    case 'utf-16be': {
      const body = buffer[0] === 0xfe && buffer[1] === 0xff ? buffer.subarray(2) : buffer;
      const swapped = Buffer.from(body);
      if (swapped.length % 2 !== 0) {
        throw new DocumentValidationError('ENCODING_INVALID', 'UTF-16BE byte length is odd', { path });
      }
      swapped.swap16();
      return { text: swapped.toString('utf16le'), encoding };
    }
    default:
      throw new DocumentValidationError('UNSUPPORTED_ENCODING', `Unsupported encoding: ${encoding}`, {
        path,
        detected: encoding,
      });
  }
}

/** Extract the trailing `--来源` suffix from a Markdown filename. */
export function parseSourceSuffix(filename: string): string | null {
  const match = SOURCE_SUFFIX.exec(stripHiddenCharacters(filename));
  if (!match) {
    return null;
  }
  const source = cleanText(match[1]);
  return source.length > 0 ? source : null;
}

/** Extract the first ATX heading from a Markdown body (ignoring fenced code blocks). */
export function extractHeading(body: string): { title: string; line: number } | null {
  let inFence = false;
  const lines = body.split(/\r\n|\n|\r/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^\s{0,3}(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      continue;
    }
    const match = HEADING.exec(line);
    if (match) {
      const title = cleanText(match[1]);
      if (title.length > 0) {
        return { title, line: index + 1 };
      }
    }
  }
  return null;
}

/** Derive a stable document identifier from a filename stem. */
export function deriveDocumentId(path: string): string {
  const filename = path.split('/').pop() ?? path;
  const stem = stripHiddenCharacters(filename).replace(/\.md$/i, '');
  return stem
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/** Validate metadata fields supplied via front matter. */
export function validateMetadata(frontMatter: FrontMatter | null, path: string): void {
  if (!frontMatter) {
    return;
  }
  const { fields } = frontMatter;
  for (const key of Object.keys(fields)) {
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(key)) {
      throw new DocumentValidationError('INVALID_METADATA', `Invalid metadata key: ${key}`, { path, key });
    }
  }
  if (fields['date'] !== undefined) {
    const value = fields['date'];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new DocumentValidationError('INVALID_DATE', `Invalid front matter date: ${value}`, {
        path,
        value,
      });
    }
    validateCalendarDate(Number(value.slice(0, 4)), Number(value.slice(5, 7)), Number(value.slice(8, 10)), path);
  }
  if (fields['id'] !== undefined && fields['id'].trim().length === 0) {
    throw new DocumentValidationError('INVALID_METADATA', 'Front matter id must not be empty', { path, key: 'id' });
  }
}

/** Parse a Markdown document from raw bytes into structured metadata and body. */
