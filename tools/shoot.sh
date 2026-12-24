#!/bin/bash
# Render harness.html (or another page) in headless Chrome on the real GPU and print its log.
# Usage: tools/shoot.sh <profile-name> "<query string>" [page] [gpu: nvidia|intel]
# Example: tools/shoot.sh airframe "parts=airframe&views=front,side,top&mode=clay&audit=1&out=airframe"
# Pictures land in review/. Use your own profile name so parallel runs do not collide.
prof="$1"; query="$2"; page="${3:-harness.html}"; gpu="${4:-nvidia}"
. "$(dirname "$0")/slot.sh"; slot_take
T="${TMPDIR:-/tmp}"; dir="$(cygpath -m "$T")/f22-chrome-$prof-$gpu"
[ "$gpu" = nvidia ] && G="--force_high_performance_gpu" || G="--force_low_power_gpu"
curl -s -o /dev/null -m 2 "http://localhost:8922/tools/shoot.sh" || { echo "server not running: start  perl tools/server.pl"; exit 1; }
timeout "${SHOOT_TIMEOUT:-150}" "/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --user-data-dir="$dir" --no-first-run --no-default-browser-check \
  --use-angle=d3d11 $G --window-size=1600,900 --virtual-time-budget="${SHOOT_BUDGET:-120000}" --dump-dom "http://localhost:8922/$page?$query" 2>/dev/null \
  | perl -0777 -ne 'if(/<pre id="log">(.*?)<\/pre>/s){my $t=$1;$t=~s/&lt;/</g;$t=~s/&gt;/>/g;$t=~s/&amp;/&/g;print $t}else{print "no log in page output\n".substr($_,0,800)."\n"}'
