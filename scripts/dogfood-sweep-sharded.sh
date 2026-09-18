#!/usr/bin/env bash
# Drive the web dogfood sweep in shards, one fresh dev server per shard.
#
# WHY SHARD. `next dev` compiles each route on first request and does not give
# the memory back: measured at roughly 123 MB per route on this repo, so a
# single process walking 200+ routes reaches several gigabytes and the OS kills
# it partway through. The symptom is a sweep that dies with no report and looks
# like a Chromium problem; it is not. `ps -Ao rss,comm | sort -rn` showed
# next-server at 5.4 GB.
#
# So each shard gets its own server, and the server is killed between shards.
#
# WHY NOT EDIT SOURCE WHILE THIS RUNS. The verification runtime snapshots the
# tracked tree and terminates itself if the digest changes mid-run, which is
# deliberate — a sweep whose source moved underneath it is evidence of nothing.
# `docs/`, `.claude/` and `dogfood-report.json` are excluded; everything else,
# including `scripts/`, is not.
#
# Usage:
#   bash scripts/dogfood-sweep-sharded.sh [shard-size] [out-dir]
#
# Reports land one JSON per shard in the output directory. Merge with
# scripts/dogfood-merge-shards.mjs.

set -uo pipefail

SHARD=${1:-34}
OUTDIR=${2:-/tmp/dogfood-shards}
BASE=http://127.0.0.1:3100
MAX_SKIP=${MAX_SKIP:-400}

mkdir -p "$OUTDIR"
rm -f "$OUTDIR"/shard-*.json

note() { printf '\n=== %s\n' "$*"; }

wait_for_server() {
  for _ in $(seq 1 150); do
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 "$BASE/" || true)
    if [[ "$code" != "000" ]]; then
      return 0
    fi
    sleep 2
  done
  return 1
}

stop_runtime() {
  local pid=$1
  kill "$pid" 2>/dev/null
  # The runtime owns a child `next dev`; give it a moment to reap it.
  for _ in $(seq 1 15); do
    kill -0 "$pid" 2>/dev/null || return 0
    sleep 1
  done
  kill -9 "$pid" 2>/dev/null
}

skip=0
shards_run=0
while (( skip < MAX_SKIP )); do
  note "shard from index $skip (size $SHARD)"

  node scripts/verification-runtime.mjs web &
  runtime_pid=$!

  if ! wait_for_server; then
    echo "FAIL: dev server did not answer on $BASE within 300s" >&2
    stop_runtime "$runtime_pid"
    exit 1
  fi

  out="$OUTDIR/shard-$(printf '%03d' "$skip").json"
  node scripts/dogfood-sweep.mjs \
    --skip "$skip" --limit "$SHARD" --out "$out" 2>&1 | tee "/tmp/dogfood-shard-$skip.log"
  sweep_status=${PIPESTATUS[0]}

  stop_runtime "$runtime_pid"

  if grep -q "is past the end of the route list" "/tmp/dogfood-shard-$skip.log"; then
    note "no routes left at index $skip — sweep complete after $shards_run shard(s)"
    rm -f "$out"
    break
  fi

  if (( sweep_status != 0 )); then
    echo "shard at $skip exited $sweep_status — continuing; findings are in $out" >&2
  fi

  shards_run=$(( shards_run + 1 ))
  skip=$(( skip + SHARD ))
  sleep 3
done

note "shards written to $OUTDIR"
ls -1 "$OUTDIR"
