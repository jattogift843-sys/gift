import { pingDb, resetPool } from '../db/client.js';

/**
 * Self-healing for a frozen database pool.
 *
 * On hosted setups (Render → Supabase pooler) a connection can stall mid-query and never come back; once enough of
 * them stall every request waits until the 30s API timeout ("everything is freezing"). The cure is a fresh set of
 * connections, which is done here inside the running server: it never exits, so nobody is cut off by a restart and
 * the host has no crash to report.
 *
 * Config / credential problems are not a stall (new connections can't fix them), so those are only logged.
 */
const timeouts = [];
export const noteTimeout = () => { timeouts.push(Date.now()); };

const CONFIG_ERRORS = new Set(['28P01', '28000', 'ENOTFOUND', '3D000']);

export function startWatchdog({ intervalMs = 20000, pingMs = 15000, failLimit = 2, timeoutLimit = 6, cooldownMs = 60000 } = {}) {
  let fails = 0;
  let lastReset = 0;
  const tick = async () => {
    const cutoff = Date.now() - 90000;
    while (timeouts.length && timeouts[0] < cutoff) timeouts.shift();
    try {
      await pingDb(pingMs);
      fails = 0;
    } catch (err) {
      if (CONFIG_ERRORS.has(err?.code)) {
        console.error('[watchdog] database config problem:', err.message);
        return;
      }
      fails += 1;
      console.error(`[watchdog] database ping failed (${fails}/${failLimit}):`, err?.message || err);
    }
    const stalled = fails >= failLimit || timeouts.length >= timeoutLimit;
    if (stalled && Date.now() - lastReset > cooldownMs) {
      console.error(`[watchdog] database connections stalled (failed pings=${fails}, recent API timeouts=${timeouts.length}) — opening a fresh pool`);
      lastReset = Date.now();
      fails = 0;
      timeouts.length = 0;
      resetPool();
    }
  };
  const t = setInterval(tick, intervalMs);
  t.unref?.();
}
