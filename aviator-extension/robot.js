import { el } from "./dom.js";
import { at, money, percent, signed, whole } from "./format.js";
import { robotProfit, robotScore, WARM_UP } from "./lib/robot.js";

const $ = (id) => document.getElementById(id);
const CLEAR = 3; // standard deviations; pure luck gets there about once in 200 nights
const LATEST = 8;

function showCall(call) {
  const low = call?.value === 1;
  $("robot-call").textContent = !call ? "–" : low ? "Vai dar 1x" : `Vai chegar ao ${call.value}x`;
  $("robot-why").textContent = call
    ? `Motivo: ${call.reason}, acertou ${percent(call.share, 0)} das vezes. O normal é ${percent(call.normal, 0)}.`
    : "";
  if (!call) $("robot-text").textContent = `Ainda faltam rondas parecidas para prever esta. O robô começa depois de ${WARM_UP}.`;
  else if (low) $("robot-text").textContent = `${percent(call.normal, 0)} de chance de cair antes de 2x. Fica de fora desta ronda.`;
  else $("robot-text").textContent = `${percent(call.normal, 0)} de chance: em 100 voos, ${Math.round(100 * (1 - call.normal))} não chegam lá.`;
}

function showScore(calls, stake) {
  const { rows, n, hits, expected, spread } = robotScore(calls);
  $("robot-table").hidden = !n;
  $("robot-rows").replaceChildren(
    ...rows.map((row) =>
      el(
        "tr",
        {},
        el("td", { text: row.value === 1 ? "Vai dar 1x" : `Chega ao ${row.value}x` }),
        el("td", { text: whole.format(row.said) }),
        el("td", { text: percent(row.hits / row.said, 0) }),
        el("td", { text: percent(row.luck, 0) })
      )
    )
  );
  const better = hits - expected > CLEAR * spread;
  $("robot-total").textContent = n
    ? `No total acertou ${whole.format(hits)} de ${whole.format(n)} (${percent(hits / n)}). ` +
      `À sorte, nos mesmos voos, dava ${percent(expected / n)} (±${percent((2 * spread) / n)}). ` +
      `${better ? "É mais do que o acaso costuma dar: pede ao Claude para confirmar." : "Não é melhor do que a sorte."} ` +
      `Com apostas de ${money.format(stake)} MZN: ${signed(robotProfit(calls, stake), money)} MZN.`
    : "";
}

export function showRobot({ calls, robot, context, stake }) {
  showCall(robot.call(context));
  $("robot-last").replaceChildren(
    ...calls
      .filter(({ live }) => live)
      .slice(-LATEST)
      .reverse()
      .map(({ m, value, hit }) =>
        el("li", { className: hit ? "hit" : "miss", text: `${hit ? "✓" : "✗"} ${value}x`, title: `O avião caiu em ${at(m)}` })
      )
  );
  showScore(calls, stake);
}
