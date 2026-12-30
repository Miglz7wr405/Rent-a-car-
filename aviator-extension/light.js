import { at, percent, whole } from "./format.js";
import { holds } from "./lib/ideas.js";
import { MIN_ROUNDS } from "./lib/stats.js";

const $ = (id) => document.getElementById(id);
const describe = ({ target, name }) => `sair em ${at(target)} ${name}`;
const best = (ideas) => ideas.toSorted((a, b) => b.average - a.average)[0];

// Green only for an idea that has proven its profit and holds right now. Anything else means staying out.
export function judge({ ready, n, tested, passed, proven }, context, playing) {
  if (!playing) return ["idle", "À espera do jogo", "Abre o Aviator e faz F5. Recolho, analiso e aviso aqui sozinho, ronda a ronda."];
  if (!ready) return ["idle", "Ainda não entres", `Estou a recolher e a analisar: ${whole.format(n)} de ${MIN_ROUNDS} rondas.`];
  const now = context && best(proven.filter(({ name }) => holds(name, context)));
  if (now) {
    const { name, wins, n: times, target } = now;
    return [
      "good",
      `Podes entrar: sair em ${at(target)}`,
      `Motivo: ${name}. Nas rondas novas acertou ${wins} de ${times} (${percent(wins / times, 0)}) e só precisava de ${percent(1 / target, 0)}. Vale só para esta ronda. Aposta pouco: pode deixar de resultar.`
    ];
  }
  if (proven.length) return ["bad", "Não entres nesta", `Espera pela oportunidade provada: ${describe(best(proven))}.`];
  const tried = `Analisei ${tested} oportunidades em ${whole.format(n)} rondas`;
  return [
    "bad",
    "Não entres",
    passed.length ? `${tried}. Há uma pista, ${describe(best(passed))}, mas ainda pode ser sorte.` : `${tried} e nenhuma deu lucro provado.`
  ];
}

export function showLight(...state) {
  const [tone, title, text] = judge(...state);
  $("light").dataset.tone = tone;
  if ($("light-title").textContent !== title) $("light-title").textContent = title;
  $("light-text").textContent = text;
}
