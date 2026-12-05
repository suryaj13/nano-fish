# nano-fish

**A tiny chess engine you can watch think.** Alpha-beta search in about 600 lines of plain JavaScript. Play it in your browser, and see the exact game tree it searched, including the branches it proved it never needed to look at.

**[▶ play it live](https://suryaj13.github.io/nano-fish/)** · no install, no server · poker sibling: [nano-solver](https://github.com/suryaj13/nano-solver)

![minimax vs alpha-beta on the same position](assets/pruning.png)

Same position, three moves deep. Left: plain minimax looks at all 54,893 positions. Right: alpha-beta looks at 2,533 and picks the same move with the same score. The dark slices are positions it *proved* can't change the answer. That proof is the core idea behind every chess engine, Stockfish included.

## Why chess is "solvable" (in principle)

Chess is a game of **perfect information**. Both players see the whole board, nothing is hidden, nothing is random, and the rules (fifty-move rule, repetition) make every game finite. So every position has exactly one true value, win, draw or loss, and minimax finds it: my best move is the one whose worst-case reply is best for me.

The catch is size. Exact counts of move sequences from the starting position, which nano-fish's move generator reproduces in its tests:

| moves (ply) | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| sequences | 20 | 400 | 8,902 | 197,281 | 4,865,609 | 119,060,324 | 3.2 billion | 85 billion |

Every move multiplies the tree by about 30, so no computer will enumerate the whole game. Engines win by searching *smart*: skipping what can't matter, trying good moves first, and never analyzing the same position twice.

(Compare poker, in [nano-solver](https://github.com/suryaj13/nano-solver): you can't see your opponent's cards, so a position doesn't even *have* a single value. That breaks minimax entirely.)

## How it works

- **Board:** 0x88 mailbox, incremental Zobrist hashing (two 32-bit halves), make/unmake with an undo stack.
- **Move generation:** pseudo-legal moves plus a king-safety check, with castling, en passant, promotions and repetition/fifty-move draws. Verified by **perft** against the five standard test positions (start, Kiwipete, positions 3–5): every count matches. About 6M leaf positions/sec in Node.
- **Search:** negamax alpha-beta inside iterative deepening, with
  - **move ordering:** transposition-table move first, then captures by MVV-LVA (most valuable victim, least valuable attacker), promotions, two killer moves per ply, and a history heuristic
  - **transposition table:** 1M entries keyed by Zobrist hash, storing depth, score, bound type and best move
  - **quiescence search:** at the horizon, keep searching captures, so the engine doesn't stop counting in the middle of a trade
  - **null-move pruning:** if passing the turn still beats beta, a real move surely will
  - **check extension**, mate-distance scoring
- **Evaluation:** material plus piece-square tables, with king tables that blend between middlegame and endgame by remaining material.

## Making it fast

Middlegame position (Italian Game, `r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 6`). Positions searched for a fixed-depth result, each speedup stacked on the last:

| | depth 3 | depth 4 | depth 5 | depth 6 |
|---|---:|---:|---:|---:|
| minimax | 54,893 | 1,933,194 | 74,209,976 | (too slow) |
| + alpha-beta | 5,144 | 73,359 | 680,496 | 8,055,302 |
| + move ordering | 2,533 | 19,877 | 182,986 | 1,240,222 |
| + transposition table | 2,837 | 20,775 | 134,784 | 830,914 |
| + null-move pruning | 2,837 | 18,352 | **67,289** | **165,961** |

At depth 5 that's **1,100x fewer positions** for the same answer. A test checks that alpha-beta returns exactly the minimax value on several positions. With good ordering, over 90% of cutoffs happen on the first move tried; the UI shows that number live. The transposition-table rows include the shallower iterative-deepening passes that fill the table, which is why depth 3 looks slightly worse.

```
npm test      # perft, hashing, rules, alpha-beta == minimax, mate finding
npm run bench # writes bench/results.json
```

## Layout

```
docs/core/chess.js    board, move generation, make/unmake, SAN, perft
docs/core/search.js   evaluation, alpha-beta + speedups, tree recorder for the visual
docs/worker.js        engine in a Web Worker
docs/app.js           board UI, thinking table, game-tree sunburst
bench/                node-count benchmark
tests/                node --test suite
```

![nano-fish](assets/app.png)
