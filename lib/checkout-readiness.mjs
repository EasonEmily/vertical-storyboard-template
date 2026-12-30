import { billingTerms, subscriptionPlans } from './subscription-plans.mjs';

// Server-side only. The imported site's display domain and preview URL are
// not production checkout identifiers. This is the recorded production origin.
export const productionCheckoutOrigin = "https://verticalstoryboardtemplate.com";
const maxEvidenceAgeMs = 5 * 60 * 1000;
const queryTimeoutMs = 2000;
const confirmedId = (value) => typeof value === "string" && value.length > 0 && value === value.trim();

// binding: the expected project, provider and merchant IDs from the existing
// server-side site binding, independently of the observed checkout account.
// readProductionEvidence: a server-only reader of the trusted production
// source, normalized to one snapshot for that exact project/origin/account.
// It must not infer the individual confirmations from generic account health,
// local route existence, or client input. checkedAtMs is when the source
// verified the snapshot, not when a cached record was read or normalized.
function catalogMatches(rows) {
  const expected = subscriptionPlans.flatMap(plan => plan.introductory
    ? [billingTerms(plan.id, false), billingTerms(plan.id, true)] : [billingTerms(plan.id, false)]);
  return Array.isArray(rows) && rows.length === expected.length && expected.every(terms =>
    rows.filter(row => row && typeof row === 'object' && !Array.isArray(row) &&
      Object.keys(row).length === Object.keys(terms).length &&
      Object.entries(terms).every(([key, value]) => Object.hasOwn(row, key) && row[key] === value)).length === 1);
}

export async function getCheckoutReadiness({ environment, requestOrigin, publicSalesAllowed, binding, readProductionEvidence, readReleaseEvidence, versionId } = {}) {
  let sharedAccountAvailable = null;
  const closed = (reason) => ({ publicSalesAllowed: false, purchasable: false, reason, sharedAccountAvailable });
  if (environment !== "production" || requestOrigin !== productionCheckoutOrigin) return closed("not_site_production");
  if (publicSalesAllowed !== true) return closed("public_sales_disabled");

  let timeout;
  try {
    const { projectId, providerId, merchantAccountId } = binding ?? {};
    if (![projectId, providerId, merchantAccountId, versionId].every(confirmedId) || typeof readProductionEvidence !== "function" ||
        typeof readReleaseEvidence !== 'function' || readProductionEvidence === readReleaseEvidence) {
      return closed("trusted_source_missing");
    }

    const scope = Object.freeze({ environment: "production", origin: productionCheckoutOrigin, projectId, providerId, merchantAccountId });
    const controller = new AbortController();
    const deadline = new Promise((resolve) => {
      timeout = setTimeout(() => {
        resolve(null);
        controller.abort();
      }, queryTimeoutMs);
    });
    const result = await Promise.race([Promise.all([
      readProductionEvidence(scope, { signal: controller.signal }),
      readReleaseEvidence(scope, { signal: controller.signal, versionId }),
    ]), deadline]);
    const [evidence, release] = result ?? [];
    if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence) || !release ||
        typeof release !== 'object' || Array.isArray(release) || release === evidence) return closed('evidence_unavailable');
    const releaseAge = Date.now() - release.checkedAtMs;
    if (!Number.isSafeInteger(release.checkedAtMs) || releaseAge < 0 || releaseAge > maxEvidenceAgeMs ||
        !Object.entries(scope).every(([key, value]) => release[key] === value) || release.versionId !== versionId ||
        release.loginVerified !== true || release.acceptanceReleased !== true || release.dependenciesApproved !== true ||
        release.migrationVerified !== true || release.editorVerified !== true || release.lifecycleVerified !== true ||
        release.freePathsVerified !== true) return closed('release_unconfirmed');
    const { checkedAtMs } = evidence;
    const age = Date.now() - checkedAtMs;
    if (!Number.isSafeInteger(checkedAtMs) || age < 0 || age > maxEvidenceAgeMs) return closed("evidence_stale_or_invalid");
    if (typeof evidence.sharedAccountAvailable === "boolean") sharedAccountAvailable = evidence.sharedAccountAvailable;

    if (evidence.environment !== scope.environment || evidence.origin !== scope.origin || evidence.projectId !== scope.projectId) {
      return closed("site_scope_mismatch");
    }
    if (evidence.providerId !== scope.providerId || evidence.merchantAccountId !== scope.merchantAccountId || evidence.merchantOwnershipConfirmed !== true) {
      return closed("merchant_unconfirmed_or_mismatched");
    }
    if (sharedAccountAvailable !== true || evidence.productionCheckoutAvailable !== true ||
        !confirmedId(binding.checkoutOrigin) || evidence.checkoutOrigin !== binding.checkoutOrigin) return closed('production_checkout_unconfirmed');
    if (evidence.productionPortalAvailable !== true || !confirmedId(binding.portalOrigin) ||
        evidence.portalOrigin !== binding.portalOrigin) return closed('production_portal_unconfirmed');
    if (evidence.providerWebhookRegistered !== true || evidence.webhookUrl !== `${scope.origin}/api/pay/webhook`) return closed('provider_webhook_unconfirmed');
    if (!catalogMatches(evidence.catalog)) return closed('catalog_mismatch');
    if (evidence.acceptanceReleased !== true) return closed('acceptance_not_released');
    return { publicSalesAllowed: true, purchasable: true, reason: 'ready', sharedAccountAvailable };
  } catch {
    return closed("evidence_unavailable");
  } finally {
    clearTimeout(timeout);
  }
}
