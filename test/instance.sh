#!/bin/bash
# Launch the app twice: the second launch must exit and wake the first, not start a second copy.
E=node_modules/electron/dist/electron; rm -f /tmp/a.log /tmp/b.log
MSGR_TEST_LOG=/tmp/a.log $E --no-sandbox --disable-gpu . >/dev/null 2>&1 & P1=$!
sleep 7
MSGR_TEST_LOG=/tmp/b.log timeout 20 $E --no-sandbox --disable-gpu . >/dev/null 2>&1; code=$?
sleep 1
grep -q main-shown /tmp/a.log && echo "PASS first launch shows Messages" || echo "FAIL first launch shows Messages"
grep -q second-instance-exit /tmp/b.log && [ $code -eq 0 ] && echo "PASS second launch exits at once" || echo "FAIL second launch exits at once (code $code)"
grep -q "^second-instance$" /tmp/a.log && echo "PASS first copy is woken up by the second launch" || echo "FAIL first copy is woken up"
kill $P1 2>/dev/null; wait $P1 2>/dev/null; exit 0
