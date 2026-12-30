import { showColours } from "./colours.js";
import { el } from "./dom.js";
import { allRounds } from "./lib/db.js";
import { chances, colourOf, holds, inOrder, MIN_ROUNDS, nextContext, simulate, STRATEGIES, study } from "./lib/stats.js";

const $ = (id) => document.getElementById(id);
const EVERY = 5_000;
const EXITS = [1.07, 1.5, 2, 10];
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

function showTip({ steps, rounds, verdict, prefs, choose }) {
  const { stake, exit, since } = prefs;
  $("tip-choice").replaceChildren(
    ...EXITS.map((target) => {
      const pick = el("button", { type: "button", role: "radio", ariaChecked: String(target === exit), text: at(target) });
      pick.onclick = () => choose(target);
      return pick;
    })
  );
  const { n, chance, margin, needed, average } = chances(steps).find(({ target }) => target === exit);
  $("tip-chance").textContent = n ? percent(chance, 0) : "–";
  $("tip-text").textContent = n
    ? `de chance de chegar a ${at(exit)}, medida em ${whole.format(n)} rondas (±${percent(margin)}).`
    : "Ainda não há rondas para medir.";
  const facts = [
    ["Se acertar, ganhas", `${money.format(stake * (exit - 1))} MZN`],
    ["Se falhar, perdes", `${money.format(stake)} MZN`],
    ["Tinha de acertar, para empatar", percent(needed)],
    ["Em média, por aposta", n ? `${signed(average * stake, money)} MZN` : "–"]
  ];
  $("tip-facts").replaceChildren(...facts.flatMap(([name, value]) => [el("dt", { text: name }), el("dd", { text: value })]));

  const context = nextContext(rounds);
  const clue = verdict.passed.find(({ name }) => holds(name, context));
  $("tip-clue").hidden = !clue;
  if (clue) {
    $("tip-clue").textContent = `Pista ativa agora: ${at(clue.target)} ${clue.name}, ${clue.wins} de ${clue.n} nas rondas novas. Ainda sem prova.`;
  }

  const tally = { blue: 0, purple: 0, pink: 0 };
  for (const { m } of steps) tally[colourOf(m)]++;
  showColours($("tip-share"), $("tip-colours"), tally);

  const played = rounds.filter((round) => round.live && round.at >= since).sort((a, b) => a.at - b.at);
  const wins = played.filter(({ m }) => m >= exit).length;
  const result = stake * (wins * exit - played.length);
  $("score-text").textContent = played.length
    ? `${wins} certos em ${whole.format(played.length)} palpites de ${at(exit)}. Resultado: ${signed(result, money)} MZN.`
    : "O placar começa na próxima ronda que a extensão vir ao vivo.";
  $("score").replaceChildren(
    ...played
      .slice(-20)
      .reverse()
      .map(({ m }) => el("li", { className: m >= exit ? "hit" : "miss", text: `${m >= exit ? "✓" : "✗"} ${m.toFixed(2)}x` }))
  );
}

export function createStudy() {
  let steps = [];
  let rounds = [];
  let verdict = study(steps);
  let counted = -1;
  let readAt = 0;
  let visible = false;
  let picked = 2;
  let latest = 0;
  const prefs = { stake: 5, bank: 500, exit: 2, since: Date.now() };
  const savePrefs = (changes) => {
    Object.assign(prefs, changes);
    chrome.storage.local.set({ prefs });
    render();
  };

  function render() {
    const focused = document.activeElement?.closest("#tip-choice");
    showTip({ steps, rounds, verdict, prefs, choose: (exit) => savePrefs({ exit }) });
    if (focused) $("tip-choice").querySelector("[aria-checked=true]").focus();
    showChances(chances(steps), prefs.stake);
    const results = STRATEGIES.map((strategy) => simulate(steps, strategy, prefs));
    const chosen = results[picked];
    $("chart-title").textContent = chosen.brokeAt
      ? `${STRATEGIES[picked].name}: o dinheiro não chegou para a aposta da ronda ${whole.format(chosen.brokeAt)}.`
      : `${STRATEGIES[picked].name}: saldo mais baixo ${money.format(chosen.lowest)} MZN.`;
    drawChart(chosen, prefs.bank, steps.length);
    $("strategies").replaceChildren(
      ...STRATEGIES.map(({ name }, i) => {
        const { bets, wins, result, brokeAt } = results[i];
        const pick = el("button", { type: "button", text: name, ariaPressed: String(i === picked) });
        pick.onclick = () => {
          picked = i;
          render();
          $("strategies").querySelectorAll("button")[i].focus();
        };
        return el(
          "tr",
          { className: i === picked ? "picked" : "" },
          el("td", {}, pick, brokeAt ? el("small", { text: "o dinheiro não chegou" }) : ""),
          el("td", { text: whole.format(bets) }),
          el("td", { text: bets ? percent(wins / bets, 0) : "–" }),
          el("td", { text: signed(result, whole) })
        );
      })
    );
  }

  async function read() {
    readAt = Date.now();
    counted = latest;
    rounds = await allRounds();
    steps = inOrder(rounds);
    verdict = study(steps);
    showVerdict(verdict);
    render();
  }

  for (const key of ["stake", "bank"]) {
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
    for (const key of ["stake", "bank"]) $(key).value = prefs[key];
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
