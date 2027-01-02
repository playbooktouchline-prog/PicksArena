import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store';
import { eligibleStates, listCountries, saveProfile, supabase } from '../lib/supabase';
import { haptic } from '../lib/device';
import { Icon } from './Icon';
import { PasswordInput } from './PasswordInput';

const STATES: [string, string][] = [
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'], ['CO', 'Colorado'],
  ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'], ['FL', 'Florida'], ['GA', 'Georgia'],
  ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'], ['IA', 'Iowa'], ['KS', 'Kansas'],
  ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'],
  ['MI', 'Michigan'], ['MN', 'Minnesota'], ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'],
  ['NE', 'Nebraska'], ['NV', 'Nevada'], ['NH', 'New Hampshire'], ['NJ', 'New Jersey'], ['NM', 'New Mexico'],
  ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'], ['OH', 'Ohio'], ['OK', 'Oklahoma'],
  ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'], ['SC', 'South Carolina'], ['SD', 'South Dakota'],
  ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'],
  ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'],
];

/** Your published terms. Until this is set, players agree to the game rules page instead. */
const TERMS_URL = import.meta.env.VITE_TERMS_URL as string | undefined;

type Step = 'account' | 'details' | 'place';
type CountryRow = { code: string; name: string; enabled: boolean; min_age: number };

const TITLES: Record<Step, [string, string]> = {
  account: ['Create your account', 'Start with the email and password you’ll sign in with.'],
  details: ['About you', 'Use your legal name. It has to match your ID when you withdraw.'],
  place: ['Where you live', 'This decides where and when you can play.'],
};

function maxDob(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 18);
  return d.toISOString().slice(0, 10);
}

/** Best guess at the player's country from the browser (e.g. en-GB → GB); they can change it. */
function guessCountry(): string {
  const m = /-([A-Z]{2})\b/.exec(navigator.language || '');
  return m ? m[1] : 'US';
}

/**
 * Step-by-step sign-up: account → details → place → welcome.
 * Someone who is already signed in but never finished (e.g. after confirming their email) skips the first step.
 */
