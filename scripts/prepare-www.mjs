import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const www = path.join(root, 'www');
const fontDir = path.join(www, 'fonts');
const vendorDir = path.join(www, 'vendor');

rmSync(www, { recursive: true, force: true });
mkdirSync(fontDir, { recursive: true });
mkdirSync(vendorDir, { recursive: true });

const weights = [300, 400, 500, 600, 700];
let fontCss = '';
for (const weight of weights) {
  const file = `inter-latin-${weight}-normal.woff2`;
  const source = path.join(root, 'node_modules', '@fontsource', 'inter', 'files', file);
  if (!existsSync(source)) {
    throw new Error('Missing font file ' + file);
  }
  copyFileSync(source, path.join(fontDir, file));
  fontCss += `@font-face{font-family:'Inter';font-style:normal;font-display:swap;font-weight:${weight};src:url("./fonts/${file}") format("woff2");}\n`;
}
writeFileSync(path.join(www, 'fonts.css'), fontCss);

execFileSync(
  path.join(root, 'node_modules', '.bin', 'tailwindcss'),
  ['-c', path.join(root, 'tailwind.config.js'), '-i', path.join(root, 'src', 'tailwind.css'), '-o', path.join(www, 'app.css'), '--minify'],
  { cwd: root, stdio: 'inherit' }
);

const lucideUrl = 'https://unpkg.com/lucide@1.87.0/dist/umd/lucide.min.js';
const lucideDest = path.join(vendorDir, 'lucide.min.js');
execFileSync('curl', ['-fsSL', '-o', lucideDest, lucideUrl], { stdio: 'inherit' });

copyFileSync(path.join(root, 'app.js'), path.join(www, 'app.js'));
copyFileSync(path.join(root, 'privacy.html'), path.join(www, 'privacy.html'));

let html = readFileSync(path.join(root, 'index.html'), 'utf8');
const cdnStart = html.indexOf('  <script src="https://cdn.tailwindcss.com"></script>');
const styleStart = html.indexOf('  <style>', cdnStart);
if (cdnStart < 0 || styleStart < 0) {
  throw new Error('Could not find the Tailwind CDN block in index.html');
}
html = html.slice(0, cdnStart) +
  '  <link rel="stylesheet" href="app.css" />\n' +
  '  <link rel="stylesheet" href="fonts.css" />\n' +
  html.slice(styleStart);
html = html.replace(
  'https://unpkg.com/lucide@1.87.0/dist/umd/lucide.min.js',
  'vendor/lucide.min.js'
);
if (html.includes('cdn.tailwindcss.com') || html.includes('fonts.googleapis.com') || html.includes('unpkg.com')) {
  throw new Error('Bundled page still references a remote stylesheet or script');
}
writeFileSync(path.join(www, 'index.html'), html);
console.log('Prepared offline web bundle in www/');
