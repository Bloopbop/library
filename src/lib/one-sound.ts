let quieten: (() => void) | undefined;

/** Only one thing plays at a time: whatever starts to calls this, and what was playing is told to stop. */
export function oneSound(stop: () => void): void {
  const before = quieten;
  quieten = stop;
  if (before !== stop) before?.();
}
