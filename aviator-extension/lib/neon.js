const time = (ms) => (ms ? new Date(ms).toISOString() : null);

const INSERT_ROUNDS = `insert into rounds
  (client_id, stream, idx, multiplier, seen_at, live, betting_at, first_cashout_at, bets, open_bets, players, paid, timeline, top_bets)
select $1::uuid, r.*
from json_to_recordset($2::json) as r(
  stream text, idx int, multiplier numeric, seen_at timestamptz, live boolean, betting_at timestamptz, first_cashout_at timestamptz,
  bets int, open_bets int, players int, paid numeric, timeline jsonb, top_bets jsonb)
on conflict do nothing`;

const INSERT_EVENTS = `insert into events (client_id, uid, at, kind, detail)
select $1::uuid, e.*
from json_to_recordset($2::json) as e(uid text, at timestamptz, kind text, detail text)
on conflict do nothing`;

export function endpointFor(connection) {
  const { protocol, hostname, username, password } = new URL(connection);
  if (!/^postgres(ql)?:$/.test(protocol) || !hostname.endsWith(".neon.tech") || !username || !password) {
    throw new Error("A chave do Neon não é válida.");
  }
  return `https://${hostname.replace(/^[^.]+\./, "api.")}/sql`;
}

async function insert(connection, query, clientId, rows) {
  if (!rows.length) return;
  const response = await fetch(endpointFor(connection), {
    method: "POST",
    headers: { "Neon-Connection-String": connection },
    body: JSON.stringify({ query, params: [clientId, JSON.stringify(rows)] }),
    signal: AbortSignal.timeout(20_000)
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.message ?? `O Neon respondeu ${response.status}.`);
  }
}

export const sendRounds = (connection, clientId, rounds) =>
  insert(
    connection,
    INSERT_ROUNDS,
    clientId,
    rounds.map((r) => ({
      stream: r.stream,
      idx: r.idx,
      multiplier: r.m,
      seen_at: time(r.at),
      live: r.live,
      betting_at: time(r.bettingAt),
      first_cashout_at: time(r.firstCashoutAt),
      bets: r.bets,
      open_bets: r.open,
      players: r.players,
      paid: r.paid,
      timeline: r.timeline,
      top_bets: r.topBets
    }))
  );

export const sendEvents = (connection, clientId, events) =>
  insert(connection, INSERT_EVENTS, clientId, events.map((e) => ({ ...e, at: time(e.at) })));
