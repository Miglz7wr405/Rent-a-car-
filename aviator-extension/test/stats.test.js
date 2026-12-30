import assert from "node:assert/strict";
import { test } from "node:test";
import { holds, STRATEGIES } from "../lib/ideas.js";
import { flights, judge } from "../lib/light.js";
import { CALLS, proveRobot, robotProfit, robotScore } from "../lib/robot.js";
import { challenge, chances, coloursAfter, createTipster, familiar, hourOf, inOrder, luck, nextContext, profit, proveTips, record, sameColours, simulate, study } from "../lib/stats.js";

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
const fair = (next) => Math.max(1, Math.floor(97 / (1 - next())) / 100);
const paidShare = (exit) => 0.97 / (exit + 0.01); // how often a fair 97% game goes past an exit
const PACE = 20_000;
const asRounds = (values, stream = "a") => values.map((m, idx) => ({ stream, idx, m, at: idx * PACE, live: true }));
const always = (exits, more) => ({ exits, when: () => true, ...more });

test("pure luck is almost never called a pattern", () => {
  const next = random(1);
  let alarms = 0;
  for (let night = 0; night < 300; night++) {
    const { passed, proven } = study(inOrder(asRounds(Array.from({ length: 1200 }, () => fair(next)))));
    if (passed.length) alarms++;
    assert.deepEqual(proven, []);
  }
  console.log(`# false alarms: ${alarms} of 300 nights`);
  assert.ok(alarms <= 15, `${alarms} false alarms`);
});

test("a real pattern hidden in the rounds is found", () => {
  const next = random(2);
  let found = 0;
  for (let run = 0; run < 40; run++) {
    const values = [];
    for (let i = 0; i < 3600; i++) {
      const streak = values.length >= 3 && values.slice(-3).every((m) => m < 2);
      values.push(streak && next() < 0.45 ? 2 + next() * 3 : fair(next));
    }
    if (study(inOrder(asRounds(values))).passed.some((p) => p.name.includes("azuis") && p.target === 2)) found++;
  }
  console.log(`# planted pattern found: ${found} of 40`);
  assert.ok(found >= 36, `found only ${found} of 40`);
});

test("the light is green only while a proven opportunity is there", () => {
  const next = random(9);
  const past2 = (wanted) => {
    let m;
    do m = fair(next);
    while (m > 2 !== wanted);
    return m;
  };
  const values = [];
  for (let i = 0; i < 1800; i++) {
    const streak = i > 2 && values.slice(-3).every((m) => m < 2);
    values.push(past2(next() < (streak ? 0.85 : 0.44))); // the house still keeps its 3% over all the rounds
  }
  const rigged = study(inOrder(asRounds(values)));
  const light = (verdict, last) => judge(verdict, nextContext(inOrder(asRounds(last))));
  const blues = [1.5, 1.2, 1.9];
  const green = light(rigged, [5, ...blues]);
  assert.equal(green.tone, "good");
  assert.match(green.title, /^Entrar agora: sair em \d+\.\d\dx$/);
  assert.match(green.text, /^Motivo: depois de 3 azuis/);
  assert.equal(light(rigged, [...blues, 5]).title, "Não entrar nesta");

  const honest = light(study(inOrder(asRounds(Array.from({ length: 1200 }, () => fair(next))))), blues);
  assert.deepEqual([honest.tone, honest.title], ["bad", "Não entrar agora"]);
  assert.match(honest.text, /^Analisei 216 oportunidades em 1.200 rondas e nenhuma deu lucro provado\.$/);
  assert.match(light({ ...rigged, proven: [] }, blues).text, /Há uma pista, sair em .*, mas ainda pode ser sorte\.$/);
  assert.equal(light(study([]), blues).title, "Não entrar ainda");
});

test("flight by flight, the robot's word comes with what luck alone would do", () => {
  const next = random(5);
  const steps = inOrder(asRounds(Array.from({ length: 900 }, () => fair(next))));
  const proof = proveRobot(steps);
  const { n, hits, expected } = robotScore(proof.calls);
  const told = flights(proof, nextContext(steps));
  assert.ok(CALLS.includes(told.next.value) && told.next.chance > 0 && told.next.chance < 1);
  assert.deepEqual(told.last.map(({ m }) => m), steps.slice(-5).map(({ m }) => m).reverse());
  assert.equal(told.score, `O robô já acertou ${hits} de ${n}; à sorte seriam ${Math.round(expected)}.`);
  assert.deepEqual(flights(proveRobot(steps.slice(0, 200)), nextContext(steps)), { next: null, last: [], score: "" }, "too early to say anything");
});

