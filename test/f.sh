# f.sh seed b1 b2 ... : four at a time
s=$1; shift; for b in "$@"; do (o=$(timeout 58 node test/fuzz.mjs $b med $s 2>&1); r=$?; echo "$b seed $s exit $r $(echo "$o"|grep -E 'steps|Error'|cut -c1-90)")& done; wait
