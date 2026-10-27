import { DocumentValidationError } from '../errors/validation-errors.ts';

export interface FrontMatter {
  /** Parsed key/value pairs; all values are strings. */
  fields: Record<string, string>;
  /** Original source line count including delimiters (0 when absent). */
  lineCount: number;
}

export interface FrontMatterParseResult {
  frontMatter: FrontMatter | null;
  /** Markdown body after the front matter block (or the entire text when absent). */
  body: string;
  /** 1-based line number of the beginning of `body`. */
  bodyStartLine: number;
}

const DELIMITER = /^---[ \t]*$/;

/**
 * Split a leading YAML-style front matter block (`---` ... `---`) from the body.
 * Only simple `key: value` pairs are supported; lists, nested mappings and
 * unclosed or malformed blocks raise `INVALID_FRONTMATTER`.
 */
