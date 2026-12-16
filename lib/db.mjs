import { readFile } from 'node:fs/promises';

const cache = globalThis;

function mysqlSettings() {
  const url = process.env.DATABASE_URL?.trim() ?? '';
  if (url.startsWith('mysql://') || url.startsWith('mysql2://')) return { url };
  const user = process.env.DB_USER?.trim() ?? '';
  const database = process.env.DB_NAME?.trim() ?? '';
  const socketPath = process.env.DB_SOCKET?.trim() ?? '';
  const host = process.env.DB_HOST?.trim() ?? '';
  if (!user || !database || (!host && !socketPath)) return null;
  return {
    host: host || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user,
    password: process.env.DB_PASSWORD ?? '',
    database,
    socketPath: socketPath || undefined,
    connectionLimit: Number(process.env.DB_POOL_MAX) || 5,
    charset: 'utf8mb4',
    timezone: 'Z'
  };
}

function postgresUrl() {
  if (mysqlSettings()) return '';
  const url = process.env.DATABASE_URL?.trim() ?? '';
  if (!url || url.startsWith('mysql://') || url.startsWith('mysql2://')) return '';
  return url;
}

function toMysql(text, params) {
  const ordered = [];
  const sqlText = text.replace(/\$(\d+)/g, (_, index) => {
    ordered.push(params[Number(index) - 1]);
    return '?';
  });
  return { sqlText, ordered };
}

async function mysqlPool() {
  if (!cache.folioMysql) {
    const starting = (async () => {
      const imported = await import('mysql2/promise');
      const mysql = imported.createPool ? imported : imported.default;
      const settings = mysqlSettings();
      const pool = settings.url ? mysql.createPool(settings.url) : mysql.createPool(settings);
      const ddl = await readFile(new URL('../db/hostafrica-bootstrap.sql', import.meta.url), 'utf8');
      const statements = ddl
        .split(/;\s*(?:\n|$)/)
        .map((part) => part.replace(/--[^\n]*/g, '').trim())
        .filter(Boolean);
      const connection = await pool.getConnection();
      try {
        for (const statement of statements) await connection.query(statement);
      } finally {
        connection.release();
      }
      return pool;
    })().catch((error) => {
      cache.folioMysql = undefined;
      throw error;
    });
    cache.folioMysql = starting;
  }
  return cache.folioMysql;
}

async function pgPool() {
  if (!cache.folioDbPool) {
    const starting = import('pg').then((imported) => {
      const Pool = imported.Pool || imported.default?.Pool;
      return new Pool({ connectionString: postgresUrl(), max: 5 });
    }).catch((error) => {
      cache.folioDbPool = undefined;
      throw error;
    });
    cache.folioDbPool = starting;
  }
  return cache.folioDbPool;
}

async function localDb() {
  if (process.env.NODE_ENV === 'production') throw new Error('database is not configured');
  if (!cache.folioDbLocal) {
    cache.folioDbLocal = startLocal().catch((error) => {
      cache.folioDbLocal = undefined;
      throw error;
    });
  }
  return cache.folioDbLocal;
}

async function startLocal() {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite(process.env.NODE_ENV === 'production' ? undefined : '.pglite');
  try {
    await db.exec('create table if not exists schema_migrations (name text primary key)');
    const done = new Set((await db.query('select name from schema_migrations')).rows.map((row) => row.name));
    const { readdir } = await import('node:fs/promises');
    const files = (await readdir('migrations').catch(() => [])).filter((file) => file.endsWith('.sql')).sort();
    for (const file of files.filter((name) => !done.has(name))) {
      const migration = await readFile(`migrations/${file}`, 'utf8');
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query('insert into schema_migrations (name) values ($1)', [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

export async function sql(text, params = []) {
  if (mysqlSettings()) {
    const { sqlText, ordered } = toMysql(text, params);
    const [result] = await (await mysqlPool()).query(sqlText, ordered);
    return Array.isArray(result) ? result : [];
  }
  if (postgresUrl()) return (await (await pgPool()).query(text, params)).rows;
  return (await (await localDb()).query(text, params)).rows;
}

export async function change(text, params = []) {
  if (mysqlSettings()) {
    const { sqlText, ordered } = toMysql(text, params);
    const [result] = await (await mysqlPool()).query(sqlText, ordered);
    return Number(result.affectedRows || 0);
  }
  if (postgresUrl()) return Number((await (await pgPool()).query(text, params)).rowCount || 0);
  return Number((await (await localDb()).query(text, params)).affectedRows || 0);
}
