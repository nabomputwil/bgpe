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
export function toValidationIssue(error: unknown, path: string): ValidationIssue {
  if (isDocumentValidationError(error)) {
    return {
      code: error.code,
      message: error.message,
      path: error.path,
      ...(error.line === undefined ? {} : { line: error.line }),
      ...(error.column === undefined ? {} : { column: error.column }),
      details: error.details,
    };
  }
  return {
    code: 'ENCODING_INVALID',
    message: error instanceof Error ? error.message : String(error),
    path,
    details: {},
  };
}

/** Enforce that no two documents share a derived or explicit ID. */
export function assertUniqueIds(documents: readonly ParsedDocument[]): Map<string, ParsedDocument> {
  const byId = new Map<string, ParsedDocument>();
  for (const document of documents) {
    const existing = byId.get(document.id);
    if (existing) {
      throw new DocumentValidationError('DUPLICATE_ID', `Duplicate document ID: ${document.id}`, {
        path: document.path,
        id: document.id,
        firstPath: existing.path,
      });
    }
    byId.set(document.id, document);
  }
  return byId;
}

/** Validate one document; parses bytes, checks metadata and encoding. */
export function validateDocument(buffer: Buffer, options: ValidateOptions = {}): ParsedDocument {
  return parseDocument(buffer, options);
}

/** Validate a document read from disk. */
export async function validateDocumentFile(root: string, relativePath: string, options: ValidateOptions = {}): Promise<ParsedDocument> {
  const buffer = await readFile(resolve(root, relativePath));
  return parseDocument(buffer, { ...options, path: relativePath });
}

/**
 * Validate a collection of raw documents, checking per-document constraints and
 * global ID uniqueness. Throws the first typed error unless `collectAll` is set.
 */
