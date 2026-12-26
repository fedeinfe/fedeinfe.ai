// Sends approved lessons from the local import to the server and puts them online.
// Usage: node scripts/school-publish.mjs 2 7        only these lessons
//        node scripts/school-publish.mjs tutte      the whole course, needed before sales open
//        node scripts/school-publish.mjs stato      what is online now
// It resumes where it stopped and skips the files that have not changed. The password comes from RESEND_API_KEY, or from ~/.config/fedeinfe-site/booking.env.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import lessons from "../src/school/program.json" with { type: "json" };
import { piece, uploadKey } from "../src/school/publish.ts";

const site = process.env.SCHOOL_SITE || "https://fedeinfe.ai";
const env = process.env.RESEND_API_KEY ? "" : readFileSync(homedir() + "/.config/fedeinfe-site/booking.env", "utf8");
const secret = process.env.RESEND_API_KEY ?? env.match(/^RESEND_API_KEY=["']?([^"'\n]+)/m)?.[1];
const headers = { authorization: "Bearer " + uploadKey(secret), "content-type": "application/octet-stream" };
async function call(method, query, body) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(site + "/api/school/upload?" + new URLSearchParams(query), { method, headers, body, signal: AbortSignal.timeout(120_000) }).catch((cause) => cause);
    if (response instanceof Response && response.status < 500) return response;
    if (response.status === 503) throw Error("Sul server manca la cartella delle lezioni: volume /data e variabile SCHOOL_CONTENT.");
    if (attempt === 4) throw Error("Il server non risponde: " + (response.status ?? response.message));
    await new Promise((done) => setTimeout(done, attempt * 1500));
  }
}

const now = await call("GET", {});
if (now.status !== 200) throw Error("Password rifiutata: RESEND_API_KEY qui e sul server sono diverse.");
const { current } = await now.json();
const wanted = process.argv.slice(2);
if (!wanted.length || wanted[0] === "stato") {
  console.log("Online:", current ?? "nessuna lezione");
  process.exit();
}

const root = resolve(process.env.SCHOOL_CONTENT || ".school-local/content");
const local = join(root, readFileSync(join(root, "current"), "utf8").trim());
const chosen = wanted[0] === "tutte" ? lessons : lessons.filter((l) => wanted.includes(String(l.id)));
if (wanted[0] !== "tutte" && chosen.length !== wanted.length) throw Error("Lezioni non riconosciute: " + wanted.join(" "));
if (readFileSync(join(local, "index.json"), "utf8") !== JSON.stringify(lessons)) throw Error("Importazione vecchia: rilancia pnpm school:import.");
const files = [];
for (const l of chosen) {
  for (const needed of ["lesson.json", "video.mp4", "it.vtt", "poster.jpg"])
    if (!existsSync(join(local, l.slug, needed))) throw Error(`Lezione ${l.id}: manca ${needed}.`);
  for (const name of readdirSync(join(local, l.slug))) files.push(l.slug + "/" + name);
}
files.push("index.json");

// The name of the snapshot comes from what is inside: the same lessons always resume the same upload.
const data = new Map(files.map((file) => [file, readFileSync(join(local, file))]));
const sums = new Map([...data].map(([file, bytes]) => [file, createHash("sha256").update(bytes).digest("hex")]));
const build = "build-" + createHash("sha256").update(JSON.stringify([...sums].sort())).digest("hex").slice(0, 16);
if (build === current) {
  console.log("Già online:", chosen.map((l) => l.id).join(", "));
  process.exit();
}
let sent = 0;
for (const [file, bytes] of data) {
  for (let restarts = 0; ; ) {
    const { done, size } = await (await call("GET", { build, file, sha256: sums.get(file) })).json();
    if (done) break;
    const part = bytes.subarray(size, size + piece);
    const { status } = await call("PUT", { build, file, offset: size, total: bytes.length, sha256: sums.get(file) }, part);
    if (![201, 202, 409, 422].includes(status) || (status > 202 && ++restarts > 3)) throw Error(file + ": il server risponde " + status);
    if (status < 300) sent += part.length;
  }
  console.log(file);
}
const online = await call("POST", { build }, JSON.stringify(files));
if (online.status !== 204) throw Error("Il server non ha messo online la versione: " + online.status);
console.log(`Online: lezioni ${chosen.map((l) => l.id).join(", ")}. Inviati ${(sent / 1e6).toFixed(0)} MB.`);
