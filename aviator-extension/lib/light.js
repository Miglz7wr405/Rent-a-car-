import { at, percent, whole } from "../format.js";
import { holds } from "./ideas.js";
import { robotScore } from "./robot.js";
import { MIN_ROUNDS } from "./stats.js";

const describe = ({ target, name }) => `sair em ${at(target)} ${name}`;
const best = (ideas) => ideas.toSorted((a, b) => b.average - a.average)[0];

// Green only for an idea that has proven its profit and holds right now. Anything else means staying out.
export function judge({ ready, n, tested, passed, proven }, context) {
  if (!ready) {
    return { tone: "idle", title: "Não entrar ainda", text: `Estou a recolher e a analisar: ${whole.format(n)} de ${MIN_ROUNDS} rondas.` };
  }
  const now = best(proven.filter(({ name }) => holds(name, context)));
  if (now) {
    const { name, wins, n: times, target } = now;
    const share = `${wins} de ${times} (${percent(wins / times, 0)}) e só precisava de ${percent(1 / target, 0)}`;
    return {
      tone: "good",
      title: `Entrar agora: sair em ${at(target)}`,
      text: `Motivo: ${name}. Nas rondas novas acertou ${share}. Vale só para esta ronda. Aposta pouco: pode deixar de resultar.`
    };
  }
  if (proven.length) return { tone: "bad", title: "Não entrar nesta", text: `Espera pela oportunidade provada: ${describe(best(proven))}.` };
  const clue = passed.length ? `. Há uma pista, ${describe(best(passed))}, mas ainda pode ser sorte.` : " e nenhuma deu lucro provado.";
  return { tone: "bad", title: "Não entrar agora", text: `Analisei ${tested} oportunidades em ${whole.format(n)} rondas${clue}` };
}

// What the robot expects of the next flight, always next to how often luck alone would have been right.
export function robotSays({ calls, robot }, context) {
  const call = robot.call(context);
  if (!call || !calls.length) return "";
  const { n, hits, expected } = robotScore(calls);
  const flight = call.value === 1 ? "vai dar 1x" : `vai chegar ao ${call.value}x`;
  return `Palpite do robô: ${flight}. Já acertou ${whole.format(hits)} de ${whole.format(n)}; à sorte seriam ${whole.format(Math.round(expected))}.`;
}
