#!/bin/sh
# 2-1·2-2 수정 검증 — 정적 서버를 띄우고 스크립트를 돌린 뒤 서버를 내린다.
# 사용: ./qa-1212-run.sh <스크립트> <포트> <VW> <TAG>
export PATH=/workspace/tools/node/bin:$PATH
SCRIPT="$1"
PORT="${2:-8301}"
VW="${3:-1440}"
TAG="${4:-desk}"
cd /workspace/work/areumdaun-care/tmp-serve/site || exit 1
python3 -m http.server "$PORT" --bind 127.0.0.1 > /tmp/serve-$PORT.log 2>&1 &
SRV=$!
sleep 2
cd /workspace/work/areumdaun-care || exit 1
BASE="http://127.0.0.1:$PORT/careon/" VW="$VW" TAG="$TAG" SHOT=/workspace/downloads/1212-3fix timeout 240 node "$SCRIPT"
RC=$?
kill $SRV 2>/dev/null
exit $RC
