import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store';
import { openLineups, type OpenLineup } from '../lib/adminBoard';
import { entryMultiplier } from '../lib/payouts';
import { gameTime, money } from '../lib/format';
import { haptic } from '../lib/device';
import { askConfirm } from './NativeDialog';
import { Icon } from './Icon';

/** Ready-made lineups built by the house. One tap puts every pick on the ticket. */
export function HouseLineups() {
  const { adminData, byId, now } = useStore();
  const lineups = useMemo(() => openLineups(adminData, byId, now), [adminData, byId, now]);
  if (lineups.length === 0) return null;
  return (
    <section className="hl" aria-labelledby="hl-title">
      <header>
        <h2 id="hl-title">House lineups</h2>
        <p>Ready-made by the house. Add one, then set your entry.</p>
      </header>
      <div className="hl-list">
        {lineups.map((l) => (
          <LineupCard key={l.id} lineup={l} />
        ))}
      </div>
    </section>
  );
}

function LineupCard({ lineup }: { lineup: OpenLineup }) {
  const { picks, setPicks, amount, now } = useStore();
  const mult = entryMultiplier(lineup.legs.map((l) => l.projection));
  const added =
    picks.length === lineup.legs.length && lineup.legs.every((l) => picks.some((p) => p.projectionId === l.projection.id && p.direction === l.direction));

  const add = async () => {
    if (
      picks.length > 0 &&
      !(await askConfirm({ title: 'Replace your ticket?', message: `You already have ${picks.length} pick${picks.length === 1 ? '' : 's'} on it. This lineup takes their place.`, confirmLabel: 'Replace', cancelLabel: 'Keep mine' }))
    )
      return;
    haptic(10);
    setPicks(lineup.legs.map((l) => ({ projectionId: l.projection.id, direction: l.direction })));
  };

  return (
    <article className={`hl-card ${added ? 'on' : ''}`}>
      <div className="hl-head">
        <div>
          <h3>{lineup.title}</h3>
          <span>
            {lineup.legs.length} picks, first game {gameTime(Math.min(...lineup.legs.map((l) => l.projection.game.startsAt)), now)}
          </span>
        </div>
        <b>{mult}×</b>
      </div>
      {lineup.note && <p className="hl-note">{lineup.note}</p>}
      <ul>
        {lineup.legs.map(({ projection: p, direction }) => (
          <li key={p.id}>
            <span className="hl-who">
              <strong>{p.player.name}</strong>
              <small>
                {p.player.team.abbr} vs {p.opponent.abbr}
                {p.tier === 'venom' ? ` · Venom ×${p.payoutFactor}` : p.tier === 'shield' ? ` · Shield ×${p.payoutFactor}` : ''}
              </small>
            </span>
            <span className="hl-call">
              <strong>
                <Icon name={direction === 'more' ? 'up' : 'down'} size={13} strokeWidth={3} /> {direction === 'more' ? 'More' : 'Less'} {p.line}
              </strong>
              <small>{p.statType}</small>
            </span>
          </li>
        ))}
      </ul>
      {added ? (
        <Link to="/board" className="cta">
          <span>On your ticket. Finish it</span>
          <Icon name="arrow" size={18} />
        </Link>
      ) : (
        <button type="button" className="cta" onClick={add}>
          <span>Add all {lineup.legs.length} picks</span>
          <Icon name="plus" size={18} strokeWidth={2.5} />
        </button>
      )}
      <p className="hl-pay">
        {money(amount)} pays {money(Math.round(amount * mult * 100) / 100)} if every pick hits
      </p>
    </article>
  );
}
