import { ENGINE_BUILD, ENGINE_WASM_BASE64 } from "./generated/wasmModule";

/**
 * Thin TypeScript bridge to the real Rust engine (rust/calculator-core).
 *
 * The .wasm bytes below are produced by `cargo build --release --target
 * wasm32-unknown-unknown` and embedded as base64, so the app ships as a single
 * self-contained file. We use the raw wasm ABI (no wasm-bindgen): the engine
 * exports `alloc`, `dealloc`, `evaluate`, `status` and its linear `memory`.
 */

export interface EvalResult {
  ok: boolean;
  text: string;
  status: number;
  micros: number;
}

export interface EngineStats {
  calls: number;
  lastMicros: number;
  totalMicros: number;
}

interface EngineExports {
  memory: WebAssembly.Memory;
  alloc(len: number): number;
  dealloc(ptr: number, len: number): void;
  evaluate(
    inPtr: number,
    inLen: number,
    outPtr: number,
    outCap: number,
    ans: number,
  ): number;
  status(): number;
}

const OUTPUT_CAPACITY = 512;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export class RustEngine {
  readonly build = ENGINE_BUILD;
  readonly stats: EngineStats = { calls: 0, lastMicros: 0, totalMicros: 0 };

  private constructor(
    private readonly wasm: EngineExports,
    readonly byteLength: number,
  ) {}

  static async load(): Promise<RustEngine> {
    const bytes = decodeBase64(ENGINE_WASM_BASE64);
    const module = await WebAssembly.compile(bytes as unknown as BufferSource);
    const instance = await WebAssembly.instantiate(module, {});
    return new RustEngine(instance.exports as unknown as EngineExports, bytes.byteLength);
  }

  get memoryPages(): number {
    return this.wasm.memory.buffer.byteLength / 65536;
  }

  /** Evaluate an expression in Rust. Never throws for bad maths — errors come back as text. */
  evaluate(expression: string, ans = 0): EvalResult {
    const input = encoder.encode(expression);
    const inPtr = this.wasm.alloc(Math.max(input.length, 1));
    const outPtr = this.wasm.alloc(OUTPUT_CAPACITY);
    if (!inPtr || !outPtr) {
      throw new Error("the wasm heap refused an allocation");
    }

    new Uint8Array(this.wasm.memory.buffer, inPtr, input.length).set(input);

    const started = performance.now();
    const written = this.wasm.evaluate(
      inPtr,
      input.length,
      outPtr,
      OUTPUT_CAPACITY,
      ans,
    );
    const status = this.wasm.status();
    const micros = (performance.now() - started) * 1000;

    // Read the answer out before handing the buffer back to the Rust allocator.
    const text = decoder.decode(
      new Uint8Array(this.wasm.memory.buffer, outPtr, Math.min(written, OUTPUT_CAPACITY)),
    );

    this.wasm.dealloc(inPtr, Math.max(input.length, 1));
    this.wasm.dealloc(outPtr, OUTPUT_CAPACITY);

    this.stats.calls += 1;
    this.stats.lastMicros = micros;
    this.stats.totalMicros += micros;

    return { ok: status === 0, text, status, micros };
  }
}

let pending: Promise<RustEngine> | null = null;

/** Instantiate the wasm module once and reuse it for the whole session. */
export function loadEngine(): Promise<RustEngine> {
  if (!pending) {
    pending = RustEngine.load();
  }
  return pending;
}
