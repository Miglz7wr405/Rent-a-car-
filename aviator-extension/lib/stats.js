import { CONDITIONS } from "./ideas.js";

export const LOWEST = 1.01; // the lowest exit that pays anything
export const TARGETS = [LOWEST, 1.07, 1.2, 1.5, 2, 3, 5, 10];
export const MIN_ROUNDS = 500;
const TRAIN_SHARE = 0.7;
const MIN_TRAIN = 50;
const MIN_TEST = 30;
const RISK = 0.05;
const PROOF = 0.0001; // asked again after every round, pure luck got this far in none of 221 drawn nights
const LOOK_BACK = 3;
const ENOUGH_ALIKE = 40;
const WARM_UP = 300;
const MINUTE = 60_000;
const TO_TAKEOFF = 8_700; // from a crash to the next takeoff, measured on the first night
const PINKS_KEPT = 40; // minutes; no rule looks further back
const HOUR = 184; // rounds in one hour, measured on the first night
const LATELY = 100; // rounds that say what a normal crowd or payout is

// The plane leaves just before the value it shows, so an exit set to that very value is lost. The game's rules say so,
// and the first night agrees: about 44 such exits were expected and none was paid.
export const pays = (m, exit) => m > exit;

export const colourOf = (m) => (m < 2 ? "blue" : m < 10 ? "purple" : "pink");

// Where a value stands among the latest ones, from 0 (the lowest) to 1.
function standing(latest, value) {
  const known = latest.filter((other) => other != null);
  if (value == null || known.length < LATELY / 2) return undefined;
  return known.filter((other) => other < value).length / known.length;
}

// Everything the next round can be judged by, given what was known before this one.
function contextAfter(before, { m, at, live, bets, open, paid }, latest) {
  const colour = colourOf(m);
  // Rounds read from the on-screen history have no time of their own.
  const minute = live ? Math.floor((at + TO_TAKEOFF) / MINUTE) : undefined;
  const pink = live && colour === "pink" ? [{ minute: Math.floor(at / MINUTE), digits: sumOfDigits(m) }] : [];
  return {
    m,
    colour,
    last: [colour, ...(before?.last ?? [])].slice(0, LOOK_BACK),
    blues: colour === "blue" ? (before?.blues ?? 0) + 1 : 0,
    purples: colour === "purple" ? (before?.purples ?? 0) + 1 : 0,
    dry: colour === "pink" ? 0 : (before?.dry ?? 0) + 1,
    // Not a number until the first one is seen, so no rule can match before that.
    sincePink: colour === "pink" ? 0 : before?.sincePink + 1,
    sinceOne: m < LOWEST ? 0 : before?.sinceOne + 1,
    stayed: bets ? open / bets : undefined,
    crowd: standing(latest.map((round) => round.bets), bets),
    payout: standing(latest.map((round) => round.paid), paid),
    minute,
    hour: live ? new Date(at + TO_TAKEOFF).getHours() : undefined,
    pinks: [...(before?.pinks ?? []), ...pink].filter((p) => !live || minute - p.minute <= PINKS_KEPT)
  };
}

const sumOfDigits = (m) => [...m.toFixed(2)].reduce((sum, digit) => sum + (Number(digit) || 0), 0);

// Puts rounds in playing order and attaches what was known before and after each one, never looking across two streams.
export function inOrder(rounds) {
  const streams = new Map();
  for (const round of rounds) {
    if (!streams.has(round.stream)) streams.set(round.stream, []);
    streams.get(round.stream).push(round);
  }
  for (const list of streams.values()) list.sort((a, b) => a.idx - b.idx);
  return [...streams.values()]
    .sort((a, b) => a[0].at - b[0].at)
    .flatMap((list) => {
      let before = null;
      return list.map((round, i) => {
        const after = contextAfter(before, round, list.slice(Math.max(0, i - LATELY), i));
        const step = { m: round.m, at: round.at, live: round.live, before, after };
        before = after;
        return step;
      });
    });
}

