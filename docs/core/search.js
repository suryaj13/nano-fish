// Alpha-beta search with the classic speedups, each one switchable so you can measure what it buys.
import { BISHOP, BLACK, F_CAPTURE, F_PROMO, KING, KNIGHT, PAWN, QUEEN, ROOK, mFlags, mFrom, mPromo, mTo } from "./chess.js";

export const MATE = 30000;
export const VALUE = [0, 100, 320, 330, 500, 900, 0];

// Piece-square tables, white's view, a8..h8 first row (so index = (7-rank)*8 + file).
// Hand-tuned in the spirit of the classic "simplified evaluation function".
const PST = {
  [PAWN]: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [KNIGHT]: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [BISHOP]: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [ROOK]: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [QUEEN]: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  KING_MG: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
  KING_EG: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50],
};
const pstIndex = (s, black) => { const r = s >> 4, f = s & 7; return (black ? r : 7 - r) * 8 + f; };

// static evaluation from the side to move's point of view
export function evaluate(pos) {
  const b = pos.board;
  let score = 0, phase = 0; // phase: 24 = all minor/major pieces on board, 0 = bare kings and pawns
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s]; if (!p) continue;
    const t = p & 7; if (t >= KNIGHT && t <= QUEEN) phase += [0, 0, 1, 1, 2, 4][t];
  }
  phase = Math.min(24, phase);
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s]; if (!p) continue;
    const t = p & 7, black = (p & BLACK) !== 0, i = pstIndex(s, black);
    let v = VALUE[t];
    if (t === KING) v += (PST.KING_MG[i] * phase + PST.KING_EG[i] * (24 - phase)) / 24;
    else v += PST[t][i];
    score += black ? -v : v;
  }
  score = Math.round(score);
  return pos.side ? -score : score;
}

export const FEATURES = ["alphabeta", "ordering", "tt", "quiescence", "nullmove"];
const ALL_ON = Object.fromEntries(FEATURES.map((f) => [f, true]));

export class Engine {
  constructor(opts = {}) {
    this.f = { ...ALL_ON, ...(opts.features || {}) };
    this.ttBits = opts.ttBits ?? 20;
    this.tt = { k: new Int32Array(1 << this.ttBits), m: new Int32Array(1 << this.ttBits), s: new Int16Array(1 << this.ttBits), d: new Int8Array(1 << this.ttBits), t: new Uint8Array(1 << this.ttBits) };
    this.reset();
  }
  reset() {
    this.tt.k.fill(0); this.tt.d.fill(-1);
    this.killers = Array.from({ length: 128 }, () => [0, 0]);
    this.hist = new Int32Array(16 * 128);
  }

  // order: TT move, then captures by MVV-LVA, promotions, killers, history
  order(pos, moves, ply, ttMove) {
    if (!this.f.ordering) return moves;
    const b = pos.board, scored = moves.map((m) => {
      let s;
      if (m === ttMove) s = 1e9;
      else if (mFlags(m) & F_CAPTURE) s = 1e8 + VALUE[(b[mTo(m)] & 7) || PAWN] * 10 - VALUE[b[mFrom(m)] & 7] / 10;
      else if (mFlags(m) & F_PROMO) s = 9e7 + VALUE[mPromo(m)];
      else if (m === this.killers[ply][0]) s = 8e7;
      else if (m === this.killers[ply][1]) s = 7e7;
      else s = this.hist[b[mFrom(m)] * 128 + mTo(m)];
      return [s, m];
    });
    scored.sort((a, c) => c[0] - a[0]);
    return scored.map((x) => x[1]);
  }

  probe(pos) {
    const i = pos.h1 & ((1 << this.ttBits) - 1);
    return this.tt.d[i] >= 0 && this.tt.k[i] === pos.h2 ? i : -1;
  }
  store(pos, depth, score, flag, m) {
    const i = pos.h1 & ((1 << this.ttBits) - 1);
    if (this.tt.d[i] > depth && this.tt.k[i] === pos.h2 && m === 0) return;
    this.tt.k[i] = pos.h2; this.tt.d[i] = depth; this.tt.s[i] = score; this.tt.t[i] = flag; this.tt.m[i] = m;
  }

