// Engine off the main thread.
//   in:  {type:"think", fen, moves:[uci], ms, id} | {type:"explain", fen, moves, depth, id}
//   out: {type:"depth", id, info} | {type:"best", id, info} | {type:"tree", id, ...}
import { F_CAPTURE, PIECE_CHARS, Position, mFlags, mTo, sqName } from "./core/chess.js";
import { Engine, MATE } from "./core/search.js";

const engine = new Engine({ ttBits: 20 });

function position(fen, moves) {
  const p = new Position(fen);
  for (const u of moves) { const m = p.fromUci(u); if (m == null) throw new Error("illegal move " + u); p.make(m); }
  return p;
}

const pack = (pos, info) => ({
  depth: info.depth, score: info.score, mate: info.mate, nodes: info.nodes, qnodes: info.qnodes, ms: info.ms, nps: info.nps,
  cutoffs: info.cutoffs, firstCutRate: info.firstCutRate, ttHits: info.ttHits, nullCuts: info.nullCuts,
  best: pos.uci(info.best), bestSan: pos.san(info.best), pv: sanLine(pos, info.pv),
});
function sanLine(pos, line) {
  const out = []; let k = 0;
  for (const m of line) { if (!pos.legal().includes(m)) break; out.push(pos.san(m)); pos.make(m); k++; }
  while (k--) pos.unmake();
  return out;
}

// short move name without legality lookups: piece + x + square
const lite = (n) => { const t = n.pc & 7, p = t === 1 ? "" : " PNBRQK"[t]; return p + (mFlags(n.m) & F_CAPTURE ? "x" : "") + sqName(mTo(n.m)); };

// merge the minimax tree with the alpha-beta tree: [name, score, visitedByAB, children]
function merge(full, ab, ply) {
  const abKids = new Map((ab?.children || []).map((c) => [c.m, c]));
  return full.children.map((c) => {
    const a = abKids.get(c.m);
    return [lite(c), Math.max(-MATE, Math.min(MATE, c.score)) * (ply % 2 ? -1 : 1), a ? 1 : 0, merge(c, a, ply + 1)];
  });
}

onmessage = (e) => {
  const m = e.data;
  try {
    const pos = position(m.fen, m.moves || []);
    if (m.type === "think") {
      const info = engine.think(pos, { ms: m.ms, depth: m.depth || 64, onDepth: (i) => postMessage({ type: "depth", id: m.id, info: pack(pos, i) }) });
      postMessage({ type: "best", id: m.id, info: info && pack(pos, info) });
    } else if (m.type === "explain") {
      const ex = new Engine({ ttBits: 12 }).explain(pos, m.depth || 3);
      const sans = ex.full.children.map((c) => pos.san(c.m));
      const tree = merge(ex.full, ex.ab, 0);
      tree.forEach((n, i) => (n[0] = sans[i]));
      postMessage({ type: "tree", id: m.id, depth: ex.depth, tree, minimaxNodes: ex.minimaxNodes, abNodes: ex.abNodes, score: ex.scoreAB, same: ex.scoreAB === ex.scoreFull, side: pos.side });
    }
  } catch (err) { postMessage({ type: "error", id: m.id, message: err.message }); }
};
void PIECE_CHARS;
