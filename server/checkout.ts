import type { MonetaryDonation } from "@shared/schema";

type CheckoutRequest = Pick<MonetaryDonation, "ngoProfileId" | "amount"> &
  Partial<Pick<MonetaryDonation, "message" | "isAnonymous">>;

/**
 * The unpaid donation whose checkout page can be opened again for `request`.
 * Everything the donor chose has to match: the message and the wish to stay
 * anonymous are stored with the donation and cannot be changed afterwards.
 */
export function findReusableDonation(
  pending: MonetaryDonation[],
  request: CheckoutRequest,
  createdAfter: Date,
): MonetaryDonation | undefined {
  return pending.find((d) =>
    d.ngoProfileId === request.ngoProfileId &&
    d.amount === request.amount &&
    !!d.isAnonymous === !!request.isAnonymous &&
    (d.message || "") === (request.message || "") &&
    !!d.stripeCheckoutSessionId &&
    !!d.createdAt && d.createdAt > createdAfter
  );
}
