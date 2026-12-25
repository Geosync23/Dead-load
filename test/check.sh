#!/bin/bash
# Quick regression.  bash test/check.sh [default|old|stand|replay|fuzz|page|all]     refresh the baseline: bash test/check.sh baseline
# Every part takes about a minute. Browser checks need Playwright with Chromium.
cd "$(dirname "$0")/.." || exit 1; mkdir -p shots; what=${1:-all}; bad=0; T="timeout 100"
finger(){ for g in "exchange corner" "spire" "stilts viaduct" "crooked garage"; do $T node test/finger.mjs . $g & done 2>/dev/null; wait; }
part(){ [ "$what" = all ] || [ "$what" = "$1" ]; }
fail(){ echo "  PROBLEM: $1"; bad=1; }
if [ "$what" = baseline ]; then finger | sort > test/finger.expected.txt; cat test/finger.expected.txt; exit; fi
if part default; then echo "default physics unchanged?"; finger | sort | diff test/finger.expected.txt - && echo "  identical" || fail "results differ. Intended? Raise SIM_BUILD and run: bash test/check.sh baseline"; fi
if part old; then echo "is the old way (Lab switches) still exactly the old way?"; OLDWAY=1 finger | sort | diff test/finger.oldway.txt - && echo "  identical" || fail "the switches no longer bring back build 10"; fi
if part stand; then echo "do all buildings stand (10 s, every material)?"; ids=$(node -e "import('./src/sim/buildings.js').then(({BUILDINGS:B})=>{for(const b of B)for(const m of b.mats||['default','concrete','steel'])console.log(b.id,m,'stand')})")
  out=$(echo "$ids" | xargs -P 4 -L1 $T node test/mats.mjs 2>&1); n=$(echo "$out" | grep -c "stand 1.00"); w=$(echo "$ids" | wc -l); echo "  $n of $w stand"; [ "$n" = "$w" ] || { echo "$out" | grep -v "stand 1.00"; fail "not all stand"; }; fi
if part replay; then echo "do replays match bit for bit?"; out=$( { $T node test/replay.mjs corner 81 6 & $T node test/replay.mjs stilts 82 5 & $T node test/tapes.mjs crooked steel & $T node test/tapes.mjs corner concrete & wait; } 2>/dev/null ); echo "$out" | cut -c1-130 | sed 's/^/  /'; [ "$(echo "$out" | grep -cE "exact true|replay n .* same true .* same true")" = 4 ] || fail "a replay drifted"; fi
if part fuzz; then echo "random abuse"; out=$( (bash test/f.sh 7 exchange court gate needle; MAT=steel bash test/f.sh 8 spire xtower garage crooked) 2>&1 ); echo "$out" | cut -c1-110 | sed 's/^/  /'; [ "$(echo "$out" | grep -c "exit 0")" = 8 ] || fail "a run crashed or timed out"; fi
if part page; then echo "the page itself"; out=$( { $T node test/sandbox.mjs & $T node test/switch.mjs spire,court,scales 0 & $T node test/slide.mjs gest & $T node test/modes.mjs menu 0 412x860 chk & wait; } 2>/dev/null ); echo "$out" | cut -c1-140 | sed 's/^/  /'; echo "$out" | grep -q "mode worker" || fail "no worker in a sandboxed frame"; [ "$(echo "$out" | grep -c "loaded in")" = 3 ] || fail "building switcher"; echo "$out" | grep -q "all good" || fail "gestures"; echo "$out" | grep -q "4:back in menu" || fail "main menu"; fi
b=$(mktemp); npx esbuild src/sim/worker.js --bundle --format=iife --outfile="$b" --log-level=error --allow-overwrite && cmp -s "$b" vendor/sim-worker.js && echo "worker bundle is up to date" || fail "vendor/sim-worker.js is stale: npm run worker"; rm -f "$b"
[ $bad = 0 ] && echo "ALL GOOD" || { echo "THERE ARE PROBLEMS"; exit 1; }
