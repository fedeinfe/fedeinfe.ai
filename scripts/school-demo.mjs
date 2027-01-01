// Fills the local database with invented people, to see the dashboard as it will be with a class in it.
// Usage: node scripts/school-demo.mjs [vuoto]   ("vuoto" leaves it empty, as on the first day)
// It only touches .school-local/dev.sqlite. Names, addresses and payments are made up.
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import program from "../src/school/program.json" with { type: "json" };
import { day, openStore, stretch } from "../src/school/store.ts";

const path = resolve(".school-local/dev.sqlite");
for (const end of ["", "-wal", "-shm"]) rmSync(path + end, { force: true });
const db = openStore(path);
if (process.argv[2] === "vuoto") process.exit(db.close());

let seed = 7;
const random = () => ((seed = (seed * 48271) % 2147483647) % 100000) / 100000;
const pick = (list) => list[Math.floor(random() * list.length)];
const DAY = 86_400_000;
const now = Date.now();
/** A moment of that day, at an hour when people study. */
const at = (daysAgo) => Math.min(now - 60_000, now - daysAgo * DAY - random() * 0.35 * DAY);

const names = ["Anna Bellini", "Bruno Carta", "Carla Dosio", "Dario Esposti", "Elisa Fontanelli", "Fabio Guidetti", "Grazia Lodi", "Ivano Marchini", "Lidia Nardi", "Mauro Olivero", "Nadia Pastorelli", "Oreste Quaglia", "Paola Rinaldini", "Renato Serafini", "Silvia Tonelli", "Tiziano Ubaldi", "Valeria Zanni", "Ada Bonfanti", "Claudio Dalmasso", "Donata Ferrero", "Enzo Galvani", "Franca Iotti", "Giorgio Lanzi", "Ilaria Monti", "Lorenzo Neri", "Marina Orlandi", "Nicola Pace", "Olga Rovati", "Piero Salvi", "Rita Testa", "Sandro Urso", "Teresa Valli", "Ugo Zamboni", "Barbara Conti", "Corrado Denti", "Daniela Fabbri", "Emilio Grandi", "Fulvia Lenzi", "Gino Morandi", "Loredana Nava", "Michele Orsi", "Ornella Pini", "Roberto Rizzo", "Sonia Tarantini", "Vittorio Vezzani", "Agnese Bassi", "Cesare Dini", "Erika Fusco"];
const sources = ["instagram.com", "instagram.com", "instagram.com", "diretto", "diretto", "tiktok.com", "lista", "youtube.com", "bot"];
const bell = (x) => Math.max(0.15, Math.sin(x));

// People come in over five weeks, more at the beginning.
names.forEach((name, i) => {
  const email = name.toLowerCase().replace(" ", ".") + "@example.test";
  const joined = Math.round(34 * Math.pow(1 - i / names.length, 1.4));
  const paid = at(joined);
  const id = db.person(email);
  db.run("UPDATE students SET name=?,created=? WHERE id=?", i % 9 === 4 ? "" : name, paid, id);
  if (i % 16 === 15) return; // An account without the course.
  const gift = i % 12 === 7;
  const code = !gift && i % 10 === 3 ? "AMICI20" : "";
  const cents = gift ? 0 : code ? 6320 : 7900;
  const source = gift ? "" : pick(sources);
  db.enroll(id, (gift ? "regalo-" : "pi_demo") + (1000 + i), {
    paid, cents, kind: gift ? "regalo" : i === 20 ? "bonifico" : "stripe", code, source: i === 20 ? "" : source, consent: gift ? 0 : paid - 90_000,
    memo: gift ? "Mi aiuta coi sottotitoli" : i === 20 ? "Bonifico del mese scorso" : "",
    invoice: i % 11 === 5 ? JSON.stringify({ name: name + " S.r.l.", tax: "IT0000000000" + (i % 10), address: "Via dell’Esempio 12, 00000 Borgofinto", sdi: "0000000" }) : "",
  });
  if (source) db.run("INSERT INTO counters VALUES(?,?,?,1) ON CONFLICT DO UPDATE SET n=n+1", day(paid), "pagamento", source);
  if (i % 13 === 6) return; // Bought and never came in.
  // How far each one goes: some finish, some stop after a few.
  const ends = i === 0 || i === 2 || i === 16;
  const reach = ends || i % 7 === 0 ? 25 : Math.min(25, Math.round(2 + 23 * Math.pow(random(), 1.25)));
  let moment = paid + 0.05 * DAY;
  const stops = ends ? paid + (now - paid) * 0.93 : i % 5 === 2 ? paid + (now - paid) * 0.4 : now - random() * 3 * DAY;
  for (const l of program.slice(0, reach)) {
    moment += (0.25 + random() * 1.5) * DAY * Math.min(1, (stops - paid) / (reach * DAY * 0.9));
    if (moment > stops) break;
    if (l.optional && random() < 0.5) continue;
    const whole = ends || random() < 0.86;
    const steps = Math.ceil(l.seconds / stretch);
    const until = whole ? steps : Math.ceil(steps * (0.2 + random() * 0.6));
    const marks = Array.from({ length: steps }, (_, s) => (s < until && !(l.id === 8 && s > steps * 0.55 && random() < 0.5) && random() > 0.03 ? "1" : "0")).join("");
    const watched = Math.round(marks.split("1").length * stretch * (1 + random() * 0.25));
    const hard = l.id === 8 || l.id === 11;
    db.run(
      "INSERT INTO progress(student,lesson,seconds,answer,notes,exercise,completed,updated,watched,marks,quiz,vote) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
      id, l.id, whole ? 0 : until * stretch, "", random() < 0.3 ? "Da riprovare con le mie bollette" : "", random() < 0.6 ? 1 : 0, whole ? Math.round(moment) : 0, Math.round(moment), watched, marks,
      random() < (hard ? 0.45 : 0.8) ? 1 : -1, whole && random() < 0.6 ? (random() < (hard ? 0.5 : 0.86) ? 3 : random() < 0.6 ? 2 : 1) : 0,
    );
    db.run("INSERT INTO activity VALUES(?,?,?) ON CONFLICT DO UPDATE SET seconds=seconds+excluded.seconds", day(moment), id, watched);
  }
  const done = db.progress(id);
  const last = Math.max(paid, ...done.map((r) => r.updated));
  db.run("UPDATE students SET seen=? WHERE id=?", Math.round(last), id);
  if (program.filter((l) => !l.optional).every((l) => done.some((r) => r.lesson === l.id && r.completed))) {
    db.run("UPDATE students SET finished=? WHERE id=?", Math.round(last), id);
    const words = ["Ho messo in ordine dodici anni di bollette in un pomeriggio. Adesso il lunedì trovo la settimana già scritta.", "Mi ha trovato due abbonamenti che pagavo da un anno e non usavo.", "Pensavo di non farcela col computer. Le lezioni corte mi hanno aiutata.", ""];
    db.run("INSERT INTO reviews VALUES(?,?,?,?,?,?)", id, i % 3 ? 5 : 4, words[{ 0: 0, 2: 1, 16: 2 }[i] ?? 3], i === 2 ? 0 : 1, Math.round(last), i === 16 ? 1 : 0);
  }
  db.run("INSERT INTO mails(email,student,kind,subject,state,tries,created,sent) VALUES(?,?,?,?,'partita',1,?,?)", email, id, gift ? "regalo" : "ricevuta", gift ? "Hai il corso «Claude per intero»" : "Il corso è tuo: Claude per intero", paid, paid + 2000);
});

