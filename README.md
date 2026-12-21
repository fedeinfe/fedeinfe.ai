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

The card under the profile opens [`/consulenza/`](src/pages/consulenza.astro): a sales page with a four-step form that ends in a calendar of free times. Booking writes the call into Google Calendar and sends two emails in the site's look ([`src/consulting/mail.ts`](src/consulting/mail.ts)): a confirmation to the visitor, with what they wrote and the call as an `invito.ics` file, and a notice to me that answers to them.

- **Hours and answers**: [`src/consulting/config.ts`](src/consulting/config.ts) holds the weekly hours, call length, notice, how far ahead the calendar opens, the choices in the form and the limits against abuse. Italy's national holidays are closed.
- **Words**: [`src/consulting/content.ts`](src/consulting/content.ts). The facts about me repeat [`src/links.ts`](src/links.ts): change them together.
- **Free times**: the weekly hours minus every busy stretch in the connected calendars ([`src/consulting/slots.ts`](src/consulting/slots.ts)). For Google these are the calendars each account can edit.
- **Endpoints**: `GET /api/consulenza/slots` and `POST /api/consulenza/prenota`, the only two routes that run on the server. Everything else is prerendered.

`pnpm dev` uses a stand-in calendar: one evening is taken and bookings are printed in the terminal. In production the calendar is set with variables on the app in Coolify:

| Variable | Value |
|---|---|
| `BOOKING_GOOGLE_CLIENT_ID`, `BOOKING_GOOGLE_CLIENT_SECRET` | an OAuth client of a Google Cloud project with the Calendar API enabled |
| `BOOKING_GOOGLE_REFRESH_TOKEN` | the Google account the calls are written to |
| `BOOKING_GOOGLE_BUSY_TOKENS` | optional: other Google accounts, comma-separated, read only for their commitments |
| `BOOKING_ICLOUD_USER`, `BOOKING_ICLOUD_PASSWORD` | optional: an Apple ID and an app-specific password, to read the iCloud calendars too |
| `BOOKING_ICLOUD_CALENDARS` | optional: names of the iCloud calendars that count. Defaults to all of them |
| `BOOKING_CALENDAR` | optional: the Google calendar the calls go into. Defaults to the account's main one |
| `RESEND_API_KEY` | a [Resend](https://resend.com) key for the verified domain fedeinfe.ai. Without it Google sends its own invitation instead of the confirmation |
| `BOOKING_NOTIFY_TO` | optional: where the notice of a new booking goes |
| `BOOKING_MAIL_FROM` | optional: the sender. Defaults to `Federico Infelici <noreply@fedeinfe.ai>`; replies go to info@fedeinfe.ai |

A time is offered only when it is free in every connected calendar. If one of them cannot be read, no time is offered and the page asks to write instead. If the confirmation cannot be sent, the event is written again with Google's invitation, so the visitor always hears back.

[`scripts/booking-calendar.mjs`](scripts/booking-calendar.mjs) gets the Google tokens: give it the OAuth client's JSON file, once per account (`--busy` for the read-only ones), and it keeps the variables in `~/.config/fedeinfe-site/booking.env`.

Without them the page says the calendar cannot be read and offers the email address instead. To try the production server locally: `pnpm build && BOOKING_DEMO=1 PORT=4321 node server.mjs`.

## Courses waiting list

[`/corsi/`](src/pages/corsi/index.astro) collects the people who want to know when the courses open. The words are in [`src/courses/content.ts`](src/courses/content.ts), the limits in [`src/courses/config.ts`](src/courses/config.ts).

- **Where people are**: in Resend, with the same `RESEND_API_KEY` as the bookings. The form puts them in the segment "Corsi · da confermare"; the button in the email moves them to "Corsi · lista d’attesa", the only one to write to. Addresses not confirmed in 60 days are deleted.
- **Emails**: Resend's free plan sends 100 a day, shared with the bookings. The list stops at 75. Whoever comes after is saved and gets the email when the quota resets: a round every 30 minutes takes care of it ([`src/courses/list.ts`](src/courses/list.ts)).
- **Where they come from**: `?da=<name>` in the link is saved with the person.
- **Reading it**: `node scripts/courses-list.mjs` prints the numbers, the sources and what people would like to do.
- **Writing to the list**: a Resend Broadcast to the confirmed segment, always with its unsubscribe link.

## Deploy

Pushing to `main` deploys to [fedeinfe.ai](https://fedeinfe.ai): a GitHub webhook tells Coolify to rebuild the `Dockerfile`. The image builds the site and runs [`server.mjs`](server.mjs), a Node server on port 80 that serves the prerendered pages and answers the booking endpoints.

The app is `fedeinfe.ai` in the `infe.dev` project on coolify.proaf.it, where `www.fedeinfe.ai` redirects to the apex. The old domain infe.dev (and every subdomain) answers with a 301 to the same path on fedeinfe.ai, from `infe-dev-redirect.yaml` in the server proxy dynamic configuration. The webhook secret is the one in the app's Webhooks tab; the same value is set on the repository's webhook.
