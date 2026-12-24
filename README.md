# SurplusFlow

A surplus redistribution platform that connects **donors**, **NGOs** and **delivery agents**. Every item can be followed from listing to distribution, with photo proof at each handover, while donors and beneficiaries keep their privacy.

- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Tests](#tests)
- [Project structure](#project-structure)
- [API](#api)
- [Security and privacy](#security-and-privacy)
- [Deployment](#deployment)

## How it works

```mermaid
flowchart LR
    A[Listed] -->|NGO accepts and<br/>assigns a volunteer| B[Assigned]
    B -->|pickup photo| C[Collected]
    C -->|delivery photo| D[Delivered]
    D -->|NGO confirms receipt| E[In warehouse]
    E -->|distribution event| F[Distributed]
    A -->|availability ends| X[Expired]
```

| Role | What they do |
|------|--------------|
| **Donor** | Lists surplus items, follows them to distribution, asks to see the receiving NGO's details, donates money |
| **NGO** | Accepts items, invites and approves volunteers, confirms deliveries, runs distribution events, receives money through Stripe |
| **Delivery agent** | Joins an NGO with an invite code, collects and delivers assigned items, uploads photo proof |

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18, Vite, Tailwind CSS, shadcn/ui, TanStack Query, wouter |
| Backend | Node.js, Express, TypeScript, Zod |
| Database | PostgreSQL with Drizzle ORM (Cloud SQL in production) |
| Photos | Google Cloud Storage with signed URLs |
| Sign-in | Email and password, Google (Firebase), Replit Auth |
| Payments | Stripe Checkout and Stripe Connect |

## Quick start

You need **Node.js 20.12 or newer** and **PostgreSQL**. Nothing else is required to run the app on your computer.

```bash
git clone https://github.com/Sarbananda2/resource_surplus.git
cd resource_surplus
npm install

cp .env.example .env     # then set DATABASE_URL
npm run db:push          # create the tables
npm run db:seed          # optional: create test accounts
npm run dev
```

Open <http://localhost:5000>.

No database yet? With Docker, this one matches `.env.example`:

```bash
docker run -d --name surplusflow-db -p 5432:5432 \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=surplusflow postgres:15
```

### Test accounts

`npm run db:seed` creates these accounts. The agent already belongs to the NGO, so you can try the whole flow. The command refuses to run in production.

| Role | Email | Password |
|------|-------|----------|
| Donor | `donor@test.com` | `password123` |
| NGO | `ngo@test.com` | `password123` |
| Delivery agent | `agent@test.com` | `password123` |

Pickup, delivery and event completion need photo uploads, so configure Google Cloud Storage to go beyond the "Assigned" step.

## Configuration

Settings are read from environment variables, or from a `.env` file in the project folder. Variables that are already set win over the file. See [.env.example](.env.example) for a template.

Several settings come in pairs: the `_DEV` name is used in development, and the plain name in production.

### Core

| Variable | Needed | Description |
|----------|--------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `CLOUD_SQL_DATABASE_URL` / `CLOUD_SQL_DATABASE_URL_DEV` | No | Used instead of `DATABASE_URL` when set |
| `SESSION_SECRET` | In production | Signs login cookies. Create one with `openssl rand -hex 32` |
| `APP_URL` | In production, except on Replit | Public address, for example `https://surplus.example.org`. Stripe sends people back to it |
| `PORT` | No | Default `5000` |

### Optional features

A feature stays off until its variables are set.

| Feature | Variables |
|---------|-----------|
| **Photos** | `GCS_SERVICE_ACCOUNT_KEY` / `_DEV` (JSON). Bucket: `STORAGE_BUCKET_NAME` / `_DEV`, default `surplusflow-prod-storage` / `surplusflow-dev-storage` |
| **Google sign-in** | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` and `FIREBASE_SERVICE_ACCOUNT_KEY` (JSON), each also as `_DEV` |
| **Money donations** | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` |
| **"Use my area"** | `GOOGLE_MAPS_API_KEY` with the Geocoding API enabled |
| **Replit sign-in** | `REPL_ID` (set by Replit) |
| **Test accounts on the sign-in page** | `VITE_SHOW_DEMO_ACCOUNTS=true` shows them outside development, for a demo site |

Variables that start with `VITE_` are built into the client: set them **before** `npm run build`, and never put a secret in one.

**Photos.** The browser uploads straight to the bucket, so the bucket's CORS settings must allow `PUT` requests with a `Content-Type` header from your site.

**Stripe.** Add a webhook for `https://<your site>/api/stripe/webhook` with the events `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded` and `checkout.session.async_payment_failed`. On your computer, use the Stripe CLI:

```bash
stripe listen --forward-to localhost:5000/api/stripe/webhook
```

## Scripts

| Command | What it does |
|---------|--------------|
| `npm run dev` | Starts the server and client with live reload |
| `npm run build` | Builds the client and server into `dist/` |
| `npm start` | Runs the build in production mode |
| `npm run check` | Checks types |
| `npm test` | Runs the tests |
| `npm run db:push` | Applies `shared/schema.ts` to the database |
| `npm run db:seed` | Creates the test accounts |

`db:push` and `db:seed` use `DATABASE_URL` or the `_DEV` database. `db:push` never picks `CLOUD_SQL_DATABASE_URL` by itself: to update production, pass that address as `DATABASE_URL` on purpose.

## Tests

The API tests run the real server against a real PostgreSQL database and cover the donation flow, permissions, privacy, invites and payment webhooks. Give them their own throwaway database, because they leave data behind:

```bash
createdb surplusflow_test
DATABASE_URL=postgres://postgres:postgres@localhost:5432/surplusflow_test npm run db:push
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/surplusflow_test npm test
```

In PowerShell, set the variables first: `$env:TEST_DATABASE_URL = "postgres://..."`. Without `TEST_DATABASE_URL`, only the unit tests run.

## Project structure

```
client/                  React app
  src/pages/               One file per page, loaded on demand
  src/components/          Shared components, shadcn/ui in ui/
  src/hooks/, src/lib/     Sign-in, uploads, API client
server/
  index.ts                 Starts the server
  app.ts                   Builds the Express app, also used by the tests
  routes.ts                API routes: permissions and validation
  storage.ts               Database access: all status changes happen here
  webhookHandlers.ts       Stripe webhooks
  env.ts                   Loads .env
  replit_integrations/     Sign-in and photo storage
shared/                  Database schema, types and labels used by both sides
tests/                   Unit and API tests
script/build.ts          Production build
docs/                    Feature notes and the GCP migration runbook
```

More background: [ARCHITECTURE.md](ARCHITECTURE.md), [PROCESS_FLOWS.md](PROCESS_FLOWS.md), [GOOGLE_TECHNOLOGIES.md](GOOGLE_TECHNOLOGIES.md) and [design_guidelines.md](design_guidelines.md).

## API

All routes exchange JSON and need a login cookie unless marked *public*. Errors look like `{ "error": "..." }`; the sign-in routes use `message`.

<details>
<summary><b>Accounts and profiles</b></summary>

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/auth/register` | Create an account (*public*) |
| POST | `/api/auth/login` | Sign in (*public*) |
| POST | `/api/auth/logout` | Sign out |
| GET | `/api/auth/user` | Current user |
| GET | `/api/auth/providers` | Optional sign-in methods (*public*) |
| POST | `/api/firebase/session` | Sign in with a Firebase token (*public*) |
| GET, POST, PATCH | `/api/profile` | Read, create or update the profile and role |
| GET | `/api/profile/stats` | Figures for the profile page |
| POST | `/api/ngo/onboard`, `/api/delivery/onboard` | Finish the first setup |
| PATCH | `/api/ngo/profile`, `/api/delivery-agent/profile` | Update role details |

</details>

<details>
<summary><b>Donors</b></summary>

| Method | Path | Description |
|--------|------|-------------|
| GET, POST | `/api/donations` | List own donations, or add one |
| GET | `/api/donor/donations/:id/details` | Timeline, proof and impact |
| POST | `/api/donor/donations/:id/ngo-request` | Ask to see the NGO's details |
| GET | `/api/monetary-donations/ngos` | NGOs that can receive money |
| POST | `/api/monetary-donations/checkout` | Start a Stripe payment |
| GET | `/api/monetary-donations/my-donations`, `/summary` | Payment history and total |
| POST | `/api/monetary-donations/:id/cancel`, `/verify-pending` | Cancel or re-check a payment |

</details>

<details>
<summary><b>NGOs</b></summary>

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/ngo/available-donations` | Items that can be accepted |
| GET | `/api/ngo/donations/:filter` | `accepted`, `warehouse` or `distributed` |
| GET | `/api/ngo/donations/:id/details` | One donation |
| POST | `/api/ngo/donations/:id/accept` | Accept and assign a volunteer |
| POST | `/api/ngo/donations/:id/confirm-receipt` | Confirm a delivery |
| GET | `/api/ngo/tasks` | Delivery tasks |
| POST | `/api/ngo/tasks/:id/assign` | Assign a volunteer |
| GET, POST | `/api/ngo/distribution-events` | List or schedule events |
| POST | `/api/ngo/distribution-events/:id/complete` | Complete an event with photos and items |
| GET | `/api/ngo/consent-requests` | Open requests from donors |
| POST | `/api/ngo/consent-requests/:id/decision` | Approve or decline |
| GET, POST | `/api/ngo/invite-links` | List or create invite links |
| PATCH | `/api/ngo/invite-links/:id` | Turn a link on or off |
| GET | `/api/ngo/volunteers`, `/api/ngo/volunteers/available` | Volunteers |
| POST | `/api/ngo/volunteers/:id/approve`, `/reject` | Review a volunteer |
| DELETE | `/api/ngo/volunteers/:id` | Remove a volunteer |
| GET | `/api/ngo/monetary-donations` | Money received |
| GET | `/api/ngo/stripe-connect/status` | Payout status |
| POST | `/api/ngo/stripe-connect/onboard`, `/refresh-link` | Set up payouts |

</details>

<details>
<summary><b>Delivery agents</b></summary>

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/invite/:code` | Check an invite code (*public*) |
| POST | `/api/delivery-agent/register-with-invite` | Join an NGO as a new agent |
| PATCH | `/api/delivery-agent/join-ngo` | Join an NGO as an existing agent |
| POST | `/api/delivery-agent/leave-ngo` | Leave the NGO |
| GET | `/api/delivery/tasks/:filter` | `mine` or `completed` |
| GET | `/api/delivery/tasks/:id/details` | One task |
| POST | `/api/delivery/tasks/:id/proof` | Submit a pickup or delivery photo |

</details>

<details>
<summary><b>Photos, locations and payments</b></summary>

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/uploads/request-url` | Signed upload URL (images up to 10 MB) |
| GET | `/api/objects/signed-url?path=` | Signed download URL |
| GET | `/api/location/suggest`, `/api/location/validate` | Known areas (*public*) |
| POST | `/api/location/reverse-geocode` | Area name for coordinates |
| POST | `/api/stripe/webhook` | Stripe events, signature checked (*public*) |

</details>

## Security and privacy

- **Locations** are stored as areas, never as exact addresses.
- **Donors** are not identified to the NGO that receives their items, and only see the NGO's details once it agrees. Money donations can be anonymous.
- **Beneficiaries** are only counted, never recorded individually. Event photos should not show recognizable faces.
- **Payments** are only marked as paid by a signed Stripe webhook or a direct check with Stripe.
- **Status changes** are atomic, so two NGOs cannot accept the same item and a single-use invite works once.
- **Passwords** are hashed with scrypt. Sign-in and registration are rate limited per IP address, counted separately by each server instance.
- **Email addresses** are not verified for email and password accounts, because no email service is connected.

Please report a vulnerability to the maintainers privately instead of opening a public issue.

## Deployment

```bash
npm ci
npm run build      # with the production VITE_ variables set
npm start          # with the production variables set
```

- Set `SESSION_SECRET` and, outside Replit, `APP_URL`.
- Serve the app over HTTPS behind a proxy that sets `X-Forwarded-Proto`. Login cookies are only sent over HTTPS in production.
- Apply schema changes with `db:push` before starting the new version.
- Keep the database closed to the public internet, or limit it to known addresses.

| Service | Development | Production |
|---------|-------------|------------|
| Google Cloud project | `surplusflow-dev-483615` | `surplusflow-prod-483615` |
| Cloud SQL | `surplusflow-dev-db` | `surplusflow-prod-db` |
| Cloud Storage | `surplusflow-dev-storage` | `surplusflow-prod-storage` |

## License

MIT
