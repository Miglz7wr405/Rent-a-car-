// Studies every round sent to Neon: NEON_READER=postgresql://reader:… node tools/analyse.js [since]
// "since" is where the new rounds start. Without it, that is the end of the first night.
import { at, money, percent, signed, whole } from "../format.js";
import { STRATEGIES } from "../lib/ideas.js";
import { judge } from "../lib/light.js";
import { endpointFor } from "../lib/neon.js";
import { proveRobot, robotProfit, robotScore } from "../lib/robot.js";
import { inOrder, nextContext, pays, record, study } from "../lib/stats.js";

const END_OF_NIGHT_1 = "2026-12-30T08:00+02:00";
const STAKE = 5;

const connection = process.env.NEON_READER;
async function query(sql) {
  const response = await fetch(endpointFor(connection), {
    method: "POST",
    headers: { "Neon-Connection-String": connection },
    body: JSON.stringify({ query: sql, params: [] })
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message);
  return body.rows;
}

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const clock = (ms) => new Date(ms).toLocaleString("pt-PT", { timeZone: "Africa/Maputo", dateStyle: "short", timeStyle: "short" });

function ranks(list) {
  const order = list.map((value, i) => [value, i]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (let i = 0, end; i < order.length; i = end) {
    for (end = i; end < order.length && order[end][0] === order[i][0]; ) end++;
    for (let k = i; k < end; k++) out[order[k][1]] = (i + end - 1) / 2;
  }
  return out;
}

function correlation(a, b) {
  const [ma, mb] = [mean(a), mean(b)];
  const sum = (f) => a.reduce((total, _, i) => total + f(a[i] - ma, b[i] - mb), 0);
  return sum((x, y) => x * y) / Math.sqrt(sum((x) => x * x) * sum((_, y) => y * y));
}

// How likely a normal value is to fall below z.
function below(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z < 0 ? tail : 1 - tail;
}

// Seconds from betting to the crash as a + b·ln(m) + c·ln(m)², by least squares.
function flightCurve(rounds) {
  const rows = rounds.map(({ m, at, betting }) => [1, Math.log(m), Math.log(m) ** 2, (at - betting) / 1000]);
  const grid = [0, 1, 2].map((i) => [0, 1, 2, 3].map((j) => rows.reduce((sum, row) => sum + row[i] * row[j], 0)));
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 3; k++) {
      if (k === i) continue;
      const factor = grid[k][i] / grid[i][i];
      grid[k] = grid[k].map((value, j) => value - factor * grid[i][j]);
    }
  }
  return grid.map((row, i) => row[3] / row[i]);
}

// The clue of the first night, judged by the rule that the README fixed before the second one.
function clue(rounds) {
  const seen = rounds.filter(({ live, betting, bets, top }) => live && betting && bets && top);
  const known = seen.filter(({ first, at }) => first && first < at).map((round) => ({ ...round, wait: (round.first - round.betting) / 1000 }));
  if (known.length < 100) return `Regra da noite 2: só ${known.length} rondas servem, ainda é pouco.`;
  const [, b, c] = flightCurve(known.filter(({ m }) => m > 1.05));
  const left = known
    .map(({ m, at, first, wait }) => {
      const flown = Math.max(0, b * Math.log(m) + c * Math.log(m) ** 2 - (at - first) / 1000);
      return { wait, rest: m / Math.exp((2 * flown) / (b + Math.sqrt(b * b + 4 * c * flown))) };
    })
    .filter(({ rest }) => rest > 1);
  const rho = correlation(ranks(left.map(({ wait }) => wait)), ranks(left.map(({ rest }) => rest)));
  const p = below(rho * Math.sqrt((left.length - 2) / (1 - rho * rho)));

  const back = seen.map(({ m, at, first, betting }) => {
    if (!first || first >= at) return -1;
    const exit = first - betting <= 6130 ? 5 : 1.1;
    return pays(m, exit) ? exit - 1 : -1;
  });
  const average = mean(back);
  const margin = 1.96 * Math.sqrt(mean(back.map((x) => (x - average) ** 2)) / back.length);
  const passed = rho < 0 && p < 0.05 && average > margin;
  return (
    `Regra da noite 2 em ${whole.format(back.length)} rondas: rho ${rho.toFixed(3)} (p ${p.toFixed(3)}), ` +
    `média ${signed(100 * average, money)} por cada 100 apostados (±${money.format(100 * margin)}). ${passed ? "PASSOU." : "Não passou."}`
  );
}

