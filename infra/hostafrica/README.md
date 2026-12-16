# Note Sync on HostAfrica

Use the same HostAfrica account as Stories of Islam.

| Item | Value |
| --- | --- |
| Account IP | `102.68.98.148` |
| MySQL database | `afroclov_NoteSync` |
| MySQL user | `afroclov_NoteSync` |
| MySQL socket | `/var/lib/mysql/mysql.sock` |
| App folder | `notesync` |
| Startup file | `server.mjs` |

Shared MySQL on this account is reachable as `localhost` through that socket. It is not open to the public internet.

## 1. Database

1. cPanel → MySQL Databases.
2. Create database `NoteSync`. cPanel stores it as `afroclov_NoteSync`.
3. Create user `NoteSync` and add it to that database with all privileges.
4. phpMyAdmin → `afroclov_NoteSync` → Import → `db/hostafrica-bootstrap.sql`.

The Node app also creates those tables on startup when `DB_USER` and `DB_NAME` are set.

## 2. Addon domain

In cPanel, add the domain you want for Note Sync on this same account. Point its document root at the `notesync` application folder (or at `domains/<domain>/public_html` if you upload the app there).

DNS A record for that domain: `102.68.98.148`.

## 3. Node.js app

cPanel → Setup Node.js App:

- Node.js version: 20 or newer
- Application root: `notesync`
- Application URL: the addon domain
- Application startup file: `server.mjs`
- Environment variables from `infra/hostafrica/.env.example`, including `DB_PASSWORD`

Then run NPM Install in that screen and restart the app.

`server.mjs` serves the website and `/api/shares` on the same address. A shared link only works when the page and the API share that address.

## 4. Upload

Build the package, then upload it with the same FTP account used for the other sites:

```bash
node scripts/package-hostafrica.mjs
HOSTAFRICA_FTP_USER=... HOSTAFRICA_FTP_PASSWORD=... \
  HOSTAFRICA_FTP_REMOTE_DIR=/notesync \
  bash scripts/hostafrica-ftp-deploy.sh
```

If the addon domain’s document root is `public_html`, set `HOSTAFRICA_FTP_REMOTE_DIR` to that folder, for example `/domains/your-domain/public_html`.

On the server, from the application folder:

```bash
bash scripts/hostafrica-apply-on-server.sh
```

## 5. Android and the stores

The website uses its own address for sharing. On the phone app, open Settings → Share server and paste `https://` plus the addon domain, with no path.

Play Console privacy policy URL: `https://<that-domain>/privacy.html`.

Upload `releases/note-sync.aab` to Google Play and `releases/note-sync.apk` to the other stores. Sign later updates with the same upload key.
