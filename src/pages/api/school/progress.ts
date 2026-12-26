import type { APIRoute } from "astro";
import { sameOrigin, student, store, empty } from "../../../school/server";
import { allowed, lessons } from "../../../school/catalog";
import type { Change } from "../../../school/store";
export const prerender = false;
export const POST: APIRoute = async (ctx) => {
  if (!sameOrigin(ctx)) return empty(403);
  const user = student(ctx);
  if (!user) return empty(401);
  if (Number(ctx.request.headers.get("content-length")) > 50000) return empty(413);
  const data = await ctx.request.json().catch(() => null);
  const l = lessons.find((x) => x.id === data?.lesson);
  if (!l || !allowed(l, user)) return empty(403);
  const patch: Change = {};
  if (typeof data.seconds === "number" && Number.isFinite(data.seconds))
    patch.seconds = Math.max(0, Math.min(l.seconds, Math.floor(data.seconds)));
  if (typeof data.answer === "string" && data.answer.length <= 5000) patch.answer = data.answer;
  if (typeof data.notes === "string" && data.notes.length <= 5000) patch.notes = data.notes;
  if (typeof data.exercise === "boolean") patch.exercise = Number(data.exercise);
  if (typeof data.completed === "boolean") patch.completed = data.completed ? Date.now() : 0;
  if (!Object.keys(patch).length) return empty(400);
  store().save(user.id, l.id, patch);
  return empty(204);
};
