import { getCheckoutReadiness } from "./checkout-readiness.mjs";

// Platform-owned. Wrap the site's existing fetch handler, not the provider client.
// getServerOptions receives only Worker bindings, never the inbound request. It
// supplies the expected site binding, sales policy and trusted evidence reader.
export function checkoutHandoff(handle, { getServerOptions } = {}) {
  return async function (request, env, ctx) {
    const url = new URL(request.url);
    const route = /^\/api\/pay\/(status|checkout)\/?$/.exec(url.pathname)?.[1];
    if (!route) return handle.call(this, request, env, ctx);

    const reply = (value, status) => Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
    const failed = () => reply({ error: 'checkout_unavailable', publicSalesAllowed: false, purchasable: false }, 503);
    try {
      const readiness = await getCheckoutReadiness({
        ...getServerOptions?.(env),
        environment: env?.SHIPSITE_ENVIRONMENT,
        requestOrigin: url.origin,
      });
      // Both direct navigation and the inline handoff require fresh evidence.
      if (readiness.publicSalesAllowed !== true || readiness.purchasable !== true) return failed();
      const response = await handle.call(this, request, env, ctx);
      if (route === "status") {
        const copy = new Response(response.body, response);
        copy.headers.set("Cache-Control", "private, no-store");
        copy.headers.delete("X-Shipsite-Checkout");
        if (request.method === "GET" && response.ok && response.headers.get("content-type")?.includes("application/json")) {
          copy.headers.set("X-Shipsite-Checkout", "inline-v1");
        }
        return copy;
      }
      if (request.method !== "GET" || request.headers.get("X-Shipsite-Checkout") !== "inline-v1") {
        const copy = new Response(response.body, response);
        copy.headers.set("Cache-Control", "private, no-store");
        return copy;
      }
      if (response.status >= 400) return response;
      const destination = response.headers.get("Location");
      if (![301, 302, 303, 307, 308].includes(response.status) || !destination) return failed();
      const next = new URL(destination, url);
      if (next.protocol !== "https:" || next.username || next.password ||
          (next.origin === url.origin && /^\/api\/pay\/checkout\/?$/.test(next.pathname))) return failed();
      // Preserve session cookies (including the sign-in state), never the provider's error body.
      const out = reply({ redirect: next.href }, 200);
      if (response.headers.has("Set-Cookie")) {
        const cookies = response.headers.getSetCookie?.() ?? response.headers.getAll("Set-Cookie");
        for (const cookie of cookies) out.headers.append("Set-Cookie", cookie);
      }
      return out;
    } catch {
      return failed();
    }
  };
}
