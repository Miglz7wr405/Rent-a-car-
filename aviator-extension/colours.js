import { el } from "./dom.js";

const COLOURS = [
  ["blue", "Azul (menos de 2x)"],
  ["purple", "Roxo (2x a 10x)"],
  ["pink", "Rosa (10x ou mais)"]
];
const whole = new Intl.NumberFormat("pt-PT", { useGrouping: "always" });

export function showColours(bar, table, tally) {
  const total = COLOURS.reduce((sum, [key]) => sum + tally[key], 0);
  bar.replaceChildren(
    ...COLOURS.filter(([key]) => tally[key]).map(([key]) => {
      const part = el("i", { className: key });
      part.style.flex = tally[key];
      return part;
    })
  );
  table.replaceChildren(
    ...COLOURS.map(([key, name]) =>
      el(
        "tr",
        {},
        el("td", {}, el("span", { className: `key ${key}` }), name),
        el("td", { text: whole.format(tally[key]) }),
        el("td", { text: total ? `${((100 * tally[key]) / total).toFixed(1).replace(".", ",")}%` : "–" })
      )
    )
  );
}
