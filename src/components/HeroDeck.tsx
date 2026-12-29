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

const LESS_MORE = (
  <>
    <span>
      <Icon name="down" size={16} strokeWidth={2.5} /> Less
    </span>
    <span>
      <Icon name="up" size={16} strokeWidth={2.5} /> More
    </span>
  </>
);

/** A sample player card. Always marked Example: the numbers are not live lines. */
const player = (id: string, name: string, sport: 'NFL' | 'NBA', match: string, line: string, stat: string): Card => ({
  id,
  art: `/home/card-${id}.webp`,
  to: `/board?sport=${sport}`,
  label: `Example pick: ${name}, ${line} ${stat.toLowerCase()}. See ${sport === 'NFL' ? 'football' : 'basketball'} picks`,
  match: [match, 'Example'],
  title: line,
  big: true,
  sub: stat,
  foot: LESS_MORE,
});

const CARDS: Card[] = [
  player('jersey', 'Ja’Marr Chase', 'NFL', 'CIN vs BAL', '92.5', 'Receiving Yards'),
  player('edwards', 'Anthony Edwards', 'NBA', 'MIN vs DEN', '29.5', 'Points'),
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
  player('doncic', 'Luka Dončić', 'NBA', 'LAL vs DAL', '28.5', 'Points'),
  player('williams', 'Caleb Williams', 'NFL', 'CHI vs SF', '212.5', 'Passing Yards'),
  {
    id: 'hoops',
    art: '/home/card-hoops.webp',
    to: '/board?sport=NBA',
    label: 'Basketball picks: points, rebounds and assists',
    match: ['OKC vs NYK', 'Example'],
    title: 'Basketball Picks',
    sub: 'Points, rebounds, assists',
    foot: <span>Pick Now</span>,
  },
  {
    id: 'mccaffrey',
    art: '/home/card-mccaffrey.webp',
    to: '/how-to-play',
    label: 'How to play: pick 2 to 6 players and call More or Less',
    title: 'Pick 2 to 6 Players',
    sub: 'Call More or Less on each',
    foot: <span>How to Play</span>,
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

/** Where a card sits, counted from the front. The one before the front was just thrown to the back. */
const slot = (at: number, n: number) => (at === 0 ? 'front' : at === 1 ? 'right' : at === n - 1 ? 'left' : 'back');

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
            <div key={c.id} className="dk-slot" data-slot={slot(at, n)} aria-hidden={at !== 0} onClick={at === 0 ? undefined : () => setFront(i)}>
              <Link to={c.to} className="dk-card" aria-label={c.label} {...(at === 0 ? {} : { inert: '' })}>
                <span className="dk-art" style={at < 3 || at === n - 1 ? { backgroundImage: `url(${c.art})` } : undefined} />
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