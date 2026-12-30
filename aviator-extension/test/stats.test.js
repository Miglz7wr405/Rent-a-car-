import assert from "node:assert/strict";
import { test } from "node:test";
import { challenge, chances, coloursAfter, createTipster, holds, inOrder, luck, nextContext, profit, proveTips, sameColours, simulate, STRATEGIES, study } from "../lib/stats.js";

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
const fair = (next) => Math.max(1, Math.floor(97 / (1 - next())) / 100);
const asRounds = (values, stream = "a") => values.map((m, idx) => ({ stream, idx, m, at: idx }));
const always = (target, more) => ({ target, when: () => true, ...more });

test("pure luck is almost never called a pattern", () => {
  const next = random(1);
  let alarms = 0;
  for (let night = 0; night < 300; night++) {
    const steps = inOrder(asRounds(Array.from({ length: 1200 }, () => fair(next))));
    if (study(steps).passed.length) alarms++;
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

test("says it is too early with few rounds", () => {
  assert.equal(study(inOrder(asRounds([1, 2, 3]))).ready, false);
});

test("never links the end of one room to the start of another", () => {
  const steps = inOrder([...asRounds([5, 1.1, 1.2], "b").map((r) => ({ ...r, at: r.at + 100 })), ...asRounds([1.5, 1.6], "a")]);
  assert.deepEqual(steps.map((s) => s.m), [1.5, 1.6, 5, 1.1, 1.2]);
  assert.equal(steps[2].before, null);
  assert.equal(steps[4].before.blues, 1);
});

test("measured chances and averages", () => {
  const two = chances(inOrder(asRounds([1, 1.5, 2, 4]))).find((c) => c.target === 2);
  assert.equal(two.chance, 0.5);
  assert.equal(two.average, 0);
  assert.ok(Math.abs(luck(8, 10, 0.5) - 56 / 1024) < 1e-9);
});

test("pretend money follows the rules, including doubling and going broke", () => {
  const steps = inOrder(asRounds([1, 3, 1, 1, 1, 3]));
  assert.equal(simulate(steps, always(2), { stake: 5, bank: 100 }).result, -10);
  assert.equal(simulate(steps, always(2, { double: true }), { stake: 5, bank: 100 }).result, 10);
  const broke = simulate(steps, always(2, { double: true }), { stake: 5, bank: 30 });
  assert.equal(broke.brokeAt, 6);
  assert.equal(broke.balance, 0);
});

test("in a fair 97% game every ready-made strategy loses in the long run", () => {
  const next = random(3);
  const steps = inOrder(asRounds(Array.from({ length: 200_000 }, () => fair(next))));
  for (const s of STRATEGIES) {
    const { result, bets } = simulate(steps, s, { stake: 5, bank: s.double ? 5000 : 1e9 });
    assert.ok(result < 0, `${s.name}: ${result} in ${bets} bets`);
  }
});

test("knows what comes right before the next round, only in the room being watched", () => {
  const rounds = [...asRounds([12, 1.1, 1.2, 1.3], "now").map((r) => ({ ...r, at: r.at + 100 })), ...asRounds([1.1, 1.1, 1.1], "old")];
  const context = nextContext(rounds);
  assert.deepEqual([context.m, context.blues, context.dry], [1.3, 3, 3]);
  assert.equal(holds("depois de 3 azuis seguidos", context), true);
  assert.equal(holds("depois de 4 azuis seguidos", context), false);
  assert.equal(nextContext([]), null);
});

test("tips hit as often as asked, and still lose money in a fair 97% game", () => {
  const next = random(4);
  const steps = inOrder(asRounds(Array.from({ length: 20_000 }, () => fair(next))));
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

test("follows what usually comes after the last colours", () => {
  const values = Array.from({ length: 600 }, (_, i) => [1.2, 1.2, 1.2, 5][i % 4]);
  const steps = inOrder(asRounds(values));
  const tipster = createTipster();
  steps.forEach(tipster.learn);
  const tip = tipster.tip({ last: ["blue", "blue", "blue"] }, 0.8);
  assert.deepEqual([tip.target, tip.after.length], [5, 3]);
  const after = coloursAfter(steps, ["blue", "blue", "blue"]);
  assert.equal(after.blue, 0);
  assert.ok(sameColours(after, coloursAfter(steps, [])) < 0.001);
  assert.ok(sameColours({ blue: 53, purple: 39, pink: 8 }, { blue: 530, purple: 390, pink: 80 }) > 0.99);
});

test("the challenge bets everything, stops at the goal and starts again after a loss", () => {
  const tips = (...list) => list.map(([target, m]) => ({ target, m }));
  const open = challenge(tips([1.1, 1.2], [1.1, 1.1]), 20, 400);
  assert.deepEqual([open.won, open.lost, open.balance, open.tips], [0, 0, 24.2, 2]);
  assert.ok(Math.abs(open.result - 4.2) < 1e-9);
  const full = challenge(tips([10, 12], [10, 2], [1.1, 1.05], [1.1, 1.3]), 20, 400);
  assert.deepEqual([full.won, full.lost, full.balance, full.put, full.result], [1, 1, 22, 60, 362]);
});

test("in a fair 97% game the challenge reaches 20 times the money less often than 1 in 20", () => {
  const next = random(9);
  const played = proveTips(inOrder(asRounds(Array.from({ length: 30_000 }, () => fair(next)))), 0.5);
  const { won, lost, result } = challenge(played, 20, 400);
  assert.ok(won > 0 && won / (won + lost) < 0.05, `${won} of ${won + lost}`);
  assert.ok(result < 0);
});
