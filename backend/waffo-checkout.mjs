// Only the authenticated checkout route is shared by the two production hosts.
// Keep the customer portal and all other providers on their own pinned origins.
export const checkoutOrigin = 'https://checkout.waffo.ai';
export const portalOrigin = 'https://pancake.waffo.ai';
export function authenticatedCheckoutOrigin(destination, sessionId) {
  if (typeof destination !== 'string' || typeof sessionId !== 'string' ||
      !/^[A-Za-z0-9_-]+$/.test(sessionId)) return null;
  let url;
  try { url = new URL(destination); } catch { return null; }
  if ((url.origin !== checkoutOrigin && url.origin !== portalOrigin) ||
      url.username || url.password || url.search ||
      !/^#token=[A-Za-z0-9._~-]+={0,2}$/.test(url.hash)) return null;
  const match = /^\/store\/[A-Za-z0-9_-]+\/checkout\/([A-Za-z0-9_-]+)$/.exec(url.pathname);
  return match && match[1] === sessionId ? url.origin : null;
}
