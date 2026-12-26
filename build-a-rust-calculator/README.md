# Ferric — a calculator built on Rust

A calculator whose entire expression engine is written in Rust and compiled to
WebAssembly. React/Vite/Tailwind only draw the interface and forward keystrokes;
every digit on screen is produced by Rust code running in a wasm sandbox inside
the tab.

```
rust/calculator-core/       the engine (crate: calculator-core, edition 2021)
  Cargo.toml                cdylib, zero dependencies, size-optimised release profile
  src/lib.rs                lexer → recursive-descent parser → evaluator → formatter + C ABI
rust/build-wasm.sh          cargo build --target wasm32-unknown-unknown + embed as base64
src/engine/rustEngine.ts    TypeScript bridge to the raw wasm ABI
src/engine/generated/       generated wasm module (do not edit by hand)
src/components/             display, keypad, history tape, runtime/source panels
```

## Why it is really Rust

The UI imports the compiled artifact and calls its exported functions directly:

| export           | purpose                                                              |
| ---------------- | -------------------------------------------------------------------- |
| `memory`         | the wasm linear memory used for string I/O                           |
| `alloc`/`dealloc`| buffer management (`std::alloc::Layout`, no libc)                     |
| `evaluate`       | parse + evaluate a UTF-8 expression, write the answer or error text   |
| `status`         | 0 ok · 1 syntax error · 2 maths error · 3 bad encoding                |

No `wasm-bindgen`, no JavaScript maths, no external crates. Highlighting is done
by the same engine, and the Source panel in the app shows the exact file that was
compiled (imported at build time with `?raw`).

## What the engine understands

- Operators: `+ - * / ^` (`× ÷ −` are accepted too), unary minus, `mod`
- Postfix `!` (factorial) and `%` (percent) — `%` becomes modulo when an operand follows: `50%` = 0.5, `5 % 3` = 2
- Implicit multiplication: `2(3+4)`, `3pi`, `(1+2)(3+4)`
- Parentheses, `^` is right-associative and binds tighter than unary minus (`-2^2` = -4)
- Functions: `sqrt cbrt abs sin cos tan asin acos atan sinh cosh tanh asinh acosh atanh ln log2 log10 log(x[, base]) exp floor ceil round trunc sign fact root(x,n) pow(a,b) min max hypot`
- Constants: `pi π`, `e`, `tau τ`, `phi φ`, plus `ans` for the previous answer
- Pretty symbols entered by the keypad (`× ÷ − √ π ² ³`) are normalised in Rust
- Answers are formatted with 14 significant digits, so `0.1+0.2` prints `0.3`;
  huge/tiny magnitudes switch to scientific notation
- Errors are written in plain language with the offending character position,
  e.g. `missing a closing `)` after sqrt(…) (at character 10)`

## Rebuilding the wasm

```bash
rustup target add wasm32-unknown-unknown
bash rust/build-wasm.sh                                   # rebuild + re-embed the binary
cargo test --manifest-path rust/calculator-core/Cargo.toml # engine unit tests
npm run build                                             # single-file dist/index.html
```

## App features

- Basic + scientific keypads, live preview of the answer while typing
- Full keyboard support (`Enter` = equals, `Esc` = clear, `⌫` = delete, `^`, `!`, `p`)
- Session tape with click-to-reload, `ans` chaining, copy-to-clipboard
- Runtime panel: crate/rustc/target, wasm size, memory pages, eval count, timing
- Read-only source viewer for the actual Rust files, syntax highlighted
