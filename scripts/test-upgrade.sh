#!/usr/bin/env bash
# Stores data with every earlier release, then opens it with IMAGE. Everything the old release
# answered must still be in the new one's answers, which may only add to it. It also imports each
# old release's exported file. The releases are the ones in CHANGELOG.md.
# Usage: scripts/test-upgrade.sh IMAGE
set -euo pipefail
cd "$(dirname "$0")/.."

new="$1"
published=ghcr.io/vinnyvinnyvinny/local-graph
current=$(jq -r .version package.json)
name="local-graph-upgrade-$$"
work=$(mktemp -d)
trap 'code=$?; [ $code = 0 ] || docker logs "$name" || true; docker rm -f "$name" >/dev/null 2>&1; docker volume rm -f "$name" >/dev/null; rm -r "$work"; exit $code' EXIT

start() {
  docker run -d --name "$name" -v "$name:/data" -p 127.0.0.1::9875 "$1" >/dev/null
  url="http://$(docker port "$name" 9875/tcp)"
  for _ in $(seq 60); do
    curl -fs "$url/health" >/dev/null && return
    sleep 0.5
  done
  return 1
}
# Stopped as Docker Compose does it, so that everything is saved.
stop() { docker stop -t 30 "$name" >/dev/null && docker rm "$name" >/dev/null; }
json() { curl -fsS -X "$1" "$url$2" -H 'content-type: application/json' ${3:+-d "$3"}; }

store() {
  json PUT /collections/shop/types '{"types": [{"type": "fits", "description": "A part works in a machine"}, {"type": "supplied by"}, {"type": "works with"}, {"type": "unused"}]}'
  json PUT /collections/shop/sources/stock-list '{"links": [
    {"from": "pump-P9", "type": "fits", "to": "dishwasher-X200"},
    {"from": "pump-P9", "type": "supplied by", "to": "acme", "since": "2024-03-01", "note": "Contract 118"},
    {"from": "pump-Q1", "type": "fits", "to": "dishwasher-X200"},
    {"from": "pump-Q1", "type": "supplied by", "to": "bolt", "until": "2020-12-31"}]}'
  json PUT /collections/shop/links '{"source": "by hand", "links": [
    {"from": "acme", "type": "works with", "to": "zoë & co", "both_ways": true},
    {"from": "pump-P9", "type": "fits", "to": "dishwasher-X200"}]}'
  json PUT /collections/shop/things '{"things": [
    {"id": "dishwasher-X200", "name": "Dishwasher X200", "labels": {"kind": "machine", "year": 2021, "tags": ["kitchen", "large"]}},
    {"id": "zoë & co", "name": "Zoë & Co", "other_names": ["Zed"]},
    {"id": "spare", "labels": {"kind": "machine"}}]}'
}
# One answer on each line, always in the same order.
ask() {
  json GET /collections
  json GET /collections/shop
  json GET /collections/shop/types
  json POST /collections/shop/connected '{"from": "acme", "steps": 2, "follow": {"supplied by": "in", "fits": "out"}, "filter": {"kind": "machine"}}'; echo
  json POST /collections/shop/connected '{"from": "pump-Q1", "any_date": true}'; echo
  json POST /collections/shop/connected '{"from": "acme", "steps": 6, "limit": 1}'; echo
  json POST /collections/shop/route '{"from": "acme", "to": "pump-Q1"}'; echo
  json POST /collections/shop/shared '{"things": ["pump-P9", "pump-Q1"]}'; echo
  json POST /collections/shop/find '{"name": "zoe"}'; echo
  json POST /collections/shop/find '{"filter": {"kind": "machine"}}'; echo
  json GET /collections/shop/export | jq -c 'del(.exported_at)'
}
# Each old answer must be inside the new one. "contains" allows part of a text, so lists of ids are compared too.
same() {
  jq -n --slurpfile old "$work/old" --slurpfile new "$1" '
    def ids: [.. | objects | .id? // empty];
    ($old | length) == ($new | length) and all(range($old | length); . as $i | ($new[$i] | contains($old[$i])) and ($new[$i] | ids) == ($old[$i] | ids))' | grep -qx true ||
    { echo "Different after the upgrade:"; diff <(jq -c . "$work/old") <(jq -c . "$1") || true; exit 1; }
}

tested=0
for version in $(sed -n 's/^## \([0-9.]*\)$/\1/p' CHANGELOG.md); do
  if ! docker pull -q "$published:$version" >/dev/null 2>"$work/pull"; then
    [ "$version" = "$current" ] && continue # Not published yet.
    cat "$work/pull"; exit 1
  fi
  start "$published:$version"
  store >/dev/null
  ask >"$work/old"
  curl -fsS "$url/collections/shop/export" -o "$work/export"
  stop

  start "$new"
  ask >"$work/new"
  same "$work/new"
  json PUT /collections/shop/links '{"source": "by hand", "links": [{"from": "spare", "type": "works with", "to": "bolt"}]}' | jq -e '.added == 1' >/dev/null

  # The old release's file, over the changed collection.
  curl -fsS "$url/collections/shop/import?mode=replace" -H 'content-type: application/x-ndjson' --data-binary @"$work/export" >/dev/null
  # Importing sets the time each source was updated.
  jq -c 'del(.sources[]?.updated_at)' "$work/old" >"$work/old-untimed" && mv "$work/old-untimed" "$work/old"
  ask >"$work/imported"
  same "$work/imported"
  stop
  docker volume rm "$name" >/dev/null
  echo "Opens everything from $version"
  tested=$((tested + 1))
done
[ "$tested" -gt 0 ]
echo "Upgrade test passed: $new"
