import { allRounds, countPending, markSent, pendingRounds, saveRounds } from "./lib/db.js";
import { isQuiet, nextReloadAt } from "./lib/guard.js";
import { flights, judge } from "./lib/light.js";
import { mergeSnapshot } from "./lib/merge.js";
import { sendEvents, sendRounds } from "./lib/neon.js";
import { proveRobot } from "./lib/robot.js";
import { colourOf, inOrder, nextContext, study } from "./lib/stats.js";

const SEND_EVERY = 10 * 60_000;
const SEND_AT_ONCE = 60;
const URGENT = ["light", "installed"];
const WATCHED = 10_000; // the open panel asks for news every 2 s
const PANEL_FIRST = 300;
const BATCH = 100;
const RAINS_KEPT = 400;
const COLLECTOR = ["lib/read.js", "lib/record.js", "content.js"];

const EMPTY = {
  clientId: null,
  guard: true,
  streams: [],
  tally: { blue: 0, purple: 0, pink: 0, live: 0 },
  game: null,
  lastRoundAt: null,
  lastRound: null,
  disconnectedAt: null,
  reloads: { count: 0, at: null },
  warned: false,
  sent: { at: null, error: null },
  events: [],
  rains: [],
  frames: [],
  light: null
};

// One job at a time: Chrome can stop this worker whenever it is idle, so every job reads the state, changes it and saves it.
let queue = Promise.resolve();
function withState(job) {
  const run = queue.then(async () => {
    const state = { ...EMPTY, ...(await chrome.storage.local.get(Object.keys(EMPTY))) };
    state.clientId ??= crypto.randomUUID();
    const result = await job(state);
    await chrome.storage.local.set(state);
    return result;
  });
  queue = run.catch(() => (known = null));
  return run;
}

// What the study needs of every round so far. Read from disk only when Chrome starts this worker or a job fails.
let known = null;
const forStudy = ({ stream, idx, m, at, live, bets, open, paid }) => ({ stream, idx, m, at, live, bets, open, paid });

async function judgeNext(state, added) {
  const said = state.light?.title;
  state.light = null;
  known = known ? [...known, ...added.map(forStudy)] : (await allRounds()).map(forStudy);
  const steps = inOrder(known);
  const context = nextContext(steps);
  state.light = { ...judge(study(steps), context), flights: flights(proveRobot(steps), context) };
  const { tone, title, text } = state.light;
  if (tone !== "good") return chrome.notifications.clear("light");
  if (title === said) return;
  log(state, "light", `${title}. ${text}`);
  await chrome.notifications.create("light", { type: "basic", iconUrl: "icons/128.png", title, message: text, priority: 2 });
}

// A new copy of the extension has nothing saved, so the rounds of the copies before it come inside the package.
async function bringEarlier(state) {
  if ((await allRounds()).length) return;
  const earlier = await packaged("earlier.json");
  if (!earlier) return;
  await markSent(earlier.rounds);
  for (const { m, live } of earlier.rounds) {
    state.tally[colourOf(m)]++;
    if (live) state.tally.live++;
  }
  state.streams = earlier.streams;
  log(state, "earlier", `${earlier.rounds.length} rondas`);
}

function log(state, kind, detail = null) {
  state.events = [...state.events, { uid: crypto.randomUUID(), at: Date.now(), kind, detail }].slice(-300);
}

function showBadge(state) {
  const { game, tally, light } = state;
  const stopped = !game || isQuiet(state, Date.now());
  const enter = !stopped && light?.tone === "good";
  const total = tally.blue + tally.purple + tally.pink;
  const count = total > 9999 ? `${Math.floor(total / 1000)}k` : String(total);
  chrome.action.setBadgeText({ text: stopped ? (total ? "!" : "") : enter ? "SIM" : count });
  chrome.action.setBadgeBackgroundColor({ color: stopped ? "#d03b3b" : enter ? "#1c7c49" : "#20242c" });
  chrome.action.setBadgeTextColor({ color: "#ffffff" });
}

