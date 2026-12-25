import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { serverLoginEnabled, updateAdminCredentials } from 'features/auth/adminSession';
import { demoLoginEnabled, readDemoAdminEmail, updateDemoCredentials } from 'features/auth/demoSession';
import './Preferences.css';

export function profileInitials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase() || 'BS';
}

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

const canChangeSignIn = demoLoginEnabled || serverLoginEnabled;
const saveSignIn = serverLoginEnabled ? updateAdminCredentials : updateDemoCredentials;
const signInScope = serverLoginEnabled ? 'A new password signs out your other sessions.'
  : demoLoginEnabled ? 'Changes apply only to the local demo in this browser.' : 'Admin sign-in is not connected in this environment.';

export function ProfilePage({ adminEmail, onAdminEmailChange } = {}) {
  const [savedEmail, setSavedEmail] = useState(() => adminEmail || readDemoAdminEmail());
  const [email, setEmail] = useState(savedEmail);
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const changed = email.trim().toLowerCase() !== savedEmail || !!password || !!confirmation;

  function reset(email = savedEmail) {
    setEmail(email);
    setCurrentPassword('');
    setPassword('');
    setConfirmation('');
    setStatus(null);
  }

  async function save(event) {
    event.preventDefault();
    if (saving || !changed) return;
    if (password !== confirmation) {
      setStatus({ error: true, text: 'The new passwords do not match.' });
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      const updatedEmail = await saveSignIn({ email, currentPassword, password });
      setSavedEmail(updatedEmail);
      onAdminEmailChange?.(updatedEmail);
      reset(updatedEmail);
      setStatus({ text: 'Admin sign-in details saved.' });
    } catch (error) {
      setStatus({ error: true, text: error.message || 'Could not save sign-in details.' });
    } finally {
      setSaving(false);
    }
  }

  return <>
    <div className="page-heading"><div><h1>Profile</h1></div></div>
    <section className="panel preferences-panel profile-access" aria-labelledby="profile-access">
      <div className="section-header"><div><h2 id="profile-access">Admin sign-in</h2><p>{signInScope}</p></div></div>
      {canChangeSignIn && <form className="profile-form" onSubmit={save} onChange={() => { if (status) setStatus(null); }}>
        <fieldset className="profile-access-fields" disabled={saving}>
          <label className="upload-control"><span>Admin email</span>
            <input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username" required maxLength={254} />
          </label>
          <label className="upload-control"><span>Current password</span>
            <input type="password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} autoComplete="current-password" required />
          </label>
          <div className="profile-password-row">
            <label className="upload-control"><span>New password</span>
              <input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={256} aria-describedby="profile-password-hint" />
            </label>
            <label className="upload-control"><span>Confirm new password</span>
              <input type="password" value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="new-password" required={!!password} maxLength={256} />
            </label>
          </div>
          <p id="profile-password-hint">At least 8 characters. Leave blank to keep your current password.</p>
        </fieldset>
        {status && <p className={status.error ? 'editor-feedback' : 'profile-access-success'} role={status.error ? 'alert' : 'status'}>{status.text}</p>}
        <div className="profile-form-footer">
          <button className="button secondary" type="button" disabled={saving || (!changed && !currentPassword)} onClick={() => reset()}>Reset changes</button>
          <button className="button primary" type="submit" disabled={saving || !changed}>{saving ? 'Saving...' : 'Save sign-in details'}</button>
        </div>
      </form>}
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
