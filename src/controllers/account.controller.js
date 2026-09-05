import { asyncHandler, ok } from '../utils/http.js';
import { paginate } from '../utils/helpers.js';
import { getUserProfile, updateOwnProfile } from '../services/user.service.js';
import {
  getUserBalanceSummary, listTransactions, getTransaction,
} from '../services/ledger.service.js';
import { listPlans, publicPlan } from '../services/plan.service.js';
import {
  createInvestment, listInvestments, cancelInvestment,
} from '../services/investment.service.js';
import {
  submitCryptoDeposit, submitBankDeposit, attachDepositProof, cancelDeposit,
  requestWithdrawal, cancelWithdrawal,
} from '../services/wallet.service.js';
import { getSettings, activeCryptoMethods, publicConfig } from '../services/settings.service.js';
import { listTestimonials } from '../services/testimonial.service.js';
import {
  getRobotForUser, getBotConfig, startBot, stopBotForUser, robotHistory, robotTrades,
} from '../services/robot.service.js';
import { listEmails } from '../services/email.service.js';
import { getQuotes } from '../services/market.service.js';
import { listTrades, openTrade, closeTrade } from '../services/trade.service.js';
import { getReferralOverview } from '../services/referral.service.js';
import * as notifications from '../services/notification.service.js';
import { pendingPopupsForUser, acknowledgePopup } from '../services/popup.service.js';
import { getPortfolio } from '../services/portfolio.service.js';
import { getMyKyc, submitKyc } from '../services/kyc.service.js';
import {
  listWallets, addWallet, removeWallet, walletNetworks,
} from '../services/wallet-link.service.js';

function walletContext() {
  const s = getSettings();
  return {
    baseCurrency: s.baseCurrency,
    minDeposit: s.minDeposit,
    minWithdrawal: s.minWithdrawal,
    maxWithdrawal: s.maxWithdrawal || 0,
    withdrawalFeePercent: s.withdrawalFeePercent,
    requireKycForWithdrawal: s.requireKycForWithdrawal,
    cryptoMethods: activeCryptoMethods(),
    bankDeposit: s.bankDeposit,
  };
}

export const config = asyncHandler(async (_req, res) => ok(res, publicConfig()));

export const testimonials = asyncHandler(async (_req, res) => ok(res, listTestimonials()));

export const rates = asyncHandler(async (_req, res) => {
  const plans = listPlans();
  const daily = plans.map((p) => (p.roiPercent * 24) / p.periodHours);
  const bestDaily = daily.length ? Math.max(...daily) : 0;
  ok(res, {
    bestDailyReturn: Math.round(bestDaily * 100) / 100,
    bestMonthlyReturn: Math.round(bestDaily * 30 * 100) / 100,
    minStake: plans.length ? Math.min(...plans.map((p) => p.minAmount)) : 0,
    tiers: plans.map((p) => ({
      name: p.name,
      dailyReturn: Math.round(((p.roiPercent * 24) / p.periodHours) * 100) / 100,
      payoutEvery: `${p.periodHours}h`,
      term: `${p.durationDays} days`,
      from: p.minAmount,
    })),
    spreadFrom: 0.0,
    leverageUpTo: 100,
  });
});

export const dashboard = asyncHandler(async (req, res) => {
  const uid = req.user.id;
  ok(res, {
    profile: getUserProfile(uid),
    summary: getUserBalanceSummary(uid),
    investments: listInvestments({ userId: uid, status: 'active' }),
    recentTransactions: listTransactions({ userId: uid }).slice(0, 8),
    openTrades: listTrades({ userId: uid, status: 'open' }),
    referrals: getReferralOverview(uid),
    unreadNotifications: notifications.unreadCount(uid),
    notifications: notifications.listNotifications(uid).slice(0, 6),
    wallet: walletContext(),
    kyc: getMyKyc(uid),
    robot: getRobotForUser(uid),
    popups: pendingPopupsForUser(uid),
  });
});

export const listMyPopups = asyncHandler(async (req, res) =>
  ok(res, pendingPopupsForUser(req.user.id)),
);
export const ackMyPopup = asyncHandler(async (req, res) =>
  ok(res, acknowledgePopup(req.user.id, req.params.id)),
);

export const summary = asyncHandler(async (req, res) => ok(res, getUserBalanceSummary(req.user.id)));
export const portfolio = asyncHandler(async (req, res) => ok(res, getPortfolio(req.user.id)));
export const robot = asyncHandler(async (req, res) => ok(res, getRobotForUser(req.user.id)));
export const aiBot = asyncHandler(async (req, res) => {
  const cfg = getBotConfig();
  const active = getRobotForUser(req.user.id);
  ok(res, {
    config: {
      enabled: cfg.enabled, minStake: cfg.minStake, maxStake: cfg.maxStake,
      durationDays: cfg.durationDays, profitTargets: cfg.profitTargets,
    },
    balance: getUserBalanceSummary(req.user.id).balance,
    active,
    trades: active ? robotTrades(active.id).slice(0, 30) : [],
    history: robotHistory(req.user.id),
  });
});
export const startAiBot = asyncHandler(async (req, res) =>
  ok(res, startBot(req.user.id, req.body, 'user'), 201),
);
export const stopAiBot = asyncHandler(async (req, res) => ok(res, stopBotForUser(req.user.id)));
export const emails = asyncHandler(async (req, res) =>
  ok(res, listEmails({ userId: req.user.id, limit: 100 })),
);

