import { useCallback, useEffect, useState } from 'react';

/** Loads one record for a details drawer or an editor. `load(id, signal)` must keep its identity. */
export default function useRecord(load, id) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');

  const read = useCallback(async signal => {
    setError('');
    try {
      const loaded = await load(id, signal);
      if (!signal?.aborted) setRecord(loaded);
    } catch (issue) {
      if (issue.name !== 'AbortError' && !signal?.aborted) setError(issue.message || 'The record could not be loaded.');
    }
  }, [id, load]);

  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal);
    return () => controller.abort();
  }, [read]);

  return { record, error, retry: () => read() };
}
