import { useState } from 'react';
import { Header } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import { loadViewers, setViewerAccess } from '../viewerRepository';
import Directory from './Directory';

const empty = { users: [], subscriptions: [], plans: [] };

/**
 * Users and Subscribed Users with the viewers from the backend database. Block / Unblock saves to
 * the backend; editing details, plans and deleting accounts are not offered (no backend API).
 */
export default function LiveDirectory({ subscriptions = false, titles }) {
  const backend = useBackendRecords(loadViewers, empty);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function commit(group, record, message = 'Changes saved.') {
    if (group !== 'users' || !record?.id) {
      setError('This change is not available for viewer accounts from the backend.');
      return false;
    }
    try {
      const saved = await setViewerAccess(record.id, record.state);
      backend.setData(current => ({ ...current, users: current.users.map(user => user.id === saved.id ? saved : user) }));
      setError('');
      setNotice(message);
      return true;
    } catch (issue) {
      if (issue.status === 401) { backend.requireSignIn(); return false; }
      setError(issue.message || 'Changes could not be saved.');
      return false;
    }
  }

  if (!backend.ready) {
    return <>
      <Header title={subscriptions ? 'Subscribed Users' : 'Users'}
        description={subscriptions ? 'Review plan assignments, renewal dates, and subscription status.' : 'Find viewer accounts and manage their account status.'} />
      <BackendAccess backend={backend} label={subscriptions ? 'subscriptions' : 'viewer accounts'} />
    </>;
  }
  return <Directory live data={backend.data} commit={commit} titles={titles} subscriptions={subscriptions}
    status={<>
      {notice && <p className="op-note" role="status">{notice}</p>}
      {error && <p className="editor-feedback" role="alert">{error}</p>}
    </>} />;
}
