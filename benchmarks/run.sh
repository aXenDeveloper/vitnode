#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export RESULTS="$PWD/results"
mkdir -p "$RESULTS"
compose() {
  docker compose -p "vitnode-bench-$$" -f compose.yml "$@"
}
trap 'compose down --volumes --rmi local' EXIT
compose build tools
compose build app
compose up -d --wait db
compose run --rm tools
BENCH_LIMITS=capacity compose up -d --wait app || { compose logs --tail 30 app; exit 1; }
compose run --rm -v "$RESULTS:/results" tools bun /workspace/benchmarks/seed.ts || { compose logs --tail 30 app; exit 1; }
compose run --rm k6 version
