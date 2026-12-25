/**
 * Google login and the cloud save. A guest never loads the supabase client. The cloud row is read
 * before every write, and written only if it is still the row that was read.
 */
import { markSynced, resolveSync } from '../core/cloudSync';
import { newGame } from '../core/game';
import { OLD_KEY, parseSave } from '../core/save';
import type { GameState } from '../core/types';
import { getState, onChange, refresh, replaceState, startOver } from '../store';
import { GOOGLE_LOGIN } from './config';

export const AUTH_KEY = 'reforge.auth';
/** Whose cloud save this device follows, and what it last sent there. */
const META_KEY = 'reforge.sync';
const TEST_KEY = 'reforge.loginTest';
const TABLE = 'reforge_saves';
const PUSH_DELAY_MS = 3000;
const TIMEOUT_MS = 8000;

export type BootSync = 'none' | 'pulled' | 'pushed' | 'update' | { ask: GameState };
export type SyncEvent = Exclude<BootSync, 'none'> | 'expired' | 'login-failed' | 'cloud-bad';

/**
 * A choice only the player can make. `ask` is the account's save, or a new game when the account
 * is `empty`. `foreign`: this device's save belongs to another account.
 */
export interface Pending { ask: GameState; empty: boolean; foreign: boolean; uid: string }

/** `over`: the player started a new game here and the account has not taken it yet. */
interface Meta { owner?: string; sent?: { uid: string; at: number }; over?: boolean }
interface Session { user: { id: string } }

/** The parts of the supabase client used here. */
export interface Client {
  auth: {
    getSession(): PromiseLike<{ data: { session: Session | null }; error: unknown }>;
    signInWithOAuth(o: { provider: 'google'; options: { redirectTo: string; queryParams: Record<string, string> } }): PromiseLike<{ error: unknown }>;
    signOut(o: { scope: 'local' }): PromiseLike<{ error: unknown }>;
  };
  from(table: string): any;
}

export interface Deps {
  connect(): Promise<Client>;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  getState(): GameState;
  replaceState(s: GameState): void;
  startOver(keepSync: boolean): boolean;
  onChange(fn: (s: GameState, byPlayer: boolean) => void): () => void;
  url(): string;
  cleanUrl(): void;
  now(): number;
  seed(): number;
}

const oauthReply = (url: string): boolean => /[#&?](access_token|error_code|error|code)=/.test(url);

/** True when there is a session to use, or Google has just sent the player back. */
export const needsClient = (hasStoredSession: boolean, url: string): boolean => hasStoredSession || oauthReply(url);

/** Chat apps' own browsers, where Google refuses to log in. */
export const inAppBrowser = (ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean =>
  /FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|Line\/|MicroMessenger|KAKAOTALK/i.test(ua);

function withTimeout<T>(p: PromiseLike<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
    p.then(
      v => { clearTimeout(timer); resolve(v); },
      e => { clearTimeout(timer); reject(e); },
    );
  });
}

