// Chess rules on a 0x88 board. Square = rank*16 + file (a1 = 0, h8 = 119); sq & 0x88 means off-board.
// Pieces: type 1..6 = P N B R Q K, plus 8 for black. Moves are packed ints (see move()).
export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6, BLACK = 8;
export const WHITE_SIDE = 0, BLACK_SIDE = 1;
export const F_CAPTURE = 1, F_EP = 2, F_CASTLE = 4, F_DOUBLE = 8, F_PROMO = 16;

const N_OFF = [33, 31, 18, 14, -14, -18, -31, -33];
const B_DIR = [15, 17, -15, -17];
const R_DIR = [16, -16, 1, -1];
const K_DIR = [15, 16, 17, 1, -1, -15, -16, -17];

export const move = (from, to, flags = 0, promo = 0) => from | (to << 7) | (promo << 14) | (flags << 17);
export const mFrom = (m) => m & 127;
export const mTo = (m) => (m >> 7) & 127;
export const mPromo = (m) => (m >> 14) & 7;
export const mFlags = (m) => m >> 17;

export const sqName = (s) => "abcdefgh"[s & 7] + ((s >> 4) + 1);
export const sqFrom = (n) => (n.charCodeAt(0) - 97) + (n.charCodeAt(1) - 49) * 16;
export const PIECE_CHARS = " PNBRQK  pnbrqk";

// Zobrist keys: two 32-bit halves so collisions are negligible without BigInt
let seed = 0x9e3779b9;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const Z = { piece: [new Int32Array(16 * 128), new Int32Array(16 * 128)], side: [rnd(), rnd()], castle: [new Int32Array(16), new Int32Array(16)], ep: [new Int32Array(128), new Int32Array(128)] };
for (let k = 0; k < 2; k++) {
  for (let i = 0; i < 16 * 128; i++) Z.piece[k][i] = rnd();
  for (let i = 0; i < 16; i++) Z.castle[k][i] = rnd();
  for (let i = 0; i < 128; i++) Z.ep[k][i] = rnd();
}

