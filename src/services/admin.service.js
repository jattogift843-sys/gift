import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db/store.js';
import { nowISO } from '../utils/helpers.js';
import { badRequest, notFound, forbidden } from '../utils/errors.js';
import { config } from '../config/index.js';
import { notify } from './notification.service.js';
import { getUserProfile } from './user.service.js';
import { sendEmail } from './email.service.js';
import { getSettings } from './settings.service.js';
import { completeBot } from './robot.service.js';

export async function pendingUsers() {
  const rows = await db.users.find({ status: 'pending' });
  rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return Promise.all(rows.map((u) => getUserProfile(u.id)));
}

export async function approveUser(id, adminId) {
  const user = await db.users.findById(id);
  if (!user) throw notFound('User not found');
  if (user.status === 'active') throw badRequest('User is already active');
  await db.users.update(id, { status: 'active', approvedAt: nowISO(), approvedBy: adminId });
  notify(id, {
    type: 'account',
    title: 'Account approved 🎉',
    body: 'MT5 Smart Market approved your account. You can now sign in and start using the platform.',
    level: 'success',
  });
  return getUserProfile(id);
}

export async function rejectUser(id, adminId, reason) {
  const user = await db.users.findById(id);
  if (!user) throw notFound('User not found');
  await db.users.update(id, { status: 'suspended', approvedBy: adminId, rejectionReason: reason || 'Not approved' });
  notify(id, {
    type: 'account',
    title: 'Account not approved',
    body: reason || 'Your account could not be approved at this time. Contact support for details.',
    level: 'danger',
  });
  return getUserProfile(id);
}

/**
 * Change how restricted an account is.
 *   mode 'frozen'    — read-only: the user can sign in and look, but cannot move money or trade.
 *   mode 'suspended' — locked out: the user can only reach the support screen and message support.
 *   mode 'active'    — everything restored.
 */
export async function setAccess(id, adminId, mode, reason) {
  if (!['active', 'frozen', 'suspended'].includes(mode)) throw badRequest('Unknown account status');
  const user = await db.users.findById(id);
  if (!user) throw notFound('User not found');
  if (user.role === 'admin') throw forbidden('Cannot restrict an admin account');
  if (user.status === 'pending') throw badRequest('This account is still awaiting approval');
  const restricted = mode !== 'active';
  await db.users.update(id, {
    status: mode,
    frozenReason: restricted ? (reason || '') : '',
    frozenAt: restricted ? nowISO() : null,
    frozenBy: restricted ? adminId : null,
  });
  // stop any running AI bot when restricting — settle it so the stake + profit is returned
  if (restricted) {
    const running = await db.robots.find({ userId: id, status: 'active' });
    for (const r of running) {
      try { await completeBot(r.id, 'stopped'); } catch { /* leave the row as-is if settlement fails */ }
    }
  }
  const TEXT = {
    frozen: {
      title: 'Account frozen',
      body: reason || 'Your account is frozen. You can view your account, but you cannot make transfers or other changes. Contact support to have it restored.',
      mail: `Your account has been frozen${reason ? `: ${reason}` : ''}. You can still sign in and view your account, but you cannot make transfers, trade or change anything. Contact support to resolve this.`,
      subject: 'Your MT5 Smart Market account has been frozen',
      level: 'danger',
    },
    suspended: {
      title: 'Account suspended',
      body: reason || 'Your account is suspended. Contact support and they will help you get it activated.',
      mail: `Your account has been suspended${reason ? `: ${reason}` : ''}. Sign in to message support — they will assist you, and access is restored once the issue is resolved.`,
      subject: 'Your MT5 Smart Market account has been suspended',
      level: 'danger',
    },
    active: {
      title: 'Account reactivated',
      body: 'Your account has been reactivated. Full access has been restored.',
      mail: 'Your account has been reactivated. Full access has been restored.',
      subject: 'Your MT5 Smart Market account has been reactivated',
      level: 'success',
    },
  }[mode];
  notify(id, { type: 'account', title: TEXT.title, body: TEXT.body, level: TEXT.level, email: false });
  if ((await getSettings()).emailAlertsEnabled) {
    sendEmail({ userId: id, subject: TEXT.subject, body: TEXT.mail, category: 'account', alsoNotify: false }).catch(() => {});
  }
  return getUserProfile(id);
}

/** Kept for existing callers: freeze (read-only) or restore. */
export const freezeUser = (id, adminId, frozen, reason) =>
  setAccess(id, adminId, frozen ? 'frozen' : 'active', reason);

/**
 * Hard-delete a user and everything attached to them — EXCEPT their KYC
 * submissions and the identity documents they uploaded, which are retained
 * permanently for the admin (compliance / audit). Admins / self cannot be deleted.
 */
export async function deleteUser(id, adminId) {
  const user = await db.users.findById(id);
  if (!user) throw notFound('User not found');
  if (user.role === 'admin') throw forbidden('Admin accounts cannot be deleted here');
  if (id === adminId) throw forbidden('You cannot delete your own account');

  // file ids referenced by KYC submissions are kept; everything else is unlinked
  const kycRows = await db.kyc.find({ userId: id });
  const keepFileIds = new Set(kycRows.flatMap((k) => k.documentFileIds || []));
  const userFiles = (await db.files.find({ userId: id })).filter((f) => !keepFileIds.has(f.id));
  userFiles.forEach((f) => {
    try { fs.unlinkSync(path.join(config.paths.uploads, f.storedName)); } catch { /* ignore */ }
  });

  const wipeByUser = async (col) => {
    const rows = await col.find({ userId: id });
    for (const row of rows) await col.remove(row.id);
  };
  await wipeByUser(db.transactions);
  await wipeByUser(db.investments);
  await wipeByUser(db.trades);
  await wipeByUser(db.robots);
  await wipeByUser(db.notifications);
  await wipeByUser(db.emails);
  await wipeByUser(db.wallets);
  await wipeByUser(db.loginEvents);
  for (const f of userFiles) await db.files.remove(f.id);
  const refLinks = (await db.referrals.all()).filter((r) => r.referrerId === id || r.refereeId === id);
  for (const r of refLinks) await db.referrals.remove(r.id);
  // db.kyc rows and their document files are deliberately kept
  await db.users.remove(id);
  return { id, deleted: true, email: user.email, kycRetained: keepFileIds.size > 0 };
}

/** Admin edits a single transaction (amount / status / notes / method / address). */
export async function editTransaction(txId, patch) {
  const tx = await db.transactions.findById(txId);
  if (!tx) throw notFound('Transaction not found');
  // typing a new status here moves no money, so deposits and withdrawals must use their own buttons
  if (['deposit', 'withdrawal'].includes(tx.type) && patch.status !== undefined && patch.status !== tx.status) {
    throw badRequest('Use Approve, Reject or Cancel to change the status of a deposit or withdrawal.');
  }
  if (tx.type === 'withdrawal' && tx.status === 'pending' && patch.amount !== undefined && Number(patch.amount) !== Number(tx.amount)) {
    throw badRequest('This amount is already held from the balance. Reject the withdrawal and ask for a new request.');
  }
  const clean = {};
  for (const k of ['note', 'method', 'reference', 'status']) if (patch[k] !== undefined) clean[k] = patch[k];
  if (patch.amount !== undefined) {
    const amt = Number(patch.amount);
    if (!Number.isFinite(amt) || amt < 0) throw badRequest('amount must be a non-negative number');
    clean.amount = Math.round(amt * 100) / 100;
  }
  if (patch.meta && typeof patch.meta === 'object') clean.meta = { ...tx.meta, ...patch.meta };
  return db.transactions.update(txId, clean);
}
