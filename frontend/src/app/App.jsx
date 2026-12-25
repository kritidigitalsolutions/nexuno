import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from 'shared/ui/Icon';
import LoginPage from 'features/auth/LoginPage';
import { demoLoginEnabled, demoSessionExpiry, demoSessionKey, endDemoSession, matchesDemoCredentials, readDemoAdminEmail, startDemoSession } from 'features/auth/demoSession';
import { readAdmin, serverLoginEnabled, signInAdmin, signOutAdmin } from 'features/auth/adminSession';
import CatalogList from 'features/catalog/CatalogList';
import { BackendAccess } from 'features/management/components/BackendAccess';
import ContentEditor from 'features/catalog/ContentEditor';
import Management from 'features/management/Management';
import { adminNotifications } from 'features/management/adminNotifications';
import { catalogDefaults, catalogEditorPath, catalogPath, readWorkspaceRoute, workspacePagePath } from './workspaceRoutes';
import { useWorkspaceRoute } from './useWorkspaceRoute';
import { adminPageNames } from 'features/management/managementModel';
import { AppearancePage, ProfilePage } from 'features/preferences/Preferences';
import { readTheme, saveTheme } from 'features/preferences/preferencesStore';
import ReportingPage from 'features/reporting/ReportingPage';
import AppLayout from './AppLayout';
import { useWorkspaceData } from './useWorkspaceData';

const onLoginPath = () => /^\/login\/?$/.test(window.location.pathname);

function returnToWorkspace(value) {
  if (typeof value !== 'string') return '/';
  try {
    const { origin, pathname, search } = new URL(value, window.location.origin);
    const href = pathname + search;
    return origin === window.location.origin && readWorkspaceRoute(href).page !== 'Page not found' ? href : '/';
  } catch {
    return '/';
  }
}

/** Keeps the address in step with the session: /login while signed out, the page asked for once signed in. */
function alignAddress(signedIn) {
  if (!signedIn && !onLoginPath()) {
    const returnTo = returnToWorkspace(window.location.pathname + window.location.search);
    window.history.replaceState({ returnTo }, '', '/login');
  } else if (signedIn && onLoginPath()) {
    window.history.replaceState(null, '', returnToWorkspace(window.history.state?.returnTo));
  }
}

export default function App() {
  return serverLoginEnabled ? <ServerApp /> : <DemoApp />;
}

const RECHECK_AFTER = 5 * 60 * 1000;

/** Production: the backend decides who is signed in. */
function ServerApp() {
  const [admin, setAdmin] = useState(undefined); // undefined until the backend has answered
  const [notice, setNotice] = useState('');

  useLayoutEffect(() => {
    if (admin === undefined) return undefined;
    const align = () => alignAddress(Boolean(admin));
    window.addEventListener('popstate', align);
    return () => window.removeEventListener('popstate', align);
  }, [admin]);

  useEffect(() => {
    let active = true;
    let checked = 0;
    async function check() {
      if (Date.now() - checked < RECHECK_AFTER) return;
      checked = Date.now();
      try {
        const current = await readAdmin();
        if (!active) return;
        alignAddress(Boolean(current));
        setAdmin(current);
      } catch (issue) {
        if (!active) return;
        checked = 0;
        // Keep an open workspace open through a short outage; without one, show the sign-in page.
        setAdmin(known => {
          if (known) return known;
          alignAddress(false);
          return null;
        });
        setNotice(issue.message);
      }
    }
    check();
    window.addEventListener('focus', check);
    return () => { active = false; window.removeEventListener('focus', check); };
  }, []);

  async function signIn(email, password) {
    const current = await signInAdmin(email, password);
    if (!current) return false;
    alignAddress(true);
    setNotice('');
    setAdmin(current);
    return true;
  }

  async function logOut() {
    let message = '';
    try {
      await signOutAdmin();
    } catch {
      message = 'The server did not confirm the sign-out. This browser may still be signed in.';
    }
    window.history.replaceState(null, '', '/login');
    setNotice(message);
    setAdmin(null);
  }

  if (admin === undefined) return <p className="sr-only" role="status">Checking your sign-in…</p>;
  return admin ? <Workspace logOut={logOut} signInEmail={admin.email} /> : <LoginPage onSignIn={signIn} notice={notice} />;
}

