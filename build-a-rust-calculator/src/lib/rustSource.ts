import cargoToml from "../../rust/calculator-core/Cargo.toml?raw";
import buildScript from "../../rust/build-wasm.sh?raw";
import libRs from "../../rust/calculator-core/src/lib.rs?raw";

export interface SourceFile {
  id: string;
  path: string;
  language: "rust" | "toml" | "bash";
  code: string;
  note: string;
}

/**
 * These are not copies — the strings below are read from the actual files that
 * Cargo compiled, so what the panel shows is what produced the wasm binary.
 */
export const RUST_SOURCES: SourceFile[] = [
  {
    id: "lib.rs",
    path: "rust/calculator-core/src/lib.rs",
    language: "rust",
    code: libRs,
    note: "the engine: lexer, recursive-descent parser, evaluator, formatter and the C ABI",
  },
  {
    id: "Cargo.toml",
    path: "rust/calculator-core/Cargo.toml",
    language: "toml",
    code: cargoToml,
    note: "cdylib crate, zero dependencies, size-optimised release profile",
  },
  {
    id: "build-wasm.sh",
    path: "rust/build-wasm.sh",
    language: "bash",
    code: buildScript,
    note: "compiles the crate for wasm32-unknown-unknown and embeds the binary",
  },
];
