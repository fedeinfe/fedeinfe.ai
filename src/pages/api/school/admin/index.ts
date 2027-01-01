// Everything the buttons of the dashboard do. The middleware lets in only the admin; each action leaves a line in the log.
import type { APIRoute } from "astro";
import { existsSync, rmSync } from "node:fs";
import { builtIn, edited, everything, library, modules, pad, type Edit, type Quiz } from "../../../../school/catalog";
import { give } from "../../../../school/checkout";
import { answered } from "../../../../school/mail";
import { dailyLimit, draft, flush, post } from "../../../../school/outbox";
import { demo, desk, empty, isAdmin, mayOpen, refresh, sameOrigin, site, store } from "../../../../school/server";
import type { Kind, Question } from "../../../../school/store";
import { connect, disconnect, stripe, validKey } from "../../../../school/till";
import { groups, members, type Group } from "../../../../school/admin/data";
import { broadcast } from "../../../../school/admin/waiting";
import { euros } from "../../../../school/admin/say";
import { isEmail, line } from "../../../../consulting/booking";
import { launch } from "../../../../courses/content";

export const prerender = false;
/** A message for whoever pressed the button. */
class Stop extends Error {}
const stop = (message: string): never => {
  throw new Stop(message);
};
const many = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\r\n/g, "\n").trim().slice(0, max) : "");
/** "79", "79,50", "79.50" in cents. */
const cents = (value: string) => {
  const number = Number(value.replace(/[€\s]/g, "").replace(",", "."));
  return value.trim() && Number.isFinite(number) && number >= 0 ? Math.round(number * 100) : stop("Scrivi l’importo in euro, per esempio 79 o 79,50.");
};

