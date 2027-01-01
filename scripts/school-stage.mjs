// The stage of the rehearsals: the built site on loopback, with a mailbox and a Stripe that live in memory. Nothing leaves this computer.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Stripe from "stripe";

export const site = "https://fedeinfe.ai";
export const boss = "capo@example.test";
/** A second admin, who has never signed in. */
export const partner = "socio@example.test";

/** Starts the site with these variables. What the School must not find is taken away. */
export async function stage(env = {}) {
  const directory = mkdtempSync(join(tmpdir(), "school-stage-"));
  for (const name of ["SCHOOL_DB", "SCHOOL_CONTENT", "SCHOOL_SALES", "SCHOOL_SELLER", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "BOOKING_MAIL_FROM"]) delete process.env[name];
  Object.assign(process.env, { ASTRO_NODE_AUTOSTART: "disabled", RESEND_API_KEY: "local-only", SCHOOL_ADMIN: boss + ", " + partner, SCHOOL_DB: join(directory, "school.sqlite"), ...env });
  for (const [name, value] of Object.entries(process.env)) if (value === "-") delete process.env[name];

  // The mailbox.
  const mails = [];
  const post = { up: true };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("http://127.0.0.1:")) return realFetch(url, options);
    assert.equal(String(url), "https://api.resend.com/emails", "no other outbound network");
    if (!post.up) return new Response("giu", { status: 500 });
    mails.push(JSON.parse(options.body));
    return Response.json({ id: "local-only" });
  };

  // Stripe: pages where to pay, refunds and webhooks.
  const calls = [];
  const sessions = new Map();
  const hooks = new Map([["we_old", { id: "we_old", object: "webhook_endpoint", url: site + "/api/school/stripe" }], ["we_other", { id: "we_other", object: "webhook_endpoint", url: "https://example.test/altro" }]]);
  const refunds = [];
  const till = { up: true, calls, sessions, hooks, refunds };
  const server = http.createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const data = Object.fromEntries(new URLSearchParams(body));
    const path = request.url.split("?")[0].replace("/v1/", "");
    calls.push({ method: request.method, path, key: request.headers.authorization?.replace("Bearer ", ""), once: request.headers["idempotency-key"], data });
    const answer = (value, status = 200) => (response.writeHead(status, { "content-type": "application/json" }), response.end(JSON.stringify(value)));
    if (!till.up) return answer({ error: { type: "card_error", message: "no" } }, 402);
    const [what, , id = path.split("/")[1], verb] = [path.split("/")[0], "", ...(path.startsWith("checkout/") ? path.split("/").slice(2) : path.split("/").slice(1))];
    if (what === "webhook_endpoints") {
      if (request.method === "GET") return answer({ object: "list", data: [...hooks.values()], has_more: false });
      if (request.method === "DELETE") return hooks.delete(id), answer({ id, deleted: true });
      const hook = { id: "we_new", object: "webhook_endpoint", url: data.url, secret: "whsec_from_stripe" };
      return hooks.set(hook.id, hook), answer(hook);
    }
    if (what === "checkout") {
      if (verb === "expire") {
        const old = sessions.get(id);
        if (old.status !== "open") return answer({ error: { type: "invalid_request_error", message: "Only open sessions" } }, 400);
        return answer(Object.assign(old, { status: "expired" }));
      }
      if (request.method === "GET") return sessions.has(id) ? answer(sessions.get(id)) : answer({ error: { type: "invalid_request_error", message: "No such session" } }, 404);
      const session = {
        id: "cs_test_" + (sessions.size + 1), object: "checkout.session", mode: "payment", status: "open", payment_status: "unpaid", payment_intent: null, currency: "eur", created: Math.floor(Date.now() / 1000),
        amount_total: Number(data["line_items[0][price_data][unit_amount]"]), customer_email: data.customer_email,
        metadata: { school: data["metadata[school]"], email: data["metadata[email]"], consent: data["metadata[consent]"] },
      };
      session.url = "https://checkout.stripe.com/c/pay/" + session.id;
      return sessions.set(session.id, session), answer(session);
    }
    if (what === "refunds" && request.method === "GET") {
      const wanted = new URL(request.url, site).searchParams.get("payment_intent");
      return answer({ object: "list", data: refunds.filter((r) => !wanted || r.payment_intent === wanted), has_more: false });
    }
    if (what === "refunds") return answer({ id: "re_1", object: "refund", status: "succeeded" });
    answer({ error: { type: "invalid_request_error", message: "unknown " + path } }, 404);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  https.request = (options, ...rest) => {
    assert.equal(options.host, "api.stripe.com");
    return http.request({ ...options, agent: undefined, protocol: "http:", host: "127.0.0.1", port: server.address().port }, ...rest);
  };
  syncBuiltinESMExports();

  const { handler } = await import("../dist/server/entry.mjs");
  const shop = http.createServer(handler);
  await new Promise((done) => shop.listen(0, "127.0.0.1", done));
  const origin = "http://127.0.0.1:" + shop.address().port;

  /** One browser: it keeps its cookies. */
  function browser(agent = "Mozilla/5.0 (Macintosh) Prova") {
    const jar = new Map();
    async function request(path, init = {}) {
      const response = await fetch(origin + path, {
        redirect: "manual",
        ...init,
        headers: { "x-forwarded-host": "fedeinfe.ai", "x-forwarded-proto": "https", "user-agent": agent, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...init.headers },
      });
      for (const line of response.headers.getSetCookie()) {
        const [pair, ...rest] = line.split(";");
        const at = pair.indexOf("=");
        if (/max-age=0|expires=thu, 01 jan 1970/i.test(rest.join(";"))) jar.delete(pair.slice(0, at));
        else jar.set(pair.slice(0, at), pair.slice(at + 1));
      }
      return response;
    }
    const send = (path, body, from = site) => request(path, { method: "POST", body: new URLSearchParams(body), headers: { origin: from } });
    return {
      jar,
      request,
      submit: (body, from) => send("/api/school/action", body, from),
      /** Presses a button of the dashboard and gives back what it says. */
      async press(action, body = {}) {
        const response = await send("/api/school/admin", { action, ...body });
        assert.equal(response.status, 303, action);
        const to = new URL(response.headers.get("location"), site);
        return { ok: to.searchParams.get("fatto"), no: to.searchParams.get("errore"), to };
      },
      page: async (path) => (await (await request(path)).text()).replaceAll("\u00a0", " "),
      status: async (path, init) => (await request(path, init)).status,
      json: (path, body) => request(path, { method: "POST", body: JSON.stringify(body), headers: { origin: site, "content-type": "application/json" } }),
      async enter(email, next = "area") {
        await send("/api/school/action", { action: "request", email, privacy: "on", next });
        return send("/api/school/action", { action: "redeem", next, token: ticket(mails.at(-1)) });
      },
    };
  }
  const ticket = (mail) => mail.text.match(/\/school\/entra\?next=\w+#([\w-]+)/)[1];

  /** What Stripe says to the School, signed. */
  async function tell(type, object, { secret = "whsec_from_stripe", livemode = false } = {}) {
    const payload = JSON.stringify({ id: "evt_1", object: "event", livemode, type, data: { object } });
    const signature = new Stripe("sk_test_fixture").webhooks.generateTestHeaderString({ payload, secret });
    return (await fetch(origin + "/api/school/stripe", { method: "POST", body: payload, headers: { "x-forwarded-host": "fedeinfe.ai", "x-forwarded-proto": "https", "content-type": "application/json", "stripe-signature": signature } })).status;
  }
  /** The person pays on Stripe's page. */
  function pay(id, payment) {
    return Object.assign(sessions.get(id), { status: "complete", payment_status: "paid", payment_intent: payment });
  }
  return {
    directory, origin, mails, post, till, browser, ticket, tell, pay,
    close() {
      for (const one of [server, shop]) one.closeAllConnections(), one.close();
    },
  };
}
