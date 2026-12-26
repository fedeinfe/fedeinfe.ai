// The faces of the computer: pixels on an 18 by 16 grid, drawn on its screen in the same place as the printed smile.
type Pixel = [x: number, y: number, w: number, h: number];
const eyes = (x = 0, y = 0): Pixel[] => [
  [4 + x, y, 2, 5],
  [12 + x, y, 2, 5],
];
const closed: Pixel[] = [
  [3, 3, 4, 1],
  [11, 3, 4, 1],
];
const arches: Pixel[] = [3, 11].flatMap((x): Pixel[] => [
  [x, 2, 1, 2],
  [x + 1, 1, 2, 1],
  [x + 3, 2, 1, 2],
]);
const hearts: Pixel[] = [2, 11].flatMap((x): Pixel[] => [
  [x, 0, 2, 3],
  [x + 3, 0, 2, 3],
  [x + 2, 1, 1, 4],
  [x + 1, 3, 1, 1],
  [x + 3, 3, 1, 1],
]);
const smile: Pixel[] = [
  [1, 7, 2, 2],
  [15, 7, 2, 2],
  [2, 9, 2, 2],
  [14, 9, 2, 2],
  [3, 11, 3, 2],
  [12, 11, 3, 2],
  [5, 13, 8, 2],
];
const grin: Pixel[] = [
  [2, 8, 14, 2],
  [3, 10, 12, 2],
  [4, 12, 10, 1],
  [5, 13, 8, 1],
];
const open: Pixel[] = [
  [4, 7, 10, 1],
  [3, 8, 1, 6],
  [14, 8, 1, 6],
  [4, 14, 10, 1],
];
const wavy: Pixel[] = [
  [4, 11, 2, 2],
  [6, 10, 2, 2],
  [8, 11, 2, 2],
  [10, 10, 2, 2],
  [12, 11, 2, 2],
];
const shut: Pixel[] = [[4, 10, 10, 2]];

const draw = (...parts: Pixel[][]) =>
  parts
    .flat()
    .map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`)
    .join("");

/** The still face, looking a pixel towards x and y. */
export const look = (x = 0, y = 0) => draw(eyes(x, y), smile);
export const faces = {
  blink: draw(closed, smile),
  happy: draw(arches, grin),
  love: draw(hearts, grin),
  wink: draw([eyes()[0], closed[1]], smile),
  oops: draw(eyes(), wavy),
  open: draw(eyes(), open),
  chew: draw(closed, shut),
};
export type Face = keyof typeof faces;
