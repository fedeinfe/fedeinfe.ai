// The visitor's signature: drawn on the hero's sheet, shown again on the certificate. It never leaves the browser.
const key = "school:firma";
export const pad = { width: 300, height: 84 };

/** One list of x, y, x, y… for every stroke, in the units of the pad. */
export type Strokes = number[][];

export function read(): Strokes {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(saved) ? saved.filter((s) => Array.isArray(s) && s.every(Number.isFinite)) : [];
  } catch {
    return [];
  }
}

export function save(strokes: Strokes) {
  try {
    if (strokes.length) localStorage.setItem(key, JSON.stringify(strokes));
    else localStorage.removeItem(key);
  } catch {
    /* Private windows may refuse: the signature stays on the page. */
  }
  document.dispatchEvent(new CustomEvent("school:firma"));
}

export const long = (strokes: Strokes) =>
  strokes.reduce((sum, s) => {
    for (let i = 2; i < s.length; i += 2) sum += Math.hypot(s[i] - s[i - 2], s[i + 1] - s[i - 1]);
    return sum;
  }, 0);

/** Curves through the middle of each pair of points, so a mouse does not draw corners. */
export const path = (strokes: Strokes) =>
  strokes
    .map((s) => {
      let d = `M${s[0]} ${s[1]}`;
      for (let i = 2; i < s.length - 2; i += 2) d += `Q${s[i]} ${s[i + 1]} ${(s[i] + s[i + 2]) / 2} ${(s[i + 1] + s[i + 3]) / 2}`;
      return d + `L${s.at(-2)} ${s.at(-1)}`;
    })
    .join("");

/** The one drawn for who presses «Firma al posto mio». */
export const sample: Strokes = [
  Array.from({ length: 90 }, (_, i) => {
    const t = i / 89;
    const turn = t * Math.PI * 2 * 5.5;
    const tall = 24 * (1 - t * 0.72) * (0.72 + 0.28 * Math.sin(t * 9));
    return [Math.round((38 + t * 178 + Math.sin(turn) * 11) * 10) / 10, Math.round((44 - Math.cos(turn) * tall) * 10) / 10];
  }).flat(),
  [52, 71, 96, 66, 150, 63, 206, 62, 258, 58, 240, 66],
];
