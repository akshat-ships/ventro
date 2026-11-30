import { shouldRunDailyBlock } from '../../src/lib/pipeline/daily-gate';

describe('shouldRunDailyBlock', () => {
  const now = new Date('2026-11-30T07:00:00Z');

  it('runs when no daily run has ever succeeded', () => {
    expect(shouldRunDailyBlock(null, now).run).toBe(true);
    expect(shouldRunDailyBlock(undefined, now).run).toBe(true);
  });

  it('runs on any hour once 20+ hours have passed (no wall-clock dependency)', () => {
    // GitHub's hourly cron skipped hour 02 for a week; 21h ago at 07:00 must run.
    expect(shouldRunDailyBlock('2026-11-29T10:00:00Z', now).run).toBe(true);
    expect(shouldRunDailyBlock(new Date('2026-11-29T11:00:00Z'), now).run).toBe(true);
  });

  it('skips when a run succeeded recently', () => {
    const decision = shouldRunDailyBlock('2026-11-30T01:30:00Z', now);
    expect(decision.run).toBe(false);
    expect(decision.reason).toContain('5.5h');
  });

  it('respects a custom interval', () => {
    expect(shouldRunDailyBlock('2026-11-30T01:30:00Z', now, 4).run).toBe(true);
    expect(shouldRunDailyBlock('2026-11-29T20:00:00Z', now, 24).run).toBe(false);
  });

  it('treats an unreadable timestamp as "run" rather than starving the daily block', () => {
    expect(shouldRunDailyBlock('not-a-date', now).run).toBe(true);
  });
});
