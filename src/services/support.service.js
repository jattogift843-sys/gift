import { db } from '../db/store.js';
import { newId, nowISO } from '../utils/helpers.js';
import { badRequest, notFound } from '../utils/errors.js';
import { notify } from './notification.service.js';
import { sendEmail } from './email.service.js';
import { getSettings } from './settings.service.js';
import { recordFiles, filesByIds } from './file.service.js';

/**
 * Support inbox. One thread per user: the user (typically a suspended one) writes
 * and attaches screenshots, an admin replies in the same thread.
 */

const MAX_BODY = 4000;

async function present(m) {
  return {
    id: m.id,
    sender: m.sender,
    body: m.body || '',
    attachments: await filesByIds(m.fileIds || []),
    createdAt: m.createdAt,
  };
}

async function threadRows(userId) {
  const rows = await db.supportMessages.find({ userId });
  return rows.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
}

function cleanBody(raw) {
  const body = String(raw ?? '').trim();
  if (body.length > MAX_BODY) throw badRequest(`Message is too long (max ${MAX_BODY} characters)`);
  return body;
}

async function insertMessage({ userId, sender, senderId, body, files }) {
  const recs = await recordFiles(files || [], { userId, purpose: 'support_attachment' });
  return db.supportMessages.insert({
    id: newId('msg'),
    userId,
    sender,
    senderId,
    body,
    fileIds: recs.map((r) => r.id),
    readByUser: sender === 'user',
    readByAdmin: sender === 'admin',
    createdAt: nowISO(),
  });
}

/* ------------------------------ user side ------------------------------ */

export async function getUserThread(userId) {
  const rows = await threadRows(userId);
  const unread = rows.filter((m) => m.sender === 'admin' && !m.readByUser).length;
  const settings = await getSettings();
  return {
    supportEmail: settings.supportEmail,
    unread,
    messages: await Promise.all(rows.map(present)),
  };
}

export async function markThreadReadByUser(userId) {
  const rows = await db.supportMessages.find({ userId, sender: 'admin', readByUser: false });
  await Promise.all(rows.map((m) => db.supportMessages.update(m.id, { readByUser: true })));
  return { read: rows.length };
}

export async function userSend(user, { body, files }) {
  const text = cleanBody(body);
  if (!text && !(files && files.length)) throw badRequest('Write a message or attach a screenshot');
  const msg = await insertMessage({ userId: user.id, sender: 'user', senderId: user.id, body: text, files });
  const admins = await db.users.find({ role: 'admin' });
  const who = `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email;
  for (const a of admins) {
    notify(a.id, {
      type: 'support',
      title: `Support message from ${who}`,
      body: (text || 'Sent an attachment').slice(0, 160),
      level: 'info',
      meta: { userId: user.id, view: 'support' },
    });
  }
  return present(msg);
}

/* ------------------------------ admin side ------------------------------ */

/** One row per user who has written (or been written to), newest activity first. */
export async function adminInbox() {
  const all = await db.supportMessages.all();
  const byUser = new Map();
  for (const m of all) {
    const t = byUser.get(m.userId) || { userId: m.userId, last: null, unread: 0, count: 0 };
    t.count += 1;
    if (m.sender === 'user' && !m.readByAdmin) t.unread += 1;
    if (!t.last || m.createdAt >= t.last.createdAt) t.last = m;
    byUser.set(m.userId, t);
  }
  const out = [];
  for (const t of byUser.values()) {
    const u = await db.users.findById(t.userId);
    out.push({
      userId: t.userId,
      name: u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email : 'Deleted user',
      email: u?.email || '',
      status: u?.status || 'deleted',
      unread: t.unread,
      count: t.count,
      lastMessage: (t.last.body || (t.last.fileIds?.length ? 'Attachment' : '')).slice(0, 120),
      lastSender: t.last.sender,
      lastAt: t.last.createdAt,
    });
  }
  out.sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
  return out;
}

export async function adminUnreadTotal() {
  const rows = await db.supportMessages.find({ sender: 'user', readByAdmin: false });
  return rows.length;
}

export async function adminThread(userId) {
  const u = await db.users.findById(userId);
  if (!u) throw notFound('User not found');
  const rows = await threadRows(userId);
  await Promise.all(
    rows.filter((m) => m.sender === 'user' && !m.readByAdmin)
      .map((m) => db.supportMessages.update(m.id, { readByAdmin: true })),
  );
  return {
    user: {
      id: u.id,
      name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email,
      email: u.email,
      status: u.status,
      frozenReason: u.frozenReason || '',
    },
    messages: await Promise.all(rows.map(present)),
  };
}

export async function adminReply(admin, userId, { body, files }) {
  const u = await db.users.findById(userId);
  if (!u) throw notFound('User not found');
  const text = cleanBody(body);
  if (!text && !(files && files.length)) throw badRequest('Write a reply or attach a file');
  const msg = await insertMessage({ userId, sender: 'admin', senderId: admin.id, body: text, files });
  notify(userId, {
    type: 'support',
    title: 'Support replied to your message',
    body: (text || 'Support sent you an attachment').slice(0, 160),
    level: 'info',
    meta: { view: 'support' },
    email: false,
  });
  if ((await getSettings()).emailAlertsEnabled) {
    sendEmail({
      userId,
      subject: 'MT5 Smart Market support replied to you',
      body: `${text || 'Support sent you an attachment.'}\n\nSign in to your account to reply.`,
      category: 'support',
      alsoNotify: false,
    }).catch(() => {});
  }
  return present(msg);
}
