// nano-fish UI: board, engine worker, and the game-tree sunburst.
import { KING, Position, START_FEN, mFrom, mTo, sqName } from "./core/chess.js";

const $ = (id) => document.getElementById(id);
const GLYPH = { 1: "♟", 2: "♞", 3: "♝", 4: "♜", 5: "♛", 6: "♚" };

// ------------------------------------------------------------------------------- game state ----
let startFen = START_FEN, moves = [], pos = new Position(), flipped = false, selected = -1, lastMove = null;
let thinking = false, thinkId = 0, engineInfo = null;

function rebuild() { pos = new Position(startFen); for (const u of moves) pos.make(pos.fromUci(u)); }
const human = () => $("side").value === "watch" ? -1 : $("side").value === "w" ? 0 : 1;

// ---------------------------------------------------------------------------------- board ----
function renderBoard() {
  const legal = selected >= 0 ? pos.legal().filter((m) => mFrom(m) === selected) : [];
  const targets = new Map(legal.map((m) => [mTo(m), m]));
  const checkSq = pos.inCheck() ? pos.king[pos.side] : -1;
  let html = "";
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const r = flipped ? row : 7 - row, f = flipped ? 7 - col : col, s = r * 16 + f, p = pos.board[s];
    const cls = ["sq", (r + f) % 2 ? "l" : "d"];
    if (lastMove && (s === lastMove[0] || s === lastMove[1])) cls.push("last");
    if (s === selected) cls.push("sel");
    if (s === checkSq) cls.push("chk");
    html += `<div class="${cls.join(" ")}" data-s="${s}">` +
      (p ? `<span class="pc ${p & 8 ? "b" : "w"}">${GLYPH[p & 7]}</span>` : "") +
      (targets.has(s) ? (p ? `<span class="ring"></span>` : `<span class="dot"></span>`) : "") +
      (col === 0 ? `<span class="co r">${r + 1}</span>` : "") + (row === 7 ? `<span class="co f">${"abcdefgh"[f]}</span>` : "") + `</div>`;
  }
  $("board").innerHTML = html;
  $("fen").value = pos.fen();
  renderMoves();
  drawArrow();
  const st = pos.status();
  const toMove = pos.side ? "Black" : "White";
  $("turn").innerHTML = st ? "" : `<span style="color:var(--fg)">${toMove}</span> to move`;
  $("status").innerHTML = st ? `<b>${st === "checkmate" ? `Checkmate. ${pos.side ? "White" : "Black"} wins.` : "Draw: " + st + "."}</b>` :
    thinking ? `nano-fish is thinking…` : human() === pos.side ? "Your move. Click a piece, then a square." : "";
}

function renderMoves() {
  const p = new Position(startFen); const out = [];
  moves.forEach((u, i) => {
    const m = p.fromUci(u), san = p.san(m);
    if (p.side === 0 || i === 0) out.push(`<b>${p.full}.${p.side ? ".." : ""}</b>`);
    out.push(`<span>${san}</span>`); p.make(m);
  });
  $("moves").innerHTML = out.join("");
  $("moves").scrollTop = 1e9;
}

function sqCenter(s) {
  const r = s >> 4, f = s & 7, size = $("board").clientWidth / 8;
  const col = flipped ? 7 - f : f, row = flipped ? r : 7 - r;
  return [(col + 0.5) * size, (row + 0.5) * size];
}
function drawArrow() {
  const svg = $("arrows"), w = $("board").clientWidth;
  svg.setAttribute("viewBox", `0 0 ${w} ${w}`); svg.style.width = w + "px"; svg.style.height = w + "px";
  svg.style.left = "0"; svg.style.top = "0";
  if (!thinking || !engineInfo?.best) { svg.innerHTML = ""; return; }
  const m = pos.fromUci(engineInfo.best); if (m == null) { svg.innerHTML = ""; return; }
  const [x1, y1] = sqCenter(mFrom(m)), [x2, y2] = sqCenter(mTo(m));
  const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len, size = w / 8;
  const ex = x2 - ux * size * 0.28, ey = y2 - uy * size * 0.28;
  svg.innerHTML = `<defs><marker id="ah" markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" fill="#ffd479"/></marker></defs>
    <line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="#ffd479" stroke-opacity=".85" stroke-width="${size * 0.16}" stroke-linecap="round" marker-end="url(#ah)"/>`;
}

$("board").addEventListener("click", (e) => {
  const el = e.target.closest(".sq"); if (!el) return;
  if (thinking || pos.status() || human() !== pos.side) return;
  const s = +el.dataset.s, p = pos.board[s];
  if (selected >= 0) {
    const cand = pos.legal().filter((m) => mFrom(m) === selected && mTo(m) === s);
    if (cand.length) {
      const m = cand.find((x) => (x >> 14 & 7) === 5) ?? cand[0]; // auto-queen
      play(m); return;
    }
  }
  selected = p && ((p & 8) ? 1 : 0) === pos.side ? s : -1;
  renderBoard();
});

