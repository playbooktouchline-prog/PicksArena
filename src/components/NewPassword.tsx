import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from './Icon';
import { PasswordInput } from './PasswordInput';

/** Where an invitation or "Forgot your password?" email link ends: the person is signed in and picks a password. */
export function NewPassword({ email, onDone }: { email: string; onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== again) return setError('The two passwords don’t match.');
    setBusy(true);
    setError(null);
    const { error } = await supabase!.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(error.message);
    onDone();
  };

  return (
    <div className="page narrow auth">
      <header className="page-head">
        <h1>Choose your password</h1>
        <p className="page-sub">You’ll sign in with {email} and this password.</p>
      </header>
      <form className="adm-card adm-login" onSubmit={submit}>
        <input type="email" value={email} autoComplete="username" readOnly hidden />
        <label className="field">
          <span>New password <small>(at least 8 characters)</small></span>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
        </label>
        <label className="field">
          <span>Type it again</span>
          <PasswordInput value={again} onChange={(e) => setAgain(e.target.value)} required minLength={8} autoComplete="new-password" />
        </label>
        {error && <p className="ticket-error" role="alert">{error}</p>}
        <button type="submit" className="cta" disabled={busy}>
          <span>{busy ? 'Saving…' : 'Save password'}</span>
          <Icon name="arrow" size={18} />
        </button>
      </form>
    </div>
  );
}