  quiesce(pos, alpha, beta, ply) {
    this.nodes++; this.qnodes++;
    if ((this.nodes & 2047) === 0 && this.deadline && performance.now() > this.deadline) this.stop = true;
    const stand = evaluate(pos);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    for (const m of this.order(pos, pos.pseudo(true), ply, 0)) {
      if (!pos.make(m)) continue;
      const s = -this.quiesce(pos, -beta, -alpha, ply + 1);
      pos.unmake();
      if (this.stop) return 0;
      if (s >= beta) return s;
      if (s > alpha) alpha = s;
    }
    return alpha;
  }

  // negamax alpha-beta. `rec` (optional) collects the explored tree for the visualizer.
  search(pos, depth, alpha, beta, ply, rec, allowNull = true) {
    if ((this.nodes & 2047) === 0 && this.deadline && performance.now() > this.deadline) this.stop = true;
    if (this.stop) return 0;
    if (ply && (pos.half >= 100 || pos.isRepetition())) { this.nodes++; return 0; }
    const inCheck = pos.inCheck();
    if (inCheck) depth++; // check extension: never stop searching in the middle of a check
    if (depth <= 0) {
      if (this.f.quiescence) return this.quiesce(pos, alpha, beta, ply);
      this.nodes++; return evaluate(pos);
    }
    this.nodes++;
    const alpha0 = alpha;
    let ttMove = 0;
    if (this.f.tt) {
      const i = this.probe(pos);
      if (i >= 0) {
        ttMove = this.tt.m[i];
        if (ply && this.tt.d[i] >= depth) {
          let s = this.tt.s[i];
          if (s > MATE - 200) s -= ply; else if (s < -MATE + 200) s += ply;
          const fl = this.tt.t[i];
          if (fl === 0 || (fl === 1 && s >= beta) || (fl === 2 && s <= alpha)) { this.ttHits++; return s; }
        }
      }
    }
    // null move: if passing the turn still beats beta, a real move surely will
    if (this.f.nullmove && allowNull && !inCheck && ply && depth >= 3 && this.hasPieces(pos) && this.f.alphabeta) {
      pos.makeNull();
      const s = -this.search(pos, depth - 3, -beta, -beta + 1, ply + 1, null, false);
      pos.unmakeNull();
      if (s >= beta && !this.stop) { this.nullCuts++; return beta; }
    }
    const moves = this.order(pos, pos.pseudo(), ply, ttMove);
    let best = -Infinity, bestMove = 0, legal = 0;
    for (let k = 0; k < moves.length; k++) {
      const m = moves[k];
      if (!pos.make(m)) continue;
      legal++;
      const child = rec ? { m, pc: pos.board[mTo(m)] || 0, children: [] } : null;
      const s = -this.search(pos, depth - 1, -beta, -alpha, ply + 1, child && rec.depth > 1 ? Object.assign(child, { depth: rec.depth - 1 }) : null);
      pos.unmake();
      if (this.stop) return 0;
      if (child) { child.score = s; rec.children.push(child); }
      if (s > best) { best = s; bestMove = m; }
      if (s > alpha) alpha = s;
      if (this.f.alphabeta && alpha >= beta) {
        this.cutoffs++; if (legal === 1) this.firstCut++;
        if (!(mFlags(m) & F_CAPTURE)) {
          const kl = this.killers[ply]; if (kl[0] !== m) { kl[1] = kl[0]; kl[0] = m; }
          this.hist[pos.board[mFrom(m)] * 128 + mTo(m)] += depth * depth;
        }
        if (rec) { rec.cut = true; rec.pruned = 0; for (let j = k + 1; j < moves.length; j++) if (pos.make(moves[j])) { pos.unmake(); rec.pruned++; } }
        break;
      }
    }
    if (!legal) return inCheck ? -MATE + ply : 0;
    if (rec) rec.best = bestMove;
    if (this.f.tt) {
      let s = best; if (s > MATE - 200) s += ply; else if (s < -MATE + 200) s -= ply;
      this.store(pos, depth, s, best >= beta ? 1 : best <= alpha0 ? 2 : 0, bestMove);
    }
    return best;
  }

