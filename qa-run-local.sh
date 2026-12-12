#!/bin/sh
# 로컬 정적 서버를 띄우고 QA 스크립트 하나를 돌린다(서버는 끝나면 끈다).
#   사용: ./qa-run-local.sh tmp-qa/dbg32.mjs [포트] [VW]
export PATH=/workspace/tools/node/bin:$PATH
export LD_LIBRARY_PATH=/workspace/.cache/sysroot/usr/lib/x86_64-linux-gnu:/workspace/.cache/sysroot/lib/x86_64-linux-gnu
SCRIPT="$1"
PORT="${2:-8199}"
VW="${3:-1440}"
cd /workspace/work/areumdaun-care/tmp-qa/serve || exit 1
python3 -m http.server "$PORT" --bind 127.0.0.1 > /workspace/work/areumdaun-care/tmp-qa/serve.log 2>&1 &
SRV=$!
sleep 2
cd /workspace/work/areumdaun-care || exit 1
BASE="http://127.0.0.1:$PORT/careon/" VW="$VW" VH=1000 SHOT="/workspace/downloads/1212-32-34-36" timeout 300 node "$SCRIPT"
RC=$?
kill $SRV 2>/dev/null
exit $RC
