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