  hasPieces(pos) {
    const col = pos.side ? BLACK : 0;
    for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } const p = pos.board[s]; if (p && (p & BLACK) === col && (p & 7) >= KNIGHT && (p & 7) <= QUEEN) return true; }
    return false;
  }

  pv(pos, max = 12) {
    const line = [], seen = new Set();
    for (let k = 0; k < max; k++) {
      const i = this.probe(pos); if (i < 0) break;
      const m = this.tt.m[i]; if (!m || seen.has(pos.h1)) break;
      if (!pos.legal().includes(m)) break;
      seen.add(pos.h1); line.push(m); pos.make(m);
    }
    for (let k = 0; k < line.length; k++) pos.unmake();
    return line;
  }

  // iterative deepening; onDepth(info) after each completed depth
  think(pos, { depth = 64, ms = 0, onDepth } = {}) {
    this.stop = false; this.deadline = ms ? performance.now() + ms : 0;
    this.nodes = 0; this.qnodes = 0; this.cutoffs = 0; this.firstCut = 0; this.ttHits = 0; this.nullCuts = 0;
    const t0 = performance.now();
    let result = null;
    for (let d = 1; d <= depth; d++) {
      const root = { children: [], depth: 1 };
      const score = this.search(pos, d, -MATE - 1, MATE + 1, 0, root);
      if (this.stop && result) break;
      const best = root.best || root.children.sort((a, b) => b.score - a.score)[0]?.m || 0;
      const elapsed = performance.now() - t0;
      result = {
        depth: d, score, best, nodes: this.nodes, qnodes: this.qnodes, ms: elapsed, nps: this.nodes / (elapsed / 1000 || 1e-3),
        cutoffs: this.cutoffs, firstCutRate: this.cutoffs ? this.firstCut / this.cutoffs : 0, ttHits: this.ttHits, nullCuts: this.nullCuts,
        pv: this.f.tt ? this.pv(pos) : [best], rootMoves: root.children.map((c) => ({ m: c.m, score: c.score })),
        mate: Math.abs(score) > MATE - 200 ? Math.sign(score) * Math.ceil((MATE - Math.abs(score)) / 2) : 0,
      };
      if (!this.f.tt && result.pv[0] !== best) result.pv = [best];
      onDepth?.(result);
      if (result.mate && d >= 2 * Math.abs(result.mate)) break;
      if (this.deadline && performance.now() > this.deadline) break;
    }
    return result;
  }

  // Explore a shallow tree twice, plain minimax vs alpha-beta, and keep both for drawing.
  // Ordering stays on so the pruning looks like a real engine's.
  explain(pos, depth = 3) {
    const save = this.f;
    this.f = { alphabeta: false, ordering: true, tt: false, quiescence: false, nullmove: false };
    this.stop = false; this.deadline = 0; this.nodes = 0;
    const full = { children: [], depth };
    const scoreFull = this.search(pos, depth, -MATE - 1, MATE + 1, 0, full);
    const minimaxNodes = this.nodes;
    this.f = { alphabeta: true, ordering: true, tt: false, quiescence: false, nullmove: false };
    this.nodes = 0; this.cutoffs = 0; this.firstCut = 0;
    this.killers = Array.from({ length: 128 }, () => [0, 0]);
    const ab = { children: [], depth };
    const scoreAB = this.search(pos, depth, -MATE - 1, MATE + 1, 0, ab);
    const abNodes = this.nodes;
    this.f = save;
    return { depth, full, ab, minimaxNodes, abNodes, scoreFull, scoreAB };
  }
}

// count of positions minimax would visit vs what alpha-beta visits, depth by depth
export function nodeTable(pos, maxDepth = 5, featureSets) {
  const rows = [];
  for (let d = 1; d <= maxDepth; d++) {
    const row = { depth: d };
    for (const [name, features] of Object.entries(featureSets)) {
      const e = new Engine({ features, ttBits: 18 });
      e.stop = false; e.deadline = 0; e.nodes = 0; e.qnodes = 0; e.cutoffs = 0; e.firstCut = 0; e.ttHits = 0; e.nullCuts = 0;
      const t0 = performance.now();
      if (features.tt) { for (let k = 1; k <= d; k++) e.search(pos, k, -MATE - 1, MATE + 1, 0, null); }
      else e.search(pos, d, -MATE - 1, MATE + 1, 0, null);
      row[name] = { nodes: e.nodes, ms: performance.now() - t0 };
    }
    rows.push(row);
  }
  return rows;
}
