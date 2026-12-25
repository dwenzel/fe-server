#!/usr/bin/env bash
# Scans a container image for known vulnerabilities with Trivy, run as a pinned container
# image through the Docker socket. Used before a release image is pushed, nightly on the latest
# release, and by hand:
#
#   docker/scan-image.sh fortlet-server:check
#
# - Fails (exit 1) on vulnerabilities of severity high or critical that have a fixed version,
#   in operating system packages and in Node.js packages of the image.
# - Then reports all known vulnerabilities, fixed or not, of every severity, without failing.
# - Findings listed in .trivyignore (one id per line, with a comment giving the reason and an
#   expiry, see the contributor documentation) are not counted.
#
# The scanner is pinned by version and digest; updating it is a change of this file. The
# scanner container gets the Docker socket and, read-only, the ignore file; nothing else.
set -euo pipefail

IMAGE="${1:?usage: docker/scan-image.sh <image>}"
TRIVY="aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

args=(--rm -v /var/run/docker.sock:/var/run/docker.sock -v fortlet-trivy-cache:/root/.cache/trivy)
ignore=()
if [ -f "$ROOT/.trivyignore" ]; then
  args+=(-v "$ROOT/.trivyignore:/trivyignore:ro")
  ignore=(--ignorefile /trivyignore)
fi
scan=(image --scanners vuln --pkg-types os,library --quiet)

echo "Vulnerabilities with a fix, high or critical (fail the scan):"
docker run "${args[@]}" "$TRIVY" "${scan[@]}" "${ignore[@]}" \
  --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 "$IMAGE"

echo "All known vulnerabilities (report only):"
docker run "${args[@]}" "$TRIVY" "${scan[@]}" "${ignore[@]}" --exit-code 0 "$IMAGE"
