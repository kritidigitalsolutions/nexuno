const jsonResponse = (data, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  json: async () => data,
});

describe('HTTP transport', () => {
  const originalBase = process.env.REACT_APP_API_BASE_URL;
  const originalFetch = global.fetch;
  const originalHeaders = global.Headers;
  beforeEach(() => {
    global.Headers ??= Map;
  });
  afterEach(() => {
    if (originalBase === undefined) delete process.env.REACT_APP_API_BASE_URL;
    else process.env.REACT_APP_API_BASE_URL = originalBase;
    global.fetch = originalFetch;
    global.Headers = originalHeaders;
    jest.resetModules();
  });

  test('uses the configured API prefix, browser session, and JSON request body', async () => {
    process.env.REACT_APP_API_BASE_URL = '/api/';
    global.fetch = jest.fn().mockResolvedValue(jsonResponse({ id: '123' }));
    const { request, isDemo } = require('./client');
    expect(isDemo).toBe(false);
    await expect(request('/admin/titles', { method: 'POST', body: { name: 'Film' } })).resolves.toEqual({ id: '123' });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe('/api/admin/titles');
    expect(options).toMatchObject({ method: 'POST', credentials: 'include', body: '{"name":"Film"}' });
    expect(options.headers.get('Content-Type')).toBe('application/json');
  });

  test('preserves a server error without switching to demo data', async () => {
    process.env.REACT_APP_API_BASE_URL = '/api';
    global.fetch = jest.fn().mockResolvedValue(jsonResponse({ message: 'Sign-in required', code: 'UNAUTHENTICATED' }, 401));
    const { request } = require('./client');
    await expect(request('/admin/console')).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED', message: 'Sign-in required' });
  });
});
