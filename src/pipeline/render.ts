import type { ParsedDocument } from '../core/parser.ts';
import { serializeFrontMatter } from '../core/frontmatter.ts';

/**
 * Render a parsed document into canonical UTF-8 Markdown with normalized
 * line endings and a stable front matter block. The output is a pure function
 * of the parsed document, so re-running the pipeline produces identical bytes.
 */
