import { useCallback, useEffect, useState } from 'react';
import { PanelHead, RecordForm } from './AdminUi';
import { backendUrl, signInToBackend } from '../studioBackend';

const signInFields = [['email', 'Admin email', 'email', true, { autoComplete: 'username' }],
  ['password', 'Password', 'password', true, { autoComplete: 'current-password' }]];

const unreachable = () => `The backend is unreachable at ${backendUrl}. Start it (npm run dev in backend) and try again.`;

/**
 * Loads a Studio page's records from the backend. `mode` is loading, ready, signin (no backend
 * admin session) or offline. `load` must keep its identity (define it outside the component).
 */
export function useBackendRecords(load, initial) {
  const [data, setData] = useState(initial);
  const [mode, setMode] = useState('loading');
  const [loadError, setLoadError] = useState('');

  const reload = useCallback(async signal => {
    if (!backendUrl) {
      setLoadError('Set REACT_APP_STUDIO_API_URL to the backend API address.');
      setMode('offline');
      return;
    }
    setMode('loading');
    try {
      setData(await load(signal));
      setMode('ready');
    } catch (issue) {
      if (issue.name === 'AbortError') return;
      if (issue.status === 401) { setMode('signin'); return; }
      setLoadError(issue.status ? issue.message : unreachable());
      setMode('offline');
    }
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  const requireSignIn = useCallback(() => setMode('signin'), []);

  return { data, setData, mode, ready: mode === 'ready', loadError, reload, requireSignIn };
}

/** Loading, "Backend not connected" and "Sign in to the backend" states for useBackendRecords. */
export function BackendAccess({ backend, label }) {
  const [credentials, setCredentials] = useState({ email: '', password: '' });
  const [error, setError] = useState('');

  async function signIn(values) {
    try {
      await signInToBackend(values.email.trim(), values.password);
      setCredentials({ email: values.email, password: '' });
      setError('');
      await backend.reload();
    } catch (issue) {
      setError(issue.status ? issue.message : `The backend is unreachable at ${backendUrl}.`);
    }
  }

  if (backend.mode === 'loading') {
    return <section className="panel op-section"><p className="empty" role="status">Loading {label}…</p></section>;
  }
  if (backend.mode === 'offline') {
    return <section className="panel op-section">
      <PanelHead title="Backend not connected" description={backend.loadError} />
      <button type="button" className="button secondary" onClick={() => backend.reload()}>Try again</button>
    </section>;
  }
  if (backend.mode === 'signin') {
    return <RecordForm title="Sign in to the backend" description={`Use the backend admin account (ADMIN_EMAIL in backend/.env) to manage ${label}.`}
      values={credentials} fields={signInFields} error={error} submitText="Sign in"
      onChange={(key, value) => setCredentials(old => ({ ...old, [key]: value }))} onSubmit={signIn} />;
  }
  return null;
}
