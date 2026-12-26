import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CalcDisplay, type CalcResult } from "./components/CalcDisplay";
import { EnginePanel } from "./components/EnginePanel";
import { HistoryList, type HistoryEntry } from "./components/HistoryList";
import { Keypad } from "./components/Keypad";
import { loadEngine, type EngineStats, type RustEngine } from "./engine/rustEngine";
import { ALL_KEYS, EXAMPLES, KEYBOARD_MAP, PAD_KEYS, SCI_KEYS, type CalcKey } from "./lib/keys";
import { copyText } from "./lib/clipboard";
import { cn } from "./utils/cn";

const MODES = [
  { id: "basic", label: "basic" },
  { id: "scientific", label: "scientific" },
] as const;

/** Multi-character tokens that backspace should swallow in one go. */
const BACKSPACE_TOKENS = [
  "sqrt(",
  "sin(",
  "cos(",
  "tan(",
  "ln(",
  "log(",
  " mod ",
  "ans",
  "√(",
  "^2",
];

const EMPTY_STATS: EngineStats = { calls: 0, lastMicros: 0, totalMicros: 0 };

const isBinaryOperator = (text: string) => ["+", "−", "×", "÷", "^"].includes(text);

function unclosedParens(text: string): number {
  let depth = 0;
  for (const char of text) {
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
  }
  return depth;
}

function isNegatedWrapper(text: string): boolean {
  if (!text.startsWith("−(") || !text.endsWith(")")) return false;
  let depth = 0;
  for (let index = 1; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    else if (text[index] === ")") {
      depth -= 1;
      if (depth === 0) return index === text.length - 1;
    }
  }
  return false;
}

function deleteLastToken(text: string): string {
  for (const token of BACKSPACE_TOKENS) {
    if (text.endsWith(token)) return text.slice(0, -token.length);
  }
  return text.slice(0, -1);
}

/**
 * Turn "the key the user pressed" into "the next expression".
 *
 * `base` is the expression the new character attaches to: normally the current
 * one, but right after `=` it is either empty (a fresh calculation) or the
 * previous answer (when the user continues with an operator).
 */
function nextExpression(base: string, text: string): string {
  const trimmed = base.replace(/\s+$/, "");
  const last = trimmed.slice(-1);

  if (text === " mod ") {
    if (base === "" || last === "(" || isBinaryOperator(last)) return base;
    return `${trimmed} mod `;
  }

  if (isBinaryOperator(text)) {
    if (base === "") return text === "−" ? "−" : base;
    if (last === "(") return text === "−" ? `${base}−` : base;
    if (isBinaryOperator(last)) return `${trimmed.slice(0, -1)}${text}`;
    return `${base}${text}`;
  }

  if (text === "%" || text === "!") {
    if (base === "" || last === "(" || isBinaryOperator(last)) return base;
    return `${base}${text}`;
  }

  if (text === ".") {
    const tail = /[0-9.]*$/.exec(base)?.[0] ?? "";
    if (tail.includes(".")) return base;
    return tail === "" ? `${base}0.` : `${base}.`;
  }

  if (text === ")") {
    if (unclosedParens(base) <= 0) return base;
    if (last === "(" || isBinaryOperator(last)) return base;
    return `${base})`;
  }

  return `${base}${text}`;
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 py-px font-mono text-[10px] text-stone-400">
      {children}
    </kbd>
  );
}

