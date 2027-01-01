// Everything the School remembers, in one SQLite file: students, purchases, progress, questions, emails and settings.
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type Student = {
  id: string;
  email: string;
  name: string;
  /** Has the course: a purchase not refunded, a gift, or the admin. */
  enrolled: number;
  /** When the whole course was finished for the first time. Lessons added later do not take the certificate back. */
  finished: number;
  /** Does not want the letters to everybody. */
  muted: number;
  admin?: boolean;
};
export type Progress = {
  lesson: number;
  /** Where the video stopped. */
  seconds: number;
  answer: string;
  notes: string;
  exercise: number;
  completed: number;
  updated: number;
  /** Seconds really played, more than the length for whoever watches again. */
  watched: number;
  /** One letter for each ten seconds of the video: 1 seen, 0 not seen. */
  marks: string;
  /** First answer to the question of the lesson: 1 right, -1 wrong. */
  quiz: number;
  /** 3 useful, 2 so-so, 1 not clear. */
  vote: number;
};
export type Change = Partial<Pick<Progress, "seconds" | "answer" | "notes" | "exercise" | "completed" | "quiz" | "vote">>;

/** How an order came in. Only the first kind counts for the launch price and the earnings charts. */
export type Kind = "stripe" | "bonifico" | "regalo" | "prova";
export type Order = {
  payment: string;
  student: string | null;
  paid: number;
  refunded: number;
  cents: number;
  returned: number;
  kind: Kind;
  code: string;
  source: string;
  consent: number;
  /** The details for the invoice, when the buyer asked for one. JSON. */
  invoice: string;
  /** Number and date of the invoice, once issued. */
  invoiced: string;
  memo: string;
  disputed: number;
};
export type Checkout = {
  session: string;
  email: string;
  cents: number;
  code: string;
  source: string;
  consent: number;
  invoice: string;
  /** Hash of the cookie of the browser that started the payment. */
  secret: string;
  /** Nobody had this address before: after the payment that browser can go straight in. */
  fresh: number;
  trial: number;
  created: number;
  payment: string;
};
export type Code = { code: string; percent: number; cents: number | null; places: number; expires: number; memo: string; created: number; off: number };
export type Question = { id: number; student: string; lesson: number; text: string; created: number; updated: number; reply: string; replied: number; read: number; told: number };
export type Review = { student: string; stars: number; text: string; public: number; created: number; shown: number };
export type Letter = { id: number; email: string; student: string | null; kind: string; subject: string; body: string; state: "attesa" | "partita" | "errore"; tries: number; created: number; sent: number; error: string };

const token = () => randomBytes(32).toString("base64url");
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const lifetime = 60 * 60 * 24 * 30;
/** Each letter of `marks` covers this many seconds. */
export const stretch = 10;
const dayOf = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" });
/** The Italian day of a moment, "2027-01-31". */
export const day = (time = Date.now()) => dayOf.format(time);

