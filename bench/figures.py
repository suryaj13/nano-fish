# banner for the profile README.  python3 bench/figures.py
import json, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
r = json.load(open("bench/results.json"))
MUT, GR, FG = "#8b949e", "#30363d", "#e6edf3"
row = next(x for x in r["table"] if x["depth"] == 5)
names = [k for k in row if k != "depth"]
vals = [row[k]["nodes"] for k in names]
fig = plt.figure(figsize=(12.8, 4.0), facecolor="#0d1117")
fig.text(0.05, 0.72, "nano-fish", fontsize=50, fontweight="bold", color=FG)
fig.text(0.05, 0.56, "a tiny chess engine you can watch think", fontsize=21, color=MUT)
fig.text(0.05, 0.40, "alpha-beta · move ordering · transposition table", fontsize=13.5, color="#58a6ff", family="DejaVu Sans Mono")
fig.text(0.05, 0.13, f"{vals[0] / vals[-1]:,.0f}x", fontsize=46, fontweight="bold", color="#ffd479")
fig.text(0.245, 0.155, "fewer positions than minimax, same move (depth 5)", fontsize=15, color=FG)
ax = fig.add_axes([0.70, 0.24, 0.26, 0.56]); ax.set_facecolor("#0d1117")
ax.barh(range(len(names)), vals, color=["#8b949e", "#f2a33a", "#f2c14e", "#ffd479", "#7ee2b8"], height=0.65)
ax.set_xscale("log"); ax.invert_yaxis()
ax.set_yticks(range(len(names)), [n.replace("+ ", "+") for n in names], fontsize=10, color=FG)
ax.tick_params(axis="x", labelsize=9, colors=MUT)
for s in ax.spines.values(): s.set_color(GR)
ax.spines["top"].set_visible(False); ax.spines["right"].set_visible(False)
fig.text(0.70, 0.07, "positions searched (log scale)", fontsize=11, color=MUT)
fig.text(0.05, 0.03, "github.com/suryaj13/nano-fish", fontsize=11, color=MUT, family="DejaVu Sans Mono")
fig.savefig("assets/banner.png", dpi=100, facecolor="#0d1117")
