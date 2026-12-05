// Connects the booking form to Google Calendar. Run it once per Google account.
//
//   node scripts/booking-calendar.mjs path/to/client_secret.json          the account the calls are written to
//   node scripts/booking-calendar.mjs path/to/client_secret.json --busy   another account, only read for its commitments
//
// It opens Google's consent page, waits for the answer on this computer and keeps the BOOKING_GOOGLE_*
// variables in ~/.config/fedeinfe-site/booking.env (readable only by you). Nothing secret is printed.
// The file is what goes into the app's environment in Coolify.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";

const busyOnly = process.argv.includes("--busy");
const scopes = (busyOnly ? [] : ["calendar.events"])
  .concat(["calendar.freebusy", "calendar.calendarlist.readonly"])
  .map((scope) => "https://www.googleapis.com/auth/" + scope);

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/booking-calendar.mjs path/to/client_secret.json [--busy]");
  process.exit(1);
}
const client = Object.values(JSON.parse(readFileSync(file, "utf8")))[0];
const state = randomBytes(16).toString("hex");

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  if (url.pathname !== "/") return response.writeHead(404).end();
  const done = (message, code = 0) => {
    response.writeHead(200, { "content-type": "text/plain; charset=utf-8" }).end(message);
    console.log(message);
    server.close(() => process.exit(code));
  };
  if (url.searchParams.get("state") !== state) return done("The answer did not come from the page this script opened. Nothing was saved.", 1);
  if (!url.searchParams.get("code")) return done("Google did not grant access: " + (url.searchParams.get("error") ?? "no code"), 1);

  const answer = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      code: url.searchParams.get("code"),
      client_id: client.client_id,
      client_secret: client.client_secret,
      redirect_uri: redirect,
      grant_type: "authorization_code",
    }),
  });
  const tokens = await answer.json();
  if (!tokens.refresh_token) return done("Google sent no refresh token (" + (tokens.error ?? answer.status) + "). Nothing was saved.", 1);

  const directory = join(homedir(), ".config", "fedeinfe-site");
  const target = join(directory, "booking.env");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const saved = new Map(
    (existsSync(target) ? readFileSync(target, "utf8") : "")
      .split("\n")
      .filter((line) => line.includes("="))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  );
  saved.set("BOOKING_GOOGLE_CLIENT_ID", client.client_id);
  saved.set("BOOKING_GOOGLE_CLIENT_SECRET", client.client_secret);
  if (busyOnly) {
    const others = (saved.get("BOOKING_GOOGLE_BUSY_TOKENS") ?? "").split(",").filter(Boolean);
    saved.set("BOOKING_GOOGLE_BUSY_TOKENS", [...others, tokens.refresh_token].join(","));
  } else {
    saved.set("BOOKING_GOOGLE_REFRESH_TOKEN", tokens.refresh_token);
  }
  writeFileSync(target, [...saved].map(([name, value]) => name + "=" + value).join("\n") + "\n", { mode: 0o600 });
  chmodSync(target, 0o600);

  // Show which calendars will make a time busy, so a wrong account is noticed now.
  const list = await fetch("https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer", {
    headers: { authorization: "Bearer " + tokens.access_token },
  }).then((result) => result.json());
  const names = (list.items ?? []).map((item) => (item.primary ? "* " : "  ") + item.summary).join("\n");
  done("Connected. Variables saved in " + target + "\nCalendars of this account that count as busy" + (busyOnly ? "" : " (* receives the calls)") + ":\n" + names);
});

let redirect = "";
server.listen(0, "127.0.0.1", () => {
  redirect = "http://127.0.0.1:" + server.address().port;
  const consent =
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: client.client_id,
      redirect_uri: redirect,
      response_type: "code",
      scope: scopes.join(" "),
      access_type: "offline",
      prompt: "consent",
      state,
    });
  console.log("Opening Google's consent page. If it does not open, visit:\n" + consent);
  execFile("open", [consent], () => {});
});
