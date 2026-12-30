import { showColours } from "./colours.js";
import { el } from "./dom.js";
import { allRounds } from "./lib/db.js";
import { holds, STRATEGIES } from "./lib/ideas.js";
import {
  challenge,
  chances,
  coloursAfter,
  createTipster,
  familiar,
  hourOf,
  inOrder,
  LOWEST,
  MIN_ROUNDS,
  nextContext,
  pays,
  profit,
  proveTips,
  record,
  sameColours,
  simulate,
  study
} from "./lib/stats.js";

const $ = (id) => document.getElementById(id);
const EVERY = 5_000;
const MONEY = ["stake", "bank", "from", "goal"];
const WANTED = [1, 0.9, 0.8, 0.65, 0.5]; // 1 asks for the surest exit there is
const RULES = STRATEGIES.filter(({ net }) => net);
const STRONG = 0.001; // about twenty moments are compared, so an ordinary 5% would raise false hopes
const whole = new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 0, useGrouping: "always" });
const money = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const signed = (value, format) => {
  const text = format.format(Math.abs(value));
  return /[1-9]/.test(text) ? `${value > 0 ? "+" : "−"}${text}` : text;
};
const percent = (share, digits = 1) => `${(share * 100).toFixed(digits).replace(".", ",")}%`;
const at = (target) => `${target.toFixed(2)}x`;

function showVerdict({ ready, n, tested, promising, passed }) {
  $("verdict").dataset.tone = ready ? (passed.length ? "maybe" : "none") : "early";
  $("verdict-list").replaceChildren(
    ...passed.map((idea) =>
      el("li", { text: `Sair em ${at(idea.target)} ${idea.name}: acertou ${idea.wins} de ${idea.n} nas rondas novas.` })
    )
  );
  if (!ready) {
    $("verdict-title").textContent = "Ainda é cedo para concluir";
    $("verdict-detail").textContent = `${whole.format(n)} de ${MIN_ROUNDS} rondas. Os números de baixo ainda mudam muito.`;
  } else if (!passed.length) {
    $("verdict-title").textContent = "Sem vantagem encontrada";
    $("verdict-detail").textContent =
      `Testei ${tested} ideias em ${whole.format(n)} rondas. ${promising} pareciam dar lucro no início, mas nenhuma o provou nas rondas seguintes. Por agora, parece sorte.`;
  } else {
    $("verdict-title").textContent = "Há uma pista, ainda sem prova";
    $("verdict-detail").textContent = "Pode ser sorte. Só vale dinheiro se se repetir noutra noite. Pede ao Claude para confirmar.";
  }
}

function showChances(rows, stake) {
  $("chances").replaceChildren(
    ...rows.map(({ target, n, chance, margin, needed, average }) =>
      el(
        "tr",
        {},
        el("td", { text: at(target) }),
        el("td", {}, n ? percent(chance) : "–", el("small", { text: n ? ` ±${percent(margin).replace("%", "")}` : "" })),
        el("td", { text: percent(needed) }),
        el("td", { text: money.format(stake * (target - 1)) }),
        el("td", { text: n ? signed(average * stake, money) : "–" })
      )
    )
  );
}

