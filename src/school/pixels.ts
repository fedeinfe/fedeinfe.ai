const colours = ["#ffc53d", "#2f5bff", "#ff8fcb", "#ff4f2e", "#fff"];

/** A burst of coloured pixels from the middle of an element. Nothing for whoever asks for less motion. */
export function burst(from: Element, count = 46) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = from.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.style.cssText = `position:fixed;z-index:9;pointer-events:none;left:${box.left + box.width / 2}px;top:${box.top + box.height / 2}px`;
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  const flights = Array.from({ length: count }, (_, i) => {
    const pixel = document.createElement("i");
    const size = 8 + Math.floor(Math.random() * 3) * 6;
    pixel.style.cssText = `position:absolute;width:${size}px;height:${size}px;background:${colours[i % colours.length]}`;
    layer.append(pixel);
    const x = (Math.random() - 0.5) * Math.min(innerWidth, 900);
    const up = 130 + Math.random() * 300;
    return pixel.animate(
      [
        { transform: "translate(-50%,-50%) scale(.3)" },
        { transform: `translate(${x * 0.7}px,${-up}px) rotate(90deg)`, offset: 0.4, easing: "cubic-bezier(.5,0,.9,.6)" },
        { transform: `translate(${x}px,${innerHeight * 0.6}px) rotate(270deg)`, opacity: 1, offset: 0.95 },
        { transform: `translate(${x}px,${innerHeight * 0.65}px) rotate(270deg)`, opacity: 0 },
      ],
      { duration: 1100 + Math.random() * 700, easing: "cubic-bezier(.1,.7,.4,1)" },
    ).finished;
  });
  void Promise.allSettled(flights).then(() => layer.remove());
}
