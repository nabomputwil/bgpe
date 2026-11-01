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
  'DUPLICATE_CONTENT',
  'IO_FAILURE',
  'INTERNAL_ERROR',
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

/** Base class for all corpus parsing and metadata validation failures. */
export class DocumentValidationError extends Error {
  readonly code: ValidationErrorCode;
  readonly path: string;
  readonly line?: number;
  readonly column?: number;
  readonly details: Readonly<Record<string, unknown>>;

  constructor(code: ValidationErrorCode, message: string, details: ValidationErrorDetails) {
    super(message);
    this.name = 'DocumentValidationError';
    this.code = code;
    this.path = details.path;
    this.line = details.line;
    this.column = details.column;
    const { path: _path, line: _line, column: _column, ...rest } = details;
    this.details = Object.freeze(rest);
  }

  /** JSON-serializable representation suitable for CLI and manifest reporting. */
  toJSON(): {
    name: string;
    code: ValidationErrorCode;
    message: string;
    path: string;
    line?: number;
    column?: number;
    details: Readonly<Record<string, unknown>>;
  } {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      path: this.path,
      ...(this.line === undefined ? {} : { line: this.line }),
      ...(this.column === undefined ? {} : { column: this.column }),
      details: this.details,
    };
  }
}

/** Type guard for identifying typed validation errors safely. */
export function isDocumentValidationError(value: unknown): value is DocumentValidationError {
  return value instanceof DocumentValidationError;
}
