import type { ReactNode } from "react";
import { EXAMPLES } from "../lib/keys";
import { cn } from "../utils/cn";
import { CheckIcon, CopyIcon } from "./icons";

export interface CalcResult {
  text: string;
  ok: boolean;
}

interface CalcDisplayProps {
  expression: string;
  result: CalcResult | null;
  preview: string | null;
  scientific: boolean;
  engineReady: boolean;
  engineFailed: boolean;
  copied: boolean;
  onCopy: () => void;
  onExample: (expression: string) => void;
}

function Chip({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "ember" }) {
  return (
    <span
      className={cn(
        "rounded-full border px-2 py-[3px] font-mono text-[10px] uppercase leading-none tracking-[0.18em]",
        tone === "ember"
          ? "border-rust-500/35 bg-rust-500/10 text-rust-300"
          : "border-white/8 bg-white/[0.03] text-stone-500",
      )}
    >
      {children}
    </span>
  );
}

export function CalcDisplay({
  expression,
  result,
  preview,
  scientific,
  engineReady,
  engineFailed,
  copied,
  onCopy,
  onExample,
}: CalcDisplayProps) {
  const empty = expression.trim() === "";
  const copyable = result?.ok ? result.text : preview;

  return (
    <section
      aria-label="Calculator display"
      className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0a0807] px-4 pb-4 pt-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),inset_0_28px_60px_-40px_rgba(255,116,64,0.55)] sm:px-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip tone={engineFailed ? "muted" : "ember"}>
            {engineFailed ? "engine offline" : engineReady ? "rust · wasm" : "loading engine"}
          </Chip>
          <Chip>rad</Chip>
          <Chip>f64</Chip>
          <Chip>{scientific ? "sci" : "basic"}</Chip>
        </div>

        <button
          type="button"
          onClick={onCopy}
          disabled={!copyable}
          title={copyable ? "Copy the current value" : "Nothing to copy yet"}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.16em] transition-colors",
            copyable
              ? "border-white/10 bg-white/[0.04] text-stone-400 hover:border-rust-400/40 hover:text-rust-200"
              : "cursor-not-allowed border-white/5 bg-transparent text-stone-700",
          )}
        >
          {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
          {copied ? "copied" : "copy"}
        </button>
      </div>

      <div className="mt-6 flex min-h-[136px] flex-col justify-end gap-2 sm:min-h-[156px]">
        {empty ? (
          <div className="break-all text-right font-mono text-2xl leading-none text-stone-600 sm:text-[30px]">
            0
          </div>
        ) : (
          <div className="break-all text-right font-mono text-[19px] leading-snug text-orange-50/90 sm:text-[25px]">
            {expression}
          </div>
        )}

        {result ? (
          result.ok ? (
            <div
              key={result.text}
              className="text-glow animate-pop break-all text-right font-mono text-[36px] font-medium leading-none tracking-tight text-rust-300 sm:text-[48px]"
            >
              {result.text}
            </div>
          ) : (
            <div
              key={result.text}
              className="animate-pop flex items-start justify-end gap-2 rounded-xl border border-rose-400/25 bg-rose-500/[0.08] px-3 py-2 text-right"
            >
              <span className="mt-[3px] shrink-0 rounded-full bg-rose-400/80 px-1.5 py-px font-mono text-[9px] uppercase leading-[14px] tracking-[0.12em] text-rose-950">
                err
              </span>
              <span className="break-words font-mono text-[12.5px] leading-relaxed text-rose-200/90">
                {result.text}
              </span>
            </div>
          )
        ) : preview !== null ? (
          <div className="break-all text-right font-mono text-xl leading-none text-stone-400 sm:text-2xl">
            <span className="text-stone-600">= </span>
            {preview}
          </div>
        ) : empty ? (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.18em] text-stone-500">
              try
            </span>
            {EXAMPLES.map((example) => (
              <button
                key={example.expression}
                type="button"
                title={example.note}
                onClick={() => onExample(example.expression)}
                className="rounded-lg border border-white/8 bg-white/[0.03] px-2 py-1 font-mono text-[11px] text-stone-400 transition-colors hover:border-rust-400/40 hover:bg-rust-500/10 hover:text-rust-200"
              >
                {example.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
