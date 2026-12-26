const configured = (process.env.REACT_APP_STUDIO_API_URL || '').trim() || (process.env.REACT_APP_API_BASE_URL || '').trim();
// The session cookie is SameSite=Lax: in development the backend must be reached on the panel's own host name.
const developmentUrl = () => process.env.NODE_ENV !== 'production' && typeof window !== 'undefined'
  ? `http://${window.location.hostname}:8080/api` : '';

/**
 * Address of the Nexuno backend: REACT_APP_STUDIO_API_URL, else REACT_APP_API_BASE_URL, else port 8080
 * of this computer during development. Empty only in a production build made without an address.
 */
export const apiUrl = (configured || developmentUrl()).replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let sessionEnded = () => {};

/** Calls `handler` when the backend answers that no admin is signed in. Returns the unsubscribe function. */
export function onSessionEnd(handler) {
  sessionEnded = handler;
  return () => { if (sessionEnded === handler) sessionEnded = () => {}; };
}

/**
 * Calls the backend with the admin session cookie and returns the `data` of its `{ success, data }`
 * answer. `path` is relative to the API address. A File or Blob body is sent as it is.
 */
export async function request(path, { body, headers, ...options } = {}) {
  if (!apiUrl) throw new ApiError('The backend address is not set. Build the panel with REACT_APP_STUDIO_API_URL.');
  const isFile = body instanceof Blob;
  const requestHeaders = new Headers(headers);
  requestHeaders.set('Accept', 'application/json');
  if (body !== undefined) requestHeaders.set('Content-Type', isFile ? body.type || 'application/octet-stream' : 'application/json');

  let response;
  try {
    response = await fetch(apiUrl + path, {
      ...options,
      credentials: 'include',
      headers: requestHeaders,
      body: body === undefined || isFile ? body : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(`The backend is unreachable at ${apiUrl}. Check that it is running and try again.`);
  }
  if (response.status === 204) return undefined;
  const answer = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && answer?.code === 'ADMIN_AUTH_REQUIRED') sessionEnded();
    throw new ApiError(typeof answer?.message === 'string' ? answer.message : `The server returned HTTP ${response.status}.`,
      response.status, answer?.code);
  }
  if (!answer || typeof answer !== 'object') throw new ApiError('The backend did not return valid JSON.', response.status);
  return answer.data;
}
