// pdf.js comes as a page's half and a worker's half. When the worker's half finds
// itself in a worker, it takes over that worker's messages. Here both halves run in
// one worker, which has messages of its own: they are out of its sight while it loads.
Object.assign(globalThis, { kept: self.postMessage });
Object.assign(self, { postMessage: undefined });
