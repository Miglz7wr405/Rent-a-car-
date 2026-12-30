// Everything here is known before the next round starts. The list is fixed in advance: adding ideas after
// looking at the data would make luck look like a pattern.
const minutesAfterPink = (...waits) => (b) => b?.pinks.some(({ minute }) => waits.includes(b.minute - minute));
const minutesOfHour = (...minutes) => (b) => minutes.includes(b?.minute % 60);

export const CONDITIONS = [
  ["sempre", () => true],
  ["depois de azul", (b) => b?.colour === "blue"],
  ["depois de roxo", (b) => b?.colour === "purple"],
  ["depois de rosa", (b) => b?.colour === "pink"],
  ["depois de 2 azuis seguidos", (b) => b?.blues >= 2],
  ["depois de 3 azuis seguidos", (b) => b?.blues >= 3],
  ["depois de 4 azuis seguidos", (b) => b?.blues >= 4],
  ["depois de 5 azuis seguidos", (b) => b?.blues >= 5],
  ["depois de 10 rondas sem rosa", (b) => b?.dry >= 10],
  ["depois de 20 rondas sem rosa", (b) => b?.dry >= 20],
  ["depois de uma queda até 1.10x", (b) => b?.m <= 1.1],
  ["quando a maioria ficou dentro na queda anterior", (b) => b?.stayed >= 0.6],
  ["quando quase todos saíram antes da queda anterior", (b) => b?.stayed <= 0.3],
  ["com muita gente a jogar", (b) => b?.crowd >= 0.75],
  ["depois de a casa pagar muito", (b) => b?.payout >= 0.75],

  // Taught by other players in guides, videos and groups. The README lists the sources.
  ["com pouca gente a jogar", (b) => b?.crowd < 0.25],
  ["depois de 3 roxos seguidos", (b) => b?.purples >= 3],
  ["logo depois de 1.00x", (b) => b?.sinceOne === 0],
  ["na 7.ª ronda depois de 1.00x", (b) => b?.sinceOne === 6],
  ["na 6.ª e 7.ª ronda depois de uma rosa", (b) => b?.sincePink === 5 || b?.sincePink === 6],
  ["3 a 5 minutos depois de uma rosa", minutesAfterPink(3, 4, 5)],
  ["10 minutos depois de uma rosa", minutesAfterPink(10)],
  ["5, 10, 12, 15 e 20 minutos depois de uma rosa", minutesAfterPink(5, 10, 12, 15, 20)],
  ["no minuto da rosa mais a soma dos algarismos", (b) => b?.pinks.some(({ minute, digits }) => b.minute - minute === digits)],
  ["nos minutos acabados em 2, 4, 6 e 8", (b) => [2, 4, 6, 8].includes(b?.minute % 10)],
  ["nos minutos 02, 03, 08, 09, 20 a 22 e 57 a 59", minutesOfHour(2, 3, 8, 9, 20, 21, 22, 57, 58, 59)],
  ["das 2h às 4h da manhã", (b) => b?.hour === 2 || b?.hour === 3]
];

const condition = (name) => CONDITIONS.find(([label]) => label === name)[1];
export const holds = (name, context) => Boolean(condition(name)(context));

const always = (name, exits, more) => ({ name, exits, when: condition("sempre"), ...more });
const rule = (exits, on) => ({ name: `${exits.join("x e ")}x, ${on}`, exits, when: condition(on), net: true });

// Ready-made ways to play. Each one puts the same stake on every exit in its list.
export const STRATEGIES = [
  always("Sempre 1.01x", [1.01]),
  always("Sempre 1.07x", [1.07]),
  always("Sempre 1.50x", [1.5]),
  always("Sempre 2x", [2]),
  always("Sempre 10x", [10]),
  always("Duas apostas, 2x e 10x", [2, 10]),
  always("2x a dobrar quando perde", [2], { grow: 2 }),
  always("2x a triplicar quando perde", [2], { grow: 3 }),
  rule([2], "depois de 3 azuis seguidos"),
  rule([2, 10], "depois de 4 azuis seguidos"),
  rule([10], "depois de 5 azuis seguidos"),
  rule([10], "depois de 20 rondas sem rosa"),
  rule([10], "depois de 3 roxos seguidos"),
  rule([10], "logo depois de 1.00x"),
  rule([2], "na 7.ª ronda depois de 1.00x"),
  rule([10], "na 6.ª e 7.ª ronda depois de uma rosa"),
  rule([10], "3 a 5 minutos depois de uma rosa"),
  rule([10], "10 minutos depois de uma rosa"),
  rule([10], "5, 10, 12, 15 e 20 minutos depois de uma rosa"),
  rule([10], "no minuto da rosa mais a soma dos algarismos"),
  rule([10], "nos minutos acabados em 2, 4, 6 e 8"),
  rule([10], "nos minutos 02, 03, 08, 09, 20 a 22 e 57 a 59"),
  rule([10], "das 2h às 4h da manhã"),
  rule([10], "com pouca gente a jogar")
];
