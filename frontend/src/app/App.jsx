import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from 'shared/ui/Icon';
import LoginPage from 'features/auth/LoginPage';
import { demoLoginEnabled, demoSignedOut, matchesDemoCredentials, setDemoSignedOut } from 'features/auth/demoSession';
import CatalogList from 'features/catalog/CatalogList';
import ContentEditor from 'features/catalog/ContentEditor';
import Management from 'features/management/Management';
import { adminPageNames } from 'features/management/managementModel';
import { AppearancePage, ProfilePage } from 'features/preferences/Preferences';
import { readTheme, saveTheme } from 'features/preferences/preferencesStore';
import ReportingPage from 'features/reporting/ReportingPage';
import AppLayout from './AppLayout';
import { useWorkspaceData } from './useWorkspaceData';

const onLoginPath = () => /^\/login\/?$/.test(window.location.pathname);

export default function App() {
  const [showLogin, setShowLogin] = useState(() => onLoginPath() || demoSignedOut());

  useEffect(() => {
    function syncRoute() {
      if (demoSignedOut() && !onLoginPath()) window.history.replaceState(null, '', '/login');
      setShowLogin(onLoginPath());
    }
    syncRoute();
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  async function signIn(email, password) {
    if (!(await matchesDemoCredentials(email, password))) return false;
    setDemoSignedOut(false);
    window.history.replaceState(null, '', '/');
    setShowLogin(false);
    return true;
  }

  function logOut() {
    setDemoSignedOut(true);
    window.history.replaceState(null, '', '/login');
    setShowLogin(true);
  }

  return showLogin ? <LoginPage onSignIn={demoLoginEnabled ? signIn : undefined} />
    : <Workspace logOut={demoLoginEnabled ? logOut : undefined} />;
}

function Workspace({ logOut }) {
  const workspace = useWorkspaceData();
  const [page, setPage] = useState('Overview');
  const [theme, setTheme] = useState(readTheme);
  const [period, setPeriod] = useState('Month');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All statuses');
  const [typeFilter, setTypeFilter] = useState('All types');
  const [categoryFilter, setCategoryFilter] = useState('All categories');
  const [editor, setEditor] = useState(null);
  const editorState = useRef({ dirty: false, busy: false });
  const [notice, setNotice] = useState('');
  const [mobileNav, setMobileNav] = useState(false);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f3f4f6' : '#15191f');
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
    setTypeFilter('All types');
    setCategoryFilter('All categories');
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

  async function saveTitle(title) {
    await workspace.updateTitle(title, editor.title);
    setFilter('All statuses');
    setTypeFilter('All types');
    setCategoryFilter('All categories');
    setQuery('');
    closeEditor();
    setNotice(`${title.name} saved.`);
  }

  async function removeTitle(title) {
    await workspace.removeTitle(title);
    setNotice(title.name + ' deleted.');
  }

  const browse = status => navigate('Content Library', status);
  const catalog = recent => <CatalogList recent={recent} titles={workspace.titles} categories={workspace.management.categories}
    filter={filter} setFilter={setFilter} typeFilter={typeFilter} setTypeFilter={setTypeFilter}
    categoryFilter={categoryFilter} setCategoryFilter={setCategoryFilter}
    query={query} setQuery={setQuery} onBrowse={() => browse()} onEdit={openEditor} onDelete={removeTitle} />;

  function renderPage() {
    if (page === 'Appearance') return <AppearancePage theme={theme} onChange={changeTheme} />;
    if (workspace.loading) return <p className="panel empty" role="status">Loading workspace…</p>;
    if (workspace.error) return <div className="editor-feedback" role="alert">{workspace.error.message} <button className="button secondary" onClick={workspace.retry}>Retry</button></div>;
    if (editor) return <ContentEditor key={editor.title?.id || 'new'} title={editor.title} initialSection={editor.section}
      onClose={closeEditor} onSave={saveTitle} editorState={editorState} categories={workspace.management.categories} />;
    if (page === 'Profile') return <ProfilePage />;
    if (adminPageNames.includes(page)) return <Management key={page} page={page} data={workspace.management} onSave={saveAdmin} titles={workspace.titles} />;
    if (page === 'Content Library') return <>
      <div className="page-heading"><div><h1>Content Library</h1><p>Manage your films, series, documentaries, and shorts.</p></div>
        <button className="button primary" onClick={() => openEditor()}><Icon name="plus" /> Upload content</button></div>
      {catalog(false)}
    </>;
    return <ReportingPage page={page} titles={workspace.titles} period={period} setPeriod={setPeriod} onUpload={() => openEditor()} onBrowse={browse} onNavigate={navigate} data={workspace.management}>
      {page === 'Overview' && catalog(true)}
    </ReportingPage>;
  }

  function requestLogout() {
    if (editor && (editorState.current.busy ||
      (editorState.current.dirty && !window.confirm('Log out and discard unsaved changes?')))) return;
    logOut();
  }

  const activePage = editor ? (editor.title ? 'Content Library' : 'Upload content') : page;
  return <AppLayout activePage={activePage} profile={workspace.profile} notifications={workspace.management.notifications || []} onSearchCatalog={value => { if (editor && (editorState.current.busy || (editorState.current.dirty && !window.confirm('Leave the editor and discard unsaved changes?')))) return; setEditor(null); setPage('Content Library'); setFilter('All statuses'); setTypeFilter('All types'); setCategoryFilter('All categories'); setQuery(value); setMobileNav(false); }} theme={theme}
    changeTheme={changeTheme} navigate={navigate} onLogout={logOut ? requestLogout : undefined} mobileNav={mobileNav} toggleNavigation={() => setMobileNav(value => !value)}
    closeNavigation={() => setMobileNav(false)} notice={notice} dismissNotice={() => setNotice('')}>{renderPage()}</AppLayout>;
}
