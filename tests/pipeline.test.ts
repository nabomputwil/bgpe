import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { executePipelineCli, parsePipelineArgs, PIPELINE_HELP } from '../src/pipeline/cli.ts';
import { quarantinePathFor, runPipeline } from '../src/pipeline/run-pipeline.ts';
import { PipelineLogger, writeLogFile } from '../src/pipeline/logger.ts';
import { inspectDocument } from '../src/pipeline/validate-corpus-document.ts';
import { renderCanonicalDocument } from '../src/pipeline/render.ts';
import { resolveInsideRoot, writeIfChanged, writeJsonIfChanged } from '../src/pipeline/files.ts';
import { EXIT_CODES } from '../src/pipeline/types.ts';
import { parseDocumentText } from '../src/core/parser.ts';

const FIXED_TIME = '2026-11-10T00:00:00.000Z';
let tempRoot: string;
let counter = 0;

async function makeRoot(): Promise<string> {
  counter += 1;
  const root = resolve(process.cwd(), '.tmp-pipeline-test', `case-${process.pid}-${counter}`);
  await rm(root, { recursive: true, force: true });
  await mkdir(join(root, 'content', 'corpus'), { recursive: true });
  return root;
}

async function put(root: string, relative: string, content: string | Buffer): Promise<void> {
  const target = join(root, relative);
  await mkdir(resolve(target, '..'), { recursive: true });
  await writeFile(target, content);
}

async function readJson(root: string, relative: string): Promise<any> {
  return JSON.parse(await readFile(join(root, relative), 'utf8'));
}

beforeEach(async () => {
  tempRoot = await makeRoot();
});

afterEach(async () => {
  await rm(resolve(process.cwd(), '.tmp-pipeline-test'), { recursive: true, force: true });
});

