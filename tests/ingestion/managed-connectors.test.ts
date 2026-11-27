import { ENTITY_SYNC_MANAGED_PREFIX, isEntitySyncManaged } from '@/lib/ingestion/managed-sources';
import { evaluateSourceHealth } from '@/lib/pipeline/health';

describe('entity-sync-managed portfolio connectors', () => {
  test('identifies portfolio connectors produced by entity-sync', () => {
    expect(isEntitySyncManaged('official-portfolio-446fd160-d16f-4c28-8acc-9aa9a0f0526d')).toBe(true);
    expect(isEntitySyncManaged('rss-techcrunch')).toBe(false);
    expect(isEntitySyncManaged('')).toBe(false);
  });

  test('prefix is shared so the scheduler and entity-sync agree', () => {
    expect(ENTITY_SYNC_MANAGED_PREFIX).toBe('official-portfolio-');
  });

  test('entity-sync fetch logs keep the health signal truthful', () => {
    const connector = { source_id: `${ENTITY_SYNC_MANAGED_PREFIX}fund-1`, cadence: 'weekly', status: 'approved' };
    const now = new Date();
    const log = (status: string, error_message: string | null = null) => ({
      source_id: connector.source_id,
      status,
      items_new: status === 'success' ? 3 : 0,
      fetched_at: now.toISOString(),
      error_message,
    });

    const [healthy] = evaluateSourceHealth([connector], [log('success')], now);
    expect(healthy.stale).toBe(false);

    const [unchanged] = evaluateSourceHealth([connector], [log('unchanged', 'No portfolio URL configured for fund')], now);
    expect(unchanged.stale).toBe(false);
    expect(unchanged.lastStatus).toBe('unchanged');

    const errors = [0, 1, 2].map(() => log('error', 'Firecrawl failed (403)'));
    const [failing] = evaluateSourceHealth([connector], errors, now);
    expect(failing.consecutiveFailures).toBe(3);
    // Scheduler-skipped connectors can never clear historic failures, so they
    // are not alerted on (entity-sync surfaces its own failures in-workflow).
    expect(failing.paused).toBe(true);
    expect(failing.stale).toBe(false);
  });
});
