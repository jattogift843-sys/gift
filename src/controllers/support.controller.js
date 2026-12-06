import { asyncHandler, ok } from '../utils/http.js';
import {
  getUserThread, markThreadReadByUser, userSend,
  adminInbox, adminThread, adminReply, adminUnreadTotal,
} from '../services/support.service.js';

/* user */
export const myThread = asyncHandler(async (req, res) => ok(res, await getUserThread(req.user.id)));
export const myThreadRead = asyncHandler(async (req, res) => ok(res, await markThreadReadByUser(req.user.id)));
export const mySend = asyncHandler(async (req, res) =>
  ok(res, await userSend(req.user, { body: req.body?.body, files: req.files }), 201),
);

/* admin */
export const inbox = asyncHandler(async (_req, res) =>
  ok(res, { threads: await adminInbox(), unread: await adminUnreadTotal() }),
);
export const thread = asyncHandler(async (req, res) => ok(res, await adminThread(req.params.userId)));
export const reply = asyncHandler(async (req, res) =>
  ok(res, await adminReply(req.user, req.params.userId, { body: req.body?.body, files: req.files }), 201),
);
