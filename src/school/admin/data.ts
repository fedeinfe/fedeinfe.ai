// What the dashboard reads. The admin's own account never ends up in the numbers.
import { everything, lessons, library, required, type Unit } from "../catalog";
import { isAdmin, store } from "../server";
import { day, stretch, type Code, type Letter, type Order, type Progress, type Question, type Review } from "../store";

const DAY = 86_400_000;
/** Ours, as a list for SQL. Ids are made by us, so they go in the text. */
const ours = () =>
  store()
    .all<{ id: string; email: string }>("SELECT id,email FROM students")
    .filter((s) => isAdmin(s.email))
    .map((s) => `'${s.id.replace(/[^a-z0-9-]/gi, "")}'`)
    .join() || "''";
const real = "kind IN ('stripe','bonifico') AND paid>0";

/** The last `n` Italian days, oldest first. */
export const lastDays = (n: number) => Array.from({ length: n }, (_, i) => day(Date.now() - (n - 1 - i) * DAY));

// ---- People

export type Person = {
  id: string;
  email: string;
  name: string;
  created: number;
  seen: number;
  finished: number;
  memo: string;
  /** When the course opened for them. Zero for an account without the course. */
  since: number;
  kind: Order["kind"] | "";
  spent: number;
  done: number;
  watched: number;
  last: number;
  questions: number;
  muted: number;
  /** Where they are: what the filters of the list look for. */
  state: "finito" | "attivo" | "fermo" | "mai" | "senza";
};
/** Nobody seen for this long is called stuck. */
export const quiet = 10 * DAY;

export function people(): Person[] {
  const optional = everything.filter((l) => l.optional || !l.live).map((l) => l.id).join() || "0";
  return store()
    .all<Omit<Person, "state"> & { paid: number | null }>(
      `SELECT s.id,s.email,s.name,s.created,s.seen,s.finished,s.memo,s.muted,
        coalesce((SELECT min(paid) FROM orders WHERE student=s.id AND paid>0 AND refunded=0),0) since,
        coalesce((SELECT kind FROM orders WHERE student=s.id AND paid>0 AND refunded=0 ORDER BY paid LIMIT 1),'') kind,
        coalesce((SELECT sum(cents-returned) FROM orders WHERE student=s.id AND paid>0),0) spent,
        (SELECT count(*) FROM progress WHERE student=s.id AND completed>0 AND lesson NOT IN (${optional})) done,
        coalesce((SELECT sum(watched) FROM progress WHERE student=s.id),0) watched,
        max(s.seen,coalesce((SELECT max(updated) FROM progress WHERE student=s.id),0)) last,
        (SELECT count(*) FROM questions WHERE student=s.id) questions
      FROM students s WHERE s.id NOT IN (${ours()}) ORDER BY since DESC,created DESC`,
    )
    .map((p) => ({ ...p, state: !p.since ? "senza" : p.finished ? "finito" : !p.last ? "mai" : p.last < Date.now() - quiet ? "fermo" : "attivo" }));
}

export function person(id: string) {
  const db = store();
  const base = db.one<{ id: string; email: string; name: string; created: number; seen: number; finished: number; memo: string; muted: number }>("SELECT * FROM students WHERE id=?", id);
  if (!base) return;
  return {
    ...base,
    admin: isAdmin(base.email),
    orders: db.all<Order>("SELECT * FROM orders WHERE student=? ORDER BY paid DESC", id),
    progress: db.progress(id),
    questions: db.questions(id),
    review: db.one<Review>("SELECT * FROM reviews WHERE student=?", id),
    letters: db.all<Letter>("SELECT id,email,kind,subject,state,tries,created,sent,error FROM mails WHERE email=? OR student=? ORDER BY id DESC LIMIT 30", base.email, id),
    activity: db.all<{ day: string; seconds: number }>("SELECT day,seconds FROM activity WHERE student=? ORDER BY day", id),
    log: db.all<{ at: number; what: string }>("SELECT at,what FROM log WHERE student=? ORDER BY id DESC LIMIT 20", id),
  };
}
export const ratio = (done: number) => (required().length ? Math.min(1, done / required().length) : 0);

