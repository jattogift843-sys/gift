/* Shared client helpers for MT5 Smart Market.
 *
 * This file is deployed identically in both frontend bundles (frontend/site and
 * frontend/app). Cross-origin URLs come from window.MT5 (see each bundle's
 * config.js): MT5.apiBase, MT5.siteUrl, MT5.appUrl. Empty = same origin. */

const CFG = (typeof window !== 'undefined' && window.MT5) || {};
export const API_BASE = CFG.apiBase || '/api';
export const SITE_URL = CFG.siteUrl || '';
export const APP_URL = CFG.appUrl || '';

const TOKEN_KEY = 'mt5_token';

export const store = {
  get token() {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set token(v) {
    try { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  },
};

(function adoptTokenFromHash() {
  try {
    const m = /[#&?](?:t|access_token)=([^&]+)/.exec(location.href);
    if (m) {
      const tok = decodeURIComponent(m[1]);
      store.token = tok;
      document.cookie = `token=${encodeURIComponent(tok)}; path=/; max-age=2592000; SameSite=Lax`;
      if (location.hash && location.hash.includes('t=')) {
        history.replaceState(null, '', location.pathname + location.search);
      }
    }
  } catch { /* ignore */ }
})();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- instant pages ----------
 * The last answer to every read is remembered for this tab. A page is drawn from it the moment it is clicked
 * (or refreshed) and the newest figures are fetched quietly behind it. Anything you save or submit wipes it. */
const CACHE_KEY = 'mt5_cache';
const MAX_STALE_MS = 30 * 60000;
// live or must-be-exact data, never served from memory
const NEVER_CACHE = /^\/(trades\/live|market\/quotes|me\/support|admin\/support\/|files|health|me\/transactions\/|admin\/transactions\/|admin\/users\/(?!pending)[^/?]+$)/;
const inflight = new Map();
let generation = 0;

const whoAmI = () => {
  try { return String(JSON.parse(atob(store.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub); } catch { return ''; }
};
const memory = (() => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CACHE_KEY));
    if (saved && saved.who === whoAmI()) return new Map(saved.entries);
  } catch { /* */ }
  return new Map();
})();
let saveTimer = null;
function saveMemory() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    const entries = [...memory].filter(([, v]) => v.json.length < 300000);
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ who: whoAmI(), entries }));
  } catch { /* storage full or blocked: pages still work, just without the head start */ }
}
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { if (saveTimer) saveMemory(); });

export function clearCache() {
  generation += 1;
  memory.clear();
  inflight.clear();
  clearTimeout(saveTimer);
  saveTimer = null;
  try { sessionStorage.removeItem(CACHE_KEY); } catch { /* */ }
  window.dispatchEvent(new Event('mt5:cleared'));
}

/** The remembered answer for a read (or null), without touching the network. */
export function peek(path) {
  const hit = memory.get(path);
  return hit && Date.now() - hit.at < MAX_STALE_MS ? JSON.parse(hit.json) : null;
}

function load(path, opts) {
  if (inflight.has(path)) return inflight.get(path);
  const gen = generation;
  const p = request(path, opts)
    .then((data) => {
      if (gen === generation && data !== undefined) {
        const keep = path === '/auth/me' ? { ...data, token: undefined } : data;
        memory.set(path, { at: Date.now(), json: JSON.stringify(keep) });
        if (!saveTimer) saveTimer = setTimeout(saveMemory, 300);
      }
      return data;
    })
    .finally(() => { if (inflight.get(path) === p) inflight.delete(path); });
  inflight.set(path, p);
  return p;
}

/**
 * Reads answer from memory at once when they can (pass fresh: true to insist on the server); writes always go
 * to the server.
 */
