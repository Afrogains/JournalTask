import { randomBytes } from 'node:crypto';
import { change, sql } from './db.mjs';

const TOKEN_RE = /^[A-Za-z0-9_-]{20,80}$/;
const MAX_HTML = 60000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  });
}

function fail(status, error) {
  return json({ error }, status);
}

function clip(value, max) {
  return String(value ?? '').replace(/\u0000/g, '').slice(0, max);
}

function payload(body) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(body && body.date) ? body.date : new Date().toISOString().slice(0, 10);
  return {
    title: clip(body && body.title, 200),
    bodyHtml: clip(body && body.bodyHtml, MAX_HTML),
    date,
    section: body && body.section === 'work' ? 'work' : 'personal',
    author: clip(body && body.author, 40) || 'Someone'
  };
}

function mapRow(row) {
  return {
    token: row.token,
    title: row.title,
    bodyHtml: row.body_html,
    date: row.note_date,
    section: row.section === 'work' ? 'work' : 'personal',
    revision: Number(row.revision),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at || ''),
    updatedBy: row.updated_by || 'Someone'
  };
}

const APP_ORIGIN = 'https://localhost';

function allowsWrite(request) {
  if (request.headers.get('x-folio-share') !== '1') return false;
  const site = request.headers.get('sec-fetch-site');
  if (!site || site === 'same-origin' || site === 'none') return true;
  return site === 'cross-site' && request.headers.get('origin') === APP_ORIGIN;
}

export function cors(response, request) {
  const origin = request && request.headers.get('origin');
  if (origin !== APP_ORIGIN) return response;
  const headers = new Headers(response.headers);
  headers.set('access-control-allow-origin', APP_ORIGIN);
  headers.set('access-control-allow-headers', 'content-type, x-folio-share');
  headers.set('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS');
  headers.set('access-control-max-age', '600');
  headers.set('vary', 'Origin');
  return new Response(response.body, { status: response.status, headers });
}

export function preflight(request) {
  if (request.headers.get('origin') !== APP_ORIGIN) return fail(403, 'forbidden');
  return cors(new Response(null, { status: 204 }), request);
}

function newToken() {
  return randomBytes(18).toString('base64url');
}

export function tokenFromPath(pathname) {
  const match = /^\/api\/shares\/([A-Za-z0-9_-]{20,80})\/?$/.exec(pathname || '');
  return match ? match[1] : '';
}

export function reportTokenFromPath(pathname) {
  const match = /^\/api\/shares\/([A-Za-z0-9_-]{20,80})\/report\/?$/.exec(pathname || '');
  return match ? match[1] : '';
}

export async function createShare(request) {
  if (!allowsWrite(request)) return fail(403, 'forbidden');
  let body;
  try {
    body = await request.json();
  } catch (err) {
    return fail(400, 'invalid');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'invalid');
  const note = payload(body);
  const counted = await sql('select count(*) as total from shared_notes');
  if (Number(counted[0] && counted[0].total) >= 2000) return fail(429, 'full');
  const token = newToken();
  await change(
    'insert into shared_notes (token, title, body_html, note_date, section, revision, updated_by) values ($1, $2, $3, $4, $5, 1, $6)',
    [token, note.title, note.bodyHtml, note.date, note.section, note.author]
  );
  return json({ token, revision: 1, path: '/share/' + token });
}

export async function readShare(token) {
  if (!TOKEN_RE.test(token || '')) return fail(404, 'not_found');
  const rows = await sql(
    'select token, title, body_html, note_date, section, revision, updated_at, updated_by from shared_notes where token = $1',
    [token]
  );
  if (!rows.length) return fail(404, 'not_found');
  return json(mapRow(rows[0]));
}

export async function updateShare(request, token) {
  if (!TOKEN_RE.test(token || '')) return fail(404, 'not_found');
  if (!allowsWrite(request)) return fail(403, 'forbidden');
  let body;
  try {
    body = await request.json();
  } catch (err) {
    return fail(400, 'invalid');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'invalid');
  const note = payload(body);
  const revision = Number(body.revision);
  if (!Number.isInteger(revision) || revision < 1) return fail(400, 'invalid');
  const changed = await change(
    `update shared_notes
     set title = $1, body_html = $2, note_date = $3, section = $4, revision = revision + 1, updated_at = now(), updated_by = $5
     where token = $6 and revision = $7`,
    [note.title, note.bodyHtml, note.date, note.section, note.author, token, revision]
  );
  const saved = changed
    ? await sql('select revision, updated_at, updated_by from shared_notes where token = $1', [token])
    : [];
  if (saved.length) {
    return json({
      token,
      revision: Number(saved[0].revision),
      updatedAt: saved[0].updated_at instanceof Date ? saved[0].updated_at.toISOString() : String(saved[0].updated_at || ''),
      updatedBy: saved[0].updated_by || note.author
    });
  }
  const current = await sql(
    'select token, title, body_html, note_date, section, revision, updated_at, updated_by from shared_notes where token = $1',
    [token]
  );
  if (!current.length) return fail(404, 'not_found');
  return json({ error: 'conflict', note: mapRow(current[0]) }, 409);
}

export async function deleteShare(request, token) {
  if (!TOKEN_RE.test(token || '')) return fail(404, 'not_found');
  if (!allowsWrite(request)) return fail(403, 'forbidden');
  const removed = await change('delete from shared_notes where token = $1', [token]);
  if (!removed) return fail(404, 'not_found');
  return json({ ok: true });
}

export async function reportShare(request, token) {
  if (!TOKEN_RE.test(token || '')) return fail(404, 'not_found');
  if (!allowsWrite(request)) return fail(403, 'forbidden');
  let body;
  try {
    body = await request.json();
  } catch (err) {
    return fail(400, 'invalid');
  }
  const reason = clip(body && body.reason, 80);
  if (reason !== 'Spam' && reason !== 'Not appropriate') return fail(400, 'invalid');
  const found = await sql('select token from shared_notes where token = $1', [token]);
  if (!found.length) return fail(404, 'not_found');
  const counted = await sql('select count(*) as total from share_reports where token = $1', [token]);
  if (Number(counted[0] && counted[0].total) >= 20) return json({ ok: true });
  await change('insert into share_reports (token, reason) values ($1, $2)', [token, reason]);
  return json({ ok: true });
}
