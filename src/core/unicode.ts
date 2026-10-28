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
