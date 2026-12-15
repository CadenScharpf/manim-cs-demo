#!/usr/bin/env bash
set -euo pipefail
base=${1:-http://localhost:18430}
base=${base%/}
request=(curl --silent --show-error --location --max-time 20)

live=$("${request[@]}" --fail "$base/api/health/live")
ready=$("${request[@]}" --fail "$base/api/health/ready")
grep -Fq '"status":"live"' <<<"$live"
grep -Fq '"status":"ready"' <<<"$ready"
page=$("${request[@]}" --fail --header "Accept: text/html" "$base/")
grep -Fq 'Sorting Visualizer' <<<"$page"
bundle=$(grep -oE '/assets/[^" ]+\.js' <<<"$page" | sed -n '1p')
[[ -n $bundle ]]
"${request[@]}" --fail "$base$bundle" --output /dev/null

for sort in bubble-sort selection-sort insertion-sort; do
  poster="$base/examples/$sort.webp"
  clip="$base/examples/$sort.mp4"
  "${request[@]}" --fail "$poster" --output /dev/null
  status=$("${request[@]}" --range 0-31 --output /dev/null --write-out '%{http_code}' "$clip")
  [[ $status == 206 ]]
done
status=$("${request[@]}" --output /dev/null --write-out '%{http_code}' "$base/api/internal/media")
[[ $status == 404 ]]
echo "Verified the editor, worker readiness, bundled examples and video ranges."