// Each step runs once, in order. Never change one that is online: add another.
const steps = [
  `
  CREATE TABLE IF NOT EXISTS students (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT DEFAULT '');
  CREATE TABLE IF NOT EXISTS links (hash TEXT PRIMARY KEY,email TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY,student TEXT REFERENCES students ON DELETE CASCADE, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS orders (payment TEXT PRIMARY KEY,student TEXT REFERENCES students ON DELETE SET NULL,paid INTEGER, refunded INTEGER DEFAULT 0);
  CREATE INDEX IF NOT EXISTS enrolled ON orders(student);
  CREATE TABLE IF NOT EXISTS progress (
    student TEXT REFERENCES students ON DELETE CASCADE, lesson INTEGER,
    seconds INTEGER DEFAULT 0, answer TEXT DEFAULT '', notes TEXT DEFAULT '', exercise INTEGER DEFAULT 0,
    completed INTEGER DEFAULT 0, updated INTEGER, PRIMARY KEY(student,lesson)
  );
  `,
  `
  DROP TABLE IF EXISTS confirmations;
  ALTER TABLE students ADD COLUMN created INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE students ADD COLUMN seen INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE students ADD COLUMN finished INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE students ADD COLUMN memo TEXT NOT NULL DEFAULT '';
  ALTER TABLE students ADD COLUMN muted INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE sessions ADD COLUMN proved INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN cents INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN returned INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN kind TEXT NOT NULL DEFAULT 'stripe';
  ALTER TABLE orders ADD COLUMN code TEXT NOT NULL DEFAULT '';
  ALTER TABLE orders ADD COLUMN source TEXT NOT NULL DEFAULT '';
  ALTER TABLE orders ADD COLUMN consent INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN invoice TEXT NOT NULL DEFAULT '';
  ALTER TABLE orders ADD COLUMN invoiced TEXT NOT NULL DEFAULT '';
  ALTER TABLE orders ADD COLUMN memo TEXT NOT NULL DEFAULT '';
  ALTER TABLE orders ADD COLUMN disputed INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE progress ADD COLUMN watched INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE progress ADD COLUMN marks TEXT NOT NULL DEFAULT '';
  ALTER TABLE progress ADD COLUMN quiz INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE progress ADD COLUMN vote INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE checkouts (
    session TEXT PRIMARY KEY, email TEXT NOT NULL, cents INTEGER NOT NULL, code TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '',
    consent INTEGER NOT NULL, invoice TEXT NOT NULL DEFAULT '', secret TEXT NOT NULL, fresh INTEGER NOT NULL DEFAULT 0, trial INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL, payment TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE activity (day TEXT, student TEXT REFERENCES students ON DELETE CASCADE, seconds INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day,student));
  CREATE TABLE counters (day TEXT, name TEXT, key TEXT, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day,name,key));
  CREATE TABLE codes (
    code TEXT PRIMARY KEY, percent INTEGER NOT NULL DEFAULT 0, cents INTEGER, places INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL DEFAULT 0,
    memo TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE questions (
    id INTEGER PRIMARY KEY, student TEXT NOT NULL REFERENCES students ON DELETE CASCADE, lesson INTEGER NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL,
    updated INTEGER NOT NULL, reply TEXT NOT NULL DEFAULT '', replied INTEGER NOT NULL DEFAULT 0, read INTEGER NOT NULL DEFAULT 0, told INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX asked ON questions(student,lesson);
  CREATE TABLE reviews (student TEXT PRIMARY KEY REFERENCES students ON DELETE CASCADE, stars INTEGER NOT NULL, text TEXT NOT NULL DEFAULT '', public INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, shown INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE mails (
    id INTEGER PRIMARY KEY, email TEXT NOT NULL, student TEXT REFERENCES students ON DELETE SET NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'attesa', tries INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, sent INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX outbox ON mails(state,created);
  CREATE TABLE edits (lesson INTEGER PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated INTEGER NOT NULL);
  CREATE TABLE log (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, admin TEXT NOT NULL, what TEXT NOT NULL, student TEXT);
  `,
];

const access = "EXISTS(SELECT 1 FROM orders WHERE student=s.id AND paid>0 AND refunded=0)";

