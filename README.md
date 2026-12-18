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
| `TENANT_ROOT_DOMAIN` | For subdomains | e.g. `clickworks-os.com`. **Leave unset** and subdomain routing is dormant — nothing changes. |
| `CRON_SECRET` | For the sweeps | Authorises `/api/sweeps`. Vercel sends it as a bearer token. |
| `WHATSAPP_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` | To send real WhatsApp | Both, or the channel stays mocked. |
| `TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` + `TWILIO_FROM` | To send real SMS | All three, or the channel stays mocked. |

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
| Password change and two-factor reset from the UI | Done |
| Timed sweeps, idempotent, with every invocation recorded | Done |
| Onboarding a real client (`scripts/onboard.ts`) | Done |
| Adversarial tenant isolation test (`scripts/isolation-test.ts`) | Done — 11 attempts, all refused |
| WhatsApp and SMS adapters | Written, **never run** against a real account |
| Importing a client's existing contacts | Not started |
| Agency view across every client, read-only | Done |
| Tenant subdomains | Code done and tested; needs a domain and DNS |
| Billing | Phase 3, not started |

The assistant compiles and its tool surface is enforced in code, but it has
never been run against the real API — there was no key in the environment it
was built in. Treat the first conversation as its first test.

The sweeps run daily at 07:00 UTC — 7am through the winter, 8am through
British Summer Time, which is immaterial for a daily job that is idempotent
anyway. The cron is carried on the production deployment record, which is
where Vercel registers it.

**Confirming it actually fired** is the awkward part, because a sweep that
finds nothing to do writes no automation runs — so silence looks identical
to a scheduler that never ran. Every invocation is therefore recorded in its
own right, with whether it came from the scheduler or from a person, and the
last five are shown at the top of the Automations page.

To trigger one by hand:

```bash
curl -H "x-clickworks-secret: $CRON_SECRET" https://clickworks-os.vercel.app/api/sweeps
```

A second run the same day drafts nothing.

**On WhatsApp.** Every message this app sends is business-initiated, and
outside a 24-hour window opened by the customer writing first, Meta accepts
only a pre-approved *template*, not free text. A tenant going live on
WhatsApp therefore needs their templates submitted and approved. The adapter
sends free text today, which works inside the window and is refused outside
it — and the refusal says so rather than failing quietly.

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

```bash
npx tsx scripts/onboard.ts \
  --business "Acme Plumbing" \
  --email owner@acme.co.uk \
  --name "Jo Bloggs" \
  --phone "0121 496 0000"
```

It creates the business, the owner's account, and all nine workflows **switched
off**, with every channel mocked. It prints a temporary password once — send
it over something other than email. They set up two-factor on first sign-in
and change the password in Settings.

Then, with them:

1. Fill in the knowledge base: services, prices, hours, the questions they
   are asked every week.
2. Edit the templates so they sound like the business rather than like us.
3. Point their website form at `/api/webhooks/lead` with the shared secret,
   or send them to `/enquiry?for=<their-slug>`.
4. Switch one automation on. Watch the Outbox fill for a week. Approve
   together. Only then switch a channel live, one at a time.

There is no sign-up page and there should not be one. An account here can
read a business's entire customer list.

## Tenant subdomains

`acme.clickworks-os.com` is Acme. Their enquiry form is just `/enquiry` on
their own hostname, with no query string, and the dashboard belongs to them.

**The security of this is not the lookup, it is the disagreement.** A cookie
set on `.clickworks-os.com` is sent to every subdomain by the browser, so
without a check a person signed in to one business would carry that session
onto another's hostname. Nothing would leak — every query is still scoped to
the session's own tenant — but they would be reading their own figures under
somebody else's name and acting on them. So on a tenant hostname the session
and the host must agree, or the person is sent back to sign in with an
explanation. An unknown subdomain is treated the same way.

Off a tenant hostname — the apex, `www`, a preview URL, localhost — there is
nothing to disagree with and the session decides, exactly as before.

**It is dormant until you switch it on**, because `TENANT_ROOT_DOMAIN` is
unset. To switch it on:

1. Add the domain to the Vercel project, plus a wildcard: `clickworks-os.com`
   and `*.clickworks-os.com`.
2. Point DNS at Vercel as its dashboard instructs, including the wildcard
   record. A `*.vercel.app` address cannot do this — it needs a domain you own.
3. Set `TENANT_ROOT_DOMAIN=clickworks-os.com` on the project and redeploy.

Each client's subdomain is their slug, which `scripts/onboard.ts` prints.
`www`, `app`, `api`, `admin`, `agency`, `demo`, `staging`, `preview`, `mail`
and `clickworks` are reserved and can never be a tenant.

## The agency view

Clickworks' own people get a separate account and a separate shell at
`/agency`:

```bash
npx tsx scripts/add-agency-user.ts --email sam@getclickworks.com --name "Sam"
```

They see every client at once, sorted by what is wrong rather than by name:
drafts waiting and how long they have waited, leads this week, who has gone
cold, what is overdue. It is **read-only by construction** — there is no
insert, update or delete anywhere in `lib/agency.ts`, and the isolation test
asserts that, because the guard that stops a Clickworks person editing a
client's data is that there is no code there to do it with.

Helping a client therefore means telling them, or signing in as them with
their knowledge. It does not mean approving a message under their name from
behind their back.

---

## Conventions

UK English, £ as integer pence, `Europe/London` throughout. Times are
`timestamp with time zone`. Money is never a float.
