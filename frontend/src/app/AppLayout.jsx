import Icon from 'shared/ui/Icon';
import { ThemeSwitch, profileInitials } from 'features/preferences/Preferences';
import { navigation } from './navigation';
import './App.css';

export default function AppLayout({ activePage, editingTitle, profile, theme, changeTheme, navigate, mobileNav, toggleNavigation, isDemo, notice, children }) {
  return <div className="shell">
    <aside className={`sidebar ${mobileNav ? 'is-open' : ''}`}>
      <div className="brand"><span className="brand-mark"><Icon name="play" size={21} /></span><div><strong>Bhiyu</strong><span>UNIVERSUM</span></div></div>
      <nav id="workspace-navigation" aria-label="Workspace">
        {navigation.map(group => <div className="nav-group" key={group.label}>
          <div className="nav-label">{group.label}</div>
          {group.pages.map(([name, icon]) => <button key={name} className={activePage === name ? 'nav-item active' : 'nav-item'} aria-current={activePage === name ? 'page' : undefined} onClick={() => navigate(name)}><Icon name={icon} /><span>{name}</span></button>)}
        </div>)}
      </nav>
      <button type="button" className="sidebar-bottom" aria-label="Open your profile" onClick={() => navigate('Profile')}>
        <span className="avatar" aria-hidden="true">{profileInitials(profile.name)}</span><span className="sidebar-identity"><strong>{profile.name}</strong><small>{profile.title || 'Admin workspace'}</small></span>
      </button>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumb"><button className="icon-button mobile-toggle" aria-label="Toggle navigation" aria-controls="workspace-navigation" aria-expanded={mobileNav} onClick={toggleNavigation}><Icon name="menu" /></button><span>Studio</span><span aria-hidden="true">/</span><strong>{editingTitle ? 'Edit title' : activePage}</strong></div>
        <div className="topbar-actions">{isDemo && <span className="demo-tag">Demo workspace</span>}
          <ThemeSwitch light={theme === 'light'} onChange={() => changeTheme(theme === 'light' ? 'dark' : 'light')} /></div>
      </header>

      <main>{children}</main>
    </div>
    <div className="toast-region" role="status">{notice && <div className="toast">{notice}</div>}</div>
  </div>;
}
