// Reads the courses' waiting list from Resend: how many people, where they come from, what they would like to do.
// Usage: node scripts/courses-list.mjs   (the key is RESEND_API_KEY, or the one in ~/.config/fedeinfe-site/booking.env)
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { segments } from "../src/courses/config.ts";

const env = await readFile(homedir() + "/.config/fedeinfe-site/booking.env", "utf8").catch(() => "");
const key = process.env.RESEND_API_KEY ?? env.match(/^RESEND_API_KEY=["']?([^"'\n]+)/m)?.[1];
if (!key) throw new Error("RESEND_API_KEY is missing");

async function get(path) {
  for (;;) {
    const response = await fetch("https://api.resend.com" + path, { headers: { authorization: "Bearer " + key } });
    if (response.ok) return response.json();
    if (response.status !== 429) throw new Error(path.split("?")[0] + " " + response.status);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

async function people(segment) {
  const found = [];
  for (let after = ""; ; ) {
    const page = await get(`/contacts?segment_id=${segment}&limit=100${after}`);
    found.push(...page.data);
    if (!page.has_more || !page.data.length) return found;
    after = "&after=" + page.data.at(-1).id;
  }
}

const [confirmed, pending] = await Promise.all([people(segments.confirmed), people(segments.pending)]);
console.log(`In lista: ${confirmed.length} (${confirmed.filter((person) => person.unsubscribed).length} cancellati). Da confermare: ${pending.length}.`);

const sources = {};
const wishes = [];
// Five at a time: Resend answers ten requests a second.
const queue = [...confirmed, ...pending];
await Promise.all(
  Array.from({ length: 5 }, async () => {
    for (let person; (person = queue.shift()); ) {
      const { properties = {} } = await get("/contacts/" + person.id);
      const source = properties.corsi_provenienza?.value ?? "?";
      sources[source] = (sources[source] ?? 0) + 1;
      if (properties.corsi_richiesta) wishes.push(properties.corsi_richiesta.value);
    }
  }),
);
console.log("\nDa dove arrivano");
for (const [source, count] of Object.entries(sources).sort((a, b) => b[1] - a[1])) console.log(`  ${count}  ${source}`);
console.log("\nCosa vorrebbero far fare a Claude");
for (const wish of wishes) console.log("  - " + wish);
