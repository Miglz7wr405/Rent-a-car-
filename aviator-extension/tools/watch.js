// Waits for news from the PC, says what it was and ends: a green light, a clue, a new version, the game closed or no more rounds.
// NEON_READER=postgresql://reader:… node tools/watch.js [minutes]
import { at, whole } from "../format.js";
import { inOrder, study } from "../lib/stats.js";
import { everyRound, query } from "./neon.js";

const LOOK_EVERY = 60_000;
const QUIET = 25; // minutes; the extension sends every 10 while the game is open
const FAILURES = 10;
const NEWS = { light: "LUZ VERDE", installed: "Extensão instalada", "game-open": "Jogo aberto", "game-closed": "Jogo fechado" };

const look = async () =>
  (
    await query(`select (select count(*)::int from study_rounds) as rounds,
      (select extract(epoch from now() - max(received_at))::float8 / 60 from study_rounds) as quiet,
      (select coalesce(json_agg(json_build_object('uid', uid, 'kind', kind, 'detail', detail) order by at), '[]')::text from events
        where received_at > now() - interval '3 hours' and client_id not in (select client_id from test_clients)) as events`)
  )[0];
const found = async () => {
  const { passed, proven } = study(inOrder(await everyRound()));
  const names = (label, ideas) => ideas.map(({ name, target }) => `${label}: sair em ${at(target)} ${name}`);
  return [...names("Pista", passed), ...names("PROVADA", proven)];
};

async function news(before) {
  const now = await look();
  const events = JSON.parse(now.events).filter(({ uid, kind }) => kind in NEWS && !before.events.has(uid));
  if (events.length) return events.map(({ kind, detail }) => `${NEWS[kind]}${detail ? `: ${detail}` : ""}`);
  if (now.rounds !== before.rounds) {
    before.rounds = now.rounds;
    const ideas = (await found()).filter((idea) => !before.ideas.has(idea));
    if (ideas.length) return ideas;
  }
  return now.quiet > QUIET ? [`Sem rondas novas há ${whole.format(now.quiet)} minutos`] : [];
}

const end = Date.now() + Number(process.argv[2] ?? 110) * 60_000;
const start = await look();
const before = { rounds: start.rounds, events: new Set(JSON.parse(start.events).map(({ uid }) => uid)), ideas: new Set(await found()) };
let lines = [];
for (let failures = 0; !lines.length && Date.now() < end; ) {
  await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY));
  try {
    lines = await news(before);
    failures = 0;
  } catch (error) {
    if (++failures === FAILURES) lines = [`O Neon não responde: ${error.message}`];
  }
}
console.log(`${lines.join("\n") || "Nada de novo"}\n${whole.format(before.rounds)} rondas, ${before.rounds - start.rounds} desde que comecei a vigiar.`);
