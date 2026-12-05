import test from "node:test";
import assert from "node:assert/strict";
import { Position, perft, START_FEN } from "../docs/core/chess.js";
import { Engine, MATE } from "../docs/core/search.js";

// perft: count every leaf of the legal-move tree; numbers are the standard published values
const PERFT = [
  ["start position", START_FEN, [20, 400, 8902, 197281]],
  ["kiwipete (castling, pins, ep)", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", [48, 2039, 97862]],
  ["position 3 (en passant edge cases)", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238]],
  ["position 4 (promotions)", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", [6, 264, 9467]],
  ["position 5", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", [44, 1486, 62379]],
];
for (const [name, fen, counts] of PERFT) {
  test(`perft: ${name}`, () => {
    const p = new Position(fen);
    counts.forEach((n, d) => assert.equal(perft(p, d + 1), n, `depth ${d + 1}`));
    assert.equal(p.fen(), new Position(fen).fen(), "make/unmake restores the position");
  });
}

test("incremental zobrist hash matches a full recompute", () => {
  let x = 7;
  const rand = (n) => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x % n; };
  for (let game = 0; game < 30; game++) {
    const p = new Position();
    for (let ply = 0; ply < 80; ply++) {
      const moves = p.legal(); if (!moves.length) break;
      p.make(moves[rand(moves.length)]);
      const [a, b] = [p.h1, p.h2]; p.rehash();
      assert.deepEqual([p.h1, p.h2], [a, b]);
      assert.equal(new Position(p.fen()).h1, p.h1);
    }
  }
});

test("SAN, checkmate, stalemate, repetition", () => {
  const p = new Position();
  assert.deepEqual(p.legal().map((m) => p.san(m)).filter((s) => s.startsWith("N")).sort(), ["Na3", "Nc3", "Nf3", "Nh3"]);
  for (const u of ["f2f3", "e7e5", "g2g4"]) p.make(p.fromUci(u));
  assert.equal(p.san(p.fromUci("d8h4")), "Qh4#");
  p.make(p.fromUci("d8h4"));
  assert.equal(p.status(), "checkmate");
  assert.equal(new Position("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").status(), "stalemate");
  const r = new Position();
  for (let i = 0; i < 2; i++) for (const u of ["g1f3", "g8f6", "f3g1", "f6g8"]) r.make(r.fromUci(u));
  assert.equal(r.status(), "threefold repetition");
});

const quiet = { quiescence: false, nullmove: false, tt: false };

test("alpha-beta returns exactly the minimax value, with a fraction of the nodes", () => {
  for (const fen of [START_FEN, "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1"]) {
    const p = new Position(fen);
    const mm = new Engine({ features: { ...quiet, alphabeta: false, ordering: false } });
    const ab = new Engine({ features: { ...quiet } });
    mm.nodes = ab.nodes = 0;
    const a = mm.search(p, 4, -MATE - 1, MATE + 1, 0, null), b = ab.search(p, 4, -MATE - 1, MATE + 1, 0, null);
    assert.equal(b, a, fen);
    assert.ok(ab.nodes * 5 < mm.nodes, `${ab.nodes} vs ${mm.nodes}`);
  }
});

test("finds forced mates", () => {
  const cases = [["6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", "a1a8", 1], ["r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", "h5f7", 1],
    ["r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R w KQkq - 1 1", "d5f6", 2]];
  for (const [fen, uci, n] of cases) {
    const p = new Position(fen), r = new Engine().think(p, { depth: 8 });
    assert.equal(p.uci(r.best), uci, fen); assert.equal(r.mate, n);
  }
});

test("takes a free queen", () => {
  const p = new Position("rnb1kbnr/pppp1ppp/8/4p1q1/3P4/2N5/PPP1PPPP/R1BQKBNR w KQkq - 0 3");
  assert.equal(p.uci(new Engine().think(p, { depth: 4 }).best), "c1g5");
});
