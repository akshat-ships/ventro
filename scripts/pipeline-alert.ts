/**
 * Pipeline staleness alert. Run after ingestion (cron or CI):
 *   npx jiti scripts/pipeline-alert.ts
 * Exit code 1 when any approved connector is stale or failing repeatedly, so
 * the scheduled workflow can open an issue or send a notification.
 */
import { createClient } from '@supabase/supabase-js';
import { evaluateSourceHealth, checkSupabaseEnv, missingEnvMessage } from '../src/lib/pipeline/health';

const envProblem = missingEnvMessage(checkSupabaseEnv());
if (envProblem) {
  console.error(`pipeline-alert: ${envProblem}`);
  process.exit(2);
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function main() {
  const [connectors, logs] = await Promise.all([
    supabase.from('source_connectors')
      .select('source_id,cadence,status').eq('status', 'approved'),
    supabase.from('source_fetch_logs')
      .select('source_id,status,items_new,fetched_at')
      .order('fetched_at', { ascending: false })
      .limit(5000),
  ]);
  if (connectors.error) throw connectors.error;
  if (logs.error) throw logs.error;

  const health = evaluateSourceHealth(connectors.data ?? [], logs.data ?? []);
  const degraded = health.filter(source => source.stale);
  const paused = health.filter(source => source.paused);

  console.log(`Pipeline health: ${health.length - degraded.length - paused.length}/${health.length - paused.length} connectors healthy (${paused.length} paused, not alerted)`);
  if (degraded.length) {
    console.log('\nDegraded connectors:');
    for (const source of degraded) {
      console.log(`  ${source.sourceId} (${source.cadence ?? 'no cadence'}): ${source.reasons.join('; ')}`);
    }
    process.exitCode = 1;
  } else {
    console.log('All connectors within freshness and failure budgets.');
  }
}

main().catch(error => { console.error(error); process.exit(1); });
