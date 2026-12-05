# fedeinfe.ai

Personal site: a short bio and a tree of links to my projects.

## Editing the links

Everything on the page comes from [`src/links.ts`](src/links.ts). A node is either a link (`href`) or a group (`children`), and groups nest to any depth.

`icon` is either a built-in glyph name or `appIcon("name")`, which loads `src/assets/icons/name.webp`. Icons are square with the artwork filling the canvas; the page rounds the corners.

## Development

```bash
pnpm install
pnpm dev      # http://localhost:4321
pnpm build    # type-check, then the pages and the booking server in dist/
pnpm test     # the rules that decide which call times are free
```

## Consulting call

The card under the profile opens [`/consulenza/`](src/pages/consulenza.astro): a sales page with a four-step form that ends in a calendar of free times. Booking writes the call into Google Calendar, and Google emails the invitation to the visitor.

- **Hours and answers**: [`src/consulting/config.ts`](src/consulting/config.ts) holds the weekly hours, call length, notice, how far ahead the calendar opens, the choices in the form and the limits against abuse.
- **Words**: [`src/consulting/content.ts`](src/consulting/content.ts). The facts about me repeat [`src/links.ts`](src/links.ts): change them together.
- **Free times**: the weekly hours minus every busy stretch in the calendars the account can edit ([`src/consulting/slots.ts`](src/consulting/slots.ts)). Set `BOOKING_BUSY_CALENDARS` to a comma-separated list of calendar ids to count only those.
- **Endpoints**: `GET /api/consulenza/slots` and `POST /api/consulenza/prenota`, the only two routes that run on the server. Everything else is prerendered.

`pnpm dev` uses a stand-in calendar: one evening is taken and bookings are printed in the terminal. In production the calendar needs three variables, set on the app in Coolify:

| Variable | Value |
|---|---|
| `BOOKING_GOOGLE_CLIENT_ID`, `BOOKING_GOOGLE_CLIENT_SECRET` | an OAuth client of a Google Cloud project with the Calendar API enabled |
| `BOOKING_GOOGLE_REFRESH_TOKEN` | a refresh token of the account that owns the calendar, with the scopes `calendar.events`, `calendar.freebusy` and `calendar.calendarlist.readonly` |
| `BOOKING_CALENDAR` | optional: the calendar the calls go into. Defaults to the account's main one |

[`scripts/booking-calendar.mjs`](scripts/booking-calendar.mjs) gets the refresh token: give it the OAuth client's JSON file and it writes the three variables to `~/.config/fedeinfe-site/booking.env`.

Without them the page says the calendar cannot be read and offers the email address instead. To try the production server locally: `pnpm build && BOOKING_DEMO=1 PORT=4321 node server.mjs`.

## Deploy

Pushing to `main` deploys to [fedeinfe.ai](https://fedeinfe.ai): a GitHub webhook tells Coolify to rebuild the `Dockerfile`. The image builds the site and runs [`server.mjs`](server.mjs), a Node server on port 80 that serves the prerendered pages and answers the booking endpoints.

The app is `fedeinfe.ai` in the `infe.dev` project on coolify.proaf.it, where `www.fedeinfe.ai` redirects to the apex. The old domain infe.dev (and every subdomain) answers with a 301 to the same path on fedeinfe.ai, from `infe-dev-redirect.yaml` in the server proxy dynamic configuration. The webhook secret is the one in the app's Webhooks tab; the same value is set on the repository's webhook.
