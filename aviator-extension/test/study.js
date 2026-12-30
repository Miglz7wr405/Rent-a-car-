// Opens the study view with a pretend night of rounds: node test/study.js [folder for screenshots]
import assert from "node:assert/strict";
import { join } from "node:path";
import { createDraw, launchCopy, play } from "./launch.js";

const { openPanel, errors, close } = await launchCopy();
try {
  const panel = await openPanel();
  const shot = (name) => process.argv[2] && panel.screenshot({ path: join(process.argv[2], `${name}.png`), fullPage: true });

  await panel.getByRole("tab", { name: "Palpites" }).click();
  await panel.getByText("Ainda faltam rondas parecidas para prever esta. O robô começa depois de 300.").waitFor();
  await panel.getByRole("tab", { name: "Estudo" }).click();
  await panel.getByText("Ainda é cedo para concluir").waitFor();
  await shot("study-empty");

  const { next, fair } = createDraw();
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

  const alerts = () => panel.evaluate(async () => [Object.keys(await chrome.notifications.getAll()), await chrome.action.getBadgeText({})]);
  await panel.reload();
  await panel.getByRole("tab", { name: "Palpites", selected: true }).waitFor();
  await panel.getByText("À espera do jogo").waitFor();
  await play(panel, [1.5, 3, 1.2, 1.9, 5]);
  await panel.getByText("Não entrar agora").waitFor();
  await panel.getByText(/^Analisei 216 oportunidades em 1.210 rondas e nenhuma deu lucro provado\.$/).waitFor();
  assert.deepEqual(await alerts(), [[], "5"]);
  const flight = panel.locator("#flight-now");
  assert.match(await flight.textContent(), /^Este foi a 5\.00x\. O próximo pode (não chegar a 2|chegar a (2|3|4|5|10))x\.$/);
  assert.match(await panel.locator("#flight-chance").textContent(), /^\d+% de chance: em 100 voos, isto falha em \d+\.$/);
  assert.match(await panel.locator("#flight-rows tr").first().textContent(), /^\d\d:\d\d5\.00x(chega a (2|3|4|5|10)x (✓|✗)|não chega a 2x ✗)$/);
  assert.equal(await panel.locator("#flight-rows tr").count(), 5);
  assert.match(await panel.locator("#flight-score").textContent(), /^O robô já acertou \d+ de \d+; à sorte seriam \d+\.$/);
  await panel.evaluate(() => {
    window.spoken = [];
    chrome.tts.speak = (text, { lang }) => spoken.push(`${lang} ${text}`);
  });
  const spoken = () => panel.evaluate(() => window.spoken.splice(0));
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
  await panel.getByRole("switch", { name: "Falar em voz alta" }).check();
  assert.deepEqual(await spoken(), ["pt-PT Voz ligada."]);
  await play(panel, habit);
  await panel.getByText(/^Entrar agora: sair em \d\.\d\dx$/).waitFor();
  assert.deepEqual(await alerts(), [["light"], "SIM"]);
  assert.match(await flight.textContent(), /^Este foi a 1\.90x\. Entrar agora: sair em \d\.\d\dx\.$/, "only one voice when there is something proven");
  assert.match((await spoken()).join("|"), /^pt-PT Este foi a 1,90\. Entrar agora: sair em \d(,\d\d)?\.$/);
  const { events } = await panel.evaluate(() => chrome.storage.local.get("events"));
  assert.match(events.at(-1).kind === "light" && events.at(-1).detail, /^Entrar agora: sair em /);
  await shot("light-green");
  await play(panel, [...habit, 2.5], { at: Date.now() });
  await panel.getByText("Não entrar nesta").waitFor();
  assert.deepEqual(await alerts(), [[], "1810"]);
  assert.match((await spoken()).join("|"), /^pt-PT Este foi a 2,50\. Não entrar nesta\. O próximo pode (não )?chegar a \d+\.$/);
  await panel.getByRole("switch", { name: "Falar em voz alta" }).uncheck();
  await play(panel, [...habit, 2.5, 7], { at: Date.now() });
  await panel.getByText(/^Este foi a 7\.00x\./).waitFor();
  assert.deepEqual(await spoken(), [], "silent when the voice is off");
  await panel.getByRole("tab", { name: "Estudo" }).click();
  await panel.getByText("Há uma oportunidade provada").waitFor();
  assert.deepEqual(errors, []);
  console.log("ok study view", { result });
} finally {
  await close();
}
