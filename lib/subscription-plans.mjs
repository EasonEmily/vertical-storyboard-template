// Site plan keys, not provider product or price IDs. Money is in USD cents.
export const subscriptionCurrency = "USD";

const soloLimits = Object.freeze({ framesPerBoard: 6, usesPerMonth: 40, savedProjects: 20, copiesPerMonth: 20, folders: 0, presets: 0 });
const proLimits = Object.freeze({ framesPerBoard: 6, usesPerMonth: 120, savedProjects: 80, copiesPerMonth: 80, folders: 20, presets: 12 });

export const subscriptionPlans = Object.freeze([
  Object.freeze({ id: "solo-monthly", tier: "solo", interval: "month", currency: subscriptionCurrency, renewalAmountCents: 500,
    introductory: Object.freeze({ amountCents: 300, cycles: 1, eligibility: "eligible-new-customer" }), limits: soloLimits }),
  Object.freeze({ id: "solo-yearly", tier: "solo", interval: "year", currency: subscriptionCurrency, renewalAmountCents: 5000,
    introductory: null, limits: soloLimits }),
  Object.freeze({ id: "pro-monthly", tier: "pro", interval: "month", currency: subscriptionCurrency, renewalAmountCents: 900,
    introductory: null, limits: proLimits }),
  Object.freeze({ id: "pro-yearly", tier: "pro", interval: "year", currency: subscriptionCurrency, renewalAmountCents: 9000,
    introductory: null, limits: proLimits }),
]);

export function getSubscriptionPlan(planId) {
  return subscriptionPlans.find((plan) => plan.id === planId) ?? null;
}

export function billingTerms(planId, eligible) {
  const quote = quoteSubscription(planId, eligible);
  return quote && Object.freeze({ ...quote, intervalCount: 1, quantity: 1, trialDays: 0, autoRenew: true });
}

// For actual checkout, compute eligibility from trusted account/subscription
// history on the server. A browser quote, offer ID or request flag is not proof.
export function quoteSubscription(planId, eligibleNewCustomer = false) {
  const plan = getSubscriptionPlan(planId);
  if (!plan) return null;
  const introductory = eligibleNewCustomer === true ? plan.introductory : null;
  return {
    planId: plan.id,
    currency: plan.currency,
    interval: plan.interval,
    initialAmountCents: introductory?.amountCents ?? plan.renewalAmountCents,
    renewalAmountCents: plan.renewalAmountCents,
    introductoryCycles: introductory?.cycles ?? 0,
  };
}
