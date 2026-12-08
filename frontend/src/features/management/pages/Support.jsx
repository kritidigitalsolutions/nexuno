import { useState } from 'react';
import { useDraft, Header, Segments, RecordForm, PanelHead, StateBadge, RecordTable, stateColumn, Filters, SearchField, matches } from '../components/AdminUi';
import { issueTypes } from '../managementModel';

export default function Support({ data, commit }) {
  const [section, setSection] = useState('Support requests');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const editor = useDraft();
  const [error, setError] = useState('');
  const isFaq = section === 'FAQs';
  const fields = isFaq ? [
    ['name', 'Question', 'text', true], ['type', 'Topic', issueTypes, true],
    ['state', 'App visibility', ['Draft', 'Published'], true], ['answer', 'Answer', 'textarea', true],
  ] : [
    ['name', 'Subject', 'text', true], ['email', 'Requester email', 'email', true],
    ['type', 'Issue type', issueTypes, true], ['state', 'Request status', ['Open', 'In progress', 'Resolved'], true],
    ['message', 'Request details', 'textarea', true], ['reply', 'Internal reply draft', 'textarea'],
  ];
  const visibleFaqs = data.faqs.filter(faq => !query.trim() || matches(query, [faq.name, faq.answer, faq.type]));
  const visibleTickets = data.tickets.filter(ticket =>
    (filter === 'All' || ticket.state === filter) &&
    (!query.trim() || matches(query, [ticket.name, ticket.email, ticket.type, ticket.message]))
  );
  function open(record) { setError(''); editor.open(record); }
  async function save(values) {
    if (!values.name.trim() || !(isFaq ? values.answer.trim() : values.message.trim())) {
      setError(isFaq ? 'Enter the question and the answer.' : 'Enter a subject and request details.');
      return;
    }
    if (await commit(isFaq ? 'faqs' : 'tickets', { ...values, name: values.name.trim() })) { editor.close(); setError(''); }
  }
  return <>
    <Header title="Help & Support" description="Manage the FAQs in My Space and review demo support requests."
      action={isFaq ? 'Add FAQ' : 'Add support request'} onAction={() => open(isFaq
        ? { name: '', answer: '', type: issueTypes[0], state: 'Draft' }
        : { name: '', email: '', type: issueTypes[0], state: 'Open', message: '', reply: '' })} />
    <Segments label="Support sections" options={['Support requests', 'FAQs']} value={section}
      onChange={value => { setSection(value); setFilter('All'); setQuery(''); editor.close(); setError(''); }} />
    {error && !editor.draft && <p className="editor-feedback" role="alert">{error}</p>}
    {editor.draft && <RecordForm title={isFaq ? 'Edit FAQ' : 'Edit support request'} values={editor.draft} fields={fields} onChange={editor.change}
      onClose={() => { editor.close(); setError(''); }} error={error} onSubmit={save} />}
    {isFaq ? <section className="panel op-section">
      <PanelHead title="Frequently asked questions" description="Expand a question to preview its answer.">
        <SearchField label="Search FAQs" value={query} onChange={setQuery} placeholder="Search FAQs…" />
      </PanelHead>
      {visibleFaqs.length ? visibleFaqs.map(faq => <div className="op-faq" key={faq.id}>
        <details><summary>{faq.name}</summary><p>{faq.answer}</p></details>
        <StateBadge state={faq.state} /><button type="button" className="button secondary action-compact" aria-label={`Edit ${faq.name}`} onClick={() => open(faq)}>Edit</button>
      </div>) : <div className="empty">No FAQs match your search.</div>}
    </section> : <RecordTable title="Support inbox" rows={visibleTickets}
      columns={[['Subject', row => <strong>{row.name}</strong>], ['Requester', row => row.email], ['Issue type', row => row.type], stateColumn]}
      filters={<Filters query={query} onSearch={setQuery} filter={filter} onFilter={setFilter} states={['Open', 'In progress', 'Resolved']} />} onEdit={open} />}
  </>;
}
