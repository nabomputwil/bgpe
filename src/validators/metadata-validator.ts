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
export function validateDocuments(
  inputs: ReadonlyArray<{ path: string; buffer: Buffer }>,
  options: ValidateOptions = {},
): ValidationResult {
  const documents: ParsedDocument[] = [];
  const issues: ValidationIssue[] = [];

  for (const input of inputs) {
    try {
      documents.push(parseDocument(input.buffer, { ...options, path: input.path }));
    } catch (error) {
      const issue = toValidationIssue(error, input.path);
      if (!options.collectAll) {
        if (isDocumentValidationError(error)) {
          throw error;
        }
        throw new DocumentValidationError(issue.code, issue.message, { path: input.path });
      }
      issues.push(issue);
    }
  }

  if (!options.allowDuplicateIds) {
    const seen = new Map<string, ParsedDocument>();
    for (const document of documents) {
      const existing = seen.get(document.id);
      if (existing) {
        const duplicate = {
          code: 'DUPLICATE_ID' as const,
          message: `Duplicate document ID: ${document.id}`,
          path: document.path,
          details: { id: document.id, firstPath: existing.path },
        };
        if (!options.collectAll) {
          throw new DocumentValidationError('DUPLICATE_ID', duplicate.message, {
            path: document.path,
            id: document.id,
            firstPath: existing.path,
          });
        }
        issues.push(duplicate);
      } else {
        seen.set(document.id, document);
      }
    }
  }

  return { documents, issues, valid: issues.length === 0 };
}

/** Validate a set of files on disk using the same rules as `validateDocuments`. */
export async function validateDocumentFiles(
  root: string,
  relativePaths: readonly string[],
  options: ValidateOptions = {},
): Promise<ValidationResult> {
  const inputs = await Promise.all(
    relativePaths.map(async (path) => ({ path, buffer: await readFile(resolve(root, path)) })),
  );
  return validateDocuments(inputs, options);
}

/** Inspect raw buffer encodings without raising typed parse errors. */
export function inspectEncodings(inputs: ReadonlyArray<{ path: string; buffer: Buffer }>): Array<{ path: string; encoding: string }> {
  return inputs.map(({ path, buffer }) => ({ path, encoding: detectEncoding(buffer) }));
}
