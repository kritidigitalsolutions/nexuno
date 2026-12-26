import { useState } from 'react';
import { dateLabel, dateTimeLabel } from 'shared/lib/formatters';
import { withoutRecord, withRecord } from 'shared/lib/records';
import DetailsDrawer, { Details, DetailsText } from 'shared/ui/DetailsDrawer';
import RowActions, { ActionButton } from 'shared/ui/RowActions';
import { counts, displayName, Field, Filters, matches, RecordForm, RecordTable, StatBar, StateBadge, stateColumn, useDraft } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import ConfirmDialog from '../components/ConfirmDialog';
import { issueTypes } from '../managementModel';
import { tickets as api } from '../managementRepository';

const states = ['Open', 'In progress', 'Resolved'];
const fields = [
  ['name', 'Subject', 'text', true], ['email', 'Requester email', 'email', true, { maxLength: 254 }],
  ['type', 'Issue type', issueTypes, true], ['state', 'Request status', states, true],
  ['message', 'Request details', 'textarea', true, { rows: 6, maxLength: 4000 }],
];
const pick = record => Object.fromEntries(fields.map(([key]) => [key, record[key]]));
const requester = ticket => ticket.viewer ? { ...ticket.viewer, email: ticket.email || ticket.viewer.mobile } : null;

function RequestDetails({ ticket, onReply, onEdit, onClose }) {
  return <DetailsDrawer title={ticket.name} description={ticket.type} onClose={onClose} identity={requester(ticket) && displayName(requester(ticket))} actions={<>
    <button type="button" className="button secondary" onClick={onEdit}>Edit request</button>
    <button type="button" className="button primary" onClick={onReply}>{ticket.reply ? 'Change reply' : 'Reply'}</button></>}>
    <div className="drawer-badges"><StateBadge state={ticket.state} /></div>
    <Details title="Request" fields={[
      ['Email', ticket.email ? <a className="inline-link" href={'mailto:' + ticket.email}>{ticket.email}</a> : ''],
      ['Mobile number', ticket.viewer ? ticket.viewer.mobile : undefined],
      ['Issue type', ticket.type],
      ['From', ticket.viewer ? 'A viewer of the app' : 'The website or an admin'],
      ['Received', dateTimeLabel(ticket.createdAt)],
      ['Last changed', dateTimeLabel(ticket.updatedAt)],
    ]} />
    <DetailsText title="Message" text={ticket.message} />
    <DetailsText title={ticket.repliedAt ? 'Reply sent on ' + dateTimeLabel(ticket.repliedAt) : 'Reply'} text={ticket.reply} empty="No reply yet." />
  </DetailsDrawer>;
}

/** Writes the answer; it is kept with the request and, when chosen, emailed. */
function ReplyForm({ ticket, onSave, onClose }) {
  const [values, setValues] = useState({ reply: ticket.reply || '', state: ticket.state === 'Open' ? 'In progress' : ticket.state, sendReply: Boolean(ticket.email) });
  const bind = key => ({ value: values[key], onChange: value => setValues(old => ({ ...old, [key]: value })) });
  return <RecordForm title="Reply to request" description={ticket.name} variant="drawer" fields={[]} values={values} onSubmit={onSave} onClose={onClose}
    submitText={values.sendReply ? 'Send reply' : 'Save reply'}>
    <blockquote className="op-quote">{ticket.message}</blockquote>
    <Field label="Reply" type="textarea" required rows={8} maxLength={4000} {...bind('reply')} />
    <Field label="Request status" type={states} required {...bind('state')} />
    {ticket.email && <Field label="Email this reply" type="checkbox" help={'Goes to ' + ticket.email} {...bind('sendReply')} />}
  </RecordForm>;
}

export default function SupportRequests({ heading, run }) {
  const backend = useBackendRecords(api.list, []);
  const { data, setData, ready } = backend;
  const editor = useDraft();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [action, setAction] = useState(null);
  const selected = action && data.find(ticket => ticket.id === action.id);
  const close = () => setAction(null);
  const open = (kind, ticket) => () => setAction({ kind, id: ticket.id });
  const edit = ticket => () => { close(); editor.open(ticket ? { id: ticket.id, ...pick(ticket) } : { name: '', email: '', type: issueTypes[0], state: 'Open', message: '' }); };
  const save = ({ id, ...values }, message) => run(async () => {
    const saved = await api.save(values, id);
    setData(list => id ? withRecord(list, saved) : [saved, ...list]);
  }, message);
  const rows = data.filter(ticket => (filter === 'All' || ticket.state === filter) &&
    (!query.trim() || matches(query, [ticket.name, ticket.email, ticket.type, ticket.message, ticket.viewer?.name, ticket.viewer?.mobile])));

  return <>
    {heading({ action: ready && 'Add request', onAction: edit() })}
    <BackendAccess backend={backend} label="support requests" />
    {ready && <>
      <StatBar items={[['Open', counts(data, 'Open'), 'help'], ['In progress', counts(data, 'In progress'), 'clock'], ['Resolved', counts(data, 'Resolved'), 'check']]} />
      <RecordTable title="Support inbox" rows={rows} empty={data.length ? 'No requests match the current filters.' : 'No support requests yet.'}
        filters={<Filters query={query} onSearch={setQuery} filter={filter} onFilter={setFilter} states={states} searchLabel="Search requests" placeholder="Search requests" allLabel="All statuses" />}
        columns={[
          ['Subject', ticket => <strong>{ticket.name}</strong>],
          ['Requester', ticket => ticket.viewer ? displayName(requester(ticket)) : ticket.email],
          ['Issue type', ticket => ticket.type], ['Received', ticket => dateLabel(ticket.createdAt)], stateColumn,
        ]}
        renderActions={ticket => <RowActions name={ticket.name} onView={open('view', ticket)} onEdit={edit(ticket)} onDelete={open('delete', ticket)}>
          <ActionButton label={'Reply to ' + ticket.name} title="Reply" icon="reply" onClick={open('reply', ticket)} />
        </RowActions>} />
    </>}
    {editor.draft && <RecordForm title={editor.draft.id ? 'Edit support request' : 'Add support request'} values={editor.draft} fields={fields} onChange={editor.change}
      onClose={editor.close} submitText={editor.draft.id ? 'Save request' : 'Add request'}
      onSubmit={async values => { if (await save(values, values.id ? 'Request saved.' : 'Request added.')) editor.close(); }} />}
    {selected && action.kind === 'view' && <RequestDetails ticket={selected} onReply={open('reply', selected)} onEdit={edit(selected)} onClose={close} />}
    {selected && action.kind === 'reply' && <ReplyForm ticket={selected} onClose={close}
      onSave={async values => { if (await save({ id: selected.id, ...values }, values.sendReply ? `Reply sent to ${selected.email}.` : 'Reply saved.')) close(); }} />}
    {selected && action.kind === 'delete' && <ConfirmDialog title="Delete this request?" name={selected.name} detail={selected.email} confirmText="Delete request" onClose={close}
      onConfirm={() => run(async () => {
        await api.remove(selected.id);
        setData(list => withoutRecord(list, selected.id));
      }, 'Request deleted.')}>The message and its reply are removed for good.</ConfirmDialog>}
  </>;
}