function warn(message) {
  chrome.notifications.create("aviator", {
    type: "basic",
    iconUrl: "icons/128.png",
    title: "Aviator · Recolha",
    message,
    priority: 2,
    requireInteraction: true
  });
}

async function onHistory(state, { values, at, round }, tab) {
  const merged = mergeSnapshot(state.streams, values, { at, newId: () => crypto.randomUUID() });
  if (merged.isNew) log(state, "new-stream", `${values.length} rondas no histórico`);

  const live = Boolean(round) && !merged.isNew && merged.added.length === 1;
  const rounds = merged.added.map((m, i) => ({
    ...(live ? round : { at }),
    stream: merged.streamId,
    idx: merged.firstIndex + i,
    m,
    live
  }));
  if (rounds.length) {
    await saveRounds(rounds);
    for (const { m } of rounds) state.tally[colourOf(m)]++;
    state.lastRoundAt = Date.now();
    state.lastRound = rounds.at(-1);
    state.disconnectedAt = null;
  }
  // Collecting matters more: if the analysis fails, the rounds are kept all the same.
  if (rounds.length || !state.light) await judgeNext(state, rounds).catch((error) => log(state, "judge-failed", String(error)));
  if (live) {
    state.tally.live++;
    state.reloads = { count: 0, at: null };
    if (state.warned) chrome.notifications.clear("aviator");
    state.warned = false;
  }
  state.streams = merged.streams;
  state.frames = [];
  if (!state.game || (state.game.tabId !== tab.id && isQuiet(state, Date.now()))) {
    log(state, "game-open", `versão ${chrome.runtime.getManifest().version}`);
    state.game = { tabId: tab.id, url: tab.url, openedAt: Date.now() };
    chrome.tabs.update(tab.id, { autoDiscardable: false });
  }
  keepAwake(state);
  showBadge(state);
}

function keepAwake({ guard, game }) {
  if (guard && game) chrome.power.requestKeepAwake("display");
  else chrome.power.releaseKeepAwake();
}

function gameClosed(state) {
  log(state, "game-closed");
  state.game = null;
  state.disconnectedAt = null;
  state.light = null;
  chrome.notifications.clear("light");
  keepAwake(state);
  showBadge(state);
}

const samePage = (a, b) => {
  try {
    const [x, y] = [new URL(a), new URL(b)];
    return x.origin === y.origin && x.pathname === y.pathname;
  } catch {
    return false;
  }
};

async function watch(state) {
  if (!state.game) return;
  const tab = await chrome.tabs.get(state.game.tabId).catch(() => null);
  if (!tab) return gameClosed(state);
  keepAwake(state);
  showBadge(state);
  const now = Date.now();
  if (!state.guard) return;

  if (isQuiet(state, now) && !state.warned) {
    state.warned = true;
    log(state, "quiet");
    warn("Há mais de 3 minutos sem rondas novas. Vou tentar recarregar o jogo.");
  }
  if (now < nextReloadAt(state)) return;
  state.reloads = { count: state.reloads.count + 1, at: now };
  log(state, "reload", `tentativa ${state.reloads.count}`);
  if (state.reloads.count === 3) warn("O jogo não voltou. Vê se é preciso entrar outra vez na conta.");
  if (samePage(tab.url, state.game.url) || !state.game.url) await chrome.tabs.reload(tab.id);
  else await chrome.tabs.update(tab.id, { url: state.game.url });
}

const packaged = (file) =>
  fetch(chrome.runtime.getURL(file))
    .then((response) => response.json())
    .catch(() => null);

let connection;
async function readConnection() {
  connection ??= (await packaged("config.json"))?.neon ?? null;
  return connection;
}

