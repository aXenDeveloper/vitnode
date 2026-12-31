#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
plan=${1:-smoke}
tier=${2:-}
case "$plan:$tier" in
  smoke:|stress:|spike:|soak:|recovery:|load:|load:50|load:100|load:500|load:1000|ws:|ws:50|ws:100|ws:500|ws:1000) ;;
  *) echo "Use smoke, load [50|100|500|1000], stress, spike, soak, recovery or ws [tier]" >&2; exit 2 ;;
esac
export PROFILE=${PROFILE:-2g} CACHE=${CACHE:-on} WARM=${WARM:-yes} BENCH_LIMITS=${BENCH_LIMITS:-default}
case "$PROFILE" in
  1g) allocation="640 320 64 0.50 0.375 0.125" ;;
  2g) allocation="1280 640 128 1 0.75 0.25" ;;
  4g) allocation="2560 1280 256 1 0.75 0.25" ;;
  8g) allocation="5120 2560 512 2 1.5 0.5" ;;
  *) echo "PROFILE must be 1g, 2g, 4g or 8g"; exit 2 ;;
esac
read -r APP_MB DB_MB CACHE_MB APP_CPU DB_CPU CACHE_CPU <<< "$allocation"
export APP_MB DB_MB CACHE_MB APP_CPU DB_CPU CACHE_CPU
case "$BENCH_LIMITS:$WARM" in default:yes|default:no|capacity:yes|capacity:no) ;; *) exit 2 ;; esac
services=(db)
export BENCH_REDIS_URL=
case "$CACHE" in
  on) services+=(cache); export BENCH_REDIS_URL=redis://cache:6379 ;;
  off) ;;
  *) exit 2 ;;
esac

mkdir -p results
RESULTS=$(mktemp -d "$PWD/results/run-XXXXXXXX")
export RESULTS
echo "Results in $RESULTS"
project="vitnode-bench-$(basename "$RESULTS" | tr '[:upper:]' '[:lower:]')"
compose() {
  docker compose --env-file /dev/null -p "$project" -f compose.yml "$@"
}
monitor=
cleanup() {
  if [[ -n "$monitor" ]]; then kill "$monitor" 2>/dev/null || true; fi
  compose down --volumes --rmi local
}
trap cleanup EXIT
trap 'exit 130' INT TERM
sql() {
  compose exec -T db psql -X -v ON_ERROR_STOP=1 -At -U bench -d bench -c "$1"
}
redis() { compose exec -T cache redis-cli "$@"; }
start_app() {
  compose up --force-recreate -d --wait app || { compose logs --tail 30 app; return 1; }
}
compose pull k6
compose build tools
compose build app
compose up -d --wait "${services[@]}"
compose run --rm tools
sql 'CREATE EXTENSION pg_stat_statements'
BENCH_LIMITS=capacity start_app
compose run --rm -v "$RESULTS:/results" tools bun /workspace/benchmarks/seed.ts || { compose logs --tail 30 app; exit 1; }
compose stop app
if [[ "$CACHE" == on ]]; then redis FLUSHDB; fi
start_app
if [[ "$plan" == smoke ]]; then
  # Resolve every other plan without sending its traffic on a PR.
  for scenario in warmup load stress spike soak recovery ws; do
    compose run --rm --user "$(id -u):$(id -g)" k6 inspect --execution-requirements \
      -e PLAN="$scenario" -e PEAK=50 workload.ts > "$RESULTS/$scenario.options.json"
  done
fi
ids=$(compose ps -q app db cache)
app=$(compose ps -q app)
sample() {
  while true; do
    # Account for the measured services only. The generator has its own budget.
    docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemPerc}}' $ids >> "$RESULTS/$1.stats"
    sql "SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()" >> "$RESULTS/$1.connections"
    sleep 3
  done
}
measure() {
  local scenario=$1 peak=$2 label=$1-$2 status=0
  echo "Measuring $label"
  sql 'SELECT pg_stat_statements_reset()' >/dev/null
  if [[ "$CACHE" == on ]]; then redis CONFIG RESETSTAT; fi
  local since
  since=$(date +%s)
  sample "$label" &
  monitor=$!
  compose run --rm --user "$(id -u):$(id -g)" -e PLAN="$scenario" -e PEAK="$peak" -e LABEL="$label" \
    -e K6_WEB_DASHBOARD_EXPORT="/results/$label.html" k6 run --quiet workload.ts || status=$?
  kill "$monitor" 2>/dev/null || true
  wait "$monitor" 2>/dev/null || true
  monitor=
  docker inspect --format '{{.Name}} {{.RestartCount}} {{.State.OOMKilled}} {{.State.Running}}' $ids > "$RESULTS/$label.state"
  docker cp "$app:/tmp/runtime.ndjson" "$RESULTS/$label.runtime" || status=1
  sql "SELECT sum(calls),round(sum(total_exec_time)::numeric,2),round(max(max_exec_time)::numeric,2) FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query NOT LIKE '%pg_stat_%'" > "$RESULTS/$label.sql"
  if [[ "$CACHE" == on ]]; then redis INFO stats | grep '^keyspace_' > "$RESULTS/$label.redis"; fi
  bun report.ts "$label" "$since" || status=1
  return "$status"
}
if [[ "$WARM" == yes && "$plan" != smoke ]]; then measure warmup 5; fi
case "$plan" in
  load) for level in ${tier:-50 100 500 1000}; do measure load "$level"; done ;;
  ws) measure ws "${tier:-50}" ;;
  smoke)
    status=0
    measure smoke 5 || status=1
    measure handshake 5 || status=1
    exit "$status" ;;
  stress) measure stress 1000 ;;
  soak) measure soak 100 ;;
  *) measure "$plan" 500 ;;
esac
