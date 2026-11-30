# December Event RSVP

[![CI](https://github.com/SEIfeoluwa/dec-event/actions/workflows/ci.yml/badge.svg)](https://github.com/SEIfeoluwa/dec-event/actions/workflows/ci.yml)

An RSVP site for Pastor Mrs Adebisi's 60th birthday celebration. Guests submit RSVPs from the public page and get a confirmation text; admins log in to a private dashboard to view totals, edit or delete responses, and text guests.

The frontend (React, TypeScript, Vite) and the API (Hono, Drizzle, Neon Postgres) live in this repo and deploy together to Vercel, on one domain.

## Quick Start

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a [Neon](https://neon.tech) Postgres project, then copy `.env.example` to `.env` and set `DATABASE_URL` to Neon's **pooled** connection string.

3. Create the database tables (`rsvps`, `admins`, `sessions`):

   ```bash
   npm run db:push
   ```

4. Create an admin login (run again with the same email to reset the password):

   ```bash
   npm run create-admin -- you@example.com "a-strong-password"
   ```

5. Start the site and API together:

   ```bash
   npm run dev
   ```

   Open http://localhost:5173. Vite forwards `/api` requests to the API on port 3000.

## Project Layout

```
src/        React frontend (pages, components, styles)
shared/     RSVP and text-blast rules used by BOTH the frontend and the API
server/     API: routes (app.ts), admin sessions (auth.ts), texts (sms.ts), database (db/)
api/        Vercel Function entry point that serves server/app.ts at /api
scripts/    create-admin.ts
```

Validation limits (name length, phone format, max guests, message length) live in [shared/rsvp.ts](shared/rsvp.ts), so the form and the API always agree.

## Commands

```bash
npm run dev          # site + API (http://localhost:5173)
npm run dev:web      # site only
npm run dev:api      # API only (http://localhost:3000/api)
npm run build        # type-check everything and build the site
npm run lint         # ESLint
npm run db:push      # create/update database tables from server/db/schema.ts
npm run create-admin -- <email> "<password>"
```

## Routes

| Page | Purpose |
|---|---|
| `/` | Public event page and RSVP form |
| `/admin/login` | Admin login |
| `/admin/dashboard` | RSVP totals and table (edit, delete, add), and Send Text |

## API

All endpoints are under `/api` on the same domain as the site.

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/rsvps` | Public | Submit an RSVP |
| POST | `/api/auth/login` | Public | Admin login (sets session cookie) |
| GET | `/api/auth/session` | Admin | Current admin, or 401 |
| POST | `/api/auth/logout` | Admin | End session |
| GET | `/api/rsvps` | Admin | All RSVPs, sorted by name |
| GET | `/api/rsvps/stats` | Admin | Totals: responses, yes, no, attending guests |
| PATCH | `/api/rsvps/:id` | Admin | Update an RSVP |
| DELETE | `/api/rsvps/:id` | Admin | Delete an RSVP |
| GET | `/api/sms/status` | Admin | Whether texting is set up |
| POST | `/api/sms/blast` | Admin | Text guests (`audience`: `all`, `yes` or `no`), or one test number (`testPhone`) |

Rules the API enforces:

- One RSVP per phone number. Phones are stored as 10 digits, so `(301) 555-1234` and `301-555-1234` count as duplicates (409).
- "Not attending" always saves 0 guests; "attending" needs 1–20.
- Admin sessions are httpOnly cookies, stored hashed in the database, valid for 7 days.

## Text Messages (Twilio)

When the `TWILIO_*` settings are present (see [.env.example](.env.example)):

- Every new RSVP, including ones added from the dashboard, gets a confirmation text. Texting is best-effort: if it fails, the RSVP is still saved and the error is logged.
- Admins can text guests from **Send Text** on the dashboard: everyone, attending guests only, or guests who can't attend. Send a test to your own phone first.
- Guests who reply STOP are opted out by Twilio and won't get further texts; a blast lists them as failed.
- "Sent" means Twilio accepted the text. Carrier delivery problems only show in the Twilio Console's message logs.

US carriers block business texts from numbers without A2P 10DLC (or toll-free) registration, so the sending number must be registered in Twilio.

## Deploy (Vercel)

1. Import the repo in Vercel (framework: Vite).
2. In **Project Settings → Environment Variables**, add `DATABASE_URL` (Neon pooled connection string). Vercel's Neon integration under the Storage tab can set this for you. For texting, also add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_MESSAGING_SERVICE_SID` or `TWILIO_FROM_NUMBER`.
3. Deploy. `vercel.json` routes `/api/*` to the API function and everything else to the React app.

Run `npm run db:push` and `npm run create-admin` against the production database once before launch.
