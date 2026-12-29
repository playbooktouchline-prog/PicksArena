import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';

const EVERY = 2800;
/** After someone taps a card, leave it in front for a while. */
const HOLD = 8000;

interface Card {
  id: string;
  /** The owner's card design. Only its top picture shows; the words below are real text so they stay true and sharp. */
  art: string;
  to: string;
  label: string;
  match?: [string, string];
  title: string;
  big?: boolean;
  sub: string;
  foot: ReactNode;
}

const CARDS: Card[] = [
  {
    id: 'jersey',
    art: '/home/card-jersey.webp',
    to: '/board?sport=NFL',
    label: 'Example pick: Ja’Marr Chase, 92.5 receiving yards. See football picks',
    match: ['CIN vs BAL', 'Example'],
    title: '92.5',
    big: true,
    sub: 'Receiving Yards',
    foot: (
      <>
        <span>
          <Icon name="down" size={16} strokeWidth={2.5} /> Less
        </span>
        <span>
          <Icon name="up" size={16} strokeWidth={2.5} /> More
        </span>
      </>
    ),
  },
  {
    id: 'helmets',
    art: '/home/card-helmets.webp',
    to: '/board?sport=NFL',
    label: 'Football picks: yards, catches and touchdowns',
    match: ['SEA vs NE', 'Example'],
    title: 'Football Picks',
    sub: 'Yards, catches, touchdowns',
    foot: <span>Pick Now</span>,
  },
  {
    id: 'record',
    art: '/home/card-record.webp',
    to: '/board',
    label: 'Tonight’s hits: the full board',
    title: 'Tonight’s Hits',
    sub: 'Every pick on the board',
    foot: <span>Pick Now</span>,
  },
];

/** Homepage hero: a deck of cards that shuffles itself, front card to the back. */
export function HeroDeck() {
  const n = CARDS.length;
  const [front, setFront] = useState(0);
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const hover = useRef(false);
  const holdUntil = useRef(0);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      if (!hover.current && !document.hidden && Date.now() > holdUntil.current) setFront((f) => f + 1);
    }, EVERY);
    return () => clearInterval(t);
  }, [playing]);

  const hold = () => (holdUntil.current = Date.now() + HOLD);
  return (
    <div
      className="x-hero-cards"
      role="group"
      aria-label="Featured cards"
      onPointerEnter={(e) => (hover.current = e.pointerType === 'mouse')}
      onPointerLeave={() => (hover.current = false)}
    >
      <div className="dk" onClick={hold} onFocus={hold}>
        {CARDS.map((c, i) => {
          const at = (((i - front) % n) + n) % n;
          return (
            <div key={c.id} className="dk-slot" data-slot={['front', 'right', 'left'][at]} aria-hidden={at !== 0} onClick={at === 0 ? undefined : () => setFront(i)}>
              <Link to={c.to} className="dk-card" aria-label={c.label} {...(at === 0 ? {} : { inert: '' })}>
                <span className="dk-art" style={{ backgroundImage: `url(${c.art})` }} />
                {c.match && (
                  <span className="dk-match">
                    <span>{c.match[0]}</span>
                    <span>{c.match[1]}</span>
                  </span>
                )}
                <span className="dk-text">
                  <b className={c.big ? 'big' : ''}>{c.title}</b>
                  <span>{c.sub}</span>
                </span>
                <span className="dk-foot">{c.foot}</span>
              </Link>
            </div>
          );
        })}
      </div>
      <div className="dk-ctl">
        <button type="button" aria-label={playing ? 'Pause the cards' : 'Play the cards'} onClick={() => setPlaying(!playing)}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
            <path d={playing ? 'M3 2h4v12H3zM9 2h4v12H9z' : 'M4 2l10 6-10 6z'} />
          </svg>
        </button>
        <button type="button" onClick={() => setFront((f) => f + 1)}>
          Shuffle
        </button>
      </div>
    </div>
  );
}