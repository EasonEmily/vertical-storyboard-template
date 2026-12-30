import { withPancake } from './backend/waffo.mjs';
import { visitorAuth } from './backend/visitor-auth.mjs';
import {inbox} from './backend/inbox.mjs';
import { createSubscriptionHandler } from './backend/subscriptions.mjs';
import siteConfig from './lib/site-config.json' with { type: 'json' };

const subscriptions = createSubscriptionHandler({ publicSalesAllowed: siteConfig.publicSalesAllowed });
// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
const cspManifestCache = new WeakMap();

// The site's analytics report through its own Content-Security-Policy. A
// feature that reaches another host (sign-in, payments, a model download)
// adds that host to the header's connect-src or script-src; the measurement
// hosts stay beside it, whatever else the header names. Pitch Changer
// (2026-12-10): the build that turned sign-in on wrote `connect-src 'self'`
// plus Google's sign-in hosts, and every GA4 and Plausible hit was refused
// while the page still carried both tags. withMeasurementHosts runs on the
// final header, so the header can grow anywhere above it. A directive the
// header leaves out allows everything already; with default-src only, the
// directive is spelled out from it. Must stay a superset of what
// shared/measurement-csp.ts reads on the live page.
const PLAUSIBLE_ORIGIN = "https://plausible.shipsolo.io";
const MEASUREMENT_SCRIPT_HOSTS = [
  "https://www.googletagmanager.com", "https://*.googletagmanager.com",
  "https://www.google-analytics.com", "https://*.google-analytics.com",
  "https://www.clarity.ms", "https://*.clarity.ms",
  "https://static.cloudflareinsights.com",
  "https://plausible.io",
  PLAUSIBLE_ORIGIN,
];
const MEASUREMENT_CONNECT_HOSTS = [
  // Plausible reports events to the same origin as its script host.
  ...MEASUREMENT_SCRIPT_HOSTS,
  "https://*.analytics.google.com", "https://www.google.com",
  "https://cloudflareinsights.com",
];

/** `policy` with the measurement hosts (plus `extraHosts`: the site's own Plausible and ad hosts from csp.json) in its connect-src and script-src. */
export function withMeasurementHosts(policy, extraHosts = [], production = true) {
  const parts = String(policy ?? "").split(";").map((part) => part.trim()).filter(Boolean);
  const named = (name) => parts.findIndex((part) => part.split(/\s+/)[0].toLowerCase() === name);
  const fallback = named("default-src");
  const manifestHosts = extraHosts.filter((host) => /^https:\/\/[a-z0-9*.-]+$/i.test(String(host)));
  const directives = [
    ["connect-src", [...MEASUREMENT_CONNECT_HOSTS, ...manifestHosts]],
    ["script-src", [...MEASUREMENT_SCRIPT_HOSTS, ...manifestHosts]],
  ];
  // An explicit script-src-elem overrides script-src for dynamically inserted
  // scripts. Keep its narrower allowlist and never create an override.
  if (production && named("script-src-elem") >= 0) {
    directives.push(["script-src-elem", [PLAUSIBLE_ORIGIN]]);
  }
  for (const [directive, hosts] of directives) {
    let at = named(directive);
    if (at < 0) {
      if (fallback < 0) continue;
      parts.push(`${directive} ${parts[fallback].split(/\s+/).slice(1).join(" ")}`.trim());
      at = parts.length - 1;
    }
    const [name, ...sources] = parts[at].split(/\s+/);
    const kept = sources.filter((source) => source.toLowerCase() !== "'none'");
    const have = new Set(kept.map((source) => source.toLowerCase()));
    const added = hosts.filter((host) => !have.has(host.toLowerCase()) && have.add(host.toLowerCase()));
    if (!added.length && kept.length === sources.length) continue;
    parts[at] = [name, ...(kept.length || added.length ? [...kept, ...added] : ["'none'"])].join(" ");
  }
  return parts.join("; ");
}

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