// ---- Money

export type Sale = Order & { email: string | null; name: string | null };
export const sales = (): Sale[] => store().all<Sale>("SELECT o.*,s.email,s.name FROM orders o LEFT JOIN students s ON s.id=o.student WHERE o.paid>0 ORDER BY o.paid DESC");
export function codes(): (Code & { used: number; income: number })[] {
  return store().all(
    `SELECT c.*,(SELECT count(*) FROM orders WHERE code=c.code AND paid>0) used,(SELECT coalesce(sum(cents-returned),0) FROM orders WHERE code=c.code AND paid>0) income
    FROM codes c ORDER BY c.off,c.created DESC`,
  );
}

// ---- The overview

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export function overview(span: number) {
  const db = store();
  const days = lastDays(span);
  const orders = db.all<Order>(`SELECT * FROM orders WHERE ${real}`).map((o) => ({ ...o, day: day(o.paid) }));
  const in_ = (from: string, to?: string) => orders.filter((o) => o.day >= from && (!to || o.day < to));
  const before = day(Date.now() - (2 * span - 1) * DAY);
  const [now, then] = [in_(days[0]), in_(before, days[0])];
  const net = (list: Order[]) => sum(list.map((o) => o.cents - o.returned));
  const everyone = people().filter((p) => p.since);
  const counters = db.all<{ day: string; name: string; key: string; n: number }>("SELECT * FROM counters WHERE day>=?", before);
  const count = (name: string, from: string, to?: string) => sum(counters.filter((c) => c.name === name && c.day >= from && (!to || c.day < to)).map((c) => c.n));
  const week = lastDays(7)[0];
  const sources = new Map<string, { visits: number; sales: number; cents: number }>();
  const from = (key: string) => sources.get(key) ?? sources.set(key, { visits: 0, sales: 0, cents: 0 }).get(key)!;
  for (const c of counters) if (c.name === "visita" && c.day >= days[0]) from(c.key || "diretto").visits += c.n;
  for (const o of now) {
    const row = from(o.source || "diretto");
    row.sales++;
    row.cents += o.cents - o.returned;
  }
  return {
    days,
    income: { now: net(now), before: net(then), total: net(orders) },
    sold: { now: now.length, before: then.length, total: orders.length },
    students: everyone.length,
    fresh: everyone.filter((p) => day(p.since) >= days[0]).length,
    active: db.one<{ n: number }>(`SELECT count(DISTINCT student) n FROM activity WHERE day>=? AND student NOT IN (${ours()})`, week)!.n,
    done: everyone.length ? sum(everyone.map((p) => (p.finished ? 1 : ratio(p.done)))) / everyone.length : 0,
    finished: everyone.filter((p) => p.finished).length,
    hours: sum(everyone.map((p) => p.watched)) / 3600,
    daily: days.map((d) => ({ day: d, cents: net(orders.filter((o) => o.day === d)), sales: orders.filter((o) => o.day === d).length })),
    funnel: [
      { name: "Visite alla pagina", n: count("visita", days[0]) },
      { name: "Provano la lezione gratis", n: count("prova", days[0]) },
      { name: "Aprono la cassa", n: count("cassa", days[0]) },
      { name: "Vanno a pagare", n: count("pagamento", days[0]) },
      { name: "Comprano", n: now.length },
    ],
    sources: [...sources].map(([name, row]) => ({ name, ...row })).sort((a, b) => b.cents - a.cents || b.visits - a.visits),
  };
}

