const FETCH_ATTEMPTS = Math.max(1, Number(process.env.INGESTION_FETCH_ATTEMPTS ?? 3));
const FETCH_BACKOFF_MS = Math.max(0, Number(process.env.INGESTION_FETCH_BACKOFF_MS ?? 1000));

const TRANSIENT_MESSAGE_HINTS = [
  'fetch failed',
  'network',
  'socket',
  'econnreset',
  'econnrefused',
  'etimedout',
  'enotfound',
  'eai_again',
  'und_err',
  'timeout',
];

export function isTransientFetchError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true;
  const message = error.message.toLowerCase();
  return TRANSIENT_MESSAGE_HINTS.some(hint => message.includes(hint));
}

export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

/**
 * fetch with bounded retries for transient failures.
 *
 * GitHub's hourly scheduler delivers far fewer runs than it promises, so a
 * single network blip against an upstream host used to become a permanent
 * `error` row and trip the three-strike connector alert. Retrying here keeps
 * one blip from being recorded as a source failure at all.
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  label: string,
  timeoutMs = 15000,
): Promise<Response> {
  const rest: RequestInit = { ...init };
  delete rest.signal;
  let lastError: unknown;

  for (let attempt = 1; attempt <= FETCH_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs) });
      if (!isRetryableStatus(response.status) || attempt === FETCH_ATTEMPTS) {
        return response;
      }
      await response.body?.cancel().catch(() => {});
      console.warn(`${label} returned HTTP ${response.status} (attempt ${attempt}/${FETCH_ATTEMPTS}), retrying`);
    } catch (error) {
      lastError = error;
      if (!isTransientFetchError(error) || attempt === FETCH_ATTEMPTS) throw error;
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`${label} failed (attempt ${attempt}/${FETCH_ATTEMPTS}): ${message}, retrying`);
    }

    if (attempt < FETCH_ATTEMPTS) {
      await new Promise(resolve => setTimeout(resolve, FETCH_BACKOFF_MS * attempt));
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`${label} failed after ${FETCH_ATTEMPTS} attempts`);
}
