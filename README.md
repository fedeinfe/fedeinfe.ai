# fedeinfe.ai

Personal site: the home, the consulting page with its bookings, and the School.

## The pages

- **Home**: the sections are in [`src/home`](src/home) and their words in [`src/home/content.ts`](src/home/content.ts). Facts, addresses and dates repeat [`src/links.ts`](src/links.ts): change them together.
- **The frame** of the home, the consulting page and the 404 is [`Site.astro`](src/layouts/Site.astro): head, header, menu on phones and footer. The School has its own, [`src/school/Layout.astro`](src/school/Layout.astro).
- **The look** is one for the whole site and lives in [`school.css`](src/school/school.css). See [The look](#the-look).
- **The moves** in [`src/motion`](src/motion) are for the pages that import them: today the consulting page and the 404. Cubes rain on the edge between two bands, titles arrive word by word and a bar shows how far down the page you are. They stop for whoever asks for less motion.

## Development

```bash
pnpm install
pnpm dev      # http://localhost:4321
pnpm build    # type-check, then the pages and the booking server in dist/
pnpm test     # the rules that decide which call times are free
```

## Consulting call

[`/consulenza/`](src/pages/consulenza.astro) is a sales page with a four-step form that ends in a calendar of free times. Booking writes the call into Google Calendar and sends two emails in the site's look ([`src/consulting/mail.ts`](src/consulting/mail.ts), with the computer in `public/email`): a confirmation to the visitor, with what they wrote and the call as an `invito.ics` file, and a notice to me that answers to them.

- **Hours and answers**: [`src/consulting/config.ts`](src/consulting/config.ts) holds the weekly hours, call length, notice, how far ahead the calendar opens, the choices in the form and the limits against abuse. Italy's national holidays are closed.
- **Words**: [`src/consulting/content.ts`](src/consulting/content.ts). The facts about me repeat [`src/links.ts`](src/links.ts): change them together.
- **Free times**: the weekly hours minus every busy stretch in the connected calendars ([`src/consulting/slots.ts`](src/consulting/slots.ts)). For Google these are the calendars each account can edit.
- **Endpoints**: `GET /api/consulenza/slots` and `POST /api/consulenza/prenota`, both run on the server alongside the School and waiting list.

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

Pushing to `main` deploys to [fedeinfe.ai](https://fedeinfe.ai): a GitHub webhook tells Coolify to rebuild the `Dockerfile`. The image builds the site and runs [`server.mjs`](server.mjs), a Node server on port 80 that serves the prerendered pages and answers bookings, School and waiting-list requests.

The app is `fedeinfe.ai` in the `infe.dev` project on coolify.proaf.it, where `www.fedeinfe.ai` redirects to the apex. The old domain infe.dev (and every subdomain) answers with a 301 to the same path on fedeinfe.ai, from `infe-dev-redirect.yaml` in the server proxy dynamic configuration. The webhook secret is the one in the app's Webhooks tab; the same value is set on the repository's webhook.

## Fede Infe School

The School lives at `/school/`. The existing `/corsi/` URL serves the same catalogue without dropping campaign parameters or the waiting-list anchors. The Resend confirmation endpoint and `/corsi/conferma/` still handle subscriptions. The School uses the site's Astro Node handler, a persistent SQLite database and a private folder with the lessons. The original PocketBase experiment on the paused branch was local only. It has no production accounts to migrate.

### Preview on the editing Mac

Use Node 24, pnpm, ffmpeg, ffprobe and zip. The course master stays in the content project. The importer takes the **base** directory that contains `lezioni/`, `video/` and `materiali/`. On other machines set `SCHOOL_GIORNATA` to the folder containing the 52 exercise files. The importer reads the master but never changes the films, scripts or queue.

```sh
pnpm install --frozen-lockfile
pnpm school:import "/path/to/corsi/base"
pnpm school
```

- [Home](http://127.0.0.1:4386/school/) opens the catalogue. The free sample opens the second lesson as soon as its film is imported.
- [Studio](http://127.0.0.1:4386/school/studio) lists the current import. It is local-only. This is a material count, not editorial approval.
- [Access](http://127.0.0.1:4386/school/accedi) accepts a fictitious address locally. The one-time link opens directly. A simulated purchase is scoped to the local database. No real emails, waiting-list subscriptions or purchases are created by the School demo.
- `pnpm test` runs the unit tests. With the first two films imported, Chromium for Playwright and the dev server running, `pnpm test:school` runs three independent parts at once in the browser: the sales page on a computer and on a phone, a guest’s lessons and a student’s account. With the import and a fresh `pnpm build`, `pnpm test:release` first checks the built site as it runs before the opening (no database, lessons or sales), then exercises the compiled handler, a stub inbox and signed Stripe test events on loopback, and last rehearses the opening: tiny fake lessons sent with the real command, sales open, checkout, payment and access. Run the browser test separately from builds so the dev server is not reloading.

### The look

[school.css](src/school/school.css) holds what every School page shares. A section is a flat `.band` of one colour (`gold`, `blue`, `red`, `pink`, `white` or the dark ground) with a fringe of pixels between one and the next. The tone class sets the colours of the band and of the text on it, so components read `--band`, `--on` and `--tint` and never name a colour. Text is short and there is no paper: no receipts, sheets or notes.

On a phone the links of the header are in [Menu.astro](src/school/Menu.astro), a native popover.

### The sales page

[Home.astro](src/school/Home.astro) puts the sections in order. Each one is in [src/school/home](src/school/home), with its own script and styles. What only this page uses is in [home.css](src/school/home.css).

- **The computer** ([Mascotte.astro](src/school/home/Mascotte.astro)) has an empty screen. Its faces are pixels in [faces.ts](src/school/home/faces.ts), drawn by [mascotte.ts](src/school/home/mascotte.ts): it blinks, follows the pointer and reacts. In the hero it eats the boring jobs and gives back the finished ones.
- **The favicon** is the same computer redrawn flat in [favicon.svg](public/favicon.svg), on a 16-pixel grid so it stays sharp in a tab. `favicon.ico`, `favicon-96.png` and `apple-touch-icon.png` are renders of it: redo them when it changes.
- **Three courses side by side** ([Corsi.astro](src/school/home/Corsi.astro)), right after the hero. The base course says «Parti da qui»: nobody has bought yet, so never write that it is the most popular. The other two are in preparation and lead to the list, with the price of all three and what is missing to get there from the base.
- **One price first.** The base course is the only thing on sale, so its price is the first amount a visitor reads. Keep other amounts out of the hero and off the big type: a budget in an example gets read as the price of the course.
- **One main button**, decided once in `Home.astro`: it leads back to the course, to the checkout or, before the opening, to the list. The local server shows the page as it will be with sales open; `node scripts/school-closed-test.mjs` checks the one before.
- **The six jobs** in [Lavori.astro](src/school/home/Lavori.astro) show requests and results taken from the lessons. Change them together with the lesson.
- **The signature** drawn on the certificate stays in the browser ([signature.ts](src/school/home/signature.ts)) and comes back on the real one.
- **Only true claims.** The launch price ends by itself, places left come from the orders, a file used in more lessons counts once (`files` in `content.ts` until every lesson is online), and the audience numbers in `content.ts` were read from socials.fedeinfe.ai on 26 December 2026. Update them with their date. There are no countdowns and no testimonials: add reviews only when students have written them, with their consent.
- **The promises are terms of sale.** The launch price and the upgrade by paying the difference are in `content.ts` and in [privacy.astro](src/pages/school/privacy.astro). Change them together. The upgrade and the checkout of the bundle still have to be built before the other two courses go on sale.
- **Motion** stops for whoever asks for less of it, and the page reads the same without it.
- **No refunds, and the page says so** next to the price, in the questions and at checkout. The law allows it for digital content only if the buyer asks to start at once, accepts losing the right of withdrawal and receives an email that confirms both. So the checkout has its own box (`waiver`), Stripe keeps the moment of the consent and the webhook sends the confirmation ([mail.ts](src/school/mail.ts)), asking Stripe to try again until it leaves. The legal guarantee of conformity stays. Do not remove any of these steps.
- **Before the lessons are online** (no film for lesson 2 in `SCHOOL_CONTENT`) the page says the free lesson arrives on opening day, hides the player and sends people to the list.

### The classroom

Styles are in [classroom.css](src/school/classroom.css).

- **Each module has its colour** (`tones` in [catalog.ts](src/school/catalog.ts)). The lesson page, the outline and the map of the lessons all take it from there.
- **The lights go down with the film** ([lesson.ts](src/school/lesson.ts)): the page darkens while the video plays and comes back at the pause. A right answer and a finished lesson throw pixels ([pixels.ts](src/school/pixels.ts)).
- **[Path.astro](src/school/Path.astro)** draws the lessons as blocks, each in the colour of its module. **[Door.astro](src/school/Door.astro)** is the frame of the pages with one thing to do: sign in, open the link, pay, confirm the address.
- The certificate prints on one landscape page.

### Updating the course

Run the import again when renders change. It creates a new snapshot under `.school-local/content/` by default, checks the duration against the edit timeline, maps word timestamps to WebVTT cues and extracts a poster for each available video. Only the student-facing section of each Markdown file is included. Check the automatic captions before release. Missing videos remain text lessons locally. The public syllabus is [program.json](src/school/program.json), regenerated by the import. Lesson IDs are stable keys for progress. Never reuse an ID for a different lesson.

The `current` file names a complete import directory. Send approved lessons to the server from the editing Mac:

```sh
node scripts/school-publish.mjs stato     # what is online
node scripts/school-publish.mjs 2 7       # only these lessons
node scripts/school-publish.mjs tutte     # the whole course, needed before sales open
```

Each call replaces what is online, so name every lesson that must stay. The command needs the latest import and a deployed `program.json` that matches it. It sends pieces of 8 MB, resumes where it stopped and skips files that have not changed. The new snapshot goes online only when every file has arrived intact, and the server keeps the one before. The password is derived from `RESEND_API_KEY` ([publish.ts](src/school/publish.ts)), so changing that key changes it too. Sending a lesson publishes it: lesson 2 becomes the free one on the sales page at once. Never send the working database or a lesson that has not been approved. The server serves only the allowlisted attachments, video, poster and subtitles after checking access. Lessons 2 and 7 are open to visitors. Downloadable HTML is served as an attachment. The Studio Luce practice form runs in a sandbox with outbound requests and form submissions blocked.

### Production settings

- In Coolify add a persistent volume mounted on `/data`, then set `SCHOOL_DB=/data/school.sqlite` and `SCHOOL_CONTENT=/data/content`. The image creates the folders for the Node user. Without the volume every deploy would delete accounts and orders, so never set `SCHOOL_DB` before it. Run one instance and back up SQLite with its online backup API. The isolated demo database, `.school-local/dev.sqlite`, must stay local.
- The local database and the media tree are excluded from Git and Docker. The whole course takes about 1.5 GB, twice that while a new version is arriving.
- Set `RESEND_API_KEY` for magic links and the existing waiting list. Do not enable click tracking on the access email. The link carries a fragment, requires confirmation, expires in 15 minutes and is single-use. The account cookie lasts 30 days.
- Configure Stripe Checkout in EUR, `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Subscribe `https://fedeinfe.ai/api/school/stripe` to `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `charge.refunded`. Access comes from a signed event for the expected product, amount and account. A return URL cannot grant access. A full refund removes access to that purchase even when webhook deliveries arrive out of order.
- Sales default to closed. `SCHOOL_SALES=open` requires all credentials, the seller's address and an import matching the deployed syllabus with 23 videos, posters, captions and the files on the manifest. Leave sales closed until release approval, policy review, payment setup and a Stripe sandbox purchase and refund have been completed. Closing sales leaves existing students able to log in. The programming and video courses and the three-course bundle only collect interest while in preparation.
- Set `SCHOOL_SELLER` to the business address, written as it must appear (street, postcode, town). The law asks a seller to show it before the order (Codice del consumo, art. 49), so sales stay closed without it. It appears at checkout, in the terms and in the confirmation email.
- [content.ts](src/courses/content.ts) holds the three course prices and the FAQs. The base course costs `launch.price` for the first `launch.seats` orders, then `launch.then`. Refunded orders still count, so the price never goes back. The bundle costs 75% of the sum, rounded once to the nearest cent. Before accepting real payments, check the purchase terms, tax configuration and transactional email capacity.

See [the artwork notes](docs/illustrazioni.md) for the illustration prompts.
