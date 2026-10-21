import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { inspectFile } from '../../src/inventory.ts';
import {
  assertInsideRoot,
  discoverSourceFiles,
  migrateCorpus,
  verifyCorpusManifest,
} from './migrate-corpus.ts';
import { parseCliArgs } from './cli.ts';

const tempDirs: string[] = [];

async function createTempRoot(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'bgpe-migration-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});