test("says it is too early with few rounds", () => {
  assert.equal(study(inOrder(asRounds([1, 2, 3]))).ready, false);
});

test("never links the end of one room to the start of another", () => {
  const steps = inOrder([...asRounds([5, 1.1, 1.2], "b").map((r) => ({ ...r, at: r.at + 100 })), ...asRounds([1.5, 1.6], "a")]);
  assert.deepEqual(steps.map((s) => s.m), [1.5, 1.6, 5, 1.1, 1.2]);
  assert.equal(steps[2].before, null);
  assert.equal(steps[4].before.blues, 1);
});

test("measured chances and averages, with an exit at the very value of the crash counted as lost", () => {
  const two = chances(inOrder(asRounds([1, 2, 2.01, 4]))).find((c) => c.target === 2);
  assert.equal(two.chance, 0.5);
  assert.equal(two.average, 0);
  assert.ok(Math.abs(luck(8, 10, 0.5) - 56 / 1024) < 1e-9);
});

test("pretend money follows the rules, including doubling and going broke", () => {
  const steps = inOrder(asRounds([1, 3.5, 1, 1, 1, 3.5]));
  assert.equal(simulate(steps, always([2]), { stake: 5, bank: 100 }).result, -10);
  assert.equal(simulate(steps, always([2], { grow: 2 }), { stake: 5, bank: 100 }).result, 10);
  assert.equal(simulate(steps, always([2], { grow: 3 }), { stake: 5, bank: 1000 }).result, 80); // -5 +15 -5 -15 -45 +135
  const pair = simulate(steps, always([2, 3]), { stake: 5, bank: 100 });
  assert.deepEqual([pair.bets, pair.wins, pair.result], [6, 2, -10]);
  const { n, wins, average } = record(steps, always([2, 3]));
  assert.deepEqual([n, wins, average.toFixed(6)], [6, 2, "-0.333333"]);
  const broke = simulate(steps, always([2], { grow: 2 }), { stake: 5, bank: 30 });
  assert.equal(broke.brokeAt, 6);
  assert.equal(broke.balance, 0);
  const again = simulate(steps, always([2], { grow: 2 }), { stake: 5, bank: 20 }); // 20 does not fit after two losses, so 5 again
  assert.deepEqual([again.bets, again.balance, again.brokeAt], [6, 10, null]);
});

test("in a fair 97% game no ready-made strategy escapes the house's share", () => {
  const next = random(3);
  const steps = inOrder(asRounds(Array.from({ length: 100_000 }, () => fair(next))));
  for (const s of STRATEGIES.filter(({ exits }) => exits.length === 1)) {
    const { n, average } = record(steps, s);
    const [exit] = s.exits;
    const back = paidShare(exit) * exit;
    const spread = Math.sqrt((back * exit - back ** 2) / n);
    if (s.name.includes("pouca gente")) assert.equal(n, 0, "these rounds have no crowd");
    else assert.ok(n > 500 && Math.abs(average - (back - 1)) < 4 * spread, `${s.name}: ${average} in ${n} bets`);
    if (s.grow) assert.ok(simulate(steps, s, { stake: 5, bank: 5000 }).brokeAt, `${s.name} never went broke`);
  }
});

test("follows the rules other players teach, minute by minute", () => {
  const start = new Date(2026, 0, 1, 1, 50).getTime();
  // One round a minute: a pink of 12.34x (digits add up to 10) at 1:50, then 1.00x at 1:51.
  const rounds = Array.from({ length: 30 }, (_, idx) => ({ stream: "a", idx, at: start + idx * 60_000, live: true, m: { 0: 12.34, 1: 1 }[idx] ?? 1.5 }));
  const steps = inOrder(rounds);
  const enters = (name) => steps.flatMap(({ before, at }) => (holds(name, before) ? [new Date(at).getMinutes()] : []));
  assert.deepEqual(enters("10 minutos depois de uma rosa"), [1]); // the minute is judged by the takeoff expected after the crash of 2:00
  assert.deepEqual(enters("3 a 5 minutos depois de uma rosa"), [54, 55, 56]);
  assert.deepEqual(enters("no minuto da rosa mais a soma dos algarismos"), [1]);
  assert.deepEqual(enters("logo depois de 1.00x"), [52]);
  assert.deepEqual(enters("na 7.ª ronda depois de 1.00x"), [58]);
  assert.deepEqual(enters("na 6.ª e 7.ª ronda depois de uma rosa"), [56, 57]);
  assert.equal(enters("das 2h às 4h da manhã").length, 19);
  const unseen = inOrder(rounds.map((round) => ({ ...round, live: false })));
  assert.ok(!unseen.some(({ before }) => holds("10 minutos depois de uma rosa", before)), "rounds without a time never start a clock");
});

