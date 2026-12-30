"use client";

// The header's account area (Shipsite's starter; the site's engineer owns the file once it is in the tree).
// Owner, 2026-12-04 (bpmfinderonline.com): "Sign-in usually sits at the top right, isn't it? I signed in successfully
// and nothing changed." Render <AccountArea /> at the header's right end, after the nav links, and
// <AccountArea layout="list" /> in the phone menu. Its look is the site's: the CSS variables its globals.css defines
// (--accent, --on-accent, --surface, --text, --text-muted, --line, --radius, --radius-control); every word is a prop.
//
//   - Signed out: one Google sign-in control (data-shipsite-google-login) from GET /api/auth/config: ready, a link to
//     /api/auth/google/start?returnTo=<this page>; not ready or no answer, a disabled control.
//   - Signed in: the avatar (the Google picture, else the initial) and the name or the email before the @
//     (data-shipsite-account), opening a menu: the plan, Manage subscription (/api/pay/portal) for a subscriber or
//     Upgrade (/pricing/) on the free plan, and Sign out (POST /api/auth/logout with X-Requested-With: fetch,
//     data-shipsite-sign-out — a button that fetches, never a bare link to the API).
//   - The state is read from GET /api/auth/me on every page load and on pageshow (a page restored by Back), so the page
//     the Google sign-in returns to can restore the account without a manual refresh. A missing readable cookie
//     hint or unavailable checkout must never suppress the server session check. A guest can receive a 401.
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
type UsageKey = 'usesPerMonth' | 'savedProjects' | 'copiesPerMonth';
type Billing = {
  state: 'none' | 'paid' | 'failed' | 'canceled' | 'expired' | 'pending' | 'processing';
  subscription: boolean;
  period: { plan: Plan; until: number; used: Partial<Record<UsageKey, number>> } | null;
};

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

export function sameQuote(value: unknown, expected: CheckoutQuote): boolean {
  return record(value) && Object.keys(value).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, amount]) => Object.hasOwn(value, key) && value[key] === amount);
}

// Only the authenticated server can select the introductory cycle. Validate
// every field of all four terms, including units, quantity and renewal policy.
export function quotesOf(value: unknown): CheckoutQuote[] | null {
  if (!record(value) || value.purchasable !== true || typeof value.signedIn !== 'boolean' ||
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
  const billing: Billing = { state, subscription: value.subscription && state !== 'expired' && state !== 'none', period: null };
  if (value.plan === 'free') return value.limits === null && value.paidUntilMs === null ? billing : null;
  const plan = getSubscriptionPlan(value.planId);
  const until = value.paidUntilMs;
  const limits = value.limits;
  if (!plan || value.plan !== plan.tier || !record(limits) || !billing.subscription ||
      !['paid', 'canceled', 'failed'].includes(state) || typeof until !== 'number' || !Number.isSafeInteger(until) ||
      until <= now || until >= 8640000000000000 || !Object.entries(plan.limits).every(([key, limit]) => limits[key] === limit)) return null;
  const used: Partial<Record<UsageKey, number>> = {};
  if (record(value.used)) for (const key of ['usesPerMonth', 'savedProjects', 'copiesPerMonth'] as const) {
    const count = value.used[key];
    if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) used[key] = count;
  }
  billing.period = { plan, until, used };
  return billing;
}

export type AccountUser = { email: string; name: string | null; picture: string | null };
export type Account = (
  | { status: "loading" }
  | { status: "signed-out"; signInReady: boolean; configResult?: string; sessionResult?: string }
  | { status: "unavailable"; configResult?: string; sessionResult: string }
  | { status: "signed-in"; user: AccountUser; plan: string; subscription: boolean; billing?: Billing | null; waiting?: boolean }
) & { quotes?: CheckoutQuote[] | null };

const HINT_COOKIE = "shipsite_session_hint";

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