export default function App() {
  const [engine, setEngine] = useState<RustEngine | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [expression, setExpression] = useState("");
  const [result, setResult] = useState<CalcResult | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [answer, setAnswer] = useState(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [scientific, setScientific] = useState(false);
  const [justEvaluated, setJustEvaluated] = useState(false);
  const [pressedId, setPressedId] = useState<string | null>(null);
  const [stats, setStats] = useState<EngineStats>(EMPTY_STATS);
  const [copied, setCopied] = useState(false);

  /**
   * The editing state also lives in refs. Key handlers read and write these
   * synchronously, so a burst of presses inside one task (fast typing, key
   * repeat, programmatic clicks) is applied in order instead of every handler
   * seeing the same stale render snapshot.
   */
  const expressionRef = useRef("");
  const resultRef = useRef<CalcResult | null>(null);
  const answerRef = useRef(0);
  const justEvaluatedRef = useRef(false);

  const nextEntryId = useRef(1);
  const keyTimer = useRef<number | null>(null);
  const copyTimer = useRef<number | null>(null);

  const writeExpression = useCallback((value: string) => {
    expressionRef.current = value;
    setExpression(value);
  }, []);

  const writeResult = useCallback((value: CalcResult | null) => {
    resultRef.current = value;
    setResult(value);
  }, []);

  const writeAnswer = useCallback((value: number) => {
    answerRef.current = value;
    setAnswer(value);
  }, []);

  const writeJustEvaluated = useCallback((value: boolean) => {
    justEvaluatedRef.current = value;
    setJustEvaluated(value);
  }, []);

  // ---- boot the Rust engine -------------------------------------------------
  useEffect(() => {
    let alive = true;
    loadEngine()
      .then((loaded) => {
        if (alive) setEngine(loaded);
      })
      .catch((error: unknown) => {
        if (alive) setEngineError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (keyTimer.current) window.clearTimeout(keyTimer.current);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  // ---- live preview while typing -------------------------------------------
  // A layout effect, so the preview is refreshed before the browser paints the
  // freshly typed character — no frame ever shows a stale answer.
  useLayoutEffect(() => {
    if (!engine || justEvaluated || expression.trim() === "") {
      setPreview(null);
      return;
    }
    const outcome = engine.evaluate(expression, answer);
    setStats({ ...engine.stats });
    setPreview(outcome.ok ? outcome.text : null);
  }, [answer, engine, expression, justEvaluated]);

  // ---- expression editing ---------------------------------------------------
  const insert = useCallback(
    (text: string) => {
      let base = expressionRef.current;
      if (justEvaluatedRef.current) {
        const previous = resultRef.current;
        const continuesResult =
          previous?.ok === true &&
          (isBinaryOperator(text) || text === "%" || text === "!" || text === " mod ");
        base = continuesResult && previous ? previous.text : "";
      }
      writeExpression(nextExpression(base, text));
      writeResult(null);
      writeJustEvaluated(false);
    },
    [writeExpression, writeJustEvaluated, writeResult],
  );

  const backspace = useCallback(() => {
    writeExpression(deleteLastToken(expressionRef.current));
    writeResult(null);
    writeJustEvaluated(false);
  }, [writeExpression, writeJustEvaluated, writeResult]);

  const negate = useCallback(() => {
    const current = expressionRef.current;
    if (current.trim() === "") writeExpression("−");
    else if (isNegatedWrapper(current)) writeExpression(current.slice(2, -1));
    else writeExpression(`−(${current})`);
    writeResult(null);
    writeJustEvaluated(false);
  }, [writeExpression, writeJustEvaluated, writeResult]);

  const clearAll = useCallback(() => {
    writeExpression("");
    writeResult(null);
    setPreview(null);
    writeJustEvaluated(false);
  }, [writeExpression, writeJustEvaluated, writeResult]);

  const loadExpression = useCallback(
    (value: string) => {
      writeExpression(value);
      writeResult(null);
      setPreview(null);
      writeJustEvaluated(false);
    },
    [writeExpression, writeJustEvaluated, writeResult],
  );

  // ---- evaluate in Rust -----------------------------------------------------
  const equals = useCallback(() => {
    const source = expressionRef.current.trim();
    if (!engine || source === "") return;

    const outcome = engine.evaluate(source, answerRef.current);
    setStats({ ...engine.stats });
    writeResult({ text: outcome.text, ok: outcome.ok });
    writeJustEvaluated(true);
    setPreview(null);

    if (outcome.ok) {
      const value = Number(outcome.text);
      if (Number.isFinite(value)) writeAnswer(value);
      const entry: HistoryEntry = {
        id: nextEntryId.current,
        expression: source,
        result: outcome.text,
      };
      nextEntryId.current += 1;
      setHistory((entries) => [entry, ...entries].slice(0, 32));
    }
  }, [engine, writeAnswer, writeJustEvaluated, writeResult]);

  // ---- key dispatch ---------------------------------------------------------
  const flash = useCallback((id: string) => {
    setPressedId(id);
    if (keyTimer.current) window.clearTimeout(keyTimer.current);
    keyTimer.current = window.setTimeout(() => setPressedId(null), 130);
  }, []);

  const runKey = useCallback(
    (key: CalcKey) => {
      switch (key.action) {
        case "equals":
          equals();
          break;
        case "clear":
          clearAll();
          break;
        case "backspace":
          backspace();
          break;
        case "negate":
          negate();
          break;
        default:
          if (key.insert) insert(key.insert);
      }
    },
    [backspace, clearAll, equals, insert, negate],
  );

  const handlePress = useCallback(
    (key: CalcKey) => {
      flash(key.id);
      runKey(key);
    },
    [flash, runKey],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const id = KEYBOARD_MAP[event.key];
      const key = id ? ALL_KEYS[id] : undefined;
      if (!key) return;
      event.preventDefault();
      flash(key.id);
      runKey(key);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [flash, runKey]);

  // ---- copy -----------------------------------------------------------------
  const handleCopy = useCallback(async () => {
    const current = resultRef.current;
    const text = current?.ok ? current.text : preview;
    if (!text) return;
    const success = await copyText(text);
    if (!success) return;
    setCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1500);
  }, [preview]);

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-iron-950">
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_-10%,rgba(255,116,64,0.15),transparent_55%)]" />
        <div className="absolute -left-44 top-[-12%] size-[540px] rounded-full bg-rust-600/25 blur-[140px]" />
        <div className="absolute -bottom-56 -right-32 size-[620px] rounded-full bg-[#7c2d12]/40 blur-[160px]" />
        <div className="absolute inset-0 opacity-[0.035] [background-image:linear-gradient(#fff_1px,transparent_1px),linear-gradient(90deg,#fff_1px,transparent_1px)] [background-size:54px_54px]" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-14 pt-8 sm:px-6 sm:pt-12">
        <header className="animate-rise mb-7 flex flex-col gap-6 sm:mb-9 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-rust-500/35 bg-rust-500/10 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.24em] text-rust-300">
              <span className="animate-flicker size-1.5 rounded-full bg-rust-400" />
              rust → wasm32
            </span>
            <h1 className="mt-4 text-[42px] font-semibold leading-none tracking-[-0.025em] text-orange-50 sm:text-[56px]">
              Ferric<span className="text-rust-500">.</span>
            </h1>
            <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-stone-400 sm:text-[15px]">
              A calculator that does its arithmetic in Rust. Lexing, precedence, functions and number
              formatting all happen inside a WebAssembly module compiled from{" "}
              <code className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[12.5px] text-rust-200">
                rust/calculator-core
              </code>{" "}
              — React only paints the keys.
            </p>
          </div>

          <dl className="flex shrink-0 flex-wrap gap-x-6 gap-y-1 font-mono text-[10.5px] leading-relaxed sm:text-[11px] lg:flex-col lg:items-end lg:gap-y-1.5">
            {[
              ["crate dependencies", "0"],
              ["arithmetic", "IEEE 754 f64"],
              ["formatting", "14 significant digits"],
            ].map(([label, value]) => (
              <div key={label} className="flex gap-2 lg:flex-col lg:gap-0 lg:text-right">
                <dt className="uppercase tracking-[0.16em] text-stone-500">{label}</dt>
                <dd className="text-stone-300">{value}</dd>
              </div>
            ))}
          </dl>
        </header>

        <main className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)] xl:gap-6">
          <div className="animate-rise mx-auto w-full max-w-[540px] space-y-5 [animation-delay:60ms]">
            <section
              aria-label="Calculator"
              className="rounded-[30px] border border-white/10 bg-[#17120f]/85 p-3 shadow-[0_40px_90px_-40px_rgba(0,0,0,0.95)] backdrop-blur-xl sm:p-4"
            >
              <CalcDisplay
                expression={expression}
                result={result}
                preview={preview}
                scientific={scientific}
                engineReady={engine !== null}
                engineFailed={engineError !== null}
                copied={copied}
                onCopy={handleCopy}
                onExample={loadExpression}
              />

              <div className="mb-2.5 mt-4 flex items-center justify-between gap-3 px-1">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.22em] text-stone-600">
                  keypad
                </span>
                <div
                  role="group"
                  aria-label="Keypad mode"
                  className="inline-flex rounded-full border border-white/10 bg-[#0f0c0a] p-0.5 font-mono text-[9.5px] uppercase tracking-[0.16em]"
                >
                  {MODES.map((mode) => {
                    const active = (mode.id === "scientific") === scientific;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setScientific(mode.id === "scientific")}
                        className={cn(
                          "rounded-full px-3 py-1.5 transition-colors",
                          active
                            ? "bg-rust-500/20 text-rust-200 shadow-[inset_0_0_0_1px_rgba(242,84,45,0.35)]"
                            : "text-stone-500 hover:text-stone-300",
                        )}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {scientific ? (
                <Keypad
                  keys={SCI_KEYS}
                  pressedId={pressedId}
                  onPress={handlePress}
                  className="mb-2 sm:mb-2.5"
                />
              ) : null}
              <Keypad keys={PAD_KEYS} pressedId={pressedId} onPress={handlePress} />

              <p className="mt-3.5 px-1 font-mono text-[10.5px] leading-relaxed text-stone-500">
                Your keyboard works too — <Kbd>Enter</Kbd> evaluates, <Kbd>Esc</Kbd> clears,{" "}
                <Kbd>⌫</Kbd> deletes, <Kbd>^</Kbd> raises a power. Angles are radians and{" "}
                <span className="text-stone-500">ans</span> holds the previous answer. Try{" "}
                {EXAMPLES.slice(0, 2).map((example, index) => (
                  <span key={example.expression}>
                    {index > 0 ? " or " : ""}
                    <button
                      type="button"
                      onClick={() => loadExpression(example.expression)}
                      title={example.note}
                      className="text-rust-300 underline decoration-rust-500/40 underline-offset-2 transition-colors hover:text-rust-200"
                    >
                      {example.label}
                    </button>
                  </span>
                ))}
                .
              </p>
            </section>

            <HistoryList
              entries={history}
              onPick={loadExpression}
              onClear={() => setHistory([])}
            />
          </div>

          <div className="animate-rise [animation-delay:120ms]">
            <EnginePanel engine={engine} error={engineError} stats={stats} />
          </div>
        </main>

        <footer className="mt-8 flex flex-col gap-2 border-t border-white/5 pt-5 font-mono text-[10.5px] leading-relaxed text-stone-500 sm:flex-row sm:items-center sm:justify-between">
          <span>ferric calc · calculator-core 1.2.0 · wasm32-unknown-unknown</span>
          <span>every digit above was computed by Rust running in this tab</span>
        </footer>
      </div>
    </div>
  );
}
