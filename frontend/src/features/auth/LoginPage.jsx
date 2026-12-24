import { useEffect, useRef, useState } from 'react';
import Icon from 'shared/ui/Icon';
import { demoLoginDefaults } from './demoSession';
import './LoginPage.css';

export default function LoginPage({ onSignIn }) {
  const [defaults] = useState(demoLoginDefaults);
  const form = useRef(null);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    const priorTitle = document.title;
    document.title = 'Sign in | Nexuno Studio';
    return () => { document.title = priorTitle; };
  }, []);

  function fillDemoCredentials() {
    if (!defaults.password || !form.current) return;
    const { email, password } = form.current.elements;
    email.value = defaults.email;
    password.value = defaults.password;
    setVisible(false);
    setError('');
    form.current.querySelector('[type="submit"]').focus();
  }

  async function submit(event) {
    event.preventDefault();
    if (!onSignIn || submitting) return;
    const { email, password } = event.currentTarget.elements;
    setSubmitting(true);
    setError('');
    try {
      if (!(await onSignIn(email.value, password.value))) {
        setError('That email or password does not match. Try again.');
        password.focus();
      }
    } catch {
      setError('Could not sign in on this browser.');
    } finally {
      setSubmitting(false);
    }
  }

  return <main className="studio-login">
    <div className="studio-login__frame">
      <header className="studio-login__brand-panel">
        <img className="studio-login__mark" src="/logo192.png" alt="Nexuno" />
        <p className="studio-login__brand"><strong>Nexuno</strong> Studio <span>Panel</span></p>
      </header>
      <section className="studio-login__panel" aria-labelledby="login-title">
        <div className="studio-login__body">
          <header className="studio-login__heading">
            <p className="studio-login__eyebrow">Admin workspace</p>
            <h1 id="login-title">Sign in to Studio</h1>
          </header>
          <form ref={form} className="studio-login__form" onSubmit={submit} onChange={() => { if (error) setError(''); }}>
            <div className="studio-login__field">
              <label htmlFor="studio-email">Email address</label>
              <input id="studio-email" name="email" type="email" defaultValue={defaults.email} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" disabled={!onSignIn} required />
            </div>
            <div className="studio-login__field">
              <label htmlFor="studio-password">Password</label>
              <div className="studio-login__password">
                <input id="studio-password" name="password" defaultValue={defaults.password} type={visible ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" disabled={!onSignIn} required aria-describedby={error ? 'studio-login-error' : undefined} />
                <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} aria-controls="studio-password" disabled={!onSignIn} onClick={() => setVisible(value => !value)}>
                  {visible ? <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" aria-hidden="true"><path d="m3 3 18 18M10 6.2a12 12 0 0 1 2-.2c6.4 0 10 6 10 6a15 15 0 0 1-2.6 3M6.1 7.4A17 17 0 0 0 2 12s3.6 6 10 6c1.4 0 2.6-.3 3.7-.7M10 10a2.8 2.8 0 0 0 4 4" /></svg> : <Icon name="eye" size={19} />}
                </button>
              </div>
            </div>
            {error && <p id="studio-login-error" className="studio-login__error" role="alert">{error}</p>}
            <button className="studio-login__submit" type="submit" disabled={!onSignIn || submitting}>{submitting ? 'Signing in...' : 'Sign in'} <Icon name="arrowRight" size={17} /></button>
          </form>
          <div className="studio-login__tools">
            <p className="studio-login__notice"><span aria-hidden="true" />{onSignIn ? 'Local demo sign-in' : 'Admin sign-in is not connected in this environment.'}</p>
            {onSignIn && defaults.password && <button className="studio-login__fill" type="button" onClick={fillDemoCredentials} disabled={submitting}>Fill demo credentials</button>}
          </div>
        </div>
      </section>
    </div>
  </main>;
}
