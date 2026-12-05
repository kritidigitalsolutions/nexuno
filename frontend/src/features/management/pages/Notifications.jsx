import { isDemo } from 'shared/api/client';
import { useState } from 'react';
import { useDraft, Header, StatBar, RecordForm, PanelHead, Segments, StateBadge, counts } from '../components/AdminUi';
import { dateLabel, today } from 'shared/lib/formatters';
import { notificationTypes } from '../managementModel';

export default function Notifications({ data, commit }) {
  const editor = useDraft();
  const [category, setCategory] = useState('All');
  const [error, setError] = useState('');
  const fields = [
    ['name', 'Notification title', 'text', true, { maxLength: 80 }],
    ['type', 'Inbox category', notificationTypes, true],
    ['audience', 'Audience', ['All users', 'Subscribers', 'Non-subscribers'], true],
    ['state', 'Inbox status', ['Draft', 'Published'], true],
    ['message', 'Message', 'textarea', true, { maxLength: 320 }],
  ];
  const visible = data.notifications.filter(item => category === 'All' || item.type === category);
  async function save(draft) {
    if (!draft.name.trim() || !draft.message.trim()) { setError('Enter a title and a message.'); return; }
    if (await commit('notifications', { ...draft, name: draft.name.trim(), message: draft.message.trim(), updated: today() })) {
      editor.close(); setError('');
    }
  }
  const preview = editor.draft || visible.find(item => item.state === 'Published');
  return <>
    <Header title="Notifications" description="Compose announcements for the customer app inbox." action="New notification"
      onAction={() => { setError(''); editor.open({ name: '', message: '', type: 'New Releases', audience: 'All users', state: 'Draft' }); }} />
    <StatBar items={ [['Announcements', data.notifications.length], [isDemo ? 'Published in demo' : 'Published', counts(data.notifications, 'Published')], ['Drafts', counts(data.notifications, 'Draft')]] } />
    {error && <p className="editor-feedback" role="alert">{error}</p>}
    <div className="op-split">
      <div>
        {editor.draft && <RecordForm title={editor.draft.id ? 'Edit announcement' : 'Compose notification'} fields={fields} values={editor.draft} onChange={editor.change}
          onClose={() => { editor.close(); setError(''); }} onSubmit={save} submitText={editor.draft.state === 'Published' ? (isDemo ? 'Publish to demo inbox' : 'Publish notification') : 'Save draft'} />}
        <section className="panel op-section">
          <PanelHead title="Announcements" />
          <Segments label="Inbox categories" options={['All', ...notificationTypes]} value={category} onChange={setCategory} />
          {visible.length ? visible.map(item => <article className="op-notice" key={item.id}>
            <div className="section-header"><h3>{item.name}</h3><StateBadge state={item.state} /></div>
            <p>{item.message}</p><div className="op-notice-footer"><small>{item.type} · {item.audience} · {dateLabel(item.updated)}</small>
              <button className="button secondary op-small" type="button" aria-label={`Edit ${item.name}`} onClick={() => { setError(''); editor.open(item); }}>Edit</button></div>
          </article>) : <div className="empty">No announcements in this category.</div>}
        </section>
      </div>
      <section className="panel op-section op-app-preview">
        <PanelHead title="App inbox preview" description="Preview how this message appears in Notifications." />
        {preview ? <article className="op-notice"><h3>{preview.name || 'Notification title'}</h3><p>{preview.message || 'Your message appears here.'}</p><small>{preview.type}</small></article> :
          <div className="empty">Select or create a notification.</div>}
        {isDemo && <p className="op-note">Preview and publishing use the demo inbox.</p>}
      </section>
    </div>
  </>;
}
