FROM blank-base
USER root
COPY record-contract.ts record-store.ts use-records.ts install-records.mjs /tmp/
RUN node /tmp/install-records.mjs
USER pwuser
