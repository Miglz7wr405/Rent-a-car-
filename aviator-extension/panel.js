import { el } from "./dom.js";
import { allRounds } from "./lib/db.js";
import { QUIET } from "./lib/guard.js";
import { colourOf } from "./lib/stats.js";
import { showColours } from "./colours.js";
import { showFlights } from "./flights.js";
import { showRains } from "./rain.js";
import { createStudy } from "./study.js";

const $ = (id) => document.getElementById(id);
const COVERED = /(^|\.)(888bets\.co\.mz|spribegaming\.com)$/;
const number = new Intl.NumberFormat("pt-PT");
const decimals = (value, digits = 2) => value.toFixed(digits);
const clock = (ms) => new Date(ms).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });

const WAITING = {
  tone: "idle",
  title: "À espera do jogo",
  text: "Assim que ele abrir, recolho e analiso tudo sozinho e digo aqui, ronda a ronda, se deves entrar."
};

const ask = async (message) => {
  const reply = await chrome.runtime.sendMessage(message);
  if (!reply?.ok) throw new Error(reply?.error ?? "Sem resposta da extensão.");
  return reply;
};

function ago(ms) {
  const seconds = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (seconds < 90) return `há ${seconds} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 90 ? `há ${minutes} min` : `há ${Math.round(minutes / 60)} h`;
}

function status({ open, disconnected, lastRoundAt, reloads }) {
  if (!open) {
    return ["idle", "À espera do Aviator", "Abre o Aviator neste Chrome. Se já estava aberto, atualiza a página (F5)."];
  }
  if (disconnected) return ["bad", "O jogo desligou", `Vou recarregar. Tentativas: ${reloads.count}.`];
  if (Date.now() - lastRoundAt > QUIET) return ["bad", "Sem rondas novas", `A última foi ${ago(lastRoundAt)}. Tentativas: ${reloads.count}.`];
  return ["good", "A recolher", `Última ronda ${ago(lastRoundAt)}. Não mexas na página do jogo.`];
}

function delivery({ hasNeon, waiting, sent }) {
  if (!hasNeon) return `Sem chave do Neon: tudo fica neste PC (${number.format(waiting)}).`;
  if (sent.error) return `O envio falhou: ${sent.error} Nada se perde; volto a tentar.`;
  if (!sent.at) return "Ainda não enviei nada.";
  return waiting ? `Enviado às ${clock(sent.at)}. ${number.format(waiting)} à espera.` : `Tudo enviado às ${clock(sent.at)}.`;
}

function showAllow({ open, frames }) {
  const hosts = open ? [] : frames.filter((origin) => !COVERED.test(new URL(origin).hostname));
  $("allow").hidden = !hosts.length;
  if ($("allow-list").dataset.key === hosts.join()) return;
  $("allow-list").dataset.key = hosts.join();
  $("allow-list").replaceChildren(
    ...hosts.map((origin) =>
      el("button", {
        type: "button",
        text: `Autorizar ${new URL(origin).hostname}`,
        onclick: async ({ target }) => {
          if (!(await chrome.permissions.request({ origins: [`${origin}/*`] }))) return;
          await ask({ type: "allow", origin });
          target.disabled = true;
          target.textContent = "Autorizado. Atualiza a página do jogo (F5).";
        }
      })
    )
  );
}

function showLast(round) {
  $("last").hidden = !round;
  if (!round) return;
  const facts = [["Multiplicador", `${decimals(round.m)}x`]];
  if (round.live && round.bets) {
    facts.push(
      ["Apostas", number.format(round.bets)],
      ["Ainda dentro na queda", `${number.format(round.open)} (${Math.round((100 * round.open) / round.bets)}%)`],
      ["Total pago", `${number.format(Math.round(round.paid))} MZN`]
    );
  }
  $("last-facts").replaceChildren(...facts.flatMap(([name, value]) => [el("dt", { text: name }), el("dd", { text: value })]));
}

function showLight({ tone, title, text }) {
  $("light").dataset.tone = tone;
  if ($("light-title").textContent !== title) $("light-title").textContent = title; // said aloud only when it changes
  $("light-text").textContent = text;
}

function show(data) {
  const [tone, title, detail] = status(data);
  $("status").dataset.tone = tone;
  $("status-title").textContent = title;
  $("status-detail").textContent = detail;
  const light = (tone === "good" && data.light) || WAITING;
  showLight(light);
  showFlights(light, data.lastRound, data.lastRoundAt);

  const total = data.tally.blue + data.tally.purple + data.tally.pink;
  $("total").textContent = number.format(total);
  $("live").textContent = data.tally.live ? `· ${number.format(data.tally.live)} vistas ao vivo` : "";
  showColours($("share"), $("colours"), data.tally);

  showAllow(data);
  showLast(data.lastRound);
  showRains(data.rains);
  $("recent-box").hidden = !data.recent.length;
  $("recent").replaceChildren(...data.recent.map((m) => el("li", { className: colourOf(m), text: `${decimals(m)}x` })));
  $("guard").checked = data.guard;
  $("delivery").textContent = delivery(data);
  $("deliver").hidden = !data.hasNeon;
  study.update(total);
}

const study = createStudy();
const tabs = [
  [$("tab-collect"), $("collect")],
  [$("tab-tips"), $("tips")],
  [$("tab-study"), $("study")]
];
function selectTab(chosen) {
  for (const [tab, view] of tabs) {
    tab.setAttribute("aria-selected", tab === chosen);
    tab.tabIndex = tab === chosen ? 0 : -1;
    view.hidden = tab !== chosen;
  }
  localStorage.tab = chosen.id;
  study.show(chosen !== $("tab-collect"));
}
for (const [i, [tab]] of tabs.entries()) {
  tab.onclick = () => selectTab(tab);
  tab.onkeydown = ({ key }) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[key];
    if (!move) return;
    const next = tabs[(i + move + tabs.length) % tabs.length][0];
    selectTab(next);
    next.focus();
  };
}

async function refresh() {
  try {
    show(await ask({ type: "summary" }));
  } catch (error) {
    $("status").dataset.tone = "bad";
    $("status-title").textContent = "A extensão não respondeu";
    $("status-detail").textContent = error.message;
  }
}

$("guard").onchange = ({ target }) => ask({ type: "guard", on: target.checked }).then(refresh);

$("deliver").onclick = async ({ target }) => {
  target.disabled = true;
  await ask({ type: "deliver" }).catch(() => {});
  target.disabled = false;
  refresh();
};

$("export").onclick = async () => {
  const rounds = (await allRounds()).map(({ pending, ...round }) => round);
  const url = URL.createObjectURL(new Blob([JSON.stringify(rounds)], { type: "application/json" }));
  el("a", { href: url, download: `aviator-${new Date().toISOString().slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

selectTab((tabs.find(([tab]) => tab.id === localStorage.tab) ?? tabs[0])[0]);
refresh();
setInterval(refresh, 2000);
// A tip is only useful while betting is still open, and a rain lasts seconds, so both show at once.
chrome.storage.onChanged.addListener(({ lastRoundAt, rains }) => (lastRoundAt || rains) && refresh());