export function publicHostRedirect(request, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production" || !["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  let site;
  try { site = new URL(env.NEXT_PUBLIC_SITE_URL); } catch { return null; }
  if (site.protocol !== "https:" || site.port || site.pathname !== "/" || url.port || url.protocol !== "https:" ||
      !site.hostname.includes(".") || /(?:^|\.)(?:workers\.dev|pages\.dev|localhost)$/.test(site.hostname)) return null;
  const twin = site.hostname.startsWith("www.") ? site.hostname.slice(4) : "www." + site.hostname;
  if (url.hostname !== twin || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$|^\/(?:robots\.txt|sitemap\.xml)$/i.test(url.pathname) ||
      /\/(?:api|auth|oauth|callback|login|logout|sign-?in|sign-?up|account|billing|checkout|pay|payment|webhook|admin)(?:\/|$)/i.test(url.pathname) ||
      /(?:^|[?&])(?:code|token|state|session_id)=/i.test(url.search)) return null;
  url.hostname = site.hostname;
  return url.href;
}

// Keep only public content-addressed styles at the edge. Never substitute a
// different version for a replay, or cache the HTML of a missing asset.
async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

// POST /api/_site/events is served by this Worker, never by Pages Functions.
// The kit posts one {name, path, props, sid}. Visits are page_view rows whose
// props.entrance is true, so filtering must keep that flag for a first external
// or direct landing and must keep a validated site_version_id. The beacon's
// Referer header is the current page, so it is not used to clear entrance.
// Aggregate mode (runtimePrivacy.analytics in lib/site-config.json) stores no
// sid and no visitor identifier. Drop raw URLs, query strings, and identifiers.
// x-shipsite-probe: 1, x-shipsite-qa-visit, and automation signals set probe=1.
const EVENT_NAME = /^[a-z][a-z0-9_]{1,39}$/;
const SERVER_ONLY_EVENTS = new Set([
  "purchase", "refund", "paid_task", "checkout_started", "checkout_completed",
  "checkout_expired", "payment_failed",
]);
const SITE_VERSION = /^ver_[A-Za-z0-9_.-]{1,124}$/;
const UTM_VALUE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const PLACEMENT = /^bl_[0-9a-f]{8}-[0-9a-f]{3}$/;
const TOKEN = /^[a-z0-9][a-z0-9_.-]{0,39}$/;
const VARIANT = /^[a-z0-9][a-z0-9_.,:-]{0,79}$/;
const FMT = /^[a-z0-9][a-z0-9+._-]{0,39}$/;
const FORMAT = /^[a-z0-9][a-z0-9_.-]{0,19}$/;
const MEASUREMENT_MODE = siteConfig.runtimePrivacy?.analytics ?? "aggregate";
// Only published page paths are safe to retain; arbitrary path segments can be identifiers.
const EVENT_PATHS = new Set(siteConfig.routes.flatMap(({ path }) => [path, cspRouteKey(path)]));
const eventHits = new Map();
const eventsSchema = new WeakMap();

