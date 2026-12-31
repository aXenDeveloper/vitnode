#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp Dockerfile Records.Dockerfile start.sh install-records.mjs "$work/"
cp ../../packages/api/src/lib/{json-resource,query-resource,query-actions,query-model,record-bindings,record-contract,record-store,relational-schema,relational-query,relational-helpers,related-fields,table-commands,table-relations,table-definition}.ts "$work/"
cp ../../packages/vitnode/src/hooks/{use-json-resource,use-records,use-relation-page,use-table-page}.ts "$work/"
docker build --tag blank-base "$work"
docker build --tag blank --file "$work/Records.Dockerfile" "$work"