function hasSessionHint(): boolean {
  try { return typeof document !== 'undefined' && document.cookie.split(';').some(part => part.trim().startsWith(`${HINT_COOKIE}=`)); }
  catch { return false; }
}

function clearSessionHint(): void {
  try { document.cookie = `${HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`; } catch { /* no cookie access */ }
}

function sessionFlags(body: Record<string, unknown>) {
  const data = record(body.data) ? body.data : body;
  return [body.signedIn, body.authenticated, data.signedIn, data.authenticated]
    .filter(flag => flag !== undefined);
}

/** The signed-in user in an account answer, whatever its envelope ({data: …}, signedIn or authenticated). */
export function accountOf(body: unknown): { user: AccountUser; plan: string; subscription: boolean } | null {
  if (!record(body)) return null;
  const data = record(body.data) ? body.data : body;
  const flags = sessionFlags(body);
  if (!flags.length || flags.some(flag => flag !== true)) return null;
  const raw = record(data.user) ? data.user : null;
  const address = raw?.email ?? data.email;
  const email = typeof address === 'string' ? address.trim() : '';
  const name = typeof raw?.name === 'string' ? raw.name.trim() : '';
  if (!email && !name) return null;
  // This response supplies identity, not subscription authorization.
  const plan = 'free';
  return {
    user: { email, name: name || null, picture: typeof raw?.picture === "string" && /^https:\/\//.test(raw.picture) ? raw.picture : null },
    plan,
    subscription: false,
  };
}

type AuthPath = '/api/auth/config' | '/api/auth/me' | '/api/auth/logout';
type AuthReply = { status: number; result: string; body: Record<string, unknown> | null };

// The visitor API uses these exact, slashless paths on the current origin.
// Keep only status and a bounded response category for diagnostics, never
// response text, cookies, account details or OAuth parameters. HTML is evidence
// of an unexpected response, not proof of which deployment layer served it.
async function authJson(path: AuthPath): Promise<AuthReply> {
  const logout = path === '/api/auth/logout';
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  let status = 0;
  try {
    const response = await fetch(path, {
      method: logout ? 'POST' : 'GET', mode: 'same-origin', credentials: 'same-origin',
      headers: logout ? { accept: 'application/json', 'x-requested-with': 'fetch' } : { accept: 'application/json' },
      cache: 'no-store', redirect: 'error', signal: controller.signal,
    });
    status = response.status;
    const media = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
    const kind = media === 'application/json' ? 'json' : media === 'text/html' ? 'html' : media ? 'other' : 'no-type';
    const result = `http-${status}-${kind}`;
    if (response.redirected || !response.ok || kind !== 'json') return { status, result, body: null };
    const body: unknown = await response.json();
    return record(body) ? { status, result, body } : { status, result: `${result}-invalid-object`, body: null };
  } catch (error) {
    const result = controller.signal.aborted ? 'timeout' : error instanceof SyntaxError ? `http-${status}-invalid-json` : 'network-or-redirect';
    return { status, result, body: null };
  } finally {
    window.clearTimeout(timeout);
  }
}

async function readJson(path: '/api/pay/status' | '/api/pay/entitlements'): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(path, { method: 'GET', mode: 'same-origin', credentials: 'same-origin',
      headers: { accept: 'application/json' }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!response.ok || response.redirected || !response.headers.get('content-type')?.includes('application/json')) return null;
    // This marker is added by checkoutHandoff only after site-specific
    // production evidence and acceptance have passed the server gate.
    if (path === '/api/pay/status' && response.headers.get('X-Shipsite-Checkout') !== 'inline-v1') return null;
    const body: unknown = await response.json();
    return record(body) ? body : null;
  } catch { return null; }
}

