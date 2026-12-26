#!/bin/sh
# Entrypoint of the server image. Uses the template set at /srv/set and the bundle at
# /srv/bundle when they are there and TEMPLATE_SET or TEMPLATE_BUNDLE do not name others;
# without a set the server starts with its default set. Node replaces the shell (exec), so
# signals reach the server directly.
set -e

# A manifest in any accepted name marks a set (template-set.json, .yaml or .yml)
if [ -z "${TEMPLATE_SET:-}" ]; then
  for manifest in /srv/set/template-set.json /srv/set/template-set.yaml /srv/set/template-set.yml; do
    if [ -f "$manifest" ]; then
      export TEMPLATE_SET=/srv/set
      break
    fi
  done
fi

if [ -z "${TEMPLATE_BUNDLE:-}" ] && [ -d /srv/bundle ]; then
  export TEMPLATE_BUNDLE=/srv/bundle
fi

exec node /app/src/index.js "$@"
