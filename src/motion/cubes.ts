// The cubes of the reels, drawn on a plain canvas: no 3D library to download.
// Same light, same curves and same moves as the kit of the videos (cubi.js and kit.js in social-infe-dev).

export type Rgb = [number, number, number];
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** Always the same «random» number for the same cube, so a scroll back replays the same flight. */
export const chance = (k: number) => {
  const x = Math.sin(k * 78.233 + 3.17) * 43758.5453;
  return x - Math.floor(x);
};
export const bounce = (p: number) => {
  const n = 7.5625;
  const d = 2.75;
  if (p < 1 / d) return n * p * p;
  if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75;
  if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375;
  return n * (p -= 2.625 / d) * p + 0.984375;
};
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface Cube {
  /** The middle of the cube, in pixels of the canvas; z comes towards the reader. */
  x: number;
  y: number;
  z?: number;
  size: number;
  rx?: number;
  ry?: number;
  rz?: number;
  colour: Rgb;
}
export class Stage {
  ink: CanvasRenderingContext2D;
  w = 0;
  h = 0;
  private dpr = 1;
  constructor(
    public canvas: HTMLCanvasElement,
    private far = 1400,
  ) {
    this.ink = canvas.getContext("2d")!;
  }
  fit() {
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }
  clear() {
    this.ink.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ink.clearRect(0, 0, this.w, this.h);
  }
  /** Draws one cube. The sun is at the top left, in front, and a face that looks at the reader keeps its colour. */
  cube({ x, y, z = 0, size, rx = 0, ry = 0, rz = 0, colour }: Cube) {
    if (size < 0.4) return;
    const { ink, far, w, h } = this;
    const k = far / Math.max(120, far - z);
    const px = w / 2 + (x - w / 2) * k;
    const py = h / 2 + (y - h / 2) * k;
    const s = (size / 2) * k;
    if (px < -s * 2 || px > w + s * 2 || py < -s * 2 || py > h + s * 2) return;
    if (!rx && !ry && !rz) {
      ink.fillStyle = `rgb(${colour.join()})`;
      ink.fillRect(px - s, py - s, s * 2, s * 2);
      return;
    }
    const [sx, cx, sy, cy, sz, cz] = [Math.sin(rx), Math.cos(rx), Math.sin(ry), Math.cos(ry), Math.sin(rz), Math.cos(rz)];
    const a = [cy * cz, sx * sy * cz + cx * sz, -cx * sy * cz + sx * sz];
    const b = [-cy * sz, -sx * sy * sz + cx * cz, cx * sy * sz + sx * cz];
    const c = [sy, -sx * cy, cx * cy];
    for (const [n, u, v] of [
      [a, b, c],
      [b, c, a],
      [c, a, b],
    ]) {
      const side = n[2] < 0 ? -1 : 1;
      const [nx, ny, nz] = [n[0] * side, n[1] * side, n[2] * side];
      if (nz < 0.02) continue;
      const light = clamp(0.36 + nz * 0.64 - ny * 0.2 - nx * 0.14, 0.4, 1.12);
      ink.fillStyle = `rgb(${colour.map((v) => Math.min(255, Math.round(v * light))).join()})`;
      ink.beginPath();
      for (const [i, j] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ])
        ink.lineTo(px + (nx + u[0] * i + v[0] * j) * s, py + (ny + u[1] * i + v[1] * j) * s);
      ink.closePath();
      ink.fill();
    }
  }
}

/** Calls draw while the element is on the screen: at every scroll, and at every frame while draw answers true. */
export function whileSeen(el: Element, draw: (now: number) => boolean | void, margin = "0px") {
  let seen = false;
  let frame = 0;
  const step = (now: number) => {
    frame = 0;
    if (draw(now) && seen) ask();
  };
  const ask = () => {
    if (!frame && seen) frame = requestAnimationFrame(step);
  };
  new IntersectionObserver(
    ([entry]) => {
      seen = entry.isIntersecting;
      ask();
    },
    { rootMargin: margin },
  ).observe(el);
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask, { passive: true });
  return ask;
}
