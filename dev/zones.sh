#!/bin/bash
# przejście wskazanych stref botem, równolegle: dev/zones.sh 1 3
D=$(mktemp -d); trap 'rm -rf "$D"' EXIT
for z in "$@"; do ZONE=$z timeout ${T:-100} npx vitest run --reporter=default --dir tests/unit walkthrough > "$D/$z" 2>&1 & done; wait
for z in "$@"; do echo "== $z"; grep -E "Error|strefa|passed|route.ts" "$D/$z" | head -8; done
