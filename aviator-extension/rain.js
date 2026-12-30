const $ = (id) => document.getElementById(id);
const FRESH = 60_000;
const DAY = 24 * 60 * 60_000;
const money = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The free bets seen in the game's chat over the last day.
export function showRains(all) {
  const rains = all.filter(({ at }) => Date.now() - at < DAY);
  const now = rains.findLast(({ over, at }) => !over && Date.now() - at < FRESH);
  $("rain-now").hidden = !now;
  if (now) $("rain-now").textContent = `Está a chover agora: ${money.format(now.amount)} MZN para ${now.total} jogadores. Vai ao chat do jogo.`;

  const values = rains.map(({ amount }) => amount);
  const [low, high] = [Math.min(...values), Math.max(...values)].map((value) => money.format(value));
  const times = rains.flatMap(({ secs }) => secs ?? []).sort((a, b) => a - b);
  const seen = rains.length === 1 ? `Vi 1 nas últimas 24 horas, de ${low} MZN.` : `Vi ${rains.length} nas últimas 24 horas, de ${low === high ? low : `${low} a ${high}`} MZN.`;
  const speed = times.length ? ` Metade esgotou em ${Math.max(1, Math.round(times[times.length >> 1]))} s ou menos.` : "";
  $("rain-day").textContent = rains.length ? seen + speed : "Ainda não vi nenhuma nas últimas 24 horas.";
}
