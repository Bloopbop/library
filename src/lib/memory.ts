type Kind = typeof WebAssembly.Memory;

/** The least worth trying, in pages of 64 KB: 1 GB. The narrator uses under a quarter of that, and writing down a clip under half. */
const LEAST = 16_384;

/**
 * ONNX Runtime asks the browser to put by all the memory it might ever use, 4 GB,
 * which an iPad may refuse. This asks again for half, until it's given some.
 */
export function modest(Memory: Kind): Kind {
  return new Proxy(Memory, {
    construct(target, [asked]: [WebAssembly.MemoryDescriptor]) {
      for (let maximum = asked.maximum; ; maximum = maximum && maximum / 2) {
        try {
          return new target({ ...asked, maximum });
        } catch (error) {
          if (!maximum || maximum / 2 < LEAST) throw error;
        }
      }
    },
  });
}
