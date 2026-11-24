export interface ConnectorRecord {
  source_id: string;
  cadence: string | null;
  status: string;
}

export interface FetchLogRecord {
  source_id: string;
  status: string;
  items_new: number | null;
  fetched_at: string;
}

export interface SourceHealth {
  sourceId: string;
  cadence: string | null;
  lastFetchAt: string | null;
  lastStatus: string | null;
  hoursSinceFetch: number | null;
  consecutiveFailures: number;
  stale: boolean;
  reasons: string[];
}

export const STALE_HOURS: Record<string, number> = {
  realtime: 6,
  hourly: 24,
  daily: 72,
  weekly: 336,
  on_demand: Infinity,
};

export const MAX_CONSECUTIVE_FAILURES = 3;

/**
 * Pure health evaluation over the fetch log so it can be unit tested and
 * reused by both the API route and the alert script.
 */
export function evaluateSourceHealth(
  connectors: ConnectorRecord[],
  logs: FetchLogRecord[],
  now: Date = new Date(),
): SourceHealth[] {
  const logsBySource = new Map<string, FetchLogRecord[]>();
  for (const log of logs) {
    const list = logsBySource.get(log.source_id) ?? [];
    list.push(log);
    logsBySource.set(log.source_id, list);
  }

  return connectors.map(connector => {
    const sourceLogs = (logsBySource.get(connector.source_id) ?? [])
      .sort((a, b) => b.fetched_at.localeCompare(a.fetched_at));
    const latest = sourceLogs[0] ?? null;
    const hoursSinceFetch = latest
      ? (now.getTime() - new Date(latest.fetched_at).getTime()) / 3_600_000
      : null;
    let consecutiveFailures = 0;
    for (const log of sourceLogs) {
      if (log.status === 'error') consecutiveFailures += 1; else break;
    }

    const staleLimit = STALE_HOURS[connector.cadence ?? ''] ?? STALE_HOURS.daily;
    const reasons: string[] = [];
    if (!latest) reasons.push('never fetched');
    else if (hoursSinceFetch !== null && hoursSinceFetch > staleLimit) {
      reasons.push(`last fetch ${Math.round(hoursSinceFetch)}h ago exceeds ${connector.cadence ?? 'daily'} budget of ${staleLimit}h`);
    }
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      reasons.push(`${consecutiveFailures} consecutive failures`);
    }

    return {
      sourceId: connector.source_id,
      cadence: connector.cadence,
      lastFetchAt: latest?.fetched_at ?? null,
      lastStatus: latest?.status ?? null,
      hoursSinceFetch: hoursSinceFetch === null ? null : Math.round(hoursSinceFetch * 10) / 10,
      consecutiveFailures,
      stale: reasons.length > 0,
      reasons,
    };
  });
}
