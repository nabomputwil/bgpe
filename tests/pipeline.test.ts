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
