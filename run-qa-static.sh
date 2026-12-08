#!/bin/bash
# 정적 빌드 산출물(docs)을 그대로 서빙해 검증한다 — vite preview의 base 설정과 무관.
set -u
cd /workspace/work/areumdaun-care
export PATH="/workspace/tools/node/bin:$PATH"
export LD_LIBRARY_PATH=/workspace/tools/chromelibs/usr/lib/x86_64-linux-gnu:/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu
PORT=${PORT:-8091}
rm -rf /tmp/serve/careon /tmp/serve/careon-lite
mkdir -p /tmp/serve
cp -r /workspace/work/areumdaun-care/docs /tmp/serve/careon
cp -r /workspace/work/careon-lite/docs /tmp/serve/careon-lite
cd /tmp/serve
python3 -m http.server "$PORT" --bind 127.0.0.1 > /tmp/static.log 2>&1 &
SRV=$!
n=0
until curl -sf -o /dev/null "http://127.0.0.1:$PORT/careon/" || [ $n -ge 20 ]; do sleep 1; n=$((n+1)); done
echo "=== 본진(careon) ==="
BASE="http://127.0.0.1:$PORT/careon/" SHOT=/workspace/downloads node /workspace/work/areumdaun-care/qa-binder-tabs.mjs
R1=$?
echo "=== 간략판(careon-lite) ==="
BASE="http://127.0.0.1:$PORT/careon-lite/" SHOT=/workspace/downloads node /workspace/work/areumdaun-care/qa-binder-tabs.mjs
R2=$?
kill $SRV 2>/dev/null
[ $R1 -eq 0 ] && [ $R2 -eq 0 ]
