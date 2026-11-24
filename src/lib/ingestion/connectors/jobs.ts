import { SourceConnector, FetchResult } from '@/types';
import { dumpRawResponse } from '../raw-dump';
import crypto from 'crypto';
import { evidenceCore } from '@/lib/intelligence/evidence/with-repository';

function computeStableContentHash(content: string, url: string): string {
  const canonicalUrl = evidenceCore.canonicalizeUrl(url).canonicalUrl;
  const input = content && content.trim().length > 0 ? content : canonicalUrl;
  return crypto.createHash('sha256').update(input).digest('hex');
}

interface JobBoardConfig {
  board: 'greenhouse' | 'lever' | 'ashby';
  org: string;
}

export interface JobPosting {
  title: string;
  absolute_url: string;
  updated_at?: string;
  content?: string;
  departments?: { name?: string }[];
  offices?: { name?: string }[];
}

const USER_AGENT = 'VentroBot/1.0 (+https://ventro.ai/bot)';

export function parseJobBoardConfig(notes: string | null, sourceId: string): JobBoardConfig | null {
  if (typeof notes !== 'string') return null;
  const match = notes.match(/JOBS:\s*({.+?})(?:\s|$)/i);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]) as Partial<JobBoardConfig>;
    if ((parsed.board === 'greenhouse' || parsed.board === 'lever' || parsed.board === 'ashby') && typeof parsed.org === 'string' && parsed.org.trim()) {
      return { board: parsed.board, org: parsed.org.trim() };
    }
  } catch {
    // fall through
  }
  console.warn(`Invalid JOBS config for ${sourceId}`);
  return null;
}

export function boardUrl(config: JobBoardConfig): string {
  switch (config.board) {
    case 'greenhouse': return `https://boards-api.greenhouse.io/v1/boards/${config.org}/jobs?content=true`;
    case 'lever': return `https://api.lever.co/v0/postings/${config.org}?mode=json`;
    case 'ashby': return `https://api.ashbyhq.com/posting-api/job-board/${config.org}`;
  }
}

/**
 * Normalize one provider payload into a job posting list. Exported pure so the
 * provider shapes can be unit tested without network access.
 */
export function extractPostings(config: JobBoardConfig, payload: unknown): JobPosting[] {
  if (!payload || typeof payload !== 'object') return [];
  if (config.board === 'greenhouse') {
    const jobs = (payload as { jobs?: unknown }).jobs;
    return Array.isArray(jobs) ? (jobs as JobPosting[]) : [];
  }
  if (config.board === 'lever') {
    return Array.isArray(payload) ? (payload as JobPosting[]) : [];
  }
  // ashby: { jobs: [...] }
  const jobs = (payload as { jobs?: unknown }).jobs;
  return Array.isArray(jobs) ? (jobs as JobPosting[]) : [];
}

export function postingToFetchResult(
  source: SourceConnector,
  posting: JobPosting,
  fetchedAt: string,
): FetchResult | null {
  const url = posting.absolute_url || '';
  const title = (posting.title || '').trim();
  if (!/^https?:\/\//i.test(url) || !title) return null;
  const departments = (posting.departments || []).map(d => d?.name).filter(Boolean).join(', ');
  const offices = (posting.offices || []).map(o => o?.name).filter(Boolean).join(', ');
  const content = [title, departments && `Teams: ${departments}`, offices && `Locations: ${offices}`]
    .filter(Boolean).join('\n');
  return {
    source_id: source.source_id,
    url,
    fetched_at: fetchedAt,
    content_hash: computeStableContentHash(content, url),
    raw_content: content,
    metadata: {
      title,
      published_at: posting.updated_at || undefined,
      publisher: source.name,
      excerpt: `${departments || 'Hiring'}${offices ? ` — ${offices}` : ''}`,
      language: 'en',
    },
    permissions: {
      can_store_raw: true,
      can_store_full_text: true,
      max_retention_days: source.retention_max_days,
      attribution_required: true,
    },
  };
}

export async function fetchJobs(source: SourceConnector): Promise<FetchResult[]> {
  const config = parseJobBoardConfig(source.notes, source.source_id);
  if (!config) throw new Error(`No JOBS config in notes for ${source.source_id}`);

  const url = boardUrl(config);
  const fetchedAt = new Date().toISOString();
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Job board fetch failed for ${source.source_id}: HTTP ${response.status}`);

  const body = await response.text();
  await dumpRawResponse({
    sourceId: source.source_id,
    url,
    body,
    contentType: response.headers.get('content-type') || 'application/json',
    fetchedAt,
    accessMethod: 'jobs',
  });

  let payload: unknown;
  try { payload = JSON.parse(body); } catch { throw new Error(`Invalid JSON from job board for ${source.source_id}`); }

  const results = extractPostings(config, payload)
    .map(posting => postingToFetchResult(source, posting, fetchedAt))
    .filter((result): result is FetchResult => result !== null);

  if (!results.length) throw new Error(`No job postings returned for ${source.source_id}`);
  return results;
}
