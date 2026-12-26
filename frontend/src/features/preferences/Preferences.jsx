import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { updateAdmin } from 'features/auth/adminSession';
import './Preferences.css';

export function ThemeSwitch({ light, onChange }) {
  const transitioning = useRef(false);
  async function switchTheme(event) {
    if (transitioning.current) return;
    if (!document.startViewTransition || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      onChange();
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    transitioning.current = true;
    document.documentElement.classList.add('theme-revealing');
    let applied = false;
    try {
      const transition = document.startViewTransition(() => {
        flushSync(() => onChange());
        applied = true;
      });
      await transition.ready;
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 450, easing: 'cubic-bezier(.2,.7,.2,1)', pseudoElement: '::view-transition-new(root)' }
      );
      await transition.finished;
    } catch {
      if (!applied) onChange();
    } finally {
      document.documentElement.classList.remove('theme-revealing');
      transitioning.current = false;
    }
  }
  return <button type="button" role="switch" aria-label="Light theme" title={light ? 'Switch to dark theme' : 'Switch to light theme'} aria-checked={light} className="theme-switch" onClick={switchTheme}>
    <svg className="theme-toggle-icon" viewBox="0 0 24 24" aria-hidden="true" key={light ? 'moon' : 'sun'}>
      {light
        ? <path d="M20.1 13.2A8.2 8.2 0 0 1 10.8 3.9 8.2 8.2 0 1 0 20.1 13.2Z" />
        : <><circle cx="12" cy="12" r="3.5" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>}
    </svg>
  </button>;
}

/** The signed-in admin's own name, sign-in email and password. Every change needs the current password. */
export function ProfilePage({ admin, onAdminChange }) {
  const saved = { name: admin.name || '', email: admin.email, currentPassword: '', password: '', confirmation: '' };
  const [values, setValues] = useState(saved);
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const changed = values.name.trim() !== saved.name || values.email.trim().toLowerCase() !== saved.email || !!values.password || !!values.confirmation;
  const field = key => ({ value: values[key], onChange: event => { setStatus(null); setValues(old => ({ ...old, [key]: event.target.value })); } });

  async function save(event) {
    event.preventDefault();
    if (saving || !changed) return;
    if (values.password !== values.confirmation) {
      setStatus({ error: true, text: 'The new passwords do not match.' });
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      const updated = await updateAdmin(values);
      onAdminChange(updated);
      setValues({ name: updated.name || '', email: updated.email, currentPassword: '', password: '', confirmation: '' });
      setStatus({ text: 'Profile saved.' });
    } catch (error) {
      setStatus({ error: true, text: error.message || 'The profile could not be saved.' });
    } finally {
      setSaving(false);
    }
  }

  return <>
    <div className="page-heading"><div><h1>Profile</h1><p>Your admin name and sign-in details.</p></div></div>
    <section className="panel preferences-panel profile-access" aria-labelledby="profile-access">
      <div className="section-header"><div><h2 id="profile-access">Admin account</h2><p>A new password signs out your other sessions.</p></div></div>
      <form className="profile-form" onSubmit={save}>
        <fieldset className="profile-access-fields" disabled={saving}>
          <div className="profile-password-row">
            <label className="upload-control"><span>Name</span><input type="text" {...field('name')} autoComplete="name" required maxLength={80} /></label>
            <label className="upload-control"><span>Admin email</span><input type="email" {...field('email')} autoComplete="username" required maxLength={254} /></label>
          </div>
          <div className="profile-password-row">
            <label className="upload-control"><span>New password</span>
              <input type="password" {...field('password')} autoComplete="new-password" minLength={8} maxLength={256} aria-describedby="profile-password-hint" /></label>
            <label className="upload-control"><span>Confirm new password</span>
              <input type="password" {...field('confirmation')} autoComplete="new-password" required={!!values.password} maxLength={256} /></label>
          </div>
          <p id="profile-password-hint">At least 8 characters. Leave blank to keep your current password.</p>
          <label className="upload-control"><span>Current password</span>
            <input type="password" {...field('currentPassword')} autoComplete="current-password" required /></label>
        </fieldset>
        {status && <p className={status.error ? 'editor-feedback' : 'profile-access-success'} role={status.error ? 'alert' : 'status'}>{status.text}</p>}
        <div className="profile-form-footer">
          <button className="button secondary" type="button" disabled={saving || (!changed && !values.currentPassword)} onClick={() => { setValues(saved); setStatus(null); }}>Reset changes</button>
          <button className="button primary" type="submit" disabled={saving || !changed}>{saving ? 'Saving…' : 'Save profile'}</button>
        </div>
      </form>
    </section>
  </>;
}

export function AppearancePage({ theme, onChange }) {
  return <>
    <div className="page-heading"><div><h1>Appearance</h1><p>Choose how the admin panel looks on this browser.</p></div></div>
    <section className="panel preferences-panel" aria-labelledby="appearance-theme">
      <div className="section-header"><div><h2 id="appearance-theme">Admin theme</h2><p>Apply a light or dark color scheme across Nexuno Studio.</p></div></div>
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
