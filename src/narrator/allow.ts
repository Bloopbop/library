/**
 * A phone or tablet lets sound start only from a tap. Safari holds to that for
 * each player, and the narrator starts some time after its tap: once the book has
 * come from the vault, or its chapter has been read. So a player is started, empty,
 * in the tap itself, and kept for when there is something to play.
 */
let allowed: HTMLAudioElement | undefined;

/** Call it from the tap that asks for the narrator. */
export function allowSound(): void {
  if (allowed) return;
  allowed = new Audio();
  allowed.play().catch(() => {}); // Ends when it's given something to play.
}

export function allowedPlayer(): HTMLAudioElement {
  const player = allowed ?? new Audio();
  allowed = undefined;
  return player;
}
