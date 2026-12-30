"use client";

// The header's account area (Shipsite's starter; the site's engineer owns the file once it is in the tree).
// Owner, 2026-12-04 (bpmfinderonline.com): "Sign-in usually sits at the top right, isn't it? I signed in successfully
// and nothing changed." Render <AccountArea /> at the header's right end, after the nav links, and
// <AccountArea layout="list" /> in the phone menu. Its look is the site's: the CSS variables its globals.css defines
// (--accent, --on-accent, --surface, --text, --text-muted, --line, --radius, --radius-control); every word is a prop.
//
//   - Signed out: one "Sign in" control (data-shipsite-google-login) from GET /api/auth/config: ready, a link to
//     /api/auth/google/start?returnTo=<this page>; not ready or no answer, a disabled "Sign-in coming soon" button.
//   - Signed in: the avatar (the Google picture, else the initial) and the name or the email before the @
//     (data-shipsite-account), opening a menu: the plan, Manage subscription (/api/pay/portal) for a subscriber or
//     Upgrade (/pricing/) on the free plan, and Sign out (POST /api/auth/logout with X-Requested-With: fetch,
//     data-shipsite-sign-out — a button that fetches, never a bare link to the API).
//   - The state is read from GET /api/auth/me on every page load and on pageshow (a page restored by Back), so the page
//     the Google sign-in returns to restores the account without a manual refresh. Always check the HttpOnly
//     session on the server, even without a readable hint or a working subscription service.
//
// The Worker's side (read_plan("owner-accounts.md"), sign-in): GET /api/auth/me answers
// {"signedIn": true, "user": {"email", "name", "picture"}, "plan": "<tier id>"|"free", "subscription": true|false}
// for a session, 401 without one; POST /api/auth/logout ends it and clears both cookies — and answers 303 to the
// home page when the request is a browser navigation (a form post or link, an Accept for text/html, no fetch
// marker), so signing out never leaves a raw {"ok":true} page on screen; a fetch keeps the JSON answer.

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { getSubscriptionPlan, quoteSubscription, subscriptionPlans } from '@/lib/subscription-plans.mjs';
import { billingWords as t, formatMessage } from '@/lib/ui-strings';

export type CheckoutQuote = NonNullable<ReturnType<typeof quoteSubscription>> & {
  intervalCount: 1; quantity: 1; trialDays: 0; autoRenew: true;
};
type Plan = NonNullable<ReturnType<typeof getSubscriptionPlan>>;
const usageKeys = ['usesPerMonth', 'savedProjects', 'copiesPerMonth', 'folders', 'presets'] as const;
type UsageKey = typeof usageKeys[number];
type Billing = {
  state: 'none' | 'paid' | 'failed' | 'canceled' | 'expired' | 'pending' | 'processing';
  subscription: boolean;
  refunded: boolean;
  period: { plan: Plan; until: number; allowanceStartMs: number; used: Record<UsageKey, number> } | null;
};

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

export function sameQuote(value: unknown, expected: CheckoutQuote): boolean {
  return record(value) && Object.keys(value).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, amount]) => Object.hasOwn(value, key) && value[key] === amount);
}

// Only the authenticated server can select the introductory cycle. Validate
// every field of all four terms, including units, quantity and renewal policy.
export function quotesOf(value: unknown): CheckoutQuote[] | null {
  if (!record(value) || value.publicSalesAllowed !== true || value.purchasable !== true || typeof value.signedIn !== 'boolean' ||
      !Array.isArray(value.plans) || value.plans.length !== subscriptionPlans.length) return null;
  const rows: unknown[] = value.plans;
  const result: CheckoutQuote[] = [];
  for (const plan of subscriptionPlans) {
    const matches = rows.filter(row => record(row) && row.planId === plan.id);
    const row = matches[0];
    if (matches.length !== 1 || !record(row)) return null;
    const intro = value.signedIn && !!plan.introductory && row.introductoryCycles === 1;
    const quote = quoteSubscription(plan.id, intro);
    if (!quote) return null;
    const expected: CheckoutQuote = { ...quote, intervalCount: 1, quantity: 1, trialDays: 0, autoRenew: true };
    if (!sameQuote(row, expected)) return null;
    result.push(expected);
  }
  return result;
}

