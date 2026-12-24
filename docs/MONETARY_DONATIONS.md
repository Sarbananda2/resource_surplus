# Money Donations

Donors can give money to an NGO. They pay on Stripe's own checkout page, and the money goes straight to the NGO if it has connected a Stripe account.

To set up the keys and the webhook, see [Money donations: Stripe](../README.md#money-donations-stripe) in the README. Without the keys, the feature is off.

## Where the code is

| Part | File |
|------|------|
| Routes | [server/routes.ts](../server/routes.ts) |
| Webhook events | [server/webhookHandlers.ts](../server/webhookHandlers.ts) |
| Stripe client and keys | [server/stripeClient.ts](../server/stripeClient.ts) |
| Status changes | [server/storage.ts](../server/storage.ts): `completeMonetaryDonation`, `closePendingMonetaryDonation` |
| Donation form and history | [client/src/components/monetary-donation-form.tsx](../client/src/components/monetary-donation-form.tsx) |
| NGO's **Funds** tab | [client/src/components/ngo-monetary-donations.tsx](../client/src/components/ngo-monetary-donations.tsx) |

## Payment flow

1. The donor picks an NGO and an amount, and can add a message or stay anonymous.
2. The server saves the donation as `pending`, then creates a Stripe checkout session.
3. The donor pays on Stripe's page.
4. The result arrives in one or more of these ways:

| What happens | Status |
|--------------|--------|
| Stripe's webhook reports a paid session | `completed` |
| The donor comes back after paying, and the app asks Stripe directly (`verify-pending`) | `completed`, if Stripe confirms the payment |
| The donor goes back without paying | `failed`, and the checkout page is closed so that it can no longer be paid |
| The donor abandons the page | `expired`, after about 31 minutes |
| A delayed payment fails | `failed` |

## Statuses

```mermaid
stateDiagram-v2
    [*] --> pending: checkout started
    pending --> completed: paid
    pending --> failed: cancelled or payment failed
    pending --> expired: not paid in time
    failed --> completed: a late payment still counts
    expired --> completed: a late payment still counts
```

A confirmed payment always wins, whatever state the donation was left in. In the other direction, a donation can only become `failed` or `expired` while it is still `pending`.

The database also has a `refunded` status, but nothing sets it. A refund made in Stripe does not show up in SurplusFlow.

## Where the money goes

| The NGO's Stripe account | The money |
|--------------------------|-----------|
| Connected, with payouts enabled | Is transferred to the NGO's account (a *destination charge*). SurplusFlow takes no fee |
| Not connected, or setup not finished | **Stays in the platform's own Stripe account.** The people running the site have to pass it on by hand |

Donors can choose any NGO, whether or not it has connected an account.

### Connecting an account

In **Funds**, the NGO clicks **Connect Bank Account** and fills in its details on Stripe's site. This creates a Stripe Connect *Express* account for a non-profit in India. If the NGO stops halfway, **Complete Setup** opens a new link.

These fields of `ngo_profiles` hold the result. They are refreshed from Stripe each time the **Funds** tab asks for the status:

| Field | Meaning |
|-------|---------|
| `stripeAccountId` | The connected account |
| `stripeOnboardingComplete` | The NGO has submitted its details |
| `stripeChargesEnabled` | The account can take payments |
| `stripePayoutsEnabled` | The account can receive payouts. Donations are only transferred when this is true |

## Avoiding double payments

1. **Reusing the checkout page.** If the donor starts the same donation again (same NGO, amount, message and anonymity) within 30 minutes, they return to the page that is still open. If anything differs, a new donation is created, so that a changed message or a wish to stay anonymous is never lost.
2. **Idempotency key.** Each session is created with a key made from the donation's ID, so that a repeated request to Stripe cannot create a second session for that donation.

Two requests sent at exactly the same moment can still create two donations and two checkout pages. The donor is only charged for the pages they actually pay.

If creating the session fails, the saved donation is deleted.

## Webhook

`POST /api/stripe/webhook` handles these events:

| Event | Effect |
|-------|--------|
| `checkout.session.completed` | `completed` if it is paid, otherwise no change |
| `checkout.session.async_payment_succeeded` | `completed` |
| `checkout.session.async_payment_failed` | `failed` |
| `checkout.session.expired` | `expired` |

The signature is always checked:

- **With your own Stripe keys** (`STRIPE_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY`), against `STRIPE_WEBHOOK_SECRET`. You create the webhook yourself in Stripe.
- **With Replit's Stripe connection**, by `stripe-replit-sync`, which also creates the webhook.

The route is registered before `express.json()`, because the signature check needs the unchanged request body.

## API

Amounts are in paise: `10000` is ₹100.00. All routes need a signed-in user.

### `POST /api/monetary-donations/checkout`

Donors only. The amount must be between `100` (₹1) and `99999999`, and the message at most 500 characters.

```json
{
  "ngoProfileId": "uuid",
  "amount": 10000,
  "message": "optional",
  "isAnonymous": false
}
```

```json
{ "checkoutUrl": "https://checkout.stripe.com/...", "donationId": "uuid" }
```

### Other donor routes

| Route | Returns |
|-------|---------|
| `GET /api/monetary-donations/ngos` | NGOs to choose from: `id`, `organizationName`, `description`, `warehouseArea` |
| `GET /api/monetary-donations/my-donations` | The donor's donations, newest first, each with `ngoName` |
| `GET /api/monetary-donations/summary` | `{ "totalDonated": 50000, "completedCount": 5 }`, completed donations only |
| `POST /api/monetary-donations/:id/cancel` | `{ "ok": true }`. Only changes a donation that is still `pending` |
| `POST /api/monetary-donations/verify-pending` | Checks **all** of the donor's pending donations with Stripe: `{ "verified": 2, "updated": 1 }`. `verified` is how many were checked, `updated` how many turned out to be paid |

### NGO routes

| Route | Returns |
|-------|---------|
| `GET /api/ngo/monetary-donations` | `{ "donations": [...], "totalReceived": 50000 }`, each donation with `donorName` |
| `GET /api/ngo/stripe-connect/status` | `connected`, `chargesEnabled`, `payoutsEnabled`, `onboardingComplete`, `pendingBalance`, `accountId` |
| `POST /api/ngo/stripe-connect/onboard` | `{ "url": "..." }`, creating the account if needed |
| `POST /api/ngo/stripe-connect/refresh-link` | `{ "url": "..." }`, for an account that already exists |

Despite its name, `pendingBalance` is the total of all completed donations. It is not the balance in Stripe.

## Privacy and security

- Donors only see and change their own donations.
- For an anonymous donation, the NGO sees "Anonymous Donor". The donor's ID and the Stripe IDs are left out of the response.
- Otherwise the NGO sees the donor's name, and always the message.
- Card details never reach SurplusFlow.

## Testing

`npm test` with a test database checks that only correctly signed webhooks complete a donation, that a paid donation cannot expire afterwards, that anonymous donors stay hidden, and that invalid amounts are refused. It uses signed test messages, not Stripe itself.

To try a payment by hand:

1. Set Stripe **test** keys, and run `stripe listen --forward-to localhost:5000/api/stripe/webhook`.
2. Sign in as `donor@test.com` / `password123` (created by `npm run db:seed`, for development only).
3. Pay with the card `4242 4242 4242 4242`, any future date and any CVC.

## Not built yet

- Refunds from within the app, and showing refunds made in Stripe
- Repeating donations
- Currencies other than INR
- A platform fee
- Email receipts