export function api(path, opts = {}) {
  const { method = 'GET', fresh = false } = opts;
  if (method !== 'GET') {
    // marking something as read changes no figures, so it keeps the memory
    if (/\/read(-all)?$/.test(path)) { memory.delete('/me/notifications'); return request(path, opts); }
    clearCache();
    return request(path, opts).finally(clearCache);
  }
  if (NEVER_CACHE.test(path)) return request(path, opts);
  const hit = memory.get(path);
  if (fresh || !hit || Date.now() - hit.at >= MAX_STALE_MS) return load(path, opts);
  if (Date.now() - hit.at > 3000 && !inflight.has(path)) {
    const before = hit.json;
    load(path, { ...opts, silent: true })
      .then(() => {
        const now = memory.get(path);
        if (now && now.json !== before) window.dispatchEvent(new CustomEvent('mt5:updated', { detail: path }));
      })
      .catch(() => {});
  }
  return Promise.resolve(JSON.parse(hit.json));
}

/** Loads the other pages' data in the background, a few at a time, so the first click on them is instant too. */
export async function prefetch(paths) {
  const queue = paths.filter((p) => !peek(p));
  const worker = async () => {
    while (queue.length) await load(queue.shift(), { silent: true }).catch(() => {});
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

/**
 * Redraws the page on screen when newer figures arrive for it — unless you have already started typing on it or
 * a dialog is open, so nothing you are doing is ever wiped. Call the returned function whenever the page changes.
 */
export function keepViewFresh(redraw) {
  let touched = false;
  let timer = null;
  ['input', 'change', 'drop', 'click'].forEach((e) =>
    document.addEventListener(e, (ev) => { if (ev.target.closest?.('.view')) touched = true; }, true));
  const busy = () => touched || !!document.querySelector('.modal-backdrop');
  window.addEventListener('mt5:updated', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (!busy()) redraw(); }, 120);
  });
  return { busy, reset: () => { touched = false; clearTimeout(timer); } };
}

/** Answers a click at once with "Loading…" while the server is fetching what it opens. */
export async function withLoading(promise, text = 'Loading…') {
  const wait = modal(el('div', { class: 'empty' }, text));
  try { return await promise; } finally { wait.close(); }
}

/**
 * API call with built-in resilience. While the server restarts or its database reconnects (a minute at most)
 * reads and sign-in are retried automatically instead of failing at once. Other writes are never retried,
 * so nothing is ever submitted twice.
 */
async function request(path, { method = 'GET', body, silent = false, timeoutMs = 25000 } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (store.token) headers.Authorization = `Bearer ${store.token}`;
  const retryable = method === 'GET' || path === '/auth/login';
  const delays = retryable ? [1500, 4000, 8000] : [];
  let res;
  for (let attempt = 0; ; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      res = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal,
        body: body ? JSON.stringify(body) : undefined,
      });
      // gateway errors = server restarting / database reconnecting → try again shortly
      if ([502, 503, 504].includes(res.status) && attempt < delays.length) { await sleep(delays[attempt]); continue; }
      break;
    } catch (err) {
      if (attempt < delays.length) { await sleep(delays[attempt]); continue; }
      const isTimeout = err?.name === 'AbortError';
      const msg = isTimeout ? 'Request timed out — please check your connection' : 'Network error — is the server running?';
      if (!silent) toast(msg, 'error');
      throw new Error(isTimeout ? 'timeout' : 'network');
    } finally {
      clearTimeout(timer);
    }
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) {
    const msg = json?.error?.message || (res.status >= 502 ? 'The service is restarting — please try again in a moment' : `Request failed (${res.status})`);
    if (!silent) toast(msg, 'error');
    const err = new Error(msg);
    err.status = res.status;
    err.code = json?.error?.code;
    if (res.status === 401) clearCache();
    throw err;
  }
  // sliding session: the server sends a fresh token now and then while the user is active
  if (path === '/auth/me' && json.data?.token) adoptToken(json.data.token);
  return json.data;
}

function adoptToken(tok) {
  store.token = tok;
  try { document.cookie = `token=${encodeURIComponent(tok)}; path=/; max-age=2592000; SameSite=Lax`; } catch { /* */ }
}

