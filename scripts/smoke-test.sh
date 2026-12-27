#!/usr/bin/env bash
# Starts an image, and tries every main request, with a key and a restart.
# Usage: scripts/smoke-test.sh IMAGE
set -euo pipefail

name="local-graph-smoke-$$"
trap 'code=$?; [ $code = 0 ] || docker logs "$name" || true; docker rm -f -v "$name" >/dev/null 2>&1; exit $code' EXIT
docker run -d --name "$name" --memory 1g -e API_KEY=smoke-key -e GRAPH_TIME_ZONE=Europe/London -p 127.0.0.1::9875 "$1" >/dev/null
ready() {
  url="http://$(docker port "$name" 9875/tcp)"
  for _ in $(seq 60); do
    curl -fs "$url/health" | jq -e '.status == "ok"' >/dev/null && return
    sleep 0.5
  done
  return 1
}
ready
docker logs "$name" 2>&1 | grep 'Dates are in Europe/London' >/dev/null
[ "$(docker exec "$name" id -u)" = 1000 ]
curl -fsS "$url/" | grep -F '<h1>Local Graph Service</h1>' >/dev/null
[ "$(curl -s -o /dev/null -w '%{http_code}' "$url/collections")" = 401 ]

json() { curl -fsS -X "$1" "$url$2" -H 'authorization: Bearer smoke-key' -H 'content-type: application/json' ${3:+-d "$3"}; }
[ "$(curl -s -o /dev/null -w '%{http_code}' -X PUT "$url/collections/shop/links" -H 'authorization: Bearer smoke-key' -H 'content-type: application/json' \
  -d '{"source": "s", "links": [{"from": "a", "type": "unlisted", "to": "b"}]}')" = 400 ]
json PUT /collections/shop/types '{"types": [{"type": "fits"}, {"type": "supplied by"}]}' | jq -e '.types | length == 2' >/dev/null
json PUT /collections/shop/sources/stock-list '{"links": [
  {"from": "pump-P9", "type": "fits", "to": "dishwasher-X200"},
  {"from": "pump-P9", "type": "supplied by", "to": "acme", "since": "2024-03-01"},
  {"from": "pump-Q1", "type": "fits", "to": "dishwasher-X200"}]}' | jq -e '.added == 3' >/dev/null
json PUT /collections/shop/things '{"things": [{"id": "dishwasher-X200", "name": "Dishwasher X200", "labels": {"kind": "machine"}}]}' >/dev/null

json POST /collections/shop/find '{"name": "dishwasher"}' | jq -e '[.results[].id] == ["dishwasher-X200"]' >/dev/null
ask='{"from": "acme", "steps": 2, "follow": {"supplied by": "in", "fits": "out"}, "filter": {"kind": "machine"}}'
json POST /collections/shop/connected "$ask" | jq -e '.complete and [.results[].id] == ["dishwasher-X200"]' >/dev/null
json POST /collections/shop/route '{"from": "acme", "to": "pump-Q1"}' | jq -e '.complete and .steps == 3' >/dev/null
json POST /collections/shop/shared '{"things": ["pump-P9", "pump-Q1"]}' | jq -e '[.results[].id] == ["dishwasher-X200"]' >/dev/null
json GET /collections/shop/export | curl -fsS "$url/collections/copy/import" -H 'authorization: Bearer smoke-key' -H 'content-type: application/x-ndjson' --data-binary @- \
  | jq -e '.links == 3 and .things == 1' >/dev/null

docker restart "$name" >/dev/null
ready
json POST /collections/copy/connected "$ask" | jq -e '.count == 1' >/dev/null

echo "Smoke test passed: $1"
