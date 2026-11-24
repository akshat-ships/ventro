import { createErrorResponse, createSuccessResponse, handleApiError } from '@/lib/api/errors';
import { createServerClient } from '@/lib/supabase/server';

const ALLOWED_TOPICS = new Set(['foundation_models', 'infrastructure', 'applications', 'robotics', 'hardware', 'research', 'other']);
const ALLOWED_GEOS = new Set(['us', 'india', 'eu', 'israel', 'canada', 'uk', 'sea', 'global']);
const ALLOWED_STAGES = new Set(['pre_seed', 'seed', 'series_a', 'series_b', 'series_c', 'series_d', 'series_e', 'growth', 'public', 'ipo', 'acquisition', 'grant', 'debt', 'convertible', 'safe', 'other']);
const MAX_PER_LIST = 20;

function sanitizeList(value: unknown, allowed: Set<string>): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && allowed.has(item)))]
    .slice(0, MAX_PER_LIST);
}

export async function GET() {
  try {
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return createErrorResponse('Unauthorized', 401, 'UNAUTHORIZED');
    const { data, error } = await supabase.from('user_profiles')
      .select('ai_topics,geographies,stages').eq('id', user.id).maybeSingle();
    if (error) throw error;
    return createSuccessResponse({
      watchlist: {
        domains: data?.ai_topics ?? [],
        geographies: data?.geographies ?? [],
        stages: data?.stages ?? [],
      },
    });
  } catch (error) {
    return handleApiError(error, 500, 'WATCHLIST_READ_FAILED');
  }
}

export async function PUT(request: Request) {
  try {
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return createErrorResponse('Unauthorized', 401, 'UNAUTHORIZED');
    let body: unknown;
    try { body = await request.json(); } catch {
      return createErrorResponse('Invalid JSON', 400, 'INVALID_JSON');
    }
    const input = (body ?? {}) as Record<string, unknown>;
    const update = {
      ai_topics: sanitizeList(input.domains, ALLOWED_TOPICS),
      geographies: sanitizeList(input.geographies, ALLOWED_GEOS),
      stages: sanitizeList(input.stages, ALLOWED_STAGES),
    };
    const { error } = await supabase.from('user_profiles').update(update).eq('id', user.id);
    if (error) throw error;
    return createSuccessResponse({ watchlist: { domains: update.ai_topics, geographies: update.geographies, stages: update.stages } });
  } catch (error) {
    return handleApiError(error, 500, 'WATCHLIST_UPDATE_FAILED');
  }
}
