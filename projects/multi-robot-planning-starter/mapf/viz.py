"""Given: draw a map with starts, goals and paths, or save an animation."""
import matplotlib.pyplot as plt
from matplotlib import animation

from .io import Cell, Grid
from .validate import at


def draw(grid: Grid, starts: list[Cell] = (), goals: list[Cell] = (), paths: list[list[Cell]] = (), out: str | None = None):
    fig, ax = plt.subplots(figsize=(6, 6 * grid.height / max(grid.width, 1)))
    ax.imshow([[0 if grid.free((r, c)) else 1 for c in range(grid.width)] for r in range(grid.height)], cmap="Greys")
    colors = plt.cm.tab20.colors
    for i, p in enumerate(paths):
        ax.plot([c for _, c in p], [r for r, _ in p], color=colors[i % 20], lw=1.5)
    for i, (r, c) in enumerate(starts):
        ax.plot(c, r, "o", color=colors[i % 20], ms=5)
    for i, (r, c) in enumerate(goals):
        ax.plot(c, r, "x", color=colors[i % 20], ms=6)
    ax.set_xticks([]); ax.set_yticks([])
    if out:
        fig.savefig(out, dpi=150, bbox_inches="tight")
    return fig


def animate(grid: Grid, paths: list[list[Cell]], out: str = "results/paths.mp4", fps: int = 4):
    fig = draw(grid)
    ax = fig.axes[0]
    colors = plt.cm.tab20.colors
    dots = [ax.plot([], [], "o", color=colors[i % 20], ms=6)[0] for i in range(len(paths))]

    def frame(t):
        for d, p in zip(dots, paths):
            r, c = at(p, t)
            d.set_data([c], [r])
        return dots

    horizon = max(len(p) for p in paths)
    animation.FuncAnimation(fig, frame, frames=horizon, blit=True).save(out, fps=fps)
    return out
