import { db } from '../db/store.js';
import { money, newId, nowISO } from '../utils/helpers.js';
import { badRequest, notFound, forbidden } from '../utils/errors.js';
import { filesByIds } from './file.service.js';

export const TX_TYPES = [
  'deposit', 'withdrawal', 'investment', 'roi', 'referral', 'trade_pnl',
  'admin_credit', 'admin_debit',
];

export function listTransactions(filter = {}) {
  let rows = db.transactions.all();
  if (filter.userId) rows = rows.filter((t) => t.userId === filter.userId);
  if (filter.type) rows = rows.filter((t) => t.type === filter.type);
  if (filter.status) rows = rows.filter((t) => t.status === filter.status);
  return rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function decorateTransaction(tx) {
  if (!tx) return null;
  const user = db.users.findById(tx.userId);
  return {
    ...tx,
    proofFiles: filesByIds(tx.meta?.proofFileIds || []),
    user: user ? { id: user.id, name: `${user.firstName} ${user.lastName}`, email: user.email } : null,
  };
}

export function getTransaction(id, requester) {
  const tx = db.transactions.findById(id);
  if (!tx) throw notFound('Transaction not found');
  if (requester.role !== 'admin' && tx.userId !== requester.id) throw forbidden();
  return decorateTransaction(tx);
}

export function createTransaction({
  userId, type, amount, status = 'completed', method = null, reference = null,
  note = null, meta = {}, balanceAfter = null,
}) {
  if (!TX_TYPES.includes(type)) throw badRequest(`Unknown transaction type: ${type}`);
  return db.transactions.insert({
    id: newId('tx'),
    userId,
    type,
    amount: money(amount),
    status,
    method,
    reference,
    note,
    meta,
    balanceAfter,
    createdAt: nowISO(),
    processedAt: status === 'completed' ? nowISO() : null,
  });
}

/** Move a user's balance without writing a new transaction row (used when an
 *  existing pending row is being settled in place). Returns the new balance. */
export function mutateBalance(userId, delta) {
  const user = db.users.findById(userId);
  if (!user) throw notFound('User not found');
  const next = money(user.balance + delta);
  if (next < 0) throw badRequest('Insufficient balance for this operation');
  db.users.update(userId, { balance: next });
  return next;
}

/** Apply a signed delta to a user's balance and record a completed transaction. */
export function applyBalanceChange(userId, delta, txInput) {
  const user = db.users.findById(userId);
  if (!user) throw notFound('User not found');
  const next = money(user.balance + delta);
  if (next < 0) throw badRequest('Insufficient balance for this operation');
  db.users.update(userId, { balance: next });
  return createTransaction({ ...txInput, userId, amount: Math.abs(delta), balanceAfter: next });
}

export function getUserBalanceSummary(userId) {
  const txs = listTransactions({ userId });
  const invs = db.investments.find((i) => i.userId === userId);
  const user = db.users.findById(userId);
  const sum = (pred) => money(txs.filter(pred).reduce((a, t) => a + t.amount, 0));
  return {
    balance: user ? user.balance : 0,
    totalDeposited: sum((t) => t.type === 'deposit' && t.status === 'completed'),
    totalWithdrawn: sum((t) => t.type === 'withdrawal' && t.status === 'completed'),
    pendingDeposits: sum((t) => t.type === 'deposit' && t.status === 'pending'),
    pendingWithdrawals: sum((t) => t.type === 'withdrawal' && t.status === 'pending'),
    totalInvested: money(invs.reduce((a, i) => a + i.amount, 0)),
    activeInvested: money(invs.filter((i) => i.status === 'active').reduce((a, i) => a + i.amount, 0)),
    totalRoiEarned: sum((t) => t.type === 'roi' && t.status === 'completed'),
    referralEarned: sum((t) => t.type === 'referral' && t.status === 'completed'),
    tradePnl: money(
      txs.filter((t) => t.type === 'trade_pnl').reduce((a, t) => a + (t.meta?.signedAmount ?? 0), 0),
    ),
    activeInvestments: invs.filter((i) => i.status === 'active').length,
  };
}
