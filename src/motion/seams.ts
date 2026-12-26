// Between one band and the next, the colour below arrives as cubes that rain on its edge and settle into the fringe.
// The scroll drives them: going back they fly up again. Without this script the bands keep the flat fringe of school.css.
import { Stage, bounce, calm, chance, clamp, type Rgb, whileSeen } from "./cubes";

// The same squares as --fringe, 24 columns by 3 rows.
const rows = ["#................#....#.", "......##.#####....##..##", ".####.##########.#.#####"];
const cells = rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === "#" ? [[x, y]] : [])));

function seam(band: HTMLElement) {
  const canvas = document.createElement("canvas");
  canvas.className = "seam";
  canvas.setAttribute("aria-hidden", "true");
  band.prepend(canvas);
  const stage = new Stage(canvas);
  let colour: Rgb = [0, 0, 0];
  let size = 0;
  let width = 0;
  let last = -1;
  const born = performance.now() + 500;
  const place = () => {
    width = canvas.clientWidth;
    stage.fit();
    size = clamp(innerWidth * 0.017, 13, 24);
    colour = getComputedStyle(band).backgroundColor.match(/[\d.]+/g)!.slice(0, 3).map(Number) as Rgb;
    last = -1;
  };
  whileSeen(
    canvas,
    (now) => {
      if (canvas.clientWidth !== width) place();
      // They land while the edge is still low in the window, so nobody has to read through them. The footer has less room to do it.
      const at = scrollY + canvas.getBoundingClientRect().bottom;
      const end = Math.min(at - innerHeight * 0.7, document.documentElement.scrollHeight - innerHeight - 4);
      const start = end - innerHeight * 0.32;
      // An edge that is in the window before any scroll gets its cubes by itself, once.
      const alone = start < 0 ? clamp((now - born) / 1300) : 0;
      const progress = Math.max(alone, clamp((scrollY - start) / (innerHeight * 0.32)));
      if (Math.abs(progress - last) < 0.0005) return start < 0 && alone < 1;
      last = progress;
      stage.clear();
      const floor = stage.h;
      for (let from = 0; from * size < stage.w; from += 24)
        for (const [cx, cy] of cells) {
          const n = (from + cx) * 7 + cy * 131;
          // The rows at the bottom land first.
          const p = clamp((progress - (2 - cy) * 0.14 - chance(n) * 0.3) / 0.42);
          if (p <= 0) continue;
          const v = (1 - p) ** 2;
          stage.cube({
            x: (from + cx + 0.5) * size + (chance(n + 5) - 0.5) * 120 * v,
            y: floor - (2.5 - cy) * size - (1 - bounce(p)) * (floor * 0.68 + chance(n + 1) * floor * 0.14),
            z: v * 260 * (chance(n + 2) - 0.2),
            // They grow out of nothing: at the top of the canvas a whole cube would be cut in two.
            size: (size + 0.6) * Math.min(1, p * 5),
            rx: v * 6 * (chance(n + 3) - 0.5),
            ry: v * 6 * (chance(n + 4) - 0.5),
            rz: v * 5 * (chance(n + 6) - 0.5),
            colour,
          });
        }
      return start < 0 && alone < 1;
    },
    "60px",
  );
}
if (!calm()) for (const band of document.querySelectorAll<HTMLElement>("main > .band:not(:first-child), .band.end")) seam(band);
