import { evaluateSourceHealth, MAX_CONSECUTIVE_FAILURES } from '@/lib/pipeline/health';
import { computeSourcePrecision, flagNoisySources } from '@/lib/review/metrics';
import { extractPostings, parseJobBoardConfig, boardUrl, postingToFetchResult } from '@/lib/ingestion/connectors/jobs';
import { SourceConnector } from '@/types';

jest.mock('@/lib/r2/client', () => ({
  uploadToR2: jest.fn(async () => ({ success: true })),
  generateR2Key: jest.fn(() => 'test-key'),
}));

describe('pipeline health', () => {
  const connector = { source_id: 'acme-blog', cadence: 'daily', status: 'approved' };
  const now = new Date('2026-11-24T12:00:00Z');

  it('marks a source never fetched as stale', () => {
    const health = evaluateSourceHealth([connector], [], now);
    expect(health[0].stale).toBe(true);
    expect(health[0].reasons).toEqual(['never fetched']);
  });

  it('ignores historic failures for entity-sync-managed portfolio connectors', () => {
    const portfolio = { source_id: 'official-portfolio-446fd160', cadence: 'weekly', status: 'approved' };
    const logs = Array.from({ length: MAX_CONSECUTIVE_FAILURES + 2 }, (_, index) => ({
      source_id: 'official-portfolio-446fd160', status: 'error', items_new: 0,
      fetched_at: new Date(now.getTime() - (index + 1) * 3_600_000).toISOString(),
    }));
    const health = evaluateSourceHealth([portfolio], logs, now);
    expect(health[0].paused).toBe(true);
    expect(health[0].stale).toBe(false);
    expect(health[0].reasons).toEqual([]);
  });

  it('does not mark an on_demand source stale just because it has no log', () => {
    const onDemand = evaluateSourceHealth([{ source_id: 'tavily-search', cadence: 'on_demand', status: 'approved' }], [], now);
    expect(onDemand[0].stale).toBe(false);
    expect(onDemand[0].reasons).toEqual([]);
  });

  it('ignores historic failures for paused (on_demand) connectors', () => {
    const pausedConnector = { source_id: 'a16z-blog', cadence: 'on_demand', status: 'approved' };
    const logs = Array.from({ length: MAX_CONSECUTIVE_FAILURES + 2 }, (_, index) => ({
      source_id: 'a16z-blog', status: 'error', items_new: 0,
      fetched_at: new Date(now.getTime() - (index + 1) * 3_600_000).toISOString(),
    }));
    const health = evaluateSourceHealth([pausedConnector], logs, now);
    expect(health[0].paused).toBe(true);
    expect(health[0].stale).toBe(false);
    expect(health[0].reasons).toEqual([]);
  });

  it('marks a daily source stale past its 72h budget and healthy within it', () => {
    const fresh = evaluateSourceHealth([connector], [{ source_id: 'acme-blog', status: 'success', items_new: 2, fetched_at: '2026-11-23T12:00:00Z' }], now);
    expect(fresh[0].stale).toBe(false);
    const stale = evaluateSourceHealth([connector], [{ source_id: 'acme-blog', status: 'success', items_new: 2, fetched_at: '2026-11-19T12:00:00Z' }], now);
    expect(stale[0].stale).toBe(true);
    expect(stale[0].reasons[0]).toContain('exceeds daily budget');
  });

  it('flags consecutive failures at the threshold', () => {
    const logs = Array.from({ length: MAX_CONSECUTIVE_FAILURES }, (_, index) => ({
      source_id: 'acme-blog', status: 'error', items_new: 0,
      fetched_at: new Date(now.getTime() - (index + 1) * 3_600_000).toISOString(),
    }));
    const health = evaluateSourceHealth([connector], logs, now);
    expect(health[0].stale).toBe(true);
    expect(health[0].reasons.join(' ')).toContain('consecutive failures');
  });
});

describe('review precision', () => {
  it('aggregates approval rates per source and sorts worst first', () => {
    const outcomes = [
      { itemKind: 'story', sourceKey: 'story:Acme', approved: false },
      { itemKind: 'story', sourceKey: 'story:Acme', approved: false },
      { itemKind: 'story', sourceKey: 'story:Beta', approved: true },
      { itemKind: 'funding_round', sourceKey: 'funding_round', approved: true },
    ];
    const precision = computeSourcePrecision(outcomes);
    expect(precision[0].sourceKey).toBe('story:Acme');
    expect(precision[0].precision).toBe(0);
    expect(precision.find(row => row.sourceKey === 'story:Beta')?.precision).toBe(1);
  });

  it('does not flag sources below the review floor but flags persistent rejections', () => {
    const few = flagNoisySources([{ sourceKey: 'story:Acme', reviewed: 3, approved: 0, rejected: 3, precision: 0 }]);
    expect(few).toHaveLength(3 - 3);
    const many = flagNoisySources([{ sourceKey: 'story:Acme', reviewed: 10, approved: 2, rejected: 8, precision: 0.2 }]);
    expect(many).toHaveLength(1);
    expect(many[0].reason).toContain('80%');
  });
});

describe('job board connector', () => {
  it('parses a JOBS config from connector notes and rejects invalid JSON', () => {
    expect(parseJobBoardConfig('rights ok. JOBS: {"board":"greenhouse","org":"acme"} extra', 's1'))
      .toEqual({ board: 'greenhouse', org: 'acme' });
    expect(parseJobBoardConfig('JOBS: {broken', 's1')).toBeNull();
    expect(parseJobBoardConfig(null, 's1')).toBeNull();
  });

  it('builds provider board URLs', () => {
    expect(boardUrl({ board: 'greenhouse', org: 'acme' })).toContain('boards-api.greenhouse.io');
    expect(boardUrl({ board: 'lever', org: 'acme' })).toContain('api.lever.co');
    expect(boardUrl({ board: 'ashby', org: 'acme' })).toContain('api.ashbyhq.com');
  });

  it('extracts postings from each provider shape', () => {
    expect(extractPostings({ board: 'greenhouse', org: 'x' }, { jobs: [{ title: 'a' }] })).toHaveLength(1);
    expect(extractPostings({ board: 'lever', org: 'x' }, [{ title: 'a' }])).toHaveLength(1);
    expect(extractPostings({ board: 'ashby', org: 'x' }, { jobs: [{ title: 'a' }] })).toHaveLength(1);
    expect(extractPostings({ board: 'lever', org: 'x' }, { weird: true })).toHaveLength(0);
  });

  it('maps a posting to a FetchResult and drops invalid ones', () => {
    const source = {
      source_id: 'acme-jobs', name: 'Acme', retention_max_days: 90,
    } as unknown as SourceConnector;
    const result = postingToFetchResult(source, {
      title: 'Senior Engineer', absolute_url: 'https://jobs.acme.com/1',
      departments: [{ name: 'Platform' }], offices: [{ name: 'Bengaluru' }],
    }, '2026-11-24T00:00:00Z');
    expect(result?.metadata?.title).toBe('Senior Engineer');
    expect(result?.raw_content).toContain('Platform');
    expect(result?.content_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(postingToFetchResult(source, { title: 'x', absolute_url: 'not-a-url' }, '2026-11-24T00:00:00Z')).toBeNull();
  });
});
