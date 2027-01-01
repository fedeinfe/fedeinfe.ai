// The lesson page saves here: where the video stopped, what was played, notes, exercise and answers.
import type { APIRoute } from "astro";
import { sameOrigin, student, store, empty } from "../../../school/server";
import { allowed, complete, lessons } from "../../../school/catalog";
import type { Change } from "../../../school/store";
export const prerender = false;
/** In a note, it sends the note to Federico. The videos teach it. */
const tag = /@\s?fede\s?infe/i;
export const POST: APIRoute = async (ctx) => {
  if (!sameOrigin(ctx)) return empty(403);
  const user = student(ctx);
  if (!user) return empty(401);
  if (Number(ctx.request.headers.get("content-length")) > 50000) return empty(413);
  const data = await ctx.request.json().catch(() => null);
  const l = lessons.find((x) => x.id === data?.lesson);
  if (!l || !allowed(l, user)) return empty(403);
  const db = store();
  const patch: Change = {};
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
  const seconds = number(data.seconds);
  if (seconds !== undefined) patch.seconds = Math.max(0, Math.min(l.seconds, Math.floor(seconds)));
  if (typeof data.answer === "string" && data.answer.length <= 5000) patch.answer = data.answer;
  if (typeof data.notes === "string" && data.notes.length <= 5000) patch.notes = data.notes;
  if (typeof data.exercise === "boolean") patch.exercise = Number(data.exercise);
  if (typeof data.completed === "boolean") patch.completed = data.completed ? Date.now() : 0;
  if (data.quiz === 1 || data.quiz === -1) patch.quiz = data.quiz;
  if (data.vote === 1 || data.vote === 2 || data.vote === 3) patch.vote = data.vote;
  // Played seconds come a few at a time: a larger number is a mistake or a trick.
  const played = Math.min(120, Math.floor(number(data.played) ?? 0));
  const at = Math.max(0, Math.min(l.seconds, Math.floor(number(data.at) ?? 0)));
  if (!Object.keys(patch).length && played <= 0) return empty(400);
  db.save(user.id, l.id, patch);
  if (played > 0) db.watch(user.id, l.id, at, played);
  else db.present(user.id);
  db.seen(user.id);
  if (patch.completed && user.enrolled && !user.finished && complete(db.progress(user.id))) db.finish(user.id);
  if (patch.notes !== undefined) {
    if (tag.test(patch.notes) && user.enrolled) db.ask(user.id, l.id, patch.notes.trim());
    else db.withdraw(user.id, l.id);
  }
  return empty(204);
};
