const MINUTE = 60_000;
export const QUIET = 3 * MINUTE;

// When to bring the game back: soon after the game says it was disconnected, later when it just went silent,
// and less and less often while reloading does not help.
export function nextReloadAt({ lastRoundAt, disconnectedAt, reloads, game }) {
  const slower = Math.min(2 ** reloads.count, 6);
  const since = Math.max(lastRoundAt ?? 0, disconnectedAt ?? 0, reloads.at ?? 0, game.openedAt);
  return since + (disconnectedAt ? 1 : 5) * slower * MINUTE;
}

export const isQuiet = ({ lastRoundAt, game }, now) => now - Math.max(lastRoundAt ?? 0, game.openedAt) > QUIET;
