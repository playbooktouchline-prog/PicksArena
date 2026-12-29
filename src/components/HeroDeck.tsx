import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useStore } from '../store';
import { PLAY_SPORTS } from '../lib/supabase';
import { generateBoard } from '../data/generate';
import { entryMultiplier, isTiered } from '../lib/payouts';
import { countdown, gameTime } from '../lib/format';
import { haptic } from '../lib/device';
import type { Direction, Projection } from '../types';
import { AthleteArt } from './Art';
import { Icon } from './Icon';

const SIZE = 6;
const EVERY = 2800;
/** After someone taps a card, leave it in front for a while. */
const HOLD = 8000;

/** What a 2-pick Power Play pays when this line is one of them and the other is a standard line. */
const rate = (p: Projection) => entryMultiplier([p, { ...p, tier: 'standard', payoutFactor: 1 }]);

/** Up to n lines from different players and teams, taking sports in turn, with a Venom and a Shield line when there are some. */
function deal(lines: Projection[], n: number): Projection[] {
  const out: Projection[] = [];
  const add = (p?: Projection) => p && out.push(p);
  const free = (p: Projection) => !out.some((x) => x.player.id === p.player.id || x.player.team.abbr === p.player.team.abbr);
  const sports = [...new Set(lines.map((p) => p.player.sport))];
  for (let i = 0, misses = 0; out.length < n && misses < sports.length; i++) {
    const inSport = lines.filter((p) => p.player.sport === sports[i % sports.length] && free(p));
    const want = out.length === 1 ? 'venom' : out.length === 4 ? 'shield' : undefined;
    const next = inSport.find((p) => (want ? p.tier === want : !isTiered(p) && p.special)) ?? inSport.find((p) => !isTiered(p));
    misses = next ? 0 : misses + 1;
    add(next);
  }
  return out;
}

function DeckCard({ p, i, front, example }: { p: Projection; i: number; front: boolean; example: boolean }) {
  const { picks, togglePick, now } = useStore();
  const chosen = picks.find((x) => x.projectionId === p.id)?.direction;
  const tiered = isTiered(p);
  const call = (d: Direction) => {
    haptic(10);
    togglePick(p.id, d);
  };
  const calls: Direction[] = tiered ? ['more'] : ['less', 'more'];
  return (
    <article className={`dk-card ${tiered ? p.tier : ''}`} style={{ '--team': p.player.team.color } as CSSProperties} {...(front ? {} : { inert: '' })}>
      <div className="dk-art">
        <AthleteArt sport={p.player.sport} number={p.player.number} variant={Math.floor(i / 2)} />
      </div>
      <span className="dk-rate">
        <b>{rate(p)}×</b>
        <small>2-pick pays</small>
      </span>
      <div className="dk-body">
        <span className="dk-meta">
          <span>
            {p.player.team.abbr} · {p.player.position}
          </span>
          <span>{example ? 'Example' : countdown(p.game.startsAt, now) ?? gameTime(p.game.startsAt, now)}</span>
        </span>
        <strong>{p.player.name}</strong>
        <span className="dk-line">
          <b>{p.line}</b> {p.statType}
          {tiered && <em>{p.tier === 'venom' ? 'Venom' : 'Shield'}</em>}
        </span>
        <div className="dk-calls">
          {calls.map((d) => {
            const label = (
              <>
                <Icon name={d === 'more' ? 'up' : 'down'} size={16} strokeWidth={2.5} /> {d === 'more' ? 'More' : 'Less'}
              </>
            );
            return example ? (
              <span key={d}>{label}</span>
            ) : (
              <button key={d} type="button" className={chosen === d ? 'on' : ''} aria-pressed={chosen === d} disabled={p.game.startsAt <= now} onClick={() => call(d)}>
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </article>
  );
}

/**
 * Homepage hero: a deck of player cards that shuffles itself, front card to the back.
 * Uses open lines from the board. With fewer than three, it shows invented players marked "Example".
 */
export function HeroDeck({ lines }: { lines: Projection[] }) {
  const { realMoney, boardLoaded } = useStore();
  const live = useMemo(() => deal(lines, SIZE), [lines]);
  const samples = useMemo(() => deal(generateBoard('hero-deck').filter((p) => PLAY_SPORTS.some((s) => s.id === p.player.sport)), SIZE), []);
  const example = live.length < 3;
  const cards = example ? samples : live;
  const n = cards.length;

  const [front, setFront] = useState(0);
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const hover = useRef(false);
  const holdUntil = useRef(0);

  useEffect(() => {
    if (!playing || n < 2) return;
    const t = setInterval(() => {
      if (!hover.current && !document.hidden && Date.now() > holdUntil.current) setFront((f) => f + 1);
    }, EVERY);
    return () => clearInterval(t);
  }, [playing, n]);

  // Hold the space rather than flash examples before the live lines arrive.
  if (realMoney && !boardLoaded) return <div className="x-hero-cards" />;

  return (
    <div
      className="x-hero-cards"
      role="group"
      aria-label={example ? 'Example player picks' : 'Tonight’s player picks'}
      onPointerEnter={(e) => (hover.current = e.pointerType === 'mouse')}
      onPointerLeave={() => (hover.current = false)}
    >
      <div className="dk" onClick={() => (holdUntil.current = Date.now() + HOLD)} onFocus={() => (holdUntil.current = Date.now() + HOLD)}>
        {cards.map((p, i) => {
          const at = (((i - front) % n) + n) % n;
          const slot = at === 0 ? 'front' : at === 1 ? 'right' : at === n - 1 ? 'left' : 'back';
          return (
            <div key={p.id} className="dk-slot" data-slot={slot} aria-hidden={at !== 0} onClick={at === 0 ? undefined : () => setFront(i)}>
              <DeckCard p={p} i={i} front={at === 0} example={example} />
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
