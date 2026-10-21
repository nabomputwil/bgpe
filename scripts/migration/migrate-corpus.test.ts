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

describe('migrate-corpus.ts', () => {
  it('rejects absolute paths and paths escaping the workspace root', async () => {
    const root = await createTempRoot();
    assert.throws(() => assertInsideRoot(root, '/etc/passwd', 'destinationDir'), /must be a relative path/);
    assert.throws(() => assertInsideRoot(root, '../outside', 'destinationDir'), /escapes workspace root/);
    assert.equal(assertInsideRoot(root, 'content/corpus', 'destinationDir'), join(root, 'content', 'corpus'));
  });

  it('discovers only root-level 2026*.md files in sorted order', async () => {
    const root = await createTempRoot();
    await writeFile(join(root, '2026 乙.md'), '# 乙');
    await writeFile(join(root, '2026 甲.md'), '# 甲');
    await writeFile(join(root, '2027 其他.md'), '# 其他');
    await writeFile(join(root, 'README.md'), '# README');
    await mkdir(join(root, 'nested'));
    await writeFile(join(root, 'nested', '2026 嵌套.md'), '# 嵌套');
    assert.deepEqual(await discoverSourceFiles(root, '2026'), ['2026 乙.md', '2026 甲.md']);
    assert.throws(() => discoverSourceFiles(root, '../2026'), /Invalid sourcePrefix/);
  });

  it('dry-run does not write files but produces the same deterministic manifest', async () => {
    const root = await createTempRoot();
    await writeFile(join(root, '2026 报告：快\uFEFF3--财经.md'), '# 报告标题\n内容');
    await writeFile(join(root, '2026 重复--甲.md'), '# 重复');
    await writeFile(join(root, '2026 重复--乙.md'), '# 重复');

    const preview = await migrateCorpus({ root, dryRun: true, generatedAt: '2026-10-24T00:00:00.000Z' });
    assert.equal(preview.copied, 0);
    assert.equal(preview.manifest.fileCount, 3);
    assert.equal(preview.manifest.version, 1);
    assert.equal(preview.manifest.generatedAt, '2026-10-24T00:00:00.000Z');
    assert.equal(preview.manifest.entries[0].slug, '2026-报告-快3-财经');
    assert.equal(preview.manifest.entries[0].title, '报告标题');
    assert.equal(preview.manifest.entries[0].encoding, 'utf-8');

    await assert.rejects(readFile(join(root, 'data', 'corpus-manifest.json')));

    const applied = await migrateCorpus({ root, generatedAt: '2026-10-24T00:00:00.000Z' });
    assert.deepEqual(applied.manifest, preview.manifest);
    assert.equal(applied.copied, 3);
    assert.equal(applied.verified, 3);
    assert.deepEqual(await verifyCorpusManifest(root), []);

    for (const entry of applied.manifest.entries) {
      const inspected = await inspectFile(root, entry.destination);
      assert.equal(inspected.sha256, entry.sha256);
      assert.equal(inspected.bytes, entry.bytes);
      const source = await readFile(join(root, entry.source));
      const destination = await readFile(join(root, entry.destination));
      assert.deepEqual(destination, source);
    }
  });

  it('reports missing or modified destination files during verification', async () => {
    const root = await createTempRoot();
    await writeFile(join(root, '2026 报告--财经.md'), '# 原始');
    await migrateCorpus({ root, generatedAt: '2026-10-24T00:00:00.000Z' });
    await writeFile(join(root, 'content', 'corpus', '2026-报告-财经.md'), '# 修改');
    const errors = await verifyCorpusManifest(root);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /Checksum mismatch/);
  });

  it('rejects an invalid workspace root', async () => {
    const root = await createTempRoot();
    await assert.rejects(migrateCorpus({ root: join(root, 'missing') }), /not an existing directory/);
  });
});

describe('migration CLI parsing', () => {
  it('parses all supported flags', () => {
    const result = parseCliArgs([
      '--dry-run',
      '--root',
      '/tmp/bgpe',
      '--prefix',
      '2026',
      '--output-dir',
      'content/corpus',
      '--manifest',
      'data/manifest.json',
      '--generated-at',
      '2026-10-24T00:00:00.000Z',
    ]);
    assert.equal(result.help, false);
    assert.deepEqual(result.options, {
      dryRun: true,
      root: '/tmp/bgpe',
      sourcePrefix: '2026',
      destinationDir: 'content/corpus',
      manifestPath: 'data/manifest.json',
      generatedAt: '2026-10-24T00:00:00.000Z',
    });
  });

  it('supports --help and rejects invalid arguments', () => {
    assert.equal(parseCliArgs(['--help']).help, true);
    assert.throws(() => parseCliArgs(['--unknown']), /Unknown argument/);
    assert.throws(() => parseCliArgs(['--prefix']), /Missing value/);
    assert.throws(() => parseCliArgs(['--generated-at', 'not-a-date']), /Invalid --generated-at/);
  });
});