/** What waits for Federico. Nothing when there is nothing to do. */
export function todo() {
  const db = store();
  const n = (sql: string, ...values: (string | number)[]) => db.one<{ n: number }>(sql, ...values)!.n;
  const some = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`);
  const lib = library();
  const broken = lessons.filter((l) => lib.missing(l).length).length;
  const open = n("SELECT count(*) n FROM questions WHERE replied=0");
  const disputed = n("SELECT count(*) n FROM orders WHERE disputed>0 AND refunded=0");
  const failed = n("SELECT count(*) n FROM mails WHERE state='errore' AND email!='' AND kind!='accesso'");
  const bills = n("SELECT count(*) n FROM orders WHERE invoice!='' AND invoiced='' AND refunded=0 AND paid>0");
  const idle = people().filter((p) => p.state === "mai" && p.since < Date.now() - 3 * DAY).length;
  return [
    { n: open, text: some(open, "domanda senza risposta", "domande senza risposta"), href: "/school/admin/domande", urgent: true },
    { n: disputed, text: some(disputed, "pagamento contestato", "pagamenti contestati"), href: "/school/admin/vendite?mostra=contestati", urgent: true },
    { n: bills, text: some(bills, "fattura da emettere", "fatture da emettere"), href: "/school/admin/vendite?mostra=fatture", urgent: false },
    { n: failed, text: some(failed, "email non partita", "email non partite"), href: "/school/admin/email#uscite", urgent: false },
    { n: broken, text: some(broken, "lezione incompleta", "lezioni incomplete"), href: "/school/admin/corso", urgent: false },
    { n: idle, text: some(idle, "iscritto mai entrato", "iscritti mai entrati"), href: "/school/admin/studenti?stato=mai", urgent: false },
  ].filter((item) => item.n);
}

/** The last things that happened, whatever they are. */
export function events(limit = 12) {
  const db = store();
  const who = (row: { email: string | null; name: string | null }) => row.name || row.email || "Account cancellato";
  type Row = { at: number; id: string | null; email: string | null; name: string | null };
  const rows = [
    ...db.all<Row & { kind: string; cents: number; refunded: number }>("SELECT paid at,student id,kind,cents,refunded,s.email,s.name FROM orders o LEFT JOIN students s ON s.id=o.student WHERE paid>0 ORDER BY paid DESC LIMIT ?", limit).map((r) => ({ ...r, type: r.kind === "regalo" ? "regalo" : "vendita" as const, text: "" })),
    ...db.all<Row & { lesson: number }>("SELECT completed at,student id,lesson,s.email,s.name FROM progress p JOIN students s ON s.id=p.student WHERE completed>0 ORDER BY completed DESC LIMIT ?", limit).map((r) => ({ ...r, type: "lezione" as const, text: String(r.lesson) })),
    ...db.all<Row & { lesson: number }>("SELECT q.created at,student id,lesson,s.email,s.name FROM questions q JOIN students s ON s.id=q.student ORDER BY q.id DESC LIMIT ?", limit).map((r) => ({ ...r, type: "domanda" as const, text: String(r.lesson) })),
    ...db.all<Row>("SELECT finished at,id,email,name FROM students WHERE finished>0 ORDER BY finished DESC LIMIT ?", limit).map((r) => ({ ...r, type: "attestato" as const, text: "" })),
  ];
  return rows.filter((r) => !r.email || !isAdmin(r.email)).sort((a, b) => b.at - a.at).slice(0, limit).map((r) => ({ ...r, who: who(r) }));
}

// ---- The lessons

export type Figures = { started: number; done: number; seen: number; right: number; answers: number; votes: [number, number, number]; questions: number; watched: number };
/** How each lesson is doing, among the people who have the course. */
export function figures(): Map<number, Figures> {
  const db = store();
  const rows = db.all<Progress & { student: string }>(`SELECT p.* FROM progress p WHERE student NOT IN (${ours()}) AND EXISTS(SELECT 1 FROM orders WHERE student=p.student AND paid>0 AND refunded=0)`);
  const asked = db.all<{ lesson: number; n: number }>(`SELECT lesson,count(*) n FROM questions WHERE student NOT IN (${ours()}) GROUP BY lesson`);
  return new Map(
    everything.map((l) => {
      const mine = rows.filter((r) => r.lesson === l.id);
      const played = mine.filter((r) => r.marks.includes("1"));
      const stretches = Math.max(1, Math.ceil(l.seconds / stretch));
      return [
        l.id,
        {
          started: mine.length,
          done: mine.filter((r) => r.completed).length,
          seen: played.length ? sum(played.map((r) => Math.min(1, (r.marks.split("1").length - 1) / stretches))) / played.length : 0,
          right: mine.filter((r) => r.quiz === 1).length,
          answers: mine.filter((r) => r.quiz).length,
          votes: [3, 2, 1].map((v) => mine.filter((r) => r.vote === v).length) as Figures["votes"],
          questions: asked.find((q) => q.lesson === l.id)?.n ?? 0,
          watched: sum(mine.map((r) => r.watched)),
        },
      ];
    }),
  );
}
/** For every ten seconds of a lesson, the share of those who started it that saw them. */
export function attention(l: Unit) {
  const rows = store().all<{ marks: string }>(`SELECT marks FROM progress WHERE lesson=? AND marks LIKE '%1%' AND student NOT IN (${ours()})`, l.id);
  const stretches = Math.max(1, Math.ceil(l.seconds / stretch));
  return { people: rows.length, points: Array.from({ length: stretches }, (_, i) => (rows.length ? rows.filter((r) => r.marks[i] === "1").length / rows.length : 0)) };
}

/** Who studies and how much, day by day. */
export function usage(span: number) {
  const days = lastDays(span);
  const rows = store().all<{ day: string; people: number; seconds: number }>(`SELECT day,count(*) people,sum(seconds) seconds FROM activity WHERE day>=? AND student NOT IN (${ours()}) GROUP BY day`, days[0]);
  return days.map((d) => ({ day: d, people: 0, seconds: 0, ...rows.find((r) => r.day === d) }));
}
/** How many people have finished at least this many lessons: where the course loses them. */
export function ladder() {
  const enrolled = people().filter((p) => p.since);
  const steps = required();
  const rows = store().all<{ student: string; lesson: number }>("SELECT student,lesson FROM progress WHERE completed>0");
  const byStudent = new Map<string, Set<number>>();
  for (const r of rows) (byStudent.get(r.student) ?? byStudent.set(r.student, new Set()).get(r.student)!).add(r.lesson);
  return { total: enrolled.length, steps: steps.map((l) => ({ lesson: l, n: enrolled.filter((p) => byStudent.get(p.id)?.has(l.id)).length })) };
}

// ---- Words

export type Asked = Question & { email: string; name: string };
export const questions = (): Asked[] => store().all<Asked>("SELECT q.*,s.email,s.name FROM questions q JOIN students s ON s.id=q.student ORDER BY q.replied>0,CASE WHEN q.replied THEN -q.replied ELSE q.created END");
export const reviews = (): (Review & { email: string; name: string })[] => store().all("SELECT r.*,s.email,s.name FROM reviews r JOIN students s ON s.id=r.student ORDER BY r.created DESC");
export const letters = (limit = 60): Letter[] => store().all<Letter>("SELECT id,email,student,kind,subject,state,tries,created,sent,error FROM mails ORDER BY CASE state WHEN 'errore' THEN 0 WHEN 'attesa' THEN 1 ELSE 2 END,id DESC LIMIT ?", limit);

/** The groups a letter can go to. */
export const groups = {
  tutti: "Tutti gli iscritti",
  mai: "Chi non è mai entrato",
  fermi: "Chi si è fermato da 10 giorni",
  attivi: "Chi sta studiando",
  finito: "Chi ha finito",
  senza: "Chi ha un account ma non il corso",
} as const;
export type Group = keyof typeof groups;
export function members(group: Group) {
  const all = people().filter((p) => !p.muted);
  return all.filter((p) => (group === "tutti" ? p.since : group === "mai" ? p.state === "mai" : group === "fermi" ? p.state === "fermo" : group === "attivi" ? p.state === "attivo" : group === "finito" ? p.state === "finito" : p.state === "senza"));
}
