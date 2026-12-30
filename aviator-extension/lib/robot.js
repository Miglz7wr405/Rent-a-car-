import { CONDITIONS } from "./ideas.js";
import { pays } from "./stats.js";

// What the robot can say about a flight: 1 means that it falls before 2x, the others that it goes past that value.
export const CALLS = [1, 2, 3, 4, 5, 10];
export const WARM_UP = 300;
const ENOUGH_ALIKE = 30;

const right = (m, call) => (call === 1 ? m < 2 : pays(m, call));

// Says where each flight will get to. It takes every known condition that holds right now, looks at what came after it
// in the past, and calls the value that stands out the most from normal.
export function createRobot() {
  const total = { n: 0, wins: CALLS.map(() => 0) };
  const alike = CONDITIONS.slice(1).map(([name, when]) => ({ name, when, n: 0, wins: CALLS.map(() => 0) }));
  const add = (row, hits) => {
    row.n++;
    hits.forEach((hit, i) => (row.wins[i] += hit));
  };

  return {
    learn({ m, before }) {
      const hits = CALLS.map((call) => Number(right(m, call)));
      add(total, hits);
      for (const row of alike) if (row.when(before)) add(row, hits);
    },
    call(context) {
      if (!context || total.n < WARM_UP) return null;
      let best = null;
      for (const { name, when, n, wins } of alike) {
        if (n < ENOUGH_ALIKE || !when(context)) continue;
        for (const [i, value] of CALLS.entries()) {
          const normal = total.wins[i] / total.n;
          const strength = normal && (wins[i] / n - normal) / Math.sqrt((normal * (1 - normal)) / n);
          if (!best || strength > best.strength) best = { value, reason: name, share: wins[i] / n, normal, strength };
        }
      }
      return best;
    }
  };
}

// Lets the robot call every round with only the rounds before it. Returns the calls and the robot, ready for the next round.
export function proveRobot(steps) {
  const robot = createRobot();
  const calls = [];
  for (const step of steps) {
    const call = step.before && robot.call(step.before);
    if (call) calls.push({ m: step.m, at: step.at, live: step.live, value: call.value, hit: right(step.m, call.value) });
    robot.learn(step);
  }
  return { calls, robot };
}

// How often each kind of call was right, next to how often it would be right by luck on the same flights.
export function robotScore(calls) {
  const count = (test) => calls.filter(test).length;
  const rows = CALLS.map((value) => ({
    value,
    said: count((call) => call.value === value),
    hits: count((call) => call.value === value && call.hit),
    luck: calls.length ? count(({ m }) => right(m, value)) / calls.length : 0
  })).filter(({ said }) => said);
  const total = (amount) => rows.reduce((sum, row) => sum + amount(row), 0);
  return {
    rows,
    n: calls.length,
    hits: total(({ hits }) => hits),
    expected: total(({ said, luck }) => said * luck),
    spread: Math.sqrt(total(({ said, luck }) => said * luck * (1 - luck)))
  };
}

// Pretend money: the same stake on every call, except when the robot says that the flight falls before 2x.
export const robotProfit = (calls, stake) =>
  calls.reduce((sum, { value, hit }) => sum + (value === 1 ? 0 : hit ? stake * (value - 1) : -stake), 0);
