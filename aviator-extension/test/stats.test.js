import assert from "node:assert/strict";
import { test } from "node:test";
import { chances, holds, inOrder, luck, nextContext, simulate, STRATEGIES, study } from "../lib/stats.js";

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
