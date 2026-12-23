#!/bin/bash
# run scenarios in parallel: each arg "building mode secs [quality]"
cd "$(dirname "$0")/.."; mkdir -p shots/out; i=0
for a in "$@"; do i=$((i+1)); (timeout 80 node test/sim.mjs $a > shots/out/$i.txt 2>&1)& (( i%4==0 )) && wait; done; wait
i=0; for a in "$@"; do i=$((i+1)); echo "## $a"; awk 'NR<3||NR%2==1' shots/out/$i.txt; done
