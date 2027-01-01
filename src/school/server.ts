// The School as it is now: who is looking, what it costs, whether it can be bought.
import type { APIContext } from "astro";
import { openStore, lifetime, type Store, type Student } from "./store";
import { lessons, library, reload } from "./catalog";
import { basePrice, courses, launch } from "../courses/content";
import { isLive, keys } from "./till";
import { resolve } from "node:path";
// Static build-time flag. No request parameter or production environment switch can issue a demo login.
export const demo = import.meta.env.DEV;
const env = process.env;
export const site = "https://fedeinfe.ai";
export const accounts = demo || !!(env.SCHOOL_DB && env.RESEND_API_KEY);

let connection: Store | undefined;
export function store() {
  if (connection) return connection;
  if (!demo && !env.SCHOOL_DB) throw Error("School database unavailable");
  connection = openStore(demo ? resolve(".school-local/dev.sqlite") : env.SCHOOL_DB!);
  refresh(connection);
  return connection;
}
/** Brings what the dashboard changed into the lessons and the prices. Call it after writing either. */
export function refresh(db = store()) {
  reload(db.all<{ lesson: number; data: string }>("SELECT lesson,data FROM edits"));
  const saved = db.setting("launch");
  Object.assign(launch, { seats: 100, price: 79, then: 119 }, saved ? JSON.parse(saved) : {});
}
if (accounts) store();

// ---- Selling

/** The business address the law asks a seller to show before the order. Sales stay closed without it. */
export const seller = () => env.SCHOOL_SELLER || (accounts && store().setting("seller")) || (demo ? "indirizzo da inserire" : "");
/** What is still missing before people can buy, in the order to do it. */
export function opening() {
  if (!accounts) return [{ key: "accounts", done: false }];
  const db = store();
  const found = keys(db);
  return [
    { key: "lessons", done: demo ? lessons.length > 0 : library().ready() },
    { key: "stripe", done: demo || !!found },
    { key: "live", done: demo || (!!found && (isLive(found.key) || env.SCHOOL_SALES === "open")) },
    { key: "seller", done: !!seller() },
  ];
}
export const mayOpen = () => opening().every((step) => step.done);
/** People can buy. The switch is in the dashboard; SCHOOL_SALES=open does the same from the server. */
export const sales = () => accounts && (env.SCHOOL_SALES === "open" || store().setting("sales") === "open") && mayOpen();
/** Today's price of the base course, and the three courses with it. */
export const price = () => basePrice(accounts ? store().sold() : 0);
export const offers = () => courses.map((item) => (item.slug === "base" ? { ...item, price: price() } : item));

export type Quote = { full: number; cents: number; code?: string; problem?: "sconosciuto" | "scaduto" | "finito" };
/** How long a payment page stays open. Stripe wants at least half an hour. */
export const patience = 31 * 60_000;
/** What a person pays today, with the code they typed. Who is about to pay gives the email too: then the places of who is paying now count. */
export function quote(typed = "", email = ""): Quote {
  const full = price() * 100;
  const wanted = typed.trim().toUpperCase().slice(0, 40);
  if (!wanted) return { full, cents: full };
  const code = store().code(wanted);
  if (!code || code.off) return { full, cents: full, problem: "sconosciuto" };
  if (code.expires && code.expires < Date.now()) return { full, cents: full, problem: "scaduto" };
  if (code.places && store().used(code.code) + (email ? store().held(code.code, email, Date.now() - patience) : 0) >= code.places) return { full, cents: full, problem: "finito" };
  const cents = code.cents ?? Math.round((full * (100 - code.percent)) / 100);
  return { full, cents: Math.max(0, Math.min(full, cents)), code: code.code };
}

// ---- People

const key = demo ? "school_dev" : "__Host-school";
type Context = Pick<APIContext, "cookies" | "request" | "url">;
export const session = ({ cookies }: Context) => cookies.get(key)?.value ?? "";
const admins = () => (env.SCHOOL_ADMIN ?? (demo ? "admin@school.example" : "")).toLowerCase().split(/[\s,;]+/).filter(Boolean);
export const isAdmin = (email: string) => admins().includes(email.toLowerCase());
/** Where the notices for Federico go. */
export const desk = () => admins()[0] ?? env.BOOKING_NOTIFY_TO ?? "";

/** The admin may look at the site as a visitor, or as somebody with an account and no course. */
export type View = "" | "visitatore" | "iscritto";
const lens = "school_view";
export const view = ({ cookies }: Context): View => {
  const value = cookies.get(lens)?.value;
  return value === "visitatore" || value === "iscritto" ? value : "";
};
export function look(ctx: Context, as: View) {
  ctx.cookies.set(lens, as, { path: "/", httpOnly: true, sameSite: "lax", secure: !demo, maxAge: as ? 60 * 60 * 4 : 0 });
}
function signedIn(ctx: Context) {
  const value = session(ctx);
  if (!value || !accounts) return;
  const user = store().student(value);
  if (user) user.admin = isAdmin(user.email);
  return user;
}
/** Who is studying, seen as the site has to treat them. */
export function student(ctx: Context): Student | undefined {
  const user = signedIn(ctx);
  if (!user?.admin) return user;
  const as = view(ctx);
  if (as === "visitatore") return;
  return { ...user, enrolled: as === "iscritto" ? 0 : 1 };
}
/** The admin, whatever they are looking as. Only from a link in their mailbox, and not an old one: here there are other people's data. */
export function admin(ctx: Context): Student | undefined {
  const user = signedIn(ctx);
  return user?.admin && user.proved && user.since > Date.now() - 14 * 86_400_000 ? user : undefined;
}
export function identify(ctx: Context, value: string) {
  ctx.cookies.set(key, value, { path: "/", httpOnly: true, sameSite: "lax", secure: !demo, maxAge: value ? lifetime : 0 });
}
export function sameOrigin(ctx: Context) {
  const origin = ctx.request.headers.get("origin");
  return (
    origin === (demo ? ctx.url.origin : site) && (!demo || ["127.0.0.1", "localhost", "[::1]"].includes(ctx.url.hostname))
  );
}
export const empty = (status: number) => new Response(null, { status, headers: { "cache-control": "private, no-store" } });
