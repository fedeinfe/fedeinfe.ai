import program from "./program.json";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Progress, Student } from "./store";
export const lessons = program;
export type Unit = (typeof lessons)[number];
export const modules = [...new Set(lessons.map((l) => l.module))];
/** The colour of each module: its number, its lessons and their pages. The classes are in school.css. */
export const tones = ["gold", "blue", "pink", "red", "white"] as const;
export const tone = (l: Unit) => tones[modules.indexOf(l.module) % tones.length];
export const minutes = Math.round(lessons.reduce((t, l) => t + l.seconds, 0) / 60);
export const pad = (n: number) => String(n).padStart(2, "0");
export const clock = (sec: number) => Math.floor(sec / 60) + ":" + pad(Math.floor(sec % 60));
export const url = (l: Unit) => "/school/lezioni/" + l.slug;
export const preview = (l: Unit) => l.id === 2 || l.id === 7;
export const allowed = (l: Unit, student?: Student) => !!student?.enrolled || preview(l);
export function resume(rows: Progress[], enrolled: boolean) {
  const available = lessons.filter((l) => enrolled || preview(l));
  const recent = rows.find((r) => available.some((l) => l.id === r.lesson));
  return (
    available.find((l) => l.id === recent?.lesson && !recent.completed) ??
    available.find((l) => !rows.some((r) => r.lesson === l.id && r.completed)) ??
    available[0]
  );
}
export type Material = { name: string; size: number };
export type Sheet = { guide: string; exercise: string; help: string; downloads: Material[] };
export function library() {
  const root = resolve(process.env.SCHOOL_CONTENT || ".school-local/content");
  const file = join(root, "current");
  const version = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  const dir = /^build-[a-zA-Z0-9]+$/.test(version) ? join(root, version) : null;
  const path = (unit: Unit, name: string) => (dir ? join(dir, unit.slug, name) : "");
  const hasSheet = (l: Unit) => existsSync(path(l, "lesson.json"));
  function sheet(unit: Unit): Sheet | undefined {
    const f = path(unit, "lesson.json");
    if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
  }
  const hasVideo = (l: Unit) => existsSync(path(l, "video.mp4"));
  const ready = () =>
    !!dir &&
    existsSync(join(dir, "index.json")) &&
    readFileSync(join(dir, "index.json"), "utf8") === JSON.stringify(lessons) &&
    lessons.every((l) => {
      const data = sheet(l);
      return (
        data &&
        data.downloads.every((d) => existsSync(path(l, d.name))) &&
        hasVideo(l) &&
        existsSync(path(l, "it.vtt")) &&
        existsSync(path(l, "poster.jpg"))
      );
    });
  return { path, sheet, hasSheet, hasVideo, ready };
}
