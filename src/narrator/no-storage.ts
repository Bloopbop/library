// Imported first by the worker, before any speech code. The worker shares its
// address with the app, whose database holds the GitHub token and whose cache
// holds its code, so the speech code, which is other people's, runs where
// neither can be opened. src/sw.js keeps it off the network too.
for (const name of ['indexedDB', 'caches', 'cookieStore']) {
  for (let at: object | null = self; at; at = Object.getPrototypeOf(at)) Reflect.deleteProperty(at, name);
  if (name in self) throw new Error("The narrator can't run here: storage is still open to it.");
}
