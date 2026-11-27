-- Pause chronically failing connectors so the health alert is actionable.
-- Every connector listed here returned zero items on every recent run:
--   * dead RSS feeds (HTTP 404 on all candidate feed URLs)
--   * bot-blocked HTML/RSS (HTTP 403/429 from GitHub Actions runners)
--   * API connectors returning zero results (config or auth repair needed)
-- They contribute no signal today but keep 'Alert on stale or failing
-- connectors' permanently red. Paused connectors (cadence 'on_demand') are
-- skipped by the scheduler and ignored by the health check. Re-enable a
-- connector by repairing its feed URL / config and setting cadence back.

DO $$
DECLARE
  paused text[] := ARRAY[
    'a16z-blog',
    'index-ventures-blog',
    'khosla-ventures-blog',
    'general-catalyst-blog',
    'anthropic-blog',
    'google-deepmind-blog',
    'meta-ai-blog',
    'cohere-blog',
    'mistral-ai-blog',
    'scale-ai-blog',
    'perplexity-blog',
    'venturebeat-ai',
    'gv-blog',
    'pib-releases',
    'pib-rss',
    'hacker-news',
    'github-releases',
    'huggingface-models',
    'sec-edgar',
    'yc-directory-evidence'
  ];
BEGIN
  UPDATE public.source_connectors
  SET cadence = 'on_demand'
  WHERE source_id = ANY(paused)
    AND cadence IS DISTINCT FROM 'on_demand';
END $$;
