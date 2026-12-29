import type {
  ConnectAdapter,
  ConnectedAccount,
  PaymentDestination,
} from "@vitnode/api/lib/payments/provider";
import type Stripe from "stripe";

import { PaymentProviderError } from "@vitnode/api/lib/payments/errors";

const account = (result: Stripe.Account): ConnectedAccount => ({
  accountId: result.id,
  chargesEnabled: result.charges_enabled,
  detailsSubmitted: result.details_submitted,
  payoutsEnabled: result.payouts_enabled,
  transfersActive: result.capabilities?.transfers === "active",
});

/** Only the server can create the account or choose the destination of its onboarding link. */
export const connectAdapter = (
  client: () => Promise<Stripe>,
): ConnectAdapter => ({
  create: async key => {
    const stripe = await client();
    return account(
      await stripe.accounts.create(
        {
          controller: {
            fees: { payer: "application" },
            losses: { payments: "application" },
            requirement_collection: "stripe",
            stripe_dashboard: { type: "express" },
          },
          capabilities: {
            card_payments: { requested: true },
            transfers: { requested: true },
          },
        },
        { idempotencyKey: "vitnode-connect:" + key },
      ),
    );
  },
  retrieve: async id => account(await (await client()).accounts.retrieve(id)),
  onboarding: async ({ accountId, returnUrl, refreshUrl }) => {
    const stripe = await client();
    const link = await stripe.accountLinks.create({
      type: "account_onboarding",
      account: accountId,
      return_url: returnUrl,
      refresh_url: refreshUrl,
    });
    return link.url;
  },
});

const ACCOUNT = "vitnode_account";
const FEE = "vitnode_fee";

const rejected = () =>
  new PaymentProviderError({
    code: "invalid_destination",
    kind: "rejected",
    message: "The connected account or fee is unavailable for this payment.",
  });

/** Check readiness when opening a new checkout, even if a cached status allowed a quote. */
export const routing = async (
  adapter: ConnectAdapter | undefined,
  target: PaymentDestination,
  amount: number,
) => {
  const { accountId, fee } = target;
  if (
    !adapter ||
    !/^acct_[a-zA-Z0-9]+$/.test(accountId) ||
    !Number.isSafeInteger(fee) ||
    fee < 0 ||
    fee > amount
  )
    throw rejected();
  const status = await adapter.retrieve(accountId);
  if (
    status.accountId !== accountId ||
    !status.chargesEnabled ||
    !status.detailsSubmitted ||
    !status.payoutsEnabled ||
    !status.transfersActive
  )
    throw rejected();
  return {
    metadata: { [ACCOUNT]: accountId, [FEE]: String(fee) },
    intent: {
      transfer_data: { destination: accountId },
      ...(fee > 0 ? { application_fee_amount: fee } : {}),
    },
  };
};

/** Pending sessions may lack an intent. Settled checkouts must match the actual Stripe split. */
export const destinationFor = (
  session: Stripe.Checkout.Session,
  requireIntent = false,
): PaymentDestination | undefined => {
  const accountId = session.metadata?.[ACCOUNT];
  const fee = session.metadata?.[FEE];
  const intent =
    typeof session.payment_intent === "object" ? session.payment_intent : null;
  const destination = intent?.transfer_data?.destination;
  const recipient =
    typeof destination === "string" ? destination : destination?.id;
  if (
    accountId === undefined &&
    fee === undefined &&
    !recipient &&
    !intent?.application_fee_amount
  )
    return undefined;
  if (
    !accountId ||
    !fee ||
    !/^\d+$/.test(fee) ||
    ((requireIntent || intent) &&
      (recipient !== accountId ||
        (intent?.application_fee_amount ?? 0) !== Number(fee)))
  ) {
    throw new Error("Unmatched Stripe destination");
  }
  return { accountId, fee: Number(fee) };
};

export const refundRouting = (target: PaymentDestination | undefined) =>
  target
    ? {
        reverse_transfer: true,
        ...(target.fee > 0 ? { refund_application_fee: true } : {}),
      }
    : {};
