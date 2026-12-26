const answer = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });

describe('request', () => {
  const variables = ['REACT_APP_STUDIO_API_URL', 'REACT_APP_API_BASE_URL', 'NODE_ENV'];
  const original = { fetch: global.fetch, Headers: global.Headers, env: { ...process.env } };
  /** The client module as built with these environment variables. */
  function client(environment) {
    jest.resetModules();
    for (const name of variables) {
      const value = name in environment ? environment[name] : name === 'NODE_ENV' ? original.env.NODE_ENV : undefined;
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    return require('./client');
  }
  beforeEach(() => { global.Headers = Map; });
  afterEach(() => {
    client(original.env);
    global.fetch = original.fetch;
    global.Headers = original.Headers;
  });

  test('sends the session cookie and a JSON body to the configured address and returns the data', async () => {
    global.fetch = jest.fn().mockResolvedValue(answer({ success: true, data: { id: '123' } }));
    const { request } = client({ REACT_APP_STUDIO_API_URL: 'https://api.test/api/' });
    await expect(request('/admin/titles', { method: 'POST', body: { name: 'Film' } })).resolves.toEqual({ id: '123' });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe('https://api.test/api/admin/titles');
    expect(options).toMatchObject({ method: 'POST', credentials: 'include', body: '{"name":"Film"}' });
    expect(options.headers.get('Content-Type')).toBe('application/json');
  });

  test('uses the older address variable, then port 8080 of this computer, and in production nothing', async () => {
    expect(client({ REACT_APP_API_BASE_URL: '/api' }).apiUrl).toBe('/api');
    expect(client({}).apiUrl).toBe('http://localhost:8080/api');
    const { apiUrl, request } = client({ NODE_ENV: 'production' });
    expect(apiUrl).toBe('');
    await expect(request('/admin/titles')).rejects.toThrow('The backend address is not set');
  });

  test('passes on the reason of a refusal, and reports an ended session', async () => {
    const { onSessionEnd, request } = client({});
    const ended = jest.fn();
    const stop = onSessionEnd(ended);
    global.fetch = jest.fn().mockResolvedValue(answer({ success: false, message: 'The current password is incorrect.', code: 'INVALID_CURRENT_PASSWORD' }, 401));
    await expect(request('/admin/auth/credentials')).rejects.toMatchObject({ status: 401, code: 'INVALID_CURRENT_PASSWORD', message: 'The current password is incorrect.' });
    expect(ended).not.toHaveBeenCalled();

    global.fetch = jest.fn().mockResolvedValue(answer({ success: false, message: 'Sign in to continue.', code: 'ADMIN_AUTH_REQUIRED' }, 401));
    await expect(request('/admin/titles')).rejects.toMatchObject({ code: 'ADMIN_AUTH_REQUIRED' });
    expect(ended).toHaveBeenCalledTimes(1);
    stop();
    await expect(request('/admin/titles')).rejects.toMatchObject({ code: 'ADMIN_AUTH_REQUIRED' });
    expect(ended).toHaveBeenCalledTimes(1);
  });

  test('says when the backend cannot be reached or answers with something else', async () => {
    const { request } = client({});
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(request('/admin/titles')).rejects.toThrow('The backend is unreachable at http://localhost:8080/api');
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } });
    await expect(request('/admin/titles')).rejects.toThrow('did not return valid JSON');
  });
});
