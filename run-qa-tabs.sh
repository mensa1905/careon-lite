#!/bin/bash
# 사용: bash run-qa-tabs.sh [스크립트...]  (기본: 두 검증 스크립트)
set -u
cd /workspace/work/areumdaun-care
export PATH="/workspace/tools/node/bin:$PWD/node_modules/.bin:$PATH"
export LD_LIBRARY_PATH=/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu:/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu
PORT=${PORT:-8097}
BASE_URL="http://127.0.0.1:${PORT}/careon/"
vite preview --port "$PORT" --strictPort --host 127.0.0.1 > /tmp/preview.log 2>&1 &
SRV=$!
n=0
until curl -sf -o /dev/null "$BASE_URL" || [ $n -ge 30 ]; do sleep 1; n=$((n+1)); done
RC=0
if [ $# -eq 0 ]; then set -- qa-binder-tabs.mjs qa-binder-tabs-entry.mjs; fi
for f in "$@"; do
  echo "=== $f ==="
  BASE="$BASE_URL" node "$f" || RC=1
done
kill $SRV 2>/dev/null
exit $RC