/** Localhost development: the browser-only demo sign-in. */
function DemoApp() {
  const [signedIn, setSignedIn] = useState(() => Boolean(demoSessionExpiry()));

  useLayoutEffect(() => {
    let timer;
    function syncSession() {
      window.clearTimeout(timer);
      const expiry = demoSessionExpiry();
      alignAddress(Boolean(expiry));
      setSignedIn(Boolean(expiry));
      if (expiry) timer = window.setTimeout(syncSession, Math.max(0, expiry - Date.now()));
    }
    function onStorage(event) {
      if (event.key === demoSessionKey || event.key === null) syncSession();
    }
    syncSession();
    window.addEventListener('popstate', syncSession);
    window.addEventListener('pageshow', syncSession);
    window.addEventListener('focus', syncSession);
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('popstate', syncSession);
      window.removeEventListener('pageshow', syncSession);
      window.removeEventListener('focus', syncSession);
      window.removeEventListener('storage', onStorage);
    };
  }, [signedIn]);

  async function signIn(email, password) {
    if (!(await matchesDemoCredentials(email, password)) || !startDemoSession()) return false;
    window.history.replaceState(null, '', returnToWorkspace(window.history.state?.returnTo));
    setSignedIn(true);
    return true;
  }

  function logOut() {
    endDemoSession();
    window.history.replaceState(null, '', '/login');
    setSignedIn(false);
  }

  return signedIn ? <Workspace logOut={logOut} />
    : <LoginPage onSignIn={demoLoginEnabled ? signIn : undefined}
      notice={demoLoginEnabled ? 'Local demo sign-in' : 'Admin sign-in is not connected in this environment.'} />;
}