// What is known right now, before the next round of the room being watched.
export const nextContext = (steps) => steps.reduce((a, b) => (!a || b.at >= a.at ? b : a), null)?.after ?? null;

const average = (wins, n, target) => (n ? (wins / n) * target - 1 : 0);

// 95% Wilson interval, as centre-free half width around the measured share.
function margin(wins, n) {
  const z = 1.96;
  const p = wins / n;
  return (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
}

export function chances(steps) {
  const n = steps.length;
  return TARGETS.map((target) => {
    const wins = steps.filter(({ m }) => pays(m, target)).length;
    return { target, n, chance: n ? wins / n : 0, margin: n ? margin(wins, n) : 0, needed: 1 / target, average: average(wins, n, target) };
  });
}

const logFactorials = [0];
function logFactorial(n) {
  for (let i = logFactorials.length; i <= n; i++) logFactorials[i] = logFactorials[i - 1] + Math.log(i);
  return logFactorials[n];
}

// Chance of at least `wins` hits in n bets if each one hits with probability p.
export function luck(wins, n, p) {
  let total = 0;
  for (let k = wins; k <= n; k++) {
    total += Math.exp(logFactorial(n) - logFactorial(k) - logFactorial(n - k) + k * Math.log(p) + (n - k) * Math.log(1 - p));
  }
  return Math.min(1, total);
}

// Looks for profit in the first 70% of the rounds and only believes what repeats in the last 30%.
// `passed` are clues that may still be luck. `proven` are the ones worth acting on.
export function study(steps) {
  const cut = Math.floor(steps.length * TRAIN_SHARE);
  const tested = CONDITIONS.length * TARGETS.length;
  if (steps.length < MIN_ROUNDS) return { ready: false, n: steps.length, tested, promising: 0, passed: [], proven: [] };

  const [found, fresh] = [steps.slice(0, cut), steps.slice(cut)].map((part) =>
    CONDITIONS.flatMap(([name, when]) => {
      const results = part.filter(({ before }) => when(before)).map(({ m }) => m);
      return TARGETS.map((target) => ({ name, target, n: results.length, wins: results.filter((m) => pays(m, target)).length }));
    })
  );
  const promising = fresh.filter((_, i) => found[i].n >= MIN_TRAIN && average(found[i].wins, found[i].n, found[i].target) > 0);
  const passed = promising
    .map((idea) => ({ ...idea, average: average(idea.wins, idea.n, idea.target), luck: idea.n ? luck(idea.wins, idea.n, 1 / idea.target) : 1 }))
    .filter((idea) => idea.n >= MIN_TEST && idea.luck < RISK / promising.length);
  const proven = passed.filter((idea) => idea.luck < PROOF / promising.length);
  return { ready: true, n: steps.length, tested, promising: promising.length, passed, proven };
}

const backFrom = (m, exits) => exits.reduce((sum, exit) => sum + (pays(m, exit) ? exit : 0), 0);

// How a way of playing did over all the rounds. A round counts as a win when its first exit is reached.
export function record(steps, { exits, when }) {
  const played = steps.filter(({ before }) => when(before));
  const back = played.reduce((sum, { m }) => sum + backFrom(m, exits), 0);
  return {
    n: played.length,
    wins: played.filter(({ m }) => pays(m, exits[0])).length,
    average: played.length ? back / played.length - exits.length : 0
  };
}

// Replays the collected rounds with pretend money.
export function simulate(steps, { exits, when, grow = 1 }, { stake, bank }) {
  let balance = bank;
  let lowest = bank;
  let bet = stake;
  let bets = 0;
  let wins = 0;
  let brokeAt = null;
  const curve = [[0, bank]];
  for (const [i, { m, before }] of steps.entries()) {
    if (!when(before)) continue;
    const short = () => bet * exits.length > balance + 1e-9;
    if (short()) bet = stake; // too little for the raised bet, so it starts again with what is left
    if (short()) {
      brokeAt = i + 1;
      break;
    }
    bets++;
    const won = pays(m, exits[0]);
    if (won) wins++;
    balance += bet * (backFrom(m, exits) - exits.length);
    bet = won ? stake : bet * grow;
    lowest = Math.min(lowest, balance);
    curve.push([i + 1, balance]);
  }
  return { balance, result: balance - bank, lowest, bets, wins, brokeAt, curve };
}

// The tip is the furthest exit that was paid at least `wanted` of the time, over all rounds. Looking only at the rounds
// that followed the same colours made the promised chance about 4 times less exact on the first night.
export function createTipster() {
  const seen = []; // from the highest to the lowest
  const countAbove = (value) => {
    let [low, high] = [0, seen.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (seen[middle] > value) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  return {
    learn: ({ m }) => void seen.splice(countAbove(m), 0, m),
    tip(wanted) {
      const n = seen.length;
      if (!n) return null;
      const target = Math.max(LOWEST, (Math.round(seen[Math.ceil(wanted * n) - 1] * 100) - 1) / 100);
      const wins = countAbove(target);
      return { target, n, chance: wins / n, margin: margin(wins, n) };
    }
  };
}

// What playing the same exit in every round of an hour brings, by the game's own recipe: an exit is paid in
// 0.97 / (exit + 0.01) of the rounds. `average` is for a stake of 1.
export function hourOf(exit) {
  const chance = 0.97 / (exit + 0.01);
  const enough = Math.floor(HOUR / exit + 1e-9) + 1;
  return { rounds: HOUR, average: HOUR * (chance * exit - 1), ahead: luck(enough, HOUR, chance) };
}

// Plays the tips over the collected rounds, each one made only with the rounds before it.
export function proveTips(steps, wanted) {
  const tipster = createTipster();
  const played = [];
  for (const [i, step] of steps.entries()) {
    const tip = i >= WARM_UP && step.before ? tipster.tip(wanted) : null;
    if (tip) played.push({ m: step.m, at: step.at, live: step.live, target: tip.target, hit: pays(step.m, tip.target) });
    tipster.learn(step);
  }
  return played;
}

export const profit = (played, stake) => played.reduce((sum, { hit, target }) => sum + (hit ? stake * (target - 1) : -stake), 0);

// The latest colours, as many as there are enough past examples of.
export function familiar(steps, last = []) {
  const examples = (size) => steps.filter(({ before }) => before && last.slice(0, size).every((colour, i) => before.last[i] === colour)).length;
  let size = last.length;
  while (size && examples(size) < ENOUGH_ALIKE) size--;
  return last.slice(0, size);
}

export function coloursAfter(steps, after) {
  const tally = { blue: 0, purple: 0, pink: 0 };
  for (const { m, before } of steps) if (after.every((colour, i) => before?.last[i] === colour)) tally[colourOf(m)]++;
  return tally;
}

// Chance of a difference this big between the two colour splits if nothing were going on.
export function sameColours(part, whole) {
  const [n, all] = [part, whole].map((t) => t.blue + t.purple + t.pink);
  const score = Object.keys(whole).reduce((sum, key) => {
    const expected = (whole[key] / all) * n;
    return expected ? sum + (part[key] - expected) ** 2 / expected : sum;
  }, 0);
  return Math.exp(-score / 2);
}

// Bets everything on every tip until the goal is reached or the money is gone, then starts again with new money.
export function challenge(played, start, goal) {
  const games = { won: 0, lost: 0, balance: start, tips: 0, put: 0, out: 0 };
  for (const { m, target } of played) {
    if (!games.tips) games.put += start;
    games.tips++;
    const exit = Math.min(target, Math.ceil((goal / games.balance) * 100 - 1e-9) / 100);
    games.balance = pays(m, exit) ? Math.round(games.balance * exit * 100) / 100 : 0;
    if (games.balance && games.balance < goal) continue;
    if (games.balance) games.won++;
    else games.lost++;
    games.out += games.balance;
    Object.assign(games, { balance: start, tips: 0 });
  }
  return { ...games, result: games.out + (games.tips ? games.balance : 0) - games.put };
}
