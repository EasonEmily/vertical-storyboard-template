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
export async function getCheckoutReadiness({ environment, requestOrigin, publicSalesAllowed, binding, readProductionEvidence } = {}) {
  let sharedAccountAvailable = null;
  const closed = (reason) => ({ purchasable: false, reason, sharedAccountAvailable });
  if (environment !== "production" || requestOrigin !== productionCheckoutOrigin) return closed("not_site_production");
  if (publicSalesAllowed !== true) return closed("public_sales_disabled");

  let timeout;
  try {
    const { projectId, providerId, merchantAccountId } = binding ?? {};
    if (![projectId, providerId, merchantAccountId].every(confirmedId) || typeof readProductionEvidence !== "function") {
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
    const evidence = await Promise.race([readProductionEvidence(scope, { signal: controller.signal }), deadline]);
    if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) return closed("evidence_unavailable");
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
    if (evidence.productionCheckoutAvailable !== true) return closed("production_checkout_unconfirmed");
    if (evidence.providerWebhookRegistered !== true) return closed("provider_webhook_unconfirmed");
    if (evidence.acceptanceReleased !== true) return closed("acceptance_not_released");
    return { purchasable: true, reason: "ready", sharedAccountAvailable };
  } catch {
    return closed("evidence_unavailable");
  } finally {
    clearTimeout(timeout);
  }
}
