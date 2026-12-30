// Writes every round sent so far into a package, so that a new copy of the extension does not start from zero:
// NEON_READER=postgresql://reader:… node tools/earlier.js <package folder>
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { streamOf } from "../lib/merge.js";
import { everyRound } from "./neon.js";

const rounds = (await everyRound()).map(({ stream, idx, m, at, live, bets, open, paid }) => ({ stream, idx, m, at: Math.round(at), live, bets, open, paid }));
const streams = Object.values(Object.groupBy(rounds, ({ stream }) => stream)).map(streamOf);
writeFileSync(join(process.argv[2], "earlier.json"), JSON.stringify({ streams, rounds }));
console.log(`${rounds.length} rondas, a última às ${new Date(Math.max(...rounds.map(({ at }) => at))).toLocaleString("pt-PT", { timeZone: "Africa/Maputo" })}`);
