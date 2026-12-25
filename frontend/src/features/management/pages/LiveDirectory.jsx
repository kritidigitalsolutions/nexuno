import { useCallback, useMemo, useState } from 'react';
import { Header, RecordSaveError } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import { assignViewerPlan, deleteViewer, loadViewers, updateViewer } from '../viewerRepository';
import Directory from './Directory';

const empty = { users: [], subscriptions: [], plans: [] };

/** Saves a change to the backend; each answers with an update for the loaded records. */
const actions = {
  async edit({ id, changes }) {
    const saved = await updateViewer(id, changes);
    return data => ({ ...data, users: data.users.map(user => user.id === id ? saved : user) });
  },
  async delete({ id }) {
    await deleteViewer(id);
    return data => ({ ...data, users: data.users.filter(user => user.id !== id) });
  },
  async plan({ userId, planId }) {
    const saved = await assignViewerPlan(userId, planId);
    return data => ({ ...data, subscriptions: [saved, ...data.subscriptions.map(item =>
      item.user === userId && item.state === 'Active' ? { ...item, state: 'Canceled' } : item)] });
  },
};

/** Users and Subscribed Users with the viewers from the backend database. */
export default function LiveDirectory({ subscriptions = false }) {
  const backend = useBackendRecords(loadViewers, empty);
  const { setData, requireSignIn } = backend;
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  // Changes are made in dialogs, which show the error themselves.
  const clearError = useCallback(() => setError(''), []);
  const saveError = useMemo(() => ({ error, clear: clearError }), [error, clearError]);

  async function commit(action, payload, message) {
    try {
      setData(await actions[action](payload));
      setError('');
      setNotice(message);
      return true;
    } catch (issue) {
      if (issue.status === 401) requireSignIn();
      else setError(issue.message || 'Changes could not be saved.');
      return false;
    }
  }

  if (!backend.ready) {
    return <>
      <Header title={subscriptions ? 'Subscribed Users' : 'Users'}
        description={subscriptions ? 'Review plan assignments, renewal dates, and subscription status.' : 'View, edit, block and delete viewer accounts.'} />
      <BackendAccess backend={backend} label={subscriptions ? 'subscriptions' : 'viewer accounts'} />
    </>;
  }
  return <RecordSaveError.Provider value={saveError}>
    <Directory data={backend.data} commit={commit} subscriptions={subscriptions} onSignIn={requireSignIn}
      status={notice && <p className="op-note" role="status">{notice}</p>} />
  </RecordSaveError.Provider>;
}
