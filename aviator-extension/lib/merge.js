const MIN_OVERLAP = 5;
const TAIL = 80;
const MAX_STREAMS = 12;

// How many items match when list[0..end] and part are lined up by their last item; 0 if any differs.
function overlap(list, end, part) {
  const size = Math.min(end, part.length);
  for (let i = 1; i <= size; i++) if (list[end - i] !== part[part.length - i]) return 0;
  return size;
}

// Both lists run oldest to newest. Returns the rounds missing from tail, or null if the lists do not meet.
export function newRounds(tail, seen) {
  for (let added = 0; seen.length - added >= MIN_OVERLAP; added++) {
    if (overlap(seen, seen.length - added, tail) >= MIN_OVERLAP) return seen.slice(seen.length - added);
  }
  for (let behind = 1; behind <= 10 && tail.length - behind >= MIN_OVERLAP; behind++) {
    if (overlap(tail, tail.length - behind, seen) >= MIN_OVERLAP) return [];
  }
  return null;
}

// The stream that a run of rounds leaves behind, ready to go on from its last one.
export const streamOf = (rounds) => ({
  id: rounds[0].stream,
  at: rounds.at(-1).at,
  next: rounds.at(-1).idx + 1,
  tail: rounds.slice(-TAIL).map(({ m }) => m)
});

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
      isNew: false
    };
  }
  const stream = { id: newId(), at, next: seen.length, tail: seen.slice(-TAIL) };
  return {
    streams: [stream, ...ordered].slice(0, MAX_STREAMS),
    streamId: stream.id,
    firstIndex: 0,
    added: seen,
    isNew: true
  };
}
