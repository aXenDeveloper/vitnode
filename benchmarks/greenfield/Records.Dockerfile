FROM blank-base
USER root
COPY *.ts install-records.mjs /tmp/
RUN node /tmp/install-records.mjs
USER pwuser
