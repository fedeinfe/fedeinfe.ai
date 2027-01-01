// What leaves the dashboard as a file: the lists for a spreadsheet and the copy of the database.
import type { APIRoute } from "astro";
import { createReadStream, rmSync, statSync } from "node:fs";
import { Readable } from "node:stream";
import { people, sales } from "../../../../school/admin/data";
import { kinds, states } from "../../../../school/admin/say";
import { required } from "../../../../school/catalog";
import { backup } from "../../../../school/jobs";
import { empty, store } from "../../../../school/server";
import { day } from "../../../../school/store";
export const prerender = false;

/** For Excel in Italian: semicolons, decimal commas, and no cell that starts a formula. */
function csv(rows: (string | number)[][]) {
  const cell = (value: string | number) => {
    if (typeof value === "number") return String(value).replace(".", ",");
    const safe = /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
    return /[";\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return "\ufeff" + rows.map((row) => row.map(cell).join(";")).join("\r\n") + "\r\n";
}
const when = (time: number) => (time ? day(time) : "");

export const GET: APIRoute = ({ locals, url }) => {
  if (!locals.admin) return empty(404);
  const what = url.searchParams.get("cosa");
  const file = (name: string, type: string, body: BodyInit, size?: number) =>
    new Response(body, { headers: { "content-type": type, "content-disposition": `attachment; filename="${name}"`, "x-content-type-options": "nosniff", ...(size && { "content-length": String(size) }) } });
  if (what === "studenti") {
    const rows = people().map((p) => [p.email, p.name, states[p.state], p.kind ? kinds[p.kind] : "", when(p.since), p.spent / 100, p.done, required().length, Math.round(p.watched / 60), when(p.last), when(p.finished)]);
    return file(`studenti-${day()}.csv`, "text/csv; charset=utf-8", csv([["Email", "Nome", "Stato", "Come", "Corso dal", "Pagato", "Lezioni fatte", "Lezioni", "Minuti visti", "Ultima visita", "Finito il"], ...rows]));
  }
  if (what === "vendite") {
    const rows = sales().map((o) => {
      const bill = o.invoice ? (JSON.parse(o.invoice) as { name: string; tax: string; address: string; sdi: string }) : undefined;
      return [when(o.paid), o.email ?? "", o.name ?? "", kinds[o.kind], o.cents / 100, o.returned / 100, (o.cents - o.returned) / 100, o.code, o.source, o.payment, bill?.name ?? "", bill?.tax ?? "", bill?.address ?? "", bill?.sdi ?? "", o.invoiced];
    });
    return file(`vendite-${day()}.csv`, "text/csv; charset=utf-8", csv([["Data", "Email", "Nome", "Come", "Pagato", "Rimborsato", "Resta", "Codice", "Provenienza", "Riferimento", "Fattura a", "CF o P. IVA", "Indirizzo", "SDI o PEC", "Fattura emessa"], ...rows]));
  }
  if (what === "copia") {
    // The one of the night may be hours old: this is the database as it is now.
    const path = backup("adesso-" + Date.now());
    store().write(locals.admin.email, "Scaricata una copia dell’archivio");
    return file(`school-${day()}.sqlite`, "application/vnd.sqlite3", Readable.toWeb(createReadStream(path).on("close", () => rmSync(path, { force: true }))) as ReadableStream, statSync(path).size);
  }
  return empty(404);
};
