import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cors, createShare, deleteShare, preflight, readShare, reportShare, reportTokenFromPath, tokenFromPath, updateShare } from './lib/shares.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 8787;
const files = new Map([
  ['/index.html', 'text/html; charset=utf-8'],
  ['/privacy.html', 'text/html; charset=utf-8'],
  ['/app.js', 'text/javascript; charset=utf-8'],
  ['/tailwind.config.js', 'text/javascript; charset=utf-8']
]);

function webRequest(req, body) {
  const host = req.headers.host || '127.0.0.1';
  return new Request('http://' + host + req.url, {
    method: req.method,
    headers: req.headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body
  });
}

function send(res, response) {
  const headers = {};
  response.headers.forEach((value, key) => {
    headers[key] = value;
  });
  res.writeHead(response.status, headers);
  response.arrayBuffer().then((buffer) => {
    res.end(Buffer.from(buffer));
  });
}

function sendFile(res, filePath, type) {
  res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
  createReadStream(filePath).pipe(res);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const request = webRequest(req, body);

    const token = tokenFromPath(pathname);
    const reportToken = reportTokenFromPath(pathname);
    if (req.method === 'OPTIONS' && (pathname === '/api/shares' || token || reportToken)) {
      send(res, preflight(request));
      return;
    }
    if (req.method === 'POST' && pathname === '/api/shares') {
      send(res, cors(await createShare(request), request));
      return;
    }
    if (reportToken && req.method === 'POST') {
      send(res, cors(await reportShare(request, reportToken), request));
      return;
    }
    if (token && req.method === 'GET') {
      send(res, cors(await readShare(token), request));
      return;
    }
    if (token && req.method === 'PUT') {
      send(res, cors(await updateShare(request, token), request));
      return;
    }
    if (token && req.method === 'DELETE') {
      send(res, cors(await deleteShare(request, token), request));
      return;
    }
    if (req.method === 'GET' && /^\/share\/[A-Za-z0-9_-]{20,80}\/?$/.test(pathname)) {
      sendFile(res, path.join(root, 'index.html'), 'text/html; charset=utf-8');
      return;
    }
    const page = pathname === '/' ? '/index.html' : pathname;
    const type = files.get(page);
    const filePath = path.join(root, page.replace(/^\//, ''));
    if (type && existsSync(filePath) && statSync(filePath).isFile() && filePath.startsWith(root)) {
      sendFile(res, filePath, type);
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (err) {
    console.error('share server failed');
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ error: 'unavailable' }));
  }
});

const passenger = globalThis.PhusionPassenger;
if (passenger) {
  passenger.configure({ autoInstall: false });
  server.listen('passenger');
} else {
  const host = process.env.HOST || '127.0.0.1';
  server.listen(port, host, () => {
    console.log('Note Sync listening on http://' + host + ':' + port);
  });
}
