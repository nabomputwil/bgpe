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

/** Sort validation issues deterministically by path, code, line and message. */
export function sortIssues(issues: readonly ValidationIssue[]): ValidationIssue[] {
  return [...issues].sort((a, b) => {
    const keys = [a.path, a.code, String(a.line ?? ''), a.message];
    const other = [b.path, b.code, String(b.line ?? ''), b.message];
    for (let i = 0; i < keys.length; i += 1) {
      if (keys[i] < other[i]) return -1;
      if (keys[i] > other[i]) return 1;
    }
    return 0;
  });
}

function makeIssue(code: ValidationIssue['code'], message: string, path: string, details: Record<string, unknown> = {}): ValidationIssue {
  return { code, message, path, details };
}

/**
 * Execute an idempotent, per-document isolated validation and processing batch.
 *
 * Every document is validated independently; invalid documents are isolated in
 * the quarantine directory instead of aborting the batch. Identical outputs are
 * not rewritten, and JSON reports/logs are regenerated deterministically.
 */
export async function runPipeline(options: PipelineOptions = {}): Promise<PipelineRunResult> {
  const root = resolve(options.root ?? process.cwd());
  const rootInfo = await stat(root).catch(() => null);
  if (!rootInfo?.isDirectory()) {
    throw new Error(`Workspace root is not an existing directory: ${root}`);
  }

  const sourceDir = toPosixPath(options.sourceDir ?? DEFAULT_SOURCE_DIR).replace(/\/+$/, '');
  const destinationDir = toPosixPath(options.destinationDir ?? DEFAULT_DESTINATION_DIR).replace(/\/+$/, '');
  const quarantineDir = toPosixPath(options.quarantineDir ?? DEFAULT_QUARANTINE_DIR).replace(/\/+$/, '');
  const reportsDir = toPosixPath(options.reportsDir ?? DEFAULT_REPORTS_DIR).replace(/\/+$/, '');
  const sourcePrefix = options.sourcePrefix ?? '';
  const dryRun = options.dryRun ?? false;
  const generatedAt = options.generatedAt ?? new Date().toISOString();

  for (const [label, value] of [
    ['sourceDir', sourceDir],
    ['destinationDir', destinationDir],
    ['quarantineDir', quarantineDir],
    ['reportsDir', reportsDir],
  ] as const) {
    resolveInsideRoot(root, value, label);
  }

  const logger = new PipelineLogger({
    timestamp: generatedAt,
    collect: options.collectLogs ?? true,
  });
  logger.info('pipeline.start', 'Batch pipeline started', {
    sourceDir,
    destinationDir,
    quarantineDir,
    reportsDir,
    dryRun,
  });

  const sources = await discoverMarkdownFiles(root, sourceDir, sourcePrefix);
  logger.info('pipeline.discover', 'Discovered source documents', { count: sources.length });

  const prepared: PreparedDocument[] = [];
  const readFailures = new Set<string>();
  for (const path of sources) {
    const absolute = resolveInsideRoot(root, path, 'source');
    try {
      const buffer = await readFile(absolute);
      prepared.push({
        path,
        bytes: buffer.length,
        sha256: sha256(buffer),
        encoding: detectEncoding(buffer),
        buffer,
      });
    } catch (error) {
      // I/O failure on a single document must not abort the batch.
      const issue = makeIssue('IO_FAILURE', `Unable to read document: ${error instanceof Error ? error.message : String(error)}`, path);
      logger.error('document.read_failed', issue.message, { path, code: issue.code });
      readFailures.add(path);
      prepared.push({
        path,
        bytes: 0,
        sha256: sha256(Buffer.alloc(0)),
        encoding: 'binary',
        buffer: Buffer.alloc(0),
      });
    }
  }

  const outcomes: DocumentOutcome[] = [];
  const allIssues: ValidationIssue[] = [];
  const destinationOf = new Map<string, string>();
  const quarantineOf = new Map<string, string>();
  let unchanged = 0;
  let written = 0;
  let accepted = 0;
  let quarantined = 0;

  for (const item of prepared) {
    const sourcePath = item.path;
    if (readFailures.has(sourcePath)) {
      const issue = makeIssue('IO_FAILURE', 'Unable to read source document', sourcePath);
      allIssues.push(issue);
      const qPath = quarantinePathFor(quarantineDir, sourcePath, item.sha256);
      outcomes.push({
        path: sourcePath,
        status: 'quarantined',
        bytes: 0,
        sha256: item.sha256,
        destination: null,
        quarantinePath: qPath,
        issues: [issue],
        unchanged: false,
      });
      quarantined += 1;
      if (!dryRun) {
        await writeIfChanged(resolveInsideRoot(root, qPath, 'quarantinePath'), Buffer.alloc(0));
        written += 1;
      }
      logger.error('document.quarantined', 'Source document could not be read', {
        path: sourcePath,
        quarantinePath: qPath,
        codes: [issue.code],
      });
      continue;
    }

    const inspection = inspectDocument(item.buffer, sourcePath);
    const issues = [...inspection.issues];

    if (inspection.id !== null) {
      const existingId = destinationOf.get(inspection.id);
      if (existingId !== undefined && existingId !== sourcePath) {
        issues.push(makeIssue('DUPLICATE_ID', `Duplicate document ID: ${inspection.id}`, sourcePath, {
          id: inspection.id,
          firstPath: existingId,
        }));
      } else {
        destinationOf.set(inspection.id, sourcePath);
      }
    }

    const contentKey = `${item.encoding}:${item.sha256}`;
    const existingContent = quarantineOf.get(contentKey);
    if (existingContent !== undefined && existingContent !== sourcePath) {
      issues.push(makeIssue('DUPLICATE_CONTENT', 'Document content is identical to another document', sourcePath, {
        firstPath: existingContent,
        sha256: item.sha256,
      }));
    } else {
      quarantineOf.set(contentKey, sourcePath);
    }

    if (issues.length > 0) {
      const qPath = quarantinePathFor(quarantineDir, sourcePath, item.sha256);
      const report = {
        source: sourcePath,
        bytes: item.bytes,
        sha256: item.sha256,
        encoding: item.encoding,
        quarantinedAt: generatedAt,
        issues,
        original: item.buffer.toString('utf8'),
      };
      const payload = Buffer.from(
        `# Quarantined document\n\nsource: ${sourcePath}\n\n${JSON.stringify(report, null, 2)}\n`,
        'utf8',
      );
      const didWrite = dryRun ? false : await writeIfChanged(resolveInsideRoot(root, qPath, 'quarantinePath'), payload);
      const isUnchanged = !didWrite;
      if (didWrite) written += 1;
      if (isUnchanged) unchanged += 1;
      quarantined += 1;
      allIssues.push(...issues);
      outcomes.push({
        path: sourcePath,
        status: 'quarantined',
        bytes: item.bytes,
        sha256: item.sha256,
        destination: null,
        quarantinePath: qPath,
        issues,
        unchanged: isUnchanged,
      });
      logger.warn('document.quarantined', 'Document isolated to quarantine', {
        path: sourcePath,
        quarantinePath: qPath,
        codes: issues.map((issue) => issue.code),
      });
      continue;
    }

    let rendered: Buffer;
    try {
      const parsed = parseDocument(item.buffer, { path: sourcePath });
      rendered = renderCanonicalDocument(parsed);
    } catch (error) {
      const issue = isDocumentValidationError(error)
        ? toValidationIssue(error, sourcePath)
        : makeIssue('INTERNAL_ERROR', `Unexpected rendering failure: ${error instanceof Error ? error.message : String(error)}`, sourcePath);
      allIssues.push(issue);
      const qPath = quarantinePathFor(quarantineDir, sourcePath, item.sha256);
      outcomes.push({
        path: sourcePath,
        status: 'quarantined',
        bytes: item.bytes,
        sha256: item.sha256,
        destination: null,
        quarantinePath: qPath,
        issues: [issue],
        unchanged: false,
      });
      quarantined += 1;
      logger.error('document.render_failed', 'Document failed canonical rendering', {
        path: sourcePath,
        code: issue.code,
      });
      if (!dryRun) {
        await writeIfChanged(resolveInsideRoot(root, qPath, 'quarantinePath'), item.buffer);
      }
      continue;
    }

    const dPath = destinationPathFor(destinationDir, sourcePath);
    const didWrite = dryRun ? false : await writeIfChanged(resolveInsideRoot(root, dPath, 'destinationPath'), rendered);
    const isUnchanged = !didWrite;
    if (didWrite) written += 1;
    if (isUnchanged) unchanged += 1;
    accepted += 1;
    outcomes.push({
      path: sourcePath,
      status: 'accepted',
      bytes: item.bytes,
      sha256: item.sha256,
      destination: dPath,
      quarantinePath: null,
      issues: [],
      unchanged: isUnchanged,
    });
    logger.info('document.accepted', 'Document accepted and rendered', {
      path: sourcePath,
      destination: dPath,
      unchanged: isUnchanged,
    });
  }

  const sortedIssues = sortIssues(allIssues);
  const ok = quarantined === 0 && readFailures.size === 0;
  const report: PipelineReport = {
    version: 1,
    generatedAt,
    root: '.',
    dryRun,
    ok,
    exitCode: dryRun ? EXIT_CODES.OK : (ok ? EXIT_CODES.OK : EXIT_CODES.PARTIAL_FAILURE),
    counts: {
      discovered: sources.length,
      accepted,
      quarantined,
      skipped: 0,
      unchanged,
      written,
      issues: sortedIssues.length,
    },
    outcomes,
    issues: sortedIssues,
  };

  const reportPath = `${reportsDir}/${REPORT_FILENAME}`;
  const errorReportPath = `${reportsDir}/${ERRORS_FILENAME}`;
  const logPath = `${reportsDir}/${LOG_FILENAME}`;

  logger.info('pipeline.complete', 'Batch pipeline finished', {
    discovered: report.counts.discovered,
    accepted,
    quarantined,
    issues: sortedIssues.length,
    exitCode: report.exitCode,
  });

  const logs = logger.getEntries();
  let reportWritten = false;
  let errorReportWritten = false;
  let logWritten = false;

  if (!dryRun) {
    for (const dir of [destinationDir, quarantineDir, reportsDir]) {
      if (dir.length > 0) {
        await mkdir(resolveInsideRoot(root, dir, 'outputDir'), { recursive: true });
      }
    }
    reportWritten = await writeJsonIfChanged(resolveInsideRoot(root, reportPath, 'reportPath'), report);
    errorReportWritten = await writeJsonIfChanged(resolveInsideRoot(root, errorReportPath, 'errorReportPath'), {
      version: 1,
      generatedAt,
      dryRun,
      totalIssues: sortedIssues.length,
      quarantinedDocuments: outcomes.filter((o) => o.status === 'quarantined').map((o) => o.path),
      issues: sortedIssues,
    });
    if (!options.disableLogFile) {
      logWritten = await writeIfChanged(resolveInsideRoot(root, logPath, 'logPath'), logger.toJSONLines());
    }
  }

  return {
    report,
    logs,
    reportPath,
    errorReportPath,
    logPath,
    reportWritten,
    errorReportWritten,
    logWritten,
    logger,
  };
}