function drawChart({ curve }, bank, rounds) {
  const [width, height, top, bottom, right] = [330, 130, 10, 20, 52];
  const values = curve.map(([, balance]) => balance);
  const low = Math.min(...values, bank);
  const high = Math.max(...values, bank);
  const x = (round) => (rounds ? (round / rounds) * (width - right) : 0);
  const y = (value) => top + ((high - value) / (high - low || 1)) * (height - top - bottom);
  const last = curve.at(-1);
  const line = curve.map(([round, balance], i) => `${i ? "L" : "M"}${x(round).toFixed(1)} ${y(balance).toFixed(1)}`).join("");
  const labelY = Math.min(Math.max(y(last[1]) + 4, top + 4), height - bottom);

  const marker = el("circle", { r: 4, class: "marker", cx: x(last[0]), cy: y(last[1]) });
  const cross = el("line", { class: "cross", y1: top, y2: height - bottom, visibility: "hidden" });
  const tip = el("p", { className: "tip", hidden: true });
  const svg = el(
    "svg",
    { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": `Saldo ao longo de ${rounds} rondas, a acabar em ${money.format(last[1])} MZN` },
    el("line", { class: "start", x1: 0, x2: width - right, y1: y(bank), y2: y(bank) }),
    cross,
    el("path", { d: line, class: "balance" }),
    marker,
    el("text", { x: x(last[0]) + 9, y: labelY, class: "end", text: whole.format(last[1]) }),
    el("text", { x: 0, y: height - 4, text: "ronda 1" }),
    el("text", { x: width - right, y: height - 4, "text-anchor": "end", text: whole.format(rounds) })
  );
  svg.onpointermove = (event) => {
    const box = svg.getBoundingClientRect();
    const round = (((event.clientX - box.left) / box.width) * width * rounds) / (width - right);
    const near = curve.reduce((a, b) => (Math.abs(b[0] - round) < Math.abs(a[0] - round) ? b : a));
    marker.setAttribute("cx", x(near[0]));
    marker.setAttribute("cy", y(near[1]));
    cross.setAttribute("x1", x(near[0]));
    cross.setAttribute("x2", x(near[0]));
    cross.setAttribute("visibility", "visible");
    tip.hidden = false;
    tip.textContent = `Ronda ${whole.format(near[0])}: ${money.format(near[1])} MZN`;
  };
  svg.onpointerleave = () => {
    marker.setAttribute("cx", x(last[0]));
    marker.setAttribute("cy", y(last[1]));
    cross.setAttribute("visibility", "hidden");
    tip.hidden = true;
  };
  $("chart").replaceChildren(svg, tip);
}

const NAMES = { blue: "azul", purple: "roxo", pink: "rosa" };

function showRules(steps, context, stake) {
  const active = RULES.filter(({ when }) => when(context));
  $("rules-text").textContent = active.length
    ? `${active.length} de ${RULES.length} regras ${active.length === 1 ? "manda" : "mandam"} entrar na próxima ronda. Medi-as nas tuas rondas:`
    : `Nenhuma das ${RULES.length} regras manda entrar na próxima ronda.`;
  $("rules-table").hidden = !active.length;
  $("rules").replaceChildren(
    ...active.map((rule) => {
      const { n, wins, average } = record(steps, rule);
      return el(
        "tr",
        {},
        el("td", { text: rule.name }),
        el("td", { text: n ? `${percent(wins / n, 0)} de ${whole.format(n)}` : "–" }),
        el("td", { text: n ? signed(average * stake, money) : "–" })
      );
    })
  );
}

function showTip({ steps, verdict, prefs, choose }) {
  const { stake, chance: wanted, since, from, goal } = prefs;
  $("tip-choice").replaceChildren(
    ...WANTED.map((share) => {
      const pick = el("button", { type: "button", role: "radio", ariaChecked: String(share === wanted), text: share === 1 ? "Máximo" : percent(share, 0) });
      pick.onclick = () => choose(share);
      return pick;
    })
  );

  const context = nextContext(steps);
  const tipster = createTipster();
  steps.forEach(tipster.learn);
  const tip = tipster.tip(wanted);
  $("tip-exit").textContent = tip ? `Sair em ${at(tip.target)}` : "–";
  const early = steps.filter(({ m }) => !pays(m, LOWEST)).length;
  const limit = wanted === 1 && early ? ` É o máximo: ${whole.format(early)} voos caíram em 1.00x ou 1.01x, antes de dar para sair.` : "";
  const hour = tip && hourOf(tip.target);
  $("tip-text").textContent = tip
    ? `${percent(tip.chance, 0)} de chance (±${percent(tip.margin, 0)}), medida em ${whole.format(tip.n)} rondas.${limit}`
    : "Ainda não há rondas para medir.";
  const facts = tip
    ? [
        ["Se acertar, ganhas", `${money.format(stake * (tip.target - 1))} MZN`],
        ["Se falhar, perdes", `${money.format(stake)} MZN`],
        ["Tinha de acertar, para empatar", percent(1 / tip.target)],
        [`1 hora assim (${hour.rounds} rondas), em média`, `${signed(hour.average * stake, money)} MZN`],
        ["Chance de acabar essa hora a ganhar", percent(hour.ahead)]
      ]
    : [];
  $("tip-facts").replaceChildren(...facts.flatMap(([name, value]) => [el("dt", { text: name }), el("dd", { text: value })]));

  const clue = verdict.passed.find(({ name }) => holds(name, context));
  $("tip-clue").hidden = !clue;
  if (clue) {
    $("tip-clue").textContent = `Pista ativa agora: ${at(clue.target)} ${clue.name}, ${clue.wins} de ${clue.n} nas rondas novas. Ainda sem prova.`;
  }

  $("tip-study").textContent = verdict.ready
    ? `Estudo em tempo real: ${verdict.tested} ideias testadas em ${whole.format(verdict.n)} rondas, ${verdict.passed.length ? `${verdict.passed.length} com pista` : "nenhuma com lucro provado"}.`
    : `Estudo em tempo real: ${whole.format(verdict.n)} de ${MIN_ROUNDS} rondas para começar.`;
  showRules(steps, context, stake);

  const after = familiar(steps, context?.last);
  const all = coloursAfter(steps, []);
  const next = coloursAfter(steps, after);
  $("tip-last").replaceChildren(...after.map((colour) => el("li", { className: colour, text: NAMES[colour] })));
  showColours($("tip-share"), $("tip-colours"), next);
  $("tip-same").textContent = !after.length
    ? "Todas as rondas juntas. Com mais dados, passa a olhar para as últimas cores."
    : sameColours(next, all) < STRONG
      ? "Diferente do normal, mais do que o acaso costuma dar. Pode ser uma pista: pede ao Claude para confirmar."
      : `Igual ao normal, dentro do acaso. No geral dá azul ${percent(all.blue / steps.length, 0)}, roxo ${percent(all.purple / steps.length, 0)} e rosa ${percent(all.pink / steps.length, 0)}.`;

  const proof = proveTips(steps, wanted);
  const score = (list) => `${whole.format(list.filter(({ hit }) => hit).length)} certos em ${whole.format(list.length)}`;
  const played = proof.filter((round) => round.live && round.at >= since);
  $("score-text").textContent = played.length
    ? `${score(played)}. Resultado: ${signed(profit(played, stake), money)} MZN.`
    : "O placar começa na próxima ronda que a extensão vir ao vivo.";
  $("score-all").textContent = proof.length
    ? `Desde o início: ${score(proof)} (${percent(proof.filter(({ hit }) => hit).length / proof.length, 0)}). Resultado com apostas de ${money.format(stake)} MZN: ${signed(profit(proof, stake), money)} MZN.`
    : "";
  $("score").replaceChildren(
    ...played
      .slice(-20)
      .reverse()
      .map(({ m, target, hit }) =>
        el("li", { className: hit ? "hit" : "miss", text: `${hit ? "✓" : "✗"} ${at(target)}`, title: `O avião caiu em ${at(m)}` })
      )
  );

  const possible = goal > from;
  const now = challenge(played, from, goal);
  const ever = challenge(proof, from, goal);
  const ended = ({ won, lost }) =>
    `${whole.format(won)} ${won === 1 ? "chegou" : "chegaram"} à meta e ${whole.format(lost)} ${lost === 1 ? "perdeu" : "perderam"} tudo`;
  $("game-now").textContent = !possible
    ? "A meta tem de ser maior do que o dinheiro do início."
    : `Agora: ${money.format(now.balance)} MZN, com ${now.tips} ${now.tips === 1 ? "palpite certo" : "palpites certos seguidos"}. Jogos ao vivo: ${ended(now)}.`;
  $("game-all").textContent =
    possible && proof.length ? `Desde o início: ${ended(ever)}. Resultado: ${signed(ever.result, money)} MZN.` : "";
}

export function createStudy() {
  let steps = [];
  let verdict = study(steps);
  let counted = -1;
  let readAt = 0;
  let visible = false;
  let picked = STRATEGIES.findIndex(({ name }) => name === "Sempre 2x");
  let latest = 0;
  const prefs = { stake: 5, bank: 500, chance: 1, since: Date.now(), from: 20, goal: 400 };
  const savePrefs = (changes) => {
    Object.assign(prefs, changes);
    chrome.storage.local.set({ prefs });
    render();
  };

  function render() {
    const focused = document.activeElement?.closest("#tip-choice");
    showTip({ steps, verdict, prefs, choose: (chance) => savePrefs({ chance }) });
    if (focused) $("tip-choice").querySelector("[aria-checked=true]").focus();
    showChances(chances(steps), prefs.stake);
    const results = STRATEGIES.map((strategy) => simulate(steps, strategy, prefs));
    const chosen = results[picked];
    $("chart-title").textContent = chosen.brokeAt
      ? `${STRATEGIES[picked].name}: o dinheiro acabou na ronda ${whole.format(chosen.brokeAt)}.`
      : `${STRATEGIES[picked].name}: saldo mais baixo ${money.format(chosen.lowest)} MZN.`;
    drawChart(chosen, prefs.bank, steps.length);
    $("strategies").replaceChildren(
      ...STRATEGIES.flatMap(({ name, net }, i) => {
        const { bets, wins, result, brokeAt } = results[i];
        const pick = el("button", { type: "button", text: name, ariaPressed: String(i === picked) });
        pick.onclick = () => {
          picked = i;
          render();
          $("strategies").querySelectorAll("button")[i].focus();
        };
        const row = el(
          "tr",
          { className: i === picked ? "picked" : "" },
          el("td", {}, pick, brokeAt ? el("small", { text: "o dinheiro acabou" }) : ""),
          el("td", { text: whole.format(bets) }),
          el("td", { text: bets ? percent(wins / bets, 0) : "–" }),
          el("td", { text: signed(result, whole) })
        );
        const first = net && !STRATEGIES[i - 1].net;
        return first ? [el("tr", { className: "group" }, el("th", { colSpan: 4, text: "Regras de outros jogadores" })), row] : [row];
      })
    );
  }

  async function read() {
    readAt = Date.now();
    counted = latest;
    steps = inOrder(await allRounds());
    verdict = study(steps);
    showVerdict(verdict);
    render();
  }

  for (const key of MONEY) {
    $(key).value = prefs[key];
    $(key).oninput = () => {
      const value = Number($(key).value);
      if (value >= 1) savePrefs({ [key]: value });
    };
  }
  $("score-reset").onclick = () => savePrefs({ since: Date.now() });
  chrome.storage.local.get("prefs").then((saved) => {
    Object.assign(prefs, saved.prefs);
    if (!saved.prefs?.since) chrome.storage.local.set({ prefs });
    for (const key of MONEY) $(key).value = prefs[key];
    if (visible) render();
  });

  return {
    show(on) {
      visible = on;
      if (on) read();
    },
    update(total) {
      latest = total;
      if (visible && total !== counted && Date.now() - readAt > EVERY) read();
    }
  };
}