async function deliver(state, { force = false } = {}) {
  const neon = await readConnection();
  if (!neon) return;
  const waiting = await countPending();
  if (!waiting && !state.events.length) return;
  const recent = state.sent.at && !state.sent.error && Date.now() - state.sent.at < SEND_EVERY;
  const urgent = force || state.events.some(({ kind }) => URGENT.includes(kind));
  if (recent && waiting < SEND_AT_ONCE && !urgent) return;
  try {
    for (let batch; (batch = await pendingRounds(BATCH)).length; ) {
      await sendRounds(neon, state.clientId, batch);
      await markSent(batch);
    }
    await sendEvents(neon, state.clientId, state.events);
    state.events = [];
    state.sent = { at: Date.now(), error: null };
  } catch (error) {
    state.sent = { ...state.sent, error: String(error.message ?? error) };
  }
}

async function summary(state) {
  const { tally, game, guard, lastRoundAt, lastRound, disconnectedAt, reloads, sent, frames, streams, rains, light } = state;
  return {
    tally,
    light,
    guard,
    lastRoundAt,
    lastRound: lastRound && { ...lastRound, timeline: undefined, topBets: undefined },
    disconnected: Boolean(disconnectedAt),
    reloads,
    sent,
    frames,
    rains,
    open: Boolean(game),
    recent: (streams[0]?.tail ?? []).slice(-40).reverse(),
    waiting: await countPending(),
    hasNeon: Boolean(await readConnection())
  };
}

// While someone is watching the panel, each flight goes out as soon as it falls. The panel gets its answer first: it must not wait for the network.
let panelSeenAt = 0;
function deliverSoon() {
  if (Date.now() - panelSeenAt < WATCHED) setTimeout(() => withState((state) => deliver(state, { force: true })), PANEL_FIRST);
}

const handlers = {
  history: async (state, message, sender) => {
    await onHistory(state, message, sender.tab);
    if (!state.sent.at) await deliver(state);
    else deliverSoon();
  },
  disconnected: (state, { reason }) => {
    state.disconnectedAt ??= Date.now();
    log(state, "disconnected", reason);
  },
  frames: (state, { origins }) => {
    state.frames = [...new Set([...state.frames, ...origins])].slice(-20);
  },
  rain: (state, { rain }) => {
    state.rains = [...state.rains.filter(({ id }) => id !== rain.id), rain].slice(-RAINS_KEPT);
    if (rain.over) log(state, "rain", JSON.stringify(rain));
  },
  summary: (state) => {
    panelSeenAt = Date.now();
    return summary(state);
  },
  guard: (state, { on }) => {
    state.guard = on;
    keepAwake(state);
  },
  deliver: (state) => deliver(state, { force: true }),
  allow: async (state, { origin }) => {
    const id = `extra-${new URL(origin).hostname}`;
    await chrome.scripting.unregisterContentScripts({ ids: [id] }).catch(() => {});
    await chrome.scripting.registerContentScripts([
      { id, matches: [`${origin}/*`], js: COLLECTOR, allFrames: true, runAt: "document_idle" }
    ]);
    log(state, "allowed", origin);
  }
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const handle = handlers[message?.type];
  if (!handle) return false;
  withState((state) => handle(state, message, sender)).then(
    (result) => reply({ ok: true, ...result }),
    (error) => reply({ ok: false, error: String(error?.message ?? error) })
  );
  return true;
});

// Creating it again would restart the minute every time the worker wakes up.
chrome.alarms.get("watch").then((alarm) => alarm ?? chrome.alarms.create("watch", { periodInMinutes: 1 }));
chrome.alarms.onAlarm.addListener(() =>
  withState(async (state) => {
    await watch(state);
    await deliver(state);
  })
);

chrome.tabs.onRemoved.addListener((tabId) =>
  withState(async (state) => {
    if (state.game?.tabId !== tabId) return;
    gameClosed(state);
    await deliver(state, { force: true });
  })
);

chrome.runtime.onInstalled.addListener(() =>
  withState((state) => {
    log(state, "installed", `versão ${chrome.runtime.getManifest().version}`);
    return bringEarlier(state);
  })
);

// Tab numbers change when Chrome restarts, so the old one must not be trusted.
chrome.runtime.onStartup.addListener(() => withState((state) => state.game && gameClosed(state)));

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
