// node bench/bench.js → bench/results.json : perft speed, and nodes searched with each speedup turned on
import { writeFileSync } from "node:fs";
import { Position, perft } from "../docs/core/chess.js";
import { nodeTable } from "../docs/core/search.js";

const out = { node: process.version };
const p = new Position();
let t = performance.now(); const n5 = perft(p, 5); const ms = performance.now() - t;
out.perft = { depth: 5, leaves: n5, ms, nps: n5 / (ms / 1000) };
console.log(`perft(5) = ${n5} in ${ms.toFixed(0)} ms (${(n5 / ms / 1000).toFixed(1)}M leaves/s)`);

const OFF = { alphabeta: false, ordering: false, tt: false, quiescence: false, nullmove: false };
const sets = {
  "minimax": OFF,
  "+ alpha-beta": { ...OFF, alphabeta: true },
  "+ move ordering": { ...OFF, alphabeta: true, ordering: true },
  "+ transposition table": { ...OFF, alphabeta: true, ordering: true, tt: true },
  "+ null-move pruning": { ...OFF, alphabeta: true, ordering: true, tt: true, nullmove: true },
};
// middlegame position (Italian game) so pruning has real work to do
const fen = "r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 6";
out.position = fen;
out.table = nodeTable(new Position(fen), 5, sets);
const deep = nodeTable(new Position(fen), 6, Object.fromEntries(Object.entries(sets).slice(1)));
out.table.push({ ...deep[5], minimax: null });
for (const r of out.table) console.log(r.depth, Object.entries(r).slice(1).map(([k, v]) => `${k}: ${v ? v.nodes : "-"}`).join(" | "));
writeFileSync(new URL("./results.json", import.meta.url), JSON.stringify(out, null, 2));
