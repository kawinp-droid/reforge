import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../src/core/game';
import { OLD_KEY, SAVE_KEY, SAVE_VERSION } from '../src/core/save';
import type { GameState } from '../src/core/types';
import { AUTH_KEY, createAccount, needsClient, type SyncEvent } from '../src/net/account';
import { createStore } from '../src/store';

const BASE = 'https://example.test/reforge/';

function memory() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

interface Row { data: unknown; updated_at: string }

/** The one table, shared by every device in a test. */
function cloudTable() {
  const rows = new Map<string, Row>();
  const table = {
    rows,
    writes: 0,
    failWrite: false,
    loseReply: false,
    failRead: false,
    /** runs between the read and the write of a push */
    beforeWrite: null as null | (() => void),
    put(id: string, data: unknown) {
      rows.set(id, { data: JSON.parse(JSON.stringify(data)), updated_at: `t${++table.writes}` });
    },
    get: (id: string) => rows.get(id)?.data as GameState,
  };
  return table;
}

type Table = ReturnType<typeof cloudTable>;

// one clock for all devices: real ones stamp milliseconds, which do not collide
let time = 1000;

function device(table: Table, o: { url?: string; owner?: string } = {}) {
  const storage = memory();
  const store = createStore({ storage, now: () => (time += 1), seed: () => 7 });
  let url = o.url ?? `${BASE}?login=1`;
  const dev = {
    storage,
    store,
    connects: 0,
    offline: false,
    events: [] as SyncEvent[],
    url: () => url,
    signedOut: 0,
    /** what a finished Google login leaves behind */
    signIn(id: string) {
      storage.setItem(AUTH_KEY, JSON.stringify({ refresh_token: 'r', user: { id, email: `${id}@example.test` } }));
    },
    play(patch: Partial<GameState> = {}) {
      store.act(s => ({ ...s, coins: s.coins + 1, ...patch }));
    },
    account: null as unknown as ReturnType<typeof createAccount>,
  };
  const session = () => JSON.parse(storage.getItem(AUTH_KEY) ?? 'null') as { user: { id: string } } | null;
  const client = {
    auth: {
      getSession: async () => (dev.offline ? { data: { session: null }, error: new Error('offline') } : { data: { session: session() }, error: null }),
      signInWithOAuth: vi.fn(async () => ({ error: null })),
      signOut: async () => {
        dev.signedOut++;
        return { error: dev.offline ? new Error('offline') : null };
      },
    },
    from(name: string) {
      expect(name).toBe('reforge_saves');
      return {
        select: () => ({
          eq: (_: string, id: string) => ({
            maybeSingle: async () => {
              if (table.failRead || dev.offline) return { data: null, error: new Error('offline') };
              const row = table.rows.get(id);
              return { data: row ? { ...row } : null, error: null };
            },
          }),
        }),
        insert: async (v: { id: string; data: unknown }) => {
          table.beforeWrite?.();
          if (table.failWrite) return { error: new Error('no') };
          if (table.rows.has(v.id)) return { error: new Error('duplicate') };
          table.put(v.id, v.data);
          return { error: table.loseReply ? new Error('lost') : null };
        },
        update: (v: { data: unknown }) => ({
          eq: (_: string, id: string) => ({
            eq: (__: string, at: string) => ({
              select: async () => {
                table.beforeWrite?.();
                if (table.failWrite) return { data: null, error: new Error('no') };
                if (table.rows.get(id)?.updated_at !== at) return { data: [], error: null };
                table.put(id, v.data);
                return table.loseReply ? { data: null, error: new Error('lost') } : { data: [{ id }], error: null };
              },
            }),
          }),
        }),
      };
    },
  };
  dev.account = createAccount({
    connect: async () => {
      dev.connects++;
      return client;
    },
    storage,
    getState: store.getState,
    replaceState: store.replaceState,
    startOver: store.startOver,
    onChange: store.onChange,
    url: () => url,
    cleanUrl: () => void (url = url.split(/[?#]/)[0]),
    now: () => (time += 1),
    seed: () => 99,
  });
  dev.account.subscribe(e => dev.events.push(e));
  return dev;
}

const save = (patch: Partial<GameState> = {}): GameState => ({ ...newGame(500, 3), introDone: true, ...patch });
const progress = { cleared: { meadow: 1 } };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('when the client is needed', () => {
  it('needs a stored session or a reply from Google', () => {
    expect(needsClient(false, BASE)).toBe(false);
    expect(needsClient(false, `${BASE}?login=1&debug=1`)).toBe(false);
    expect(needsClient(true, BASE)).toBe(true);
    expect(needsClient(false, `${BASE}?code=abc`)).toBe(true);
    expect(needsClient(false, `${BASE}#access_token=abc`)).toBe(true);
    expect(needsClient(false, `${BASE}?error=access_denied&error_code=x`)).toBe(true);
  });

  it('never loads it for a guest, however much they play', async () => {
    const d = device(cloudTable());
    d.account.watch();
    expect(await d.account.syncOnBoot()).toBe('none');
    for (let i = 0; i < 10; i++) {
      d.play();
      await vi.advanceTimersByTimeAsync(5000);
    }
    await d.account.flush();
    expect(await d.account.accountEmail()).toBeNull();
    await d.account.syncNow();
    expect(d.connects).toBe(0);
  });

  it('does nothing while login is switched off, and remembers ?login=1', async () => {
    const off = device(cloudTable(), { url: BASE });
    off.signIn('a');
    expect(off.account.loginEnabled()).toBe(false);
    expect(await off.account.syncOnBoot()).toBe('none');
    expect(off.connects).toBe(0);

    const on = device(cloudTable());
    expect(on.account.loginEnabled()).toBe(true);
    expect(on.storage.getItem('reforge.loginTest')).toBe('1');
  });
});

describe('pushing', () => {
  it('pushes 3 s after a change, and marks the device as in step', async () => {
    const t = cloudTable();
    const d = device(t);
    d.signIn('a');
    d.account.watch();
    d.play();
    await vi.advanceTimersByTimeAsync(2900);
    expect(t.writes).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    expect(t.get('a').coins).toBe(d.store.getState().coins);
    expect(d.store.getState().syncedAt).toBe(d.store.getState().savedAt);
  });

  it('pushes at once when the page is hidden', async () => {
    const t = cloudTable();
    const d = device(t);
    d.signIn('a');
    d.account.watch();
    d.play();
    await d.account.flush();
    expect(t.writes).toBe(1);
  });

  it('keeps syncedAt after a failed push and tries again on the next change', async () => {
    const t = cloudTable();
    const d = device(t);
    d.signIn('a');
    d.account.watch();
    t.failWrite = true;
    d.play();
    await vi.advanceTimersByTimeAsync(3100);
    expect(d.store.getState().syncedAt).toBeNull();
    t.failWrite = false;
    d.play();
    await vi.advanceTimersByTimeAsync(3100);
    expect(t.get('a').coins).toBe(d.store.getState().coins);
    expect(d.store.getState().syncedAt).toBe(d.store.getState().savedAt);
  });

  it('does not take its own lost reply for another device', async () => {
    const t = cloudTable();
    const d = device(t);
    d.signIn('a');
    d.play(progress);
    t.loseReply = true;
    await d.account.syncNow();
    t.loseReply = false;
    d.play();
    expect(await d.account.syncNow()).toBe('pushed');
  });

  it('does not ask because of a change made while uploading', async () => {
    const t = cloudTable();
    const d = device(t);
    d.signIn('a');
    d.play(progress);
    t.beforeWrite = () => {
      t.beforeWrite = null;
      d.play();
    };
    expect(await d.account.syncNow()).toBe('pushed');
    expect(await d.account.syncNow()).toBe('pushed');
    expect(t.get('a').coins).toBe(d.store.getState().coins);
  });

  it('does not overwrite a row that changed between the read and the write', async () => {
    const t = cloudTable();
    const d = device(t);
    d.signIn('a');
    d.play(progress);
    await d.account.syncNow();
    d.play();
    const other = save({ coins: 4242, savedAt: 9999 });
    t.beforeWrite = () => {
      t.beforeWrite = null;
      t.put('a', other);
    };
    expect(await d.account.syncNow()).toBe('none');
    expect(t.get('a').coins).toBe(4242);
    expect(await d.account.syncNow()).toMatchObject({ ask: { coins: 4242 } });
  });
});

describe('the cloud save', () => {
  it('is never written over when a newer game made it', async () => {
    const t = cloudTable();
    t.put('a', { ...save(), v: SAVE_VERSION + 1 });
    const d = device(t);
    d.signIn('a');
    d.account.watch();
    d.play(progress);
    expect(await d.account.syncOnBoot()).toBe('update');
    await vi.advanceTimersByTimeAsync(3100);
    expect(t.writes).toBe(1);
  });

  it('from before the fresh start is replaced by the new game, with the news once', async () => {
    const t = cloudTable();
    const old = { ...save(progress), v: 6, coins: 9000 };
    t.put('a', old);
    const d = device(t);
    d.signIn('a');
    expect(await d.account.syncOnBoot()).toBe('pushed');
    expect(d.events).not.toContain('cloud-bad');
    expect(d.store.getState()).toMatchObject({ restarted: true, coins: newGame(0, 1).coins });
    expect(t.get('a')).toMatchObject({ v: SAVE_VERSION, restarted: true });
    expect(JSON.parse(d.storage.getItem(OLD_KEY)!).coins).toBe(9000);
    // another phone gets the new game, not the old one
    const b = device(t);
    b.signIn('a');
    expect(await b.account.syncOnBoot()).toBe('pulled');
    expect(b.store.getState().coins).toBe(d.store.getState().coins);
  });

  it('from before the fresh start gives no second gift to a device that had its own', async () => {
    const t = cloudTable();
    const old = { ...save(progress), v: 6, coins: 9000 };
    t.put('a', old);
    const d = device(t);
    d.storage.setItem(SAVE_KEY, JSON.stringify(old));
    d.signIn('a');
    expect(d.store.getState().restarted).toBe(true);
    d.play({ restarted: false });
    expect(await d.account.syncOnBoot()).toBe('pushed');
    expect(d.store.getState().restarted).toBe(false);
    expect(t.get('a')).toMatchObject({ v: SAVE_VERSION, restarted: false });
  });

  it('is left alone when it cannot be read', async () => {
    const t = cloudTable();
    t.put('a', { v: SAVE_VERSION, coins: 'many' });
    const d = device(t);
    d.signIn('a');
    d.play(progress);
    expect(await d.account.syncNow()).toBe('none');
    expect(d.events).toContain('cloud-bad');
    expect(t.writes).toBe(1);
  });

  it('is cleaned like a local save before it is used', async () => {
    const t = cloudTable();
    t.put('a', { ...save({ coins: 77 }), hacked: true });
    const d = device(t);
    d.signIn('a');
    expect(await d.account.syncOnBoot()).toBe('pulled');
    expect(d.store.getState().coins).toBe(77);
    expect('hacked' in d.store.getState()).toBe(false);
  });

  it('that cannot be fetched changes nothing', async () => {
    const t = cloudTable();
    const d = device(t);
    d.signIn('a');
    d.play(progress);
    t.failRead = true;
    expect(await d.account.syncNow()).toBe('none');
    expect(t.writes).toBe(0);
  });
});

describe('two devices', () => {
  async function pair() {
    const t = cloudTable();
    const one = device(t);
    const two = device(t);
    one.signIn('a');
    two.signIn('a');
    one.play(progress);
    await one.account.syncNow();
    expect(await two.account.syncNow()).toBe('pulled');
    return { t, one, two };
  }

  it('takes the other device\'s save when this one has not changed', async () => {
    const { one, two } = await pair();
    two.play();
    await two.account.syncNow();
    expect(await one.account.syncNow()).toBe('pulled');
    expect(one.store.getState().coins).toBe(two.store.getState().coins);
  });

  it('asks when both changed, and writes nothing until answered', async () => {
    const { t, one, two } = await pair();
    two.play();
    await two.account.syncNow();
    one.play();
    one.play();
    const writes = t.writes;
    const answer = await one.account.syncNow();
    expect(answer).toMatchObject({ ask: { coins: two.store.getState().coins } });
    expect(one.account.pending()).toMatchObject({ empty: false, foreign: false });
    expect(t.writes).toBe(writes);
    await one.account.keepLocal();
    expect(t.get('a').coins).toBe(one.store.getState().coins);
    expect(one.account.pending()).toBeNull();
  });

  it('takes the cloud save when that is picked', async () => {
    const { t, one, two } = await pair();
    two.play();
    await two.account.syncNow();
    one.play();
    one.play();
    await one.account.syncNow();
    const writes = t.writes;
    one.account.keepCloud(one.account.pending()!.ask);
    expect(one.store.getState().coins).toBe(two.store.getState().coins);
    expect(await one.account.syncNow()).toBe('none');
    expect(t.writes).toBe(writes);
  });

  it('asks again if the cloud moved while the player was choosing', async () => {
    const { t, one, two } = await pair();
    two.play();
    await two.account.syncNow();
    one.play();
    await one.account.syncNow();
    two.play();
    await two.account.syncNow();
    await one.account.keepLocal();
    expect(t.get('a').coins).toBe(two.store.getState().coins);
    expect(one.account.pending()?.ask.coins).toBe(two.store.getState().coins);
  });

  it('does not replace the save in the middle of a forge', async () => {
    const { one, two } = await pair();
    two.play();
    await two.account.syncNow();
    const before = one.store.getState();
    let busy = true;
    one.account.setGate(() => !busy);
    expect(await one.account.syncNow()).toBe('none');
    expect(one.store.getState()).toBe(before);
    expect(one.account.deferred()).toBe(true);
    busy = false;
    expect(await one.account.syncNow()).toBe('pulled');
  });
});

describe('a second account on the same device', () => {
  async function switched() {
    const t = cloudTable();
    const d = device(t);
    d.signIn('a');
    d.play(progress);
    await d.account.syncNow();
    await d.account.logout();
    d.signIn('b');
    return { t, d };
  }

  it('does not get the first account\'s save without asking', async () => {
    const { t, d } = await switched();
    d.account.watch();
    d.play();
    await vi.advanceTimersByTimeAsync(3100);
    expect(t.rows.has('b')).toBe(false);
    expect(d.account.pending()).toMatchObject({ empty: true, foreign: true });
    await d.account.keepLocal();
    expect(t.get('b').coins).toBe(d.store.getState().coins);
  });

  it('can start fresh instead', async () => {
    const { t, d } = await switched();
    await d.account.syncNow();
    d.account.keepCloud(d.account.pending()!.ask);
    expect(d.store.getState().introDone).toBe(false);
    await d.account.syncNow();
    expect(t.get('b').cleared).toEqual({});
    expect(t.get('a').cleared).toEqual(progress.cleared);
  });

  it('asks when the second account has its own save', async () => {
    const { t, d } = await switched();
    t.put('b', save({ coins: 5, savedAt: 50 }));
    expect(await d.account.syncNow()).toMatchObject({ ask: { coins: 5 } });
    expect(t.get('b').coins).toBe(5);
    expect(d.account.pending()).toMatchObject({ empty: false, foreign: true });
  });
});

describe('logging in and out', () => {
  it('keeps the device save on logout, even offline', async () => {
    const t = cloudTable();
    const d = device(t);
    d.signIn('a');
    d.play(progress);
    const before = d.store.getState().coins;
    d.offline = true;
    await d.account.logout();
    expect(d.store.getState().coins).toBe(before);
    expect(d.storage.getItem(AUTH_KEY)).toBeNull();
    expect(await d.account.accountEmail()).toBeNull();
  });

  it('gives the email of the stored session', async () => {
    const d = device(cloudTable());
    d.signIn('a');
    expect(await d.account.accountEmail()).toBe('a@example.test');
  });

  it('says so when the session has run out', async () => {
    const d = device(cloudTable());
    d.signIn('a');
    d.storage.setItem(AUTH_KEY, JSON.stringify({ refresh_token: 'r' }));
    d.storage.getItem = ((get) => (k: string) => (k === AUTH_KEY && d.connects ? null : get(k)))(d.storage.getItem);
    expect(await d.account.syncNow()).toBe('none');
    expect(d.events).toContain('expired');
  });

  it('cleans the address after coming back from Google', async () => {
    const d = device(cloudTable(), { url: `${BASE}?code=abc` });
    d.storage.setItem('reforge.loginTest', '1');
    d.signIn('a');
    await d.account.syncOnBoot();
    expect(d.url()).toBe(BASE);
  });

  it('reports a login that did not finish', async () => {
    const d = device(cloudTable(), { url: `${BASE}?error=access_denied` });
    d.storage.setItem('reforge.loginTest', '1');
    expect(await d.account.syncOnBoot()).toBe('none');
    expect(d.events).toContain('login-failed');
    expect(d.url()).toBe(BASE);
  });
});

describe('starting a new game', () => {
  /** A device in step with its account, with something to lose in both. */
  async function synced(t = cloudTable()) {
    const d = device(t);
    d.signIn('a');
    d.account.watch();
    d.play(progress);
    await d.account.syncNow();
    expect(t.get('a').cleared).toEqual(progress.cleared);
    return { t, d };
  }
  const fresh = (s: GameState) => expect(s).toMatchObject({ cleared: {}, introDone: false });

  it('sends a guest nowhere', async () => {
    const t = cloudTable();
    const d = device(t);
    d.account.watch();
    d.play(progress);
    expect(d.account.startOver()).toBe(true);
    fresh(d.store.getState());
    await vi.advanceTimersByTimeAsync(10_000);
    await d.account.flush();
    expect([d.connects, t.writes]).toEqual([0, 0]);
  });

  it('logged in, replaces the save of the account, and it stays so', async () => {
    const { t, d } = await synced();
    d.account.startOver();
    await vi.advanceTimersByTimeAsync(3100);
    fresh(t.get('a'));
    expect(await d.account.syncNow()).toBe('none');
    fresh(d.store.getState());
  });

  it('offline, does the same once the network is back', async () => {
    const { t, d } = await synced();
    d.offline = true;
    d.account.startOver();
    await vi.advanceTimersByTimeAsync(3100);
    expect(t.get('a').cleared).toEqual(progress.cleared);
    d.offline = false;
    expect(await d.account.syncNow()).toBe('pushed');
    fresh(t.get('a'));
  });

  it('asks when another device has played on, instead of bringing that back', async () => {
    const { t, d } = await synced();
    t.put('a', save({ ...progress, coins: 777, savedAt: time + 50, syncedAt: time + 50 }));
    d.account.startOver();
    expect(await d.account.syncNow()).toMatchObject({ ask: { coins: 777 } });
    fresh(d.store.getState());
    expect(t.get('a').coins).toBe(777);
    await d.account.keepLocal();
    fresh(t.get('a'));
  });

  it('still asks when the new game began while the old one was being sent', async () => {
    const { t, d } = await synced();
    d.play();
    t.beforeWrite = () => {
      t.beforeWrite = null;
      d.account.startOver();
    };
    expect(await d.account.syncNow()).toBe('pushed');
    fresh(d.store.getState());
    t.put('a', save({ ...progress, savedAt: time + 50 }));
    expect(await d.account.syncNow()).toMatchObject({ ask: progress });
  });

  it('logged out, leaves the save of the account alone and asks at the next login', async () => {
    const { t, d } = await synced();
    await d.account.logout();
    const writes = t.writes;
    d.account.startOver();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.writes).toBe(writes);
    d.signIn('a');
    expect(await d.account.syncNow()).toMatchObject({ ask: progress });
    expect(t.writes).toBe(writes);
    d.account.keepCloud(d.account.pending()!.ask);
    expect(d.store.getState().cleared).toEqual(progress.cleared);
    // and from then on it is an ordinary device again
    t.put('a', save({ ...progress, coins: 5, savedAt: time + 50 }));
    expect(await d.account.syncNow()).toBe('pulled');
  });

  it('changes nothing when a newer game owns the save', async () => {
    const { t, d } = await synced();
    const newer = JSON.stringify({ ...d.store.getState(), v: SAVE_VERSION + 1 });
    d.storage.setItem('reforge.save', newer);
    expect(d.account.startOver()).toBe(false);
    expect(d.storage.getItem('reforge.save')).toBe(newer);
    expect(d.storage.getItem('reforge.sync')).not.toContain('over');
    expect(t.get('a').cleared).toEqual(progress.cleared);
  });
});
