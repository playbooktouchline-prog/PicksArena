import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
let failFeedState = false;
let beforeUpdate: (() => void) | null = null;

/** Just enough of the Supabase query builder for the slate. */
function from(table: string) {
  let rows = tables[table];
  let patch: Row | null = null;
  const run = () => {
    if (table === 'feed_state' && failFeedState) return { data: null, error: { message: 'feed_state unavailable' } };
    if (patch) rows.forEach((r) => Object.assign(r, patch));
    return { data: rows, error: null };
  };
  const q = {
    select: () => q,
    order: () => q,
    gte: () => q,
    gt: (k: string, v: string) => ((rows = rows.filter((r) => String(r[k]) > v)), q),
    in: (k: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[k]))), q),
    eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), q),
    update: (p: Row) => {
      beforeUpdate?.();
      patch = p;
      return q;
    },
    insert: async (r: Row) => {
      tables[table].push({ ...r });
      return { error: null };
    },
    maybeSingle: async () => {
      const r = run();
      return { data: r.data?.[0] ?? null, error: r.error };
    },
    then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
  };
  return q;
}
vi.mock('./supabase.js', () => ({ db: () => ({ from }) }));

import { applySlateAction, loadSlate } from './slate';

const projection = (id: string, team: string, name: string) => ({
  id, game_id: 'g1', player_name: name, team, position: 'PG', jersey: null, stat_type: 'Points', line: 20.5, special: true, note: null,
  tier: 'standard', payout_factor: 1, status: 'open', result: null, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
});
const create = (title: string) =>
  applySlateAction({ action: 'createLineup', lineup: { title, legs: [{ pickId: 'p1', direction: 'more' }, { pickId: 'p2', direction: 'less' }] } });

beforeEach(() => {
  failFeedState = false;
  beforeUpdate = null;
  tables.games = [{ id: 'g1', sport: 'NBA', home_team: 'AAA', away_team: 'BBB', starts_at: new Date(Date.now() + 3600_000).toISOString(), status: 'scheduled', updated_at: '2026-01-01T00:00:00.000Z' }];
  tables.projections = [projection('p1', 'AAA', 'Player One'), projection('p2', 'BBB', 'Player Two')];
  tables.feed_state = [{ key: 'thesportsdb', last_run: '2026-01-01T00:00:00.000Z', last_result: { imported: 3 } }];
});

describe('house lineups in Supabase', () => {
  it('saves, updates and deletes without touching the game feed row', async () => {
    await create('First');
    await create('Second');
    let d = await loadSlate('public');
    expect(d.lineups!.map((l) => l.title)).toEqual(['Second', 'First']);
    const before = d.version;
    const id = d.lineups![0].id;
    await applySlateAction({ action: 'updateLineup', id, patch: { active: false } });
    d = await loadSlate('public');
    expect(d.lineups!.map((l) => l.title)).toEqual(['First']);
    expect(d.version).toBeGreaterThanOrEqual(before);
    expect((await loadSlate('operator')).lineups).toHaveLength(2);
    await applySlateAction({ action: 'deleteLineup', id });
    expect((await loadSlate('operator')).lineups).toHaveLength(1);
    expect(tables.feed_state[0].last_result).toEqual({ imported: 3 });
  });

  it('hides a lineup from players when a pick is pulled', async () => {
    await create('First');
    tables.projections[1].status = 'pulled';
    expect((await loadSlate('public')).lineups).toEqual([]);
    expect((await loadSlate('operator')).lineups).toHaveLength(1);
  });

  it('refuses to overwrite another operator’s save', async () => {
    await create('First');
    beforeUpdate = () => (tables.feed_state[1].last_run = '2030-01-01T00:00:00.000Z');
    await expect(create('Second')).rejects.toThrow(/Someone else/);
  });

  it('still loads the board if lineups can’t be read, and never saves over them', async () => {
    failFeedState = true;
    expect((await loadSlate('public')).picks).toHaveLength(2);
    await expect(create('First')).rejects.toThrow(/unavailable/);
  });
});
