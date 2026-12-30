// Follows one round from the moment betting opens until the crash.
globalThis.AviatorRecord = (() => {
  const SAMPLE_EVERY = 400;
  const RAIN_ENDS = 10 * 60_000;

  function createRecorder() {
    let round = null;

    function startsNewRound({ total, paid }) {
      if (!round) return true;
      const last = round.last;
      if (!last) return false;
      return (total === 0 && (last.total > 0 || round.crashedAt)) || paid < last.paid || (round.crashedAt && total < last.total);
    }

    function observe(table, at) {
      if (!table) return;
      if (startsNewRound(table)) {
        // The very first round is joined midway, so its opening time is unknown.
        round = { openedAt: round ? at : null, firstCashoutAt: null, crashedAt: null, samples: [], last: null, sampledAt: 0 };
      }
      const last = round.last;
      const changed = !last || ["open", "total", "paid", "players"].some((key) => last[key] !== table[key]);
      if (!changed) return;
      const firstCashout = !round.firstCashoutAt && table.open < table.total;
      if (firstCashout) round.firstCashoutAt = at;
      round.last = { ...table, at };
      if (firstCashout || at - round.sampledAt >= SAMPLE_EVERY) {
        round.samples.push(round.last);
        round.sampledAt = at;
      }
    }

    function crash(at) {
      round ??= { openedAt: null, firstCashoutAt: null, samples: [], last: null };
      round.crashedAt = at;
      return round;
    }

    return { observe, crash };
  }

  function summarize({ openedAt, firstCashoutAt, crashedAt, samples, last }) {
    const all = last && samples.at(-1) !== last ? [...samples, last] : samples;
    return {
      at: crashedAt,
      bettingAt: openedAt,
      firstCashoutAt: openedAt && firstCashoutAt,
      bets: last?.total ?? null,
      open: last?.open ?? null,
      paid: last?.paid ?? null,
      players: last?.players ?? null,
      timeline: openedAt && all.map((s) => [s.at - openedAt, s.open, s.total, s.paid, s.players])
    };
  }

  // Follows each rain of free bets from its first sight until the last one is taken. Reports it at both moments.
  function createRainWatcher(report) {
    const falling = new Map();
    const over = new WeakSet();

    function finish(node, rain) {
      falling.delete(node);
      over.add(node);
      report({ ...rain, over: true });
    }

    return function watch(rains, at) {
      for (const { node, amount, open, left, total } of rains) {
        if (over.has(node)) continue;
        const rain = falling.get(node);
        if (rain) {
          rain.left = left;
          if (!left) finish(node, { ...rain, secs: (at - rain.at) / 1000 });
        } else if (left && (open || left === total)) {
          const fresh = { id: `${at}-${amount}-${total}`, at, amount, total, from: left, left, secs: null, over: false };
          falling.set(node, fresh);
          report({ ...fresh });
        } else {
          over.add(node); // one from before, already empty or cancelled when the chat was opened
        }
      }
      for (const [node, rain] of falling) if (!node.isConnected || at - rain.at > RAIN_ENDS) finish(node, rain);
    };
  }

  return { createRecorder, createRainWatcher, summarize };
})();
