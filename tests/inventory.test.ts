import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { buildInventory, collectFiles, detectEncoding, inspectFile, sha256 } from '../src/inventory.ts';

describe('inventory core', () => {
  let root: string;

  before(async () => {
    root = await mkdtemp(join(tmpdir(), 'bgpe-inventory-'));
    await writeFile(join(root, 'b.md'), '📢 简体中文内容\n', 'utf-8');
    await writeFile(join(root, 'a.md'), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('BOM text')]));
    await writeFile(join(root, 'c.md'), Buffer.from([0xff, 0xfe, 0x41, 0x00, 0x42, 0x00]));
    await writeFile(join(root, 'notes.txt'), 'ignored by extension filter');
    await mkdir(join(root, 'nested'));
    await writeFile(join(root, 'nested', 'd.md'), '# Heading\n', 'utf-8');
    await mkdir(join(root, '.git'));
    await writeFile(join(root, '.git', 'skipped.md'), 'ignored');
  });

  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('detects UTF-8, UTF-8 BOM, UTF-16LE and binary encodings', () => {
    assert.equal(detectEncoding(Buffer.from('hello 中文', 'utf-8')), 'utf-8');
    assert.equal(detectEncoding(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('x')])), 'utf-8-bom');
    assert.equal(detectEncoding(Buffer.from([0xff, 0xfe, 0x41, 0x00])), 'utf-16le');
    assert.equal(detectEncoding(Buffer.from([0xfe, 0xff, 0x00, 0x41])), 'utf-16be');
    assert.equal(detectEncoding(Buffer.from([0x00, 0x61, 0x00, 0x62])), 'utf-16be');
    assert.equal(detectEncoding(Buffer.from([0x80, 0xff, 0xfe])), 'binary');
    assert.equal(detectEncoding(Buffer.alloc(0)), 'utf-8');
  });

  it('computes SHA-256 of raw bytes', () => {
    assert.equal(sha256(Buffer.from('')), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('collects only matching files in sorted order and skips .git', async () => {
    assert.deepEqual(await collectFiles(root), ['a.md', 'b.md', 'c.md', 'nested/d.md']);
    assert.deepEqual(await collectFiles(root, 'txt'), ['notes.txt']);
  });

  it('inspects a file with byte size, hash and encoding', async () => {
    const entry = await inspectFile(root, 'b.md');
    const expected = Buffer.from('📢 简体中文内容\n', 'utf-8');
    assert.equal(entry.path, 'b.md');
    assert.equal(entry.bytes, expected.length);
    assert.equal(entry.sha256, sha256(expected));
    assert.equal(entry.encoding, 'utf-8');
  });

  it('rejects non-regular file paths', async () => {
    await assert.rejects(() => inspectFile(root, 'nested'), /Not a regular file/);
  });

  it('builds a deterministic inventory with aggregate stats', async () => {
    const first = await buildInventory({ root, generatedAt: '2026-10-21T00:00:00.000Z' });
    const second = await buildInventory({ root, generatedAt: '2026-10-21T00:00:00.000Z' });
    assert.equal(first.version, 1);
    assert.equal(first.generatedAt, '2026-10-21T00:00:00.000Z');
    assert.equal(first.root, '.');
    assert.equal(first.fileCount, 4);
    assert.equal(first.totalBytes, first.entries.reduce((sum, e) => sum + e.bytes, 0));
    assert.deepEqual(first.entries, second.entries);
    assert.deepEqual(first.entries.map((e) => e.path), ['a.md', 'b.md', 'c.md', 'nested/d.md']);
    assert.equal(first.entries[0].encoding, 'utf-8-bom');
    assert.equal(first.entries[2].encoding, 'utf-16le');
  });
});
