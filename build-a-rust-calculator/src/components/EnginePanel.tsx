import { useState } from "react";
import { ENGINE_BUILD } from "../engine/generated/wasmModule";
import type { EngineStats, RustEngine } from "../engine/rustEngine";
import { copyText } from "../lib/clipboard";
import { cn } from "../utils/cn";
import { BoltIcon, BracesIcon, CheckIcon, CopyIcon } from "./icons";
import { SourceViewer } from "./SourceViewer";

interface EnginePanelProps {
  engine: RustEngine | null;
  error: string | null;
  stats: EngineStats;
}

const CARD = "rounded-3xl border border-white/10 bg-[#14100d]/75 p-4 backdrop-blur-xl sm:p-5";
const HEADING = "font-mono text-[11px] uppercase tracking-[0.22em] text-stone-400";

const EXPORTS = ["memory", "alloc", "dealloc", "evaluate", "status"];
const REBUILD = [
  "rustup target add wasm32-unknown-unknown",
  "bash rust/build-wasm.sh",
  "cargo test --manifest-path rust/calculator-core/Cargo.toml",
].join("\n");

function Fact({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2",
        wide && "col-span-2",
      )}
    >
      <dt className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-stone-500">{label}</dt>
      <dd className="mt-1 break-words font-mono text-[12px] leading-snug text-stone-200">{value}</dd>
    </div>
  );
}

function formatLatest(stats: EngineStats): string {
  if (stats.calls === 0) return "—";
  if (stats.lastMicros < 1) return "< 1 µs";
  return `${stats.lastMicros.toFixed(1)} µs`;
}

export function EnginePanel({ engine, error, stats }: EnginePanelProps) {
  const [copied, setCopied] = useState(false);
  const ready = engine !== null;
  const built = `${ENGINE_BUILD.builtAt.slice(0, 10)} ${ENGINE_BUILD.builtAt.slice(11, 16)} UTC`;

  const handleCopyCommand = async () => {
    const ok = await copyText(REBUILD);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    }
  };

  return (
    <aside className="space-y-5">
      <section className={CARD} aria-label="WebAssembly runtime">
        <header className="flex items-center justify-between gap-3">
          <h2 className={HEADING}>runtime</h2>
          <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-stone-400">
            <span
              className={cn(
                "size-2 rounded-full",
                ready
                  ? "bg-emerald-400 shadow-[0_0_10px_2px_rgba(52,211,153,0.45)]"
                  : error
                    ? "bg-rose-400"
                    : "animate-flicker bg-amber-400",
              )}
            />
            {ready ? "engine live" : error ? "engine failed" : "instantiating"}
          </span>
        </header>

        {error ? (
          <p className="mt-4 rounded-xl border border-rose-400/25 bg-rose-500/[0.08] px-3 py-2 font-mono text-[11.5px] leading-relaxed text-rose-200">
            The wasm module could not start: {error}
          </p>
        ) : null}

        <dl className="mt-4 grid grid-cols-2 gap-2">
          <Fact label="crate" value={ENGINE_BUILD.crate} />
          <Fact label="wasm binary" value={`${(ENGINE_BUILD.bytes / 1024).toFixed(1)} KB`} />
          <Fact label="target" value={ENGINE_BUILD.target} />
          <Fact label="rustc" value={ENGINE_BUILD.rustc} />
          <Fact label="built" value={built} />
          <Fact
            label="wasm memory"
            value={
              engine
                ? `${engine.memoryPages} pages · ${(engine.memoryPages * 64).toLocaleString("en-US")} KiB`
                : "—"
            }
          />
          <Fact label="evals this session" value={String(stats.calls)} />
          <Fact label="last eval" value={formatLatest(stats)} />
          <Fact label="profile" value={ENGINE_BUILD.profile} wide />
        </dl>

        <div className="mt-4">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-stone-500">
            wasm exports
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {EXPORTS.map((name) => (
              <span
                key={name}
                className="rounded-md border border-white/5 bg-white/[0.03] px-1.5 py-1 font-mono text-[10.5px] text-stone-400"
              >
                {name}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-white/5 bg-[#0a0807] p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.18em] text-stone-500">
              <BoltIcon className="size-3 text-rust-400" />
              rebuild from source
            </span>
            <button
              type="button"
              onClick={handleCopyCommand}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-1.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:border-rust-400/40 hover:text-rust-200"
            >
              {copied ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
              {copied ? "copied" : "copy"}
            </button>
          </div>
          <pre className="scroll-thin mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed text-stone-300">
            {REBUILD.split("\n").map((line) => (
              <div key={line}>
                <span className="mr-2 text-rust-500">$</span>
                {line}
              </div>
            ))}
          </pre>
        </div>
      </section>

      <section className={CARD} aria-label="Engine source code">
        <header className="flex items-center justify-between gap-3">
          <h2 className={cn(HEADING, "inline-flex items-center gap-1.5")}>
            <BracesIcon className="size-3.5 text-rust-400" />
            source
          </h2>
          <span className="font-mono text-[10px] text-stone-500">what was compiled</span>
        </header>
        <SourceViewer />
      </section>
    </aside>
  );
}
