import { useEffect, useRef, useState } from 'react';
import Icon from 'shared/ui/Icon';
import { ThemeSwitch } from 'features/preferences/Preferences';
import { navigation } from './navigation';
import { searchWorkspacePages, workspacePagePath } from './workspaceRoutes';

import './App.css';

function followPage(event, navigate) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate();
}

export default function AppLayout({ activePage, profile, notifications = [], onSearchCatalog, theme, changeTheme, navigate, onLogout, mobileNav, toggleNavigation, closeNavigation, notice, dismissNotice, children }) {
  const [railExpanded, setRailExpanded] = useState(true);
  const collapsed = !railExpanded;
  const [popover, setPopover] = useState(null);
  const toolbarRef = useRef(null);
  const profileButton = useRef(null);
  const notificationButton = useRef(null);
  useEffect(() => {
    if (!popover) return undefined;
    const outside = event => { if (!toolbarRef.current?.contains(event.target)) setPopover(null); };
    const escape = event => { if (event.key === 'Escape') { setPopover(null); (popover === 'profile' ? profileButton : notificationButton).current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [popover]);
  function togglePopover(next) { setSearchOpen(false); setPopover(current => current === next ? null : next); }
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const [toolbarError, setToolbarError] = useState('');
  const searchRef = useRef(null);
  const searchButton = useRef(null);
  const pages = searchWorkspacePages(search);
  function closeSearch() { setSearchOpen(false); searchButton.current?.focus(); }
  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
    const keys = event => {
      if (event.key === 'Escape' && searchOpen) { event.preventDefault(); closeSearch(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPopover(null); setSearchOpen(value => !value); }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [searchOpen]);
  async function toggleFullscreen() {
    setToolbarError('');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setToolbarError('Fullscreen is unavailable in this browser window.'); }
  }
  useEffect(() => {
    if (!mobileNav) return undefined;
    const onKeyDown = event => {
      if (event.key === 'Escape') closeNavigation?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNav, closeNavigation]);

  return <div className={`shell ${collapsed ? 'sidebar-collapsed' : 'sidebar-expanded'}`}>
    <a className="skip-to-content" href="#workspace-content">Skip to content</a>
    <header className="topbar">
      <div className="breadcrumb">
        <button className="icon-button mobile-toggle" aria-label="Toggle navigation" aria-controls="workspace-navigation" aria-expanded={mobileNav} onClick={toggleNavigation}><Icon name={mobileNav ? 'close' : 'menu'} /></button>
        <button type="button" className="icon-button desktop-rail-toggle" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-controls="workspace-navigation" aria-expanded={railExpanded} onClick={() => setRailExpanded(value => !value)}><Icon name="menu" size={18} /></button>
        <span className="brand-wordmark" aria-label="Nexuno Studio Panel"><img className="brand-mark" src="/nexuno-icon.png" alt="" /><strong>Nexuno</strong><span className="brand-studio">Studio Panel</span></span>
      </div>
      <div ref={toolbarRef} className="topbar-actions workspace-tools">
        <button ref={searchButton} type="button" className="toolbar-search" aria-label="Search workspace" title="Search workspace (Ctrl+K)" aria-expanded={searchOpen} aria-controls="workspace-search" onClick={() => { setPopover(null); setSearchOpen(value => !value); }}><Icon name="search" /></button>
        <ThemeSwitch light={theme === 'light'} onChange={() => changeTheme(theme === 'light' ? 'dark' : 'light')} />
        <button type="button" className="icon-button toolbar-fullscreen" aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} title={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} aria-pressed={fullscreen} disabled={!document.fullscreenEnabled} onClick={toggleFullscreen}><Icon name={fullscreen ? 'minimize' : 'maximize'} /></button>
        <button ref={notificationButton} type="button" className="icon-button toolbar-notifications" aria-label="View notifications" title="Notifications" aria-expanded={popover === 'notifications'} aria-controls="notification-popover" onClick={() => togglePopover('notifications')}><Icon name="bell" />{notifications.length > 0 && <span className="notification-dot" />}</button>
        <button ref={profileButton} type="button" aria-expanded={popover === 'profile'} aria-controls="profile-popover" className="toolbar-profile" aria-label="Open your profile" title={profile?.name || 'Profile'} onClick={() => togglePopover('profile')}>
          <img src={profile?.avatarUrl || '/profile-avatar.svg'} alt="" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/profile-avatar.svg'; }} />
        </button>
        {popover === 'notifications' && <section id="notification-popover" className="toolbar-popover" aria-label="Notifications">
          <div className="popover-heading"><div><strong>Notifications</strong><small>Latest admin activity</small></div><span className="popover-count">{notifications.length}</span></div>
          <div className="notification-list">{notifications.length ? [...notifications].sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || ''))).slice(0, 4).map(item => <article key={item.id} className="notification-preview"><span className="notification-symbol"><Icon name="bell" size={17} /></span><div><strong>{item.name}</strong><p>{item.message}</p><small>{item.updated || item.type}</small></div></article>) : <div className="notification-empty"><Icon name="bell" size={25} /><strong>You're all caught up</strong><p>Viewer account activity will appear here.</p></div>}</div>
          <button type="button" className="popover-link" onClick={() => { setPopover(null); navigate('Notifications'); }}>View all notifications<Icon name="arrowRight" size={16} /></button>
        </section>}
        {popover === 'profile' && <section id="profile-popover" className="toolbar-popover profile-popover" aria-label="Admin profile">
          <div className="popover-heading"><div><strong>{profile?.name || 'Admin'}</strong><small>{profile?.email || 'No email added'}</small><span className="profile-admin-label">Administrator</span></div></div>
          <button type="button" className="popover-link" onClick={() => { setPopover(null); navigate('Profile'); }}><Icon name="profile" size={17} />Manage profile<Icon name="arrowRight" size={16} /></button>
          {onLogout && <button type="button" className="popover-link" onClick={() => { if (onLogout() !== false) setPopover(null); }}><Icon name="arrowLeft" size={17} />Log out</button>}
        </section>}
      </div>
    </header>
    {mobileNav && <button type="button" className="mobile-backdrop" aria-label="Close navigation" onClick={closeNavigation} />}
    <aside className={`sidebar ${railExpanded ? 'rail-expanded' : ''} ${mobileNav ? 'is-open' : ''}`}>
      <nav id="workspace-navigation" aria-label="Workspace">
        {navigation.map(group => <div className="nav-group" key={group.label}>
          <div className="nav-label">{group.label}</div>
          {group.pages.map(([name, icon]) => <a key={name} href={workspacePagePath(name)} aria-label={name}
            title={collapsed ? name : undefined} className={activePage === name ? 'nav-item active' : 'nav-item'}
            aria-current={activePage === name ? 'page' : undefined} onClick={event => followPage(event, () => navigate(name))}><Icon name={icon} /><span>{name}</span></a>)}
        </div>)}
      </nav>
    </aside>
    <div className="workspace">

      {toolbarError && <div className="toolbar-error" role="alert">{toolbarError}<button type="button" aria-label="Dismiss" onClick={() => setToolbarError('')}><Icon name="close" /></button></div>}
      {searchOpen && <div className="workspace-search-panel" id="workspace-search" role="search" aria-label="Workspace search">
        <form onSubmit={event => {
          event.preventDefault();
          const query = search.trim();
          if (!query) return;
          const exact = pages.find(([name]) => name.toLowerCase() === query.toLowerCase());
          const match = exact || (pages.length === 1 ? pages[0] : null);
          if ((match ? navigate(match[0]) : onSearchCatalog(query)) !== false) closeSearch();
        }}>
          <Icon name="search" /><input ref={searchRef} value={search} onChange={event => setSearch(event.target.value)} placeholder="Search pages or catalog titles" aria-label="Search pages or catalog titles" /><button type="button" className="icon-button" aria-label="Close search" onClick={closeSearch}><Icon name="close" /></button>
        </form>
        <div className="workspace-search-results">
          <small>Go to a page</small>
          {pages.map(([name, icon]) => <a key={name} href={workspacePagePath(name)}
            className="workspace-link" onClick={event => followPage(event, () => { if (navigate(name) !== false) closeSearch(); })}><Icon name={icon} /><span>{name}</span><Icon name="arrowRight" size={14} /></a>)}
          {!pages.length && <p>No matching pages.</p>}
          {search.trim() && <button type="button" className="catalog-search-result workspace-link" onClick={() => { if (onSearchCatalog(search.trim()) !== false) closeSearch(); }}><Icon name="film" /><span>Search catalog for “{search.trim()}”</span><Icon name="arrowRight" size={14} /></button>}
        </div>
      </div>}
      <main id="workspace-content" tabIndex={-1}>{children}</main>
    </div>
    <div className="toast-region" role="status">{notice && <div className="toast"><span className="toast-dot" aria-hidden="true" /><span>{notice}</span>{dismissNotice && <button type="button" className="toast-close" aria-label="Dismiss notification" onClick={dismissNotice}><Icon name="close" size={14} /></button>}</div>}</div>
  </div>;
}
