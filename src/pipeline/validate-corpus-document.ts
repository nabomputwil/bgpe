import { detectEncoding, sha256 } from '../inventory.ts';
import { decodeDocument, deriveDocumentId, extractHeading, parseSourceSuffix, validateMetadata } from '../core/parser.ts';
import { parseFrontMatter, type FrontMatter } from '../core/frontmatter.ts';
import { parseDatePrefix } from '../core/dates.ts';
import { cleanText, findHiddenCharacters, stripHiddenCharacters } from '../core/unicode.ts';
import { DocumentValidationError, type ValidationErrorCode } from '../errors/validation-errors.ts';
import { toValidationIssue, type ValidationIssue } from '../validators/metadata-validator.ts';

export interface DocumentInspection {
  /** All distinct validation issues detected in this document. */
  issues: ValidationIssue[];
  /** Detected raw byte encoding. */
  encoding: ReturnType<typeof detectEncoding>;
  /** SHA-256 of the raw input bytes. */
  sha256: string;
  /** Normalized document title when derivable. */
  title: string | null;
  /** Document ID when derivable (used for duplicate detection). */
  id: string | null;
}

function pushIssue(
  issues: ValidationIssue[],
  code: ValidationErrorCode,
  message: string,
  path: string,
  details: Record<string, unknown> = {},
  line?: number,
  column?: number,
): void {
  issues.push({
    code,
    message,
    path,
    ...(line === undefined ? {} : { line }),
    ...(column === undefined ? {} : { column }),
    details,
  });
}

/** Collect every validation issue for one raw document without aborting on the first failure. */
export function inspectDocument(buffer: Buffer, path: string): DocumentInspection {
  const issues: ValidationIssue[] = [];
  const encoding = detectEncoding(buffer);
  const digest = sha256(buffer);
  const result: DocumentInspection = { issues, encoding, sha256: digest, title: null, id: null };

  let text: string;
  try {
    text = decodeDocument(buffer, path).text;
  } catch (error) {
    issues.push(toValidationIssue(error, path));
    return result;
  }

  if (encoding === 'utf-8-bom') {
    pushIssue(issues, 'BOM_PRESENT', 'Document contains a UTF-8 BOM', path, { codePoint: 'U+FEFF' }, 1, 1);
  }
  if (text.trim().length === 0) {
    pushIssue(issues, 'DOCUMENT_EMPTY', 'Document has no content', path, { bytes: buffer.length });
    return result;
  }

  const hidden = findHiddenCharacters(text);
  if (hidden.length > 0) {
    const first = hidden[0];
    pushIssue(
      issues,
      'HIDDEN_CHARACTER',
      `Hidden character ${first.codePoint} found in document`,
      path,
      { codePoint: first.codePoint, kind: first.kind, count: hidden.length },
      first.line,
      first.column,
    );
  }

  let frontMatter: FrontMatter | null = null;
  let body = text;
  try {
    const parsed = parseFrontMatter(text, path);
    frontMatter = parsed.frontMatter;
    body = parsed.body;
  } catch (error) {
    issues.push(toValidationIssue(error, path));
  }

  if (frontMatter !== null) {
    try {
      validateMetadata(frontMatter, path);
    } catch (error) {
      issues.push(toValidationIssue(error, path));
    }
  }

  if (body.trim().length === 0) {
    pushIssue(issues, 'DOCUMENT_EMPTY', 'Document body is empty', path, { bytes: buffer.length });
  }

  const filename = path.split('/').pop() ?? path;
  const stem = stripHiddenCharacters(filename).replace(/\.md$/i, '');
  const fmTitle = frontMatter?.fields['title'];
  const heading = extractHeading(body);
  const title = cleanText(fmTitle ?? heading?.title ?? stem);
  if (title.length === 0) {
    pushIssue(issues, 'INVALID_METADATA', 'Unable to derive a non-empty document title', path);
  } else {
    result.title = title;
    try {
      parseDatePrefix(title, path);
    } catch (error) {
      issues.push(toValidationIssue(error, path));
    }
  }

  const fmId = frontMatter?.fields['id'];
  if (fmId !== undefined && fmId.trim().length === 0) {
    // Already reported by validateMetadata; do not derive an ID for an explicitly empty one.
    result.id = null;
  } else {
    const id = fmId ? cleanText(fmId) : deriveDocumentId(path);
    if (id.length === 0) {
      pushIssue(issues, 'INVALID_FILENAME', 'Unable to derive a non-empty document ID', path);
    } else {
      result.id = id;
    }
  }

  try {
    parseSourceSuffix(filename);
  } catch (error) {
    issues.push(toValidationIssue(error, path));
  }

  return result;
}