// A management binding is not a paid period. Only the entitlement endpoint
// may identify an unexpired period, including time already paid before a
// cancellation or a failed renewal. Never infer a grant from /auth/me.
export function billingOf(value: unknown, now = Date.now()): Billing | null {
  if (!record(value) || value.signedIn !== true || typeof value.subscription !== 'boolean' ||
      typeof value.state !== 'string' || !['none', 'paid', 'failed', 'canceled', 'expired', 'pending', 'processing'].includes(value.state)) return null;
  const state = value.state as Billing['state'];
  if (typeof value.refunded !== 'boolean' || (['none', 'expired'].includes(state) && value.subscription) ||
      (state === 'none' && value.refunded)) return null;
  const billing: Billing = { state, subscription: value.subscription, refunded: value.refunded, period: null };
  if (value.plan === 'free') return value.limits === null && value.paidUntilMs === null && value.planId === undefined &&
    value.used === undefined && value.allowanceStartMs === undefined ? billing : null;
  const plan = getSubscriptionPlan(value.planId);
  const until = value.paidUntilMs;
  const limits = value.limits;
  if (!plan || value.plan !== plan.tier || !record(limits) || !billing.subscription ||
      !['paid', 'canceled', 'failed'].includes(state) || typeof until !== 'number' || !Number.isSafeInteger(until) ||
      until <= now || until >= 8640000000000000 || !Object.entries(plan.limits).every(([key, limit]) => limits[key] === limit)) return null;
  const start = value.allowanceStartMs;
  if (typeof start !== 'number' || !Number.isSafeInteger(start) || start <= 0 || start > now || start >= until || !record(value.used)) return null;
  const used = {} as Record<UsageKey, number>;
  for (const key of usageKeys) {
    const count = value.used[key];
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) return null;
    used[key] = count;
  }
  billing.period = { plan, until, used, allowanceStartMs: start };
  return billing;
}

export type AccountUser = { email: string; name: string | null; picture: string | null };
export type Account = (
  | { status: "loading" }
  | { status: "signed-out"; signInReady: boolean; configResult?: string; sessionResult?: string }
  | { status: "unavailable"; sessionResult: string; configResult?: string }
  | { status: "signed-in"; user: AccountUser; plan: string; subscription: boolean; billing?: Billing | null; waiting?: boolean; epoch: number; workerVersion: string }
) & { quotes?: CheckoutQuote[] | null };
export type Member = Extract<Account, { status: 'signed-in' }>;
let nextEpoch = 0;
let exiting = false;
let channel: BroadcastChannel | null = null;

const initial: Account = { status: "loading" };
let current: Account = initial;
let generation = 0;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();
function publish(next: Account) {
  clearTimeout(expiryTimer);
  current = next;
  listeners.forEach(listener => listener());
  const period = next.status === 'signed-in' ? next.billing?.period : null;
  if (period) {
    const checkExpiry = () => {
      if (current !== next) return;
      const remaining = period.until - Date.now();
      if (remaining > 0) { expiryTimer = setTimeout(checkExpiry, Math.min(remaining, 2147483647)); return; }
      publish(initial);
      void refreshAccount();
    };
    checkExpiry();
  }
}

export function closeSales(snapshot: Account) {
  if (current === snapshot) publish({ ...snapshot, quotes: null });
}

