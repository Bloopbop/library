// Imported first by the worker, before any voice code. This page shares its
// address with the app, whose database holds the GitHub token and whose cache
// holds its code, so the voices, which are other people's code, run where
// neither can be opened. public/voices/sw.js keeps them off the network too.
for (const name of ['indexedDB', 'caches', 'cookieStore']) {
  for (let at: object | null = self; at; at = Object.getPrototypeOf(at)) Reflect.deleteProperty(at, name);
  if (name in self) throw new Error("The voices can't run here: storage is still open to them.");
}
