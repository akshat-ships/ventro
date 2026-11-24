import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import { ingestionSupabase } from '@/lib/supabase/ingestion';
import { evaluateSourceHealth } from '@/lib/pipeline/health';

export const dynamic = 'force-dynamic';

export async function GET() {
  const client = await createServerClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data: admin } = await ingestionSupabase.from('admin_users')
    .select('user_id').eq('user_id', user.id).maybeSingle();
  if (!admin) return NextResponse.json({ error: 'Admin access required' }, { status: 403 });

  const [connectors, logs] = await Promise.all([
    ingestionSupabase.from('source_connectors')
      .select('source_id,cadence,status').neq('status', 'rejected'),
    ingestionSupabase.from('source_fetch_logs')
      .select('source_id,status,items_new,fetched_at')
      .order('fetched_at', { ascending: false })
      .limit(5000),
  ]);
  if (connectors.error || logs.error) {
    return NextResponse.json({ error: 'Pipeline data unavailable' }, { status: 503 });
  }

  const health = evaluateSourceHealth(connectors.data ?? [], logs.data ?? []);
  const degraded = health.filter(source => source.stale);
  return NextResponse.json({
    checkedAt: new Date().toISOString(),
    totals: {
      connectors: health.length,
      healthy: health.length - degraded.length,
      degraded: degraded.length,
    },
    degraded,
    health,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
