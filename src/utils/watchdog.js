import { pingDb } from '../db/client.js';

/**
 * Self-healing for a wedged database pool.
 *
 * On hosted setups (Render → Supabase pooler) a connection can occasionally stall mid-query and never
 * come back; once enough of them stall every request waits until the 30s API timeout ("everything is
 * freezing"). Reconnecting is the cure, so when the database stops answering — or API requests keep
 * timing out — we exit and let the host restart the process with a clean pool (takes ~30–60s).
 *
 * Config / credential problems are NOT a stall (a restart can't fix them), so those never trigger it.
 */
const timeouts = [];
export const noteTimeout = () => { timeouts.push(Date.now()); };

const NO_RESTART = new Set(['28P01', '28000', 'ENOTFOUND', '3D000']);

export function startWatchdog({ intervalMs = 30000, pingMs = 20000, failLimit = 3, timeoutLimit = 12, minUptimeSec = 240 } = {}) {
  let fails = 0;
  const tick = async () => {
    const cutoff = Date.now() - 90000;
    while (timeouts.length && timeouts[0] < cutoff) timeouts.shift();
    let healthy = true;
    try {
      await pingDb(pingMs);
      fails = 0;
    } catch (err) {
      if (NO_RESTART.has(err?.code)) {
        console.error('[watchdog] database config problem (not restarting):', err.message);
        return;
      }
      fails += 1;
      healthy = false;
      console.error(`[watchdog] database ping failed (${fails}/${failLimit}):`, err?.message || err);
    }
    const stalled = (!healthy && fails >= failLimit) || timeouts.length >= timeoutLimit;
    if (stalled && process.uptime() > minUptimeSec) {
      console.error(`[watchdog] database pool is wedged (fails=${fails}, recent API timeouts=${timeouts.length}) — restarting for a clean pool`);
      process.exit(1);
    }
  };
  const t = setInterval(tick, intervalMs);
  t.unref?.();
}
