import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { buildInventory } from '../src/inventory.ts';
import { generateBaseline } from '../scripts/generate-baseline.ts';
import { verifyBaseline } from '../src/verify-baseline.ts';

describe('baseline generation and verification', () => {
  let root: string;

  before(async () => {
    root = await mkdtemp(join(tmpdir(), 'bgpe-verify-'));
    await writeFile(join(root, 'one.md'), '# One\n', 'utf-8');
    await writeFile(join(root, 'two.md'), '# Two\n', 'utf-8');
  });

  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('writes a well-formed inventory JSON file', async () => {
    const output = await generateBaseline({ root, generatedAt: '2026-10-21T00:00:00.000Z' });
    const inventory = JSON.parse(await import('node:fs/promises').then((fs) => fs.readFile(output, 'utf-8')));
    assert.equal(inventory.fileCount, 2);
    assert.equal(inventory.generatedAt, '2026-10-21T00:00:00.000Z');
    assert.deepEqual(inventory.entries.map((e: { path: string }) => e.path), ['one.md', 'two.md']);
  });

  it('reports ok when files match the baseline', async () => {
    await generateBaseline({ root });
    const result = await verifyBaseline('data/baseline-inventory.json', root);
    assert.equal(result.ok, true);
    assert.equal(result.checked, 2);
    assert.deepEqual(result.issues, []);
  });

  it('detects modified, missing and added files', async () => {
    await generateBaseline({ root });
    await writeFile(join(root, 'one.md'), '# One changed\n', 'utf-8');
    await unlink(join(root, 'two.md'));
    await writeFile(join(root, 'three.md'), '# Three\n', 'utf-8');

    const result = await verifyBaseline('data/baseline-inventory.json', root);
    assert.equal(result.ok, false);
    assert.equal(result.checked, 2);
    assert.deepEqual(result.issues.map((i) => [i.path, i.kind]), [
      ['one.md', 'modified'],
      ['three.md', 'added'],
      ['two.md', 'missing'],
    ]);

    // Restore fixture state for subsequent tests.
    await writeFile(join(root, 'one.md'), '# One\n', 'utf-8');
    await writeFile(join(root, 'two.md'), '# Two\n', 'utf-8');
    await unlink(join(root, 'three.md'));
  });

  it('throws a clear error on invalid baseline JSON structure', async () => {
    await writeFile(join(root, 'invalid.json'), '{"entries": "nope"}', 'utf-8');
    await assert.rejects(() => verifyBaseline('invalid.json', root), /entries must be an array/);
  });

  it('matches buildInventory output byte-for-byte for the same fixture', async () => {
    const output = await generateBaseline({ root, generatedAt: '2026-10-21T01:41:02.000Z' });
    const expected = await buildInventory({ root, generatedAt: '2026-10-21T01:41:02.000Z' });
    const { readFile } = await import('node:fs/promises');
    assert.equal(await readFile(output, 'utf-8'), `${JSON.stringify(expected, null, 2)}\n`);
  });
});
