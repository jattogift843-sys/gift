/*
 * Lets the site be installed as an app. It stores nothing: every page and balance still comes live from the
 * server. All it adds is a clear message when the phone is offline.
 */
const OFFLINE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
  + '<title>No connection</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#05070d;color:#e8edf6;font:16px system-ui,sans-serif;text-align:center;padding:24px">'
  + '<div><h2>No internet connection</h2><p style="color:#aab6cc">Check your data or Wi-Fi, then try again.</p>'
  + '<button onclick="location.reload()" style="padding:12px 24px;border:0;border-radius:10px;background:#00e0a4;color:#04210f;font-weight:700">Try again</button></div>';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return; // everything else goes to the network as usual
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
