import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [html, manifestRaw, main, sw, app, installButton] = await Promise.all([
  read('index.html'),
  read('public/manifest.json'),
  read('src/main.jsx'),
  read('public/sw.js'),
  read('src/App.jsx'),
  read('src/components/InstallButton.jsx'),
]);
const manifest = JSON.parse(manifestRaw);

test('PWA manifest has installability fields and both required icon sizes', () => {
  for (const key of ['name', 'short_name', 'start_url', 'display', 'background_color', 'theme_color']) {
    assert.ok(manifest[key], `manifest.${key} is required`);
  }
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  for (const size of ['192x192', '512x512']) {
    assert.ok(manifest.icons.some((icon) => icon.sizes === size && icon.type === 'image/png'));
  }
});

test('document head exposes canonical SEO, Open Graph and Twitter metadata', () => {
  assert.match(html, /<title>[^<]+<\/title>/i);
  assert.match(html, /<meta name="description" content="[^"]+"/i);
  assert.match(html, /<link rel="canonical" href="https:\/\//i);
  for (const property of ['og:type', 'og:url', 'og:title', 'og:description', 'og:image']) {
    assert.match(html, new RegExp(`property=["']${property}["']`, 'i'));
  }
  for (const name of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) {
    assert.match(html, new RegExp(`name=["']${name}["']`, 'i'));
  }
  assert.match(html, /summary_large_image/);
});

test('service worker registration is limited to secure contexts and localhost', () => {
  assert.match(main, /isSecureContext|location\.protocol/);
  assert.match(main, /localhost|127\.0\.0\.1/);
  assert.match(main, /serviceWorker\.register/);
});

test('service worker leaves API requests to the Worker without interception', () => {
  assert.match(sw, /pathname\.startsWith\(['"]\/api\/['"]\)/);
});

test('install UI supports iOS instructions and standalone/appinstalled suppression', () => {
  assert.match(installButton, /beforeinstallprompt/);
  assert.match(installButton, /appinstalled/);
  assert.ok(installButton.includes('navigator.standalone'));
  assert.match(installButton, /display-mode.*standalone/);
  assert.match(installButton, /Add to Home Screen/);
  assert.match(app, /InstallButton/);
});
test('unknown application paths render the dedicated 404 page', async () => {
  assert.match(app, /NotFoundPage/);
  assert.match(app, /window\.location\.pathname/);
  const notFound = await read('src/pages/NotFoundPage.jsx');
  assert.match(notFound, /Halaman tidak ditemukan/);
  assert.match(notFound, /href=["']\/["']/);
  assert.match(notFound, /Kembali ke Beranda/);
});
