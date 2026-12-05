const baseUrl = (process.env.REACT_APP_API_BASE_URL || '').trim().replace(/\/+$/, '');
export const isDemo = !baseUrl;

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** Paths are relative to REACT_APP_API_BASE_URL. The API uses a cookie session. */
export async function request(path, { body, headers, ...options } = {}) {
  const isForm = body instanceof FormData;
  const requestHeaders = new Headers(headers);
  requestHeaders.set('Accept', 'application/json');
  if (body !== undefined && !isForm) requestHeaders.set('Content-Type', 'application/json');

  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...options,
      credentials: 'include',
      headers: requestHeaders,
      body: body === undefined || isForm ? body : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('The backend is unreachable. Check the API URL and connection.');
  }
  const data = (response.headers.get('content-type') || '').includes('json')
    ? await response.json().catch(() => null)
    : null;
  if (!response.ok) {
    const message = typeof data?.message === 'string' ? data.message : `The server returned HTTP ${response.status}.`;
    throw new ApiError(message, response.status, data?.code);
  }
  if (response.status === 204) return undefined;
  if (data === null) throw new ApiError('The backend did not return valid JSON.', response.status);
  return data;
}
