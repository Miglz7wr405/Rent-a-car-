// Opens the study view with a pretend night of rounds: node test/study.js [folder for screenshots]
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
// A copy without the Neon key: nothing from here may reach the real rounds.
const root = mkdtempSync(join(tmpdir(), "aviator-copy-"));
cpSync(resolve(import.meta.dirname, ".."), root, { recursive: true, filter: (path) => !/config\.json$|\/test(\/|$)/.test(path) });
const profile = mkdtempSync(join(tmpdir(), "aviator-"));
const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`]
});
try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const panel = await context.newPage();
  const errors = [];
  panel.on("pageerror", (error) => errors.push(error.message));
  await panel.setViewportSize({ width: 360, height: 1200 });
  panel.setDefaultTimeout(8_000);
  await panel.goto(`chrome-extension://${new URL(worker.url()).host}/panel.html`);
  const shot = (name) => process.argv[2] && panel.screenshot({ path: join(process.argv[2], `${name}.png`), fullPage: true });

  await panel.getByRole("tab", { name: "Palpites" }).click();
  await panel.getByText("Ainda faltam rondas parecidas para prever esta. O robô começa depois de 300.").waitFor();
  await panel.getByRole("tab", { name: "Estudo" }).click();
  await panel.getByText("Ainda é cedo para concluir").waitFor();
  await shot("study-empty");

  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const fair = () => Math.max(1, Math.floor(97 / (1 - next())) / 100);
  const add = (rounds) => panel.evaluate(async (rounds) => (await import("./lib/db.js")).markSent(rounds), rounds);
  const night = Array.from({ length: 1200 }, (_, idx) => ({ stream: "a", idx, at: idx * 20_000, live: true, m: fair() }));
  await add(night);
  const wins = night.filter(({ m }) => m > 2).length;
  await panel.getByRole("tab", { name: "Recolha" }).click();
  await panel.getByRole("tab", { name: "Estudo" }).click();
  await panel.getByText("Sem vantagem encontrada").waitFor();
  await panel.getByLabel("Dinheiro no início (MZN)").fill("5000");
  const row = panel.locator("#strategies tr", { hasText: "Sempre 2x" });
  const cells = (await row.locator("td").allTextContents()).map((text) => text.replace(/\s/g, ""));
  const result = (2 * wins - 1200) * 5;
  assert.equal(cells[1], "1200");
  assert.equal(cells[3], `${result > 0 ? "+" : "−"}${Math.abs(result)}`);
  await panel.locator("#chart svg").hover({ position: { x: 120, y: 50 } });
  await panel.getByText(/^Ronda \d/).waitFor();
  await shot("study");

  await panel.getByRole("button", { name: "2x a dobrar quando perde" }).click();
  await panel.getByLabel("Dinheiro no início (MZN)").fill("300");
  await panel.getByText(/o dinheiro acabou na ronda/).waitFor();
  await shot("study-broke");

  const { since } = await panel.evaluate(async () => (await chrome.storage.local.get("prefs")).prefs);
  await add([1.5, 2, 1.2, 44.1, 1.99].map((m, i) => ({ stream: "a", idx: 1200 + i, at: since + i, m, live: true })));
  await panel.getByRole("tab", { name: "Recolha" }).click();
  await panel.getByRole("tab", { name: "Palpites" }).click();
  await panel.locator("#tip-exit", { hasText: "Sair em 1.01x" }).waitFor();
  assert.match(await panel.locator("#robot-call").textContent(), /^(Vai dar 1x|Vai chegar ao (2|3|4|5|10)x)$/);
  assert.match(await panel.locator("#robot-total").textContent(), /^No total acertou \d+ de 904 \(\d\d,\d%\)\. À sorte, nos mesmos voos, dava \d\d,\d% \(±\d,\d%\)\. Não é melhor do que a sorte\. Com apostas de 5,00 MZN: [−+][\d\s,]+ MZN\.$/);
  const said = await panel.locator("#robot-rows tr td:nth-child(2)").allTextContents();
  assert.equal(said.reduce((sum, times) => sum + Number(times), 0), 904); // it had nothing alike to go by once
  assert.equal(await panel.locator("#robot-last li").count(), 8);
  await panel.getByText(/ certos em 5\. Resultado/).waitFor();
  assert.match(await panel.locator("#tip-text").textContent(), /^9[4-6]% de chance .* É o máximo: \d+ voos caíram em 1\.00x ou 1\.01x/);
  const hour = await panel.locator("#tip-facts").textContent();
  assert.match(hour, /1 hora assim \(184 rondas\), em média−3[5-7],\d\d MZNChance de acabar essa hora a ganhar0,1%/);
  await panel.getByText("Ainda não vi nenhuma nas últimas 24 horas.").waitFor();
  await panel.evaluate(() => {
    const rain = { amount: 16, total: 30, from: 30, left: 30, secs: null, over: false };
    return chrome.storage.local.set({ rains: [{ ...rain, id: "old", at: Date.now() - 25 * 3_600_000 }, { ...rain, id: "new", at: Date.now() }] });
  });
  await panel.getByText("Está a chover agora: 16,00 MZN para 30 jogadores. Vai ao chat do jogo.").waitFor();
  await panel.getByText("Vi 1 nas últimas 24 horas, de 16,00 MZN.").waitFor();
  assert.match(await panel.locator("#rules-text").textContent(), /^(\d+ de 16 regras mandam?|Nenhuma das 16 regras manda) entrar na próxima ronda/);
  await shot("tips-max");
  const easy = await panel.locator("#tip-exit").textContent();
  await panel.getByRole("radio", { name: "50%" }).click();
  assert.notEqual(await panel.locator("#tip-exit").textContent(), easy);
  await panel.getByRole("radio", { name: "80%" }).click();
  assert.match(await panel.locator("#score-all").textContent(), /certos em 905 \((7[5-9]|8[0-5])%\)/);
  await panel.getByLabel("Chegar a (MZN)").fill("10");
  await panel.getByText("A meta tem de ser maior").waitFor();
  await panel.getByLabel("Chegar a (MZN)").fill("400");
  await panel.getByRole("radio", { name: "90%" }).click();
  await panel.getByText(/^Agora: \d+,\d\d MZN/).waitFor();
  await panel.getByText(/^Desde o início: \d+ (chegou|chegaram) à meta e \d+ (perdeu|perderam) tudo/).waitFor();
  await shot("tips");
  await panel.getByRole("button", { name: "Recomeçar placar" }).click();
  await panel.getByText("O placar começa na próxima ronda").waitFor();
  assert.equal(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "no sideways scrolling");

  // From here on the panel speaks for the game page: first the rounds on its screen, then each new one.
  const play = (values, round = null) =>
    panel.evaluate((message) => chrome.runtime.sendMessage(message), { type: "history", values: values.toReversed(), at: Date.now(), round });
  const alerts = () => panel.evaluate(async () => [Object.keys(await chrome.notifications.getAll()), await chrome.action.getBadgeText({})]);
  await panel.reload();
  await panel.getByRole("tab", { name: "Palpites", selected: true }).waitFor();
  await panel.getByText("À espera do jogo").waitFor();
  await play([1.5, 3, 1.2, 1.9, 5]);
  await panel.getByText("Não entres", { exact: true }).waitFor();
  await panel.getByText(/^Analisei 216 oportunidades em 1.210 rondas e nenhuma deu lucro provado\.$/).waitFor();
  assert.deepEqual(await alerts(), [[], "5"]);
  await shot("light-red");

  // A game with a habit: after 3 blues most flights go past 2x. The light waits for that moment.
  const past2 = (wanted) => {
    let m;
    do m = fair();
    while (m > 2 !== wanted);
    return m;
  };
  const habit = [];
  for (let i = 0; i < 1800; i++) habit.push(past2(next() < (i > 2 && habit.slice(-3).every((m) => m < 2) ? 0.85 : 0.44)));
  habit.push(5, 1.5, 1.2, 1.9);
  await play(habit);
  await panel.getByText(/^Podes entrar: sair em \d\.\d\dx$/).waitFor();
  assert.deepEqual(await alerts(), [["light"], "SIM"]);
  await shot("light-green");
  await play([...habit, 2.5], { at: Date.now() });
  await panel.getByText("Não entres nesta").waitFor();
  assert.deepEqual(await alerts(), [[], "1810"]);
  await panel.getByRole("tab", { name: "Estudo" }).click();
  await panel.getByText("Há uma oportunidade provada").waitFor();
  assert.deepEqual(errors, []);
  console.log("ok study view", { result });
} finally {
  await context.close();
  for (const folder of [profile, root]) rmSync(folder, { recursive: true, force: true });
}
