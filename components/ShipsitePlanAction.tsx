"use client";

import { isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import { getSubscriptionPlan, quoteSubscription } from '@/lib/subscription-plans.mjs';
import { billingWords as t, formatMessage } from '@/lib/ui-strings';
import { accountNow, closeSales, refreshAccount, sameQuote, useAccount, verifyVisitor, type CheckoutQuote } from './AccountArea';

const money = (cents: number) => `$${cents / 100}`;
const tag = /^[a-z0-9][a-z0-9_.-]{0,39}$/i;
let openingCheckout = false;

// Legacy PlanCard and paywall links are input only. Never render a checkout
// href, copy query parameters into checkout, or trust the caller's price text.
export function planFromLink(href: unknown, offerId?: string) {
  if (typeof href !== 'string' || !/^\/api\/pay\/checkout\/?\?/.test(href)) return null;
  try {
    const url = new URL(href, 'https://site.invalid');
    const q = url.searchParams;
    if (url.hash || [...q.keys()].some(key => !['plan', 'product', 'offer'].includes(key))) return null;
    const ids = [...q.getAll('plan'), ...q.getAll('product')];
    if (ids.length !== 1 || q.getAll('offer').length > 1) return null;
    const plan = getSubscriptionPlan(ids[0]);
    if (!plan) return null;
    const explicit = q.get('offer');
    if (explicit && offerId && explicit !== offerId) return null;
    const offer = explicit ?? offerId ?? plan.id;
    if (offer !== plan.id && !(plan.introductory && offer === `${plan.id}-intro`)) return null;
    return { planId: plan.id, introOnly: offer !== plan.id };
  } catch { return null; }
}

function PriceTerms({ planId, quote }: { planId: string; quote?: CheckoutQuote }) {
  const plan = getSubscriptionPlan(planId);
  const standard = quoteSubscription(planId, false);
  if (!plan || !standard) return null;
  const monthly = plan.interval === 'month';
  const introductory = plan.introductory;
  const showOffer = !!introductory && (!quote || quote.introductoryCycles === 1);
  const first = quote?.initialAmountCents ?? (introductory?.amountCents ?? standard.initialAmountCents);
  return <div className="subscription-terms">
    <p><strong>{money(first)}</strong> {monthly ? t.firstMonth : t.firstYear}</p>
    {showOffer && <p>{formatMessage(quote ? t.eligible : t.newCustomer, { regular: money(standard.renewalAmountCents) })}</p>}
    <p>{formatMessage(monthly ? t.renewMonthly : t.renewYearly, { amount: money(standard.renewalAmountCents) })}</p>
  </div>;
}

type ChoiceProps = {
  planId: string;
  introOnly?: boolean;
  moment?: string;
  variant?: string;
  anchor?: boolean;
};

/** All purchase surfaces use the same account snapshot and fresh preflight. */
export function PlanChoice({ planId, introOnly = false, moment = 'page', variant, anchor }: ChoiceProps) {
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const restored = () => setBusy(false);
    window.addEventListener('pageshow', restored);
    return () => { mounted.current = false; window.removeEventListener('pageshow', restored); };
  }, []);
  const plan = getSubscriptionPlan(planId);
  if (!plan) return <p>{t.soon}</p>;
  const quote = account.quotes?.find(item => item.planId === plan.id);
  const signedIn = account.status === 'signed-in';
  const offered = quote && (!introOnly || !signedIn || quote.introductoryCycles === 1);
  const name = plan.tier === 'solo' ? t.solo : t.pro;
  const period = plan.interval === 'month' ? t.monthly : t.yearly;
  const offerId = quote?.introductoryCycles === 1 ? `${plan.id}-intro` : plan.id;
  const label = formatMessage(t.choose, { name, period });

  async function buy(shown: CheckoutQuote) {
    if (openingCheckout || busy || account.status !== 'signed-in' || accountNow() !== account) return;
    openingCheckout = true;
    setBusy(true);
    setError(false);
    let checked = account;
    try {
      // The status endpoint returns the server's account-specific terms. Its
      // guarded inline checkout validates the hosted session against them.
      await refreshAccount(true);
      const latest = accountNow();
      const actual = latest.quotes?.find(item => item.planId === shown.planId);
      if (latest === account || latest.status !== 'signed-in' || latest.user.email !== account.user.email || latest.epoch !== account.epoch ||
          !latest.workerVersion || latest.workerVersion !== account.workerVersion || !actual || !sameQuote(actual, shown) || !mounted.current) throw new Error('quote_changed');
      checked = latest;
      const query = new URLSearchParams({ plan: actual.planId });
      if (actual.introductoryCycles === 1) query.set('offer', `${actual.planId}-intro`);
      const response = await fetch(`/api/pay/checkout?${query}`, {
        mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        headers: { accept: 'application/json', 'X-Shipsite-Checkout': 'inline-v1' },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok || response.redirected || response.headers.get('X-Shipsite-Worker-Version') !== checked.workerVersion ||
          !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) throw new Error('checkout_unavailable');
      const result = await response.json();
      // inline-v1 exposes only the server-validated destination. An unexpected
      // payload (including conflicting terms) is not a valid handoff.
      if (!result || typeof result.redirect !== 'string' || Object.keys(result).length !== 1) throw new Error('invalid_handoff');
      const destination = new URL(result.redirect);
      if (destination.protocol !== 'https:' || destination.username || destination.password ||
          destination.origin === location.origin || !await verifyVisitor(checked) || accountNow() !== checked || !mounted.current) throw new Error('invalid_destination');
      window.location.assign(destination.href);
    } catch {
      const latest = accountNow();
      if (latest === checked || (latest.status === 'signed-in' && latest.user.email === account.user.email)) closeSales(latest);
      if (mounted.current) setError(true);
    } finally {
      openingCheckout = false;
      if (mounted.current) setBusy(false);
    }
  }

  return <div className="subscription-choice" id={anchor ? plan.id : undefined} data-plan={plan.id}>
    <span className="subscription-period">{period}</span>
    <PriceTerms planId={plan.id} quote={signedIn ? quote : undefined} />
    {!offered ? <p className="subscription-soon">{t.soon}</p> : account.status === 'signed-out' && account.signInReady ?
      <a className="return subscription-button" data-shipsite-google-login="true" rel="nofollow noopener"
        onClick={event => { if (window.self !== window.top) event.currentTarget.target = '_blank'; }}
        href={`/api/auth/google/start?returnTo=${encodeURIComponent(`/pricing/#${plan.id}`)}`}>{formatMessage(t.signInChoose, { name, period })}</a> :
      signedIn && quote ? <button type="button" className="return subscription-button" disabled={busy}
        data-shipsite-cta="" data-shipsite-checkout="" data-product={plan.id} data-offer={offerId}
        data-shipsite-offer={offerId} data-shipsite-moment={moment}
        data-shipsite-variant={variant && tag.test(variant) ? variant : undefined}
        onClick={() => void buy(quote)}>{busy ? t.checking : label}</button> : <p>{t.soon}</p>}
    {error && <p role="alert">{t.quoteError}</p>}
  </div>;
}

export function ShipsitePlanAction({ children }: { children: ReactNode }) {
  // Layout.PlanCard passes an action slot. Preserve ordinary free links, but
  // never put an unchecked payment link/button into the static document.
  const link = isValidElement<{ href?: unknown }>(children) && children.type === 'a' ? children.props.href : null;
  const selected = planFromLink(link);
  const free = typeof link === 'string' && ['/', '/#board', '#board', '/pricing/', '/contact/'].includes(link);
  return <div className="ss-plan-action">
    {selected ? <PlanChoice {...selected} /> : free ? children : <p className="ss-plan-terms">{t.soon}</p>}
  </div>;
}
