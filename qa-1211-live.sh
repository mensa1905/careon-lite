#!/bin/sh
# 라이브 사이트에 바로 대고 QA 스크립트를 돌린다(로컬 서버 없이).
# 사용: ./qa-1211-live.sh <BASE> <VW> <SHOT>
export PATH=/workspace/tools/node/bin:$PATH
export LD_LIBRARY_PATH=/workspace/work/areumdaun-care/tmp/deblibs/x/usr/lib/x86_64-linux-gnu:$LD_LIBRARY_PATH
cd /workspace/work/areumdaun-care || exit 1
BASE="$1" VW="${2:-1440}" VH="${3:-1000}" SHOT="$4" timeout 300 node qa-1211-presence.mjs
