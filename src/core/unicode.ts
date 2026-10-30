/** Structural whitespace allowed in Markdown documents (TAB, LF, CR). */
const STRUCTURAL_WHITESPACE = new Set([0x09, 0x0a, 0x0d]);

/** Invisible format characters, BOMs, control characters and bidi marks found in corpus data. */
export const INVISIBLE_CHARS = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\uffa0\ufff9-\ufffb]/g;

/** Hidden characters, excluding the structural whitespace used for line breaks. */
export const HIDDEN_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\uffa0\ufff9-\ufffb]/g;

export type HiddenCharacterKind = 'bom' | 'zero-width' | 'bidi' | 'control' | 'soft-hyphen' | 'invisible';

export interface HiddenCharacter {
  /** The offending character. */
  char: string;
  /** Unicode code point in hexadecimal form, e.g. "U+FEFF". */
  codePoint: string;
  /** 0-based code-unit index in the scanned string. */
  index: number;
  /** 1-based line number. */
  line: number;
  /** 1-based column number. */
  column: number;
  /** Classification of the invisible character. */
  kind: HiddenCharacterKind;
}

/** Classify a hidden Unicode character for diagnostics. */
export function classifyHiddenCharacter(char: string): HiddenCharacterKind {
  const code = char.codePointAt(0) ?? 0;
  if (code === 0xfeff) {
    return 'bom';
  }
  if (code === 0x00ad) {
    return 'soft-hyphen';
  }
  if ((code >= 0x202a && code <= 0x202e) || code === 0x061c || (code >= 0x2066 && code <= 0x2069)) {
    return 'bidi';
  }
  if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) {
    return 'control';
  }
  if ((code >= 0x200b && code <= 0x200f) || code === 0x034f || (code >= 0x2060 && code <= 0x206f)) {
    return 'zero-width';
  }
  return 'invisible';
}

/** Locate every hidden character together with its line/column position. */
export function isStructuralWhitespace(char: string): boolean {
  return char.length === 1 && STRUCTURAL_WHITESPACE.has(char.charCodeAt(0));
}

export function findHiddenCharacters(text: string): HiddenCharacter[] {
  const results: HiddenCharacter[] = [];
  const pattern = new RegExp(HIDDEN_CHARS.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const index = match.index;
    const before = text.slice(0, index);
    const lines = before.split(/\r\n|\n|\r/);
    const line = lines.length;
    const column = lines[lines.length - 1].length + 1;
    const char = match[0];
    results.push({
      char,
      codePoint: `U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`,
      index,
      line,
      column,
      kind: classifyHiddenCharacter(char),
    });
  }
  return results;
}

/** Remove all hidden characters (except structural whitespace) from a string. */
export function stripHiddenCharacters(text: string): string {
  return text.replace(HIDDEN_CHARS, '');
}

/** Remove hidden characters and collapse whitespace for display text. */
export function cleanText(value: string): string {
  return stripHiddenCharacters(value).replace(/\s+/g, ' ').trim();
}
