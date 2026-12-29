const INSERT = `insert into rounds (client_id, stream, idx, multiplier, seen_at, live, bets, players)
select $1::uuid, r.stream, r.idx, r.multiplier, r.seen_at, r.live, r.bets, r.players
from json_to_recordset($2::json) as r(stream text, idx int, multiplier numeric, seen_at timestamptz, live boolean, bets int, players int)
on conflict do nothing`;

export function endpointFor(connection) {
  const { protocol, hostname, username, password } = new URL(connection);
  if (!/^postgres(ql)?:$/.test(protocol) || !hostname.endsWith(".neon.tech") || !username || !password) {
    throw new Error("Esta chave não é uma ligação do Neon.");
  }
  return `https://${hostname.replace(/^[^.]+\./, "api.")}/sql`;
}

export async function sendRounds(connection, clientId, rounds) {
  const rows = rounds.map((r) => ({
    stream: r.stream,
    idx: r.idx,
    multiplier: r.m,
    seen_at: new Date(r.at).toISOString(),
    live: r.live,
    bets: r.bets,
    players: r.players
  }));
  const response = await fetch(endpointFor(connection), {
    method: "POST",
    headers: { "Neon-Connection-String": connection },
    body: JSON.stringify({ query: INSERT, params: [clientId, JSON.stringify(rows)] }),
    signal: AbortSignal.timeout(20_000)
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.message ?? `O Neon respondeu ${response.status}.`);
  }
}
