// A new copy starts with the rounds that come inside the package: node test/earlier.js [folder for screenshots]
import assert from "node:assert/strict";
import { join } from "node:path";
import { streamOf } from "../lib/merge.js";
import { createDraw, launchCopy, play } from "./launch.js";

const { fair } = createDraw();
const rounds = Array.from({ length: 1200 }, (_, idx) => ({ stream: "a", idx, at: Date.now() - (1200 - idx) * 20_000, live: idx >= 25, m: fair() }));
const { openPanel, reload, errors, close } = await launchCopy({ earlier: { streams: [streamOf(rounds)], rounds } });
try {
  let panel = await openPanel();
  const total = (n) => panel.locator("#total", { hasText: new RegExp(`^${n}$`) }).waitFor();
  const saved = () =>
    panel.evaluate(async () => {
      const { allRounds, countPending } = await import("./lib/db.js");
      const rounds = await allRounds();
      return { total: rounds.length, streams: new Set(rounds.map(({ stream }) => stream)).size, toSend: await countPending() };
    });
  await total(1200);
  await panel.getByText("· 1175 vistas ao vivo").waitFor();

  // The game still shows 22 of those rounds and 3 new ones: only the 3 are added, and the light does not wait for 500 more.
  await play(panel, [...rounds.slice(-22).map(({ m }) => m), 1.5, 3, 1.2]);
  await panel.getByText(/^Analisei 216 oportunidades em 1.203 rondas/).waitFor();
  assert.deepEqual(await saved(), { total: 1203, streams: 1, toSend: 3 });
  const installs = () => panel.evaluate(async () => (await chrome.storage.local.get("events")).events.filter(({ kind }) => kind === "installed").map(({ detail }) => detail));
  const version = await panel.evaluate(() => `versão ${chrome.runtime.getManifest().version}`);
  assert.deepEqual(await installs(), [version]);
  if (process.argv[2]) await panel.screenshot({ path: join(process.argv[2], "earlier.png") });

  // Loading the extension again brings nothing twice.
  await reload();
  panel = await openPanel();
  await total(1203);
  assert.deepEqual(await saved(), { total: 1203, streams: 1, toSend: 3 });
  assert.deepEqual(await installs(), [version, version]);
  assert.deepEqual(errors, []);
  console.log("ok earlier rounds");
} finally {
  await close();
}
