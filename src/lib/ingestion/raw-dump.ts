import { uploadToR2 } from '@/lib/r2/client';
import crypto from 'crypto';

export interface RawDumpInput {
  sourceId: string;
  url: string;
  body: string;
  contentType: string;
  fetchedAt: string;
  accessMethod: string;
}

export interface RawDumpResult {
  key: string | null;
  stored: boolean;
  error?: string;
}

/**
 * Persist the untouched response body of a fetch to R2 before any parsing or
 * filtering happens, so re-processing never depends on the source still
 * serving the same content. Keys are content-addressed per source per day.
 */
export async function dumpRawResponse(input: RawDumpInput): Promise<RawDumpResult> {
  if (!input.body) return { key: null, stored: false, error: 'empty body' };
  const date = input.fetchedAt.slice(0, 10).replace(/-/g, '/');
  const hash = crypto.createHash('sha256').update(input.body).digest('hex').slice(0, 32);
  const key = `raw/${input.sourceId}/${date}/${hash}.${extensionFor(input.contentType)}`;
  const result = await uploadToR2(key, input.body, input.contentType, {
    source_id: input.sourceId,
    url: input.url.slice(0, 800),
    access_method: input.accessMethod,
    fetched_at: input.fetchedAt,
  });
  if (!result.success) return { key, stored: false, error: result.error || 'unknown error' };
  return { key, stored: true };
}

function extensionFor(contentType: string): string {
  if (contentType.includes('html')) return 'html';
  if (contentType.includes('xml')) return 'xml';
  if (contentType.includes('json')) return 'json';
  return 'txt';
}
