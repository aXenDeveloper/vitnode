# Commerce pilot

Register `commerceApiPlugin()` in the API config and `commercePlugin()` in the web config. Use the same version on both hosts. Build plugins and migrate the database before enabling sales. The example hosts already register both halves.

Open **AdminCP → Commerce → Store settings**. Grant view and edit permissions separately. Save a name, currency and IANA time zone. Leave sales off until the test operator and fulfillment handlers are ready. Configure payment providers in the API environment. The panel only shows their names.
