const MIN_OVERLAP = 5;
const TAIL = 80;
const MAX_STREAMS = 12;

const endsWith = (list, end, part) => {
  const size = Math.min(end, part.length);
  for (let i = 1; i <= size; i++) if (list[end - i] !== part[part.length - i]) return false;
  return size;
};

export function newRounds(tail, seen) {
  const need = Math.min(MIN_OVERLAP, tail.length);
  if (need === 0) return null;
  for (let added = 0; seen.length - added >= need; added++) {
    if (endsWith(seen, seen.length - added, tail) >= need) return seen.slice(seen.length - added);
  }
  for (let behind = 1; behind <= 10 && tail.length - behind >= need; behind++) {
    if (endsWith(tail, tail.length - behind, seen) >= need) return [];
  }
  return null;
}

// Each game room has its own rounds, and a page reload can land in another room,
// so rounds are kept in separate streams and never joined by guesswork.
export function mergeSnapshot(streams, newestFirst, { at, newId }) {
  const seen = [...newestFirst].reverse();
  const ordered = [...streams].sort((a, b) => b.at - a.at);
  for (const stream of ordered) {
    const added = newRounds(stream.tail, seen);
    if (!added) continue;
    const updated = {
      ...stream,
      at,
      next: stream.next + added.length,
      tail: [...stream.tail, ...added].slice(-TAIL)
    };
    return {
      streams: [updated, ...ordered.filter((s) => s !== stream)],
      streamId: stream.id,
      firstIndex: stream.next,
      added,
      live: added.length === 1 && at - stream.at < 180_000
    };
  }
  const stream = { id: newId(), at, next: seen.length, tail: seen.slice(-TAIL) };
  return {
    streams: [stream, ...ordered].slice(0, MAX_STREAMS),
    streamId: stream.id,
    firstIndex: 0,
    added: seen,
    live: false
  };
}
