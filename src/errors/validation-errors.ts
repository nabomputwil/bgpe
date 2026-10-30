/**
 * Typed validation errors with stable machine-readable codes.
 *
 * Codes are part of the public API and are documented in README.md / CHANGELOG.md.
 */
export const VALIDATION_ERROR_CODES = [
  'DOCUMENT_EMPTY',
  'DUPLICATE_ID',
  'BOM_PRESENT',
  'HIDDEN_CHARACTER',
  'INVALID_DATE',
  'ENCODING_INVALID',
  'UNSUPPORTED_ENCODING',
  'INVALID_FILENAME',
  'INVALID_FRONTMATTER',
  'INVALID_METADATA',
] as const;

export type ValidationErrorCode = (typeof VALIDATION_ERROR_CODES)[number];

export interface ValidationErrorDetails {
  /** Source path (POSIX relative path or synthetic test path). */
  path: string;
  /** Optional 1-based line number where the issue was found. */
  line?: number;
  /** Optional 1-based column number where the issue was found. */
  column?: number;
  /** Additional structured context such as code points or conflicting paths. */
  [key: string]: unknown;
}