function eventJson(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function marked(value) {
  return value === 1 || value === true || (typeof value === "string" && /^(1|true)$/i.test(value.trim()));
}

function privacyOptOut(request, body) {
  // This site's aggregate sender needs no consent field. Never override an
  // explicit refusal or enable collection under a different privacy policy.
  if (MEASUREMENT_MODE !== "aggregate" || siteConfig.runtimePrivacy?.requiresConsent === true) return true;
  if ([body.consent, body.props?.consent].some((value) => value !== undefined && !marked(value))) return true;
  const dnt = (request.headers.get("dnt") || "").trim().toLowerCase();
  const gpc = (request.headers.get("sec-gpc") || "").trim();
  return dnt === "1" || dnt === "yes" || gpc === "1";
}

function automationSignal(request, props, name) {
  if (request.headers.get("x-shipsite-probe") === "1") return true;
  if (request.headers.has("x-shipsite-qa-visit")) return true;
  const ua = request.headers.get("user-agent") || "";
  if (/HeadlessChrome|Playwright|Puppeteer|PhantomJS|Selenium|webdriver/i.test(ua)) return true;
  if (/^(?:probe|smoke|deploy_probe)_/.test(name)) return true;
  if ([props.self_test, props.own_or_test, props.ownOrTest, props.is_test, props.qa_probe, props.probe, props.synthetic, props.test].some(marked)) return true;
  const live = props.livemode;
  if (live === false || live === 0 || /^(?:false|0)$/i.test(String(live ?? "").trim())) return true;
  if (/^(?:test|sandbox)$/i.test(String(props.mode ?? "").trim())) return true;
  if ([props.test_run_id, props.testRunId].some((value) => typeof value === "string" && value.trim())) return true;
  return false;
}

function plainHost(value) {
  if (typeof value !== "string") return "";
  let host = value.trim().toLowerCase();
  if (host.endsWith(".")) host = host.slice(0, -1);
  if (!host || host.length > 253) return "";
  if (host.includes(":") || host.includes("/") || host.includes("?") || host.includes("#") || host.includes("@") || host.includes(" ") || host.includes("%")) return "";
  const labels = host.split(".");
  const labelOk = (label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
  return labels.length && labels.every(labelOk) ? host : "";
}

function cleanPath(value) {
  if (typeof value !== "string" || !value.trim()) return "/";
  let path = value.trim();
  if (/^https?:\/\//i.test(path)) {
    try { path = new URL(path).pathname || "/"; } catch { return "/"; }
  }
  const query = path.indexOf("?");
  const hash = path.indexOf("#");
  const cut = query < 0 ? hash : hash < 0 ? query : Math.min(query, hash);
  if (cut >= 0) path = path.slice(0, cut);
  try { path = decodeURIComponent(path); } catch { return "/"; }
  if (!path.startsWith("/")) path = `/${path}`;
  return EVENT_PATHS.has(path) ? path : "/";
}

function token(value, pattern = TOKEN) {
  if (typeof value !== "string") return "";
  const text = value.trim().toLowerCase();
  return pattern.test(text) ? text : "";
}

function finiteNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 1e12 ? value : undefined;
}

function requestHost(request) {
  try { return new URL(request.url).hostname.toLowerCase(); } catch { return ""; }
}

export function sanitizeSiteEvent(body, request) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!EVENT_NAME.test(name)) return { error: "invalid_name", status: 400 };
  if (SERVER_ONLY_EVENTS.has(name)) return { error: "refused", status: 400 };
  const raw = body?.props && typeof body.props === "object" && !Array.isArray(body.props) ? body.props : {};
  const props = {};
  const event = { name, path: cleanPath(body.path), props, sid: "" };
  if (typeof raw.site_version_id === "string" && SITE_VERSION.test(raw.site_version_id)) {
    props.site_version_id = raw.site_version_id;
  }
  if (automationSignal(request, raw, name)) props.probe = 1;
  if (name === "page_view") {
    // Only the kit knows whether this is the first navigation, a reload or
    // history traversal. Never infer an entrance from the beacon's Referer.
    if (raw.entrance !== true) return event;
    const direct = raw.referrer == null || raw.referrer === "";
    const referrer = plainHost(raw.referrer);
    const host = plainHost(requestHost(request));
    if (!direct && (!referrer || !host || referrer === host)) return event;
    props.entrance = true;
    if (referrer) props.referrer = referrer;
    // Match the kit: attribution requires a valid source, and content is
    // exclusively a Shipsite placement, never arbitrary campaign text.
    for (const key of ["utm_source", "utm_medium", "utm_campaign"]) {
      if (key !== "utm_source" && !props.utm_source) break;
      const tag = raw[key];
      if (typeof tag === "string" && UTM_VALUE.test(tag)) props[key] = tag.toLowerCase();
    }
    if (props.utm_source && typeof raw.utm_content === "string" && PLACEMENT.test(raw.utm_content)) {
      props.utm_content = raw.utm_content;
    }
    return event;
  }
  if (marked(raw.retry)) props.retry = true;
  for (const key of ["offer_id", "moment", "plan_id", "reason", "where", "sample", "demo", "source", "plan", "offer", "outcome", "next", "lane", "use"]) {
    const value = token(raw[key]);
    if (value) props[key] = value;
  }
  const variant = token(raw.variant, VARIANT);
  if (variant) props.variant = variant;
  const fmt = token(raw.fmt, FMT);
  if (fmt) props.fmt = fmt;
  const format = token(raw.format, FORMAT);
  if (format) props.format = format;
  for (const key of ["ms", "dur_s", "kbps", "amount_usd", "tempo_gap_pct", "key_dist_st", "megapixels"]) {
    const number = finiteNumber(raw[key]);
    if (number !== undefined) props[key] = number;
  }
  return event;
}

