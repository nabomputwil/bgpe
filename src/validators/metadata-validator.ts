import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DocumentValidationError, isDocumentValidationError, type ValidationErrorCode } from '../errors/validation-errors.ts';
import { parseDocument, type ParseOptions, type ParsedDocument } from '../core/parser.ts';
import { detectEncoding } from '../inventory.ts';

export interface ValidationIssue {
  code: ValidationErrorCode;
  message: string;
  path: string;
  line?: number;
  column?: number;
  details: Readonly<Record<string, unknown>>;
}

export interface ValidationResult {
  documents: ParsedDocument[];
  issues: ValidationIssue[];
  valid: boolean;
}

export interface ValidateOptions extends ParseOptions {
  /** Allow multiple documents with the same ID (default false). */
  allowDuplicateIds?: boolean;
  /** Collect all issues instead of throwing on the first failure (default false). */
  collectAll?: boolean;
}

/** Convert a caught error into a structured validation issue. */
