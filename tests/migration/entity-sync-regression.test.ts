import { readFileSync } from 'fs';
import { resolve } from 'path';

const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261009010000_entity_sync_and_round_visibility.sql'), 'utf8');

describe('entity sync and round visibility migration', () => {
  test('adds the hosted entity pipeline and all four YC seasons', () => {
    expect(sql).toContain("ADD VALUE IF NOT EXISTS 'entity_sync'");
    expect(sql).toContain("season IN ('W', 'P', 'S', 'F')");
  });

  test('keeps portfolio provenance visible under RLS', () => {
    expect(sql).toContain('source_url TEXT');
    expect(sql).toContain('Public can view fund portfolio');
  });

  test('does not hide a round when its investor is undisclosed', () => {
    expect(sql).toMatch(/LEFT JOIN public\.round_participants rp/);
    // The view's WHERE clause must not filter on rp.verification_status
    // (participants may keep it in the JOIN's ON clause).
    const viewSql = sql.slice(sql.indexOf('CREATE OR REPLACE VIEW public.investment_graph'));
    expect(viewSql).not.toMatch(/WHERE[^;]*AND rp\.verification_status/);
  });
});