function play(m) {
  moves.push(pos.uci(m)); lastMove = [mFrom(m), mTo(m)];
  pos.make(m); selected = -1;
  renderBoard(); scheduleTree(); maybeEngine();
}

// --------------------------------------------------------------------------------- engine ----
let engine = new Worker("worker.js", { type: "module" });
engine.onmessage = (e) => {
  const m = e.data;
  if (m.id !== thinkId) return;
  if (m.type === "error") { $("status").textContent = m.message; thinking = false; return; }
  engineInfo = m.info;
  if (m.type === "depth") { addThinkRow(m.info); drawArrow(); setEval(m.info); }
  if (m.type === "best") {
    thinking = false;
    const mv = m.info && pos.fromUci(m.info.best);
    if (mv != null) play(mv); else renderBoard();
  }
};
function maybeEngine() {
  if (pos.status() || human() === pos.side) return;
  thinking = true; thinkId++; engineInfo = null;
  $("think-rows").innerHTML = "";
  $("thinkhdr").textContent = `${pos.side ? "black" : "white"} · ${$("think").value / 1000}s budget`;
  engine.postMessage({ type: "think", id: thinkId, fen: startFen, moves, ms: +$("think").value });
  renderBoard();
}
const fmtEval = (i) => i.mate ? (i.mate > 0 ? "#" : "#-") + Math.abs(i.mate) : ((i.score / 100) >= 0 ? "+" : "") + (i.score / 100).toFixed(2);
function addThinkRow(i) {
  const tr = document.createElement("tr");
  tr.innerHTML = `<td>${i.depth}</td><td>${fmtEval(i)}</td><td>${i.nodes.toLocaleString()}</td><td>${(i.nps / 1000).toFixed(0)}k</td><td class="pv">${i.pv.slice(0, Math.min(8, i.depth + 2)).join(" ")}</td>`;
  $("think-rows").appendChild(tr);
  const rows = $("think-rows").children; while (rows.length > 14) rows[0].remove();
  $("thinknote").innerHTML = `Depth ${i.depth}: ${i.cutoffs.toLocaleString()} cutoffs, <b>${(i.firstCutRate * 100).toFixed(0)}%</b> of them on the first move tried (good move ordering), ${i.ttHits.toLocaleString()} transposition-table hits.`;
}
function setEval(i) { // white's perspective
  const cp = (pos.side ? -1 : 1) * (i.mate ? Math.sign(i.mate) * 3000 : i.score);
  const w = 1 / (1 + Math.exp(-cp / 350));
  $("evalw").style.height = (w * 100).toFixed(1) + "%";
}

// ------------------------------------------------------------------------------- controls ----
function newGame(fen = START_FEN) {
  thinkId++; thinking = false;
  startFen = fen; moves = []; lastMove = null; selected = -1; rebuild();
  flipped = $("side").value === "b";
  $("think-rows").innerHTML = ""; $("evalw").style.height = "50%";
  renderBoard(); scheduleTree(); maybeEngine();
}
$("new").onclick = () => newGame();
$("side").onchange = () => { flipped = $("side").value === "b"; renderBoard(); if (!thinking) maybeEngine(); };
$("flip").onclick = () => { flipped = !flipped; renderBoard(); };
$("undo").onclick = () => {
  if (thinking) { thinkId++; thinking = false; }
  const n = human() < 0 ? 1 : pos.side === human() ? 2 : 1;
  moves = moves.slice(0, Math.max(0, moves.length - n)); rebuild();
  lastMove = null; selected = -1; renderBoard(); scheduleTree();
};
$("fen").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  try { new Position($("fen").value).legal(); newGame($("fen").value); } catch (err) { $("status").textContent = "bad FEN: " + err.message; }
});
window.addEventListener("resize", drawArrow);

// --------------------------------------------------------------------------- tree sunburst ----
let treeWorker = null, treeTimer = 0, tree = null, treeMode = 1, fade = 1, fadeTarget = 1, hover = null, treeId = 0;
function scheduleTree() {
  clearTimeout(treeTimer);
  treeTimer = setTimeout(() => {
    if (pos.status()) return;
    if (treeWorker) treeWorker.terminate();
    treeWorker = new Worker("worker.js", { type: "module" });
    const id = ++treeId;
    treeWorker.onmessage = (e) => { if (e.data.id === id && e.data.type === "tree") { tree = layout(e.data); renderTreeStats(); drawSun(); } };
    treeWorker.postMessage({ type: "explain", id, fen: startFen, moves, depth: 3 });
  }, 120);
}

