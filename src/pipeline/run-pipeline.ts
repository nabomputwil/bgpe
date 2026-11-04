import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { detectEncoding, sha256, toPosixPath } from '../inventory.ts';
import { parseDocument } from '../core/parser.ts';
import { toValidationIssue, type ValidationIssue } from '../validators/metadata-validator.ts';
import { DocumentValidationError } from '../errors/validation-errors.ts';
import { resolveInsideRoot, writeIfChanged, writeJsonIfChanged } from './files.ts';
import { PipelineLogger } from './logger.ts';
import { renderCanonicalDocument } from './render.ts';
import { inspectDocument } from './validate-corpus-document.ts';
import {
  EXIT_CODES,
  type DocumentOutcome,
  type PipelineOptions,
  type PipelineReport,
} from './types.ts';

export const DEFAULT_SOURCE_DIR = 'content/corpus';
export const DEFAULT_DESTINATION_DIR = 'content/processed';
export const DEFAULT_QUARANTINE_DIR = 'content/quarantine';
export const DEFAULT_REPORTS_DIR = 'data/reports';

export const REPORT_FILENAME = 'pipeline-report.json';
export const LOG_FILENAME = 'pipeline.log.jsonl';
export const ERRORS_FILENAME = 'pipeline-errors.json';

export interface PipelineRunResult {
  report: PipelineReport;
  logs: readonly ReturnType<PipelineLogger['getEntries']>[number][];
  reportPath: string;
  errorReportPath: string;
  logPath: string;
  reportWritten: boolean;
  errorReportWritten: boolean;
  logWritten: boolean;
  logger: PipelineLogger;
}

interface PreparedDocument {
  path: string;
  bytes: number;
  sha256: string;
  encoding: ReturnType<typeof detectEncoding>;
  buffer: Buffer;
}

/** Stable relative quarantine location derived from the source path and content digest. */
export function quarantinePathFor(quarantineDir: string, sourcePath: string, digest: string): string {
  return `${quarantineDir}/${digest.slice(0, 12)}/${sourcePath}`;
}

/** Stable relative destination location derived from the source path under the output dir. */
export function destinationPathFor(destinationDir: string, sourcePath: string): string {
  return `${destinationDir}/${sourcePath}`;
}

/** Recursively discover Markdown files inside `sourceDir`, returned relative to root. */
export async function discoverMarkdownFiles(
  root: string,
  sourceDir: string,
  sourcePrefix = '',
): Promise<string[]> {
  const absoluteRoot = resolve(root);
  const base = resolveInsideRoot(absoluteRoot, sourceDir, 'sourceDir');
  const info = await stat(base).catch(() => null);
  if (info === null) {
    return [];
  }
  if (!info.isDirectory()) {
    throw new Error(`sourceDir is not a directory: ${sourceDir}`);
  }
  const paths: string[] = [];
  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const absolute = resolve(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(absolute);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md') && entry.name.startsWith(sourcePrefix)) {
        paths.push(toPosixPath(relative(absoluteRoot, absolute)));
      }
    }
  }
  await walk(base);
  return paths.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
