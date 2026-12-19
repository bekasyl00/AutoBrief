#!/bin/sh
set -eu
db="autobrief_check_$$"
createdb "$db"
trap 'dropdb "$db"' EXIT
export DATABASE_URL="host=${PGHOST:-/tmp} port=${PGPORT:-5432} user=${PGUSER:-$(whoami)} dbname=$db"
if [ -n "${PGPASSWORD:-}" ]; then export DATABASE_URL="$DATABASE_URL password=$PGPASSWORD"; fi
cargo build --locked
python3 tests/demo.py
legacy="${db}_legacy"
createdb "$legacy"
trap 'dropdb "$legacy"; dropdb "$db"' EXIT
psql -X -q -v ON_ERROR_STOP=1 -d "$legacy" -f migrations/001.sql -f tests/legacy.sql
export DATABASE_URL="$DATABASE_URL dbname=$legacy"
python3 tests/demo.py --legacy
