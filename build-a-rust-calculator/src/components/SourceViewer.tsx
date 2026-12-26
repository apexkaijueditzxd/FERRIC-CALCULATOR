import { useMemo, useState } from "react";
import { TOKEN_CLASS, tokenizeRust } from "../lib/highlight";
import { RUST_SOURCES, type SourceFile } from "../lib/rustSource";
import { cn } from "../utils/cn";

interface SourceViewerProps {
  files?: SourceFile[];
}

export function SourceViewer({ files = RUST_SOURCES }: SourceViewerProps) {
  const [activeId, setActiveId] = useState(files[0].id);
  const file = files.find((candidate) => candidate.id === activeId) ?? files[0];

  const code = useMemo(() => file.code.replace(/\n+$/, ""), [file]);
  const tokens = useMemo(() => tokenizeRust(code), [code]);
  const lineCount = useMemo(() => code.split("\n").length, [code]);

  return (
    <div>
      <div
        role="tablist"
        aria-label="Rust source files"
        className="mt-4 flex flex-wrap gap-1 rounded-xl border border-white/5 bg-white/[0.02] p-1"
      >
        {files.map((candidate) => (
          <button
            key={candidate.id}
            type="button"
            role="tab"
            aria-selected={candidate.id === file.id}
            onClick={() => setActiveId(candidate.id)}
            className={cn(
              "rounded-lg px-2.5 py-1.5 font-mono text-[11px] transition-colors",
              candidate.id === file.id
                ? "bg-rust-500/15 text-rust-200 shadow-[inset_0_0_0_1px_rgba(242,84,45,0.3)]"
                : "text-stone-500 hover:bg-white/[0.04] hover:text-stone-300",
            )}
          >
            {candidate.id}
          </button>
        ))}
      </div>

      <p className="mt-3 font-mono text-[10.5px] leading-relaxed text-stone-500">
        <span className="text-stone-400">{file.path}</span> — {file.note}
      </p>

      <div className="scroll-thin mt-2 max-h-[440px] overflow-auto rounded-xl border border-white/5 bg-[#0a0807]">
        <div className="flex min-w-max font-mono text-[11.5px] leading-[1.7]">
          <div
            aria-hidden
            className="sticky left-0 z-10 select-none border-r border-white/5 bg-[#0a0807] px-2.5 py-3 text-right text-stone-600"
          >
            {Array.from({ length: lineCount }, (_, index) => (
              <div key={index}>{index + 1}</div>
            ))}
          </div>
          <pre className="px-3 py-3">
            <code>
              {tokens.map((token, index) => (
                <span key={index} className={TOKEN_CLASS[token.kind]}>
                  {token.text}
                </span>
              ))}
            </code>
          </pre>
        </div>
      </div>
    </div>
  );
}
