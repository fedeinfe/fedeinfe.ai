// The built site as it runs without its database, lessons and Stripe. Every page must hold up and promise nothing that is missing.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stage } from "./school-stage.mjs";

const { browser, close } = await stage({ SCHOOL_DB: "-", SCHOOL_CONTENT: mkdtempSync(join(tmpdir(), "school-closed-")) });
const guest = browser();
try {
  for (const path of ["/school/", "/corsi/?da=prova"]) {
    assert.equal(await guest.status(path), 200, path);
    const html = await guest.page(path);
    for (const there of [/data-total[^>]*>79 €/, /Avvisami quando apre/, /data-list-form/]) assert.ok(there.test(html), path + " " + there);
    for (const missing of [/<video/, /school\/accedi/, /school\/acquista/, /Guarda gratis/, /30 giorni per/, /ne restano/i, /Demo locale/, /Blocca/, /Compra il corso/, /id="parole"/])
      assert.ok(!missing.test(html), path + " " + missing);
  }
  for (const path of ["/school/privacy", "/school/accedi"]) assert.equal(await guest.status(path), 200, path);
  for (const path of ["/school/lezioni/02-primo-lavoro-sui-file", "/school/acquista"]) {
    const answer = await guest.request(path);
    assert.equal(answer.status, 302, path);
    assert.match(answer.headers.get("location"), /#lista$/, path);
  }
  for (const path of ["/school/area", "/school/attestato", "/school/grazie?ordine=cs_1", "/school/lezioni/01-claude-e-code", "/school/admin", "/school/admin/studenti"]) assert.equal(await guest.status(path), 302, path);
  for (const path of ["/api/school/media/2/video.mp4", "/api/school/admin/esporta?cosa=copia"]) assert.equal(await guest.status(path), 404, path);
  console.log("Built site without a database: list open, no lessons, accounts or sales, no broken pages OK.");
} finally {
  close();
}
