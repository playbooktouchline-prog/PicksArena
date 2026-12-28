import { useState, type FormEvent } from 'react';
import { askConfirm } from '../../components/NativeDialog';
import { Icon } from '../../components/Icon';
import { adminProjectionId, adminProjections, openLineups } from '../../lib/adminBoard';
import { entryMultiplier } from '../../lib/payouts';
import { gameTime } from '../../lib/format';
import { MAX_LINEUPS, lineupError, type AdminAction, type AdminData, type LineupLeg } from '../../shared/admin';

/** Builds the ready-made lineups players see on the home page. */
export function LineupsTab({ data, now, run, busy, go }: { data: AdminData; now: number; run: (a: AdminAction) => Promise<boolean>; busy: boolean; go: (t: 'games' | 'picks') => void }) {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [legs, setLegs] = useState<LineupLeg[]>([]);
  const lineups = data.lineups ?? [];

  const byId = new Map(adminProjections(data).map((p) => [p.id, p]));
  const games = new Map(data.games.map((g) => [g.id, g]));
  const available = data.picks
    .filter((p) => byId.has(adminProjectionId(p.id)) && p.actual === undefined && games.get(p.gameId)!.startsAt > now)
    .sort((a, b) => games.get(a.gameId)!.startsAt - games.get(b.gameId)!.startsAt || a.playerName.localeCompare(b.playerName));
  // Drop choices that left the board while the form was open.
  const chosen = legs.filter((l) => available.some((p) => p.id === l.pickId));
  const problem = chosen.length ? lineupError({ title: title || 'Untitled', legs: chosen }, data, now) : null;
  const projections = chosen.map((l) => byId.get(adminProjectionId(l.pickId))!);
  const live = new Set(openLineups(data, byId, now).map((l) => l.id));

  const toggle = (leg: LineupLeg) =>
    setLegs(() => {
      const same = chosen.some((l) => l.pickId === leg.pickId && l.direction === leg.direction);
      const rest = chosen.filter((l) => l.pickId !== leg.pickId);
      return same ? rest : [...rest, leg];
    });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run({ action: 'createLineup', lineup: { title, note: note || undefined, legs: chosen } })) {
      setTitle('');
      setNote('');
      setLegs([]);
    }
  };

  return (
    <div className="adm-split">
      <form className="adm-card adm-form" onSubmit={submit}>
        <header className="adm-card-head">
          <h2>Build a lineup</h2>
        </header>
        {available.length < 2 ? (
          <>
            <p className="adm-empty">Post at least 2 picks on upcoming games first. Lineups are made from your picks.</p>
            <button type="button" className="ghost-sm" onClick={() => go('picks')}>
              Go to Picks
            </button>
          </>
        ) : (
          <>
            <label className="field">
              <span>Name</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} maxLength={40} placeholder="e.g. Sunday scorers" />
            </label>
            <label className="field">
              <span>
                Why you like it <small className="muted">(optional, shown to players)</small>
              </span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} rows={2} />
            </label>
            <div className="field" role="group" aria-labelledby="ln-picks">
              <span id="ln-picks">Picks: choose More or Less on 2 to 6</span>
              <ul className="ln-picks">
                {available.map((p) => {
                  const g = games.get(p.gameId)!;
                  const on = chosen.find((l) => l.pickId === p.id)?.direction;
                  const tiered = !!p.tier && p.tier !== 'standard';
                  return (
                    <li key={p.id} className={on ? 'on' : ''}>
                      <span className="ln-who">
                        <strong>{p.playerName}</strong>
                        <small>
                          {p.line} {p.statType}
                          {tiered ? ` · ${p.tier === 'venom' ? 'Venom' : 'Shield'} ×${p.payoutFactor}` : ''} · {g.away.abbr} @ {g.home.abbr}, {gameTime(g.startsAt, now)}
                        </small>
                      </span>
                      <span className="ln-calls">
                        {!tiered && (
                          <button type="button" className={on === 'less' ? 'on' : ''} aria-pressed={on === 'less'} aria-label={`${p.playerName} ${p.line} ${p.statType}, Less`} onClick={() => toggle({ pickId: p.id, direction: 'less' })}>
                            Less
                          </button>
                        )}
                        <button type="button" className={on === 'more' ? 'on' : ''} aria-pressed={on === 'more'} aria-label={`${p.playerName} ${p.line} ${p.statType}, More`} onClick={() => toggle({ pickId: p.id, direction: 'more' })}>
                          More
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
            {problem ? (
              <p className="field-hint bad">{problem}</p>
            ) : (
              chosen.length > 0 && (
                <p className="field-hint">
                  {chosen.length} picks, pays {entryMultiplier(projections)}× if every pick hits
                </p>
              )
            )}
            <button type="submit" className="cta" disabled={busy || !chosen.length || !!problem}>
              <span>Post to the home page</span>
              <Icon name="plus" size={18} strokeWidth={2.5} />
            </button>
          </>
        )}
      </form>

      <section className="adm-card">
        <header className="adm-card-head">
          <h2>House lineups</h2>
          <span className="muted">
            {lineups.length} of {MAX_LINEUPS}
          </span>
        </header>
        {lineups.length === 0 ? (
          <p className="adm-empty">No lineups yet.</p>
        ) : (
          <ul className="adm-rows">
            {lineups.map((l) => (
              <li key={l.id} className={`adm-row ${l.active ? '' : 'inactive'}`}>
                <div className="adm-row-main">
                  <strong>{l.title}</strong>
                  {l.legs.map((leg) => {
                    const p = data.picks.find((x) => x.id === leg.pickId);
                    return (
                      <span key={leg.pickId} className="small">
                        {p ? `${p.playerName}: ${leg.direction === 'more' ? 'More' : 'Less'} ${p.line} ${p.statType}` : 'Deleted pick'}
                      </span>
                    );
                  })}
                  <span className="muted small">{live.has(l.id) ? 'Showing on the home page' : !l.active ? 'Hidden by you' : 'Not showing: a pick has started, was hidden or was deleted'}</span>
                </div>
                <div className="adm-row-actions">
                  <button type="button" className="icon-btn" aria-label={l.active ? `Hide ${l.title}` : `Show ${l.title}`} aria-pressed={!l.active} disabled={busy} onClick={() => run({ action: 'updateLineup', id: l.id, patch: { active: !l.active } })}>
                    <Icon name={l.active ? 'eye' : 'eyeOff'} size={17} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label={`Delete ${l.title}`}
                    disabled={busy}
                    onClick={async () =>
                      (await askConfirm({ title: `Delete ${l.title}?`, message: 'It leaves the home page. The picks and any entries already placed stay.', confirmLabel: 'Delete', destructive: true })) && run({ action: 'deleteLineup', id: l.id })
                    }
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