export function Workspace({ logOut, signInEmail }) {
  const workspace = useWorkspaceData();
  const [adminEmail, setAdminEmail] = useState(() => signInEmail || readDemoAdminEmail());
  const [theme, setTheme] = useState(readTheme);
  const [period, setPeriod] = useState('Month');
  const [overviewFilters, setOverviewFilters] = useState(catalogDefaults);
  const editorState = useRef({ dirty: false, busy: false });
  const { route, go } = useWorkspaceRoute(editorState);
  const { page, editor } = route;
  const catalogFilters = route.filters || overviewFilters;
  const editedTitle = editor?.id && workspace.titles.find(title => String(title.id) === editor.id);
  const [notice, setNotice] = useState('');
  const [mobileNav, setMobileNav] = useState(false);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    const background = getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
    if (background) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
  }, [theme]);

  useEffect(() => {
    if (!notice) return undefined;
    const timeout = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const catalogMode = workspace.catalog?.mode;
  const reloadCatalog = workspace.catalog?.reload;
  useEffect(() => {
    if (catalogMode === 'signin' && (page === 'Content Library' || page === 'Overview')) reloadCatalog();
    // Only when the page changes: a sign-in on another Studio page also signs the catalog in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  useEffect(() => {
    document.title = page === 'Overview' ? 'Nexuno Studio Panel' : `${page} | Nexuno Studio Panel`;
    setMobileNav(false);
    document.scrollingElement?.scrollTo?.({ top: 0, left: 0, behavior: 'instant' });
  }, [page, route.path]);

  function navigate(next, status = 'All statuses') {
    const href = next === 'Content Library' ? catalogPath({ status }) : workspacePagePath(next);
    if (!go(href)) return false;
    setOverviewFilters(catalogDefaults);
    setMobileNav(false);
    return true;
  }

  function openNotificationPath(path, options) {
    if (go(path, options)) setMobileNav(false);
  }

  function searchCatalog(value) {
    if (!go(catalogPath({ q: value }))) return false;
    setMobileNav(false);
    return true;
  }

  function openEditor(title, section) {
    if (go(catalogEditorPath(title?.id, section))) setMobileNav(false);
  }

  function closeEditor() {
    go(catalogPath(), { replace: true, skipGuard: true });
  }

  function setCatalogFilter(field, value) {
    if (page === 'Content Library') go(href => catalogPath({ ...readWorkspaceRoute(href).filters, [field]: value }), { replace: true });
    else setOverviewFilters(current => ({ ...current, [field]: value }));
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
    await workspace.updateTitle(title, editedTitle || undefined);
    closeEditor();
    setNotice(`${title.name} saved.`);
  }

  async function setTitlePriority(title, priority) {
    await workspace.updateTitle({ ...title, priority }, title);
    setNotice(priority ? `${title.name} is now priority ${priority} in the app.` : `${title.name} has no app priority now.`);
  }

  async function removeTitle(title) {
    await workspace.removeTitle(title);
    setNotice(title.name + ' deleted.');
  }

  const browse = status => navigate('Content Library', status);
  const catalogAccess = workspace.catalog && !workspace.catalog.ready
    ? <BackendAccess backend={workspace.catalog} label="the Content Library" /> : null;
  const catalog = recent => catalogAccess || <CatalogList recent={recent} titles={workspace.titles} categories={workspace.categories}
    filter={catalogFilters.status} setFilter={value => setCatalogFilter('status', value)}
    typeFilter={catalogFilters.type} setTypeFilter={value => setCatalogFilter('type', value)}
    categoryFilter={catalogFilters.category} setCategoryFilter={value => setCatalogFilter('category', value)}
    query={catalogFilters.q} setQuery={value => setCatalogFilter('q', value)} onBrowse={() => browse()} onEdit={openEditor} onDelete={removeTitle} onSetPriority={setTitlePriority} />;

  function renderPage() {
    if (page === 'Appearance') return <AppearancePage theme={theme} onChange={changeTheme} />;
    if (workspace.loading) return <p className="panel empty" role="status">Loading workspace…</p>;
    if (workspace.error) return <div className="editor-feedback" role="alert">{workspace.error.message} <button className="button secondary" onClick={workspace.retry}>Retry</button></div>;
    if (editor && catalogAccess) return catalogAccess;
    if (editor?.id && !editedTitle) return <div className="page-heading"><div><h1>Title not found</h1><p>This catalog title may have been removed.</p></div>
      <button className="button secondary" onClick={closeEditor}>Back to Content Library</button></div>;
    if (editor) return <ContentEditor key={editor.id || 'new'} title={editedTitle || undefined} initialSection={editor.section}
      onClose={closeEditor} onSave={saveTitle} editorState={editorState} categories={workspace.categories} />;
    if (page === 'Profile') return <ProfilePage adminEmail={adminEmail} onAdminEmailChange={setAdminEmail} />;
    if (page === 'Page not found') return <div className="page-heading"><div><h1>Page not found</h1><p>Choose a page from the sidebar or workspace search.</p></div>
      <button className="button secondary" onClick={() => navigate('Overview')}>Back to Overview</button></div>;
    if (adminPageNames.includes(page)) return <Management key={page} page={page} data={workspace.management} onSave={saveAdmin} titles={workspace.titles} notificationPath={route.path} onNotificationRoute={openNotificationPath} />;
    if (page === 'Content Library') return <>
      <div className="page-heading"><div><h1>Content Library</h1><p>Manage your films, series, documentaries, and shorts.</p></div>
        {!catalogAccess && <button className="button primary" onClick={() => openEditor()}><Icon name="plus" /> Upload content</button>}</div>
      {catalog(false)}
    </>;
    return <ReportingPage page={page} titles={workspace.titles} period={period} setPeriod={setPeriod} onUpload={() => openEditor()} onBrowse={browse} onNavigate={navigate} data={workspace.management}>
      {page === 'Overview' && catalog(true)}
    </ReportingPage>;
  }

  function requestLogout() {
    if (editor && (editorState.current.busy ||
      (editorState.current.dirty && !window.confirm('Log out and discard unsaved changes?')))) return false;
    logOut();
  }

  return <AppLayout activePage={page} profile={adminEmail ? { ...workspace.profile, email: adminEmail } : workspace.profile} notifications={adminNotifications(workspace.management)} onSearchCatalog={searchCatalog} theme={theme}
    changeTheme={changeTheme} navigate={navigate} onLogout={logOut ? requestLogout : undefined} mobileNav={mobileNav} toggleNavigation={() => setMobileNav(value => !value)}
    closeNavigation={() => setMobileNav(false)} notice={notice} dismissNotice={() => setNotice('')}>{renderPage()}</AppLayout>;
}