export const POST: APIRoute = async (ctx) => {
  const who = ctx.locals.admin;
  if (!who) return empty(404);
  if (!sameOrigin(ctx)) return empty(403);
  if (Number(ctx.request.headers.get("content-length")) > 600_000) return empty(413);
  const form = await ctx.request.formData().catch(() => null);
  if (!form) return empty(400);
  const db = store();
  const text = (name: string, max = 200) => line(form.get(name), max);
  const on = (name: string) => form.has(name);
  let back = text("back", 300);
  if (!/^\/school\/admin(\/[a-z0-9/-]*)?(\?[^#\s]*)?(#[a-z-]+)?$/.test(back)) back = "/school/admin";
  const go = (to: string, key: "fatto" | "errore", message: string) => {
    const url = new URL(to, site);
    for (const old of ["fatto", "errore"]) url.searchParams.delete(old);
    url.searchParams.set(key, message);
    return ctx.redirect(url.pathname + url.search + url.hash, 303);
  };
  const student = () => db.one<{ id: string; email: string; name: string }>("SELECT id,email,name FROM students WHERE id=?", text("student")) ?? stop("Questa persona non c’è più.");
  const order = () => db.order(text("payment")) ?? stop("Questo ordine non c’è più.");
  const lesson = () => everything.find((l) => l.id === Number(text("lesson"))) ?? stop("Questa lezione non c’è.");
  const write = (what: string, id?: string | null) => db.write(who.email, what, id ?? null);
  const change = (id: number, edit: Edit) => {
    db.run("INSERT INTO edits VALUES(?,?,?) ON CONFLICT(lesson) DO UPDATE SET data=excluded.data,updated=excluded.updated", id, JSON.stringify(edit), Date.now());
    refresh();
  };

  const actions: Record<string, () => string | Promise<string>> = {
    // ---- People
    give() {
      const emails = [...new Set(many(form.get("emails"), 20_000).toLowerCase().split(/[\s,;]+/).filter(Boolean))];
      const wrong = emails.filter((email) => !isEmail(email) || email.length > 120);
      if (!emails.length) stop("Scrivi almeno un’email.");
      if (wrong.length) stop("Controlla queste email: " + wrong.slice(0, 5).join(", "));
      if (emails.length > 200) stop("Al massimo 200 alla volta.");
      const kind: Kind = text("kind") === "bonifico" ? "bonifico" : "regalo";
      const paid = kind === "bonifico" ? cents(text("euro")) : 0;
      let given = 0;
      for (const email of emails) {
        if (db.one("SELECT 1 FROM students s JOIN orders o ON o.student=s.id WHERE s.email=? AND o.paid>0 AND o.refunded=0", email)) continue;
        const { id } = give(email, { kind, cents: paid, memo: text("memo", 300), name: emails.length === 1 ? text("name", 70) : "" }, on("tell"));
        write(kind === "bonifico" ? `Registrato un pagamento di ${euros(paid)}` : "Regalato il corso", id);
        given++;
      }
      if (emails.length === 1) back = "/school/admin/studenti/" + db.person(emails[0]);
      if (!given) return emails.length === 1 ? "Ha già il corso: non ho cambiato niente." : "Hanno già tutti il corso: non ho cambiato niente.";
      return given === 1 ? "Corso aperto." : `Corso aperto a ${given} persone.`;
    },
    take() {
      const one = order();
      if (one.kind === "stripe" || one.kind === "prova") stop("Questo ordine è pagato con Stripe: per togliere il corso serve il rimborso.");
      db.refund(one.payment, 0);
      write("Tolto il corso", one.student);
      return "Corso tolto.";
    },
    memo() {
      const { id } = student();
      db.run("UPDATE students SET memo=? WHERE id=?", many(form.get("memo"), 2000), id);
      return "Appunto salvato.";
    },
    person() {
      const { id, email } = student();
      const next = text("email", 120).toLowerCase();
      if (!isEmail(next)) stop("Controlla l’email.");
      if (next !== email && db.one("SELECT 1 FROM students WHERE email=?", next)) stop("C’è già un account con questa email.");
      db.run("UPDATE students SET name=?,email=? WHERE id=?", text("name", 70), next, id);
      if (next !== email) {
        // Whoever was in with the old address has to sign in again with the new one.
        db.run("DELETE FROM sessions WHERE student=?", id);
        db.run("DELETE FROM links WHERE email=?", email);
        write("Cambiata l’email", id);
      }
      return "Dati salvati.";
    },
    async link() {
      const { id, email } = student();
      await post(email, "accesso", {
        subject: "Il tuo accesso a Fede Infe School",
        badge: "Il tuo link",
        heading: "Rientra in aula",
        text: "Ciao, ecco il link per entrare nel corso senza password. Vale sette giorni e una volta sola.\n\nA presto,",
        button: { label: "Entra", href: "{{entra}}" },
      }, id);
      write("Mandato un link per entrare", id);
      return "Link mandato a " + email + ".";
    },
    reset() {
      const { id } = student();
      db.run("DELETE FROM progress WHERE student=?", id);
      db.run("DELETE FROM activity WHERE student=?", id);
      db.run("UPDATE students SET finished=0 WHERE id=?", id);
      write("Azzerati i progressi", id);
      return "Progressi azzerati.";
    },
    erase() {
      const { id, email } = student();
      if (text("confirm", 120).toLowerCase() !== email) stop("Per cancellare riscrivi l’email esatta.");
      if (isAdmin(email)) stop("Questo è il tuo account: da qui non si cancella.");
      db.erase(id);
      write("Cancellato un account");
      back = "/school/admin/studenti";
      return "Account cancellato.";
    },

    // ---- Money
    async refund() {
      const one = order();
      const left = one.cents - one.returned;
      const back_ = text("euro") ? cents(text("euro")) : left;
      if (one.refunded || left <= 0) stop("Questo ordine è già rimborsato.");
      if (!back_ || back_ > left) stop(`Puoi restituire al massimo ${euros(left)}.`);
      const whole = back_ === left;
      if ((one.kind === "stripe" || one.kind === "prova") && !(demo && /^(demo|pi_demo)/.test(one.payment)))
        await stripe(db).refunds.create({ payment_intent: one.payment, amount: back_ }, { idempotencyKey: `school-refund-${one.payment}-${one.returned}-${back_}` }).catch((cause: Error) => stop("Stripe non ha fatto il rimborso: " + cause.message));
      db.refund(one.payment, one.returned + back_, whole);
      write(`Rimborsati ${euros(back_)}`, one.student);
      return whole ? `Rimborsati ${euros(back_)}. Il corso è chiuso per questa persona.` : `Rimborsati ${euros(back_)}. Il corso resta aperto.`;
    },
    invoiced() {
      const one = order();
      db.run("UPDATE orders SET invoiced=? WHERE payment=?", text("invoiced", 80), one.payment);
      write("Segnata la fattura " + text("invoiced", 80), one.student);
      return "Fattura segnata.";
    },
    code() {
      const code = text("code", 40).toUpperCase().replace(/[^A-Z0-9-]/g, "") || stop("Scrivi il codice: lettere, numeri e trattini.");
      const fixed = text("type") === "prezzo";
      const percent = fixed ? 0 : Math.round(Number(text("value").replace("%", "")));
      const price = fixed ? cents(text("value")) : null;
      if (!fixed && !(percent >= 1 && percent <= 100)) stop("Lo sconto va da 1 a 100.");
      if (price !== null && price > 0 && price < 50) stop("Stripe non accetta pagamenti sotto i 50 centesimi.");
      const until = text("expires", 10);
      const expires = until ? Date.parse(until + "T23:59:59+01:00") : 0;
      if (Number.isNaN(expires)) stop("Controlla la data.");
      db.run(
        `INSERT INTO codes(code,percent,cents,places,expires,memo,created) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(code) DO UPDATE SET percent=excluded.percent,cents=excluded.cents,places=excluded.places,expires=excluded.expires,memo=excluded.memo,off=0`,
        code, percent, price, Math.max(0, Math.floor(Number(text("places")) || 0)), expires, text("memo", 120), Date.now(),
      );
      write("Salvato il codice " + code);
      return `Codice ${code} pronto.`;
    },
    codeSwitch() {
      const code = text("code", 40);
      db.run("UPDATE codes SET off=1-off WHERE code=?", code);
      write("Acceso o spento il codice " + code);
      return db.code(code)?.off ? `Codice ${code} spento.` : `Codice ${code} acceso.`;
    },

    // ---- The course
    lesson() {
      const l = lesson();
      const sheet = library().sheet(l);
      const edit: Edit = { ...edited(l.id) };
      const title = text("title", 160) || stop("Il titolo serve.");
      const module = (text("module", 120) === "nuovo" ? text("newModule", 120) : text("module", 120)) || stop("Scegli il modulo.");
      const choices = [0, 1, 2, 3].map((i) => ({ text: text("choice" + i, 300), right: text("right") === String(i) })).filter((c) => c.text);
      const question = text("question", 500);
      const quiz: Quiz | null = question ? { question, choices, why: text("why", 500) } : null;
      if (quiz && (choices.length < 2 || choices.filter((c) => c.right).length !== 1)) stop("La domanda vuole almeno due risposte, e una sola giusta.");
      const next = { title, module, gain: text("gain", 200), alert: many(form.get("alert"), 2000), free: on("free"), optional: on("optional"), live: on("live"), guide: many(form.get("guide"), 60_000), exercise: many(form.get("exercise"), 20_000), help: many(form.get("help"), 20_000), quiz };
      if (next.live && !next.guide) stop("Per metterla online serve la guida.");
      const lacks = library().missing(l).filter((x) => x !== "la scheda");
      if (next.live && lacks.length) stop("Per metterla online manca: " + lacks.join(", ") + ".");
      // Only what differs is kept, so a new import still updates the rest.
      const before = { ...l, ...sheet } as Record<string, unknown>;
      for (const [key, value] of Object.entries(next)) {
        const had = typeof before[key] === "string" ? (before[key] as string).trim() : before[key];
        if (JSON.stringify(had ?? (typeof value === "string" ? "" : null)) !== JSON.stringify(value)) Object.assign(edit, { [key]: value });
      }
      change(l.id, edit);
      write(`Modificata la lezione ${l.id}`);
      return "Lezione salvata.";
    },
    lessonNew() {
      const title = text("title", 160) || stop("Scrivi il titolo.");
      const id = Math.max(0, ...everything.map((l) => l.id)) + 1;
      const slug = `${pad(id)}-${title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-$/, "")}`;
      change(id, { title, slug, module: modules.at(-1) ?? "1. Lezioni", live: false, seconds: 0 });
      write(`Creata la lezione ${id}`);
      back = "/school/admin/corso/" + id;
      return "Lezione creata. È nascosta finché non la metti online.";
    },
    lessonRestore() {
      const l = lesson();
      const own = library().own(l, "");
      if (builtIn(l.id)) {
        if (existsSync(own)) rmSync(own, { recursive: true });
        db.run("DELETE FROM edits WHERE lesson=?", l.id);
        refresh();
        write(`Riportata all’originale la lezione ${l.id}`);
        return "È tornata com’era.";
      }
      if (l.live) stop("Prima nascondila, poi la puoi cancellare.");
      if (existsSync(own)) rmSync(own, { recursive: true });
      db.run("DELETE FROM edits WHERE lesson=?", l.id);
      refresh();
      write(`Cancellata la lezione ${l.id}`);
      back = "/school/admin/corso";
      return "Lezione cancellata.";
    },
    fileRemove() {
      const l = lesson();
      const name = text("name", 200);
      const edit: Edit = { ...edited(l.id) };
      edit.added = (edit.added ?? []).filter((f) => f.name !== name);
      edit.removed = [...new Set([...(edit.removed ?? []), name])];
      const own = library().own(l, name);
      if (name && !name.includes("/") && existsSync(own)) rmSync(own);
      change(l.id, edit);
      write(`Tolto ${name} dalla lezione ${l.id}`);
      return "File tolto.";
    },

    // ---- Words
    async reply() {
      const q = db.one<Question & { email: string; name: string }>("SELECT q.*,s.email,s.name FROM questions q JOIN students s ON s.id=q.student WHERE q.id=?", Number(text("question"))) ?? stop("Questa domanda non c’è più.");
      const reply = many(form.get("reply"), 5000) || stop("Scrivi la risposta.");
      db.run("UPDATE questions SET reply=?,replied=?,read=0 WHERE id=?", reply, Date.now(), q.id);
      const l = everything.find((one) => one.id === q.lesson);
      await post(q.email, "risposta", answered(q.name, `Lezione ${q.lesson}: ${l?.title ?? ""}`, `${site}/school/lezioni/${l?.slug ?? ""}#note`, q.text.slice(0, 800), reply), q.student);
      write("Risposto a una domanda", q.student);
      return "Risposta mandata.";
    },
    dismiss() {
      const q = db.one<Question>("SELECT * FROM questions WHERE id=?", Number(text("question"))) ?? stop("Questa domanda non c’è più.");
      db.run("UPDATE questions SET replied=?,read=? WHERE id=?", Date.now(), Date.now(), q.id);
      return "Tolta dalle domande aperte.";
    },
    review() {
      db.run("UPDATE reviews SET shown=1-shown WHERE student=? AND public=1", text("student"));
      const shown = db.one<{ shown: number }>("SELECT shown FROM reviews WHERE student=?", text("student"))?.shown;
      write(shown ? "Pubblicata una recensione" : "Tolta una recensione dal sito", text("student"));
      return shown ? "È sulla pagina del corso." : "Tolta dalla pagina del corso.";
    },
    async letter() {
      const subject = text("subject", 120) || stop("Scrivi l’oggetto.");
      const body = many(form.get("text"), 10_000) || stop("Scrivi il messaggio.");
      const button = text("label", 40) && /^https:\/\//.test(text("href", 300)) ? { label: text("label", 40), href: text("href", 300) } : undefined;
      const group = text("group", 20);
      const words = { subject, badge: text("badge", 40) || "Dal corso", heading: text("heading", 80) || subject, text: body, button, foot: group === "lista" ? undefined : "Ricevi questa email perché hai un account su Fede Infe School. Non vuoi più i messaggi a tutti? Li spegni in fondo alla tua aula: https://fedeinfe.ai/school/area#account" };
      if (on("test")) {
        await post(desk(), "prova", words);
        db.set("mail.draft", JSON.stringify({ subject, heading: text("heading", 80), text: body, label: text("label", 40), href: text("href", 300), group }));
        return "Te l’ho mandata. Guardala nella posta, poi mandala a tutti.";
      }
      db.set("mail.draft", "");
      if (group === "lista") {
        await broadcast(words);
        write(`Scritto alla lista d’attesa: ${subject}`);
        return "Mandata alla lista d’attesa.";
      }
      if (!(group in groups)) stop("Scegli a chi scrivere.");
      const to = members(group as Group);
      if (!to.length) stop("In questo gruppo adesso non c’è nessuno.");
      for (const p of to) draft(p.email, "avviso", words, p.id);
      void flush();
      write(`Scritto a ${to.length} persone (${groups[group as Group]}): ${subject}`);
      const days = Math.ceil(to.length / dailyLimit());
      return days > 1 ? `In partenza per ${to.length} persone, ${dailyLimit()} al giorno: finisce in ${days} giorni.` : to.length === 1 ? "In partenza per una persona." : `In partenza per ${to.length} persone.`;
    },
    async retry() {
      db.run("UPDATE mails SET state='attesa',tries=0,sent=0,error='' WHERE id=? AND state!='partita' AND body!=''", Number(text("letter")));
      await flush();
      return "Riprovata.";
    },
    unsend() {
      const { changes } = db.run("UPDATE mails SET state='errore',error='Fermata da te' WHERE state='attesa' AND kind='avviso'");
      return `Fermate ${changes} email.`;
    },

    // ---- Settings
    launch() {
      const [seats, price, then] = ["seats", "price", "then"].map((name) => Math.round(Number(text(name).replace(",", "."))));
      if (!(seats >= 0 && price >= 1 && then >= 1)) stop("Servono tre numeri interi.");
      const was = { ...launch };
      db.set("launch", JSON.stringify({ seats, price, then }));
      refresh();
      write(`Prezzi: ${price} € per i primi ${seats}, poi ${then} € (prima ${was.price}, ${was.seats}, ${was.then})`);
      return "Prezzi salvati. Il sito li mostra già.";
    },
    seller() {
      const address = text("seller", 200);
      if (!address && db.setting("sales") === "open") stop("Le vendite sono aperte: l’indirizzo serve.");
      db.set("seller", address);
      write("Cambiato l’indirizzo dell’attività");
      return "Indirizzo salvato.";
    },
    async stripe() {
      const key = text("key", 300);
      if (!validKey(key)) stop("Questa non sembra una chiave: comincia con rk_live_ oppure sk_live_.");
      await connect(db, key).catch((cause: Error) => stop("Stripe ha risposto: " + cause.message));
      write("Collegato Stripe");
      return "Stripe è collegato e il webhook è pronto.";
    },
    stripeOff() {
      db.set("sales", "");
      disconnect(db);
      write("Scollegato Stripe, vendite chiuse");
      return "Stripe è scollegato. Le vendite sono chiuse.";
    },
    sales() {
      const open = text("open") === "1";
      if (open && !mayOpen()) stop("Manca ancora qualcosa: guarda i passi qui sotto.");
      db.set("sales", open ? "open" : "");
      write(open ? "Aperte le vendite" : "Chiuse le vendite");
      return open ? "Le vendite sono aperte." : "Vendite chiuse. Chi ha già il corso continua a entrare.";
    },
    mail() {
      const limit = Math.round(Number(text("daily")));
      if (!(limit >= 1 && limit <= 50_000)) stop("Scrivi quante email al giorno.");
      db.set("mail.daily", String(limit));
      return "Limite salvato.";
    },
  };

  const action = actions[text("action", 40)];
  if (!action || !Object.hasOwn(actions, text("action", 40))) return empty(400);
  try {
    const message = await action();
    return go(back, "fatto", message);
  } catch (cause) {
    if (cause instanceof Stop) return go(back, "errore", cause.message);
    console.error("[school] dashboard", cause);
    return go(back, "errore", "Non ci sono riuscito. Riprova, e se succede ancora guarda i log del server.");
  }
};
