/*
 * New Year celebration on the member dashboard.
 *
 * "New Year" is the member's own: the date and time on their device, so someone in Lagos sees it at Lagos
 * midnight and someone in New York at New York midnight. It shows once after each sign-in from 1 to 7 January,
 * and appears by itself at midnight for anyone already signed in. Add ?newyear=1 to the dashboard address to
 * preview it on any day.
 */

const SEEN = 'mt5_ny_seen'; // cleared by the sign-in page, so the next sign-in celebrates again
const DAYS = 7;
const COLORS = ['#00e0a4', '#12b8ff', '#ffd166', '#ff6b8a', '#b68cff', '#ffffff'];

let armed = false;

export function watchNewYear(user) {
  if (armed) return;
  armed = true;
  const name = String(user?.firstName || user?.name || '').split(' ')[0];

  if (new URLSearchParams(location.search).get('newyear') === '1') return celebrate(name, upcomingYear());

  const now = new Date();
  if (now.getMonth() === 0 && now.getDate() <= DAYS) {
    let seen = null;
    try { seen = sessionStorage.getItem(SEEN); } catch { /* */ }
    if (seen !== String(now.getFullYear())) celebrate(name, now.getFullYear());
    return;
  }

  // signed in shortly before midnight: show it the moment the year turns
  const wait = new Date(now.getFullYear() + 1, 0, 1).getTime() - now.getTime();
  if (wait <= 24 * 3600 * 1000) setTimeout(() => celebrate(name, now.getFullYear() + 1), wait + 500);
}

const upcomingYear = () => {
  const now = new Date();
  return now.getMonth() === 0 ? now.getFullYear() : now.getFullYear() + 1;
};

function celebrate(name, year) {
  try { sessionStorage.setItem(SEEN, String(year)); } catch { /* */ }

  const wrap = document.createElement('div');
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', `Happy New Year ${year}`);
  wrap.style.cssText = 'position:fixed;inset:0;z-index:9000;display:grid;place-items:center;padding:20px;background:rgba(3,6,14,.88)';
  wrap.innerHTML = `
    <canvas aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%"></canvas>
    <div style="position:relative;max-width:440px;width:100%;text-align:center;padding:34px 24px;border-radius:20px;background:#0e1524;border:1px solid rgba(0,224,164,.35);box-shadow:0 30px 80px rgba(0,0,0,.6);color:#e8edf6">
      <div aria-hidden="true" style="font-size:54px;line-height:1">🎉🥂🎆</div>
      <h2 style="margin:16px 0 6px;font-size:30px;line-height:1.2;background:linear-gradient(120deg,#00e0a4,#12b8ff);-webkit-background-clip:text;background-clip:text;color:transparent">Happy New Year ${Number(year)}!</h2>
      <p data-name style="margin:0;font-size:17px;font-weight:700"></p>
      <p style="margin:10px 0 22px;font-size:14.5px;line-height:1.6;color:#aab6cc">Everyone at MT5 Smart Market wishes you and your family a joyful, healthy and peaceful year.</p>
      <button class="btn primary block" type="button">Continue to my account</button>
    </div>`;
  // the member's name is added as text, never as markup
  wrap.querySelector('[data-name]').textContent = name ? `Dear ${name},` : '';
  document.body.appendChild(wrap);

  const stop = fireworks(wrap.querySelector('canvas'));
  const close = () => {
    stop();
    wrap.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  const button = wrap.querySelector('button');
  button.addEventListener('click', close);
  button.focus();
}

/** Rockets bursting plus falling confetti for about 15 seconds. Returns a function that stops it. */
function fireworks(canvas) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const ctx = canvas.getContext('2d');
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = () => COLORS[Math.floor(Math.random() * COLORS.length)];
  const sparks = [];
  const confetti = [];
  let frame = 0;
  let id = 0;

  const size = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
  size();
  addEventListener('resize', size);
  for (let i = 0; i < Math.min(140, innerWidth / 6); i += 1) {
    confetti.push({ x: rand(0, canvas.width), y: rand(-canvas.height, 0), v: rand(1, 3), s: rand(5, 10), a: rand(0, 6), c: pick() });
  }

  const burst = () => {
    const x = rand(canvas.width * 0.1, canvas.width * 0.9);
    const y = rand(canvas.height * 0.08, canvas.height * 0.5);
    const color = pick();
    for (let i = 0; i < 60; i += 1) {
      const angle = (Math.PI * 2 * i) / 60;
      const speed = rand(1.5, 5);
      sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, c: color });
    }
  };

  const draw = () => {
    frame += 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const launching = frame < 900; // then let the last ones fade
    if (launching && frame % 35 === 1) burst();

    for (let i = sparks.length - 1; i >= 0; i -= 1) {
      const p = sparks[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.045; p.vx *= 0.985; p.life -= 0.014;
      if (p.life <= 0) { sparks.splice(i, 1); continue; }
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 0.9;
    let falling = 0;
    for (const p of confetti) {
      p.y += p.v; p.a += 0.06; p.x += Math.sin(p.a) * 0.8;
      if (p.y > canvas.height) {
        if (!launching) continue;
        p.y = -10;
      }
      falling += 1;
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x, p.y, p.s, p.s * 0.55 * Math.abs(Math.cos(p.a)) + 1);
    }
    ctx.globalAlpha = 1;
    if (launching || sparks.length || falling) id = requestAnimationFrame(draw);
  };
  id = requestAnimationFrame(draw);

  return () => { cancelAnimationFrame(id); removeEventListener('resize', size); };
}
