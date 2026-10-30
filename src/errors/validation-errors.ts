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
