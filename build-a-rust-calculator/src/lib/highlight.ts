export type TokenKind =
  | "plain"
  | "comment"
  | "string"
  | "number"
  | "keyword"
  | "type"
  | "function"
  | "macro";

export interface Token {
  text: string;
  kind: TokenKind;
}

const KEYWORDS = new Set([
  "as", "async", "await", "break", "const", "continue", "crate", "dyn", "else", "enum", "extern",
  "false", "fn", "for", "if", "impl", "in", "let", "loop", "match", "mod", "move", "mut", "pub",
  "ref", "return", "static", "struct", "super", "trait", "true", "type", "unsafe", "use", "where",
  "while", "no_mangle",
]);

const TYPES = new Set([
  "String", "Vec", "Option", "Result", "Some", "None", "Ok", "Err", "Self", "Ordering",
  "AtomicI32", "Layout", "Token", "Tokens", "Tok", "Parser", "CalcError", "Calc", "f64", "f32",
  "i32", "i64", "u8", "u32", "u64", "usize", "isize", "bool", "char", "str",
]);

const MASTER =
  /(\/\/[^\n]*)|("(?:[^"\\]|\\.)*")|(\b(?:0x[0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)\b)|([A-Za-z_][A-Za-z0-9_]*!?)|(\s+)|([\s\S])/g;

/** A deliberately small Rust tokenizer — enough for the source panel, no dependencies. */
export function tokenizeRust(source: string): Token[] {
  const tokens: Token[] = [];
  MASTER.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = MASTER.exec(source)) !== null) {
    const [, comment, string, number, ident, space] = match;
    let kind: TokenKind = "plain";

    if (comment) {
      kind = "comment";
    } else if (string) {
      kind = "string";
    } else if (number) {
      kind = "number";
    } else if (ident) {
      if (ident.endsWith("!")) {
        kind = "macro";
      } else if (KEYWORDS.has(ident)) {
        kind = "keyword";
      } else if (TYPES.has(ident)) {
        kind = "type";
      } else {
        let look = MASTER.lastIndex;
        while (look < source.length && /\s/.test(source[look])) look += 1;
        const next = source[look];
        const after = source[look + 1];
        if (next === "(" || (next === ":" && after === ":")) {
          kind = "function";
        } else if (/^[A-Z]/.test(ident)) {
          kind = "type";
        }
      }
    } else if (space) {
      kind = "plain";
    }

    // Merge neighbours of the same kind so the panel renders far fewer spans.
    const previous = tokens[tokens.length - 1];
    if (previous && previous.kind === kind) {
      previous.text += match[0];
    } else {
      tokens.push({ text: match[0], kind });
    }
  }

  return tokens;
}

export const TOKEN_CLASS: Record<TokenKind, string> = {
  plain: "text-stone-300",
  comment: "text-stone-500 italic",
  string: "text-[#a3c98c]",
  number: "text-[#ffb27a]",
  keyword: "text-[#ff8a5c]",
  type: "text-[#f0cf94]",
  function: "text-[#8ec7e8]",
  macro: "text-[#e7a2c6]",
};
