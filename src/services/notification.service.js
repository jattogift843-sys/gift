import { db } from '../db/store.js';
import { newId, nowISO } from '../utils/helpers.js';

/**
 * In-app notifications. Every meaningful account event writes one so the user's
 * notification bar and page always reflect what happened.
 */

export function notify(userId, { type, title, body = '', level = 'info', meta = {} }) {
  return db.notifications.insert({
    id: newId('ntf'),
    userId,
    type,
    title,
    body,
    level, // info | success | warning | danger
    meta,
    read: false,
    createdAt: nowISO(),
  });
}

export function listNotifications(userId, { unreadOnly = false } = {}) {
  let rows = db.notifications.find((n) => n.userId === userId);
  if (unreadOnly) rows = rows.filter((n) => !n.read);
  return rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function unreadCount(userId) {
  return db.notifications.count((n) => n.userId === userId && !n.read);
}

export function markRead(userId, id) {
  const n = db.notifications.findById(id);
  if (!n || n.userId !== userId) return null;
  return db.notifications.update(id, { read: true });
}

export function markAllRead(userId) {
  return db.notifications.updateWhere((n) => n.userId === userId && !n.read, (n) => ({ ...n, read: true }));
}

export function removeNotification(userId, id) {
  const n = db.notifications.findById(id);
  if (!n || n.userId !== userId) return false;
  return db.notifications.remove(id);
}

/** Admin broadcast to every active user (or a single user). */
export function broadcast({ title, body, level = 'info', userId = null }) {
  const targets = userId
    ? [db.users.findById(userId)].filter(Boolean)
    : db.users.find((u) => u.role === 'user');
  targets.forEach((u) => notify(u.id, { type: 'admin_message', title, body, level }));
  return { sent: targets.length };
}
