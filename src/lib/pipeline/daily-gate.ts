export const DEFAULT_DAILY_INTERVAL_HOURS = 20;

/**
 * Decides whether the daily intelligence block (entity sync, funding, thesis,
 * pattern detection) should run now.
 *
 * The workflow used to gate the block on the wall clock (`date -u +%H` = 02).
 * GitHub silently drops or delays most hourly triggers, so a run almost never
 * lands in the 02:00 UTC hour and the block stopped running for days while
 * every step still exited 0. Gating on the last successful run instead makes
 * the block run on the first trigger after 20 hours, whenever that is.
 */
export function shouldRunDailyBlock(
  lastSuccessAt: string | Date | null | undefined,
  now: Date = new Date(),
  intervalHours: number = DEFAULT_DAILY_INTERVAL_HOURS,
): { run: boolean; reason: string } {
  if (!lastSuccessAt) {
    return { run: true, reason: 'no previous successful daily run recorded' };
  }

  const last = lastSuccessAt instanceof Date ? lastSuccessAt : new Date(lastSuccessAt);
  if (Number.isNaN(last.getTime())) {
    return { run: true, reason: 'previous daily run timestamp is unreadable' };
  }

  const hoursSince = (now.getTime() - last.getTime()) / 3_600_000;
  if (hoursSince >= intervalHours) {
    return {
      run: true,
      reason: `last successful daily run ${hoursSince.toFixed(1)}h ago (>= ${intervalHours}h)`,
    };
  }

  return {
    run: false,
    reason: `last successful daily run ${hoursSince.toFixed(1)}h ago (< ${intervalHours}h)`,
  };
}
