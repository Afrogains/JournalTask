#!/usr/bin/env bash
# Run this on the HostAfrica server, inside the Note Sync application folder.
# Reads DB_* from the environment or from a .env file in this folder.
# Does not print the database password.
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

if [[ -z "${DB_NAME:-}" || -z "${DB_USER:-}" ]]; then
  echo "Set DB_NAME and DB_USER. See infra/hostafrica/.env.example" >&2
  exit 1
fi

npm install --omit=dev
node --check server.mjs
node --input-type=module -e "import { sql } from './lib/db.mjs'; const rows = await sql('select count(*) as total from shared_notes'); if (!rows.length) process.exit(1); console.log('database ready');"
echo "Restart the Node.js app in cPanel. Startup file: server.mjs"
