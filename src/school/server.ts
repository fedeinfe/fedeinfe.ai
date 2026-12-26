import type { APIContext } from "astro";
import { openStore, lifetime } from "./store";
import { library } from "./catalog";
import { basePrice, courses, launch } from "../courses/content";
import { early } from "../courses/list";
import { resolve } from "node:path";
// Static build-time flag. No request parameter or production environment switch can issue a demo login.
export const demo = import.meta.env.DEV;
const env = process.env;
export const accounts = demo || !!(env.SCHOOL_DB && env.RESEND_API_KEY);
export const sales = () =>
  !demo &&
  accounts &&
  env.SCHOOL_SALES === "open" &&
  !!(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && env.SCHOOL_CONTENT) &&
  library().ready();
let connection: ReturnType<typeof openStore> | undefined;
export function store() {
  if (!demo && !env.SCHOOL_DB) throw Error("School database unavailable");
  return (connection ??= openStore(demo ? resolve(".school-local/dev.sqlite") : env.SCHOOL_DB!));
}
/** Today's price of the base course, and the three courses with it. */
export const price = () => basePrice(demo || env.SCHOOL_DB ? store().sold() : 0);
/** The same, for one person: who was on the list before the opening keeps the launch price. */
export async function priceFor(email: string) {
  const now = price();
  return demo || now === launch.price || !(await early(email)) ? now : launch.price;
}
export const offers = () => courses.map((item) => (item.slug === "base" ? { ...item, price: price() } : item));
const key = demo ? "school_dev" : "__Host-school";
type Context = Pick<APIContext, "cookies" | "request" | "url">;
export const session = ({ cookies }: Context) => cookies.get(key)?.value ?? "";
export function student(ctx: Context) {
  const value = session(ctx);
  return value && (demo || env.SCHOOL_DB) ? store().student(value) : undefined;
}
export function identify(ctx: Context, value: string) {
  ctx.cookies.set(key, value, { path: "/", httpOnly: true, sameSite: "lax", secure: !demo, maxAge: value ? lifetime : 0 });
}
export function sameOrigin(ctx: Context) {
  const origin = ctx.request.headers.get("origin");
  return (
    origin === (demo ? ctx.url.origin : "https://fedeinfe.ai") &&
    (!demo || ["127.0.0.1", "localhost", "[::1]"].includes(ctx.url.hostname))
  );
}
export const empty = (status: number) => new Response(null, { status, headers: { "cache-control": "private, no-store" } });
