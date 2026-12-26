import { cn } from "../utils/cn";
import { TrashIcon } from "./icons";

export interface HistoryEntry {
  id: number;
  expression: string;
  result: string;
}

interface HistoryListProps {
  entries: HistoryEntry[];
  onPick: (expression: string) => void;
  onClear: () => void;
}

export function HistoryList({ entries, onPick, onClear }: HistoryListProps) {
  return (
    <section
      aria-label="Session history"
      className="rounded-3xl border border-white/10 bg-[#14100d]/75 p-4 backdrop-blur-xl sm:p-5"
    >
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.22em] text-stone-400">
            session tape
          </h2>
          <span className="font-mono text-[10px] text-stone-600">
            {entries.length} {entries.length === 1 ? "entry" : "entries"}
          </span>
        </div>
        <button
          type="button"
          onClick={onClear}
          disabled={entries.length === 0}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.16em] transition-colors",
            entries.length > 0
              ? "border-white/10 bg-white/[0.03] text-stone-400 hover:border-rose-400/40 hover:text-rose-200"
              : "cursor-not-allowed border-white/5 text-stone-700",
          )}
        >
          <TrashIcon className="size-3.5" />
          clear
        </button>
      </header>

      {entries.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center font-mono text-[12px] leading-relaxed text-stone-500">
          Nothing on the tape yet.
          <br />
          Evaluate something with <span className="text-stone-400">=</span> and it shows up here.
        </p>
      ) : (
        <ul className="scroll-thin mt-3 max-h-[268px] space-y-0.5 overflow-y-auto pr-1">
          {entries.map((entry, index) => (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => onPick(entry.expression)}
                title="Load this expression back into the display"
                className="group flex w-full items-baseline gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[0.045]"
              >
                <span className="w-4 shrink-0 font-mono text-[10px] leading-5 text-stone-600">
                  {entries.length - index}
                </span>
                <span className="min-w-0 flex-1 break-all font-mono text-[12.5px] leading-5 text-stone-400 transition-colors group-hover:text-stone-200">
                  {entry.expression}
                </span>
                <span className="shrink-0 font-mono text-[12.5px] leading-5 text-rust-300">
                  = {entry.result}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