/* ---------- currency / format ---------- */
export const fmtMoney = (n, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(n || 0));
export const fmtNum = (n, d = 2) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtDate = (s) => (s ? new Date(s).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtDay = (s) => (s ? new Date(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const timeAgo = (s) => {
  const diff = (Date.now() - new Date(s).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
};

/* ---------- toast ---------- */
export function toast(message, kind = 'info', ms = 4200) {
  let box = document.querySelector('.toasts');
  if (!box) {
    box = document.createElement('div');
    box.className = 'toasts';
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 250); }, ms);
}

/* ---------- inline form error alert ---------- */
export function showFormError(target, message, kind = 'error') {
  let node = typeof target === 'string' ? document.querySelector(target) : target;
  if (!node) return;
  let cleanMsg = String(message || '');
  if (cleanMsg === 'timeout' || cleanMsg === 'TIMEOUT' || cleanMsg.includes('timed out')) {
    cleanMsg = 'Connection timed out — please try signing in again in a moment.';
  }
  const icon = kind === 'warning' || kind === 'warn' ? '⚠️' : (kind === 'info' ? 'ℹ️' : '🚨');
  node.className = `auth-alert ${kind === 'warn' ? 'warning' : kind}`;
  node.innerHTML = `
    <span class="ico">${icon}</span>
    <div class="msg">${cleanMsg}</div>
    <span class="close" title="Dismiss">✕</span>
  `;
  node.classList.remove('hidden');
  node.querySelector('.close')?.addEventListener('click', () => node.classList.add('hidden'));
}
export function clearFormError(target) {
  let node = typeof target === 'string' ? document.querySelector(target) : target;
  if (node) node.classList.add('hidden');
}

/* ---------- dom ---------- */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const el = (tag, props = {}, ...kids) => {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([k, v]) => {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) node.setAttribute(k, v);
  });
  kids.flat().forEach((c) => node.append(c?.nodeType ? c : document.createTextNode(String(c))));
  return node;
};

/**
 * Resolves the signed-in user, or sends the visitor to the sign-in page.
 * Only a definite "not signed in" answer (401 / 403) ever signs anyone out. A slow or restarting server never
 * does — the page waits and keeps retrying instead, so signing in can never bounce you straight back out.
 * With background: true the page is already on screen (drawn from memory), so no waiting screen is put over it.
 */
export async function requireAuth(role, { background = false } = {}) {
  if (idleTooLong()) {
    store.token = null;
    await logout();
    return null;
  }
  let overlay = null;
  const showWaiting = () => {
    if (overlay || background) return;
    overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#05070d;color:#e8edf6;font:15px Inter,system-ui,sans-serif;text-align:center;padding:24px';
    overlay.innerHTML = '<div><div style="font-size:34px;margin-bottom:10px">⏳</div><b>Connecting to the server…</b><div style="opacity:.65;margin-top:8px;max-width:320px">The service is waking up. This can take up to a minute — please wait, you will stay signed in.</div><a href="/login" style="color:#00e0a4;display:inline-block;margin-top:14px;font-size:13px">Sign in again instead</a></div>';
    document.body.append(overlay);
  };
  const goLogin = () => {
    store.token = null;
    clearCache();
    location.href = `${SITE_URL}/login?next=${encodeURIComponent(location.pathname)}`;
  };
  for (let attempt = 0; ; attempt += 1) {
    try {
      const data = await api('/auth/me', { silent: true, timeoutMs: 30000, fresh: true });
      const user = data.user;
      overlay?.remove();
      if (role && user.role !== role) {
        location.href = user.role === 'admin' ? '/admin' : '/app';
        return null;
      }
      startSessionGuard();
      return user;
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        // right after sign-in the new token can take a moment to be accepted — one more try before giving up
        if (store.token && attempt === 0) { await new Promise((r) => setTimeout(r, 600)); continue; }
        goLogin();
        return null;
      }
      showWaiting();
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

/**
 * Signed in = signed in for as long as you are using the site, however long that is. You are only signed out
 * after you have been inactive for IDLE_MINUTES (any click, key, scroll or touch counts as activity), and the
 * next visit then asks you to sign in again. Active sessions also keep their token fresh in the background.
 */
const IDLE_MINUTES = 60;
const ACTIVE_KEY = 'mt5_last_active';
function idleTooLong() {
  try {
    const last = Number(localStorage.getItem(ACTIVE_KEY));
    return !!last && Date.now() - last > IDLE_MINUTES * 60000;
  } catch { return false; }
}
let guardStarted = false;
function startSessionGuard() {
  if (guardStarted) return;
  guardStarted = true;
  const touch = () => { try { localStorage.setItem(ACTIVE_KEY, String(Date.now())); } catch { /* */ } };
  let lastWrite = 0;
  const onActivity = () => {
    // coming back to a sleeping laptop or phone: the first touch must not revive an expired session
    if (idleTooLong()) return;
    const n = Date.now();
    if (n - lastWrite > 15000) { lastWrite = n; touch(); }
  };
  touch();
  ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel', 'click'].forEach((e) =>
    window.addEventListener(e, onActivity, { passive: true, capture: true }));
  setInterval(async () => {
    if (idleTooLong()) {
      try { toast('You were signed out because you were inactive. Please sign in again.', 'info', 6000); } catch { /* */ }
      await logout();
    }
  }, 30000);
  // keep the session (and the server) warm while the user is active
  setInterval(() => {
    if (document.hidden) return;
    api('/auth/me', { silent: true, fresh: true }).catch(() => {});
  }, 5 * 60000);
}

export async function logout() {
  await api('/auth/logout', { method: 'POST', silent: true }).catch(() => {});
  store.token = null;
  clearCache();
  try { localStorage.removeItem(ACTIVE_KEY); } catch { /* */ }
  location.href = `${SITE_URL}/login`;
}

export function modal(node) {
  const backdrop = el('div', { class: 'modal-backdrop' });
  const card = el('div', { class: 'card modal' });
  card.append(node);
  backdrop.append(card);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });
  document.body.append(backdrop);
  return { close: () => backdrop.remove() };
}

