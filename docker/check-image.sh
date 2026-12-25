#!/usr/bin/env bash
# Checks a built server image the way an operator runs it:
#   docker/check-image.sh [image]   (default fortlet-server:check)
# - without API_KEY, or with one shorter than 32 characters, the container does not start and
#   names the setting
# - with a key and the example set mounted read-only (root filesystem read-only too) it becomes
#   healthy, a page published through the API is delivered, and the content is written under /data
# - the server process does not run as root
# - docker stop ends the container by itself (exit 0) well within the 10 s stop timeout
# - with BACKEND_PORT the backend API answers only on that port, and pages only on the public one
# - the image contains no package manager (npm, npx, corepack, yarn)
# - with a set in Pug it starts with the default set and names the package pug; an image derived
#   from it, with engines/ copied from a build stage that installed pug, activates that set, and
#   the server's own packages stay as they are
set -euo pipefail

IMAGE="${1:-fortlet-server:check}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="fortlet-image-check-$$"
PORT="${CHECK_PORT:-18080}"
BACKEND_PORT_ON_HOST="${CHECK_BACKEND_PORT:-18081}"
KEY="image-check-key-0123456789abcdef0123456789"
PAGE_ID="3f1d2c4b-5a6e-4f70-8b91-a2c3d4e5f607"

fail() { echo "FAIL: $*" >&2; docker logs "$NAME" 2>&1 | tail -20 >&2 || true; exit 1; }
DERIVED="fortlet-image-check-pug-$$"
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; docker rmi -f "$DERIVED" >/dev/null 2>&1 || true; }
trap cleanup EXIT

echo "1. Without API_KEY"
if output="$(docker run --rm "$IMAGE" 2>&1)"; then
  fail "the container started without API_KEY"
fi
grep -q "API_KEY" <<<"$output" || fail "the message does not name API_KEY: $output"
echo "   refused: $(tail -1 <<<"$output" | sed 's/\x1b\[[0-9;]*m//g' | cut -c1-100)"

echo "1b. With an API_KEY shorter than 32 characters"
if output="$(docker run --rm -e API_KEY=short-key "$IMAGE" 2>&1)"; then
  fail "the container started with a short API_KEY"
fi
grep -q "API_KEY: must have at least 32 characters" <<<"$output" || fail "the message does not name the minimum: $output"
grep -q "short-key" <<<"$output" && fail "the message contains the key: $output"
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

# Waits until the container is healthy
healthy() {
  local status=""
  for _ in $(seq 60); do
    status="$(docker inspect --format '{{.State.Health.Status}}' "$NAME")"
    [ "$status" = "healthy" ] && return 0
    [ "$(docker inspect --format '{{.State.Running}}' "$NAME")" = "true" ] || fail "the container stopped"
    sleep 1
  done
  fail "not healthy after 60 s: $status"
}

# The server's own packages: path and version of every package below /app/node_modules
packages() {
  docker run --rm --entrypoint node "$1" -e '
    const fs = require("fs"), path = require("path");
    const walk = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
      const location = path.join(directory, entry.name);
      if (!entry.isDirectory()) return [];
      if (entry.name.startsWith("@")) return walk(location);
      if (!fs.existsSync(path.join(location, "package.json"))) return [];
      const nested = path.join(location, "node_modules");
      return [location + "@" + require(path.join(location, "package.json")).version, ...(fs.existsSync(nested) ? walk(nested) : [])];
    });
    console.log(walk("/app/node_modules").sort().join("\n"));'
}

echo "3b. With the backend API on a port of its own (BACKEND_PORT)"
docker rm -f "$NAME" >/dev/null
docker run -d --name "$NAME" -e API_KEY="$KEY" -e BACKEND_PORT=8081 \
  -p "$PORT:8080" -p "$BACKEND_PORT_ON_HOST:8081" \
  -v "$ROOT/examples/example-set:/srv/set:ro" "$IMAGE" >/dev/null
