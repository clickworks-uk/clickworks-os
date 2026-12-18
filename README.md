# ClickWorks OS

One view of a business: leads, bookings, follow-ups, invoices and reviews in
one place, with automations and an AI assistant on top.

Built by [Clickworks](https://clickworks-website.vercel.app/) — business
automation and AI integration.

> **Phase 1, deployed.** Live at
> [clickworks-os.vercel.app](https://clickworks-os.vercel.app) with the demo
> business seeded. Demo-ready, not client-ready — see *What is built* below
> for exactly what works and what does not.

---

## The two rules the code is built around

**Nothing sends without a person.** An automation never sends. It writes a
fully-formed draft to the Outbox and records why. A named human releases it,
and that approval is a column in the database, not a button in the UI — so
the rule survives a redesign.

**Every run is a row.** Including the runs that decided to do nothing.
"Switched off" and "no phone number on the contact" are different answers to
an owner asking why their customer never heard from them, and both are more
useful than silence.

---

## Setup

Node 20+ and a Postgres database.

```bash
npm install
cp .env.example .env.local      # then fill it in, see below
npm run db:migrate
npm run db:seed                 # the demo business
# or, where port 5432 is not reachable:
# DATABASE_URL=<url> npx tsx scripts/seed-remote.ts
npm run dev
```

Sign in with the credentials the seed prints. Two-factor is set up on first
sign-in: scan the QR code, save the ten recovery codes.

### Environment variables

| Variable | Needed | What it is |
| --- | --- | --- |
| `DATABASE_URL` | Always | Postgres. Use the **pooled** string in production. |
| `AUTH_SECRET` | Always | Signs session cookies and the login challenge. `openssl rand -base64 32` |
| `PORTAL_ENCRYPTION_KEY` | Always | Encrypts third-party tokens at rest. `openssl rand -base64 32` |
| `LEAD_WEBHOOK_SECRET` | For the webhook | Shared secret for `POST /api/webhooks/lead`. Without it the route refuses everything. |
| `ANTHROPIC_API_KEY` | For the assistant | The AI assistant. Without it the assistant says it is not configured. |
| `RESEND_API_KEY`, `MAIL_FROM` | To send real email | Switches the email channel from mocked to live. |
| `WHATSAPP_TOKEN` | Phase 2 | Switches WhatsApp to live once the adapter exists. |
| `TWILIO_AUTH_TOKEN` | Phase 2 | Same, for SMS. |

Secrets go in `.env.local` locally and in Vercel's project settings in
production. Never in the repository — this one is public.

### The font

Headings are set in Retroica. The file is **not committed**: this repository
is public and Retroica is a Runsell Studio font with no licence shipped
alongside it, so redistributing it here would be a licence question nobody
needs. Drop your own copy at `app/fonts/Retroica.woff2`. Without it headings
fall back to Inter and nothing breaks.

---

## What is mocked, and what that means

Every outbound channel goes through one interface. In mock mode a message is
still **fully formed** — real copy, real recipient, real timing, real log
entry, real approval step. Only the final hop is simulated, and the row
records `mock: true` so a demo send and a live send are distinguishable in
the data, not just on screen.

| Channel | State |
| --- | --- |
| Email | **Real** once `RESEND_API_KEY` and `MAIL_FROM` are set. Mocked otherwise. |
| WhatsApp | Mocked. Needs a verified Meta business and approved templates. |
| SMS | Mocked. Needs a Twilio or MessageBird account. |
| Calendar sync | Mocked. OS owns its own diary in Phase 1. |
| Payments | Mocked. Invoices are tracked, not collected. |
| Reviews | Mocked. |

Switching one to live is an environment variable and an adapter in
`lib/outbox.ts`. Nothing above that file changes.

---

## What is built

**Working, tested end to end:** the lead loop. A stranger fills in
`/enquiry?for=<slug>` (or a system POSTs the webhook), a contact is created,
the instant follow-up is drafted, the run is logged, the owner signs in with
two-factor, approves the draft from the Outbox, and the send is recorded
against the contact's timeline with `lastContactedAt` updated.

| Area | State |
| --- | --- |
| Auth, password + TOTP two-factor, recovery codes | Done |
| Tenant isolation in every query and action | Done |
| CRM: contacts, pipeline, search, add, timeline, stage triggers | Done |
| Lead capture: public form + signed webhook | Done |
| Automation engine: 9 workflows, drafts, full run log | Done |
| Outbox: approval queue, approve/discard, mock sender | Done |
| Bookings: diary by day, create, move, mark done | Done |
| Invoices: raise, send, chase (capped at 3), mark paid | Done |
| Automations: per-workflow on/off and channel | Done |
| Knowledge base: add, edit, remove | Done |
| Settings: business profile, templates, integrations | Done |
| AI assistant: flags, chat, drafts to the Outbox | Built, **untested** — no API key available here |
| One-click demo scenario | Done |
| Password change, two-factor reset from the UI | Phase 2 |
| Timed sweeps (reminders, cold leads, weekly report) | Phase 2 — the workflows exist; the scheduler does not |

The assistant compiles and its tool surface is enforced in code, but it has
never been run against the real API — there was no key in the environment it
was built in. Treat the first conversation as its first test.

The nine workflows all draft correctly when triggered by something a person
does. Three of them (booking reminder, cold-lead reactivation, weekly report)
are meant to fire on a timer, and that timer is Phase 2: today they run when
called, not on a schedule.

---

## Deploying to Vercel

1. Import the repository. Framework preset: Next.js. No build overrides.
2. Add a Postgres database — Neon through the Vercel Marketplace is the least
   work; it sets `DATABASE_URL` for you. Pick **London** for a UK business.
3. Add `AUTH_SECRET` and `PORTAL_ENCRYPTION_KEY` as **sensitive** variables on
   Production, Preview and Development.
4. Deploy, then run the migration against the production database:
   `vercel env pull .env.local && npm run db:migrate`.
5. Environment variables are baked in at build time — **redeploy** after
   adding any.

---

## Onboarding a new client

1. Create their tenant row (`plan: "live"`, their name, phone, hours).
2. Create the owner's user against that tenant. There is no sign-up page: an
   account is made deliberately, and the temporary password is sent over
   something other than email.
3. Seed their nine automations and templates from
   `lib/automations/templates.ts`, then edit the wording to sound like them.
4. Fill in the knowledge base: services, prices, hours, the questions they
   are asked every week.
5. Point their website form at `/api/webhooks/lead` with the shared secret,
   or send them to `/enquiry?for=<their-slug>`.
6. Leave every channel mocked for the first week. Watch the Outbox with them,
   approve messages together, and only then switch a channel live.

---

## Conventions

UK English, £ as integer pence, `Europe/London` throughout. Times are
`timestamp with time zone`. Money is never a float.