/* ---- transactions ---- */
export const transactions = asyncHandler(async (req, res) => {
  const rows = listTransactions({ userId: req.user.id, type: req.query.type, status: req.query.status });
  ok(res, paginate(rows, req.query));
});
export const transactionDetail = asyncHandler(async (req, res) =>
  ok(res, getTransaction(req.params.id, req.user)),
);

/* ---- notifications ---- */
export const listNotifications = asyncHandler(async (req, res) =>
  ok(res, {
    unread: notifications.unreadCount(req.user.id),
    items: notifications.listNotifications(req.user.id, { unreadOnly: req.query.unread === '1' }),
  }),
);
export const markNotificationRead = asyncHandler(async (req, res) =>
  ok(res, notifications.markRead(req.user.id, req.params.id)),
);
export const markAllNotificationsRead = asyncHandler(async (req, res) =>
  ok(res, { updated: notifications.markAllRead(req.user.id) }),
);
export const deleteNotification = asyncHandler(async (req, res) =>
  ok(res, { removed: notifications.removeNotification(req.user.id, req.params.id) }),
);

/* ---- plans / investments ---- */
export const plans = asyncHandler(async (_req, res) => ok(res, listPlans().map(publicPlan)));
export const investments = asyncHandler(async (req, res) =>
  ok(res, listInvestments({ userId: req.user.id, status: req.query.status })),
);
export const invest = asyncHandler(async (req, res) =>
  ok(res, await createInvestment(req.user.id, req.body), 201),
);
export const stopInvestment = asyncHandler(async (req, res) =>
  ok(res, cancelInvestment(req.user.id, req.params.id)),
);

/* ---- deposits ---- */
export const walletInfo = asyncHandler(async (req, res) =>
  ok(res, { ...walletContext(), wallets: listWallets(req.user.id), kyc: getMyKyc(req.user.id) }),
);
export const depositCrypto = asyncHandler(async (req, res) =>
  ok(res, submitCryptoDeposit(req.user.id, { ...req.body, files: req.files }), 201),
);
export const depositBank = asyncHandler(async (req, res) =>
  ok(res, submitBankDeposit(req.user.id, { ...req.body, files: req.files }), 201),
);
export const addDepositProof = asyncHandler(async (req, res) =>
  ok(res, attachDepositProof(req.user.id, req.params.id, req.files)),
);
export const cancelOwnDeposit = asyncHandler(async (req, res) =>
  ok(res, cancelDeposit(req.params.id, req.user.id)),
);

/* ---- withdrawals ---- */
export const withdraw = asyncHandler(async (req, res) =>
  ok(res, requestWithdrawal(req.user.id, req.body), 201),
);
export const cancelOwnWithdrawal = asyncHandler(async (req, res) =>
  ok(res, cancelWithdrawal(req.params.id, req.user.id)),
);

/* ---- market / trades ---- */
export const quotes = asyncHandler(async (_req, res) => ok(res, getQuotes()));
export const trades = asyncHandler(async (req, res) =>
  // AI-bot trades are shown on the AI Trading Bot page, not the manual desk
  ok(res, listTrades({ userId: req.user.id, status: req.query.status }).filter((t) => t.source !== 'robot')),
);
export const trade = asyncHandler(async (req, res) => ok(res, openTrade(req.user.id, req.body), 201));
export const closePosition = asyncHandler(async (req, res) =>
  ok(res, closeTrade(req.user.id, req.params.id)),
);

/* ---- referrals ---- */
export const referrals = asyncHandler(async (req, res) => ok(res, getReferralOverview(req.user.id)));

/* ---- profile ---- */
export const profile = asyncHandler(async (req, res) => ok(res, getUserProfile(req.user.id)));
export const updateProfile = asyncHandler(async (req, res) =>
  ok(res, updateOwnProfile(req.user.id, req.body)),
);

/* ---- kyc ---- */
export const kyc = asyncHandler(async (req, res) => ok(res, getMyKyc(req.user.id)));
export const submitKycDocs = asyncHandler(async (req, res) =>
  ok(res, submitKyc(req.user.id, { ...req.body, files: req.files }), 201),
);

/* ---- linked wallets ---- */
export const wallets = asyncHandler(async (req, res) =>
  ok(res, { networks: walletNetworks(), items: listWallets(req.user.id) }),
);
export const addLinkedWallet = asyncHandler(async (req, res) =>
  ok(res, addWallet(req.user.id, req.body), 201),
);
export const removeLinkedWallet = asyncHandler(async (req, res) =>
  ok(res, removeWallet(req.user.id, req.params.id)),
);