test("knows when few people play and when the house has just paid a lot", () => {
  const rounds = Array.from({ length: 120 }, (_, idx) => ({ stream: "a", idx, at: idx * PACE, live: true, m: 1.5, bets: 1000 + (idx % 10) * 100, open: 100, paid: idx % 10 }));
  const { crowd, payout } = nextContext(inOrder(rounds.slice(0, 101)));
  assert.deepEqual([crowd, payout], [0, 0]);
  assert.equal(holds("com pouca gente a jogar", nextContext(inOrder(rounds.slice(0, 111)))), true);
  assert.equal(holds("depois de a casa pagar muito", nextContext(inOrder(rounds.slice(0, 110)))), true);
  assert.equal(holds("com pouca gente a jogar", nextContext(inOrder(rounds.slice(0, 20)))), false, "too early to know what is normal");
});

test("knows what comes right before the next round, only in the room being watched", () => {
  const rounds = [...asRounds([12, 1.1, 1.2, 1.3], "now").map((r) => ({ ...r, at: r.at + 100 })), ...asRounds([1.1, 1.1, 1.1], "old")];
  const context = nextContext(inOrder(rounds));
  assert.deepEqual([context.m, context.blues, context.dry], [1.3, 3, 3]);
  assert.equal(holds("depois de 3 azuis seguidos", context), true);
  assert.equal(holds("depois de 4 azuis seguidos", context), false);
  assert.equal(nextContext([]), null);
  const joined = inOrder(asRounds([5, 1.1, 1.2, 1.3]).map((round) => ({ ...round, at: 0, live: false })));
  assert.equal(nextContext(joined).blues, 3, "rounds read from the history share one time");
});

test("tips hit as often as asked, and still lose money in a fair 97% game", () => {
  const next = random(4);
  const steps = inOrder(asRounds(Array.from({ length: 20_000 }, () => fair(next))));
  const surest = proveTips(steps, 1);
  assert.ok(surest.every(({ target }) => target === 1.01));
  const best = surest.filter(({ hit }) => hit).length / surest.length;
  assert.ok(Math.abs(best - paidShare(1.01)) < 0.005, `the surest exit hits ${best}`);
  assert.ok(profit(surest, 5) < 0);
  for (const wanted of [0.9, 0.8, 0.65, 0.5]) {
    const played = proveTips(steps, wanted);
    const share = played.filter(({ hit }) => hit).length / played.length;
    assert.ok(Math.abs(share - wanted) < 0.02, `${wanted}: ${share}`);
    assert.ok(profit(played, 5) < 0);
  }
});

test("tips never see the round they are about", () => {
  const values = Array.from({ length: 400 }, (_, i) => 1.1 + (i % 50) / 10);
  const played = proveTips(inOrder(asRounds(values)), 0.8);
  const changed = proveTips(inOrder(asRounds([...values.slice(0, -1), 999])), 0.8);
  assert.equal(played.length, 100);
  assert.equal(changed.at(-1).target, played.at(-1).target);
});

test("a tip leaves one hundredth before the value it was measured on", () => {
  const tipster = createTipster();
  assert.equal(tipster.tip(0.8), null);
  for (const m of [5, 1, 5, 7, 5]) tipster.learn({ m });
  const { target, chance, n } = tipster.tip(0.8);
  assert.deepEqual([target, chance, n], [4.99, 0.8, 5]);
  assert.equal(tipster.tip(1).target, 1.01);
});

test("the forecast for one hour agrees with drawn hours", () => {
  const next = random(5);
  for (const exit of [1.01, 1.2, 2, 10]) {
    const { rounds, average, ahead } = hourOf(exit);
    const hours = Array.from({ length: 5000 }, () => {
      let result = 0;
      for (let i = 0; i < rounds; i++) result += fair(next) > exit ? exit - 1 : -1;
      return result;
    });
    const won = hours.filter((result) => result > 1e-9).length / hours.length;
    const mean = hours.reduce((a, b) => a + b) / hours.length;
    const spread = Math.sqrt((rounds * paidShare(exit) * (1 - paidShare(exit)) * exit ** 2) / hours.length);
    assert.ok(Math.abs(won - ahead) < 0.025, `${exit}: ${won} of the hours ended ahead, not ${ahead}`);
    assert.ok(Math.abs(mean - average) < 4 * spread, `${exit}: ${mean}, not ${average}`);
  }
});