// node: [name, score, visited, children] → add angles. Width ∝ leaves under it.
function layout(data) {
  const leaves = (n) => (n.L = n[3].length ? n[3].reduce((s, c) => s + leaves(c), 0) : 1);
  const root = { 3: data.tree, L: 0 };
  leaves(root);
  const place = (n, a0, a1, depth, path) => {
    n.a0 = a0; n.a1 = a1; n.d = depth; n.path = path;
    let a = a0;
    // best-scoring moves first so the strong line starts at 12 o'clock
    for (const c of n[3]) { const w = (a1 - a0) * c.L / n.L; place(c, a, a + w, depth + 1, [...path, c]); a += w; }
  };
  root[3].sort((a, b) => b[1] - a[1]);
  place(root, -Math.PI / 2, Math.PI * 1.5, 0, []);
  return { ...data, root };
}

function renderTreeStats() {
  const mm = tree.minimaxNodes, ab = tree.abNodes;
  $("t-mm").textContent = mm.toLocaleString();
  $("t-ab").textContent = ab.toLocaleString();
  $("t-skip").textContent = ((1 - ab / mm) * 100).toFixed(1) + "%";
  $("t-same").innerHTML = tree.same ? `<span style="color:var(--mint)">yes ✓</span> <span style="color:var(--muted)">both pick ${tree.root[3][0][0]}</span>` : `<span style="color:var(--red)">no</span>`;
}