export function openStore(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
  /** All or nothing. */
  function together<T>(work: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (cause) {
      db.exec("ROLLBACK");
      throw cause;
    }
  }
  // Two servers may start together during a deploy: the version is read again inside the transaction.
  const version = () => Number(db.prepare("PRAGMA user_version").get()!.user_version);
  while (version() < steps.length)
    together(() => {
      const now = version();
      if (now < steps.length) db.exec(steps[now] + `PRAGMA user_version=${now + 1};`);
    });

  const one = <T>(sql: string, ...values: (string | number | null)[]) => db.prepare(sql).get(...values) as T | undefined;
  const all = <T>(sql: string, ...values: (string | number | null)[]) => db.prepare(sql).all(...values) as T[];
  const run = (sql: string, ...values: (string | number | null)[]) => db.prepare(sql).run(...values);

  /** The person with this address, created now if new. */
  function person(email: string) {
    const clean = email.trim().toLowerCase();
    run("INSERT OR IGNORE INTO students(id,email,created) VALUES(?,?,?)", randomUUID(), clean, Date.now());
    return one<{ id: string }>("SELECT id FROM students WHERE email=?", clean)!.id;
  }
  /** `proved`: they opened a link in their own mailbox. Who just paid has only written an address. */
  function signIn(id: string, proved = false) {
    const session = token();
    run("INSERT INTO sessions VALUES(?,?,?,?)", hash(session), id, Date.now() + lifetime * 1000, proved ? 1 : 0);
    return session;
  }

  return {
    one,
    all,
    run,
    together,
    close() {
      db.close();
    },

    // ---- Who is who

    /** The secret of a sign-in link. Works once. */
    issue(email: string, minutes = 15, code = token()) {
      run("DELETE FROM links WHERE expires<=?", Date.now());
      run("DELETE FROM sessions WHERE expires<=?", Date.now());
      run("INSERT OR REPLACE INTO links VALUES(?,?,?)", hash(code), email, Date.now() + minutes * 60_000);
      return code;
    },
    redeem(code: string) {
      const row = one<{ email: string }>("DELETE FROM links WHERE hash=? AND expires>? RETURNING email", hash(code), Date.now());
      return row ? signIn(person(row.email), true) : null;
    },
    signIn,
    person,
    student(session: string) {
      if (!session) return;
      return one<Student & { since: number; proved: number }>(
        `SELECT s.id,s.email,s.name,s.finished,s.muted,${access} enrolled,a.expires-${lifetime * 1000} since,a.proved
        FROM students s JOIN sessions a ON s.id=a.student WHERE a.hash=? AND a.expires>?`,
        hash(session),
        Date.now(),
      );
    },
    /** Notes the visit, at most once every ten minutes. */
    seen(id: string) {
      run("UPDATE students SET seen=? WHERE id=? AND seen<?", Date.now(), id, Date.now() - 600_000);
    },
    everSignedIn: (id: string) => !!one("SELECT 1 FROM students s WHERE id=? AND (seen>0 OR EXISTS(SELECT 1 FROM sessions WHERE student=s.id))", id),
    logout(session: string) {
      run("DELETE FROM sessions WHERE hash=?", hash(session));
    },
    rename(id: string, name: string) {
      run("UPDATE students SET name=? WHERE id=?", name, id);
    },
    erase(id: string) {
      together(() => {
        const email = one<{ email: string }>("SELECT email FROM students WHERE id=?", id)?.email;
        if (!email) return;
        run("DELETE FROM links WHERE email=?", email);
        run("DELETE FROM checkouts WHERE email=? AND payment=''", email);
        run("UPDATE checkouts SET email='' WHERE email=?", email);
        // What was sent stays as a number, without the address and the words.
        run("UPDATE mails SET email='',body='',subject=CASE WHEN kind='risposta' THEN 'Risposta' ELSE subject END,state=CASE state WHEN 'attesa' THEN 'errore' ELSE state END WHERE email=?", email);
        run("DELETE FROM students WHERE id=?", id);
      });
    },
    email: (id: string) => one<{ email: string }>("SELECT email FROM students WHERE id=?", id)?.email,

    // ---- Purchases

    /**
     * Gives the course. Refunds may arrive before the payment: the order then fills the row they left, still refunded.
     * A replay can never revive an order. True only for the call that wrote it.
     */
    enroll(id: string, payment: string, order: Partial<Omit<Order, "payment" | "student" | "refunded">> = {}) {
      const { paid = Date.now(), cents = 0, kind = "stripe", code = "", source = "", consent = 0, invoice = "", memo = "" } = order;
      return (
        run(
          `INSERT INTO orders(payment,student,paid,cents,kind,code,source,consent,invoice,memo) SELECT ?,id,?,?,?,?,?,?,?,? FROM students WHERE id=?
          ON CONFLICT(payment) DO UPDATE SET student=excluded.student,paid=excluded.paid,cents=excluded.cents,kind=excluded.kind,code=excluded.code,source=excluded.source,
          consent=excluded.consent,invoice=excluded.invoice,memo=excluded.memo WHERE orders.paid IS NULL`,
          payment, paid, cents, kind, code, source, consent, invoice, memo, id,
        ).changes > 0
      );
    },
    /** Every sale ever made, refunded or not, so the launch price never comes back. Gifts and trials do not count. */
    sold: () => one<{ n: number }>("SELECT count(*) n FROM orders WHERE paid>0 AND kind IN ('stripe','bonifico') AND payment NOT LIKE 'demo-%'")!.n,
    /** Money given back. All of it closes the course. */
    refund(payment: string, cents?: number, whole = true) {
      run(
        `INSERT INTO orders(payment,refunded,returned) VALUES(?,?,?)
        ON CONFLICT(payment) DO UPDATE SET refunded=CASE WHEN refunded>0 THEN refunded ELSE excluded.refunded END,returned=max(returned,?)`,
        payment,
        whole ? Date.now() : 0,
        cents ?? 0,
        cents ?? one<Order>("SELECT cents FROM orders WHERE payment=?", payment)?.cents ?? 0,
      );
    },
    dispute(payment: string, open: boolean) {
      run("UPDATE orders SET disputed=? WHERE payment=?", open ? Date.now() : 0, payment);
    },
    order: (payment: string) => one<Order>("SELECT * FROM orders WHERE payment=?", payment),
    saveCheckout(row: Omit<Checkout, "payment" | "created">) {
      run(
        "INSERT INTO checkouts(session,email,cents,code,source,consent,invoice,secret,fresh,trial,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        row.session, row.email, row.cents, row.code, row.source, row.consent, row.invoice, row.secret, row.fresh, row.trial, Date.now(),
      );
    },
    checkout: (session: string) => one<Checkout>("SELECT * FROM checkouts WHERE session=?", session),
    code: (code: string) => (code ? one<Code>("SELECT * FROM codes WHERE code=?", code) : undefined),
    /** Places of a code held by people who are on the payment page now. */
    held: (code: string, butNot: string, since: number) => one<{ n: number }>("SELECT count(DISTINCT email) n FROM checkouts WHERE code=? AND payment='' AND created>? AND email!=?", code, since, butNot)!.n,
    used: (code: string) => one<{ n: number }>("SELECT count(*) n FROM orders WHERE code=? AND paid>0", code)!.n,

    // ---- Studying

    progress: (id: string) =>
      all<Progress>("SELECT lesson,seconds,answer,notes,exercise,completed,updated,watched,marks,quiz,vote FROM progress WHERE student=? ORDER BY updated DESC", id),
    save(id: string, lesson: number, change: Change) {
      const fields = (["seconds", "answer", "notes", "exercise", "completed", "quiz", "vote"] as const).filter((k) => change[k] !== undefined);
      if (!fields.length) return;
      run(
        `INSERT INTO progress(student,lesson,updated,${fields.join(",")}) VALUES(?,?,?,${fields.map(() => "?")})
        ON CONFLICT(student,lesson) DO UPDATE SET updated=excluded.updated,${fields.map((k) => (k === "quiz" ? "quiz=CASE WHEN quiz=0 THEN excluded.quiz ELSE quiz END" : k + "=excluded." + k))}`,
        id, lesson, Date.now(), ...fields.map((k) => change[k]!),
      );
    },
    /** Adds seconds of video really played and marks the stretch they belong to. */
    watch(id: string, lesson: number, at: number, played: number) {
      const row = one<{ marks: string }>("SELECT marks FROM progress WHERE student=? AND lesson=?", id, lesson);
      const marks = (row?.marks ?? "").split("");
      const last = Math.floor(at / stretch);
      for (let i = Math.max(0, Math.floor((at - played) / stretch)); i <= last; i++) {
        while (marks.length <= i) marks.push("0");
        marks[i] = "1";
      }
      run(
        `INSERT INTO progress(student,lesson,updated,watched,marks) VALUES(?,?,?,?,?)
        ON CONFLICT(student,lesson) DO UPDATE SET updated=excluded.updated,watched=watched+excluded.watched,marks=excluded.marks`,
        id, lesson, Date.now(), played, marks.join(""),
      );
      run("INSERT INTO activity VALUES(?,?,?) ON CONFLICT(day,student) DO UPDATE SET seconds=seconds+excluded.seconds", day(), id, played);
    },
    /** A day with the lessons open counts as active even without video. */
    present(id: string) {
      run("INSERT OR IGNORE INTO activity VALUES(?,?,0)", day(), id);
    },
    finish(id: string) {
      run("UPDATE students SET finished=? WHERE id=? AND finished=0", Date.now(), id);
    },

    // ---- Words between the students and Federico

    /** A note with the tag. While it waits for a reply it follows the note; after the reply a changed note is a new question. */
    ask(student: string, lesson: number, text: string) {
      const last = one<Question>("SELECT * FROM questions WHERE student=? AND lesson=? ORDER BY id DESC LIMIT 1", student, lesson);
      if (last?.text === text) return;
      const now = Date.now();
      if (last && !last.replied) run("UPDATE questions SET text=?,updated=? WHERE id=?", text, now, last.id);
      else run("INSERT INTO questions(student,lesson,text,created,updated) VALUES(?,?,?,?,?)", student, lesson, text, now, now);
    },
    /** The tag was deleted before an answer: the question goes with it. */
    withdraw(student: string, lesson: number) {
      run("DELETE FROM questions WHERE student=? AND lesson=? AND replied=0", student, lesson);
    },
    questions: (student: string, lesson?: number) =>
      lesson === undefined
        ? all<Question>("SELECT * FROM questions WHERE student=? ORDER BY id", student)
        : all<Question>("SELECT * FROM questions WHERE student=? AND lesson=? ORDER BY id", student, lesson),
    readReplies(student: string, lesson: number) {
      run("UPDATE questions SET read=? WHERE student=? AND lesson=? AND replied>0 AND read=0", Date.now(), student, lesson);
    },
    review(student: string, stars: number, text: string, open: number) {
      run(
        `INSERT INTO reviews(student,stars,text,public,created) VALUES(?,?,?,?,?)
        ON CONFLICT(student) DO UPDATE SET stars=excluded.stars,text=excluded.text,public=excluded.public,created=excluded.created,shown=0`,
        student, stars, text, open, Date.now(),
      );
    },

    // ---- The rest

    setting: (key: string) => one<{ value: string }>("SELECT value FROM settings WHERE key=?", key)?.value ?? "",
    set(key: string, value: string) {
      if (value === "") run("DELETE FROM settings WHERE key=?", key);
      else run("INSERT INTO settings VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated=excluded.updated", key, value, Date.now());
    },
    /** One more of something, by day. No person is attached. */
    count(name: string, key = "", n = 1) {
      run("INSERT INTO counters VALUES(?,?,?,?) ON CONFLICT(day,name,key) DO UPDATE SET n=n+excluded.n", day(), name, key, n);
    },
    write(admin: string, what: string, student: string | null = null) {
      run("INSERT INTO log(at,admin,what,student) VALUES(?,?,?,?)", Date.now(), admin, what, student);
    },
  };
}
export type Store = ReturnType<typeof openStore>;
