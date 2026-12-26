// Which courses the visitor is looking at. The till, the plan, the bar and the form all read it from here.
import { euro, quote } from "../../courses/content";

type Item = { slug: string; title: string; price: number };
export const items: Item[] = JSON.parse(document.querySelector<HTMLElement>("[data-till]")!.dataset.items!);
let picked = items.map((item) => item.slug);

export const bill = () => quote(picked, items);
export const has = (slug: string) => picked.includes(slug);
export function pick(slugs: string[]) {
  picked = items.map((item) => item.slug).filter((slug) => slugs.includes(slug));
  document.dispatchEvent(new CustomEvent("school:pick"));
}
export const name = (q = bill()) => (q.all ? "Tutti e tre i corsi" : q.chosen.map((c) => c.title).join(" e "));
export const watch = (show: () => void) => {
  document.addEventListener("school:pick", show);
  show();
};
export { euro };
