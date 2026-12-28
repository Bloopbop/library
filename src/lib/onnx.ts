import * as ort from 'onnxruntime-web/wasm';
import glue from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { modest } from './memory';

/** ONNX Runtime, which runs the narrator's model and the one that writes down speech. Only for a worker of their own. */
export function runtime(): typeof ort {
  WebAssembly.Memory = modest(WebAssembly.Memory);
  // More than four rarely helps, and leaves nothing for the rest of the phone.
  ort.env.wasm.numThreads = Math.max(1, Math.min(4, navigator.hardwareConcurrency));
  ort.env.wasm.wasmPaths = { mjs: new URL(glue, location.href).href, wasm: new URL(wasm, location.href).href };
  return ort;
}