// Visits: a wave at the opening, then every day a few.
for (let d = 34; d >= 0; d--) {
  const wave = 28 + 210 * Math.exp(-(34 - d) / 5) + 60 * bell(d / 3);
  for (const source of new Set(sources)) {
    const share = sources.filter((s) => s === source).length / sources.length;
    const visits = Math.round(wave * share * (0.7 + random() * 0.6));
    const put = (name, n) => n && db.run("INSERT INTO counters VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET n=n+excluded.n", day(now - d * DAY), name, source, n);
    put("visita", visits);
    put("prova", Math.round(visits * 0.27));
    put("cassa", Math.round(visits * 0.05));
  }
}

const who = (n) => db.one("SELECT id FROM students WHERE email=?", names[n].toLowerCase().replace(" ", ".") + "@example.test").id;
const ask = (n, lesson, text, hours, reply) => {
  const time = now - hours * 3_600_000;
  db.run("INSERT INTO questions(student,lesson,text,created,updated,reply,replied,read,told) VALUES(?,?,?,?,?,?,?,?,?)", who(n), lesson, text, time, time, reply ?? "", reply ? time + 7_200_000 : 0, 0, time);
};
ask(40, 2, "@fedeinfe Lezione 2, uso Windows.\nVolevo fare: riordinare la cartella.\nHo visto: Claude mi dice che non trova i file. La cartella è quella scaricata da qui.", 3);
ask(33, 13, "@fedeinfe il calendario dell’ufficio è di Outlook, non di Google. Posso fare lo stesso esercizio?", 20);
ask(12, 20, "@fedeinfe funziona! Ha trovato due abbonamenti doppi. Posso dargli anche l’estratto conto di mio marito?", 70, "Certo, mettilo nella stessa cartella e chiedi la tabella divisa per persona.");
ask(5, 8, "@fedeinfe non ho capito la differenza fra scrivania piena e batteria scarica", 130, "La scrivania è la chat: se è piena ne apri un’altra. La batteria è il limite del piano: se è scarica aspetti che si ricarichi.");

db.run("INSERT INTO codes VALUES('AMICI20',20,NULL,50,0,'Per chi arriva dai miei studenti',?,0)", now - 30 * DAY);
db.run("INSERT INTO codes VALUES('STAMPA',0,0,5,?,'Giornalisti e creator',?,0)", now + 20 * DAY, now - 12 * DAY);
db.refund("pi_demo1009", 7900);
db.run("UPDATE orders SET invoiced='3/2027 del 2 gennaio' WHERE payment='pi_demo1005'");
db.run("INSERT INTO mails(email,student,kind,subject,body,state,tries,created,error) VALUES(?,?,'risposta','Ti ho risposto: Lezione 20','{}','errore',12,?,'422 invalid `to` field')", "teresa.valli@example.test", who(31), now - 5 * 3_600_000);
db.write("admin@school.example", "Salvato il codice AMICI20");
db.write("admin@school.example", "Regalato il corso", who(7));
db.write("admin@school.example", "Rimborsati 79 €", who(9));
// The checks of the sales page, as the day before the opening.
db.set("seller", "Via dell’Esempio 12, 00000 Borgofinto");
db.set("sales", "open");
console.log(db.one("SELECT count(*) n FROM students").n, "persone finte,", db.sold(), "vendite.");
db.close();
