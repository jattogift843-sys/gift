import { db } from '../db/store.js';
import { newId, nowISO, assertString } from '../utils/helpers.js';
import { badRequest, notFound, conflict } from '../utils/errors.js';
import { recordFiles, filesByIds } from './file.service.js';
import { notify } from './notification.service.js';
import { KYC_DOCUMENT_TYPES } from '../data/reference.js';

export function getMyKyc(userId) {
  const sub = db.kyc
    .find((k) => k.userId === userId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
  if (!sub) return { status: 'unverified', submission: null };
  return { status: sub.status, submission: decorate(sub) };
}

function decorate(sub) {
  return { ...sub, documents: filesByIds(sub.documentFileIds || []) };
}

export function submitKyc(userId, { documentType, documentNumber, files }) {
  const user = db.users.findById(userId);
  if (!user) throw notFound('User not found');
  if (user.kycStatus === 'verified') throw conflict('Your identity is already verified');
  const existingPending = db.kyc.findOne((k) => k.userId === userId && k.status === 'pending');
  if (existingPending) throw conflict('You already have a verification under review');

  const type = assertString(documentType, 'document type', { max: 80 });
  if (!KYC_DOCUMENT_TYPES.includes(type)) throw badRequest('Choose a document type from the list');
  if (!files || !files.length) throw badRequest('Upload at least one document image or PDF');

  const recs = recordFiles(files, { userId, purpose: 'kyc_document', meta: { type } });
  const sub = db.kyc.insert({
    id: newId('kyc'),
    userId,
    documentType: type,
    documentNumber: documentNumber ? assertString(documentNumber, 'document number', { max: 60 }) : '',
    documentFileIds: recs.map((r) => r.id),
    status: 'pending',
    reviewedBy: null,
    reviewedAt: null,
    reviewNote: '',
    createdAt: nowISO(),
  });
  db.users.update(userId, { kycStatus: 'pending' });
  notify(userId, {
    type: 'kyc',
    title: 'Identity documents submitted',
    body: 'Your documents are under review. This usually takes a short while.',
    level: 'info',
  });
  db.users.find((u) => u.role === 'admin').forEach((a) =>
    notify(a.id, { type: 'kyc_review', title: 'KYC submission to review', body: `${user.firstName} ${user.lastName} submitted ${type}.`, level: 'warning', meta: { userId, kycId: sub.id } }),
  );
  return decorate(sub);
}

/**
 * Every KYC submission ever made stays here permanently, whatever its status —
 * pass status='all' (or nothing) to see the full history, or a specific status
 * to filter. Documents are always attached and are never removed on review.
 */
export function listKycForReview(status = 'all') {
  const filter = !status || status === 'all' ? null : status;
  return db.kyc
    .find((k) => (filter ? k.status === filter : true))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map((k) => {
      const u = db.users.findById(k.userId);
      const reviewer = k.reviewedBy ? db.users.findById(k.reviewedBy) : null;
      return {
        ...decorate(k),
        reviewerName: reviewer ? `${reviewer.firstName} ${reviewer.lastName}` : null,
        user: u ? { id: u.id, name: `${u.firstName} ${u.lastName}`, email: u.email } : { id: k.userId, name: 'Deleted user', email: '—' },
      };
    });
}

export function kycCounts() {
  const rows = db.kyc.all();
  return {
    all: rows.length,
    pending: rows.filter((k) => k.status === 'pending').length,
    verified: rows.filter((k) => k.status === 'verified').length,
    rejected: rows.filter((k) => k.status === 'rejected').length,
  };
}

export function reviewKyc(kycId, adminId, { decision, note }) {
  const sub = db.kyc.findById(kycId);
  if (!sub) throw notFound('Submission not found');
  if (!['verified', 'rejected'].includes(decision)) throw badRequest('decision must be verified or rejected');
  db.kyc.update(kycId, { status: decision, reviewedBy: adminId, reviewedAt: nowISO(), reviewNote: note || '' });
  db.users.update(sub.userId, { kycStatus: decision });
  notify(sub.userId, {
    type: 'kyc',
    title: decision === 'verified' ? 'Identity verified ✓' : 'Identity verification rejected',
    body: decision === 'verified'
      ? 'Your identity has been verified. All withdrawal limits are now lifted.'
      : (note || 'Your documents could not be verified. Please resubmit clear, valid documents.'),
    level: decision === 'verified' ? 'success' : 'danger',
  });
  return db.kyc.findById(kycId);
}
