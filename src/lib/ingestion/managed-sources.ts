/**
 * Connectors whose content is produced by entity-sync (Firecrawl scrape of the
 * fund's portfolio page), not by the generic HTML fetcher. Fetching them again
 * from the scheduler is redundant and reliably bot-blocked (403/429), which
 * poisons the connector-health failure counter.
 */
export const ENTITY_SYNC_MANAGED_PREFIX = 'official-portfolio-';

export function isEntitySyncManaged(sourceId: string): boolean {
  return sourceId.startsWith(ENTITY_SYNC_MANAGED_PREFIX);
}