// castling rights lost when a piece moves from/to these squares
const CASTLE_MASK = new Uint8Array(128).fill(15);
CASTLE_MASK[0] = 15 & ~2; CASTLE_MASK[7] = 15 & ~1; CASTLE_MASK[4] = 15 & ~3;
CASTLE_MASK[112] = 15 & ~8; CASTLE_MASK[119] = 15 & ~4; CASTLE_MASK[116] = 15 & ~12;

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export class Position {
  constructor(fen = START_FEN) { this.load(fen); }

  load(fen) {
    const [placement, side, castle, ep, half, full] = fen.trim().split(/\s+/);
    this.board = new Int8Array(128);
    this.king = [0, 0];
    let r = 7, f = 0;
    for (const ch of placement) {
      if (ch === "/") { r--; f = 0; }
      else if (ch >= "1" && ch <= "8") f += +ch;
      else {
        const t = " pnbrqk".indexOf(ch.toLowerCase());
        if (t < 1) throw new Error("bad FEN piece " + ch);
        const p = t | (ch === ch.toLowerCase() ? BLACK : 0);
        this.board[r * 16 + f] = p;
        if (t === KING) this.king[p & BLACK ? 1 : 0] = r * 16 + f;
        f++;
      }
    }
    this.side = side === "b" ? 1 : 0;
    this.castle = (castle.includes("K") ? 1 : 0) | (castle.includes("Q") ? 2 : 0) | (castle.includes("k") ? 4 : 0) | (castle.includes("q") ? 8 : 0);
    this.ep = ep && ep !== "-" ? sqFrom(ep) : -1;
    this.half = +(half || 0); this.full = +(full || 1);
    this.stack = []; this.history = [];
    this.rehash();
  }

  rehash() {
    let a = 0, b = 0;
    for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.board[s]) { a ^= Z.piece[0][this.board[s] * 128 + s]; b ^= Z.piece[1][this.board[s] * 128 + s]; }
    if (this.side) { a ^= Z.side[0]; b ^= Z.side[1]; }
    a ^= Z.castle[0][this.castle]; b ^= Z.castle[1][this.castle];
    if (this.ep >= 0) { a ^= Z.ep[0][this.ep]; b ^= Z.ep[1][this.ep]; }
    this.h1 = a; this.h2 = b;
  }

  fen() {
    let out = "";
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[r * 16 + f];
        if (!p) { empty++; continue; }
        if (empty) { out += empty; empty = 0; }
        out += PIECE_CHARS[p];
      }
      if (empty) out += empty;
      if (r) out += "/";
    }
    const c = (this.castle & 1 ? "K" : "") + (this.castle & 2 ? "Q" : "") + (this.castle & 4 ? "k" : "") + (this.castle & 8 ? "q" : "");
    return `${out} ${this.side ? "b" : "w"} ${c || "-"} ${this.ep >= 0 ? sqName(this.ep) : "-"} ${this.half} ${this.full}`;
  }

  // is square s attacked by side `by` (0 white, 1 black)?
  attacked(s, by) {
    const b = this.board, col = by ? BLACK : 0;
    // pawns
    const pd = by ? 15 : -15, pd2 = by ? 17 : -17; // squares a pawn of `by` would attack s from
    let t = s + pd; if (!(t & 0x88) && b[t] === (PAWN | col)) return true;
    t = s + pd2; if (!(t & 0x88) && b[t] === (PAWN | col)) return true;
    for (const o of N_OFF) { t = s + o; if (!(t & 0x88) && b[t] === (KNIGHT | col)) return true; }
    for (const o of K_DIR) { t = s + o; if (!(t & 0x88) && b[t] === (KING | col)) return true; }
    for (const d of B_DIR) {
      for (t = s + d; !(t & 0x88); t += d) { const p = b[t]; if (p) { if (p === (BISHOP | col) || p === (QUEEN | col)) return true; break; } }
    }
    for (const d of R_DIR) {
      for (t = s + d; !(t & 0x88); t += d) { const p = b[t]; if (p) { if (p === (ROOK | col) || p === (QUEEN | col)) return true; break; } }
    }
    return false;
  }

  inCheck(side = this.side) { return this.attacked(this.king[side], side ^ 1); }

  // pseudo-legal moves (may leave own king in check); capturesOnly for quiescence
  pseudo(capturesOnly = false) {
    const out = [], b = this.board, us = this.side, col = us ? BLACK : 0;
    const isEnemy = (p) => p && (p & BLACK) !== col;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s];
      if (!p || (p & BLACK) !== col) continue;
      const t = p & 7;
      if (t === PAWN) {
        const fwd = us ? -16 : 16, startRank = us ? 6 : 1, promoRank = us ? 0 : 7;
        const one = s + fwd;
        const addPawn = (to, flags) => {
          if ((to >> 4) === promoRank) for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT]) out.push(move(s, to, flags | F_PROMO, pr));
          else out.push(move(s, to, flags));
        };
        if (!(one & 0x88) && !b[one] && (!capturesOnly || (one >> 4) === promoRank)) {
          addPawn(one, 0);
          const two = one + fwd;
          if (!capturesOnly && (s >> 4) === startRank && !b[two]) out.push(move(s, two, F_DOUBLE));
        }
        for (const dc of [fwd - 1, fwd + 1]) {
          const to = s + dc;
          if (to & 0x88) continue;
          if (isEnemy(b[to])) addPawn(to, F_CAPTURE);
          else if (to === this.ep) out.push(move(s, to, F_CAPTURE | F_EP));
        }
      } else if (t === KNIGHT || t === KING) {
        for (const o of t === KNIGHT ? N_OFF : K_DIR) {
          const to = s + o;
          if (to & 0x88) continue;
          const q = b[to];
          if (!q) { if (!capturesOnly) out.push(move(s, to)); }
          else if (isEnemy(q)) out.push(move(s, to, F_CAPTURE));
        }
        if (t === KING && !capturesOnly) this.castles(s, out);
      } else {
        const dirs = t === BISHOP ? B_DIR : t === ROOK ? R_DIR : K_DIR;
        for (const d of dirs) {
          for (let to = s + d; !(to & 0x88); to += d) {
            const q = b[to];
            if (!q) { if (!capturesOnly) out.push(move(s, to)); continue; }
            if (isEnemy(q)) out.push(move(s, to, F_CAPTURE));
            break;
          }
        }
      }
    }
    return out;
  }

  castles(s, out) {
    const b = this.board, us = this.side, them = us ^ 1;
    if (us === 0 && s === 4) {
      if (this.castle & 1 && !b[5] && !b[6] && b[7] === ROOK && !this.attacked(4, them) && !this.attacked(5, them) && !this.attacked(6, them)) out.push(move(4, 6, F_CASTLE));
      if (this.castle & 2 && !b[3] && !b[2] && !b[1] && b[0] === ROOK && !this.attacked(4, them) && !this.attacked(3, them) && !this.attacked(2, them)) out.push(move(4, 2, F_CASTLE));
    } else if (us === 1 && s === 116) {
      if (this.castle & 4 && !b[117] && !b[118] && b[119] === (ROOK | BLACK) && !this.attacked(116, them) && !this.attacked(117, them) && !this.attacked(118, them)) out.push(move(116, 118, F_CASTLE));
      if (this.castle & 8 && !b[115] && !b[114] && !b[113] && b[112] === (ROOK | BLACK) && !this.attacked(116, them) && !this.attacked(115, them) && !this.attacked(114, them)) out.push(move(116, 114, F_CASTLE));
    }
  }

  // play a pseudo-legal move; returns false (and undoes it) if it leaves our king in check
  make(m) {
    const b = this.board, from = mFrom(m), to = mTo(m), fl = mFlags(m), p = b[from], us = this.side;
    let cap = b[to], capSq = to;
    if (fl & F_EP) { capSq = to + (us ? 16 : -16); cap = b[capSq]; }
    this.stack.push({ m, cap, castle: this.castle, ep: this.ep, half: this.half, h1: this.h1, h2: this.h2 });
    this.history.push(this.h1);
    let a = this.h1, h = this.h2;
    const xp = (piece, sq) => { a ^= Z.piece[0][piece * 128 + sq]; h ^= Z.piece[1][piece * 128 + sq]; };
    if (cap) { xp(cap, capSq); b[capSq] = 0; }
    xp(p, from); b[from] = 0;
    const placed = fl & F_PROMO ? mPromo(m) | (us ? BLACK : 0) : p;
    xp(placed, to); b[to] = placed;
    if ((p & 7) === KING) {
      this.king[us] = to;
      if (fl & F_CASTLE) {
        const [rf, rt] = to === 6 ? [7, 5] : to === 2 ? [0, 3] : to === 118 ? [119, 117] : [112, 115];
        const r = b[rf]; xp(r, rf); b[rf] = 0; xp(r, rt); b[rt] = r;
      }
    }
    a ^= Z.castle[0][this.castle]; h ^= Z.castle[1][this.castle];
    this.castle &= CASTLE_MASK[from] & CASTLE_MASK[to];
    a ^= Z.castle[0][this.castle]; h ^= Z.castle[1][this.castle];
    if (this.ep >= 0) { a ^= Z.ep[0][this.ep]; h ^= Z.ep[1][this.ep]; }
    this.ep = fl & F_DOUBLE ? (from + to) >> 1 : -1;
    if (this.ep >= 0) { a ^= Z.ep[0][this.ep]; h ^= Z.ep[1][this.ep]; }
    this.half = cap || (p & 7) === PAWN ? 0 : this.half + 1;
    if (us) this.full++;
    this.side ^= 1; a ^= Z.side[0]; h ^= Z.side[1];
    this.h1 = a; this.h2 = h;
    if (this.attacked(this.king[us], us ^ 1)) { this.unmake(); return false; }
    return true;
  }

  unmake() {
    const u = this.stack.pop(); this.history.pop();
    const b = this.board, m = u.m, from = mFrom(m), to = mTo(m), fl = mFlags(m);
    this.side ^= 1;
    const us = this.side;
    if (us) this.full--;
    const moved = fl & F_PROMO ? PAWN | (us ? BLACK : 0) : b[to];
    b[from] = moved; b[to] = 0;
    if (fl & F_EP) b[to + (us ? 16 : -16)] = u.cap; else b[to] = u.cap;
    if ((moved & 7) === KING) {
      this.king[us] = from;
      if (fl & F_CASTLE) {
        const [rf, rt] = to === 6 ? [7, 5] : to === 2 ? [0, 3] : to === 118 ? [119, 117] : [112, 115];
        b[rf] = b[rt]; b[rt] = 0;
      }
    }
    this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.h1 = u.h1; this.h2 = u.h2;
  }

  // null move for search (pass the turn)
  makeNull() {
    this.stack.push({ m: 0, cap: 0, castle: this.castle, ep: this.ep, half: this.half, h1: this.h1, h2: this.h2 });
    this.history.push(this.h1);
    if (this.ep >= 0) { this.h1 ^= Z.ep[0][this.ep]; this.h2 ^= Z.ep[1][this.ep]; }
    this.ep = -1; this.side ^= 1; this.h1 ^= Z.side[0]; this.h2 ^= Z.side[1];
  }
  unmakeNull() { const u = this.stack.pop(); this.history.pop(); this.side ^= 1; this.ep = u.ep; this.h1 = u.h1; this.h2 = u.h2; }

  legal() {
    const out = [];
    for (const m of this.pseudo()) if (this.make(m)) { this.unmake(); out.push(m); }
    return out;
  }

  // draw by fifty-move rule or repetition (any earlier occurrence counts inside search)
  isRepetition() {
    const n = this.history.length;
    for (let i = n - 2; i >= Math.max(0, n - this.half); i -= 2) if (this.history[i] === this.h1) return true;
    return false;
  }

  status() {
    const moves = this.legal();
    if (!moves.length) return this.inCheck() ? "checkmate" : "stalemate";
    if (this.half >= 100) return "fifty-move draw";
    let reps = 0; for (const h of this.history) if (h === this.h1) reps++;
    if (reps >= 2) return "threefold repetition";
    if (this.insufficient()) return "insufficient material";
    return null;
  }

  insufficient() {
    const minors = [];
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const t = this.board[s] & 7;
      if (!t || t === KING) continue;
      if (t === KNIGHT || t === BISHOP) minors.push(t); else return false;
    }
    return minors.length <= 1;
  }

  // standard algebraic notation for a legal move
  san(m) {
    const from = mFrom(m), to = mTo(m), fl = mFlags(m), t = this.board[from] & 7;
    let s;
    if (fl & F_CASTLE) s = (to & 7) === 6 ? "O-O" : "O-O-O";
    else {
      const piece = " NBRQK"[t - 1] || "";
      s = "";
      if (t === PAWN) { if (fl & F_CAPTURE) s = "abcdefgh"[from & 7]; }
      else {
        s = " PNBRQK"[t];
        const twins = this.legal().filter((x) => x !== m && mTo(x) === to && (this.board[mFrom(x)] & 7) === t);
        if (twins.length) {
          const sameFile = twins.some((x) => (mFrom(x) & 7) === (from & 7)), sameRank = twins.some((x) => mFrom(x) >> 4 === from >> 4);
          s += !sameFile ? "abcdefgh"[from & 7] : !sameRank ? (from >> 4) + 1 : sqName(from);
        }
      }
      void piece;
      if (fl & F_CAPTURE) s += "x";
      s += sqName(to);
      if (fl & F_PROMO) s += "=" + " PNBRQK"[mPromo(m)];
    }
    if (this.make(m)) {
      if (this.inCheck()) s += this.legal().length ? "+" : "#";
      this.unmake();
    }
    return s;
  }

  uci(m) { return sqName(mFrom(m)) + sqName(mTo(m)) + (mFlags(m) & F_PROMO ? " pnbrqk"[mPromo(m)] : ""); }
  fromUci(str) { return this.legal().find((m) => this.uci(m) === str) ?? null; }
}

export function perft(pos, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of pos.pseudo()) {
    if (!pos.make(m)) continue;
    n += depth === 1 ? 1 : perft(pos, depth - 1);
    pos.unmake();
  }
  return n;
}
