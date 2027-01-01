// Gathers the course into a snapshot the site can read: films, captions, lesson sheets and files of the kit.
// Usage: pnpm school:import [course folder] [films folder]
// It only reads the course. The sheets stay out of this public repository: here comes only the syllabus, src/school/program.json.
import { execFileSync as run } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync as read, readdirSync, renameSync, statSync, writeFileSync as write } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const saved = join(homedir(), ".config/fedeinfe-site/school-source");
const source = resolve(process.argv[2] || process.env.SCHOOL_SOURCE || (existsSync(saved) ? read(saved, "utf8").trim() : "missing"));
const films = resolve(process.argv[3] || process.env.SCHOOL_FILMS || "/Volumes/Optimus/Reel/corsi/claude-per-intero");
const root = resolve(process.env.SCHOOL_CONTENT || ".school-local/content");
const { scheda, kit } = await import(pathToFileURL(join(source, "school/controlla-schede.mjs")));
const plan = JSON.parse(read(join(source, "school/corso.json"), "utf8"));
const ids = Object.keys(plan.indirizzi).map(Number).sort((a, b) => a - b);

/** A block of text to copy loses the margin it has only in the source. */
const flush = (text) =>
  text.replace(/```(\w*)\n([\s\S]+?)```/g, (_, kind, body) => {
    const margin = Math.min(...body.split("\n").filter((line) => line.trim()).map((line) => line.match(/^ */)[0].length));
    return "```" + kind + "\n" + body.replace(new RegExp(`^ {${margin}}`, "gm"), "") + "```";
  });

/** Typographic apostrophes, except in what has to be copied as it is. */
const curl = (text) => text.split(/(```[\s\S]*?```|`[^`]*`)/).map((part, i) => (i % 2 ? part : part.replace(/(?<=\p{L})'/gu, "’"))).join("");
const words = (text) => curl(flush(text));
const quiz = (q) => ({ question: curl(q.question), choices: q.choices.map((c) => ({ ...c, text: curl(c.text) })), why: curl(q.why) });

mkdirSync(root, { recursive: true });
const stage = mkdtempSync(join(root, "build-"));
const program = [];
for (const id of ids) {
  const number = String(id).padStart(2, "0");
  const slug = `${number}-${plan.indirizzi[id]}`;
  const sheet = scheda(id);
  const module = read(join(source, "copioni", `ep-${number}.md`), "utf8").match(/^Modulo (\d)/m)[1];
  const dest = join(stage, slug);
  mkdirSync(dest);

  const film = join(films, "web", `ep-${number}.mp4`);
  copyFileSync(film, join(dest, "video.mp4"));
  const seconds = Math.round(Number(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", film], { encoding: "utf8" })));
  const captions = readdirSync(join(films, "finiti")).find((name) => name.startsWith(number + " ") && name.endsWith(".vtt"));
  copyFileSync(join(films, "finiti", captions), join(dest, "it.vtt"));
  run("ffmpeg", ["-loglevel", "error", "-y", "-ss", String(sheet.poster), "-i", film, "-frames:v", "1", "-vf", "scale=1280:-2", "-q:v", "3", join(dest, "poster.jpg")]);

  for (const file of sheet.files) {
    const from = join(kit, file);
    if (file === "kit") copyFileSync(kit + ".zip", join(dest, basename(kit) + ".zip"));
    // Empty folders stay in the archive: some lessons need them.
    else if (file.endsWith("/")) run("zip", ["-q", "-X", "-r", join(dest, basename(from) + ".zip"), basename(from), "-x", "*.DS_Store"], { cwd: dirname(from) });
    else copyFileSync(from, join(dest, basename(from)));
  }
  const downloads = readdirSync(dest).filter((name) => !["video.mp4", "it.vtt", "poster.jpg"].includes(name)).sort().map((name) => ({ name, size: statSync(join(dest, name)).size }));
  write(join(dest, "lesson.json"), JSON.stringify({ guide: words(sheet.guide), exercise: words(sheet.exercise), help: words(sheet.help), quiz: quiz(sheet.quiz), downloads }));
  program.push({
    id, slug, title: curl(sheet.title), module: plan.moduli[module], seconds, gain: curl(sheet.gain),
    ...(plan.gratis.includes(id) && { free: true }),
    ...(plan.facoltative.includes(id) && { optional: true }),
  });
}
write("src/school/program.json", JSON.stringify(program, null, 2) + "\n");
// Switch complete snapshots only. Never serve a half-copied film.
write(join(stage, "index.json"), JSON.stringify(program));
write(join(root, basename(stage) + ".tmp"), basename(stage));
renameSync(join(root, basename(stage) + ".tmp"), join(root, "current"));
console.log(stage, program.length, "lezioni,", Math.round(program.reduce((t, l) => t + l.seconds, 0) / 60), "minuti");
