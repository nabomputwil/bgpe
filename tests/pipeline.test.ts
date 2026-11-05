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
