#!/bin/sh
# 로컬 docs/ 정적 서버를 띄우고 QA 스크립트를 실행한 뒤 서버를 내린다.
# 사용: ./qa-run.sh <스크립트.mjs> [포트]
export PATH=/workspace/tools/node/bin:$PATH
export LD_LIBRARY_PATH=/workspace/work/areumdaun-care/tmp/deblibs/x/usr/lib/x86_64-linux-gnu:$LD_LIBRARY_PATH
SCRIPT="$1"
PORT="${2:-8141}"
cd /workspace/work/areumdaun-care || exit 1
QA_PORT="$PORT" node qa/_serve.mjs > /tmp/serve-$PORT.log 2>&1 &
SRV=$!
sleep 2
BASE="http://127.0.0.1:$PORT/careon/" timeout 600 node "$SCRIPT"
RC=$?
kill $SRV 2>/dev/null
exit $RC
