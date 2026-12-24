# SurplusFlow

A surplus redistribution platform that connects **donors**, **NGOs** and **delivery agents**. Every item can be followed from listing to distribution, with photo proof at each handover, while donors and beneficiaries keep their privacy. Donors can also give money to an NGO through Stripe.

![SurplusFlow home page](.github/screenshots/landing.png)

**Understand it:** [How it works](#how-it-works) · [Using the app](#using-the-app) · [Statuses](#statuses) · [Security and privacy](#security-and-privacy)

**Run it:** [Quick start](#quick-start) · [Configuration](#configuration) · [Setting up each service](#setting-up-each-service) · [Deployment](#deployment) · [Troubleshooting](#troubleshooting)

**Work on it:** [Tech stack](#tech-stack) · [Project structure](#project-structure) · [Database](#database) · [Scripts](#scripts) · [Tests](#tests) · [API](#api) · [Contributing](#contributing)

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
| **NGO** | Accepts items, invites and approves volunteers, confirms deliveries, runs distribution events, receives money |
| **Delivery agent** | Joins an NGO with an invite code, collects and delivers assigned items, uploads photo proof |

## Using the app

Everyone signs up on the same page and then picks a role. A person keeps that role: there is no screen for changing it later. Dashboards refresh by themselves every 30 seconds.

### Donors

![Donor dashboard](.github/screenshots/donor-dashboard.png)

1. **List an item.** Choose a category, quantity, condition, area, and the dates between which it can be collected.
2. **Follow it.** Open the item to see its timeline: where it is now, when it moved, and the pickup, delivery and event photos.
3. **Ask who received it.** Once an NGO has accepted the item, you can ask to see its details. The NGO has 7 days to approve or decline.
4. **Give money.** Pick an NGO, an amount in rupees (₹1 or more) and, if you like, a message. You pay on Stripe's page, and can stay anonymous.

![An item's timeline](.github/screenshots/donation-timeline.png)

### NGOs

![NGO dashboard](.github/screenshots/ngo-dashboard.png)

1. **Build a team first.** An item can only be accepted together with an approved volunteer who will collect it. In **Team**, create an invite link, send it to your volunteers, then approve the people who apply.
2. **Accept an item** in **Available**: choose the volunteer who will collect it. If two NGOs accept the same item at once, only one gets it.
3. **Follow the delivery** in **Accepted** and **Tasks**. In **Tasks** you can give a delivery to another volunteer, for example when someone drops out.
4. **Confirm receipt** when the item arrives, as received, partially usable or unusable. It then moves to **Warehouse**. Unusable items stay listed there but cannot be distributed.
5. **Distribute.** Schedule an event in **Events**. Afterwards, complete it with 1 to 3 photos, the number of people helped, and the items you gave out. Only the items you pick become *Distributed*.
6. **Answer donors** who ask for your details in **Requests**.
7. **Receive money** in **Funds**: connect a Stripe account there to be paid directly.

### Delivery agents

![Delivery agent dashboard](.github/screenshots/agent-dashboard.png)

1. **Join an NGO.** Open the invite link or enter its code, then say where you work, how you travel and how much you can carry.
2. **Wait for approval.** If the NGO declines, you see its feedback.
3. **Collect.** Your NGO assigns the tasks; agents cannot claim them. Take a photo at pickup.
4. **Deliver.** Take another photo at the warehouse. The NGO then confirms receipt.

You can leave an NGO once you have delivered everything you collected. Tasks you have not started go back to the NGO.

## Statuses

**Items**

| Status | Meaning | What happens next |
|--------|---------|-------------------|
| `listed` | Waiting for an NGO | An NGO accepts it, or it expires |
| `assigned` | Accepted, with a volunteer | The agent uploads a pickup photo |
| `collected` | On the way | The agent uploads a delivery photo |
| `delivered` | At the warehouse, not yet checked | The NGO confirms receipt |
| `in_warehouse` | Checked in | The NGO picks it when completing an event |
| `distributed` | Given out | Finished |
| `expired` | Nobody accepted it in time | Finished |

**Everything else**

| What | Statuses |
|------|----------|
| Delivery task | `pending` (needs a volunteer), `accepted`, `in_progress`, `completed` |
| Distribution event | `scheduled`, `completed` |
| Volunteer application | `pending`, `approved`, `rejected` |
| Request for NGO details | `pending`, `approved`, `denied`, `expired` |
| Money donation | `pending`, `completed`, `failed`, `expired` |

The database also knows `cancelled` tasks and `refunded` donations, but nothing in the app sets them yet. A refund made in Stripe therefore does not show up in SurplusFlow.

## Quick start

You need **Node.js 20.12 or newer** and **PostgreSQL** (production uses version 15). Nothing else is required to run the app on your computer.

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

`npm run db:seed` creates these accounts. The agent already belongs to the NGO, so you can try the whole flow.

| Role | Email | Password |
|------|-------|----------|
| Donor | `donor@test.com` | `password123` |
| NGO | `ngo@test.com` | `password123` |
| Delivery agent | `agent@test.com` | `password123` |

Everyone can read these passwords here, so the command refuses to run in production, and a production server refuses to sign these accounts in. For a public demo site, `VITE_SHOW_DEMO_ACCOUNTS=true` allows them again.

### What works without any keys

| Works | Needs a service |
|-------|-----------------|
| Email sign-in, listing and accepting items, inviting and approving volunteers, requests, scheduling events | Pickup, delivery and event photos (Google Cloud Storage), so items stop at *Assigned* without it |
| | Money donations (Stripe), Google sign-in (Firebase), "use my location" (Google Maps) |

## Configuration

Settings are read from environment variables, or from a `.env` file in the project folder. Variables that are already set win over the file. See [.env.example](.env.example) for a template.

Several settings come in pairs: the `_DEV` name is used in development, and the plain name in production.

### Core

| Variable | Needed | Description |
|----------|--------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `CLOUD_SQL_DATABASE_URL` / `CLOUD_SQL_DATABASE_URL_DEV` | No | The app uses this instead of `DATABASE_URL` when set |
| `SESSION_SECRET` | In production | Signs login cookies. Create one with `openssl rand -hex 32` |
| `APP_URL` | In production, except on Replit | Public address, for example `https://surplus.example.org`. Stripe sends people back to it |
| `PORT` | No | Default `5000` |

### Optional features

A feature stays off until its variables are set.

| Feature | Variables |
|---------|-----------|
| **Photos** | `GCS_SERVICE_ACCOUNT_KEY` / `_DEV` (JSON). Bucket: `STORAGE_BUCKET_NAME` / `_DEV`, default `surplusflow-prod-storage` / `surplusflow-dev-storage` |
| **Google sign-in** | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT_KEY` (JSON), each also as `_DEV` |
| **Money donations** | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` |
| **"Use my location"** | `GOOGLE_MAPS_API_KEY` |
| **Replit sign-in** | `REPL_ID` (set by Replit) |
| **Test accounts in production** | `VITE_SHOW_DEMO_ACCOUNTS=true` shows them on the sign-in page and lets them sign in. Set it for both the build and the server, and only on a demo site |

Variables that start with `VITE_` are built into the client: set them **before** `npm run build`, and never put a secret in one.

## Setting up each service

### Photos: Google Cloud Storage

1. In the [Google Cloud console](https://console.cloud.google.com), create a bucket. Keep public access off: the app makes temporary links.
2. Create a service account and give it the *Storage Object Admin* role on that bucket.
3. Create a JSON key for it, and put the JSON on one line in `GCS_SERVICE_ACCOUNT_KEY` (or `_DEV`). Set the bucket name too if it is not the default.
4. Browsers upload straight to the bucket, so allow your site in its CORS settings. Save this as `cors.json`, with your own addresses:

   ```json
   [
     {
       "origin": ["https://surplus.example.org", "http://localhost:5000"],
       "method": ["PUT"],
       "responseHeader": ["Content-Type"],
       "maxAgeSeconds": 3600
     }
   ]
   ```

   ```bash
   gcloud storage buckets update gs://YOUR_BUCKET --cors-file=cors.json
   ```

### Google sign-in: Firebase

1. In the [Firebase console](https://console.firebase.google.com), create a project and turn on **Google** under Authentication → Sign-in method.
2. Add a web app, and copy its `apiKey`, `authDomain` and `projectId` to the matching `VITE_FIREBASE_` variables.
3. Under Project settings → Service accounts, create a private key, and put the JSON on one line in `FIREBASE_SERVICE_ACCOUNT_KEY`.
4. Add your site under Authentication → Settings → Authorized domains.

### Money donations: Stripe

1. Copy the secret and publishable keys from the [Stripe dashboard](https://dashboard.stripe.com). Use test keys until you go live.
2. Turn on **Connect**, so that NGOs can link their own accounts.
3. Add a webhook for `https://<your site>/api/stripe/webhook` with the events below, and copy its signing secret to `STRIPE_WEBHOOK_SECRET`.
   - `checkout.session.completed`
   - `checkout.session.expired`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`

On your computer, use the Stripe CLI instead of step 3. It prints a signing secret to use:

```bash
stripe listen --forward-to localhost:5000/api/stripe/webhook
```

> **Where the money goes.** If the NGO has connected a Stripe account that can receive payouts, the donation is passed on to it, with no platform fee. **If not, the donation stays in the platform's own Stripe account**, and whoever runs the site has to pass it on by hand.

### "Use my location": Google Maps

Enable the **Geocoding API** in the Google Cloud console, create an API key limited to that API, and set `GOOGLE_MAPS_API_KEY`. Only the server uses the key. Without it, people type their area instead.

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18, Vite, Tailwind CSS, shadcn/ui, TanStack Query, wouter |
| Backend | Node.js, Express, TypeScript, Zod |
| Database | PostgreSQL with Drizzle ORM (Cloud SQL in production) |
| Photos | Google Cloud Storage with signed URLs |
| Sign-in | Email and password, Google (Firebase), Replit Auth |
| Payments | Stripe Checkout and Stripe Connect |

One Express server provides both the API and the built client. Photos do not pass through it: the browser sends them straight to the bucket.

```mermaid
flowchart LR
    B[Browser<br/>React] -->|API, login cookie| S[Express server]
    S --> P[(PostgreSQL)]
    S -->|signs links| G[Cloud Storage]
    B -->|uploads and views photos| G
    B -->|pays| T[Stripe]
    T -->|webhook| S
```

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

Feature guides: [volunteer teams](docs/TEAM_MANAGEMENT.md), [money donations](docs/MONETARY_DONATIONS.md) and the [Google Cloud migration](docs/gcp-migration-runbook.md).

More background: [ARCHITECTURE.md](ARCHITECTURE.md), [PROCESS_FLOWS.md](PROCESS_FLOWS.md), [GOOGLE_TECHNOLOGIES.md](GOOGLE_TECHNOLOGIES.md) and [design_guidelines.md](design_guidelines.md).

## Database

The schema is in [shared/schema.ts](shared/schema.ts) and [shared/models/auth.ts](shared/models/auth.ts).

| Table | Holds |
|-------|-------|
| `users` | Sign-in details |
| `sessions` | Who is signed in |
| `user_profiles` | Role, name, phone and area of each user |
| `ngo_profiles` | Organization, warehouse and Stripe account |
| `delivery_agent_profiles` | Transport, capacity, NGO and approval |
| `donations` | Donated items and their status |
| `delivery_tasks` | Who collects which item, with both photos |
| `distribution_events` | Events, photos and number of people helped |
| `ngo_invite_links` | Invite codes for volunteers |
| `ngo_consent_requests` | Donors asking to see an NGO's details |
| `monetary_donations` | Money donations, in paise (100 paise = ₹1) |
| `areas` | Area names suggested while typing |

To change the schema, edit those files and run `npm run db:push`. The server also applies a few small, repeatable updates for older databases when it starts ([server/migrations.ts](server/migrations.ts)); they do not replace `db:push`.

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
| POST | `/api/ngo/tasks/:id/assign` | Assign or change the volunteer |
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

- **Donor locations** are stored as areas, never as exact addresses.
- **Volunteers** are shown to donors by display name only, in the details of the item they carry.
- **Donors** are not identified to the NGO that receives their items, and only see the NGO's details once it agrees. Money donations can be anonymous.
- **Beneficiaries** are only counted, never recorded individually. Event photos should not show recognizable faces.
- **Photos** are opened through links that stop working after an hour, given only to signed-in users.
- **Payments** are only marked as paid by a signed Stripe webhook or a direct check with Stripe.
- **Status changes** are atomic, so two NGOs cannot accept the same item and a single-use invite works once.
- **Passwords** are hashed with scrypt.
- **Email addresses** are not verified for email and password accounts, because no email service is connected. For the same reason, there is no "forgot password".

| Limit | Value |
|-------|-------|
| Password length | 8 to 128 characters |
| Stay signed in | 1 week |
| Sign-in attempts | 30 per 15 minutes |
| Registrations | 20 per hour |
| Location lookups | 20 per minute |
| Photo size | 10 MB; JPEG, PNG, WebP, GIF, HEIC, HEIF or AVIF |
| Upload link | Valid for 15 minutes |

Attempts are counted per IP address, and separately by each server instance.

Please report a vulnerability to the maintainers privately instead of opening a public issue.

## Deployment

The app is one Node.js process and runs anywhere that Node.js does.

```bash
npm ci
npm run build      # with the production VITE_ variables set
npm start          # with the production variables set
```

Before the first release:

- [ ] Set `SESSION_SECRET` and, outside Replit, `APP_URL`.
- [ ] Close the database to the public internet, or limit it to known addresses, and give it a strong password.
- [ ] Create the tables: `DATABASE_URL=<production address> npm run db:push`.
- [ ] Serve the app over HTTPS, behind a proxy that sets `X-Forwarded-Proto`. Login cookies are only sent over HTTPS in production.
- [ ] Set the bucket's CORS settings, Firebase's authorized domain and the Stripe webhook to the real address.
- [ ] Leave `VITE_SHOW_DEMO_ACCOUNTS` unset.
- [ ] Try one full donation, with photos, and one small payment.

For later releases, back up the database, run `db:push` if the schema changed, then start the new version. Read what `db:push` is about to do: removing a column deletes its data.

The Google Cloud resources of this project:

| Service | Development | Production |
|---------|-------------|------------|
| Project | `surplusflow-dev-483615` | `surplusflow-prod-483615` |
| Cloud SQL | `surplusflow-dev-db` | `surplusflow-prod-db` |
| Cloud Storage | `surplusflow-dev-storage` | `surplusflow-prod-storage` |

## Troubleshooting

| Problem | Likely cause |
|---------|--------------|
| `DATABASE_URL must be set` | There is no `.env` file in the project folder, or it has no database address |
| `relation "..." does not exist` | The tables are missing: run `npm run db:push`. If you set both `DATABASE_URL` and `CLOUD_SQL_DATABASE_URL_DEV`, note that `db:push` uses the first and the app the second |
| `SESSION_SECRET must be set in production` | `npm start` runs in production mode. Set the variable, or use `npm run dev` |
| Signing in seems to work, but you are signed out again | In production the login cookie needs HTTPS and a proxy that sets `X-Forwarded-Proto` |
| Everyone is signed out after a restart | `SESSION_SECRET` is not set, so each start uses a new one |
| Test accounts cannot sign in | They are blocked in production; see [Test accounts](#test-accounts) |
| `Failed to generate upload URL` | The storage key is missing or is not valid JSON on one line |
| The upload starts, then fails in the browser | The bucket's CORS settings do not list your site's exact address |
| No Google button on the sign-in page | A Firebase variable is missing, or the `VITE_` ones were set after the build |
| Payments stay `pending` | The webhook is not reaching the server, or `STRIPE_WEBHOOK_SECRET` belongs to another webhook |
| An NGO cannot accept an item | It has no approved volunteer yet |

## Contributing

1. Create a branch, and keep each change small.
2. Put permission and input checks in `server/routes.ts`, and status changes in `server/storage.ts` as a single conditional update or transaction. Never read a status and then write it separately.
3. Run `npm run check` and `npm test` with a test database, and add a test for what you changed.
4. Run `npm run build` if the app changed: `dist/` is kept in Git.
5. Ask before adding a dependency or making a large structural change.

## License

MIT
