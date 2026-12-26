import { useCallback, useEffect, useState } from 'react';
import { PanelHead } from './AdminUi';

/**
 * Loads a page's records from the backend. `mode` is loading, ready or offline; an ended admin session
 * is handled by the app itself, which opens the sign-in page. `load` must keep its identity (define it
 * outside the component or memoize it).
 */
export function useBackendRecords(load, initial) {
  const [data, setData] = useState(initial);
  const [mode, setMode] = useState('loading');
  const [loadError, setLoadError] = useState('');

  const reload = useCallback(async signal => {
    setMode('loading');
    try {
      setData(await load(signal));
      setMode('ready');
    } catch (issue) {
      if (issue.name === 'AbortError' || signal?.aborted) return;
      setLoadError(issue.message);
      setMode('offline');
    }
  }, [load]);

  /** Reads the records again behind the shown ones, which stay when the backend does not answer. */
  const refresh = useCallback(async () => {
    try {
      setData(await load());
      setMode('ready');
    } catch { /* The next reload reports the reason. */ }
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  return { data, setData, mode, ready: mode === 'ready', loadError, reload, refresh };
}

/** The loading and "Could not load" states of useBackendRecords. */
export function BackendAccess({ backend, label }) {
  if (backend.mode === 'loading') {
    return <section className="panel op-section"><p className="empty" role="status">Loading {label}…</p></section>;
  }
  if (backend.mode === 'offline') {
    return <section className="panel op-section">
      <PanelHead title={'Could not load ' + label} description={backend.loadError} />
      <button type="button" className="button secondary" onClick={() => backend.reload()}>Try again</button>
    </section>;
  }
  return null;
}