describe('pipeline helpers', () => {
  it('rejects paths escaping the workspace root', () => {
    assert.throws(() => resolveInsideRoot(tempRoot, '../escape.md', 'source'), /escapes workspace root/);
    assert.throws(() => resolveInsideRoot(tempRoot, '/absolute.md', 'source'), /relative path/);
    assert.equal(resolveInsideRoot(tempRoot, 'content/corpus/a.md', 'source'), join(tempRoot, 'content/corpus/a.md'));
  });

  it('writes only when bytes change', async () => {
    const file = join(tempRoot, 'out.json');
    assert.equal(await writeJsonIfChanged(file, { a: 1 }), true);
    assert.equal(await writeJsonIfChanged(file, { a: 1 }), false);
    assert.equal(await writeIfChanged(file, 'different'), true);
    assert.equal(await writeIfChanged(file, 'different'), false);
  });

  it('emits deterministic structured JSON-lines logs', async () => {
    const logger = new PipelineLogger({ timestamp: FIXED_TIME, level: 'info' });
    logger.debug('ignored', 'not recorded');
    logger.info('batch.start', 'Started', { count: 2 });
    logger.warn('doc.quarantined', 'Bad document', { code: 'BOM_PRESENT' });
    assert.equal(logger.getEntries().length, 2);
    assert.equal(logger.getEntries()[0].timestamp, FIXED_TIME);
    const logFile = join(tempRoot, 'data', 'reports', 'pipeline.log.jsonl');
    assert.equal(await writeLogFile(logFile, logger), true);
    assert.equal(await writeLogFile(logFile, logger), false);
    assert.equal((await readFile(logFile, 'utf8')).trim().split('\n').length, 2);
  });

  it('collects multiple issues per document and computes digest', () => {
    const buffer = Buffer.from('\ufeff# Title\u200b\n', 'utf8');
    const result = inspectDocument(buffer, 'content/corpus/bad.md');
    const codes = result.issues.map((i) => i.code);
    assert.ok(codes.includes('BOM_PRESENT'));
    assert.ok(codes.includes('HIDDEN_CHARACTER'));
    assert.equal(result.sha256.length, 64);
    assert.equal(result.title, 'Title');
  });

  it('renders canonical documents deterministically', () => {
    const doc = parseDocumentText('# Hello\r\n\r\nBody text  ', { path: 'a.md' });
    const first = renderCanonicalDocument(doc);
    const second = renderCanonicalDocument(doc);
    assert.deepEqual(first, second);
    assert.match(first.toString('utf8'), /^---\nid: a\ntitle: Hello\n---\n# Hello\n\nBody text\n$/);
  });

  it('derives content-addressed quarantine paths', () => {
    const path = quarantinePathFor('content/quarantine', 'content/corpus/a.md', 'a'.repeat(64));
    assert.equal(path, `content/quarantine/${'a'.repeat(12)}/content/corpus/a.md`);
  });
});

describe('runPipeline', () => {
  it('isolates invalid documents without aborting the batch and writes reports', async () => {
    await put(tempRoot, 'content/corpus/01-good.md', '# Good\n\nValid body.\n');
    await put(tempRoot, 'content/corpus/02-bom.md', '\ufeff# BOM\n\nBody.\n');
    await put(tempRoot, 'content/corpus/03-empty.md', '');
    await put(tempRoot, 'content/corpus/04-hidden.md', '# Hidden\u200b\n\nBody.\n');

    const result = await runPipeline({ root: tempRoot, generatedAt: FIXED_TIME });

    assert.equal(result.report.counts.discovered, 4);
    assert.equal(result.report.counts.accepted, 1);
    assert.equal(result.report.counts.quarantined, 3);
    assert.equal(result.report.ok, false);
    assert.equal(result.report.exitCode, EXIT_CODES.PARTIAL_FAILURE);
    assert.equal(result.report.counts.written, 4);
    assert.equal(result.reportWritten, true);
    assert.equal(result.errorReportWritten, true);
    assert.equal(result.logWritten, true);

    const accepted = result.report.outcomes.find((o) => o.path.endsWith('01-good.md'));
    assert.equal(accepted?.status, 'accepted');
    assert.equal(accepted?.destination, 'content/processed/content/corpus/01-good.md');
    assert.ok(await readFile(join(tempRoot, accepted!.destination!), 'utf8'));

    for (const outcome of result.report.outcomes.filter((o) => o.status === 'quarantined')) {
      assert.ok(outcome.quarantinePath);
      assert.ok(await readFile(join(tempRoot, outcome.quarantinePath!), 'utf8'));
      assert.ok(outcome.issues.length > 0);
    }

    const report = await readJson(tempRoot, 'data/reports/pipeline-report.json');
    const errors = await readJson(tempRoot, 'data/reports/pipeline-errors.json');
    assert.deepEqual(report, result.report);
    assert.equal(errors.totalIssues, result.report.counts.issues);
    assert.equal(errors.quarantinedDocuments.length, 3);
    const logs = (await readFile(join(tempRoot, 'data/reports/pipeline.log.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
    assert.ok(logs.some((entry) => entry.event === 'document.accepted'));
    assert.ok(logs.some((entry) => entry.event === 'document.quarantined'));
    assert.ok(logs.every((entry) => entry.timestamp === FIXED_TIME));
  });

  it('is idempotent: a second run rewrites no files and produces identical reports', async () => {
    await put(tempRoot, 'content/corpus/a.md', '# A\n\nAlpha.\n');
    await put(tempRoot, 'content/corpus/b.md', '\ufeff# B\n\nBeta.\n');

    const first = await runPipeline({ root: tempRoot, generatedAt: FIXED_TIME });
    const firstReport = await readFile(join(tempRoot, 'data/reports/pipeline-report.json'), 'utf8');
    const firstErrors = await readFile(join(tempRoot, 'data/reports/pipeline-errors.json'), 'utf8');
    const firstLog = await readFile(join(tempRoot, 'data/reports/pipeline.log.jsonl'), 'utf8');

    const second = await runPipeline({ root: tempRoot, generatedAt: FIXED_TIME });
    assert.equal(first.report.counts.written, 2);
    assert.equal(second.report.counts.written, 0);
    assert.equal(second.report.counts.unchanged, 2);
    assert.equal(second.reportWritten, false);
    assert.equal(second.errorReportWritten, false);
    assert.equal(second.logWritten, false);
    assert.equal(await readFile(join(tempRoot, 'data/reports/pipeline-report.json'), 'utf8'), firstReport);
    assert.equal(await readFile(join(tempRoot, 'data/reports/pipeline-errors.json'), 'utf8'), firstErrors);
    assert.equal(await readFile(join(tempRoot, 'data/reports/pipeline.log.jsonl'), 'utf8'), firstLog);
    assert.deepEqual(second.report, first.report);
  });

  it('returns OK when every document is valid', async () => {
    await put(tempRoot, 'content/corpus/a.md', '# A\n\nBody.\n');
    await put(tempRoot, 'content/corpus/nested/b.md', '# B\n\nBody.\n');
    const result = await runPipeline({ root: tempRoot, generatedAt: FIXED_TIME });
    assert.equal(result.report.counts.discovered, 2);
    assert.equal(result.report.counts.accepted, 2);
    assert.equal(result.report.counts.quarantined, 0);
    assert.equal(result.report.exitCode, EXIT_CODES.OK);
    assert.equal(result.report.ok, true);
  });

  it('detects duplicate IDs and duplicate content across documents', async () => {
    const body = '# Same\n\nIdentical body.\n';
    await put(tempRoot, 'content/corpus/a.md', body);
    await put(tempRoot, 'content/corpus/b.md', body);
    await put(tempRoot, 'content/corpus/c.md', '---\nid: same\ntitle: C\n---\n# C\n\nBody C.\n');
    const result = await runPipeline({ root: tempRoot, generatedAt: FIXED_TIME });
    const codes = result.report.issues.map((i) => i.code);
    assert.ok(codes.includes('DUPLICATE_CONTENT'));
    assert.ok(codes.includes('DUPLICATE_ID'));
    assert.equal(result.report.counts.quarantined, 3);
  });

  it('dry-run previews without writing any files', async () => {
    await put(tempRoot, 'content/corpus/a.md', '# A\n\nBody.\n');
    await put(tempRoot, 'content/corpus/b.md', '\ufeff# B\n\nBody.\n');
    const result = await runPipeline({ root: tempRoot, dryRun: true, generatedAt: FIXED_TIME });
    assert.equal(result.report.counts.written, 0);
    assert.equal(result.report.counts.accepted, 1);
    assert.equal(result.report.counts.quarantined, 1);
    assert.equal(result.report.exitCode, EXIT_CODES.OK);
    assert.deepEqual(await readdir(join(tempRoot, 'content')), ['corpus']);
  });

  it('handles empty or missing source directories gracefully', async () => {
    const result = await runPipeline({ root: tempRoot, generatedAt: FIXED_TIME });
    assert.equal(result.report.counts.discovered, 0);
    assert.equal(result.report.exitCode, EXIT_CODES.OK);
    assert.equal(result.reportWritten, true);
  });

  it('rejects unsafe directory options and nonexistent roots', async () => {
    await assert.rejects(runPipeline({ root: tempRoot, quarantineDir: '../outside' }), /escapes workspace root/);
    await assert.rejects(runPipeline({ root: join(tempRoot, 'missing') }), /not an existing directory/);
  });

  it('respects sourcePrefix and disableLogFile options', async () => {
    await put(tempRoot, 'content/corpus/keep.md', '# Keep\n\nBody.\n');
    await put(tempRoot, 'content/corpus/skip.md', '\ufeff# Skip\n\nBody.\n');
    const result = await runPipeline({
      root: tempRoot,
      sourcePrefix: 'keep',
      disableLogFile: true,
      generatedAt: FIXED_TIME,
    });
    assert.equal(result.report.counts.discovered, 1);
    assert.equal(result.logWritten, false);
    assert.equal(await readFile(join(tempRoot, 'data/reports/pipeline.log.jsonl')).catch(() => null), null);
  });
});

describe('pipeline CLI', () => {
  it('parses arguments and rejects invalid ones', () => {
    const parsed = parsePipelineArgs(['--dry-run', '--root', 'abc', '--generated-at', FIXED_TIME]);
    assert.equal(parsed.options.dryRun, true);
    assert.equal(parsed.options.root, 'abc');
    assert.equal(parsed.help, false);
    assert.equal(parsePipelineArgs(['--help']).help, true);
    assert.ok(PIPELINE_HELP.includes('Exit codes'));
    assert.throws(() => parsePipelineArgs(['--unknown']), /Unknown argument/);
    assert.throws(() => parsePipelineArgs(['--root']), /Missing value/);
    assert.throws(() => parsePipelineArgs(['--generated-at', 'not-a-date']), /Invalid --generated-at/);
  });

  it('returns explicit exit codes for help, usage errors, success and partial failure', async () => {
    const logs: string[] = [];
    const errors: string[] = [];
    const origLog = console.log;
    const origErr = console.error;
    console.log = (...args: unknown[]) => { logs.push(args.join(' ')); };
    console.error = (...args: unknown[]) => { errors.push(args.join(' ')); };
    try {
      assert.equal(await executePipelineCli(['--help']), EXIT_CODES.OK);
      assert.equal(await executePipelineCli(['--bogus']), EXIT_CODES.USAGE_ERROR);
      await put(tempRoot, 'content/corpus/a.md', '# A\n\nBody.\n');
      assert.equal(await executePipelineCli(['--root', tempRoot, '--generated-at', FIXED_TIME]), EXIT_CODES.OK);
      await put(tempRoot, 'content/corpus/b.md', '\ufeff# B\n\nBody.\n');
      assert.equal(await executePipelineCli(['--root', tempRoot, '--generated-at', FIXED_TIME]), EXIT_CODES.PARTIAL_FAILURE);
      assert.ok(errors.some((line) => line.includes('Quarantined 1 document')));
    } finally {
      console.log = origLog;
      console.error = origErr;
    }
  });
});
