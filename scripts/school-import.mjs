// Read-only access to the course master. Only student-facing sections leave the editor's folder.
import {
  readFileSync as read,
  writeFileSync as write,
  readdirSync,
  mkdirSync,
  existsSync,
  copyFileSync,
  renameSync,
  mkdtempSync,
  statSync,
} from "node:fs";
import { basename, join, resolve, dirname } from "node:path";
import { execFileSync as run } from "node:child_process";

const source = resolve(process.argv[2] || process.env.SCHOOL_SOURCE || "missing");
const root = resolve(process.env.SCHOOL_CONTENT || ".school-local/content");
const folder = process.env.SCHOOL_GIORNATA || "/Volumes/Optimus/Corsi/base/materiali/Giornata";
const lessons = readdirSync(join(source, "lezioni"))
  .filter((f) => /^\d\d-.+\.md$/.test(f))
  .sort();
if (lessons.length !== 23) throw Error("Servono le 23 schede del corso base.");
const offers = ["preventivo-cascina.pdf", "preventivo-villa.pdf", "preventivo-officina.pdf"];
const materials = join(source, "materiali");
const byUnit = (n) =>
  readdirSync(join(materials, n))
    .filter((name) => !name.startsWith("."))
    .sort()
    .map((name) => n + "/" + name);
const files = {
  1: offers,
  6: ["note-sopralluogo.docx"],
  7: offers,
  9: byUnit("09"),
  10: ["calcolatore.html"],
  11: [...offers, "condizioni-villa.pdf", ...byUnit("11")],
  13: [...offers, "condizioni-villa.pdf", "note-sopralluogo.docx"],
  14: byUnit("14"),
  15: ["09/presentazione.pptx"],
  16: ["mail-1-preventivo.txt", "mail-2-conferma.txt", "mail-3-sollecito.txt", ...byUnit("16")],
  18: byUnit("18"),
  20: ["studio-luce/index.html"],
  21: ["14/budget.xlsx"],
  22: byUnit("22"),
  23: ["calcolatore.html"],
};
const json = (file) => JSON.parse(read(file, "utf8"));
const stamp = (sec) => new Date(Math.round(sec * 1000)).toISOString().slice(11, 23);
function captions(scenes, words) {
  // The narration track has cuts. Map word midpoints to the correct edit, including silent cards.
  let start = 0;
  const cues = [];
  for (const scene of scenes) {
    for (const [from, to, offset] of scene.voce || []) {
      const timeline = start + offset - from;
      let text = "",
        begin = 0,
        end = 0;
      function emit() {
        if (text && end > begin) {
          const last = cues.at(-1);
          // Keep the last word of a sentence with its clause, instead of flashing it by itself.
          if (
            last &&
            begin - last.end < 0.35 &&
            last.text.length + text.length < 82 &&
            (end - begin < 0.9 || last.end - last.begin < 0.9)
          ) {
            last.text += " " + text;
            last.end = end;
          } else cues.push({ begin, end, text });
        }
        text = "";
      }
      for (const { a, b, t } of words) {
        if ((a + b) / 2 < from || (a + b) / 2 >= to) continue;
        if (
          text &&
          !/^[’\x27]/.test(t) &&
          (text.length + t.length > 68 || timeline + b - begin > 4.5 || timeline + a - end > 0.45)
        )
          emit();
        if (!text) begin = timeline + Math.max(a, from);
        text += (text && !/^['’.,!?]/.test(t) && !/['’]$/.test(text) ? " " : "") + t;
        end = timeline + Math.min(b, to);
        if ((/[?!.]$/.test(t) && text.length > 26) || (/,$/.test(t) && text.length >= 48)) emit();
      }
      emit();
    }
    start += scene.dura;
  }
  return (
    "WEBVTT\n\n" +
    cues
      .map(({ begin, end, text }, index) => {
        const stop = Math.min(cues[index + 1]?.begin ?? start, Math.max(end, begin + 1));
        return stamp(begin) + " --> " + stamp(stop) + "\n" + text + "\n\n";
      })
      .join("")
  );
}
function archive(dir, destination) {
  run("zip", ["-q", "-X", "-r", destination, basename(dir), "-x", "*/.*", "*/__MACOSX/*"], { cwd: dirname(dir) });
}
mkdirSync(root, { recursive: true });
const stage = mkdtempSync(join(root, "build-"));
const program = [];
let count = 0;
for (const file of lessons) {
  const slug = file.slice(0, -3);
  const id = Number(slug.slice(0, 2));
  const editor = join(source, "video", slug);
  const raw = read(join(source, "lezioni", file), "utf8");
  const field = (key) => raw.match(new RegExp("^" + key + ': "(.+)"$', "m"))[1];
  const { scene } = json(join(editor, "montaggio.json"));
  const seconds = Math.round(scene.reduce((s, x) => s + x.dura, 0));
  const section = raw
    .split("## Sotto il video")[1]
    .split(/\n## (?:Da verificare|Provato)/)[0]
    .trim();
  const [body, task] = section.split(/\*\*(?:Esercizio \(5 minuti\)\.?|La prova finale\.)\*\*/);
  const [exercise, help] = task.split("**Se non ti torna**");
  if (!help || !exercise || !body || id !== program.length + 1 || !seconds) throw Error(file);
  const unit = { id, slug, title: field("titolo"), module: field("modulo"), plan: field("piano"), seconds };
  program.push(unit);
  const dest = join(stage, slug);
  mkdirSync(dest);
  for (const name of files[id] || [])
    copyFileSync(join(materials, name), join(dest, id === 20 ? "studio-luce.html" : basename(name)));
  if (id === 19) archive(folder, join(dest, "Giornata.zip"));
  if (id === 23) archive(join(materials, "23"), join(dest, "iscrizioni.zip"));
  const downloads = readdirSync(dest)
    .sort()
    .map((name) => ({ name, size: statSync(join(dest, name)).size }));
  const guide = body
    .trim()
    .replace("link al modulo di Studio Luce.", "[Apri il modulo di Studio Luce](/api/school/media/20/studio-luce.html?prova=1).");
  write(join(dest, "lesson.json"), JSON.stringify({ guide, exercise: exercise.trim(), help: help.trim(), downloads }));
  const movie = join(editor, "out", slug + ".mp4");
  if (existsSync(movie)) {
    const actual = Number(
      run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", movie], { encoding: "utf8" }),
    );
    if (Math.abs(actual - seconds) > 1) throw Error("Montaggio diverso dal video: " + slug);
    const vtt = captions(scene, json(join(editor, "work/voce/parole.json")));
    if (!vtt.includes("-->")) throw Error("Sottotitoli mancanti: " + slug);
    write(join(dest, "it.vtt"), vtt);
    copyFileSync(movie, join(dest, "video.mp4"));
    run("ffmpeg", [
      "-loglevel",
      "error",
      "-ss",
      id === 1 ? "52" : "8",
      "-i",
      movie,
      "-frames:v",
      "1",
      "-vf",
      "scale=1100:-2",
      join(dest, "poster.jpg"),
    ]);
    count++;
  }
}
write("src/school/program.json", JSON.stringify(program, null, 2) + "\n");
// Switch complete snapshots only. Never serve a half-copied movie.
write(join(stage, "index.json"), JSON.stringify(program));
write(join(root, basename(stage) + ".tmp"), basename(stage));
renameSync(join(root, basename(stage) + ".tmp"), join(root, "current"));
console.log(stage, program.length, "lezioni,", count, count === 1 ? "filmato con sottotitoli" : "filmati con sottotitoli");
