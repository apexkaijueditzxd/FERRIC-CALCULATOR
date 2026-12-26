export type KeyVariant = "digit" | "operator" | "function" | "utility" | "equals" | "constant";
export type KeyAction = "insert" | "equals" | "clear" | "backspace" | "negate";

export interface CalcKey {
  id: string;
  label: string;
  variant: KeyVariant;
  action: KeyAction;
  /** Text pushed into the expression (pretty symbols are normalised by Rust). */
  insert?: string;
  /** Physical keyboard key shown in the tooltip. */
  hint?: string;
}

const digit = (d: string): CalcKey => ({
  id: `num-${d}`,
  label: d,
  variant: "digit",
  action: "insert",
  insert: d,
  hint: d,
});

export const PAD_KEYS: CalcKey[] = [
  { id: "clear", label: "C", variant: "utility", action: "clear", hint: "Esc" },
  { id: "backspace", label: "⌫", variant: "utility", action: "backspace", hint: "Backspace" },
  { id: "lparen", label: "(", variant: "function", action: "insert", insert: "(", hint: "(" },
  { id: "rparen", label: ")", variant: "function", action: "insert", insert: ")", hint: ")" },

  digit("7"),
  digit("8"),
  digit("9"),
  { id: "divide", label: "÷", variant: "operator", action: "insert", insert: "÷", hint: "/" },

  digit("4"),
  digit("5"),
  digit("6"),
  { id: "multiply", label: "×", variant: "operator", action: "insert", insert: "×", hint: "*" },

  digit("1"),
  digit("2"),
  digit("3"),
  { id: "minus", label: "−", variant: "operator", action: "insert", insert: "−", hint: "-" },

  { id: "negate", label: "±", variant: "function", action: "negate" },
  digit("0"),
  { id: "decimal", label: ".", variant: "digit", action: "insert", insert: ".", hint: "." },
  { id: "plus", label: "+", variant: "operator", action: "insert", insert: "+", hint: "+" },

  { id: "ans", label: "ans", variant: "constant", action: "insert", insert: "ans" },
  { id: "power", label: "xʸ", variant: "operator", action: "insert", insert: "^", hint: "^" },
  { id: "percent", label: "%", variant: "operator", action: "insert", insert: "%", hint: "%" },
  { id: "equals", label: "=", variant: "equals", action: "equals", hint: "Enter" },
];

export const SCI_KEYS: CalcKey[] = [
  { id: "sin", label: "sin", variant: "function", action: "insert", insert: "sin(" },
  { id: "cos", label: "cos", variant: "function", action: "insert", insert: "cos(" },
  { id: "tan", label: "tan", variant: "function", action: "insert", insert: "tan(" },
  { id: "pi", label: "π", variant: "constant", action: "insert", insert: "π", hint: "p" },

  { id: "ln", label: "ln", variant: "function", action: "insert", insert: "ln(" },
  { id: "log", label: "log", variant: "function", action: "insert", insert: "log(" },
  { id: "sqrt", label: "√", variant: "function", action: "insert", insert: "√(" },
  { id: "euler", label: "e", variant: "constant", action: "insert", insert: "e" },

  { id: "square", label: "x²", variant: "function", action: "insert", insert: "^2" },
  { id: "factorial", label: "n!", variant: "function", action: "insert", insert: "!", hint: "!" },
  { id: "inverse", label: "1⁄x", variant: "function", action: "insert", insert: "1/(" },
  { id: "modulo", label: "mod", variant: "operator", action: "insert", insert: " mod " },
];

export const ALL_KEYS: Record<string, CalcKey> = Object.fromEntries(
  [...PAD_KEYS, ...SCI_KEYS].map((key) => [key.id, key]),
);

/** Physical keyboard key → on-screen key id. */
export const KEYBOARD_MAP: Record<string, string> = {
  "0": "num-0",
  "1": "num-1",
  "2": "num-2",
  "3": "num-3",
  "4": "num-4",
  "5": "num-5",
  "6": "num-6",
  "7": "num-7",
  "8": "num-8",
  "9": "num-9",
  ".": "decimal",
  ",": "decimal",
  "+": "plus",
  "-": "minus",
  "*": "multiply",
  x: "multiply",
  X: "multiply",
  "/": "divide",
  "^": "power",
  "%": "percent",
  "!": "factorial",
  "(": "lparen",
  ")": "rparen",
  p: "pi",
  P: "pi",
  Enter: "equals",
  "=": "equals",
  Backspace: "backspace",
  Escape: "clear",
  Delete: "clear",
};

/** Examples offered when the display is empty. */
export const EXAMPLES: { label: string; expression: string; note: string }[] = [
  { label: "2^10", expression: "2^10", note: "powers are right associative" },
  { label: "√(144)", expression: "√(144)", note: "the √ glyph is normalised in Rust" },
  { label: "sin(π/2)", expression: "sin(π/2)", note: "radians, f64 precision" },
  { label: "170!", expression: "170!", note: "the largest factorial in a 64-bit float" },
  { label: "0.1+0.2", expression: "0.1+0.2", note: "float noise hidden by the formatter" },
  { label: "5 mod 3", expression: "5 mod 3", note: "modulo, with `%` as percent" },
];
