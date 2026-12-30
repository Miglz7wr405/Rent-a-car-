import assert from "node:assert/strict";
import { test } from "node:test";
import "../lib/read.js";
import "../lib/record.js";
import { isQuiet, nextReloadAt } from "../lib/guard.js";
import { mergeSnapshot, newRounds } from "../lib/merge.js";
import { endpointFor } from "../lib/neon.js";
import { withoutRepeats } from "../tools/neon.js";

const { parseMultiplier, parseNumber } = globalThis.AviatorRead;
const { createRainWatcher, createRecorder, summarize } = globalThis.AviatorRecord;
const minutes = (n) => n * 60_000;

test("reads multipliers exactly as the game writes them", () => {
  assert.equal(parseMultiplier(" 1.88x "), 1.88);
  assert.equal(parseMultiplier("1,234.56x"), 1234.56);
  assert.equal(parseMultiplier("1.00x"), 1);
  for (const text of ["", "x", "0.50x", "1.88", "5.00 MZN", "1.2.3x"]) assert.equal(parseMultiplier(text), null, text);
  assert.equal(parseNumber("12,345.60"), 12345.6);
  assert.equal(parseNumber("abc"), null);
});

test("adds only what is new, including equal rounds in a row", () => {
  const tail = [1.2, 3, 1.5, 9, 2, 2];
  assert.deepEqual(newRounds(tail, tail), []);
  assert.deepEqual(newRounds(tail, [...tail, 2]), [2]);
  assert.deepEqual(newRounds(tail, [...tail, 2, 2, 7]), [2, 2, 7]);
  assert.deepEqual(newRounds(tail, tail.slice(0, -1)), [], "an old picture adds nothing");
  assert.equal(newRounds(tail, [4, 5, 6, 7, 8, 9]), null, "unrelated rounds are not joined");
});

test("long random runs are rebuilt without loss or repeats, whatever the jumps", () => {
  for (let run = 0; run < 300; run++) {
    const truth = Array.from({ length: 400 }, () => Math.max(1, Math.floor(97 / (1 - Math.random())) / 100));
    let streams = [];
    const saved = [];
    for (let end = 60; end <= truth.length; end += Math.floor(Math.random() * 20)) {
      const result = mergeSnapshot(streams, truth.slice(end - 60, end).reverse(), { at: end, newId: () => `s${streams.length}` });
      streams = result.streams;
      result.added.forEach((m, i) => (saved[result.firstIndex + i] = m));
    }
    assert.equal(streams.length, 1);
    assert.deepEqual(saved, truth.slice(0, saved.length));
    assert.ok(saved.length > 380);
  }
});

test("another room gets its own stream, and coming back continues the first", () => {
  const room = (n) => Array.from({ length: 60 }, (_, i) => 1 + ((i * 37 + n * 11) % 97) / 100);
  let id = 0;
  const step = (streams, seen, at) => mergeSnapshot(streams, [...seen].reverse(), { at, newId: () => `s${id++}` });
  const a = step([], room(1), 1);
  const b = step(a.streams, room(2).map((m) => m + 5), 2);
  assert.ok(b.isNew);
  const back = step(b.streams, [...room(1).slice(1), 44], 3);
  assert.equal(back.streamId, a.streamId);
  assert.equal(back.firstIndex, 60);
  assert.deepEqual(back.added, [44]);
});

test("a round seen by two copies of the extension is counted once", () => {
  const truth = Array.from({ length: 300 }, () => Math.max(1, Math.floor(97 / (1 - Math.random())) / 100));
  const seen = (stream, from, to) => truth.slice(from, to).map((m, idx) => ({ stream, idx, m, at: (from + idx) * 20_000 }));
  const values = (rounds) => rounds.map(({ m }) => m);
  assert.deepEqual(values(withoutRepeats([...seen("b", 80, 200), ...seen("a", 0, 100)])), truth.slice(0, 200), "a new copy reads the rounds still on the screen");
  assert.deepEqual(values(withoutRepeats([...seen("a", 0, 300), ...seen("b", 25, 290)])), truth, "both left on");
  const apart = [...seen("a", 0, 100), ...seen("b", 150, 300)];
  assert.deepEqual(withoutRepeats(apart), apart, "rounds missed in between change nothing");
});

