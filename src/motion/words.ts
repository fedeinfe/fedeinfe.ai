// Titles come in as the captions of the reels do, one word at a time.
import { calm } from "./cubes";

if (!calm())
  for (const title of document.querySelectorAll<HTMLElement>("[data-words]")) {
    let n = 0;
    title.replaceChildren(
      ...title.textContent!.trim().split(/(\s+)/).map((part) => {
        if (!part.trim()) return " ";
        const word = document.createElement("span");
        word.textContent = part;
        word.style.setProperty("--w", String(n++));
        return word;
      }),
    );
    title.classList.add("words");
    if (title.getBoundingClientRect().top < innerHeight * 0.9) continue;
    title.classList.add("unsaid");
    new IntersectionObserver(
      ([entry], self) => {
        if (!entry.isIntersecting) return;
        title.classList.remove("unsaid");
        self.disconnect();
      },
      { rootMargin: "0px 0px -12% 0px" },
    ).observe(title);
  }
