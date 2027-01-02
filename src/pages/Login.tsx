import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../store';
import { supabase } from '../lib/supabase';
import { Icon } from '../components/Icon';
import { NewPassword } from '../components/NewPassword';
import { PasswordInput } from '../components/PasswordInput';
import { SignUp } from '../components/SignUp';

type Mode = 'signin' | 'signup' | 'reset';

export function Login() {
  const { session, profile, admin, accountLoaded, refreshAccount, signOut, realMoney } = useStore();
  const [params] = useSearchParams();
  const next = params.get('next')?.startsWith('/') ? params.get('next')! : admin ? '/admin' : '/board';
  const navigate = useNavigate();
  const { key } = useLocation();
  const wantsSignUp = params.get('mode') === 'signup';
  const [mode, setMode] = useState<Mode>(wantsSignUp ? 'signup' : 'signin');
  // True from "Create account" until the player leaves the welcome screen.
  const [signingUp, setSigningUp] = useState(false);
  // The header links can switch forms while this page is already open.
  useEffect(() => {
    setMode(wantsSignUp ? 'signup' : 'signin');
    setSigningUp(false);
  }, [wantsSignUp, key]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const justSignedIn = useRef(false);
  // After a successful sign-in, go where the person was heading. Players finish setup first; admins don't need it.
  useEffect(() => {
    if (justSignedIn.current && session && (profile?.dob || admin)) {
      justSignedIn.current = false;
      navigate(next, { replace: true });
    }
  }, [session, profile, admin, next, navigate]);

  if (!realMoney)
    return (
      <div className="page narrow auth">
        <header className="page-head">
          <h1>Sign in</h1>
        </header>
        <p className="muted">Accounts aren’t needed in the demo. Your picks and play credits stay on this device.</p>
      </div>
    );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/login` });
        if (error) throw error;
        setInfo('If that email has an account, a reset link is on its way.');
        return;
      }
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'That email and password don’t match.' : error.message);
      justSignedIn.current = true;
      await refreshAccount();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!accountLoaded || (session && busy))
    return (
      <div className="page narrow auth">
        <p className="muted">Loading your account…</p>
      </div>
    );

  if (session && params.get('mode') === 'password') return <NewPassword email={session.email ?? ''} onDone={() => navigate(next, { replace: true })} />;

  // New player, or signed in without finishing sign-up (e.g. after confirming email).
  if (signingUp || (session ? !profile?.dob && !admin : mode === 'signup'))
    return (
      <SignUp
        next={next}
        onStart={() => {
          justSignedIn.current = false; // finishing sign-up ends on the welcome screen, not the redirect
          setSigningUp(true);
        }}
        onSignIn={() => {
          setError(null);
          setInfo(null);
          setMode('signin');
          setSigningUp(false);
        }}
        onConfirmEmail={(to) => {
          setSigningUp(false);
          setEmail(to);
          setError(null);
          setInfo(`We sent a confirmation link to ${to}. Open it to finish setting up.`);
          setMode('signin');
        }}
      />
    );

  if (session)
    return (
      <div className="page narrow auth">
        <header className="page-head">
          <h1>You’re signed in</h1>
        </header>
        <div className="adm-card adm-login">
          <p>
            Signed in as <strong>{session.email}</strong>.
          </p>
          <Link to={next} className="cta">
            <span>Continue</span>
            <Icon name="arrow" size={18} />
          </Link>
          <button type="button" className="text-btn" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>
    );

  return (
    <div className="page narrow auth">
      <header className="page-head">
        <h1>{mode === 'reset' ? 'Reset your password' : 'Sign in'}</h1>
      </header>
      <form className="adm-card adm-login" onSubmit={submit}>
        <label className="field">
          <span>Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        {mode === 'signin' && (
          <label className="field">
            <span>Password</span>
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          </label>
        )}
        {!info && !error && /^(expired|password)$/.test(params.get('mode') ?? '') && (
          <p className="adm-banner">That email link has expired or was already used. Use “Forgot your password?” to get a new one.</p>
        )}
        {info && <p className="adm-banner">{info}</p>}
        {error && <p className="ticket-error" role="alert">{error}</p>}
        <button type="submit" className="cta" disabled={busy}>
          <span>{busy ? 'Working…' : mode === 'reset' ? 'Send reset link' : 'Sign in'}</span>
          <Icon name="arrow" size={18} />
        </button>
        {mode === 'signin' ? (
          <>
            <button type="button" className="text-btn" onClick={() => setMode('reset')}>
              Forgot your password?
            </button>
            <button type="button" className="text-btn" onClick={() => setMode('signup')}>
              New here? Create an account
            </button>
          </>
        ) : (
          <button type="button" className="text-btn" onClick={() => setMode('signin')}>
            Back to sign in
          </button>
        )}
      </form>
    </div>
  );
}
