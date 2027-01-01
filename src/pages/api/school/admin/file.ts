// Films, captions, covers and attachments sent from the lesson page of the dashboard, in pieces that resume.
import type { APIRoute } from "astro";
import { existsSync, mkdirSync, renameSync, rmSync, statfsSync, statSync } from "node:fs";
import { join } from "node:path";
import { edited, everything, library, type Edit } from "../../../../school/catalog";
import { arrived, fileName, receive } from "../../../../school/publish";
import { empty, refresh, sameOrigin, store } from "../../../../school/server";
export const prerender = false;

export const PUT: APIRoute = async (ctx) => {
  const who = ctx.locals.admin;
  if (!who) return empty(404);
  if (!sameOrigin(ctx)) return empty(403);
  const query = ctx.url.searchParams;
  const l = everything.find((x) => String(x.id) === query.get("lesson"));
  const name = (query.get("name") ?? "").normalize("NFC");
  const sha256 = query.get("sha256") ?? "";
  if (!l || !fileName.test(name) || name.endsWith(".part") || name === "lesson.json" || !/^[a-f0-9]{64}$/.test(sha256)) return empty(400);
  const final = library().own(l, name);
  const coming = join(final, "..", ".in-arrivo", sha256);
  // The disk is the one of the orders: a film never fills it.
  const { bavail, bsize } = statfsSync(library().root);
  if (bavail * bsize < Number(query.get("total")) + 1_000_000_000) return empty(507);
  const number = (key: string) => Number(query.get(key) ?? NaN);
  const result = await receive(coming, number("offset"), new Uint8Array(await ctx.request.arrayBuffer()), number("total"), sha256);
  if (result === "gap") return Response.json(arrived(coming), { status: 409 });
  if (result === "more") return empty(202);
  if (result !== "done") return empty(result === "damaged" ? 422 : 400);
  mkdirSync(join(final, ".."), { recursive: true });
  renameSync(coming, final);
  rmSync(join(final, "..", ".in-arrivo"), { recursive: true, force: true });
  const edit: Edit = { ...edited(l.id) };
  if (name === "video.mp4") {
    const seconds = Math.round(number("seconds"));
    if (seconds > 0 && seconds < 36_000) edit.seconds = seconds;
  } else if (!["it.vtt", "poster.jpg"].includes(name)) {
    edit.added = [...(edit.added ?? []).filter((f) => f.name !== name), { name, size: statSync(final).size }];
    edit.removed = (edit.removed ?? []).filter((old) => old !== name);
  }
  const db = store();
  db.run("INSERT INTO edits VALUES(?,?,?) ON CONFLICT(lesson) DO UPDATE SET data=excluded.data,updated=excluded.updated", l.id, JSON.stringify(edit), Date.now());
  refresh();
  db.write(who.email, `Caricato ${name} nella lezione ${l.id}`);
  return empty(existsSync(final) ? 201 : 500);
};
