#!/usr/bin/env bash
# Checks a built server image the way an operator runs it:
#   docker/check-image.sh [image]   (default fortlet-server:check)
# - without API_KEY the container does not start and names the setting
# - with a key and the example set mounted read-only (root filesystem read-only too) it becomes
#   healthy, a page published through the API is delivered, and the content is written under /data
# - the server process does not run as root
# - docker stop ends the container by itself (exit 0) well within the 10 s stop timeout
set -euo pipefail

IMAGE="${1:-fortlet-server:check}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="fortlet-image-check-$$"
PORT="${CHECK_PORT:-18080}"
KEY="image-check-key"
PAGE_ID="3f1d2c4b-5a6e-4f70-8b91-a2c3d4e5f607"

fail() { echo "FAIL: $*" >&2; docker logs "$NAME" 2>&1 | tail -20 >&2 || true; exit 1; }
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

echo "1. Without API_KEY"
if output="$(docker run --rm "$IMAGE" 2>&1)"; then
  fail "the container started without API_KEY"
fi
grep -q "API_KEY" <<<"$output" || fail "the message does not name API_KEY: $output"
echo "   refused: $(tail -1 <<<"$output" | sed 's/\x1b\[[0-9;]*m//g' | cut -c1-100)"

echo "2. With a key and the example set"
docker run -d --name "$NAME" --read-only --tmpfs /tmp \
  -e API_KEY="$KEY" -p "$PORT:8080" \
  -v "$ROOT/examples/example-set:/srv/set:ro" "$IMAGE" >/dev/null
status=""
for _ in $(seq 60); do
  status="$(docker inspect --format '{{.State.Health.Status}}' "$NAME")"
  [ "$status" = "healthy" ] && break
  [ "$(docker inspect --format '{{.State.Running}}' "$NAME")" = "true" ] || fail "the container stopped"
  sleep 1
done
[ "$status" = "healthy" ] || fail "not healthy after 60 s: $status"
echo "   healthy"

set_name="$(curl -sf "http://localhost:$PORT/api/v1/version")"
grep -q '"name":"example"' <<<"$set_name" || fail "the example set is not active: $set_name"
echo "   example set active"

code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://localhost:$PORT/api/v1/backend/pages" \
  -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' \
  -d "{\"id\":\"$PAGE_ID\",\"slug\":\"image-check\",\"name\":\"Image check\",\"metadata\":{\"title\":\"Image check\"},\"data\":{\"description\":\"Delivered from the image\"}}")"
[ "$code" = "201" ] || fail "publishing answered $code"
html="$(curl -sf -H 'Accept: text/html' "http://localhost:$PORT/api/v1/pages/$PAGE_ID")" || fail "the published page is not delivered"
grep -q "Delivered from the image" <<<"$html" || fail "the published page lacks its content"
echo "   page published and delivered"

docker exec "$NAME" test -s /data/content.sqlite || fail "no content database under /data"
echo "   content written under /data"

user="$(docker exec "$NAME" stat -c '%U' /proc/1)"
[ "$user" != "root" ] || fail "the server runs as root"
echo "   server process user: $user"

echo "3. docker stop"
start="$(date +%s%N)"
docker stop -t 10 "$NAME" >/dev/null
elapsed_ms=$(( ($(date +%s%N) - start) / 1000000 ))
exit_code="$(docker inspect --format '{{.State.ExitCode}}' "$NAME")"
[ "$exit_code" = "0" ] || fail "exit code $exit_code after docker stop"
[ "$elapsed_ms" -lt 9000 ] || fail "docker stop took $elapsed_ms ms"
echo "   stopped by itself in $elapsed_ms ms, exit code 0"

echo "All image checks passed"
