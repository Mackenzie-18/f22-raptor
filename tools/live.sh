#!/bin/bash
# Runs the page in headless Chrome in REAL time (no virtual clock) until it has saved review/<out>.json: for speed and self-tests.
# Usage: tools/live.sh <out name> "<query without out>" [page] [nvidia|intel] [seconds to wait]
# Example: tools/live.sh fin-nvidia "bench=8&envs=studio,sunset" publish/index.html nvidia
out="$1"; query="$2"; page="${3:-index.html}"; gpu="${4:-nvidia}"; max="${5:-110}"; T="${TMPDIR:-/tmp}"; dir="$(cygpath -m "$T")/f22-live-$out"
. "$(dirname "$0")/slot.sh"; slot_take
[ "$gpu" = nvidia ] && G="--force_high_performance_gpu" || G="--force_low_power_gpu"
rm -f "review/$out.json"
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --user-data-dir="$dir" --no-first-run --no-default-browser-check --use-angle=d3d11 $G ${SOUND:+--autoplay-policy=no-user-gesture-required} --window-size=1920,1080 --remote-debugging-port=0 "http://localhost:8922/$page?$query&out=$out" >/dev/null 2>&1 &
pid=$!; for ((i = 0; i < max; i++)); do [ -s "review/$out.json" ] && break; sleep 1; done; sleep 1; kill $pid 2>/dev/null; wait $pid 2>/dev/null
[ -s "review/$out.json" ] && echo "$out: saved after $i s" || echo "$out: no result after $max s"
