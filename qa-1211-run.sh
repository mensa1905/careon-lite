#!/bin/sh
# careon·careon-lite 로컬 정적 서버를 띄우고 QA 스크립트를 돌린다.
# 사용: ./qa-1211-run.sh <베이스경로> <포트> <VW> <SHOT>
export PATH=/workspace/tools/node/bin:$PATH
export LD_LIBRARY_PATH=/workspace/work/areumdaun-care/tmp/deblibs/x/usr/lib/x86_64-linux-gnu:$LD_LIBRARY_PATH
SUB="$1"
PORT="$2"
VW="${3:-1440}"
SHOT="${4:-/workspace/downloads/1211-presence}"
cd /workspace/work/areumdaun-care/tmp-serve || exit 1
python3 -m http.server "$PORT" --bind 127.0.0.1 > /workspace/work/areumdaun-care/tmp-qa/serve-$PORT.log 2>&1 &
SRV=$!
sleep 2
cd /workspace/work/areumdaun-care || exit 1
BASE="http://127.0.0.1:$PORT/$SUB/" VW="$VW" VH=844 SHOT="$SHOT" timeout 300 node qa-1211-presence.mjs
RC=$?
kill $SRV 2>/dev/null
exit $RC
