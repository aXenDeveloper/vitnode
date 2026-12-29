import assert from "node:assert/strict";
import { test } from "node:test";

import {
  connectAdapter,
  destinationFor,
  refundRouting,
  routing,
} from "../dist/src/connect.js";
import { StripePaymentAdapter } from "../dist/src/index.js";

const destination = { accountId: "acct_example", fee: 1990 };
const cfg = {
  id: "store",
  secretKey: "sk_test_example",
  webhookSecret: "whsec_example",
};
const ready = {
  id: destination.accountId,
  details_submitted: true,
  charges_enabled: true,
  payouts_enabled: true,
  capabilities: { transfers: "active" },
};
const client = (account = ready) =>
  connectAdapter(() => ({ accounts: { retrieve: () => account } }));

await test("Connect requires opt-in and test credentials", () => {
  assert.equal(StripePaymentAdapter(cfg).connect, undefined);
  assert.ok(StripePaymentAdapter({ ...cfg, connect: true }).connect);
  assert.throws(
    () =>
      StripePaymentAdapter({
        ...cfg,
        connect: true,
        secretKey: "sk_live_example",
      }),
    /test keys/,
  );
});

await test("onboarding creates an idempotent connected account and a single-use link", async () => {
  const adapter = connectAdapter(() => ({
    accounts: {
      create: (data, options) => {
        assert.equal(options.idempotencyKey, "vitnode-connect:key");
        assert.equal(data.capabilities.transfers.requested, true);
        assert.equal(data.controller.requirement_collection, "stripe");
        return ready;
      },
    },
    accountLinks: {
      create: data => {
        assert.equal(data.account, ready.id);
        assert.equal(data.type, "account_onboarding");
        assert.equal(data.return_url, "https://store.example/dashboard");
        assert.equal(data.refresh_url, "https://store.example/dashboard");
        return { url: "https://connect.stripe.com/setup/example" };
      },
    },
  }));
  const account = await adapter.create("key");
  assert.equal(account.accountId, ready.id);
  assert.equal(account.transfersActive, true);
  assert.equal(
    await adapter.onboarding({
      accountId: account.accountId,
      returnUrl: "https://store.example/dashboard",
      refreshUrl: "https://store.example/dashboard",
    }),
    "https://connect.stripe.com/setup/example",
  );
});

await test("a missing or restricted recipient cannot be silently replaced by the store", async () => {
  for (const adapter of [
    undefined,
    client({ ...ready, id: "acct_other" }),
    client({ ...ready, payouts_enabled: false }),
    client({ ...ready, capabilities: { transfers: "inactive" } }),
  ])
    await assert.rejects(routing(adapter, destination, 19900), {
      code: "invalid_destination",
    });
  for (const fee of [-1, 0.5, 19901])
    await assert.rejects(routing(client(), { ...destination, fee }, 19900), {
      code: "invalid_destination",
    });
});

await test("Stripe must confirm both the destination and fee before settlement", async () => {
  const split = await routing(client(), destination, 19900);
  assert.deepEqual(split.intent, {
    transfer_data: { destination: ready.id },
    application_fee_amount: 1990,
  });
  assert.deepEqual(destinationFor({ metadata: split.metadata }), destination);
  const session = { metadata: split.metadata, payment_intent: split.intent };
  assert.deepEqual(destinationFor(session, true), destination);
  for (const intent of [
    null,
    "pi_id",
    { ...split.intent, application_fee_amount: 1 },
    { ...split.intent, transfer_data: { destination: "acct_other" } },
  ])
    assert.throws(
      () => destinationFor({ ...session, payment_intent: intent }, true),
      /Unmatched/,
    );
  assert.equal(
    destinationFor({ metadata: {}, payment_intent: {} }, true),
    undefined,
  );
});

await test("reverse only the transfers and application fees that existed", async () => {
  assert.deepEqual(refundRouting(undefined), {});
  assert.deepEqual(refundRouting(destination), {
    reverse_transfer: true,
    refund_application_fee: true,
  });
  const zero = { ...destination, fee: 0 };
  const split = await routing(client(), zero, 19900);
  assert.deepEqual(split.intent, { transfer_data: { destination: ready.id } });
  assert.deepEqual(
    refundRouting(
      destinationFor(
        { metadata: split.metadata, payment_intent: split.intent },
        true,
      ),
    ),
    { reverse_transfer: true },
  );
});
