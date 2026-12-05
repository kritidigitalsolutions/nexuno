import { useState } from 'react';
import './Preferences.css';

export function profileInitials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase() || 'BS';
}

export function ThemeSwitch({ light, onChange }) {
  return <button type="button" role="switch" aria-label="Light theme" aria-checked={light} className="theme-switch" onClick={onChange}>
    <span className="theme-switch-track" aria-hidden="true">
      <svg className="switch-moon" viewBox="0 0 24 24"><path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z" /></svg>
      <svg className="switch-sun" viewBox="0 0 24 24"><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /><circle cx="12" cy="12" r="4" /></svg>
      <span className="theme-thumb" />
    </span>
  </button>;
}

export function ProfilePage({ profile, onSave }) {
  const [draft, setDraft] = useState(profile);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  function field(key, label, type = 'text') {
    return <label className="upload-control"><span>{label}</span><input type={type} required={key === 'name'} maxLength={key === 'email' ? 254 : 80}
      value={draft[key]} onChange={event => {
        const value = event.target.value;
        setError('');
        setDraft(current => ({ ...current, [key]: value }));
      }} /></label>;
  }
  async function save(event) {
    event.preventDefault();
    if (saving) return;
    if (!draft.name.trim()) {
      setError('Enter a display name.');
      return;
    }
    const next = { name: draft.name.trim(), title: draft.title.trim(), email: draft.email.trim() };
    setSaving(true);
    setError('');
    try {
      await onSave(next);
      setDraft(next);
    } catch (issue) {
      setError(issue.message || 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  }
  return <>
    <div className="page-heading"><div><h1>Profile</h1><p>Manage the identity displayed in your admin workspace.</p></div></div>
    <div className="preferences-grid">
      <section className="panel preferences-panel" aria-labelledby="profile-details">
        <h2 id="profile-details">Profile details</h2>
        {error && <p className="editor-feedback" role="alert">{error}</p>}
        <form className="profile-form" onSubmit={save}>
          {field('name', 'Display name')}
          {field('email', 'Work email', 'email')}
          {field('title', 'Job title')}
          <div className="profile-form-footer"><button className="button secondary" type="button" disabled={saving} onClick={() => { setDraft(profile); setError(''); }}>Reset changes</button>
            <button className="button primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button></div>
        </form>
      </section>
      <section className="panel preferences-panel profile-summary" aria-labelledby="profile-summary">
        <h2 id="profile-summary">Workspace identity</h2>
        <span className="avatar profile-avatar" aria-hidden="true">{profileInitials(profile.name)}</span>
        <strong>{profile.name}</strong>
        <p>{profile.title || 'Admin workspace'}</p>
        {profile.email && <p>{profile.email}</p>}
      </section>
    </div>
  </>;
}

export function AppearancePage({ theme, onChange }) {
  return <>
    <div className="page-heading"><div><h1>Appearance</h1><p>Choose how the admin panel looks on this browser.</p></div></div>
    <section className="panel preferences-panel" aria-labelledby="appearance-theme">
      <div className="section-header"><div><h2 id="appearance-theme">Admin theme</h2><p>Apply a light or dark color scheme across Bhiyu Studio.</p></div></div>
      <fieldset className="theme-options">
        <legend className="sr-only">Color scheme</legend>
        {['light', 'dark'].map(option => <label key={option} className="theme-option">
          <input type="radio" name="admin-theme" value={option} checked={theme === option} onChange={() => onChange(option)} />
          <span className={`theme-sample sample-${option}`} aria-hidden="true"><i /><i /><i /><i /></span>
          <strong>{option === 'light' ? 'Light' : 'Dark'}</strong>
        </label>)}
      </fieldset>
    </section>
  </>;
}
