import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const staging = await mkdtemp(path.join(tmpdir(), 'note-sync-host-'));
const out = path.join(root, 'deploy', 'note-sync-hostafrica.zip');

const files = [
  'server.mjs',
  'index.html',
  'app.js',
  'privacy.html',
  'tailwind.config.js',
  'lib/db.mjs',
  'lib/shares.mjs',
  'db/hostafrica-bootstrap.sql',
  'infra/hostafrica/.env.example',
  'infra/hostafrica/README.md',
  'infra/hostafrica/passenger.htaccess',
  'scripts/hostafrica-apply-on-server.sh'
];

await mkdir(path.join(root, 'deploy'), { recursive: true });
for (const file of files) {
  const target = path.join(staging, file);
  await mkdir(path.dirname(target), { recursive: true });
  await cp(path.join(root, file), target);
}

await writeFile(path.join(staging, 'package.json'), JSON.stringify({
  name: 'note-sync',
  private: true,
  description: 'Note Sync site and share server for HostAfrica.',
  scripts: { start: 'node server.mjs' },
  dependencies: { mysql2: '^3.14.1' }
}, null, 2) + '\n');

await cp(path.join(root, 'infra/hostafrica/passenger.htaccess'), path.join(staging, '.htaccess'));

await rm(out, { force: true });
await new Promise((resolve, reject) => {
  const child = spawn('zip', ['-r', '-q', out, '.'], { cwd: staging });
  child.on('error', reject);
  child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('zip failed'))));
});
await rm(staging, { recursive: true, force: true });
console.log('Wrote ' + path.relative(root, out));
