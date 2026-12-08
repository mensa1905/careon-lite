#!/bin/bash
# 간략판(careon-lite) — 1-1 가로 탭 검증 (본진 검증 스크립트를 그대로 사용)
set -u
cd /workspace/work/careon-lite
export PATH="/workspace/tools/node/bin:$PWD/node_modules/.bin:$PATH"
export LD_LIBRARY_PATH=/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu:/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu
PORT=${PORT:-8093}
BASE_URL="http://127.0.0.1:${PORT}/careon-lite/"
vite preview --port "$PORT" --strictPort --host 127.0.0.1 > /tmp/preview-lite.log 2>&1 &
SRV=$!
n=0
until curl -sf -o /dev/null "$BASE_URL" || [ $n -ge 30 ]; do sleep 1; n=$((n+1)); done
BASE="$BASE_URL" SHOT="${SHOT:-/workspace/downloads}" node /workspace/work/areumdaun-care/qa-binder-tabs.mjs
RC=$?
kill $SRV 2>/dev/null
exit $RC