healthy
page='{"id":"'"$PAGE_ID"'","slug":"image-check","name":"Image check","metadata":{"title":"Image check"},"data":{"description":"Written through the backend port"}}'
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://localhost:$PORT/api/v1/backend/pages" \
  -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d "$page")"
[ "$code" = "404" ] || fail "the backend API answered $code on the public port"
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://localhost:$BACKEND_PORT_ON_HOST/api/v1/backend/pages" \
  -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d "$page")"
[ "$code" = "201" ] || fail "publishing on the backend port answered $code"
html="$(curl -sf -H 'Accept: text/html' "http://localhost:$PORT/api/v1/pages/$PAGE_ID")" || fail "the page is not delivered on the public port"
grep -q "Written through the backend port" <<<"$html" || fail "the delivered page lacks its content"
code="$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$BACKEND_PORT_ON_HOST/api/v1/pages/$PAGE_ID")"
[ "$code" = "404" ] || fail "the backend port delivered a page ($code)"
echo "   backend API only on its port, page delivered on the public port"

echo "3c. No package manager"
for tool in npm npx corepack yarn yarnpkg; do
  if docker run --rm --entrypoint sh "$IMAGE" -c "command -v $tool" >/dev/null 2>&1; then
    fail "the image contains $tool"
  fi
done
echo "   npm, npx, corepack and yarn are not in the image"

echo "4. A set in Pug without the engine"
docker rm -f "$NAME" >/dev/null
docker run -d --name "$NAME" -e API_KEY="$KEY" -p "$PORT:8080" \
  -v "$ROOT/examples/pug-set:/srv/set:ro" "$IMAGE" >/dev/null
healthy
set_name="$(curl -sf "http://localhost:$PORT/api/v1/version")"
grep -q '"name":"default"' <<<"$set_name" || fail "the default set is not active: $set_name"
log="$(docker logs "$NAME" 2>&1)"
grep -q 'needs the package "pug"' <<<"$log" || fail "the log does not name the package pug"
echo "   default set active, the log names the package pug"

echo "5. An image derived with pug, installed in a build stage"
# The same base image as the Dockerfile, which has npm
BASE="$(sed -n 's/^FROM \([^ ]*\) AS dependencies$/\1/p' "$ROOT/Dockerfile")"
printf 'FROM %s AS engines\nWORKDIR /engines\nCOPY --from=%s /app/engines/package.json ./\nRUN npm install --ignore-scripts --no-audit --no-fund pug@3\n\nFROM %s\nCOPY --from=engines /engines/ /app/engines/\n' \
  "$BASE" "$IMAGE" "$IMAGE" | docker build -q -t "$DERIVED" - >/dev/null || fail "the derived image could not be built"
[ "$(packages "$IMAGE")" = "$(packages "$DERIVED")" ] || fail "installing pug changed the server's own packages"
echo "   the server's own packages are unchanged ($(packages "$IMAGE" | wc -l | tr -d ' ') packages)"
docker rm -f "$NAME" >/dev/null
docker run -d --name "$NAME" -e API_KEY="$KEY" -p "$PORT:8080" \
  -v "$ROOT/examples/pug-set:/srv/set:ro" "$DERIVED" >/dev/null
healthy
set_name="$(curl -sf "http://localhost:$PORT/api/v1/version")"
grep -q '"name":"pug-example"' <<<"$set_name" || fail "the Pug set is not active: $set_name"
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://localhost:$PORT/api/v1/backend/pages" \
  -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' \
  -d "{\"id\":\"$PAGE_ID\",\"isRoot\":true,\"name\":\"Pug check\",\"metadata\":{\"title\":\"Rendered from Pug\"}}")"
[ "$code" = "201" ] || fail "publishing answered $code"
html="$(curl -sf -H 'Accept: text/html' "http://localhost:$PORT/")" || fail "the page is not delivered"
grep -q "Rendered with Pug" <<<"$html" || fail "the page is not rendered with the Pug set"
echo "   Pug set active, page rendered with it"

echo "All image checks passed"
