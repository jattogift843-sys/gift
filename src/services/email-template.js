import { config } from '../config/index.js';

/**
 * The branded HTML frame every email goes out in. Table layout with inline styles only, because mail apps
 * (Gmail, Outlook, Apple Mail) ignore stylesheets and modern CSS. The logo is a PNG: SVG does not show in Gmail/Outlook.
 */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const publicUrl = () => String(config.publicUrl || '').replace(/\/+$/, '');

// colour + label of the little tag above the title, by what the email is about
const KINDS = {
  deposit: { label: 'Deposit', color: '#00b383' },
  withdrawal: { label: 'Withdrawal', color: '#e08a00' },
  trade: { label: 'Trading alert', color: '#1a8fe0' },
  robot: { label: 'AI trading bot', color: '#7c5cf0' },
  support: { label: 'Support', color: '#1a8fe0' },
  account: { label: 'Account', color: '#00b383' },
  security: { label: 'Security', color: '#d6453d' },
  general: { label: 'Notification', color: '#5b6b86' },
};

/** Body text (plain, with blank lines between paragraphs) → safe HTML paragraphs. */
function paragraphs(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .replace(/\n*—\s*MT5 Smart Market\s*$/i, '') // the frame already signs off
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px 0;font-size:15px;line-height:24px;color:#2b3446;">${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/**
 * @param {object} o
 * @param {string} o.subject   shown as the title
 * @param {string} o.body      plain text
 * @param {string} [o.category]
 * @param {string} [o.highlight]  a code to show large in a box (password reset)
 * @param {'user'|'admin'|null} [o.audience]  adds an "Open my account / admin console" button
 */
export function renderEmail({ subject, body, category = 'general', highlight = '', audience = null }) {
  const base = publicUrl();
  const kind = KINDS[category] || KINDS.general;
  const year = new Date().getFullYear();
  const logo = `${base}/assets/img/logo-email.png`;
  const preview = String(body || '').replace(/\s+/g, ' ').replace(/—\s*MT5 Smart Market\s*$/i, '').trim().slice(0, 110);
  const button = audience && base
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 8px 0;"><tr><td style="border-radius:10px;background:#00c896;background-image:linear-gradient(120deg,#00e0a4,#12b8ff);">
        <a href="${base}${audience === 'admin' ? '/admin' : '/app'}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:700;color:#04210f;text-decoration:none;border-radius:10px;">${audience === 'admin' ? 'Open admin console' : 'Open my account'}</a>
      </td></tr></table>`
    : '';
  const codeBox = highlight
    ? `<div style="margin:4px 0 20px 0;padding:18px;border:1px dashed #b7c3d8;border-radius:12px;background:#f3f7fc;text-align:center;font-family:'Courier New',monospace;font-size:34px;letter-spacing:10px;font-weight:700;color:#0a0f1c;">${esc(highlight)}</div>`
    : '';

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#e9eef5;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(preview)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e9eef5;"><tr><td align="center" style="padding:28px 12px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <tr><td style="background:#0a0f1c;border-radius:16px 16px 0 0;padding:26px 30px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="vertical-align:middle;"><img src="${logo}" width="52" height="52" alt="MT5 Smart Market" style="display:block;border:0;width:52px;height:52px;"></td>
        <td style="vertical-align:middle;padding-left:14px;">
          <div style="font-size:20px;font-weight:800;color:#ffffff;letter-spacing:.3px;">MT5 Smart Market</div>
          <div style="font-size:12px;color:#8fa3c4;letter-spacing:.4px;margin-top:2px;">Smart trading &amp; investing</div>
        </td></tr></table>
    </td></tr>
    <tr><td style="height:4px;line-height:4px;font-size:0;background:#00e0a4;background-image:linear-gradient(90deg,#00e0a4,#12b8ff);">&nbsp;</td></tr>
    <tr><td style="background:#ffffff;padding:32px 30px 20px 30px;">
      <span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${kind.color};color:#ffffff;font-size:11px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;">${esc(kind.label)}</span>
      <h1 style="margin:16px 0 18px 0;font-size:22px;line-height:30px;color:#0a0f1c;font-weight:800;">${esc(subject)}</h1>
      ${paragraphs(body)}
      ${codeBox}
      ${button}
    </td></tr>
    <tr><td style="background:#ffffff;padding:0 30px 26px 30px;"><div style="border-top:1px solid #e3e9f2;padding-top:16px;font-size:12px;line-height:19px;color:#7a869a;">
      Never share your password or codes with anyone. MT5 Smart Market staff will never ask for them.<br>
      If you did not expect this email, please contact support from your account.
    </div></td></tr>
    <tr><td style="background:#0a0f1c;border-radius:0 0 16px 16px;padding:18px 30px;text-align:center;font-size:12px;line-height:18px;color:#8fa3c4;">
      © ${year} MT5 Smart Market. All rights reserved.<br>
      <span style="color:#5d6f8e;">This is an automated message — please do not reply to this email.</span>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}
