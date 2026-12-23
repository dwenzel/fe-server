#!/bin/sh
# Entrypoint of the server image. Uses the template set at /srv/set and the bundle at
# /srv/bundle when they are there and TEMPLATE_SET or TEMPLATE_BUNDLE do not name others;
# without a set the server starts with its default set. Node replaces the shell (exec), so
# signals reach the server directly.
set -e

if [ -z "${TEMPLATE_SET:-}" ] && [ -f /srv/set/template-set.json ]; then
  export TEMPLATE_SET=/srv/set
fi

if [ -z "${TEMPLATE_BUNDLE:-}" ] && [ -d /srv/bundle ]; then
  export TEMPLATE_BUNDLE=/srv/bundle
fi

exec node /app/src/index.js "$@"
