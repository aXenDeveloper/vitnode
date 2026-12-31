FROM blank-base
USER root
COPY relational-query.ts relational-schema.ts record-bindings.ts record-contract.ts record-store.ts use-relation-page.ts use-records.ts install-records.mjs /tmp/
RUN node /tmp/install-records.mjs
USER pwuser
