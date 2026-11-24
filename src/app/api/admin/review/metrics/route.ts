import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import { ingestionSupabase } from '@/lib/supabase/ingestion';
import { computeSourcePrecision, flagNoisySources } from '@/lib/review/metrics';

export const dynamic = 'force-dynamic';

export async function GET() {
  const client = await createServerClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data: admin } = await ingestionSupabase.from('admin_users')
    .select('user_id').eq('user_id', user.id).maybeSingle();
  if (!admin) return NextResponse.json({ error: 'Admin access required' }, { status: 403 });

  const { data: events, error } = await ingestionSupabase
    .from('admin_review_events')
    .select('item_kind,item_id,previous_status,new_status,reviewed_at')
    .order('reviewed_at', { ascending: false })
    .limit(2000);
  if (error) return NextResponse.json({ error: 'Review events unavailable' }, { status: 503 });

  // Join review outcomes back to the publisher that produced each story, so
  // precision is attributable to an extraction surface.
  const storyIds = events.filter(e => e.item_kind === 'story').map(e => e.item_id);
  const publishers = new Map<string, string>();
  if (storyIds.length) {
    const { data: stories } = await ingestionSupabase.from('stories')
      .select('id,publisher').in('id', storyIds.slice(0, 500));
    for (const story of stories ?? []) publishers.set(story.id, story.publisher || 'unknown');
  }

  const outcomes = (events ?? []).map(event => ({
    itemKind: event.item_kind,
    sourceKey: event.item_kind === 'story'
      ? `story:${publishers.get(event.item_id) || 'unknown'}`
      : event.item_kind,
    approved: event.new_status === 'verified',
  }));

  const precision = computeSourcePrecision(outcomes);
  return NextResponse.json({
    window: { events: outcomes.length },
    precision,
    noisy: flagNoisySources(precision),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
