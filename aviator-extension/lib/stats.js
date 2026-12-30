export const TARGETS = [1.07, 1.2, 1.5, 2, 3, 5, 10];
export const MIN_ROUNDS = 500;
const TRAIN_SHARE = 0.7;
const MIN_TRAIN = 50;
const MIN_TEST = 30;
const RISK = 0.05;

export const colourOf = (m) => (m < 2 ? "blue" : m < 10 ? "purple" : "pink");

// Everything here is known before the next round starts. The list is fixed in advance: adding ideas after
// looking at the data would make luck look like a pattern.
const CONDITIONS = [
  ["sempre", () => true],
  ["depois de azul", (b) => b?.colour === "blue"],
  ["depois de roxo", (b) => b?.colour === "purple"],
  ["depois de rosa", (b) => b?.colour === "pink"],
  ["depois de 2 azuis seguidos", (b) => b?.blues >= 2],
  ["depois de 3 azuis seguidos", (b) => b?.blues >= 3],
  ["depois de 4 azuis seguidos", (b) => b?.blues >= 4],
  ["depois de 5 azuis seguidos", (b) => b?.blues >= 5],
  ["depois de 10 rondas sem rosa", (b) => b?.dry >= 10],
  ["depois de 20 rondas sem rosa", (b) => b?.dry >= 20],
  ["depois de uma queda até 1.10x", (b) => b?.m <= 1.1],
  ["quando a maioria ficou dentro na queda anterior", (b) => b?.stayed >= 0.6],
  ["quando quase todos saíram antes da queda anterior", (b) => b?.stayed <= 0.3]
];
const condition = (name) => CONDITIONS.find(([label]) => label === name)[1];

export const STRATEGIES = [
  { name: "Sempre 1.07x", target: 1.07, when: condition("sempre") },
  { name: "Sempre 1.50x", target: 1.5, when: condition("sempre") },
  { name: "Sempre 2x", target: 2, when: condition("sempre") },
  { name: "Sempre 10x", target: 10, when: condition("sempre") },
  { name: "2x depois de 3 azuis", target: 2, when: condition("depois de 3 azuis seguidos") },
  { name: "10x depois de 20 sem rosa", target: 10, when: condition("depois de 20 rondas sem rosa") },
  { name: "2x a dobrar quando perde", target: 2, when: condition("sempre"), double: true }
];

// Puts rounds in playing order and attaches what came before each one, never looking across two streams.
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
      return list.map(({ m, bets, open }) => {
        const step = { m, before };
        const colour = colourOf(m);
        before = {
          m,
          colour,
          blues: colour === "blue" ? (before?.blues ?? 0) + 1 : 0,
          dry: colour === "pink" ? 0 : (before?.dry ?? 0) + 1,
          stayed: bets ? open / bets : undefined
        };
        return step;
      });
    });
}

// What is known right now, before the next round of the room being watched.
export function nextContext(rounds) {
  const latest = rounds.reduce((a, b) => (!a || b.at > a.at ? b : a), null);
  if (!latest) return null;
  const room = rounds.filter(({ stream }) => stream === latest.stream);
  return inOrder([...room, { stream: latest.stream, idx: Infinity, at: latest.at, m: 1 }]).at(-1).before;
}

export const holds = (name, context) => condition(name)(context);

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
    const wins = steps.filter(({ m }) => m >= target).length;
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
export function study(steps) {
  const cut = Math.floor(steps.length * TRAIN_SHARE);
  const count = (list, when, target) => {
    const played = list.filter(({ before }) => when(before));
    return { n: played.length, wins: played.filter(({ m }) => m >= target).length };
  };
  const ideas = CONDITIONS.flatMap(([name, when]) => TARGETS.map((target) => ({ name, when, target })));
  if (steps.length < MIN_ROUNDS) return { ready: false, n: steps.length, tested: ideas.length, promising: 0, passed: [] };

  const promising = ideas.filter(({ when, target }) => {
    const { n, wins } = count(steps.slice(0, cut), when, target);
    return n >= MIN_TRAIN && average(wins, n, target) > 0;
  });
  const passed = promising
    .map(({ name, when, target }) => {
      const { n, wins } = count(steps.slice(cut), when, target);
      return { name, target, n, wins, average: average(wins, n, target), luck: n ? luck(wins, n, 1 / target) : 1 };
    })
    .filter((idea) => idea.n >= MIN_TEST && idea.luck < RISK / promising.length);
  return { ready: true, n: steps.length, tested: ideas.length, promising: promising.length, passed };
}

// Replays the collected rounds with pretend money.
export function simulate(steps, { target, when, double }, { stake, bank }) {
  let balance = bank;
  let lowest = bank;
  let bet = stake;
  let bets = 0;
  let wins = 0;
  let brokeAt = null;
  const curve = [[0, bank]];
  for (const [i, { m, before }] of steps.entries()) {
    if (!when(before)) continue;
    if (bet > balance + 1e-9) {
      brokeAt = i + 1;
      break;
    }
    bets++;
    const won = m >= target;
    if (won) wins++;
    balance += won ? bet * (target - 1) : -bet;
    bet = double && !won ? bet * 2 : stake;
    lowest = Math.min(lowest, balance);
    curve.push([i + 1, balance]);
  }
  return { balance, result: balance - bank, lowest, bets, wins, brokeAt, curve };
}
