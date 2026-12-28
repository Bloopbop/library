Object.assign(self, { postMessage: (globalThis as unknown as { kept: typeof self.postMessage }).kept });
export {};
