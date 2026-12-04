#!/bin/sh
# Builds the static site against a running OvertCMS Core, then serves it.
# Restart the container to pick up newly published content.
set -eu

core="${OVERTCMS_URL%/}"
echo "Waiting for OvertCMS Core at ${core} ..."
tries=0
until wget -q -O /dev/null "${core}/readyz"; do
  tries=$((tries + 1))
  if [ "$tries" -ge 90 ]; then
    echo "OvertCMS Core did not become ready at ${core}/readyz" >&2
    exit 1
  fi
  sleep 2
done

npm run build:static
exec npx astro preview --host "${HOST:-0.0.0.0}" --port "${PORT:-4321}"
