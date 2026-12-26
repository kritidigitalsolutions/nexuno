import { useState } from 'react';
import { dateLabel, dateTimeLabel } from 'shared/lib/formatters';
import { withoutRecord, withRecord } from 'shared/lib/records';
import DetailsDrawer, { Details, DetailsText } from 'shared/ui/DetailsDrawer';
import RowActions, { StateSwitch } from 'shared/ui/RowActions';
import { Header, matches, RecordTable, SearchField, StateBadge } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import ConfirmDialog from '../components/ConfirmDialog';
import { pages as api } from '../managementRepository';
import AppPageEditor from './AppPageEditor';

/** Website pages listed under Company Info; every other one is a policy. */
const infoSlugs = ['about', 'originals'];
/** Details the website copy still leaves open, written as "[To be added: …]". */
const openDetails = page => ((page.body || '').match(/\[To be added[^\]]*\]/gi) || []).length;
const openNote = page => { const count = openDetails(page); return count ? `${count} ${count === 1 ? 'detail' : 'details'} still to fill in` : ''; };

function PageDetails({ page, onEdit, onClose }) {
  const terms = page.kind === 'terms';
  return <DetailsDrawer title={page.name} description={openNote(page) || undefined} onClose={onClose}
    actions={<button type="button" className="button primary" onClick={onEdit}>Edit page</button>}>
    <div className="drawer-badges"><StateBadge state={page.state} /></div>
    <Details title="Page" fields={[
      ['Address in the app', page.slug],
      ['Listed under', page.group === 'legal' ? 'Legal Policies' : 'Company Info'],
      ['Version', terms ? page.version : undefined],
      ['Effective date', terms ? page.effectiveDate : undefined],
      ['Contact email', terms ? page.contactEmail : undefined],
      ['Order', terms ? undefined : page.order],
      ['Created', page.createdAt ? dateTimeLabel(page.createdAt) : 'Not recorded'],
      ['Last changed', page.updatedAt ? dateTimeLabel(page.updatedAt) : 'Not recorded'],
    ]} />
    {terms ? <>
      {page.intro && <DetailsText title="Introduction" text={page.intro} />}
      {page.items.map((item, index) => <DetailsText key={index} title={`${index + 1}. ${item.title}`} text={item.text} />)}
      {page.footer && <DetailsText title="Closing text" text={page.footer} />}
    </> : <DetailsText title="Text" text={page.body} empty="No text yet. Edit the page to add it." />}
  </DetailsDrawer>;
}

/** The text pages of one group: Company Info (`info`) or Legal Policies (`legal`). `children` go under the heading. */
export default function AppPages({ title, description, group, run, children }) {
  const backend = useBackendRecords(api.list, []);
  const { data, setData, ready } = backend;
  const [query, setQuery] = useState('');
  const [action, setAction] = useState(null);
  const rows = data.filter(page => page.group === group);
  const selected = action?.id && data.find(page => page.id === action.id);
  const open = (kind, page) => () => setAction({ kind, id: page.id });
  const close = () => setAction(null);

  const save = (values, id, message) => run(async () => {
    const saved = await api.save(values, id);
    setData(list => withRecord(list, saved).sort((a, b) => (b.kind === 'terms') - (a.kind === 'terms') || a.order - b.order));
  }, message);

  /** Adds the pages of the website that the app does not have yet, as drafts. */
  const addWebsitePages = () => run(async () => {
    const { default: site } = await import('../data/siteContent.json');
    const known = new Set(data.map(page => page.slug));
    const missing = site.pages.filter(page => page.id !== 'terms' && !known.has(page.id) && infoSlugs.includes(page.id) === (group === 'info'));
    if (!missing.length) return 0;
    try {
      for (const [index, page] of missing.entries()) {
        await api.save({ slug: page.id, name: page.name, body: page.body, group, state: 'Draft', order: rows.length + index + 1 });
      }
    } finally {
      await backend.refresh();
    }
    return missing.length;
  }, added => added ? `${added} ${added === 1 ? 'page' : 'pages'} added as drafts. Check and publish them.` : 'The app already has every page of the website.');

  return <>
    <Header title={title} description={description} action={ready && 'Add page'} onAction={() => setAction({ kind: 'edit' })} />
    {children}
    <BackendAccess backend={backend} label="pages" />
    {ready && <RecordTable title={group === 'legal' ? 'Policy documents' : 'App information pages'}
      rows={rows.filter(page => matches(query, [page.name, page.slug, page.body]))}
      empty={rows.length ? 'No pages match your search.' : 'No pages yet. Add one, or take the text of the website.'}
      filters={<div className="op-filters">
        <SearchField label="Search pages" value={query} onChange={setQuery} placeholder="Search pages" />
        <button type="button" className="button secondary action-compact" onClick={addWebsitePages}>Add website pages</button>
      </div>}
      columns={[
        ['Page', page => <div className="op-banner-name"><strong>{page.name}</strong>{openNote(page) && <small>{openNote(page)}</small>}</div>],
        ['In the app', page => <StateSwitch on={page.state === 'Published'} label={`Show ${page.name} in the app`} title={page.state === 'Published' ? 'Hide' : 'Publish'}
          onChange={on => save({ state: on ? 'Published' : 'Draft' }, page.id, on ? `${page.name} is shown in the app.` : `${page.name} is hidden from the app.`)}>
          <StateBadge state={page.state} /></StateSwitch>],
        ['Last changed', page => page.updatedAt ? dateLabel(page.updatedAt) : 'Not recorded'],
      ]}
      renderActions={page => <RowActions name={page.name} onView={open('view', page)} onEdit={open('edit', page)}
        onDelete={page.kind === 'terms' ? undefined : open('delete', page)} />} />}
    {selected && action.kind === 'view' && <PageDetails page={selected} onEdit={open('edit', selected)} onClose={close} />}
    {action?.kind === 'edit' && <AppPageEditor key={selected?.id ?? 'new'} page={selected || { group, order: rows.length + 1 }} onClose={close}
      onSave={async values => { if (await save(values, selected?.id, selected ? 'Page saved.' : 'Page added.')) close(); }} />}
    {selected && action.kind === 'delete' && <ConfirmDialog title="Delete this page?" name={selected.name} confirmText="Delete page" onClose={close}
      onConfirm={() => run(async () => {
        await api.remove(selected.id);
        setData(list => withoutRecord(list, selected.id));
      }, 'Page deleted.')}>The app stops showing it and its text is gone. To keep the text, hide the page instead.</ConfirmDialog>}
  </>;
}
