'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { getSessionToken, login, setSessionToken } from '../../lib/api.js';

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (getSessionToken()) router.replace('/');
    else setReady(true);
  }, [router]);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await login({ email: email.trim(), password });
      if (!result.data?.token) throw new Error('Unable to sign in right now. Please try again.');
      setSessionToken(result.data.token);
      router.replace('/');
    } catch (reason) {
      const message = reason.message;
      setError(message.includes('Backend unavailable') ? 'We couldn’t reach your workspace. Please try again in a moment.'
        : message.includes('401') || message.includes('incorrect') ? 'Email or password is incorrect.' : message);
    }
    finally { setBusy(false); }
  }
  if (!ready) return <main className="session-loading">Opening your workspace…</main>;
  return <main className="login-shell"><form className="login-card" onSubmit={submit}>
    <Link className="login-brand" href="/" aria-label="LeadGPT home"><span className="brand-mark">L</span><span>LeadGPT<small>OUTREACH WORKSPACE</small></span></Link>
    <div><p className="eyebrow">WELCOME BACK</p><h1>Sign in</h1><p>Access your outreach workspace.</p></div>
    <label>Email<input type="email" name="email" autoComplete="username" autoCapitalize="none" spellCheck="false" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
    <label>Password<span className="password-field"><input type={showPassword ? 'text' : 'password'} name="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /><button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{showPassword && <path d="m4 4 16 16" />}</svg></button></span></label>
    {error && <p className="notice" role="alert">{error}</p>}<button className="button" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
  </form></main>;
}