// The site's exported pages use plain slash-separated slugs. Validate before URL
// normalization so encoded separators, backslashes and dot segments cannot turn
// a page path into an authority or an authentication endpoint. Keep the query
// as page data; never select a destination from a returnTo/next parameter.
export function safeReturnTo(value: string, origin: string): string {
  const path = value.split(/[?#]/, 1)[0];
  if (!/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/i.test(path) || /^\/api(?:\/|$)/i.test(path) ||
      /[\\\x00-\x1f\x7f]/.test(value)) return '/';
  try {
    const page = new URL(value, origin);
    if (page.origin !== origin || page.pathname !== path) return '/';
    // Never replay callback credentials or a nested redirect instruction.
    // Preserve ordinary page parameters and simple local section anchors.
    for (const key of Array.from(page.searchParams.keys())) {
      if (/^(?:returnTo|next|redirect|redirect_uri|code|state|token|access_token|id_token|session_id)$/i.test(key)) {
        page.searchParams.delete(key);
      }
    }
    const anchor = /^#[a-z0-9_-]+$/i.test(page.hash) ? page.hash : '';
    return page.pathname + page.search + anchor;
  } catch { return '/'; }
}

function currentPage(): string {
  const { pathname, search, hash, origin } = window.location;
  return safeReturnTo(pathname + search + hash, origin);
}

function googleSignInHref(page: string): string {
  return `/api/auth/google/start?returnTo=${encodeURIComponent(page)}`;
}

function checkoutReturn() {
  const values = new URLSearchParams(window.location.search).getAll('checkout');
  return values.length === 1 ? values[0] : '';
}

async function readAccount(version: number): Promise<void> {
  // A callback can establish an HttpOnly session without a readable hint.
  // Start both visitor reads immediately, independently of checkout readiness.
  const hinted = hasSessionHint();
  const sessionRequest = authJson('/api/auth/me');
  const configRequest = authJson('/api/auth/config');
  const session = await sessionRequest;
  if (version !== generation) return;
  if (session.status === 401) clearSessionHint();
  const identity = accountOf(session.body);
  if (!identity) {
    const config = await configRequest;
    if (version !== generation) return;
    const signInReady = config.body?.sign_in_ready === true;
    const configResult = !config.body ? config.result : signInReady ? 'ready' :
      config.body.sign_in_ready === false ? 'disabled' : 'invalid-config';
    const flags = session.body ? sessionFlags(session.body) : [];
    // An unreadable session isn't a confirmed logout. In particular, an HTML
    // fallback or a 405 must not masquerade as a successful guest response.
    if (session.status !== 401 && !(flags.length && flags.every(flag => flag === false))) {
      publish({ status: 'unavailable', configResult,
        sessionResult: session.body ? 'invalid-session' : session.result });
      return;
    }
    const guest: Account = { status: 'signed-out', signInReady, configResult,
      sessionResult: session.result, quotes: null };
    publish(guest);
    // Optional sales must not delay Google sign-in or hold up a subsequent
    // session refresh. Never publish late quotes over a newer account.
    if (signInReady && !hinted) {
      void readJson('/api/pay/status').then(status => {
        if (version !== generation || current !== guest || status?.signedIn !== false) return;
        const quotes = quotesOf(status);
        if (quotes) publish({ ...guest, quotes });
      });
    }
    return;
  }
  // Management and already-paid access stay available independently of
  // whether the site is currently accepting new subscriptions.
  const [entitlements, status] = await Promise.all([readJson('/api/pay/entitlements'), readJson('/api/pay/status')]);
  if (version !== generation) return;
  const billing = billingOf(entitlements);
  const returned = checkoutReturn();
  const waiting = !!billing && !billing.period && (billing.state === 'pending' || billing.state === 'processing' ||
    (billing.state === 'none' && ['success', 'completed', 'paid'].includes(returned)));
  const mayBuy = status?.signedIn === true && !!identity.user.email && !!billing && !billing.period && !waiting &&
    !billing.subscription && (billing.state === 'none' || billing.state === 'expired');
  publish({ status: 'signed-in', user: identity.user, billing, waiting,
    subscription: billing?.subscription === true, plan: billing?.period?.plan.tier ?? 'free',
    quotes: mayBuy ? quotesOf(status) : null });
}

/** The account as last read (loading until the first read ends). */
export function accountNow(): Account {
  return current;
}

/** Reads the account again (after a sign-in or sign-out elsewhere on the page). */
export function refreshAccount(): Promise<void> {
  if (pending) return pending;
  const version = ++generation;
  pending = readAccount(version).catch(() => {
    if (version === generation) publish({ status: 'unavailable', sessionResult: 'client-error' });
  }).finally(() => { if (version === generation) pending = null; });
  return pending;
}

/** Ends the session: the Worker clears its cookies, the header shows Sign in again at once. The fetch marker keeps the JSON answer — this is a button that fetches, never a bare link to the API. */
export async function signOut(): Promise<void> {
  const version = ++generation;
  publish(initial);
  pending = (async () => {
    const response = await authJson('/api/auth/logout');
    if (version !== generation) return;
    if (response.body?.ok === true) clearSessionHint();
    // Even a failed POST must be followed by a fresh server session read.
    await readAccount(version);
  })().catch(() => {
    if (version === generation) publish({ status: 'unavailable', sessionResult: 'client-error' });
  }).finally(() => { if (version === generation) pending = null; });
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
    const restored = (event: PageTransitionEvent) => { if (event.persisted) void refreshAccount(); };
    const visible = () => { if (document.visibilityState === 'visible') void refreshAccount(); };
    window.addEventListener('pageshow', restored);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('pageshow', restored);
      document.removeEventListener('visibilitychange', visible);
    };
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
  signIn: "Sign in with Google", comingSoon: "Sign-in unavailable", signOut: "Sign out", manage: "Manage subscription", upgrade: "Upgrade",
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
  return <AccountAreaView {...props} account={useAccount()} />;
}

/** The account area for a given account (what AccountArea renders; a page that already holds the account may use it). */
export function AccountAreaView({ account, layout = "menu", labels, planName, pricingHref = "/pricing/", portalHref = "/api/pay/portal", className }: AccountAreaProps & { account: Account }) {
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
        style={layout === "list" ? look.list : look.area}>
        {ready
          ? <a href={googleSignInHref(here)} data-shipsite-google-login="true" rel="nofollow noopener" style={look.signIn}
              onClick={event => {
                event.currentTarget.href = googleSignInHref(currentPage());
                // Google authorization must not be loaded inside the preview frame.
                if (window.self !== window.top) event.currentTarget.target = '_blank';
              }}>{words.signIn}</a>
          : <button type="button" disabled data-shipsite-google-login="true" style={{ ...look.signIn, ...look.disabled }}>{account.status === "loading" ? words.signIn : words.comingSoon}</button>}
      </div>
    );
  }

  const { user, billing } = account;
  const period = billing?.period;
  const plan = period?.plan.tier ?? 'free';
  const shownPlan = planName?.(plan) ?? (plan === 'free' ? t.free : plan === 'solo' ? t.solo : t.pro);
  const state = billing?.state;
  const notice = !billing ? t.unavailable : waiting ? t.processing : state === 'failed' ? t.failed :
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
        {(['usesPerMonth', 'savedProjects', 'copiesPerMonth'] as const).map(key => <p key={key}>
          {t[key]}: {period.used[key] !== undefined ? `${period.used[key]} / ` : ''}{period.plan.limits[key]}
        </p>)}
      </div>}
      {billing?.subscription
        ? <a href={portalHref === '/api/pay/portal' ? portalHref : '/api/pay/portal'} rel="nofollow" data-shipsite-billing-portal="true" style={look.item}>{words.manage}</a>
        : account.quotes && !here.startsWith('/pricing/') ? <a href={pricingHref} style={look.item}>{words.upgrade}</a> : null}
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
