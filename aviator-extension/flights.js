import { el } from "./dom.js";
import { at, percent } from "./format.js";

const $ = (id) => document.getElementById(id);
const IN_TIME = 7_000; // the next flight leaves about 8 s after the last one fell; later than this the voice would only confuse
const clock = new Intl.DateTimeFormat("pt-PT", { hour: "2-digit", minute: "2-digit" });

const goal = (value, reach, stay) => (value === 1 ? `${stay} a 2x` : `${reach} a ${value}x`);
const aloud = (text) => text.replaceAll(".00x", "").replace(/(\d)x/g, "$1").replace(/(\d)\.(\d)/g, "$1,$2");
const speak = (text) => chrome.tts.speak(aloud(text), { lang: "pt-PT", rate: 1.15 }, () => void chrome.runtime.lastError);

$("voice").checked = localStorage.voice === "on";
$("voice").onchange = ({ target }) => {
  localStorage.voice = target.checked ? "on" : "off";
  if (target.checked) speak("Voz ligada.");
  else chrome.tts.stop();
};

let told = null;

// Says where the last flight fell and how far the next one may go, and speaks it once if the voice is on.
export function showFlights({ tone, title, flights }, round, fellAt) {
  $("flights").hidden = !flights || !round;
  if (!flights || !round) return;
  const { next, last, score } = flights;
  const enter = tone === "good";
  const fell = `Este foi a ${at(round.m)}.`;
  const expected = next && !enter ? `O próximo pode ${goal(next.value, "chegar", "não chegar")}.` : "";
  $("flight-now").textContent = `${fell} ${enter ? `${title}.` : expected}`;
  $("flight-chance").textContent = enter
    ? ""
    : next
      ? `${percent(next.chance, 0)} de chance: em 100 voos, isto falha em ${Math.round(100 * (1 - next.chance))}.`
      : "Ainda não sei do próximo: faltam rondas parecidas.";
  $("flight-table").hidden = !last.length;
  $("flight-rows").replaceChildren(
    ...last.map(({ at: time, m, value, hit }) =>
      el(
        "tr",
        {},
        el("td", { text: clock.format(time) }),
        el("td", { text: at(m) }),
        el("td", { text: `${goal(value, "chega", "não chega")} ${hit ? "✓" : "✗"}` })
      )
    )
  );
  $("flight-score").textContent = score;

  const flight = `${round.stream} ${round.idx}`;
  if (told && told !== flight && $("voice").checked && Date.now() - fellAt < IN_TIME) speak(`${fell} ${title}. ${expected}`.trim());
  told = flight;
}
