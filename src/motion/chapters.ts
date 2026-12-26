// The chapter bar of the reels: one piece per section, and it fills while the page is read.
const bands = [...document.querySelectorAll<HTMLElement>("main > .band")];
if (bands.length > 2) {
  const bar = document.createElement("div");
  bar.className = "chapters";
  bar.setAttribute("aria-hidden", "true");
  const pieces = bands.map((band) => {
    const piece = document.createElement("i");
    piece.style.flexGrow = String(Math.round(band.offsetHeight));
    bar.append(piece);
    return piece;
  });
  document.body.append(bar);
  let frame = 0;
  const read = () => {
    frame = 0;
    const end = document.documentElement.scrollHeight - innerHeight;
    // The line is read at the top of the window when the page starts and at the bottom when it ends.
    const line = innerHeight * Math.min(1, scrollY / Math.max(1, end));
    let under = bands[0];
    bands.forEach((band, i) => {
      const box = band.getBoundingClientRect();
      pieces[i].style.setProperty("--full", String(Math.min(1, Math.max(0, (line - box.top) / box.height))));
      if (box.top <= 14) under = band;
    });
    bar.classList.toggle("on", scrollY > innerHeight * 0.25);
    bar.classList.toggle("light", under.matches(".gold, .pink, .red, .white"));
  };
  const ask = () => (frame ||= requestAnimationFrame(read));
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask, { passive: true });
  read();
}
export {};
