import { authBinding, readSession } from './auth.mjs';
import { productionCheckoutOrigin } from '../lib/checkout-readiness.mjs';

// This module consumes the existing normalized adapter interface, not a
// guessed Waffo HTTP/RPC protocol. An independent server composition root must
// supply the expected binding and trusted readers. Never obtain authority from
// request data, adapter.binding, a JSON environment variable or site config.
const methods = ['readProductionEvidence', 'readCustomer', 'createCheckout', 'createPortal', 'verifyNotification'];
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 256 && value.trim() === value && !/[\x00-\x1f\x7f]/.test(value);

export function subscriptionContext(env, request, authority) {
  const site = authBinding(env, request);
  const adapter = env?.SUBSCRIPTION_ADAPTER;
  const binding = authority?.binding;
  if (!site || site.mode !== 'production' || site.origin !== productionCheckoutOrigin || !binding || !adapter ||
      !methods.every(name => typeof adapter[name] === 'function') || typeof authority.readEvent !== 'function') return null;
  const { projectId, providerId, merchantAccountId, checkoutOrigin, portalOrigin } = binding;
  if (![projectId, providerId, merchantAccountId].every(validId)) return null;
  const scope = Object.freeze({ environment: site.mode, origin: site.origin, projectId, providerId, merchantAccountId });
  for (const [key, value] of Object.entries({ ...scope, checkoutOrigin, portalOrigin })) {
    if (adapter.binding?.[key] !== value) return null;
  }
  for (const origin of [checkoutOrigin, portalOrigin]) {
    if (typeof origin !== 'string') return null;
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.origin !== origin || url.origin === site.origin) return null;
  }
  return { adapter, authority, db: env.DB, scope, key: JSON.stringify(Object.values(scope)), checkoutOrigin, portalOrigin,
    session: () => readSession(request, env) };
}

// Only the signed envelope identifies the event to look up. Never forward
// amounts, customer IDs, status or terms from an inbound body as lookup facts.
export async function authoritativeEvent(ctx, envelope) {
  if (!validId(envelope?.eventId) || !Number.isSafeInteger(envelope.deliveryMs)) return null;
  const age = Date.now() - envelope.deliveryMs;
  if (age < 0 || age > 300000) return null;
  const signal = AbortSignal.timeout(3000);
  const event = await Promise.race([
    ctx.authority.readEvent(ctx.scope, envelope.eventId, { signal }),
    new Promise(resolve => signal.addEventListener('abort', () => resolve(null), { once: true })),
  ]);
  if (!event || event.eventId !== envelope.eventId || !Object.entries(ctx.scope).every(([key, value]) => event[key] === value)) return null;
  for (const key of ['checkoutId', 'subscriptionId', 'customerId', 'userId', 'revision', 'occurredAtMs', 'kind',
    'chargeId', 'settled', 'cycle', 'anchorMs', 'startMs', 'endMs', 'amountCents', 'currency']) {
    if (event[key] !== envelope[key]) return null;
  }
  return event;
}
