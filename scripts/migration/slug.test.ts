import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cleanTitleText,
  createSlugCandidate,
  decodeCorpusText,
  extractMarkdownHeading,
  resolveSlugCollisions,
  slugifyFilename,
} from './slug.ts';

describe('slug.ts', () => {
  it('strips invisible characters and normalizes separators in filenames', () => {
    assert.equal(
      slugifyFilename('2026 抖音年度公示快\uFEFF3速精准稳定回丨血计划老师--澳洲财经.md'),
      '2026-抖音年度公示快3速精准稳定回丨血计划老师-澳洲财经',
    );
  });

  it('normalizes full-width characters and whitespace consistently', () => {
    assert.equal(slugifyFilename(' 2026\u3000专题｜ＡＢＣ--测试.MD '), '2026-专题-abc-测试');
  });

  it('is case-insensitive on the .md extension and deterministic', () => {
    const name = '2026案例观察｜大发快3人工计划群--博乐财经.MD';
    assert.equal(slugifyFilename(name), slugifyFilename(name.toLowerCase()));
  });

  it('throws on filenames with no usable characters', () => {
    assert.throws(() => createSlugCandidate('---.md', Buffer.from('# Title'), 'utf-8'), /non-empty slug/);
  });

  it('cleans zero-width and control characters from titles', () => {
    assert.equal(cleanTitleText(' 标题\u200B\uFEFF：\n 内容 \u00AD'), '标题： 内容');
  });

  it('extracts the first non-empty Markdown ATX heading', () => {
    assert.equal(extractMarkdownHeading('正文行\n\n## 报告标题 ##\n# 另一个标题'), '报告标题');
    assert.equal(extractMarkdownHeading('无标题正文'), null);
  });

  it('prefers the Markdown heading as title and falls back to filename', () => {
    const withHeading = createSlugCandidate('2026 报告--财经.md', Buffer.from('# 自定义标题\n正文'), 'utf-8');
    assert.equal(withHeading.title, '自定义标题');
    assert.equal(withHeading.slug, '2026-报告-财经');

    const withoutHeading = createSlugCandidate('2026 报告--财经.md', Buffer.from('纯正文'), 'utf-8');
    assert.equal(withoutHeading.title, '2026 报告--财经');
  });

  it('decodes UTF-8 BOM and UTF-16 encodings', () => {
    assert.equal(decodeCorpusText(Buffer.from([0xef, 0xbb, 0xbf, 0x61]), 'utf-8-bom'), 'a');
    assert.equal(decodeCorpusText(Buffer.from('标题', 'utf16le'), 'utf-16le'), '标题');
    const be = Buffer.from([0xfe, 0xff, 0x4e, 0x2d, 0x98, 0x98]);
    assert.equal(decodeCorpusText(be, 'utf-16be'), '标题');
    assert.throws(() => decodeCorpusText(Buffer.from([0x00, 0x01]), 'binary'), /Unsupported encoding/);
  });

  it('resolves slug collisions deterministically with a source-based hash suffix', () => {
    const candidates = [
      { source: 'b/duplicate.md', slug: 'duplicate' },
      { source: 'a/duplicate.md', slug: 'duplicate' },
      { source: 'a/unique.md', slug: 'unique' },
    ];
    const result = resolveSlugCollisions(candidates);
    assert.equal(result.get('a/unique.md'), 'unique');
    assert.match(result.get('a/duplicate.md') ?? '', /^duplicate-[0-9a-f]{8}$/);
    assert.match(result.get('b/duplicate.md') ?? '', /^duplicate-[0-9a-f]{8}$/);
    assert.notEqual(result.get('a/duplicate.md'), result.get('b/duplicate.md'));

    const repeat = resolveSlugCollisions([...candidates].reverse());
    assert.equal(repeat.get('a/duplicate.md'), result.get('a/duplicate.md'));
  });
});
