import { withoutRecord, withRecord } from 'shared/lib/records';
import { Header } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import { assignPlan, deleteSubscription, deleteViewer, loadViewers, updateSubscription, updateViewer } from '../viewerRepository';
import Directory from './Directory';

const empty = { users: [], totalUsers: 0, subscriptions: [], plans: [] };

/** Users and Subscribed Users with the viewers from the backend database. */
export default function LiveDirectory({ page, run }) {
  const subscriptions = page === 'Subscribed Users';
  const backend = useBackendRecords(loadViewers, empty);
  const { setData, refresh } = backend;

  /** Saves on the backend. A plan change can also end another plan, so those read the lists again. */
  const actions = {
    editUser: (id, changes, message) => run(async () => {
      const saved = await updateViewer(id, changes);
      setData(data => ({ ...data, users: withRecord(data.users, saved) }));
    }, message),
    deleteUser: id => run(async () => {
      await deleteViewer(id);
      setData(data => ({ ...data, users: withoutRecord(data.users, id), totalUsers: data.totalUsers - 1 }));
      await refresh();
    }, 'Viewer account deleted.'),
    assignPlan: (userId, planId) => run(async () => {
      await assignPlan(userId, planId);
      await refresh();
    }, 'Plan saved.'),
    editSubscription: (id, changes, message) => run(async () => {
      await updateSubscription(id, changes);
      await refresh();
    }, message),
    deleteSubscription: id => run(async () => {
      await deleteSubscription(id);
      setData(data => ({ ...data, subscriptions: withoutRecord(data.subscriptions, id) }));
    }, 'Subscription record deleted.'),
  };

  if (!backend.ready) {
    return <>
      <Header title={page} description={subscriptions ? 'Give, change, extend and cancel plans.' : 'View, edit, block and delete viewer accounts.'} />
      <BackendAccess backend={backend} label={subscriptions ? 'subscriptions' : 'viewer accounts'} />
    </>;
  }
  return <Directory data={backend.data} actions={actions} subscriptions={subscriptions} />;
}