/**
 * In-app confirmation dialog. Native confirm() is blocked in many embedded
 * browsers (it silently returns false), so we never use it. Returns a Promise
 * that resolves true / false.
 */
export function confirmDialog(message, { title = 'Please confirm', confirmText = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    const box = el('div');
    box.innerHTML = `
      <h3>${title}</h3>
      <p class="muted mt-1" style="font-size:13.5px">${message}</p>
      <div class="row mt-3" style="justify-content:flex-end">
        <button class="btn ghost sm" data-x>Cancel</button>
        <button class="btn ${danger ? 'danger' : 'primary'} sm" data-ok>${confirmText}</button>
      </div>`;
    const m = modal(box);
    let done = false;
    const finish = (v) => { if (done) return; done = true; m.close(); resolve(v); };
    box.querySelector('[data-ok]').addEventListener('click', () => finish(true));
    box.querySelector('[data-x]').addEventListener('click', () => finish(false));
    box.closest('.modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target.classList.contains('modal-backdrop')) finish(false);
    });
  });
}

/** In-app text prompt. Resolves the entered string, or null if cancelled. */
export function promptDialog(message, { title = 'Enter a value', placeholder = '', value = '', confirmText = 'OK', multiline = false } = {}) {
  return new Promise((resolve) => {
    const box = el('div');
    box.innerHTML = `
      <h3>${title}</h3>
      <p class="muted mt-1" style="font-size:13.5px">${message}</p>
      <div class="field mt-2">${multiline
        ? `<textarea class="input" rows="3" placeholder="${placeholder}">${value}</textarea>`
        : `<input class="input" placeholder="${placeholder}" value="${value}" />`}</div>
      <div class="row" style="justify-content:flex-end">
        <button class="btn ghost sm" data-x>Cancel</button>
        <button class="btn primary sm" data-ok>${confirmText}</button>
      </div>`;
    const m = modal(box);
    const input = box.querySelector('input, textarea');
    setTimeout(() => input.focus(), 30);
    let done = false;
    const finish = (v) => { if (done) return; done = true; m.close(); resolve(v); };
    box.querySelector('[data-ok]').addEventListener('click', () => finish(input.value));
    box.querySelector('[data-x]').addEventListener('click', () => finish(null));
    box.closest('.modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target.classList.contains('modal-backdrop')) finish(null);
    });
    if (!multiline) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(input.value); });
  });
}

