import type { ParsedDocument } from '../core/parser.ts';
import { serializeFrontMatter } from '../core/frontmatter.ts';

/**
 * Render a parsed document into canonical UTF-8 Markdown with normalized
 * line endings and a stable front matter block. The output is a pure function
 * of the parsed document, so re-running the pipeline produces identical bytes.
 */
export function renderCanonicalDocument(document: ParsedDocument): Buffer {
  const fields: Record<string, string> = {
    id: document.id,
    title: document.title,
  };
  if (document.date !== null) {
    fields['date'] = document.date;
  }
  if (document.source !== null) {
    fields['source'] = document.source;
  }
  for (const [key, value] of Object.entries(document.frontMatter?.fields ?? {})) {
    if (!(key in fields)) {
      fields[key] = value;
    }
  }
  const body = document.body.replace(/\r\n|\r/g, '\n').replace(/\s+$/, '');
  const text = `${serializeFrontMatter(fields)}${body}\n`;
  return Buffer.from(text, 'utf8');
}
