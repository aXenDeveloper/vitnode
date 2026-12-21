# Commerce pilot

Register `commerceApiPlugin()` in the API config and `commercePlugin()` in the web config. Use the same version on both hosts. Build plugins and migrate the database before enabling sales. The example hosts already register both halves.

Open **AdminCP → Commerce → Store settings**. Grant view and edit permissions separately. Save a name, currency and IANA time zone. Leave sales off until the test operator and fulfillment handlers are ready. Configure payment providers in the API environment. The panel only shows their names.

Products use one primary owner:type:id reference and one revision for the entire variant list. Variant names are unique within each product. Changing a name retires that variant. Save prices in minor units. Zero is free, while unavailable excludes the variant from quotes. The configured currency applies when saving a product. Active offers require a registered handler.

Use Stripe test keys and configure its signed checkout webhook in Core. Only providers declaring `sandbox: true` are eligible. The first configured sandbox instance is pinned to each order. On return use Refresh status, or wait for the reconciliation cron. Registering a top-level queue task named `payment-succeeded` opts a plugin into transactional delivery of `{paymentId}`. Re-read the payment and deduplicate by its ID, including on retries.
