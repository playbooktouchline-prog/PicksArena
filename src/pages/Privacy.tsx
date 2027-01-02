import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { openSupport } from '../components/SupportChat';

/**
 * What the site really collects and who really receives it. Keep it true: when a payment company, ID check,
 * analytics or any other outside service is connected or changed, update this page and UPDATED with it.
 */
const UPDATED = 'December 31, 2026';

const Support = ({ children }: { children: ReactNode }) => (
  <button type="button" className="pv-link" onClick={openSupport}>
    {children}
  </button>
);

const SECTIONS: { id: string; title: string; body: ReactNode }[] = [
  {
    id: 'introduction',
    title: 'Introduction',
    body: (
      <>
        <p>This policy explains what ClutchBoard collects about you, why we need it, who else sees it and what you can ask us to do with it. It covers this website and the ClutchBoard app you can install from it.</p>
        <p>ClutchBoard is only for adults. You must be at least 18, or older where the law says so. We don’t knowingly keep information about anyone younger, and we close accounts that turn out to belong to them.</p>
      </>
    ),
  },
  {
    id: 'collect',
    title: 'What we collect',
    body: (
      <>
        <h3>Account details</h3>
        <p>Your email address, password, legal first and last name, date of birth, and the country and state you live in. Your password is stored scrambled, so nobody at ClutchBoard can read it.</p>
        <h3>Location and connection</h3>
        <p>When you sign up, place an entry, deposit or withdraw, we record your internet (IP) address and the country and state it points to. We may also check whether you are using a VPN. We don’t ask for your phone’s GPS location.</p>
        <h3>Device</h3>
        <p>A random ID saved in your browser. We keep a scrambled copy to notice when several accounts use the same device. Our sign-in system also keeps your recent sessions, including the type of browser.</p>
        <h3>Identity check</h3>
        <p>Before a first withdrawal you may be asked to prove who you are with an ID and a selfie. Our verification partner handles those pictures. We keep only the result and a scrambled fingerprint of your details, which stops one person opening several accounts.</p>
        <h3>Payments and play</h3>
        <p>Your deposits, withdrawals, balance, entries and results. Card and bank details are typed on the payment company’s page. We receive only a short label, such as the last four digits, and a code that lets us pay you back.</p>
        <h3>Play limits and breaks</h3>
        <p>Any deposit, stake or loss limits you set, and any break or self-exclusion you start, so that we can enforce them.</p>
        <h3>Support messages</h3>
        <p>What you write to us in the support chat, any photos you send there, and our replies. You can write without an account.</p>
        <h3>Notifications</h3>
        <p>If you turn them on, the address your phone or browser gives us for sending alerts, and whether you want news about picks.</p>
        <h3>Testimonials</h3>
        <p>Your name, words, photo or video, only if you agreed to have them shown on our home page.</p>
      </>
    ),
  },
  {
    id: 'use',
    title: 'How we use it',
    body: (
      <ul>
        <li>To run your account, take your entries and pay your winnings.</li>
        <li>To check your age, identity and location, as real-money play requires.</li>
        <li>To prevent fraud, stolen payments and people using more than one account.</li>
        <li>To apply your limits, breaks and self-exclusion.</li>
        <li>To answer you when you contact support.</li>
        <li>To send emails about your account and the notifications you turned on.</li>
        <li>To keep the financial records the law asks for and settle disputes.</li>
      </ul>
    ),
  },
  {
    id: 'browser',
    title: 'Cookies and browser storage',
    body: (
      <>
        <p>We don’t use advertising or tracking cookies, and we don’t run analytics that follow you around the web.</p>
        <p>We do save a few things in your browser so the site works: your sign-in, the picks you haven’t placed yet, the random device ID, your key to a support chat, and when you last saw a pop-up. Clearing your browser’s site data removes them and signs you out.</p>
      </>
    ),
  },
  {
    id: 'access',
    title: 'Who at ClutchBoard can see it',
    body: <p>Only our administrators, and only to run the service: to confirm payments, review identity checks, answer support and look into problems. Changes they make in the dashboard are recorded in a log that can’t be edited.</p>,
  },
  {
    id: 'share',
    title: 'Who we share it with',
    body: (
      <>
        <p>We don’t sell your personal information, and we don’t share it for advertising. These companies receive only what they need to do their part:</p>
        <ul>
          <li>
            <b>Supabase</b> stores our database and handles sign-in.
          </li>
          <li>
            <b>Vercel</b> hosts the site and tells us the country and state of a connection.
          </li>
          <li>
            <b>Our payment company</b> takes deposits and sends withdrawals. You see its name when you pay.
          </li>
          <li>
            <b>Our identity check company</b> reviews your ID and selfie. You see its name when you start.
          </li>
          <li>
            <b>A VPN checking service</b> may receive your IP address, without your name.
          </li>
          <li>
            <b>Google, Apple, Mozilla or Microsoft</b> deliver notifications, depending on your phone or browser. The message is encrypted so they can’t read it.
          </li>
          <li>
            <b>TheSportsDB</b> supplies team badges. Your browser loads them from there, so it sees your IP address, but not who you are.
          </li>
        </ul>
        <p>We also give information to courts, regulators or the police when the law requires it. Some of these companies may store data outside the state or country you live in.</p>
      </>
    ),
  },
  {
    id: 'keep',
    title: 'How long we keep it',
    body: (
      <>
        <p>We keep your account information while your account is open. After you close it, we remove what we no longer need.</p>
        <p>Some records have to stay: payments, balances and entries, identity and location checks, the activity log, and self-exclusions. We keep those for as long as the law, fraud prevention or an open dispute requires.</p>
        <p>Turning notifications off, or signing out, removes that device’s notification address.</p>
      </>
    ),
  },
  {
    id: 'security',
    title: 'How we protect it',
    body: (
      <>
        <p>Everything between you and ClutchBoard travels over an encrypted connection. Players can only ever open their own records, and money can only move through checked steps on our server.</p>
        <p>No system is perfect. If a breach puts your information at risk, we will tell you and the authorities as the law requires. Use a password you don’t use anywhere else.</p>
      </>
    ),
  },
  {
    id: 'rights',
    title: 'Your choices and rights',
    body: (
      <>
        <p>
          Depending on where you live, you may have the right to do the following. Ask through <Support>support</Support> while signed in, so we know it’s you.
        </p>
        <ul>
          <li>Get a copy of the information we hold about you.</li>
          <li>Correct something that is wrong.</li>
          <li>Close your account and have your information deleted, except the records we must keep.</li>
          <li>Object to a use of your information, or ask us to limit it.</li>
          <li>Complain to your local privacy regulator.</li>
        </ul>
        <p>
          You can turn notifications on or off yourself in <Link to="/account">Account</Link>. We never treat you differently for using these rights.
        </p>
      </>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: <p>When we change this policy, we update the date at the top. If a change is important, we tell you in the app or by email before it applies.</p>,
  },
  {
    id: 'contact',
    title: 'Contact us',
    body: (
      <p>
        Questions about your privacy? <Support>Message support</Support> and we’ll reply in the chat.
      </p>
    ),
  },
];

export function Privacy() {
  return (
    <div className="page pv">
      <header className="pv-hero">
        <h1>Privacy Policy</h1>
        <nav aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span aria-hidden>/</span>
          <span aria-current="page">Privacy Policy</span>
        </nav>
        <p>Last updated {UPDATED}</p>
      </header>
      <div className="pv-body">
        <nav className="pv-toc" aria-label="On this page">
          <ol>
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`}>{s.title}</a>
              </li>
            ))}
          </ol>
        </nav>
        <article>
          {SECTIONS.map((s, i) => (
            <section key={s.id} id={s.id}>
              <h2>
                {i + 1}. {s.title}
              </h2>
              {s.body}
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
