# VitNode Marketplace

Optional multi-seller extension for `@vitnode/commerce`. Register the web and API halves, then supply the Marketplace order integration to Commerce. The optional Downloads adapter publishes moderated ZIP and PDF releases.

- Members browse `/marketplace`, manage their shop at `/marketplace/dashboard` and open disputes at `/marketplace/purchases`.
- Staff review applications and products at `/admin/marketplace`. The independent finance permission gates `/admin/marketplace/finance`.
- The example hosts accept test payments only. Stripe Connect routes proceeds to a connected account. The development fake provider exercises manual settlement records.

See the [installation, demo and settlement guide](../../apps/web/content/docs/dev/payments/marketplace.mdx) and [event reference](../../apps/web/content/docs/dev/events/built-in-events/plugins.mdx#marketplace-events).
