#!/bin/sh
# Applies the selected client template's schema and imports its seed into a fresh stack.
# Runs before Core starts. Leaves the database untouched once it has any post types.
set -eu

db="${OVERTCMS_DB_DSN:-/data/overtcms.db}"
schema=/template/schema/schema.json
seed=/template/schema/seed.ndjson

if [ ! -f "$schema" ]; then
  echo "bootstrap: $schema not found. Set CLIENT to a folder under clients/." >&2
  exit 1
fi

count=0
if [ -s "$db" ]; then
  if ! pulled="$(overtcms schema pull --db-driver=sqlite --db-dsn="$db")"; then
    echo "bootstrap: could not read the existing database at $db" >&2
    exit 1
  fi
  count="$(printf '%s' "$pulled" | jq '.postTypes // [] | length')"
fi

if [ "$count" -gt 0 ]; then
  echo "bootstrap: database already has $count post type(s); leaving schema and content untouched."
  exit 0
fi

echo "bootstrap: applying $schema"
overtcms schema apply --db-driver=sqlite --db-dsn="$db" --file "$schema"

if [ -f "$seed" ]; then
  echo "bootstrap: importing $seed"
  overtcms import --db-driver=sqlite --db-dsn="$db" --in "$seed"
fi

echo "bootstrap: done"
