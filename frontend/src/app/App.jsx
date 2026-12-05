import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isDemo } from 'shared/api/client';
import Icon from 'shared/ui/Icon';
import CatalogList from 'features/catalog/CatalogList';
import ContentEditor from 'features/catalog/ContentEditor';
import Management from 'features/management/Management';
import { adminPageNames } from 'features/management/managementModel';
import { AppearancePage, ProfilePage } from 'features/preferences/Preferences';
import { readTheme, saveTheme } from 'features/preferences/preferencesStore';
import ReportingPage from 'features/reporting/ReportingPage';
import AppLayout from './AppLayout';
import { useWorkspaceData } from './useWorkspaceData';

export default function App() {
  const workspace = useWorkspaceData();
  const [page, setPage] = useState('Overview');
  const [theme, setTheme] = useState(readTheme);
  const [period, setPeriod] = useState('Last 30 days');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All statuses');
  const [editor, setEditor] = useState(null);
  const editorState = useRef({ dirty: false, busy: false });
  const [notice, setNotice] = useState('');
  const [mobileNav, setMobileNav] = useState(false);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f4f7fc' : '#050b14');
  }, [theme]);

  useEffect(() => {
    if (!notice) return undefined;
    const timeout = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    document.querySelector('main')?.scrollIntoView?.({ block: 'start' });
  }, [page]);

  function navigate(next, status = 'All statuses') {
    if (editor) {
      if (editorState.current.busy) return;
      if (next === 'Upload content' && !editor.title) return;
      if (editorState.current.dirty && !window.confirm('Leave the editor and discard unsaved changes?')) return;
    }
    setEditor(next === 'Upload content' ? {} : null);
    setPage(next === 'Upload content' ? 'Content Library' : next);
    setFilter(status);
    setQuery('');
    setMobileNav(false);
  }

  function openEditor(title, section) {
    setEditor({ title, section });
    setMobileNav(false);
  }

  function closeEditor() {
    setEditor(null);
    setPage('Content Library');
  }

  async function saveAdmin(group, record, message) {
    await workspace.updateAdmin(group, record);
    setNotice(message);
  }

  function changeTheme(next) {
    setTheme(next);
    try {
      saveTheme(next);
    } catch {
      setNotice('Theme updated for this session.');
    }
  }

  async function saveProfile(next) {
    try {
      await workspace.updateProfile(next);
      setNotice('Profile saved.');
    } catch (error) {
      if (!isDemo) throw error;
      setNotice('Profile updated for this session.');
    }
  }

  async function saveTitle(title) {
    await workspace.updateTitle(title, editor.title);
    setFilter('All statuses');
    setQuery('');
    closeEditor();
    setNotice(`${title.name} saved.`);
  }

  const browse = status => navigate('Content Library', status);
  const catalog = recent => <CatalogList recent={recent} titles={workspace.titles} categories={workspace.management.categories}
    filter={filter} setFilter={setFilter} query={query} setQuery={setQuery} onBrowse={() => browse()} onEdit={openEditor} />;

  function renderPage() {
    if (page === 'Appearance') return <AppearancePage theme={theme} onChange={changeTheme} />;
    if (workspace.loading) return <p className="panel empty" role="status">Loading workspace…</p>;
    if (workspace.error) return <div className="editor-feedback" role="alert">{workspace.error.message} <button className="button secondary" onClick={workspace.retry}>Retry</button></div>;
    if (editor) return <ContentEditor key={editor.title?.id || 'new'} title={editor.title} initialSection={editor.section}
      onClose={closeEditor} onSave={saveTitle} editorState={editorState} categories={workspace.management.categories} />;
    if (page === 'Profile') return <ProfilePage profile={workspace.profile} onSave={saveProfile} />;
    if (adminPageNames.includes(page)) return <Management key={page} page={page} data={workspace.management} onSave={saveAdmin} titles={workspace.titles} />;
    if (page === 'Content Library') return <>
      <div className="page-heading"><div><h1>Content Library</h1><p>Manage your films, series, documentaries, and shorts.</p></div>
        <button className="button primary" onClick={() => openEditor()}><Icon name="plus" /> Upload content</button></div>
      {catalog(false)}
    </>;
    return <ReportingPage page={page} titles={workspace.titles} period={period} setPeriod={setPeriod} onUpload={() => openEditor()} onBrowse={browse}>
      {page === 'Overview' && catalog(true)}
    </ReportingPage>;
  }

  const activePage = editor ? (editor.title ? 'Content Library' : 'Upload content') : page;
  return <AppLayout activePage={activePage} editingTitle={Boolean(editor?.title)} profile={workspace.profile} theme={theme}
    changeTheme={changeTheme} navigate={navigate} mobileNav={mobileNav} toggleNavigation={() => setMobileNav(value => !value)}
    isDemo={isDemo} notice={notice}>{renderPage()}</AppLayout>;
}