function scoreColor(s, alpha) { // s from the root mover's view, centipawns: red ← sand → mint
  const t = Math.tanh(s / 250), mid = [214, 190, 132];
  const end = t >= 0 ? [92, 224, 168] : [255, 96, 92], u = Math.abs(t);
  const c = mid.map((x, k) => Math.round(x + (end[k] - x) * u));
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

function drawSun() {
  if (!tree) return;
  const cv = $("sun"), ctx = cv.getContext("2d"), W = cv.width, cx = W / 2, cy = W / 2;
  const R = W / 2 - 8, r0 = W * 0.09, ring = (R - r0) / tree.depth;
  ctx.clearRect(0, 0, W, W);
  const walk = (n) => {
    for (const c of n[3]) {
      const inner = r0 + (c.d - 1) * ring + 1.5, outer = r0 + c.d * ring - 1.5;
      const visible = c[2] ? 1 : 1 - fade * 0.93;
      const span = c.a1 - c.a0;
      const gap = span > 0.01 ? 0.0025 : 0;
      ctx.beginPath(); ctx.arc(cx, cy, outer, c.a0 + gap, c.a1 - gap); ctx.arc(cx, cy, inner, c.a1 - gap, c.a0 + gap, true); ctx.closePath();
      const hot = hover && hover.path.includes(c);
      ctx.fillStyle = visible > 0.999 ? scoreColor(c[1], 1) : mix(scoreColor(c[1], 1), "rgb(17,21,28)", 1 - visible);
      ctx.fill();
      if (hot) { ctx.strokeStyle = "#ffd479"; ctx.lineWidth = 3; ctx.stroke(); }
      if (c[3].length) walk(c);
    }
  };
  walk(tree.root);
  // labels on ring 1 when the slice is wide enough
  ctx.font = `600 ${Math.round(W * 0.019)}px Inter, system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const c of tree.root[3]) {
    const a = (c.a0 + c.a1) / 2, rr = r0 + ring * 0.5;
    if (ctx.measureText(c[0]).width + W * 0.012 > (c.a1 - c.a0) * rr) continue;
    ctx.save(); ctx.translate(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    let rot = a + Math.PI / 2; if (rot > Math.PI / 2 && rot < Math.PI * 1.5) rot += Math.PI;
    ctx.rotate(rot); ctx.fillStyle = "#0b0f15"; ctx.fillText(c[0], 0, 0); ctx.restore();
  }
  // center
  ctx.beginPath(); ctx.arc(cx, cy, r0 - 4, 0, 7); ctx.fillStyle = "#0b0f15"; ctx.fill(); ctx.strokeStyle = "#313b49"; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = "#e8eef5"; ctx.font = `700 ${Math.round(W * 0.024)}px Inter, system-ui, sans-serif`; ctx.fillText(tree.side ? "Black" : "White", cx, cy - W * 0.013);
  ctx.fillStyle = "#8a96a6"; ctx.font = `500 ${Math.round(W * 0.017)}px Inter, system-ui, sans-serif`; ctx.fillText("to move", cx, cy + W * 0.017);
}
const lerp = (a, b, t) => Math.round(a + (b - a) * t);
function mix(rgba, rgb, t) {
  const a = rgba.match(/[\d.]+/g).map(Number), b = rgb.match(/[\d.]+/g).map(Number);
  return `rgb(${lerp(a[0], b[0], t)},${lerp(a[1], b[1], t)},${lerp(a[2], b[2], t)})`;
}

$("tmodes").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  treeMode = +b.dataset.m; fadeTarget = treeMode ? 1 : 0;
  document.querySelectorAll("#tmodes button").forEach((x) => x.classList.toggle("on", x === b));
  $("t-ab").parentElement && ($("t-ab").style.opacity = treeMode ? 1 : 0.35);
  animateFade();
};
function animateFade() {
  const step = () => { fade += (fadeTarget - fade) * 0.18; if (Math.abs(fade - fadeTarget) < 0.01) fade = fadeTarget; drawSun(); if (fade !== fadeTarget) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

$("sun").addEventListener("mousemove", (e) => {
  if (!tree) return;
  const cv = $("sun"), rect = cv.getBoundingClientRect(), k = cv.width / rect.width;
  const x = (e.clientX - rect.left) * k - cv.width / 2, y = (e.clientY - rect.top) * k - cv.width / 2;
  const W = cv.width, R = W / 2 - 8, r0 = W * 0.09, ring = (R - r0) / tree.depth;
  const r = Math.hypot(x, y); let a = Math.atan2(y, x); if (a < -Math.PI / 2) a += Math.PI * 2;
  const d = Math.ceil((r - r0) / ring);
  let n = tree.root, found = null;
  for (let lvl = 1; lvl <= d && n; lvl++) { n = n[3].find((c) => a >= c.a0 && a < c.a1); if (lvl === d) found = n; }
  if (r < r0 || r > R) found = null;
  if (found !== hover) { hover = found; drawSun(); }
  const tip = $("tip");
  if (!found) { tip.style.display = "none"; return; }
  const line = found.path.map((c) => c[0]).join(" "), sc = found[1];
  const prunedBy = !found[2] ? found.path.find((c) => !c[2]) : null;
  const evalTxt = Math.abs(sc) > 20000 ? (sc > 0 ? "forced mate for " : "gets mated: ") + (tree.side ? "Black" : "White") : `${sc >= 0 ? "+" : ""}${(sc / 100).toFixed(2)} for ${tree.side ? "Black" : "White"}`;
  tip.innerHTML = `<div class="line">${line}</div><div class="s" style="color:${scoreColor(sc, 1)}">${evalTxt}</div>` +
    `<div class="why">${found[2] ? `visited by alpha-beta · ${found.L.toLocaleString()} position${found.L > 1 ? "s" : ""} below` :
      `<b style="color:#ffd479">skipped by alpha-beta.</b> ${prunedBy === found ? "A sibling reply already refuted the move above it, so nothing here can change the answer." : `Everything under ${prunedBy[0]} was cut off.`}`}</div>`;
  const box = $("sun").parentElement.getBoundingClientRect();
  tip.style.display = "block";
  tip.style.left = Math.min(e.clientX - box.left + 16, box.width - 290) + "px";
  tip.style.top = (e.clientY - box.top + 14) + "px";
});
$("sun").addEventListener("mouseleave", () => { hover = null; $("tip").style.display = "none"; drawSun(); });

// --------------------------------------------------------------------------- static charts ----
const PERFT = [20, 400, 8902, 197281, 4865609, 119060324, 3195901860, 84998978956];
$("perft").innerHTML = PERFT.map((n, i) => `<div class="row"><span class="n">after ${i + 1} move${i ? "s" : ""} (ply)</span>
  <div><div class="b" style="width:${(Math.log10(n) / Math.log10(PERFT[7])) * 100}%"></div></div><span class="v">${n.toLocaleString()}</span></div>`).join("") +
  `<div class="note" style="margin-top:4px">bar length is logarithmic: each step right is ~30x more</div>`;

// from bench/results.json (npm run bench)
const SPEED = [["minimax", 74209976], ["+ alpha-beta", 680496], ["+ move ordering", 182986], ["+ transposition table", 134784], ["+ null-move pruning", 67289]];
$("speed").innerHTML = SPEED.map(([k, n], i) => `<div class="row ${i === SPEED.length - 1 ? "hl" : ""}"><span class="n">${k}</span>
  <div><div class="b" style="width:${Math.max(0.6, (Math.log10(n) - 4) / (Math.log10(SPEED[0][1]) - 4) * 100)}%"></div></div>
  <span class="v">${n.toLocaleString()}</span></div>`).join("") +
  `<div class="note" style="margin-top:4px"><b>${Math.round(SPEED[0][1] / SPEED[4][1]).toLocaleString()}x</b> fewer positions for the same move. Log scale.</div>`;

// ------------------------------------------------------------------------------------ boot ----
const q = new URLSearchParams(location.search);
if (q.get("side")) $("side").value = q.get("side");
if (q.get("think")) $("think").value = q.get("think");
newGame(q.get("fen") || START_FEN);
void KING; void sqName;
