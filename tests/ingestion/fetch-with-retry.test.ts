describe('fetchWithRetry', () => {
  const originalFetch = global.fetch;

  function loadModule(env: Record<string, string> = {}) {
    jest.resetModules();
    process.env.INGESTION_FETCH_ATTEMPTS = '3';
    process.env.INGESTION_FETCH_BACKOFF_MS = '0';
    Object.assign(process.env, env);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('../../src/lib/ingestion/fetch-with-retry') as typeof import('../../src/lib/ingestion/fetch-with-retry');
  }

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.INGESTION_FETCH_ATTEMPTS;
    delete process.env.INGESTION_FETCH_BACKOFF_MS;
    jest.restoreAllMocks();
  });

  it('retries a transient network error and returns the eventual response', async () => {
    const { fetchWithRetry } = loadModule();
    const fetchMock = jest.fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce({ status: 200, ok: true } as Response);
    global.fetch = fetchMock as unknown as typeof fetch;

    const response = await fetchWithRetry('https://sebi.gov.in/sebirss.xml', {}, 'test feed');

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries 5xx and 429 responses, then gives up after the attempt budget', async () => {
    const { fetchWithRetry } = loadModule();
    const fetchMock = jest.fn().mockResolvedValue({ status: 503, ok: false, body: null } as Response);
    global.fetch = fetchMock as unknown as typeof fetch;

    const response = await fetchWithRetry('https://sebi.gov.in', {}, 'test html');

    expect(response.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not retry a 404', async () => {
    const { fetchWithRetry } = loadModule();
    const fetchMock = jest.fn().mockResolvedValue({ status: 404, ok: false, body: null } as Response);
    global.fetch = fetchMock as unknown as typeof fetch;

    const response = await fetchWithRetry('https://example.com/gone', {}, 'test');

    expect(response.status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws the last error after exhausting transient failures', async () => {
    const { fetchWithRetry } = loadModule();
    global.fetch = jest.fn().mockRejectedValue(new TypeError('fetch failed')) as unknown as typeof fetch;

    await expect(fetchWithRetry('https://sebi.gov.in', {}, 'test')).rejects.toThrow('fetch failed');
    expect((global.fetch as unknown as jest.Mock).mock.calls).toHaveLength(3);
  });

  it('does not retry a non-transient error such as an invalid URL', async () => {
    const { fetchWithRetry } = loadModule();
    const fetchMock = jest.fn().mockRejectedValue(new TypeError('Invalid URL'));
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(fetchWithRetry('not-a-url', {}, 'test')).rejects.toThrow('Invalid URL');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
