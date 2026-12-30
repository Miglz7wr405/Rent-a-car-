import { endpointFor } from "../lib/neon.js";

const ALIKE = 8; // this many equal results in a row are never a coincidence

const connection = process.env.NEON_READER;

export async function query(sql) {
  const response = await fetch(endpointFor(connection), {
    method: "POST",
    headers: { "Neon-Connection-String": connection },
    body: JSON.stringify({ query: sql, params: [] })
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message);
  return body.rows;
}

// A new copy of the extension reads again the rounds still on the screen, and two copies left on send every round twice.
// Whatever the start of a stream repeats of an earlier one is dropped.
export function withoutRepeats(rounds) {
  const streams = Object.values(Object.groupBy(rounds, ({ stream }) => stream))
    .map((list) => list.toSorted((a, b) => a.idx - b.idx))
    .sort((a, b) => a[0].at - b[0].at);
  return streams.flatMap((list, position) => {
    const start = list.slice(0, ALIKE);
    let repeated = 0;
    for (const earlier of start.length < ALIKE ? [] : streams.slice(0, position)) {
      const from = earlier.findIndex((_, i) => start.every(({ m }, k) => earlier[i + k]?.m === m));
      if (from < 0) continue;
      let same = ALIKE;
      while (same < list.length && earlier[from + same]?.m === list[same].m) same++;
      repeated = Math.max(repeated, same);
    }
    return list.slice(repeated);
  });
}

const ms = (column) => `(extract(epoch from ${column}) * 1000)::float8`;

export const everyRound = async () =>
  withoutRepeats(
    await query(`select client_id, stream, idx, multiplier::float8 as m, ${ms("seen_at")} as at, live, ${ms("betting_at")} as betting,
      ${ms("first_cashout_at")} as first, bets, open_bets as open, paid::float8 as paid,
      coalesce(jsonb_array_length(top_bets), 0) > 0 as top from study_rounds`)
  );
