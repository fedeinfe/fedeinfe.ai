// The lessons: the syllabus in program.json with what has been changed or added from the dashboard on top.
import program from "./program.json" with { type: "json" };
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Progress, Student } from "./store";

export type Unit = {
  /** The number people see. It is also the key of the progress: never give it to another lesson. */
  id: number;
  slug: string;
  title: string;
  module: string;
  seconds: number;
  /** What who finishes it can do, in one line. */
  gain: string;
  /** Open to everyone. */
  free: boolean;
  /** Not needed for the certificate. */
  optional: boolean;
  /** On the site. A hidden one is seen only from the dashboard. */
  live: boolean;
  /** A notice above the guide, for when the Claude app changes. */
  alert: string;
};
export type Material = { name: string; size: number };
export type Quiz = { question: string; choices: { text: string; right: boolean }[]; why: string };
export type Sheet = { guide: string; exercise: string; help: string; quiz: Quiz | null; downloads: Material[] };
/** What the dashboard changed. A field that is missing stays as it came from the editing Mac. */
export type Edit = Partial<Omit<Unit, "id">> & Partial<Omit<Sheet, "downloads">> & { added?: Material[]; removed?: string[] };

/** The lessons on the site, in order. The array is always the same one: `reload` changes what is inside. */
export const lessons: Unit[] = [];
/** Every lesson, hidden ones too. Only for the dashboard. */
export const everything: Unit[] = [];
export const modules: string[] = [];
const edits = new Map<number, Edit>();
const original = new Map(program.map((l) => [l.id, { free: false, optional: false, live: true, alert: "", ...l } satisfies Unit as Unit]));
export const edited = (id: number) => edits.get(id);
/** Came with the site, so the original can be brought back. An added lesson cannot. */
export const builtIn = (id: number) => original.has(id);

export function reload(rows: { lesson: number; data: string }[]) {
  edits.clear();
  for (const row of rows) edits.set(row.lesson, JSON.parse(row.data));
  const ids = [...new Set([...original.keys(), ...edits.keys()])].sort((a, b) => a - b);
  everything.length = lessons.length = modules.length = 0;
  for (const id of ids) {
    const base = original.get(id) ?? { id, slug: "", title: "", module: "", seconds: 0, gain: "", free: false, optional: false, live: false, alert: "" };
    const edit = edits.get(id) ?? {};
    const unit = { ...base };
    for (const key of Object.keys(base) as (keyof Unit)[]) if (key !== "id" && edit[key] !== undefined) Object.assign(unit, { [key]: edit[key] });
    everything.push(unit);
  }
  lessons.push(...everything.filter((l) => l.live));
  modules.push(...new Set(everything.map((l) => l.module)));
}
reload([]);

/** The colour of each module: its number, its lessons and their pages. The classes are in school.css. */
export const tones = ["gold", "blue", "pink", "red", "white"] as const;
export type Tone = (typeof tones)[number];
export const moduleTone = (module: string): Tone => tones[Math.max(0, modules.indexOf(module)) % tones.length];
export const tone = (l: Unit) => moduleTone(l.module);
/** "3. Token, limiti e modelli" without its number. */
export const moduleName = (module: string) => module.replace(/^\d+\.\s*/, "");
export const minutes = () => Math.round(lessons.reduce((t, l) => t + l.seconds, 0) / 60);
/** "2 ore e 23 minuti" */
export function length() {
  const all = minutes();
  const hours = Math.floor(all / 60);
  const rest = all % 60;
  if (!hours) return `${all} minuti`;
  return `${hours} or${hours > 1 ? "e" : "a"}${rest ? ` e ${rest} minut${rest > 1 ? "i" : "o"}` : ""}`;
}
export const pad = (n: number) => String(n).padStart(2, "0");
export const clock = (sec: number) => Math.floor(sec / 60) + ":" + pad(Math.floor(sec % 60));
export const url = (l: Unit) => "/school/lezioni/" + l.slug;
export const lesson = (id: number) => lessons.find((l) => l.id === id);
export const after = (l: Unit) => lessons[lessons.indexOf(l) + 1] as Unit | undefined;
export const preview = (l: Unit) => l.free;
/** The first lesson open to everyone, the one the sales page shows. */
export const sample = () => lessons.find((l) => l.free) as Unit | undefined;
export const allowed = (l: Unit, student?: Student) => !!student?.enrolled || preview(l);
/** The lessons the certificate asks for. */
export const required = () => lessons.filter((l) => !l.optional);
export const complete = (rows: Progress[]) => required().every((l) => rows.some((r) => r.lesson === l.id && r.completed));
export function resume(rows: Progress[], enrolled: boolean) {
  const available = lessons.filter((l) => enrolled || preview(l));
  const recent = rows.find((r) => available.some((l) => l.id === r.lesson));
  return (
    available.find((l) => l.id === recent?.lesson && !recent.completed) ??
    available.find((l) => !rows.some((r) => r.lesson === l.id && r.completed)) ??
    available[0] ??
    lessons[0]
  );
}

const names = ["video.mp4", "it.vtt", "poster.jpg"] as const;
/** The files of the lessons: the snapshot sent from the editing Mac and, before it, what was uploaded from the dashboard. */
export function library() {
  const root = resolve(process.env.SCHOOL_CONTENT || ".school-local/content");
  const file = join(root, "current");
  const version = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  const dir = /^build-[a-zA-Z0-9]+$/.test(version) ? join(root, version) : null;
  const own = (unit: Unit, name: string) => join(root, "extra", unit.slug, name);
  const path = (unit: Unit, name: string) => {
    const replaced = own(unit, name);
    if (existsSync(replaced)) return replaced;
    return dir ? join(dir, unit.slug, name) : "";
  };
  const has = (unit: Unit, name: string) => existsSync(path(unit, name));
  function sheet(unit: Unit): Sheet | undefined {
    const source = dir ? join(dir, unit.slug, "lesson.json") : "";
    const edit = edits.get(unit.id);
    const base: Sheet | undefined = source && existsSync(source) ? JSON.parse(readFileSync(source, "utf8")) : undefined;
    if (!base && !edit?.guide) return;
    const kept = (base?.downloads ?? []).filter((d) => !edit?.removed?.includes(d.name) && !edit?.added?.some((a) => a.name === d.name));
    return {
      guide: edit?.guide ?? base?.guide ?? "",
      exercise: edit?.exercise ?? base?.exercise ?? "",
      help: edit?.help ?? base?.help ?? "",
      quiz: edit?.quiz !== undefined ? edit.quiz : (base?.quiz ?? null),
      downloads: [...kept, ...(edit?.added ?? [])],
    };
  }
  const hasSheet = (l: Unit) => !!edits.get(l.id)?.guide || (!!dir && existsSync(join(dir, l.slug, "lesson.json")));
  const hasVideo = (l: Unit) => has(l, "video.mp4");
  /** What a lesson still needs before people can buy the course. */
  function missing(l: Unit) {
    const data = sheet(l);
    return [
      !data && "la scheda",
      !has(l, names[0]) && "il video",
      // A lesson made from the dashboard can do without: it must never close the sales by itself.
      builtIn(l.id) && !has(l, names[1]) && "i sottotitoli",
      builtIn(l.id) && !has(l, names[2]) && "la copertina",
      ...(data?.downloads ?? []).filter((d) => !has(l, d.name)).map((d) => d.name),
    ].filter((x): x is string => !!x);
  }
  const ready = () => lessons.length > 0 && lessons.every((l) => !missing(l).length);
  return { root, path, own, sheet, hasSheet, hasVideo, missing, ready };
}