/* ---------- support chat (used by the user's Support screen, the suspended lock-out screen and the admin inbox) ---------- */
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Renders a message thread + composer (text box and screenshot attachments) into `host`.
 * admin=false → the signed-in user's own thread;  admin=true → the thread of `userId`.
 * Keeps itself fresh (polls) for as long as `host` stays in the page.
 */
export function mountSupportChat(host, { admin = false, userId = null, placeholder = 'Write your message…', onLoad, topic, pollMs = 8000, canRead = () => true } = {}) {
  const base = admin ? `/admin/support/${userId}` : '/me/support';
  let files = [];
  let lastKey = '';
  host.innerHTML = `
    <div class="sc">
      <div class="sc-list" aria-live="polite"><div class="empty">Loading…</div></div>
      <form class="sc-form">
        <textarea class="input" name="body" rows="3" maxlength="4000" placeholder="${escHtml(placeholder)}"></textarea>
        <div class="sc-files"></div>
        <div class="sc-actions">
          <label class="btn ghost sm sc-attach">📎 Attach screenshot
            <input type="file" accept="image/*,application/pdf" multiple hidden />
          </label>
          <button class="btn primary sm" type="submit">${admin ? 'Send reply' : 'Send message'}</button>
        </div>
      </form>
    </div>`;
  const list = host.querySelector('.sc-list');
  const form = host.querySelector('.sc-form');
  const fileBox = host.querySelector('.sc-files');
  const picker = host.querySelector('input[type=file]');

  const fileUrl = (a) => `${API_BASE}/files/${a.id}`;
  const bubble = (m) => {
    const mine = admin ? m.sender === 'admin' : m.sender === 'user';
    const att = (m.attachments || []).map((a) => (/^image\//.test(a.mimetype || '')
      ? `<a href="${fileUrl(a)}" target="_blank" rel="noopener"><img class="sc-img" src="${fileUrl(a)}" alt="${escHtml(a.originalName)}" loading="lazy" /></a>`
      : `<a class="sc-doc" href="${fileUrl(a)}" target="_blank" rel="noopener">📄 ${escHtml(a.originalName || 'file')}</a>`)).join('');
    return `<div class="sc-msg ${mine ? 'mine' : 'theirs'}">
      <div class="sc-who">${m.sender === 'admin' ? 'Support' : (admin ? 'User' : 'You')} · ${fmtDate(m.createdAt)}</div>
      ${m.body ? `<div class="sc-body">${escHtml(m.body).replace(/\n/g, '<br>')}</div>` : ''}
      ${att ? `<div class="sc-att">${att}</div>` : ''}
    </div>`;
  };

  async function load() {
    if (!host.isConnected) return false;
    let data;
    try { data = await api(base, { silent: true }); } catch { return true; }
    const key = data.messages.map((m) => m.id).join(',');
    if (key !== lastKey) {
      const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60 || !lastKey;
      lastKey = key;
      list.innerHTML = data.messages.length
        ? data.messages.map(bubble).join('')
        : `<div class="empty">${admin ? 'No messages yet.' : 'No messages yet — tell support what you need help with and they will reply here.'}</div>`;
      if (atEnd) list.scrollTop = list.scrollHeight;
    }
    if (!admin && data.unread && canRead()) api('/me/support/read', { method: 'POST', silent: true }).catch(() => {});
    onLoad?.(data);
    return true;
  }

  const paintFiles = () => {
    fileBox.innerHTML = files.map((f, i) => `<span class="file-chip">📎 ${escHtml(f.name)}<span class="rm" data-i="${i}">✕</span></span>`).join('');
  };
  fileBox.addEventListener('click', (e) => {
    const i = e.target?.dataset?.i;
    if (i !== undefined) { files.splice(Number(i), 1); paintFiles(); }
  });
  picker.addEventListener('change', () => {
    files = files.concat([...picker.files]).slice(0, 4);
    picker.value = '';
    paintFiles();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let body = form.elements.body.value.trim();
    const tag = topic?.();
    if (body && tag) body = `[${tag}] ${body}`;
    if (!body && !files.length) { toast('Write a message or attach a screenshot', 'error'); return; }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const fd = new FormData();
      if (body) fd.append('body', body);
      files.forEach((f) => fd.append('screenshots', f));
      const headers = {};
      if (store.token) headers.Authorization = `Bearer ${store.token}`;
      const res = await fetch(`${API_BASE}${base}`, { method: 'POST', headers, credentials: 'include', body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) { toast(json?.error?.message || 'Could not send', 'error'); return; }
      form.reset(); files = []; paintFiles(); lastKey = '';
      toast(admin ? 'Reply sent' : 'Message sent — support will reply here', 'success');
      await load();
    } catch { toast('Network error — please try again', 'error'); } finally { btn.disabled = false; }
  });

  load();
  const timer = setInterval(async () => { if (!(await load())) clearInterval(timer); }, pollMs);
  return { reload: load };
}

