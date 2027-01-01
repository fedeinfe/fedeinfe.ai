import type { APIRoute } from "astro";
import { existsSync } from "node:fs";
import { everything, allowed, library } from "../../../../../school/catalog";
import { admin, student, empty } from "../../../../../school/server";
import { stream } from "../../../../../school/media";
export const prerender = false;
export const GET: APIRoute = (ctx) => {
  const l = everything.find((x) => String(x.id) === ctx.params.id);
  if (!l || !((l.live && allowed(l, student(ctx))) || admin(ctx))) return empty(404);
  const lib = library();
  const file = ctx.params.file || "";
  if (!["video.mp4", "poster.jpg", "it.vtt"].includes(file) && !lib.sheet(l)?.downloads.some((d) => d.name === file)) return empty(404);
  const path = lib.path(l, file);
  if (!path || !existsSync(path)) return empty(404);
  return stream(ctx.request, path, file);
};
export const HEAD = GET;