function rateLimited(request) {
  const qa = request.headers.get("x-shipsite-qa-visit");
  const ip = request.headers.get("cf-connecting-ip") || "";
  const key = qa ? `qa:${qa.slice(0, 80)}` : ip ? `ip:${ip}` : "anon";
  const now = Date.now();
  const recent = (eventHits.get(key) || []).filter((at) => now - at < 60000);
  if (recent.length >= 300) {
    eventHits.set(key, recent);
    return true;
  }
  recent.push(now);
  eventHits.set(key, recent);
  if (eventHits.size > 2000) eventHits.delete(eventHits.keys().next().value);
  return false;
}

function newEventId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return `evt_${hex}`;
}

function ensureEventsSchema(db) {
  let pending = eventsSchema.get(db);
  if (!pending) {
    pending = (async () => {
      try {
        await db.prepare("CREATE TABLE IF NOT EXISTS shipsite_events (id TEXT PRIMARY KEY, name TEXT, path TEXT, props TEXT, occurred_at TEXT, sid TEXT)").run();
      } catch { /* migrations already own an existing table */ }
      try {
        const info = await db.prepare("PRAGMA table_info(shipsite_events)").all();
        const rows = Array.isArray(info) ? info : info?.results || [];
        if (rows.length && !rows.some((col) => col.name === "sid")) {
          await db.prepare("ALTER TABLE shipsite_events ADD COLUMN sid TEXT").run();
        }
      } catch { /* sid repair is best-effort and never blocks a new visit */ }
      try {
        await db.prepare("CREATE INDEX IF NOT EXISTS shipsite_events_occurred_at ON shipsite_events(occurred_at)").run();
      } catch { /* index is optional */ }
    })();
    eventsSchema.set(db, pending);
  }
  return pending;
}

export async function handleSiteEvents(request, env) {
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } });
  }
  let body;
  try {
    const raw = await request.text();
    if (!raw || raw.length > 8192) return eventJson({ ok: false, error: "invalid_body" }, 400);
    body = JSON.parse(raw);
  } catch {
    return eventJson({ ok: false, error: "invalid_body" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return eventJson({ ok: false, error: "invalid_body" }, 400);
  const event = sanitizeSiteEvent(body, request);
  if (event.error) return eventJson({ ok: false, error: event.error }, event.status || 400);
  if (privacyOptOut(request, body)) return eventJson({ ok: true });
  if (rateLimited(request)) return eventJson({ ok: false, error: "rate_limited" }, 429);
  if (!env?.DB?.prepare) return eventJson({ ok: false, error: "unavailable" }, 503);
  try {
    await ensureEventsSchema(env.DB);
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(newEventId(), event.name, event.path, JSON.stringify(event.props), new Date().toISOString(), event.sid)
      .run();
  } catch {
    return eventJson({ ok: false, error: "unavailable" }, 503);
  }
  return eventJson({ ok: true });
}

export default {
  async fetch(request, env, ctx) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    const canonical = publicHostRedirect(request, env);
    if (canonical) return Response.redirect(canonical, 308);
    const url=new URL(request.url);
    if (url.pathname === "/api/_site/events" || url.pathname === "/api/_site/events/") return handleSiteEvents(request, env);
    if (url.pathname.startsWith('/api/auth/')) return visitorAuth(request, env);
    if (url.pathname.startsWith('/api/pay/')) {
      try { return await subscriptions(request, await withPancake(env)); }
      catch { return Response.json({error:'checkout_unavailable'},{status:503,headers:{'Cache-Control':'private, no-store'}}); }
    }
    if(url.pathname.startsWith('/api/')) return inbox(request,env);
    const response = await retainedStyle(request, await env.ASSETS.fetch(request), env, ctx);
    const headers = new Headers(response.headers);
    if(env.SHIPSITE_ENVIRONMENT!=="production") headers.set("X-Robots-Tag","noindex, nofollow");
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const policy = headers.get("Content-Security-Policy") ?? "";
    if (/(^|;)\s*(connect-src|script-src(?:-elem)?|default-src)(?=\s|;|$)/i.test(policy) && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      headers.set("Content-Security-Policy", withMeasurementHosts(policy, Array.isArray(manifest?.hosts) ? manifest.hosts : [], env.SHIPSITE_ENVIRONMENT === "production"));
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
};
