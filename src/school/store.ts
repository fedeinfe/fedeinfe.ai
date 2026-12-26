import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type Student = { id: string; email: string; name: string; enrolled: number };
export type Progress = {
  lesson: number;
  seconds: number;
  answer: string;
  notes: string;
  exercise: number;
  completed: number;
  updated: number;
};
export type Change = Partial<Pick<Progress, "seconds" | "answer" | "notes" | "exercise" | "completed">>;

const token = () => randomBytes(32).toString("base64url");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const lifetime = 60 * 60 * 24 * 30;

export function openStore(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS students (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS links (hash TEXT PRIMARY KEY,email TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY,student TEXT REFERENCES students ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (payment TEXT PRIMARY KEY,student TEXT REFERENCES students ON DELETE SET NULL,paid INTEGER, refunded INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS confirmations (payment TEXT PRIMARY KEY,sent INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS enrolled ON orders(student);
    CREATE TABLE IF NOT EXISTS progress (
      student TEXT REFERENCES students ON DELETE CASCADE, lesson INTEGER,
      seconds INTEGER DEFAULT 0, answer TEXT DEFAULT '', notes TEXT DEFAULT '', exercise INTEGER DEFAULT 0,
      completed INTEGER DEFAULT 0, updated INTEGER, PRIMARY KEY(student,lesson)
    );
  `);
  return {
    close() {
      db.close();
    },
    issue(email: string) {
      const code = token();
      db.prepare("DELETE FROM links WHERE expires<=?").run(Date.now());
      db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
      db.prepare("INSERT INTO links VALUES(?,?,?)").run(hash(code), email, Date.now() + 15 * 60 * 1000);
      return code;
    },
    redeem(code: string) {
      const row = db.prepare("DELETE FROM links WHERE hash=? AND expires>? RETURNING email").get(hash(code), Date.now());
      if (!row) return null;
      db.prepare("INSERT OR IGNORE INTO students(id,email) VALUES(?,?)").run(randomUUID(), row.email);
      const session = token();
      db.prepare("INSERT INTO sessions SELECT ?,id,? FROM students WHERE email=?").run(
        hash(session),
        Date.now() + lifetime * 1000,
        row.email,
      );
      return session;
    },
    student(session: string) {
      if (!session) return;
      return db
        .prepare(
          `SELECT s.*,EXISTS(SELECT 1 FROM orders WHERE student=s.id AND paid>0 AND refunded=0) enrolled
        FROM students s JOIN sessions a ON s.id=a.student WHERE a.hash=? AND a.expires>?`,
        )
        .get(hash(session), Date.now()) as Student | undefined;
    },
    logout(session: string) {
      db.prepare("DELETE FROM sessions WHERE hash=?").run(hash(session));
    },
    rename(id: string, name: string) {
      db.prepare("UPDATE students SET name=? WHERE id=?").run(name, id);
    },
    erase(id: string) {
      db.prepare("DELETE FROM links WHERE email=(SELECT email FROM students WHERE id=?)").run(id);
      db.prepare("DELETE FROM students WHERE id=?").run(id);
    },
    // Refunds may arrive before checkout.session.completed. A replay can never revive an order.
    enroll(id: string, payment: string) {
      db.prepare("INSERT OR IGNORE INTO orders(payment,student,paid) SELECT ?,id,? FROM students WHERE id=?").run(
        payment,
        Date.now(),
        id,
      );
    },
    email(id: string) {
      return db.prepare("SELECT email FROM students WHERE id=?").get(id)?.email as string | undefined;
    },
    /** Whether the email that confirms this purchase has already left. */
    confirmed(payment: string) {
      return !!db.prepare("SELECT 1 FROM confirmations WHERE payment=?").get(payment);
    },
    confirm(payment: string) {
      db.prepare("INSERT OR IGNORE INTO confirmations VALUES(?,?)").run(payment, Date.now());
    },
    /** Every order ever paid, refunded or not, so the launch price never comes back. Local trials do not count. */
    sold() {
      return Number(db.prepare("SELECT count(*) n FROM orders WHERE paid>0 AND payment NOT LIKE 'demo-%'").get()!.n);
    },
    refund(payment: string) {
      db.prepare("INSERT INTO orders(payment,refunded) VALUES(?,1) ON CONFLICT(payment) DO UPDATE SET refunded=1").run(payment);
    },
    progress(id: string) {
      return db
        .prepare(
          "SELECT lesson,seconds,answer,notes,exercise,completed,updated FROM progress WHERE student=? ORDER BY updated DESC",
        )
        .all(id) as Progress[];
    },
    save(id: string, lesson: number, change: Change) {
      const fields = (["seconds", "answer", "notes", "exercise", "completed"] as const).filter((k) => change[k] !== undefined);
      if (!fields.length) return;
      db.prepare(
        `INSERT INTO progress(student,lesson,updated,${fields.join(",")}) VALUES(?,?,?,${fields.map(() => "?")})
        ON CONFLICT(student,lesson) DO UPDATE SET updated=excluded.updated,${fields.map((k) => k + "=excluded." + k)}`,
      ).run(id, lesson, Date.now(), ...fields.map((k) => change[k]!));
    },
  };
}