test("shows what came after the latest colours, as many as there are examples of", () => {
  const values = Array.from({ length: 600 }, (_, i) => [1.2, 1.2, 1.2, 5][i % 4]);
  const steps = inOrder(asRounds(values));
  assert.deepEqual(familiar(steps, ["blue", "blue", "blue"]), ["blue", "blue", "blue"]);
  assert.deepEqual(familiar(steps, ["blue", "blue", "pink"]), ["blue", "blue"]);
  assert.deepEqual(familiar([]), []);
  const after = coloursAfter(steps, ["blue", "blue", "blue"]);
  assert.equal(after.blue, 0);
  assert.ok(sameColours(after, coloursAfter(steps, [])) < 0.001);
  assert.ok(sameColours({ blue: 53, purple: 39, pink: 8 }, { blue: 530, purple: 390, pink: 80 }) > 0.99);
});

test("the robot that calls every flight is no better than luck in a fair game", () => {
  const next = random(6);
  const leads = [];
  let result = 0;
  for (let night = 0; night < 60; night++) {
    const { calls } = proveRobot(inOrder(asRounds(Array.from({ length: 1200 }, () => fair(next)))));
    const { n, hits, expected, spread } = robotScore(calls);
    assert.ok(n > 880 && n <= 900, `${n} calls`); // silent only when nothing alike was seen often enough
    leads.push((hits - expected) / spread);
    result += robotProfit(calls, 5);
  }
  const mean = leads.reduce((a, b) => a + b) / leads.length;
  assert.ok(Math.abs(mean) < 0.5, `on average ${mean} standard deviations from luck`);
  assert.ok(leads.filter((lead) => lead > 3).length <= 2);
  assert.ok(result < 0, `won ${result}`);
});

test("the robot does use a pattern when there is one", () => {
  const next = random(7);
  const values = [];
  for (let i = 0; i < 1200; i++) values.push(values[i - 1] >= 2 && values[i - 1] < 10 && next() < 0.5 ? 5.1 + next() * 4 : fair(next));
  const { calls, robot } = proveRobot(inOrder(asRounds(values)));
  const { hits, expected, spread } = robotScore(calls);
  assert.ok(hits - expected > 3 * spread, `${hits} right, ${expected} by luck`);
  assert.ok(robotProfit(calls, 5) > 0);
  const { value, reason } = robot.call(nextContext(inOrder(asRounds([1.5, 3]))));
  assert.deepEqual([value, reason], [5, "depois de roxo"]);
});

test("the robot never sees the round it is about, and is right only when the flight goes past the value", () => {
  const next = random(8);
  const values = Array.from({ length: 400 }, () => fair(next));
  const [last, changed] = [1.5, 999].map((m) => proveRobot(inOrder(asRounds([...values, m]))).calls.at(-1));
  assert.equal(last.value, changed.value);
  assert.notEqual(last.hit, changed.hit);
  const said = [[2, 2], [2, 2.01], [1, 1.99], [3, 5]].map(([value, m]) => ({ value, m, hit: value === 1 ? m < 2 : m > value }));
  assert.deepEqual(robotScore(said).rows.map(({ value, said: times, hits, luck }) => [value, times, hits, luck]), [[1, 1, 1, 0.25], [2, 2, 1, 0.5], [3, 1, 1, 0.25]]);
  assert.equal(robotProfit(said, 5), 10); // -5 +5, nothing on the call for 1x, +10
  assert.equal(proveRobot([]).robot.call(null), null);
});

test("the challenge bets everything, stops at the goal and starts again after a loss", () => {
  const tips = (...list) => list.map(([target, m]) => ({ target, m }));
  const open = challenge(tips([1.1, 1.2], [1.1, 1.11]), 20, 400);
  assert.deepEqual([open.won, open.lost, open.balance, open.tips], [0, 0, 24.2, 2]);
  assert.ok(Math.abs(open.result - 4.2) < 1e-9);
  const full = challenge(tips([10, 12], [10, 2.01], [1.1, 1.1], [1.1, 1.3]), 20, 400);
  assert.deepEqual([full.won, full.lost, full.balance, full.put, full.result], [1, 1, 22, 60, 362]);
});

test("in a fair 97% game the challenge reaches 20 times the money less often than 1 in 20", () => {
  const next = random(9);
  const played = proveTips(inOrder(asRounds(Array.from({ length: 30_000 }, () => fair(next)))), 0.5);
  const { won, lost, result } = challenge(played, 20, 400);
  assert.ok(won > 0 && won / (won + lost) < 0.05, `${won} of ${won + lost}`);
  assert.ok(result < 0);
});
