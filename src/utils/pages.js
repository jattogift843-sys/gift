/**
 * Fast page loads. Each release gives its scripts and styles a new address (?v=…), so a browser can keep them
 * for good and open them without asking the server again; only the small HTML page is checked on a refresh.
 * A release can never mix old and new files, because the new HTML points only at new addresses.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/index.js';

const production = config.env === 'production';
let version = null;
const rendered = new Map();

function assetVersion() {
  if (version && production) return version;
  const hash = crypto.createHash('sha1');
  for (const root of [config.paths.site, config.paths.app]) {
    for (const dir of ['assets/js', 'assets/css']) {
      const full = path.join(root, dir);
      if (!fs.existsSync(full)) continue;
      for (const name of fs.readdirSync(full).sort()) hash.update(name).update(fs.readFileSync(path.join(full, name)));
    }
  }
  version = hash.digest('hex').slice(0, 10);
  return version;
}

/** config.js is a few lines every page waits for, so it travels inside the page instead of as a second request. */
function inlineConfig(html) {
  // the same file /config.js answers with here (the public site's copy wins)
  const source = path.join(config.paths.site, 'config.js');
  if (!fs.existsSync(source)) return html;
  const code = fs.readFileSync(source, 'utf8');
  return html.replace('<script src="/config.js"></script>', () => `<script>\n${code}</script>`);
}

function render(file) {
  if (production && rendered.has(file)) return rendered.get(file);
  const v = assetVersion();
  const core = `/assets/js/core.js?v=${v}`;
  const head = `\n  <script type="importmap">${JSON.stringify({ imports: { '/assets/js/core.js': core } })}</script>`
    + `\n  <link rel="modulepreload" href="${core}" />`;
  const html = inlineConfig(fs.readFileSync(file, 'utf8'))
    .replace(/((?:src|href)=")(\/assets\/(?:js|css)\/[\w.-]+)(")/g, (_m, a, url, z) => `${a}${url}?v=${v}${z}`)
    .replace(/<meta charset=[^>]*>/i, (meta) => meta + head);
  rendered.set(file, html);
  return html;
}

function pageFile(urlPath) {
  const name = urlPath === '/' ? 'index' : urlPath.slice(1).replace(/\.html$/, '');
  if (!/^[\w-]+$/.test(name)) return null;
  return [config.paths.site, config.paths.app].map((root) => path.join(root, `${name}.html`)).find((f) => fs.existsSync(f)) || null;
}

export function sendPage(res, file) {
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(render(file));
}

/** Serves the HTML pages (/, /app, /admin, /login, /register). */
export function pages(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const file = pageFile(req.path);
  return file ? sendPage(res, file) : next();
}

/** Cache rules for the files the pages use. */
export function assetHeaders(res, filePath) {
  if (/\.(js|css)$/i.test(filePath)) {
    if (res.req.query.v === assetVersion()) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (/\.mp4$/i.test(filePath)) {
    res.setHeader('Cache-Control', 'public, max-age=86400');
  } else if (/\.(svg|png|jpe?g|webp|woff2?)$/i.test(filePath)) {
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
  }
}