export function createAccount(deps: Deps) {
  const { storage } = deps;
  const listeners = new Set<(e: SyncEvent) => void>();
  let pending: Pending | null = null;
  let gate = (): boolean => true;
  let deferred = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let watching = false;
  let client: Promise<Client> | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  const read = (key: string): string | null => {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };
  const write = (key: string, value: string | null): void => {
    try {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    } catch {
      // storage is blocked or full
    }
  };
  const json = <T>(key: string): T | null => {
    try {
      return JSON.parse(read(key) ?? 'null') as T | null;
    } catch {
      return null;
    }
  };
  const meta = (): Meta => json<Meta>(META_KEY) ?? {};
  const setMeta = (patch: Meta): void => write(META_KEY, JSON.stringify({ ...meta(), ...patch }));
  /** The session kept on this device, read without loading the client. */
  const stored = () => json<{ refresh_token?: string; user?: { email?: string } }>(AUTH_KEY);
  const hasSession = (): boolean => !!stored()?.refresh_token;
  const emit = (e: SyncEvent): void => listeners.forEach(fn => fn(e));

  function connect(): Promise<Client> {
    client ??= deps.connect().catch(e => {
      client = null;
      throw e;
    });
    return client;
  }

  /** One thing at a time: a push, a pull and a logout never cross. */
  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const result = queue.then(fn);
    queue = result.catch(() => undefined);
    return result;
  }

  function loginEnabled(): boolean {
    const q = /[?&]login=([01])(?=&|#|$)/.exec(deps.url())?.[1];
    if (q) write(TEST_KEY, q === '1' ? '1' : null);
    return GOOGLE_LOGIN || q === '1' || (q !== '0' && read(TEST_KEY) === '1');
  }

  const signedIn = (): boolean => loginEnabled() && hasSession();

  /** Both sides now agree on `at`; the game itself may have moved on since. */
  function agreed(uid: string, at: number): void {
    const local = deps.getState();
    // a new game started while this was on its way is still to be sent
    setMeta({ owner: uid, ...(local.savedAt === at ? { over: undefined } : {}) });
    if (local.syncedAt !== at) deps.replaceState({ ...local, syncedAt: at });
  }

  function ask(p: Pending): BootSync {
    pending = p;
    return { ask: p.ask };
  }

  async function push(sb: Client, uid: string, row: { updated_at: string } | null): Promise<BootSync> {
    const data = markSynced(deps.getState());
    // remembered first: if the reply is lost, the row is still known to be ours
    setMeta({ sent: { uid, at: data.savedAt } });
    const values = { data, updated_at: new Date(deps.now()).toISOString() };
    const table = sb.from(TABLE);
    if (row) {
      const res = await withTimeout<{ data: unknown[] | null; error: unknown }>(table.update(values).eq('id', uid).eq('updated_at', row.updated_at).select('id'));
      // no row matched: someone else wrote in between; look again next time
      if (res.error || !res.data?.length) return 'none';
    } else {
      const res = await withTimeout<{ error: unknown }>(table.insert({ id: uid, ...values }));
      if (res.error) return 'none';
    }
    agreed(uid, data.savedAt);
    return 'pushed';
  }

  async function run(): Promise<BootSync> {
    deferred = false;
    const returning = oauthReply(deps.url());
    if (!loginEnabled() || !needsClient(hasSession(), deps.url())) return 'none';
    const had = hasSession();
    const refused = /[#&?]error(_code)?=/.test(deps.url());
    const sb = await connect();
    // getSession waits for the client to finish a return from Google
    const res = await withTimeout(sb.auth.getSession());
    const session = res.data.session;
    if (returning) {
      deps.cleanUrl();
      if (refused || !session) emit('login-failed');
    }
    if (!session) {
      // the client drops a session it can no longer refresh; offline it keeps it
      if (had && !hasSession()) emit('expired');
      return 'none';
    }
    const uid = session.user.id;
    const got = await withTimeout<{ data: { data: unknown; updated_at: string } | null; error: unknown }>(
      sb.from(TABLE).select('data, updated_at').eq('id', uid).maybeSingle());
    if (got.error) return 'none';
    const row = got.data;
    const found = row ? parseSave(row.data) : null;
    if (found === 'newer') return 'update';
    // from before everybody started over: counts as no save, and the new game takes its place
    const old = found === 'old';
    const cloud = found === 'old' ? null : found;
    if (row && !cloud && !old) {
      // unreadable is not empty: leave it where it is
      emit('cloud-bad');
      return 'none';
    }

    const { owner, sent, over } = meta();
    const foreign = !!owner && owner !== uid;
    // first met here, on a device that had no old save of its own: this player gets the news and the gift too
    if (old && read(OLD_KEY) === null) {
      write(OLD_KEY, JSON.stringify(row!.data));
      if (!foreign) deps.replaceState({ ...deps.getState(), restarted: true });
    }
    const local = deps.getState();
    let action: ReturnType<typeof resolveSync>;
    let at = local.syncedAt;
    if (foreign) {
      action = cloud && resolveSync({ ...local, syncedAt: null }, cloud) === 'pull' ? 'pull' : 'ask';
    } else {
      if (cloud && (cloud.savedAt === local.savedAt || (sent?.uid === uid && cloud.savedAt === sent.at))) at = cloud.savedAt;
      action = resolveSync({ ...local, syncedAt: at }, cloud);
    }

    // the player gave the old progress up on purpose: it never comes back by itself
    if (over && action === 'pull') action = 'ask';

    if (action === 'ask') {
      const empty = !cloud;
      return ask({ ask: cloud ?? { ...newGame(deps.now(), deps.seed()), settings: local.settings, restarted: old }, empty, foreign, uid });
    }
    pending = null;
    if (action === 'push') return push(sb, uid, row);
    if (action === 'pull') {
      if (!gate()) {
        deferred = true;
        return 'none';
      }
      setMeta({ owner: uid });
      deps.replaceState(markSynced(cloud!));
      return 'pulled';
    }
    if (cloud) agreed(uid, at!);
    return 'none';
  }

  /** Never throws: offline, blocked or broken all mean "try again later". */
  function syncNow(): Promise<BootSync> {
    return serial(async () => {
      try {
        const result = await run();
        if (result !== 'none') emit(result);
        return result;
      } catch {
        return 'none' as const;
      }
    });
  }

  /** Push now whatever is waiting for its 3 seconds. */
  async function flush(): Promise<void> {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    await syncNow();
  }

  return {
    loginEnabled,
    syncNow,
    syncOnBoot: syncNow,
    flush,
    /** Push a few seconds after the player changes the save. A guest's changes go nowhere. */
    watch(): void {
      if (watching) return;
      watching = true;
      deps.onChange((_, byPlayer) => {
        if (!byPlayer || !signedIn()) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          void syncNow();
        }, PUSH_DELAY_MS);
      });
    },
    /** Goes to Google and comes back to the game. Throws when it cannot start. */
    async loginGoogle(): Promise<void> {
      const sb = await connect();
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: deps.url().split(/[?#]/)[0], queryParams: { prompt: 'select_account' } },
      });
      if (error) throw error;
    },
    /** The device save stays; it still belongs to the account it came from. */
    logout(): Promise<void> {
      if (timer) clearTimeout(timer);
      timer = null;
      return serial(async () => {
        try {
          // a last push of anything unsent
          await run();
        } catch {
          // offline: the save is still on this device
        }
        try {
          await withTimeout((await connect()).auth.signOut({ scope: 'local' }));
        } catch {
          // offline
        }
        // offline sign-out can leave the session behind
        write(AUTH_KEY, null);
        pending = null;
        deferred = false;
      });
    },
    async accountEmail(): Promise<string | null> {
      return signedIn() ? (stored()?.user?.email ?? '') : null;
    },
    signedIn,
    /**
     * A new game on this device. Logged in, it goes up like any other change and replaces the account's save.
     * Logged out nothing is sent, and the next login asks which save to keep.
     */
    startOver(): boolean {
      const on = signedIn();
      if (!deps.startOver(on)) return false;
      setMeta({ over: true, ...(on ? {} : { sent: undefined }) });
      return true;
    },
    pending: (): Pending | null => pending,
    /** Take the account's save (or, for an empty account, start the new game offered). */
    keepCloud(s: GameState): void {
      if (!pending) return;
      setMeta({ owner: pending.uid, over: undefined });
      deps.replaceState(pending.empty ? s : markSynced(s));
      pending = null;
    },
    /** This device's save replaces the account's. */
    async keepLocal(): Promise<void> {
      if (!pending) return;
      // "seen that one, mine is newer": pushes, unless the cloud has moved again
      const at = pending.empty ? null : pending.ask.savedAt;
      setMeta({ owner: pending.uid });
      deps.replaceState({ ...deps.getState(), syncedAt: at });
      pending = null;
      await syncNow();
    },
    /** While `fn` is false, a save from the cloud waits instead of replacing the game. */
    setGate(fn: () => boolean): void {
      gate = fn;
    },
    deferred: (): boolean => deferred,
    subscribe(fn: (e: SyncEvent) => void): () => void {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
}

export const account = createAccount({
  connect: async () => (await import('./supabase')).makeClient(AUTH_KEY) as unknown as Client,
  storage: {
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: key => localStorage.removeItem(key),
  },
  // another tab may have saved: sync what is stored, not what this page last saw
  getState: () => {
    refresh();
    return getState();
  },
  replaceState,
  startOver,
  onChange,
  url: () => location.href,
  cleanUrl: () => history.replaceState(null, '', `${location.origin}${location.pathname}`),
  now: () => Date.now(),
  seed: () => Math.floor(Math.random() * 2 ** 32),
});

export const { loginEnabled, loginGoogle, logout, accountEmail, syncOnBoot, keepCloud, keepLocal } = account;
