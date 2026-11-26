-- Migration: Model run budget snapshots
-- Date: 2026-11-26
-- Description: Persists BudgetGuard metrics per pipeline run so budget/cost telemetry is not lost.
--              persistMetrics() in src/lib/pipeline/budget.ts upserts on run_id.
-- Depends on: 20261007030000 (pipeline orchestration — public.update_updated_at_column())

CREATE TABLE IF NOT EXISTS public.model_run_budget_snapshots (
  run_id TEXT PRIMARY KEY,
  total_cost_usd NUMERIC(12, 6) NOT NULL DEFAULT 0,
  total_tokens_input BIGINT NOT NULL DEFAULT 0,
  total_tokens_output BIGINT NOT NULL DEFAULT 0,
  stage_costs JSONB NOT NULL DEFAULT '{}',
  stage_tokens JSONB NOT NULL DEFAULT '{}',
  stage_latency JSONB NOT NULL DEFAULT '{}',
  alerts JSONB NOT NULL DEFAULT '[]',
  provider_budgets JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_model_run_budget_snapshots_updated_at
  ON public.model_run_budget_snapshots(updated_at DESC);

DROP TRIGGER IF EXISTS update_model_run_budget_snapshots_updated_at ON public.model_run_budget_snapshots;
CREATE TRIGGER update_model_run_budget_snapshots_updated_at
  BEFORE UPDATE ON public.model_run_budget_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Service-role only; budget telemetry is never exposed to anon/authenticated clients
ALTER TABLE public.model_run_budget_snapshots ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.model_run_budget_snapshots TO service_role;

COMMENT ON TABLE public.model_run_budget_snapshots IS 'Per-run BudgetGuard snapshot: cost, tokens, stage breakdown, alerts and provider budgets';
COMMENT ON COLUMN public.model_run_budget_snapshots.run_id IS 'pipeline_runs.id as text (also accepts non-UUID worker scopes such as leased-work)';
