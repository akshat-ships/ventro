/**
 * Daily intelligence gate. Run before the entity/funding/thesis/pattern block:
 *   npx jiti scripts/daily-gate.ts
 * Exit 0 when the block should run now, 1 when it ran recently enough.
 *
 * The old gate compared the wall clock to the 02:00 UTC hour, but GitHub drops
 * or delays most hourly triggers, so the block silently stopped running for
 * days. This checks the last successful entity_sync run instead.
 */
import { createClient } from '@supabase/supabase-js';
import { shouldRunDailyBlock } from '../src/lib/pipeline/daily-gate';
import { checkSupabaseEnv, missingEnvMessage } from '../src/lib/pipeline/health';

function fallbackToWallClock(reason: string): never {
  const hour = new Date().getUTCHours();
  const run = hour === 2;
  console.error(`daily-gate: ${reason}; falling back to wall-clock gate (hour=${hour}) -> ${run ? 'run' : 'skip'}`);
  process.exit(run ? 0 : 1);
}

const envProblem = missingEnvMessage(checkSupabaseEnv());
if (envProblem) {
  fallbackToWallClock(`${envProblem}`);
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function main() {
  const intervalHours = Number(process.env.DAILY_BLOCK_INTERVAL_HOURS ?? '') || undefined;
  const { data, error } = await supabase
    .from('pipeline_runs')
    .select('completed_at,status')
    .eq('pipeline_type', 'entity_sync')
    .eq('status', 'completed')
    .order('completed_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(`pipeline_runs lookup failed: ${error.message}`);

  const decision = shouldRunDailyBlock(data?.completed_at ?? null, new Date(), intervalHours);
  console.log(`daily-gate: ${decision.reason} -> ${decision.run ? 'run' : 'skip'}`);
  process.exit(decision.run ? 0 : 1);
}

main().catch(error => {
  fallbackToWallClock(error instanceof Error ? error.message : String(error));
});
