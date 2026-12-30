// Loads the real extension in Chromium against the stand-in game: node test/e2e.js [folder for screenshots]
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = resolve(import.meta.dirname, "..");
const shots = process.argv[2];
const profile = mkdtempSync(join(tmpdir(), "aviator-"));
const game = readFileSync(join(root, "test/fake-game.html"), "utf8");
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  ...(process.env.HTTPS_PROXY && { proxy: { server: process.env.HTTPS_PROXY } }),
  args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`]
});

try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const id = new URL(worker.url()).host;
  let host = "jogo.example.net";
  let query = "room=a";
  await context.route("https://www.888bets.co.mz/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<h1>888bets</h1><iframe src="https://${host}/?${query}" style="width:900px;height:600px"></iframe>`
    })
  );
  for (const url of ["https://aviator-next.spribegaming.com/**", "https://jogo.example.net/**"])
    await context.route(url, (route) => route.fulfill({ contentType: "text/html", body: game }));

  const panel = await context.newPage();
  await panel.setViewportSize({ width: 380, height: 1000 });
  await panel.goto(`chrome-extension://${id}/panel.html`);
  await panel.getByText("À espera do Aviator").waitFor();
  // Its rounds reach Neon at once: a client marked in test_clients beforehand is never taken for a real one.
  if (process.env.TEST_CLIENT) await panel.evaluate((clientId) => chrome.storage.local.set({ clientId }), process.env.TEST_CLIENT);
  if (shots) await panel.screenshot({ path: join(shots, "waiting.png") });

  const saved = () =>
    panel.evaluate(async () => {
      const { allRounds } = await import("./lib/db.js");
      const { clientId } = await chrome.storage.local.get("clientId");
      return { clientId, rounds: await allRounds() };
    });
  const page = await context.newPage();
  const frame = () => page.frames().find((f) => f.url().includes("spribegaming"));
  const truth = () => frame().evaluate((room) => JSON.parse(localStorage.getItem(`room-${room}`)), new URLSearchParams(query).get("room"));
  const open = async (next) => {
    query = next;
    await page.goto("https://www.888bets.co.mz/aviator");
  };
  let touched = [];
  const leave = async () => {
    await wait(1500);
    touched = touched.concat(await frame().evaluate(() => window.touched));
  };

  await open("room=z");
  await panel.getByRole("button", { name: "Autorizar jogo.example.net" }).waitFor({ timeout: 8_000 });
  host = "aviator-next.spribegaming.com";

  // Chrome kills the background worker whenever it likes; nothing may be lost.
  const devtools = await context.newCDPSession(panel);
  const statuses = [];
  devtools.on("ServiceWorker.workerVersionUpdated", ({ versions }) => statuses.push(...versions.map((v) => v.runningStatus)));
  await devtools.send("ServiceWorker.enable");
  await open("room=a");
  for (let i = 0; i < 3; i++) {
    await wait(4_000);
    await devtools.send("ServiceWorker.stopAllWorkers");
  }
  const stops = statuses.filter((status) => status === "stopped").length;
  assert.ok(stops >= 2, `the worker was stopped ${stops} times: ${statuses}`);
  await leave();
  await open("room=a&missed=7");
  await wait(6_000);
  await leave();
  await open("room=b");
  await wait(6_000);
  await frame().evaluate(() => (window.halt = true));
  await wait(4_000);
  const roomB = await truth();
  await leave();
  await open("room=a&rain=1");
  await wait(5_000);
  await frame().evaluate(() => (window.halt = true));
  await wait(4_000);
  const roomA = await truth();

  const { rains } = await panel.evaluate(() => chrome.storage.local.get("rains"));
  assert.deepEqual(rains.map(({ amount, total, left, over }) => [amount, total, left, over]), [[16, 30, 0, true], [8, 3, 0, true]], "both chats are read, old rains are not");
  assert.ok(rains.every(({ secs }) => secs > 0.5 && secs < 4), JSON.stringify(rains));

  const { clientId, rounds } = await saved();
  const streams = Map.groupBy(rounds, (r) => r.stream);
  const [a, b] = [...streams.values()].sort((x, y) => y.length - x.length);
  assert.equal(streams.size, 2, "one stream per room");
  assert.deepEqual(a.map((r) => r.m), roomA.map((r) => r.m), "room A is complete and in order");
  assert.deepEqual(b.map((r) => r.m), roomB.map((r) => r.m), "room B is complete and in order");

  const live = a.filter((r) => r.live);
  assert.ok(live.length >= 6, `only ${live.length} live rounds`);
  for (const r of live) {
    const real = roomA[r.idx];
    assert.deepEqual([r.bets, r.open, r.paid, r.players], [real.total, real.open, real.paid, real.players], `round ${r.idx}`);
    assert.ok(r.topBets.length === 12);
    if (r.timeline) {
      const [start, stillIn, bets] = r.timeline[0];
      assert.ok(r.bettingAt < r.at && start === 0 && stillIn === bets && bets < real.total, "starts while betting is open");
      assert.deepEqual(r.timeline.at(-1).slice(1), [real.open, real.total, real.paid, real.players]);
    }
  }
  assert.ok(live.filter((r) => r.timeline).length >= live.length - 4, "most live rounds are seen from the opening");
  touched = touched.concat(await frame().evaluate(() => window.touched));
  assert.deepEqual(touched, [], "the extension never clicks or types");

  const pending = await panel.evaluate(async () => (await import("./lib/db.js")).countPending());
  assert.equal(pending, 0, "with the panel open every flight goes out by itself");
  await panel.getByRole("button", { name: "Enviar agora" }).click();
  await panel.getByText(/^Tudo enviado/).waitFor({ timeout: 40_000 });
  await panel.getByRole("heading", { name: "A recolher" }).waitFor();
  if (shots) await panel.screenshot({ path: join(shots, "collecting.png"), fullPage: true });
  await panel.getByText("Não entrar ainda").waitFor();
  await panel.getByText(/^Estou a recolher e a analisar: 1\d\d de 500 rondas\.$/).waitFor();
  await panel.getByRole("tab", { name: "Palpites" }).click();
  await panel.getByText(/^Vi 2 nas últimas 24 horas, de 8,00 a 16,00 MZN\. Metade esgotou em [1-4] s ou menos\.$/).waitFor();
  await panel.getByRole("tab", { name: "Recolha" }).click();

  await frame().evaluate(() => window.disconnect());
  await panel.getByText("O jogo desligou").waitFor({ timeout: 10_000 });
  if (shots) await panel.screenshot({ path: join(shots, "disconnected.png") });
  const reloaded = page.waitForEvent("load", { timeout: 15_000 });
  await panel.evaluate(async () => {
    const past = Date.now() - 600_000;
    const { game } = await chrome.storage.local.get("game");
    await chrome.storage.local.set({ disconnectedAt: past, lastRoundAt: past, game: { ...game, openedAt: past } });
    await chrome.alarms.create("watch", { when: Date.now() + 100, periodInMinutes: 1 });
  });
  await reloaded;
  await panel.getByRole("heading", { name: "A recolher" }).waitFor({ timeout: 20_000 });

  await page.close();
  await panel.getByText("À espera do Aviator").waitFor({ timeout: 10_000 });
  await panel.getByRole("button", { name: "Enviar agora" }).click();
  await panel.getByText(/^Tudo enviado/).waitFor({ timeout: 40_000 });
  const final = await saved();
  console.log(JSON.stringify({ clientId, saved: final.rounds.length, live: final.rounds.filter((r) => r.live).length, stops }));
} finally {
  await context.close();
  rmSync(profile, { recursive: true, force: true });
}
