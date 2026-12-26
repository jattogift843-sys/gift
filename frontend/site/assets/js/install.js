/* "Install app" buttons: any element with data-install. Hidden once the site is running as the installed app. */
(() => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const buttons = () => document.querySelectorAll('[data-install]');
  const show = (on) => buttons().forEach((b) => { b.style.display = on ? '' : 'none'; });
  let offer = null; // the browser's own install question, where it has one (Android, desktop Chrome/Edge)

  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; });
  addEventListener('appinstalled', () => { offer = null; show(false); });

  /** Where the browser cannot be asked to install, tell the member the two taps that do it. */
  function howTo() {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const steps = ios
      ? ['Open this site in <b>Safari</b>.', 'Tap the <b>Share</b> button (the square with an arrow).', 'Choose <b>Add to Home Screen</b>, then <b>Add</b>.']
      : ['Open your browser menu (<b>⋮</b> at the top or bottom).', 'Choose <b>Install app</b> or <b>Add to Home screen</b>.', 'Confirm with <b>Install</b>.'];
    const wrap = document.createElement('div');
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', 'Install the app');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:8000;display:grid;place-items:center;padding:20px;background:rgba(3,6,14,.8)';
    wrap.innerHTML = `<div style="max-width:380px;width:100%;padding:24px;border-radius:16px;background:#0e1524;border:1px solid rgba(255,255,255,.12);color:#e8edf6;text-align:left">
      <img src="/assets/img/icon-192.png" alt="" width="56" height="56" style="display:block;margin:0 auto 12px">
      <h3 style="margin:0 0 12px;text-align:center">Install MT5 Smart Market</h3>
      <ol style="margin:0 0 18px;padding-left:20px;line-height:1.8;font-size:14.5px">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
      <button type="button" class="btn primary block">Got it</button></div>`;
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('button')) wrap.remove(); });
    document.body.appendChild(wrap);
  }

  document.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-install]')) return;
    if (!offer) return howTo();
    const ask = offer;
    offer = null; // the browser lets each offer be used once
    ask.prompt();
    await ask.userChoice;
  });

  const ready = () => show(!installed());
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', ready); else ready();
})();