// Keep the preview's return rule in sync with backend/auth.mjs. In particular,
// validate before URL normalization and never replay OAuth credentials.
export function safeReturnTo(value: string, origin: string): string {
  if (typeof value !== 'string' || value.length > 2048 || /[\\\x00-\x1f\x7f]/.test(value)) return '/';
  const path = value.split(/[?#]/, 1)[0];
  if (!/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/i.test(path) || /^\/api(?:\/|$)/i.test(path)) return '/';
  try {
    const page = new URL(value, origin);
    if (page.origin !== origin || page.pathname !== path) return '/';
    for (const key of Array.from(page.searchParams.keys())) {
      if (/^(?:returnTo|next|redirect|redirect_uri|code|state|token|access_token|id_token|session_id)$/i.test(key)) page.searchParams.delete(key);
    }
    return page.pathname + page.search + (/^#[a-z0-9_-]+$/i.test(page.hash) ? page.hash : '');
  } catch { return '/'; }
}
function currentPage() {
  const { pathname, search, hash, origin } = window.location;
  return safeReturnTo(pathname + search + hash, origin);
}
function googleSignInHref(page: string) {
  return `/api/auth/google/start?returnTo=${encodeURIComponent(page)}`;
}

/** Identity only: the site's own authenticated session response. */
export function accountOf(body: unknown): { user: AccountUser; plan: string; subscription: boolean } | null {
  if (!record(body) || body.signedIn !== true || (body.authenticated !== undefined && body.authenticated !== true) || !record(body.user)) return null;
  const raw = body.user;
  const email = typeof raw.email === 'string' ? raw.email.trim() : '';
  if (!/^[^\s@]+@[^\s@]+$/.test(email) || email.length > 254) return null;
  // This response supplies identity, not subscription authorization.
  const plan = 'free';
  return {
    user: { email, name: typeof raw.name === 'string' ? raw.name.trim().slice(0, 160) || null : null,
      picture: typeof raw.picture === 'string' && /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\//i.test(raw.picture) ? raw.picture : null },
    plan,
    subscription: false,
  };
}

type ApiPath = '/api/auth/me' | '/api/auth/config' | '/api/auth/logout' | '/api/pay/status' | '/api/pay/entitlements';
type Reply = { body: Record<string, unknown> | null; status: number; result: string; version: string };
async function readJson(path: ApiPath): Promise<Reply> {
  const logout = path === '/api/auth/logout';
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(path, { method: logout ? 'POST' : 'GET', mode: 'same-origin', credentials: 'same-origin',
      headers: logout ? { accept: 'application/json', 'x-requested-with': 'fetch' } : { accept: 'application/json' },
      cache: 'no-store', redirect: 'error', signal: controller.signal });
    const version = response.headers.get('X-Shipsite-Worker-Version') ?? '';
    const status = response.status;
    const media = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
    const kind = media === 'application/json' ? 'json' : media === 'text/html' ? 'html' : 'other';
    const reply: Reply = { status, version, result: `http-${status}-${kind}`, body: null };
    if (response.redirected || kind !== 'json' || (!response.ok && !(path === '/api/auth/me' && status === 401))) return reply;
    // checkoutHandoff adds this marker only after the release and production checks.
    if (path === '/api/pay/status' && response.headers.get('X-Shipsite-Checkout') !== 'inline-v1') return reply;
    const body: unknown = await response.json();
    if (record(body)) reply.body = body;
    return reply;
  } catch {
    return { status: 0, version: '', body: null, result: controller.signal.aborted ? 'timeout' : 'invalid-response' };
  } finally { window.clearTimeout(timer); }
}

export async function verifyVisitor(owner: Member): Promise<boolean> {
  const answer = await readJson('/api/auth/me');
  const valid = answer.status === 200 && answer.version === owner.workerVersion &&
    accountOf(answer.body)?.user.email === owner.user.email && current.status === 'signed-in' && current.epoch === owner.epoch;
  if (!valid && current.status === 'signed-in' && current.epoch === owner.epoch) {
    publish(initial);
    void refreshAccount(true);
  }
  return valid;
}

function checkoutReturn() {
  const values = new URLSearchParams(window.location.search).getAll('checkout');
  return values.length === 1 ? values[0] : '';
}

async function readAccount(version: number): Promise<void> {
  const sessionRequest = readJson('/api/auth/me');
  const configRequest = readJson('/api/auth/config');
  const session = await sessionRequest;
  if (version !== generation) return;
  const identity = session.status === 200 ? accountOf(session.body) : null;
  if (!identity) {
    if (current.status === 'signed-in') publish(initial);
    const config = await configRequest;
    if (version !== generation) return;
    const ready = config.status === 200 && config.body?.sign_in_ready === true && config.version === session.version;
    const configResult = ready ? 'ready' : config.body?.sign_in_ready === false ? 'disabled' : config.result;
    if (session.status !== 401 || session.body?.signedIn !== false) {
      publish({ status: 'unavailable', sessionResult: session.result, configResult });
      return;
    }
    const guest: Account = { status: 'signed-out', signInReady: ready, sessionResult: session.result, configResult, quotes: null };
    publish(guest);
    // Sign-in must not wait for optional checkout readiness.
    if (ready && session.version) void readJson('/api/pay/status').then(status => {
      if (version !== generation || current !== guest || status.version !== session.version || status.body?.signedIn !== false) return;
      const quotes = quotesOf(status.body);
      if (quotes) publish({ ...guest, quotes });
    });
    return;
  }
  const sameVisitor = current.status === 'signed-in' && current.user.email === identity.user.email && current.workerVersion === session.version;
  if (!sameVisitor) publish({ status: 'signed-in', ...identity, epoch: ++nextEpoch, workerVersion: session.version, billing: null, quotes: null });
  // A paused sales service must not suppress account management or paid access.
  const [access, status] = await Promise.all([readJson('/api/pay/entitlements'), readJson('/api/pay/status')]);
  if (version !== generation) return;
  const confirmation = await readJson('/api/auth/me');
  if (version !== generation) return;
  if (confirmation.status !== 200 || confirmation.version !== session.version || accountOf(confirmation.body)?.user.email !== identity.user.email || access.status === 401) {
    publish({ status: 'unavailable', sessionResult: 'session-changed' });
    return;
  }
  const billing = session.version && access.version === session.version ? billingOf(access.body) : null;
  const returned = checkoutReturn();
  const waiting = !!billing && !billing.period && (billing.state === 'pending' || billing.state === 'processing' ||
    (billing.state === 'none' && ['success', 'completed', 'paid'].includes(returned)));
  const mayBuy = !!session.version && status.version === session.version && status.body?.signedIn === true && !!billing &&
    !billing.period && !waiting && !billing.subscription && (billing.state === 'none' || billing.state === 'expired');
  const plan = billing?.period?.plan.tier ?? 'free';
  const epoch = current.status === 'signed-in' && current.user.email === identity.user.email && current.workerVersion === session.version &&
    current.plan === plan ? current.epoch : ++nextEpoch;
  publish({ status: 'signed-in', user: identity.user, epoch, workerVersion: session.version, billing, waiting, plan,
    subscription: billing?.subscription === true, quotes: mayBuy ? quotesOf(status.body) : null });
}

/** The account as last read (loading until the first read ends). */
export function accountNow(): Account {
  return current;
}

/** Reads the account again (after a sign-in or sign-out elsewhere on the page). */
export function refreshAccount(force = false): Promise<void> {
  if (pending && (!force || exiting)) return pending;
  const version = ++generation;
  pending = readAccount(version).catch(() => {
    if (version === generation) publish({ status: 'unavailable', sessionResult: 'client-error' });
  }).finally(() => { if (version === generation) pending = null; });
  return pending;
}

/** Ends the session: the Worker clears its cookies, the header shows Sign in again at once. The fetch marker keeps the JSON answer — this is a button that fetches, never a bare link to the API. */
export async function signOut(): Promise<void> {
  if (exiting) return pending ?? Promise.resolve();
  exiting = true;
  const version = ++generation;
  publish(initial);
  pending = (async () => {
    await readJson('/api/auth/logout');
    channel?.postMessage('invalidate');
    // A failed POST is not proof of logout. Read the server session again.
    if (version === generation) await readAccount(version);
  })().catch(() => {
    if (version === generation) publish({ status: 'unavailable', sessionResult: 'logout-unconfirmed' });
  }).finally(() => { exiting = false; if (version === generation) pending = null; });
  return pending;
}

/** The visitor's account, read once per page load and shared by every caller (the header, the phone menu, a paywall). */
export function useAccount(): Account {
  const account = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => current,
    () => initial,
  );
  useEffect(() => {
    if (current.status === "loading") void refreshAccount();
    // The shared header owns the page lifecycle; each plan card only subscribes.
  }, []);
  return account;
}

export type AccountAreaLabels = {
  signIn: string;
  comingSoon: string;
  signOut: string;
  manage: string;
  upgrade: string;
  /** The menu button's accessible name, e.g. "Account". */
  account: string;
  /** The plan line, e.g. (plan) => `Plan: ${plan}`; the plan id is mapped to its name by planName. */
  plan: (planName: string) => string;
};

const ENGLISH: AccountAreaLabels = {
  signIn: "Sign in with Google", comingSoon: "Sign-in unavailable", signOut: "Sign out", manage: "Manage subscription", upgrade: "Compare plans",
  account: "Account", plan: (name) => `Plan: ${name}`,
};

export type AccountAreaProps = {
  /** "menu" (the header: a button opening a small menu) or "list" (the phone menu: every item in a column). */
  layout?: "menu" | "list";
  labels?: Partial<AccountAreaLabels>;
  /** The plan's name for its id (the pricing contract's tier names); "free" → "Free" when absent. */
  planName?: (planId: string) => string;
  pricingHref?: string;
  portalHref?: string;
  className?: string;
};

const look: Record<string, CSSProperties> = {
  area: { position: "relative", display: "inline-flex", alignItems: "center", marginInlineStart: "auto" },
  list: { display: "grid", gap: "8px", width: "100%" },
  signIn: { display: "inline-flex", alignItems: "center", minHeight: "40px", padding: "8px 16px", border: "1px solid var(--accent, currentColor)", borderRadius: "var(--radius-control, 10px)", background: "var(--accent, transparent)", color: "var(--on-accent, inherit)", font: "inherit", fontWeight: 600, textDecoration: "none", whiteSpace: "nowrap", cursor: "pointer" },
  disabled: { opacity: 0.6, cursor: "not-allowed" },
  trigger: { display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "40px", padding: "4px 10px 4px 4px", border: "1px solid var(--line, rgba(127, 127, 127, 0.35))", borderRadius: "999px", background: "transparent", color: "var(--text, inherit)", font: "inherit", cursor: "pointer", maxWidth: "220px" },
  avatar: { flex: "0 0 auto", display: "inline-grid", placeItems: "center", width: "32px", height: "32px", borderRadius: "999px", overflow: "hidden", background: "var(--accent, CanvasText)", color: "var(--on-accent, Canvas)", fontWeight: 700, fontSize: "0.875rem" },
  name: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  menu: { position: "absolute", insetInlineEnd: 0, top: "calc(100% + 8px)", zIndex: 50, display: "grid", gap: "2px", minWidth: "220px", padding: "8px", background: "var(--surface, Canvas)", color: "var(--text, CanvasText)", border: "1px solid var(--line, rgba(127, 127, 127, 0.35))", borderRadius: "var(--radius, 12px)", boxShadow: "0 12px 32px rgba(0, 0, 0, 0.16)" },
  meta: { margin: 0, padding: "6px 10px", fontSize: "0.875rem", color: "var(--text-muted, inherit)", overflowWrap: "anywhere" },
  item: { display: "block", width: "100%", padding: "10px", border: "none", borderRadius: "var(--radius-control, 8px)", background: "transparent", color: "var(--text, inherit)", font: "inherit", textAlign: "start", textDecoration: "none", cursor: "pointer" },
};

/** The name a signed-in visitor is shown by: their name, else their email before the @. */
export function displayName(user: AccountUser): string {
  return (user.name?.trim() || user.email.split("@")[0] || user.email).slice(0, 40);
}

function Avatar({ user }: { user: AccountUser }) {
  const [broken, setBroken] = useState(false);
  return (
    <span aria-hidden="true" style={look.avatar}>
      {user.picture && !broken
        ? <img src={user.picture} alt="" width={32} height={32} referrerPolicy="no-referrer" onError={() => setBroken(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        : displayName(user).charAt(0).toUpperCase()}
    </span>
  );
}

/** The header's account area: Sign in, then the avatar and the account menu, from the visitor's account. */
export function AccountArea(props: AccountAreaProps) {
  const account = useAccount();
  useEffect(() => {
    const refresh = () => { if (!document.hidden && !exiting) void refreshAccount(true); };
    const clear = () => {
      if (exiting) return;
      generation++; pending = null; publish(initial);
    };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    const timer = window.setInterval(() => {
      // Monthly buckets are anchored by the Worker, not the browser calendar.
      if (!document.hidden && current.status !== 'signed-out') void refreshAccount();
    }, 30000);
    try {
      channel = new BroadcastChannel('vst-session');
      channel.onmessage = event => {
        if (event.data === 'invalidate') clear();
        if (event.data === 'invalidate' || event.data === 'check') refresh();
      };
      // A Google return in another tab may have replaced the HttpOnly cookie.
      channel.postMessage('check');
    } catch { channel = null; }
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', restored);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer); channel?.close(); channel = null;
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', restored);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return <AccountAreaView {...props} account={account} key={account.status === 'signed-in' ? account.epoch : account.status} />;
}

/** The account area for a given account (what AccountArea renders; a page that already holds the account may use it). */
export function AccountAreaView({ account, layout = "menu", labels, planName, className }: AccountAreaProps & { account: Account }) {
  const words = { ...ENGLISH, ...labels };
  const [open, setOpen] = useState(false);
  const [here, setHere] = useState('/');
  const [returned, setReturned] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const waiting = account.status === 'signed-in' && account.waiting === true;
  useEffect(() => {
    if (!waiting) return;
    // A return can arrive before a signed provider notification. Poll only
    // briefly, then leave a manual refresh instead of assuming payment.
    const timers = [2500, 6500, 14000].map(delay => window.setTimeout(() => void refreshAccount(), delay));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [waiting]);
  const menuId = useId();
  const root = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const syncPage = () => { setHere(currentPage()); setReturned(checkoutReturn()); };
    syncPage();
    window.addEventListener('popstate', syncPage);
    window.addEventListener('hashchange', syncPage);
    window.addEventListener('pageshow', syncPage);
    return () => {
      window.removeEventListener('popstate', syncPage);
      window.removeEventListener('hashchange', syncPage);
      window.removeEventListener('pageshow', syncPage);
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", escape); };
  }, [open]);
  const leave = useCallback(() => { setOpen(false); void signOut(); }, []);

  if (account.status !== "signed-in") {
    const ready = account.status === "signed-out" && account.signInReady;
    return (
      <div ref={root} className={className} data-shipsite-account={account.status === 'unavailable' ? 'unavailable' : 'signed-out'}
        data-shipsite-auth-config={account.status === 'loading' ? 'loading' : account.configResult}
        data-shipsite-auth-session={account.status === 'loading' ? 'loading' : account.sessionResult}
        style={layout === 'list' ? look.list : look.area}>
        {ready
          ? <a href={googleSignInHref(here)} data-shipsite-google-login="true" rel="nofollow noopener" style={look.signIn}
              onClick={event => {
                event.currentTarget.href = googleSignInHref(currentPage());
                if (window.self !== window.top) event.currentTarget.target = '_blank';
              }}>{words.signIn}</a>
          : account.status === 'unavailable' ? <button type="button" data-shipsite-google-login="true" style={look.signIn} onClick={() => void refreshAccount(true)}>{t.retrySession}</button>
          : <button type="button" disabled data-shipsite-google-login="true" style={{ ...look.signIn, ...look.disabled }}>{account.status === 'loading' ? words.signIn : words.comingSoon}</button>}
      </div>
    );
  }

  const { user, billing } = account;
  const period = billing?.period;
  const plan = period?.plan.tier ?? 'free';
  const shownPlan = planName?.(plan) ?? (plan === 'free' ? t.free : plan === 'solo' ? t.solo : t.pro);
  const state = billing?.state;
  const notice = !billing ? t.unavailable : billing.refunded && !period ? t.refunded : waiting ? t.processing : state === 'failed' ? t.failed :
    state === 'canceled' ? t.canceled : state === 'expired' ? t.expired :
    state === 'paid' && !period ? t.noCurrentPeriod :
    ['canceled', 'cancelled', 'failed'].includes(returned) ? t.retry : '';
  const items = (
    <>
      <p style={look.meta}>{user.email}{billing && <><br />{words.plan(shownPlan)}</>}</p>
      {notice && <p role="status" style={look.meta}>{notice}</p>}
      {period && <div className="subscription-limits" style={look.meta}>
        <p>{period.plan.interval === 'month' ? t.monthly : t.yearly} · {formatMessage(t.paidThrough, { date: new Date(period.until).toLocaleString() })}</p>
        <p>{formatMessage(t.framesLimit, { count: period.plan.limits.framesPerBoard })}</p>
        {usageKeys.map(key => <p key={key}>{t[key]}: {period.used[key]} / {period.plan.limits[key]}</p>)}
        <p>{t.allowanceSince} {new Date(period.allowanceStartMs).toLocaleDateString()}</p>
        {billing?.refunded && <p>{t.refundHistory}</p>}
      </div>}
      {billing?.subscription
        ? <button type="button" disabled={refreshing} data-shipsite-billing-portal="true" style={look.item} onClick={async () => {
            setRefreshing(true);
            try {
              await refreshAccount(true);
              const latest = accountNow();
              if (latest.status === 'signed-in' && latest.epoch === account.epoch && latest.billing?.subscription &&
                  await verifyVisitor(latest) && accountNow() === latest) window.location.assign('/api/pay/portal');
            } finally { setRefreshing(false); }
          }}>{words.manage}</button>
        : !here.startsWith('/pricing/') ? <a href="/pricing/" style={look.item}>{words.upgrade}</a> : null}
      <button type="button" disabled={refreshing} style={look.item} onClick={() => {
        setRefreshing(true); void refreshAccount().finally(() => setRefreshing(false));
      }}>{refreshing ? t.checking : t.refresh}</button>
      <button type="button" data-shipsite-sign-out="true" onClick={leave} style={look.item}>{words.signOut}</button>
    </>
  );
  if (layout === "list") {
    return (
      <div ref={root} className={className} data-shipsite-account="signed-in" style={look.list}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}><Avatar user={user} /><span style={look.name}>{displayName(user)}</span></span>
        {items}
      </div>
    );
  }
  return (
    <div ref={root} className={className} data-shipsite-account="signed-in" style={look.area}>
      <button type="button" aria-expanded={open} aria-controls={menuId} aria-label={`${words.account}: ${displayName(user)}`} onClick={() => setOpen((was) => !was)} style={look.trigger}>
        <Avatar user={user} />
        <span style={look.name}>{displayName(user)}</span>
      </button>
      {open ? <div id={menuId} style={look.menu}>{items}</div> : null}
    </div>
  );
}
