import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");

// Opens the panel of a copy without the Neon key: nothing from here may reach the real rounds.
export async function launchCopy({ earlier } = {}) {
  const [root, profile] = ["aviator-copy-", "aviator-"].map((name) => mkdtempSync(join(tmpdir(), name)));
  cpSync(resolve(import.meta.dirname, ".."), root, { recursive: true, filter: (path) => !/config\.json$|\/test(\/|$)/.test(path) });
  if (earlier) writeFileSync(join(root, "earlier.json"), JSON.stringify(earlier));
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: true,
    args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`]
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const { host: id } = new URL(worker.url());
  const errors = [];
  const openPanel = async () => {
    const panel = await context.newPage();
    panel.on("pageerror", (error) => errors.push(error.message));
    await panel.setViewportSize({ width: 360, height: 1200 });
    panel.setDefaultTimeout(8_000);
    await panel.goto(`chrome-extension://${id}/panel.html`);
    return panel;
  };
  // What the ↻ button does. Chrome keeps the extension on only in developer mode.
  const reload = async () => {
    const page = await context.newPage();
    await page.goto("chrome://extensions");
    await page.evaluate(async (id) => {
      await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
      await chrome.developerPrivate.reload(id);
    }, id);
    await page.close();
  };
  const close = async () => {
    await context.close();
    for (const folder of [profile, root]) rmSync(folder, { recursive: true, force: true });
  };
  return { openPanel, reload, errors, close };
}

// Speaks for the game page: the rounds on its screen, oldest first, and what was seen of the last one.
export const play = (panel, values, round = null) =>
  panel.evaluate((message) => chrome.runtime.sendMessage(message), { type: "history", values: values.toReversed(), at: Date.now(), round });

// Results drawn like the game's own.
export function createDraw(seed = 7) {
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  return { next, fair: () => Math.max(1, Math.floor(97 / (1 - next())) / 100) };
}
