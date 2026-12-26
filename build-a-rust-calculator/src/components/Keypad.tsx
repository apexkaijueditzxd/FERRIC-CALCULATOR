import type { CalcKey, KeyVariant } from "../lib/keys";
import { cn } from "../utils/cn";

interface KeypadProps {
  keys: CalcKey[];
  pressedId: string | null;
  onPress: (key: CalcKey) => void;
  className?: string;
}

const BASE =
  "relative flex h-12 select-none items-center justify-center rounded-xl border font-mono leading-none transition-[transform,background-color,border-color,box-shadow,color] duration-100 active:scale-[0.955] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rust-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#14100d] sm:h-[54px]";

const VARIANTS: Record<KeyVariant, string> = {
  digit:
    "border-white/5 bg-gradient-to-b from-[#2b2119] to-[#1a1411] text-[19px] text-orange-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_8px_16px_-12px_rgba(0,0,0,0.95)] hover:border-white/10 hover:from-[#352a20] hover:to-[#211a15]",
  operator:
    "border-rust-500/25 bg-gradient-to-b from-[#37221a] to-[#1f1613] text-[20px] text-rust-300 hover:border-rust-400/50 hover:from-[#452a1f] hover:text-rust-200",
  function:
    "border-white/5 bg-[#1a1512] text-[15px] text-stone-400 hover:border-white/10 hover:bg-[#241c17] hover:text-stone-100",
  constant:
    "border-amber-400/15 bg-[#1e1813] text-[16px] text-amber-200/90 hover:border-amber-300/30 hover:bg-[#2a2118] hover:text-amber-100",
  utility:
    "border-white/5 bg-[#181310] text-[15px] text-stone-400 hover:border-white/10 hover:bg-[#221a16] hover:text-rose-200",
  equals:
    "border-rust-400/50 bg-gradient-to-b from-rust-400 to-rust-600 text-[21px] font-semibold text-white shadow-[0_14px_30px_-14px_rgba(242,84,45,0.95),inset_0_1px_0_rgba(255,255,255,0.35)] hover:from-rust-300 hover:to-rust-500",
};

const ARIA: Record<string, string> = {
  clear: "Clear everything",
  backspace: "Delete last character",
  negate: "Toggle sign",
  equals: "Evaluate expression",
  lparen: "Open parenthesis",
  rparen: "Close parenthesis",
  multiply: "Multiply",
  divide: "Divide",
  minus: "Subtract",
  plus: "Add",
  power: "Raise to a power",
  decimal: "Decimal point",
  ans: "Previous answer",
  percent: "Percent",
  sqrt: "Square root",
  pi: "Pi",
  euler: "Euler's number",
  inverse: "Reciprocal",
  square: "Squared",
  factorial: "Factorial",
  modulo: "Modulo",
};

export function Keypad({ keys, pressedId, onPress, className }: KeypadProps) {
  return (
    <div className={cn("grid grid-cols-4 gap-2 sm:gap-2.5", className)}>
      {keys.map((key) => {
        const pressed = pressedId === key.id;
        return (
          <button
            key={key.id}
            type="button"
            title={key.hint ? `${key.label} — keyboard: ${key.hint}` : key.label}
            aria-label={ARIA[key.id] ?? key.label}
            onClick={() => onPress(key)}
            className={cn(
              BASE,
              VARIANTS[key.variant],
              pressed && "brightness-125 ring-2 ring-rust-400/70",
            )}
          >
            {key.label}
          </button>
        );
      })}
    </div>
  );
}
