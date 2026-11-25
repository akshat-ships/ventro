export interface ReviewOutcome {
  itemKind: string;
  sourceKey: string;
  approved: boolean;
}

export interface SourcePrecision {
  sourceKey: string;
  reviewed: number;
  approved: number;
  rejected: number;
  precision: number;
}

export const REJECTION_ALERT_THRESHOLD = 0.3;
export const MIN_REVIEWS_FOR_PRECISION = 5;

/**
 * Aggregate raw review events into per-source precision. `sourceKey` is the
 * publisher (stories) or fund/company context extracted by the caller; the
 * point is one number per extraction surface: how often does human review
 * confirm what the extractor wrote.
 */
export function computeSourcePrecision(outcomes: ReviewOutcome[]): SourcePrecision[] {
  const bySource = new Map<string, { reviewed: number; approved: number }>();
  for (const outcome of outcomes) {
    const bucket = bySource.get(outcome.sourceKey) ?? { reviewed: 0, approved: 0 };
    bucket.reviewed += 1;
    if (outcome.approved) bucket.approved += 1;
    bySource.set(outcome.sourceKey, bucket);
  }
  return [...bySource.entries()]
    .map(([sourceKey, counts]) => ({
      sourceKey,
      reviewed: counts.reviewed,
      approved: counts.approved,
      rejected: counts.reviewed - counts.approved,
      precision: counts.reviewed > 0 ? counts.approved / counts.reviewed : 0,
    }))
    .sort((a, b) => a.precision - b.precision || b.reviewed - a.reviewed);
}

export interface NoisySource extends SourcePrecision {
  reason: string;
}

export function flagNoisySources(precision: SourcePrecision[]): NoisySource[] {
  return precision
    .filter(p => p.reviewed >= MIN_REVIEWS_FOR_PRECISION && p.precision < 1 - REJECTION_ALERT_THRESHOLD)
    .map(p => ({
      ...p,
      reason: `${Math.round((1 - p.precision) * 100)}% of ${p.reviewed} reviewed items rejected (threshold ${Math.round(REJECTION_ALERT_THRESHOLD * 100)}%)`,
    }));
}