/**
 * Floating live-chat bubble (bottom-right, on every page of the user's area) — like Jivo/Tawk.
 * Users can chat with support, file a complaint or ask about anything on the platform; admins answer from
 * the admin Support Inbox. Shows an unread badge when support has replied.
 */
export function mountLiveChat() {
  if (document.getElementById('lc-root')) return;
  const TOPICS = ['Question', 'File a complaint', 'Payment issue', 'Account help', 'Trading help', 'Other'];
  let topic = 'Question';
  let chat = null;
  const root = el('div', { id: 'lc-root' });
  root.innerHTML = `
    <button class="lc-fab" id="lc-fab" aria-label="Chat with support" title="Chat with support">
      <span class="lc-ico">💬</span><span class="lc-badge hidden" id="lc-badge">0</span>
    </button>
    <section class="lc-panel hidden" id="lc-panel" role="dialog" aria-label="Support chat">
      <header class="lc-head">
        <div><b>Support</b><div class="lc-sub"><span class="lc-dot"></span> Online — we reply right here</div></div>
        <button class="lc-x" id="lc-x" aria-label="Close chat">✕</button>
      </header>
      <div class="lc-topics" id="lc-topics">${TOPICS.map((t) => `<button type="button" class="lc-topic${t === topic ? ' on' : ''}" data-t="${t}">${t}</button>`).join('')}</div>
      <div class="lc-body" id="lc-body"></div>
    </section>`;
  document.body.append(root);
  const fab = root.querySelector('#lc-fab');
  const panel = root.querySelector('#lc-panel');
  const badge = root.querySelector('#lc-badge');
  const setBadge = (n) => { badge.textContent = n > 9 ? '9+' : n; badge.classList.toggle('hidden', !n); };
  const open = () => {
    panel.classList.remove('hidden');
    fab.classList.add('is-open');
    if (!chat) {
      chat = mountSupportChat(root.querySelector('#lc-body'), {
        placeholder: topic === 'File a complaint' ? 'Describe your complaint…' : 'Type your message…',
        topic: () => (topic === 'Question' ? '' : topic),
        pollMs: 5000,
        canRead: () => !panel.classList.contains('hidden'),
        onLoad: (d) => setBadge(panel.classList.contains('hidden') ? d.unread : 0),
      });
    } else chat.reload();
    setBadge(0);
  };
  const close = () => { panel.classList.add('hidden'); fab.classList.remove('is-open'); };
  fab.addEventListener('click', () => (panel.classList.contains('hidden') ? open() : close()));
  root.querySelector('#lc-x').addEventListener('click', close);
  root.querySelector('#lc-topics').addEventListener('click', (e) => {
    const t = e.target?.dataset?.t;
    if (!t) return;
    topic = t;
    root.querySelectorAll('.lc-topic').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    const ta = root.querySelector('#lc-body textarea');
    if (ta) { ta.placeholder = t === 'File a complaint' ? 'Describe your complaint…' : 'Type your message…'; ta.focus(); }
  });
  // while the panel is closed, keep the unread badge fresh
  const poll = async () => {
    if (!panel.classList.contains('hidden')) return;
    try { const d = await api('/me/support', { silent: true }); setBadge(d.unread); } catch { /* */ }
  };
  poll();
  setInterval(poll, 12000);
}