const since = Date.parse(process.argv[2] ?? END_OF_NIGHT_1);
const ms = (column) => `(extract(epoch from ${column}) * 1000)::float8`;
const rounds = await query(`select client_id, stream, idx, multiplier::float8 as m, ${ms("seen_at")} as at, live, ${ms("betting_at")} as betting,
  ${ms("first_cashout_at")} as first, bets, open_bets as open, paid::float8 as paid, coalesce(jsonb_array_length(top_bets), 0) > 0 as top from study_rounds`);
const events = await query(`select kind, count(*)::int as times, max(detail) filter (where kind = 'game-open') as version from events
  where client_id not in (select client_id from test_clients) and at >= to_timestamp(${since / 1000}) group by kind order by kind`);

const steps = inOrder(rounds);
const fresh = rounds.filter((round) => round.at >= since);
const times = fresh.map((round) => round.at);
const clients = Object.groupBy(rounds, (round) => round.client_id);
console.log(`Rondas: ${whole.format(rounds.length)}, das quais ${whole.format(fresh.length)} desde ${clock(since)}.`);
// More than one can be the user on another PC, or a test that nobody marked in test_clients.
if (Object.keys(clients).length > 1) {
  for (const [id, list] of Object.entries(clients)) console.log(`  cliente ${id}: ${list.length}, a última em ${clock(Math.max(...list.map((round) => round.at)))}`);
}
if (fresh.length) {
  console.log(`Novas: de ${clock(Math.min(...times))} a ${clock(Math.max(...times))}. Avisos: ${events.map(({ kind, times, version }) => `${kind} ${times}${version ? ` (${version})` : ""}`).join(", ") || "nenhum"}.`);
  for (const exit of [1.01, 2, 3, 5, 10]) {
    const hits = fresh.filter(({ m }) => pays(m, exit)).length;
    const fair = 0.97 / (exit + 0.01);
    const lead = (hits - fresh.length * fair) / Math.sqrt(fresh.length * fair * (1 - fair));
    console.log(`  passam de ${at(exit)}: ${percent(hits / fresh.length)} (o sorteio dá ${percent(fair)}, desvio ${signed(lead, money)})`);
  }
  console.log(clue(fresh));
}

const verdict = study(steps);
const describe = ({ name, target, wins, n }) => `${at(target)} ${name} (${wins} de ${n})`;
console.log(`Ideias: ${verdict.tested} testadas. Pistas: ${verdict.passed.map(describe).join("; ") || "nenhuma"}. Provadas: ${verdict.proven.map(describe).join("; ") || "nenhuma"}.`);
const light = judge(verdict, nextContext(steps));
console.log(`Luz agora: ${light.title}. ${light.text}`);

const { calls } = proveRobot(steps);
for (const [name, list] of [["todas", calls], ["novas", calls.filter((call) => call.at >= since)]]) {
  const { n, hits, expected, spread } = robotScore(list);
  if (!n) continue;
  console.log(
    `Robô, ${name}: ${hits} de ${n} (${percent(hits / n)}), à sorte ${percent(expected / n)} (±${percent((2 * spread) / n)}), ` +
      `${signed(robotProfit(list, STAKE), money)} MZN com apostas de ${STAKE}.`
  );
}
const recent = steps.filter((step) => step.at >= since);
const rules = STRATEGIES.filter(({ net }) => net).map((rule) => ({ ...rule, ...record(recent, rule) }));
const ahead = rules.filter(({ average }) => average > 0);
if (recent.length) console.log(`Regras da net nas novas: ${ahead.length} de ${rules.length} com lucro. ${ahead.map(({ name, n, average }) => `${name}: ${n} apostas, ${signed(average * STAKE, money)} MZN por aposta`).join("; ")}`);
