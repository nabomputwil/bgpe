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
export function parseFrontMatter(text: string, path = '<document>'): FrontMatterParseResult {
  const lines = text.split(/\r\n|\n|\r/);
  if (lines.length === 0 || !DELIMITER.test(lines[0])) {
    return { frontMatter: null, body: text, bodyStartLine: 1 };
  }

  let closingIndex = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (DELIMITER.test(lines[index])) {
      closingIndex = index;
      break;
    }
  }
  if (closingIndex === -1) {
    throw new DocumentValidationError('INVALID_FRONTMATTER', 'Unclosed front matter delimiter', {
      path,
      line: 1,
      column: 1,
    });
  }

  const fields: Record<string, string> = Object.create(null) as Record<string, string>;
  for (let index = 1; index < closingIndex; index += 1) {
    const line = lines[index];
    const lineNumber = index + 1;
    if (line.trim().length === 0) {
      continue;
    }
    const match = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) {
      throw new DocumentValidationError('INVALID_FRONTMATTER', 'Malformed front matter line', {
        path,
        line: lineNumber,
        column: 1,
        content: line,
      });
    }
    const key = match[1];
    if (Object.prototype.hasOwnProperty.call(fields, key)) {
      throw new DocumentValidationError('INVALID_FRONTMATTER', 'Duplicate front matter key', {
        path,
        line: lineNumber,
        column: 1,
        key,
      });
    }
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1).trim();
    }
    fields[key] = value;
  }

  const bodyStartLine = closingIndex + 2;
  return {
    frontMatter: { fields: { ...fields }, lineCount: closingIndex + 1 },
    body: lines.slice(closingIndex + 1).join('\n'),
    bodyStartLine,
  };
}

/** Serialize front matter fields back into a canonical `---` block. */
export function serializeFrontMatter(fields: Record<string, string>): string {
  const entries = Object.entries(fields);
  if (entries.length === 0) {
    return '';
  }
  const lines = ['---', ...entries.map(([key, value]) => `${key}: ${value}`), '---'];
  return `${lines.join('\n')}\n`;
}
