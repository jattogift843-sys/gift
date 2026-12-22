import nodemailer from 'nodemailer';
import { config } from '../config/index.js';
import { db } from '../db/store.js';
import { newId, nowISO } from '../utils/helpers.js';
import { notify } from './notification.service.js';
import { renderEmail } from './email-template.js';

/**
 * Email alerts. If SMTP is configured in .env we send for real; otherwise every
 * message is logged to the `emails` collection (visible to the admin) so the
 * feature is fully wired and testable without a mail server. Every email also
 * raises an in-app notification with an 📧 marker.
 */

let transporter = null;
function getTransporter() {
  if (transporter) return transporter;
  if (!config.smtp.host) return null;
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    // keep a couple of connections open and stay under the provider's send-rate limit
    pool: true,
    maxConnections: 2,
    maxMessages: 100,
    rateDelta: 1000,
    rateLimit: 2,
    // never let a slow or blocked mail server hold a request open
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  return transporter;
}

/** secret: the message is sent as written but the admin Email Log keeps only a placeholder (reset codes). */
export async function sendEmail({ userId, to, subject, body, category = 'general', alsoNotify = true, secret = false, highlight = '' }) {
  const user = userId ? await db.users.findById(userId) : null;
  const address = to || user?.email;
  const record = await db.emails.insert({
    id: newId('eml'),
    userId: userId || null,
    to: address || null,
    subject,
    body: secret ? '[hidden for security]' : body,
    category, // 'trade' | 'deposit' | 'withdrawal' | 'account' | 'robot' | 'general'
    delivery: 'pending',
    provider: config.smtp.host ? 'smtp' : 'log',
    error: null,
    createdAt: nowISO(),
  });

  const tx = getTransporter();
  if (tx && address) {
    try {
      const audience = user ? (user.role === 'admin' ? 'admin' : 'user') : null;
      await tx.sendMail({ from: config.smtp.from, to: address, subject, text: highlight ? `${body}\n\nYour code: ${highlight}` : body, html: renderEmail({ subject, body, category, highlight, audience }) });
      await db.emails.update(record.id, { delivery: 'sent' });
      record.delivery = 'sent';
    } catch (err) {
      await db.emails.update(record.id, { delivery: 'failed', error: err.message });
      record.delivery = 'failed';
      record.error = err.message;
      console.error('[email] send failed:', err.message);
    }
  } else {
    await db.emails.update(record.id, { delivery: 'logged' });
    record.delivery = 'logged';
    if (config.env !== 'test') console.log(`[email→${address || '?'}] ${subject}`);
  }

  if (alsoNotify && userId) {
    notify(userId, {
      type: 'email',
      title: `📧 ${subject}`,
      body,
      level: category === 'trade' || category === 'robot' ? 'info' : 'info',
      meta: { emailId: record.id, category },
    });
  }
  return record;
}

/** What the server is set up to use for mail — never the password. For the admin's "Send test email". */
export function mailSetup() {
  const s = config.smtp;
  return { host: s.host || '(not set)', port: s.port, secure: s.secure, from: s.from, hasUser: Boolean(s.user), hasPassword: Boolean(s.pass) };
}

export async function listEmails({ userId, category, limit = 100 } = {}) {
  const where = {};
  if (userId) where.userId = userId;
  if (category) where.category = category;
  const rows = await db.emails.find(Object.keys(where).length ? where : undefined);
  return rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, limit);
}
