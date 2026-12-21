# Commerce pilot

Register `commerceApiPlugin()` in the API config and `commercePlugin()` in the web config. Use the same version on both hosts. Build plugins and migrate the database before enabling sales. The example hosts already register both halves.

Open **AdminCP → Commerce → Store settings**. Grant view and edit permissions separately. Save a name, currency and IANA time zone. Leave sales off until the test operator and fulfillment handlers are ready. Configure payment providers in the API environment. The panel only shows their names.

Products use one primary owner:type:id reference and one revision for the entire variant list. Variant names are unique within each product. Changing a name retires that variant. Save prices in minor units. Zero is free, while unavailable excludes the variant from quotes. The configured currency applies when saving a product. Active offers require a registered handler.

Use Stripe test keys and configure its signed checkout webhook in Core. Only providers declaring `sandbox: true` are eligible. The first configured sandbox instance is pinned to each order. On return use Refresh status, or wait for the reconciliation cron. Registering a top-level queue task named `payment-succeeded` opts a plugin into transactional delivery of `{paymentId}`. Re-read the payment and deduplicate by its ID, including on retries.

Pass server-side handlers to `commerceApiPlugin([handler])`. For a source like `test:trial:1`, register owner `test`, type `trial`, version 1 and a stable operation name. Validate the quote with `schema`, check eligibility in `check`, then atomically store the effect and its unique operation key in `execute`. Return a short non-sensitive receipt. See `src/api/registry.test.ts` for a test resource. Each action has its own retry history. Never retry by creating another checkout.

In AdminCP edit a non-staff role, open Commerce → Sales, enable sales and save. Follow Edit product and prices in that section or enter `core:role:<id>` as the product source. Publish only after setting the prices. Members can review offers at `/commerce`. A renewal starts at the current end if the role is still active.

## Run the VIP pilot

Use a disposable development site. Run the VitNode queue worker and cron as documented for the host. Configure a test Stripe instance with its own signing secret or drive the development-only FakePaymentAdapter from a test harness. A fake redirect alone does not confirm payment. Its state is in memory. Keep the same process alive until refunds have been reconciled.

1. Save **VitNode Store**, PLN, Europe/Warsaw and enable new orders. Create a regular role named VIP. In its Commerce section enable sales, save, reopen and follow the product link.
2. Use the actual role ID in [the example product](docs/vip.json). Enter the two rows on the same product. The example uses minor units, so 4900 means 49 PLN. For a free test set one amount to 0. Check Unavailable to withdraw an individual price.
3. Sign in as a member and open **Settings → Memberships → Buy or extend a membership**. Review the offer, confirm the order and complete checkout. On return refresh the payment if necessary. Check Orders and confirm that the first grant has one receipt.
4. Repeat for 90 days. With 20 days left on the first purchase, the new end is 110 days away. Refund the second payment in full while the renewal is unused. Wait for the worker. The original end returns, the member keeps 20 days and the customer card shows 168 PLN collected, 119 PLN refunded and 49 PLN net. Totals are per currency and exclude pending refunds.
5. Turn off new orders and check the same account again. The history, existing payment status, queue, role expiry and refunds continue working. Removing the plugin entirely stops its workers. Drain or resolve outstanding operations before uninstalling.

## Permissions and recovery

- Store readers see configuration and eligible provider names. Store editors can change the store. Catalog editors manage products. Role sales also require opt-in in the Core role editor.
- Orders staff can inspect the directory, charges, receipts and attempt times and retry failed operations. Only staff with the additional refund permission can issue or synchronize a refund. Members see their own account only.
- Filter **Needs action** to investigate failed operations and overpayments. Restore the missing handler or fix the role configuration, then retry the operation on the order. The repair cron scans every five minutes and resubmits stale work after fifteen minutes. Do not charge again.
- Use **Refunds → Refresh status** to import provider-side refunds. Pending requests reserve their amount. The worker looks up the original checkout before retrying with the same operation key. After 23 hours an uncertain creation needs manual reconciliation. Never issue another refund to resolve an unclear result. For partial, consumed, edited or undelivered periods, compare the payment and grant history and decide the correction manually in Core.
- Commerce notifications are in-app. Role notices keep the site's existing delivery preferences. Configure an email transport separately if needed.

## Screens from the local pilot

[Settings](docs/screens/settings.png) · [Catalog](docs/screens/catalog.png) · [Quote](docs/screens/quote.png) · [Checkout](docs/screens/checkout.png) · [Orders](docs/screens/orders.png) · [Membership](docs/screens/memberships.png) · [Refund](docs/screens/refund.png) · [Customer](docs/screens/customers.png) · [Purchases](docs/screens/purchases.png)
