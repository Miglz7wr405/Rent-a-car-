import { at, percent, whole } from "../format.js";
import { holds } from "./ideas.js";
import { MIN_ROUNDS } from "./stats.js";

const describe = ({ target, name }) => `sair em ${at(target)} ${name}`;
const best = (ideas) => ideas.toSorted((a, b) => b.average - a.average)[0];

// Green only for an idea that has proven its profit and holds right now. Anything else means staying out.
export function judge({ ready, n, tested, passed, proven }, context) {
  if (!ready) {
    return { tone: "idle", title: "Ainda não entres", text: `Estou a recolher e a analisar: ${whole.format(n)} de ${MIN_ROUNDS} rondas.` };
  }
  const now = best(proven.filter(({ name }) => holds(name, context)));
  if (now) {
    const { name, wins, n: times, target } = now;
    const share = `${wins} de ${times} (${percent(wins / times, 0)}) e só precisava de ${percent(1 / target, 0)}`;
    return {
      tone: "good",
      title: `Podes entrar: sair em ${at(target)}`,
      text: `Motivo: ${name}. Nas rondas novas acertou ${share}. Vale só para esta ronda. Aposta pouco: pode deixar de resultar.`
    };
  }
  if (proven.length) return { tone: "bad", title: "Não entres nesta", text: `Espera pela oportunidade provada: ${describe(best(proven))}.` };
  const clue = passed.length ? `. Há uma pista, ${describe(best(passed))}, mas ainda pode ser sorte.` : " e nenhuma deu lucro provado.";
  return { tone: "bad", title: "Não entres", text: `Analisei ${tested} oportunidades em ${whole.format(n)} rondas${clue}` };
}
