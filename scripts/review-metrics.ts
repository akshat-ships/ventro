/**
 * Print extractor precision from the admin review trail. Run:
 *   npx jiti scripts/review-metrics.ts
 * Exit code 1 when any extraction surface crosses the noisy-source threshold,
 * so CI or a cron job can alert on a degrading engine.
 */
import { createClient } from '@supabase/supabase-js';
import { computeSourcePrecision, flagNoisySources } from '../src/lib/review/metrics';
import { checkSupabaseEnv, missingEnvMessage } from '../src/lib/pipeline/health';

const envProblem = missingEnvMessage(checkSupabaseEnv());
if (envProblem) {
  console.error(`review-metrics: ${envProblem}`);
  process.exit(2);
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function main() {
  const { data: events, error } = await supabase
    .from('admin_review_events')
    .select('item_kind,item_id,new_status,reviewed_at')
    .order('reviewed_at', { ascending: false })
    .limit(2000);
  if (error) throw error;

  const storyIds = (events ?? []).filter(e => e.item_kind === 'story').map(e => e.item_id);
  const publishers = new Map<string, string>();
  if (storyIds.length) {
    const { data: stories } = await supabase.from('stories')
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
  const noisy = flagNoisySources(precision);

  console.log(`Review outcomes: ${outcomes.length}`);
  for (const row of precision) {
    console.log(`  ${row.sourceKey}: ${(row.precision * 100).toFixed(0)}% precision over ${row.reviewed} reviews`);
  }
  if (noisy.length) {
    console.log('\nNoisy surfaces (review these extractors/sources):');
    for (const row of noisy) console.log(`  ${row.sourceKey}: ${row.reason}`);
    process.exitCode = 1;
  } else {
    console.log('\nNo noisy extraction surfaces.');
  }
}

main().catch(error => { console.error(error); process.exit(1); });
