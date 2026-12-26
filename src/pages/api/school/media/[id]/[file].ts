import type { APIRoute } from "astro";
import { existsSync } from "node:fs";
import { lessons, allowed, library } from "../../../../../school/catalog";
import { student, empty } from "../../../../../school/server";
import { stream } from "../../../../../school/media";
export const prerender = false;
export const GET: APIRoute = (ctx) => {
  const l = lessons.find((x) => String(x.id) === ctx.params.id);
  if (!l || !allowed(l, student(ctx))) return empty(404);
  const lib = library();
  const file = ctx.params.file || "";
  if (!["video.mp4", "poster.jpg", "it.vtt"].includes(file) && !lib.sheet(l)?.downloads.some((d) => d.name === file))
    return empty(404);
  const path = lib.path(l, file);
  if (!existsSync(path)) return empty(404);
  return stream(ctx.request, path, file, l.id === 20 && file === "studio-luce.html" && ctx.url.searchParams.get("prova") === "1");
};
export const HEAD = GET;
