const baseUrl = (process.env.REACT_APP_API_BASE_URL || '').trim().replace(/\/+$/, '');
export const isDemo = !baseUrl;

const localHost = typeof window !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
/**
 * Backend for features that already use the live API while the rest of the Studio runs as the
 * local demo (Avatars). REACT_APP_STUDIO_API_URL, else REACT_APP_API_BASE_URL, else the local
 * backend during development on localhost.
 */
export const studioApiUrl = ((process.env.REACT_APP_STUDIO_API_URL || '').trim() || baseUrl
  || (process.env.NODE_ENV !== 'production' && localHost ? 'http://localhost:8080/api' : '')).replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** Paths are relative to REACT_APP_API_BASE_URL. The API uses a cookie session. */
export function request(path, options) {
  return requestFrom(baseUrl, path, options);
}

/** Same as request, against another API base URL. */
export async function requestFrom(base, path, { body, headers, ...options } = {}) {
  const isForm = body instanceof FormData;
  const requestHeaders = new Headers(headers);
  requestHeaders.set('Accept', 'application/json');
  if (body !== undefined && !isForm) requestHeaders.set('Content-Type', 'application/json');

  let response;
  try {
    response = await fetch(`${base}${path}`, {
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