test("times each rain of free bets and reports it once when it starts and once when it ends", () => {
  const told = [];
  const watch = createRainWatcher((rain) => told.push(rain));
  const [a, b, empty, cancelled] = Array.from({ length: 4 }, () => ({ isConnected: true }));
  const seen = (node, left, amount = 16, open = left > 0) => ({ node, amount, open, left, total: 30 });
  const old = [seen(empty, 0), seen(cancelled, 7, 16, false)];
  watch([...old, seen(a, 30)], 1000);
  watch([...old, seen(a, 12), seen(b, 28, 50)], 2500);
  watch([...old, seen(a, 0), seen(b, 5, 50, false)], 5200); // no button any more: this player already took a place
  watch([...old, seen(a, 0)], 5400);
  b.isConnected = false; // scrolled out of the chat before it was empty
  watch([...old, seen(a, 0)], 5600);
  assert.deepEqual(told.map(({ at, amount, from, left, secs, over }) => [at, amount, from, left, secs, over]), [
    [1000, 16, 30, 30, null, false],
    [2500, 50, 28, 28, null, false],
    [1000, 16, 30, 0, 4.2, true],
    [2500, 50, 28, 5, null, true]
  ]);
});

test("records a round from opening to crash and keeps late cash-outs", () => {
  const recorder = createRecorder();
  const at = (t, open, total, paid) => recorder.observe({ open, total, paid, players: 9 }, t);
  at(0, 50, 100, 20);
  recorder.crash(100);
  at(5000, 0, 0, 0);
  at(5500, 80, 80, 0);
  at(6000, 78, 78, 0);
  at(9000, 60, 78, 300);
  const round = recorder.crash(9500);
  at(9600, 58, 78, 340);
  at(12000, 0, 0, 0);
  const { bettingAt, firstCashoutAt, bets, open, paid, timeline, at: crashedAt } = summarize(round);
  assert.deepEqual([bettingAt, firstCashoutAt, crashedAt, bets, open, paid], [5000, 9000, 9500, 78, 58, 340]);
  assert.deepEqual(timeline.map((row) => row[0]), [0, 500, 1000, 4000, 4600]);
});

test("a round joined midway has no opening time", () => {
  const recorder = createRecorder();
  recorder.observe({ open: 5, total: 9, paid: 3, players: 4 }, 10);
  const round = summarize(recorder.crash(20));
  assert.deepEqual([round.bettingAt, round.firstCashoutAt, round.timeline, round.bets], [null, null, null, 9]);
});

test("reloads after a silence, sooner after a disconnection, and slows down", () => {
  const base = { game: { openedAt: 0 }, lastRoundAt: minutes(10), disconnectedAt: null, reloads: { count: 0, at: null } };
  assert.equal(nextReloadAt(base), minutes(15));
  assert.equal(nextReloadAt({ ...base, disconnectedAt: minutes(11) }), minutes(12));
  assert.equal(nextReloadAt({ ...base, reloads: { count: 1, at: minutes(15) } }), minutes(25));
  assert.equal(nextReloadAt({ ...base, reloads: { count: 9, at: minutes(100) } }), minutes(130));
  assert.equal(isQuiet({ ...base, game: { openedAt: minutes(60) } }, minutes(61)), false, "a game just opened is not silent");
});

test("only accepts a Neon key", () => {
  assert.equal(endpointFor("postgresql://u:p@ep-x-1.c-9.eu-central-1.aws.neon.tech/db"), "https://api.c-9.eu-central-1.aws.neon.tech/sql");
  assert.throws(() => endpointFor("postgresql://u:p@evil.example/db"));
});
