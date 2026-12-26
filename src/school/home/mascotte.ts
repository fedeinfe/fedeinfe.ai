// What the computer does by itself: it blinks, looks at the pointer and reacts to a touch.
import { faces, look, type Face } from "./faces";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const known = new WeakMap<Element, (face: Face, ms: number) => void>();

/** Shows a face for a while, then goes back to the smile. */
export const react = (el: Element | null, face: Face, ms: number) => el && known.get(el)?.(face, ms);

export function mascot(el: HTMLElement) {
  if (known.has(el)) return;
  const path = el.querySelector("[data-face]")!;
  let x = 0;
  let y = 0;
  let busy = 0;
  let seen = false;
  const rest = () => path.setAttribute("d", look(x, y));
  const show = (face: Face, ms: number) => {
    clearTimeout(busy);
    path.setAttribute("d", faces[face]);
    busy = window.setTimeout(() => {
      busy = 0;
      rest();
    }, ms);
  };
  known.set(el, show);
  if (calm) return;

  new IntersectionObserver(([entry]) => (seen = entry.isIntersecting)).observe(el);
  const blink = () => {
    if (seen && !busy) show("blink", 130);
    setTimeout(blink, 2200 + Math.random() * 3400);
  };
  setTimeout(blink, 1800);
  addEventListener(
    "pointermove",
    (e) => {
      if (!seen) return;
      const box = el.getBoundingClientRect();
      const side = (n: number, room: number) => (Math.abs(n) < room ? 0 : Math.sign(n));
      const nx = side(e.clientX - box.left - box.width * 0.48, box.width * 0.16) * 1;
      const ny = side(e.clientY - box.top - box.height * 0.36, box.height * 0.16) * 1;
      if (nx === x && ny === y) return;
      x = nx;
      y = ny;
      if (!busy) rest();
    },
    { passive: true },
  );
  el.addEventListener("click", () => {
    show("love", 1300);
    el.animate(
      [
        { transform: "none" },
        { transform: "translateY(-5%) rotate(-3deg)", offset: 0.35 },
        { transform: "translateY(0) rotate(1.5deg) scale(1.02,.97)", offset: 0.65 },
        { transform: "none" },
      ],
      { duration: 560, easing: "ease-out" },
    );
  });
}
