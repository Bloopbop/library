// Imported first by a worker that runs other people's code: the narrator's, and
// Mozilla's for PDFs. A worker shares its address with the app, whose database
// holds the GitHub token and whose cache holds its code, so such code runs where
// neither can be opened. src/sw.js keeps it off the network too.
for (const name of ['indexedDB', 'caches', 'cookieStore']) {
  for (let at: object | null = self; at; at = Object.getPrototypeOf(at)) Reflect.deleteProperty(at, name);
  if (name in self) throw new Error("This can't run here: the app's storage is still open to it.");
}
