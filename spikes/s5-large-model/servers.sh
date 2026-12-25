#!/bin/sh
# Start or stop the server and the web app for spike S5, from the repository root.
#
#   spikes/s5-large-model/servers.sh start <scratch folder> [prod]
#   spikes/s5-large-model/servers.sh stop  <scratch folder>
#
# The server runs on a temporary library (CRAFTER_TEMP_LIBRARY=1, deleted when it stops) on
# 127.0.0.1:47510; Vite's development server on 127.0.0.1:47511. With "prod", the web app is
# also built into <scratch>/dist and served by `vite preview` on 47512 with /api proxied, for
# timings without React's development build. Not the repository's test ports (47310, 47311) nor
# the defaults (4310, 5173). Process ids go to <scratch>/pids; stop sends SIGTERM to those only.
# Vite is started as `node .../vite.js`, not through the .bin shim, so the recorded id is Vite's own
# (through the shim, stopping the shim left Vite running).
set -eu
CMD=$1
S=$2
ROOT=$(pwd)
mkdir -p "$S"
case $CMD in
start)
  : > "$S/pids"
  CRAFTER_TEMP_LIBRARY=1 CRAFTER_SERVER_PORT=47510 nohup node apps/server/src/main.ts > "$S/server.log" 2>&1 &
  echo "server $!" >> "$S/pids"
  (cd apps/web && CRAFTER_SERVER_PORT=47510 CRAFTER_WEB_PORT=47511 nohup node node_modules/vite/bin/vite.js > "$S/vite.log" 2>&1 &
   echo "vite $!" >> "$S/pids")
  if [ "${3:-}" = "prod" ]; then
    (cd apps/web && node node_modules/vite/bin/vite.js build --outDir "$S/dist" --emptyOutDir > "$S/build.log" 2>&1)
    (cd apps/web && nohup node node_modules/vite/bin/vite.js preview --config "$ROOT/spikes/s5-large-model/preview.config.mjs" \
        --outDir "$S/dist" > "$S/preview.log" 2>&1 &
     echo "preview $!" >> "$S/pids")
  fi
  for i in $(seq 1 60); do
    if curl -sf http://127.0.0.1:47510/api/health > /dev/null && curl -sf http://127.0.0.1:47511/ > /dev/null; then
      cat "$S/pids"; exit 0
    fi
    sleep 0.5
  done
  echo "servers did not come up; see $S/server.log and $S/vite.log"; exit 1
  ;;
stop)
  while read -r name pid; do
    if kill -0 "$pid" 2> /dev/null; then kill -TERM "$pid" && echo "stopped $name $pid"; fi
  done < "$S/pids"
  ;;
esac