export function SignUp({ next, onStart, onSignIn, onConfirmEmail }: {
  next: string;
  /** Called when the account is being created, so the page keeps showing this through to the welcome screen. */
  onStart: () => void;
  onSignIn: () => void;
  onConfirmEmail: (email: string) => void;
}) {
  const { session, profile, refreshAccount, signOut } = useStore();
  const [chosen, setStep] = useState<Step>('account');
  const [done, setDone] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [dob, setDob] = useState('');
  const [state, setState] = useState('');
  const [country, setCountry] = useState(guessCountry);
  const [agreed, setAgreed] = useState(false);
  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [eligible, setEligible] = useState<{ state: string; name: string; min_age: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const steps: Step[] = session ? ['details', 'place'] : ['account', 'details', 'place'];
  const step: Step = session && chosen === 'account' ? 'details' : chosen;
  const index = steps.indexOf(step);

  useEffect(() => {
    listCountries()
      .then((c) => {
        setCountries(c);
        setCountry((cur) => (c.length && !c.some((x) => x.code === cur) ? 'US' : cur));
      })
      .catch(() => setCountries([]));
    eligibleStates().then(setEligible).catch(() => setEligible([]));
  }, []);

  // Back after confirming their email: refill what they entered (kept in their auth metadata).
  const userId = session?.userId;
  const finished = !!profile?.dob;
  useEffect(() => {
    if (!userId || finished) return;
    supabase?.auth.getUser().then(({ data }) => {
      const m = data.user?.user_metadata ?? {};
      const text = (v: unknown) => (typeof v === 'string' ? v : '');
      setFirst((v) => v || text(m.first_name));
      setLast((v) => v || text(m.last_name));
      setDob((v) => v || text(m.dob));
      setState((v) => v || text(m.state));
      if (text(m.country)) setCountry(text(m.country));
      if (text(m.first_name) && text(m.last_name) && text(m.dob)) setStep('place');
    });
  }, [userId, finished]);

  // Tell screen readers and keyboard users about each new step.
  const shown = useRef<string | null>(null);
  useEffect(() => {
    const now = done ? 'done' : step;
    if (shown.current && shown.current !== now) heading.current?.focus();
    shown.current = now;
  }, [step, done]);

  const go = (s: Step) => {
    setError(null);
    setStep(s);
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    onStart();
    const home = country === 'US' ? state : null;
    const details = { first_name: first.trim(), last_name: last.trim(), dob, state: home, country };
    try {
      if (!session) {
        if (!supabase) return;
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: details, emailRedirectTo: `${location.origin}/login?next=${encodeURIComponent(next)}` },
        });
        if (error) {
          setStep('account');
          throw new Error(/already registered/i.test(error.message) ? 'That email already has an account. Sign in instead.' : error.message);
        }
        if (!data.session) {
          onConfirmEmail(email);
          return;
        }
      }
      await saveProfile({ ...details, terms: agreed });
      setDone(true);
      await refreshAccount();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'details' && (!first.trim() || !last.trim())) return setError('Enter your first and last name.');
    if (index < steps.length - 1) return go(steps[index + 1]);
    create();
  };

  if (done) return <Welcome name={first.trim()} next={next} heading={heading} />;

  const places = [
    ...eligible.map((e) => `${e.name} (${e.min_age}+)`),
    ...countries.filter((c) => c.enabled && c.code !== 'US').map((c) => `${c.name} (${c.min_age}+)`),
  ];
  const [title, sub] = TITLES[step];

  return (
    <div className="page narrow auth">
      <header className="page-head">
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        <p className="page-sub">{sub}</p>
      </header>
      <div className="su-progress" role="progressbar" aria-label="Sign-up progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={index + 1} aria-valuetext={`Step ${index + 1} of ${steps.length}`}>
        {steps.map((s, i) => (
          <i key={s} className={i <= index ? 'on' : ''} />
        ))}
        <span aria-hidden>Step {index + 1} of {steps.length}</span>
      </div>

      <form className="adm-card adm-login" onSubmit={submit}>
        {step === 'account' && (
          <>
            <label className="field">
              <span>Email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </label>
            <label className="field">
              <span>Password <small>(at least 8 characters)</small></span>
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
            </label>
          </>
        )}

        {step === 'details' && (
          <>
            <label className="field">
              <span>Legal first name</span>
              <input value={first} onChange={(e) => setFirst(e.target.value)} required maxLength={60} autoComplete="given-name" />
            </label>
            <label className="field">
              <span>Legal last name</span>
              <input value={last} onChange={(e) => setLast(e.target.value)} required maxLength={60} autoComplete="family-name" />
            </label>
            <label className="field">
              <span>Date of birth</span>
              <input type="date" value={dob} max={maxDob()} onChange={(e) => setDob(e.target.value)} required autoComplete="bday" />
            </label>
            <p className="fine left">You can’t change your date of birth later.</p>
          </>
        )}

        {step === 'place' && (
          <>
            <label className="field">
              <span>Country you live in</span>
              <select value={country} onChange={(e) => setCountry(e.target.value)} required autoComplete="country">
                {(countries.length ? countries : [{ code: 'US', name: 'United States' }]).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {country === 'US' && (
              <label className="field">
                <span>State you live in</span>
                <select value={state} onChange={(e) => setState(e.target.value)} required autoComplete="address-level1">
                  <option value="" disabled>
                    Choose your state…
                  </option>
                  {STATES.map(([c, n]) => (
                    <option key={c} value={c}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="su-agree">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} required />
              <span>
                I’m at least 18 and old enough to play where I live, my details are true, and I agree to the{' '}
                {TERMS_URL ? (
                  <a href={TERMS_URL} target="_blank" rel="noreferrer">Terms</a>
                ) : (
                  <a href="/how-to-play" target="_blank" rel="noreferrer">game rules</a>
                )}
                . Our <a href="/privacy-policy" target="_blank" rel="noreferrer">Privacy Policy</a> explains how we use your details.
              </span>
            </label>
            <p className="fine left">
              {places.length
                ? `Real-money play is open in ${places.join(', ')}, and only while you’re there.`
                : 'Real-money play isn’t open anywhere yet. You’ll be able to play once it opens where you are.'}
            </p>
          </>
        )}

        {error && <p className="ticket-error" role="alert">{error}</p>}
        <button type="submit" className="cta" disabled={busy}>
          <span>{busy ? 'Creating your account…' : index < steps.length - 1 ? 'Continue' : session ? 'Finish' : 'Create account'}</span>
          <Icon name="arrow" size={18} />
        </button>
        {index > 0 && (
          <button type="button" className="text-btn" disabled={busy} onClick={() => go(steps[index - 1])}>
            Back
          </button>
        )}
        {index === 0 &&
          (session ? (
            <button type="button" className="text-btn" onClick={signOut}>
              Sign out
            </button>
          ) : (
            <button type="button" className="text-btn" onClick={onSignIn}>
              Already have an account? Sign in
            </button>
          ))}
      </form>
    </div>
  );
}

/** Last screen: one practice call, then on to the board. */
function Welcome({ name, next, heading }: { name: string; next: string; heading: React.RefObject<HTMLHeadingElement> }) {
  const [call, setCall] = useState<'more' | 'less' | null>(null);
  const pick = (c: 'more' | 'less') => {
    haptic(8);
    setCall(c);
  };
  return (
    <div className="page narrow auth su-welcome">
      <header className="page-head">
        <h1 ref={heading} tabIndex={-1}>Welcome{name ? `, ${name}` : ''}</h1>
        <p className="page-sub">Your account is ready. Try a practice call.</p>
      </header>
      <section className="adm-card adm-login">
        <p className="eyebrow">Practice, not a real line</p>
        <div className="su-line">
          <strong>24.5</strong>
          <span>Points by a sample player</span>
        </div>
        <div className="su-calls" role="group" aria-label="Practice call">
          <button type="button" className={call === 'less' ? 'on' : ''} aria-pressed={call === 'less'} onClick={() => pick('less')}>
            <Icon name="down" size={14} strokeWidth={3} /> Less
          </button>
          <button type="button" className={call === 'more' ? 'on' : ''} aria-pressed={call === 'more'} onClick={() => pick('more')}>
            <Icon name="up" size={14} strokeWidth={3} /> More
          </button>
        </div>
        <p className="su-hint" aria-live="polite">
          {call === 'more' ? 'You’d be right if they score 25 or more.' : call === 'less' ? 'You’d be right if they score 24 or fewer.' : 'Will they score more or less than 24.5?'}
        </p>
        <ul className="su-points">
          <li>Pick 2 to 6 players. They can be on the same team.</li>
          <li>Get every call right to win.</li>
          <li>You can set deposit limits or take a break at any time in Account.</li>
        </ul>
        <Link to={next} replace className="cta">
          <span>{next === '/board' ? 'Make your first pick' : 'Continue'}</span>
          <Icon name="arrow" size={18} />
        </Link>
      </section>
    </div>
  );
}
