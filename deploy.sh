#!/bin/bash
# Buduje grę i wgrywa ją na Apache tego serwerka (bez sudo). Kafelek na stronie głównej powstaje sam z game.json.
# Dotyka wyłącznie /var/www/gry/gry/relicseeker.
set -euo pipefail
cd "$(dirname "$0")"
D="${ROOT:-/var/www/gry}/gry"; NAME=relicseeker; URL="${URL:-http://localhost}/gry/$NAME/"
npm run build
[ -w "$D" ] || { echo "Brak prawa zapisu do $D"; exit 1; }
# obok, a potem podmiana: gra nigdy nie jest w połowie wgrana
rm -rf "$D/.$NAME.new" "$D/.$NAME.old"; cp -R dist "$D/.$NAME.new"; chmod -R u=rwX,go=rX "$D/.$NAME.new"
# kto ma otwartą poprzednią wersję, dociąga jeszcze jej pliki: zostają przez 3 dni
[ ! -d "$D/$NAME/assets" ] || find "$D/$NAME/assets" -maxdepth 1 -type f -mtime -3 -exec cp -pn {} "$D/.$NAME.new/assets/" \;
[ ! -d "$D/$NAME" ] || mv "$D/$NAME" "$D/.$NAME.old"; mv "$D/.$NAME.new" "$D/$NAME"; rm -rf "$D/.$NAME.old"
bad=0
while read -r f; do
  read -r code type < <(curl -s -o /dev/null -w '%{http_code} %{content_type}\n' "$URL$f")
  [ "$code" = 200 ] || { echo "ŹLE $code $f"; bad=1; }
  case "$f" in *.wasm) [ "$type" = application/wasm ] || { echo "ZŁY MIME $type $f"; bad=1; };; esac
done < <(cd dist && find . -type f | sed 's#^\./##')
[ $bad = 0 ] && echo "Gotowe, wszystkie pliki 200: $URL"
