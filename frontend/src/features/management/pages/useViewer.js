import { useCallback, useEffect, useState } from 'react';
import { loadViewer } from '../viewerRepository';

/** Loads one viewer from the backend. `onSignIn` is called when the admin session has ended. */
export default function useViewer(id, onSignIn) {
  const [viewer, setViewer] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async signal => {
    setError('');
    try {
      const loaded = await loadViewer(id, signal);
      if (!signal?.aborted) setViewer(loaded);
    } catch (issue) {
      if (issue.name === 'AbortError' || signal?.aborted) return;
      if (issue.status === 401) onSignIn();
      else setError(issue.message || 'The account could not be loaded.');
    }
  }, [id, onSignIn]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return { viewer, error, retry: () => load() };
}
