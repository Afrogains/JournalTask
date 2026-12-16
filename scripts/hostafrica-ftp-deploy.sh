#!/usr/bin/env bash
# Upload the Note Sync HostAfrica package to the same account used by the other apps.
# Required:
#   HOSTAFRICA_FTP_USER
#   HOSTAFRICA_FTP_PASSWORD
# Optional:
#   HOSTAFRICA_FTP_HOST        (default: 102.68.98.148)
#   HOSTAFRICA_FTP_PORT        (default: 21)
#   HOSTAFRICA_FTP_REMOTE_DIR  (default: /notesync)
#   HOSTAFRICA_FTP_SECURE      (true|false, default true)
#   ZIP                        path to note-sync-hostafrica.zip
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ZIP="${ZIP:-$ROOT/deploy/note-sync-hostafrica.zip}"
HOST="${HOSTAFRICA_FTP_HOST:-102.68.98.148}"
PORT="${HOSTAFRICA_FTP_PORT:-21}"
REMOTE_DIR="${HOSTAFRICA_FTP_REMOTE_DIR:-/notesync}"
SECURE="${HOSTAFRICA_FTP_SECURE:-true}"
USER="${HOSTAFRICA_FTP_USER:-}"
PASS="${HOSTAFRICA_FTP_PASSWORD:-}"

if [[ -z "$USER" || -z "$PASS" ]]; then
  echo "Set HOSTAFRICA_FTP_USER and HOSTAFRICA_FTP_PASSWORD" >&2
  exit 1
fi
if [[ ! -f "$ZIP" ]]; then
  echo "Missing $ZIP — run: node scripts/package-hostafrica.mjs" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
unzip -qo "$ZIP" -d "$TMP/site"

upload_tree() {
  local local_root="$1"
  (
    cd "$local_root"
    find . -type f | sed 's|^\./||' | while read -r rel; do
      remote_path="${REMOTE_DIR%/}/$rel"
      echo "→ $remote_path"
      if [[ "$SECURE" == "true" ]]; then
        curl -sS --ftp-create-dirs --ssl-reqd --insecure \
          --user "${USER}:${PASS}" \
          --ftp-pasv \
          -T "$rel" \
          "ftp://${HOST}:${PORT}${remote_path}"
      else
        curl -sS --ftp-create-dirs \
          --user "${USER}:${PASS}" \
          --ftp-pasv \
          -T "$rel" \
          "ftp://${HOST}:${PORT}${remote_path}"
      fi
    done
  )
}

echo "Deploying to ftp://${HOST}${REMOTE_DIR} (secure=$SECURE)"
upload_tree "$TMP/site"
echo "Done. In cPanel, restart the Node.js app and open the addon domain."
