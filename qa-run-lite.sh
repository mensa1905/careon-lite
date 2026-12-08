#!/bin/sh
# 간략판(careon-lite) docs/ 서버를 띄우고 QA 스크립트를 돌린다.
export PATH=/workspace/tools/node/bin:$PATH
export LD_LIBRARY_PATH=/workspace/work/areumdaun-care/tmp/deblibs/x/usr/lib/x86_64-linux-gnu:$LD_LIBRARY_PATH
SCRIPT="$1"
PORT="${2:-8191}"
cd /workspace/work/careon-lite || exit 1
QA_PORT="$PORT" node qa-1208-serve-lite.mjs > /tmp/serve-lite-$PORT.log 2>&1 &
SRV=$!
sleep 2
BASE="http://127.0.0.1:$PORT/careon-lite/" timeout 600 node "/workspace/work/areumdaun-care/$SCRIPT"
RC=$?
kill $SRV 2>/dev/null
exit $RC
