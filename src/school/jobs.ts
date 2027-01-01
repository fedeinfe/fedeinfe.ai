// What the School does by itself while it runs.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { lesson, library } from "./catalog";
import { catchUp } from "./checkout";
import { asked } from "./mail";
import { flush, post } from "./outbox";
import { accounts, demo, desk, site, store } from "./server";
import { day, type Question } from "./store";
import { home } from "./vault";

const minute = 60_000;
export const backups = () => join(home(), "backups");

/** One copy of the database a day, the last fourteen are kept. */
export function backup(name = day()) {
  const folder = backups();
  mkdirSync(folder, { recursive: true });
  const path = join(folder, `school-${name}.sqlite`);
  if (!existsSync(path)) {
    // It takes its name only when it is whole.
    const half = path + ".part";
    rmSync(half, { force: true });
    store().run("VACUUM INTO ?", half);
    renameSync(half, path);
  }
  const old = readdirSync(folder).filter((name) => /^school-\d{4}-\d\d-\d\d\.sqlite$/.test(name)).sort().slice(0, -14);
  for (const name of old) rmSync(join(folder, name));
  return path;
}

/** Uploads left halfway more than a day ago: they share the disk with the orders. */
function sweep() {
  const extra = join(library().root, "extra");
  if (!existsSync(extra)) return;
  for (const slug of readdirSync(extra)) {
    const coming = join(extra, slug, ".in-arrivo");
    if (!existsSync(coming)) continue;
    for (const name of readdirSync(coming)) if (statSync(join(coming, name)).mtimeMs < Date.now() - 86_400_000) rmSync(join(coming, name), { force: true });
  }
}

/** Tells Federico about the new questions, once whoever writes has stopped for five minutes. */
function tell() {
  const fresh = store().all<Question & { email: string; name: string }>(
    "SELECT q.*,s.email,s.name FROM questions q JOIN students s ON s.id=q.student WHERE q.replied=0 AND q.told=0 AND q.updated<? ORDER BY q.id",
    Date.now() - 5 * minute,
  );
  if (!fresh.length) return;
  for (const q of fresh) store().run("UPDATE questions SET told=? WHERE id=?", Date.now(), q.id);
  void post(desk(), "domanda", asked(fresh.map((q) => ({ who: q.name || q.email, lesson: `Lezione ${q.lesson}, ${lesson(q.lesson)?.title ?? ""}`, text: q.text })), site + "/school/admin/domande"));
}

let started = false;
/** Starts the rounds, once. server.mjs asks for it as soon as it listens. */
export function start() {
  if (started || demo || !accounts) return;
  started = true;
  let turn = 0;
  const round = async () => {
    try {
      tell();
      await flush();
      if (turn++ % 10 === 0) {
        await catchUp();
        backup();
        sweep();
        store().run("DELETE FROM checkouts WHERE payment='' AND created<?", Date.now() - 90 * 86_400_000);
      }
    } catch (cause) {
      console.error("[school] giro", cause);
    }
  };
  setTimeout(round, 4_000).unref();
  setInterval(round, minute).unref();
}
