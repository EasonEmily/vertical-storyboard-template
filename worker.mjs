import {inbox} from './backend/inbox.mjs';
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
const MEASUREMENT_SCRIPT_HOSTS = [
  "https://www.googletagmanager.com", "https://*.googletagmanager.com",
  "https://www.google-analytics.com", "https://*.google-analytics.com",
  "https://www.clarity.ms", "https://*.clarity.ms",
  "https://static.cloudflareinsights.com",
  "https://plausible.io",
  "https://plausible.shipsolo.io",
];
const MEASUREMENT_CONNECT_HOSTS = [
  ...MEASUREMENT_SCRIPT_HOSTS,
  "https://*.analytics.google.com", "https://www.google.com",
  "https://cloudflareinsights.com",
  // Plausible reports events to the same origin as its script host.
  "https://plausible.shipsolo.io",
];

/** `policy` with the measurement hosts (plus `extraHosts`: the site's own Plausible and ad hosts from csp.json) in its connect-src and script-src. */
export function withMeasurementHosts(policy, extraHosts = []) {
  const parts = String(policy ?? "").split(";").map((part) => part.trim()).filter(Boolean);
  const named = (name) => parts.findIndex((part) => part.split(/\s+/)[0].toLowerCase() === name);
  const fallback = named("default-src");
  for (const [directive, hosts] of [["connect-src", MEASUREMENT_CONNECT_HOSTS], ["script-src", MEASUREMENT_SCRIPT_HOSTS]]) {
    let at = named(directive);
    if (at < 0) {
      if (fallback < 0) continue;
      parts.push(`${directive} ${parts[fallback].split(/\s+/).slice(1).join(" ")}`.trim());
      at = parts.length - 1;
    }
    const [name, ...sources] = parts[at].split(/\s+/);
    const kept = sources.filter((source) => source.toLowerCase() !== "'none'");
    const have = new Set(kept.map((source) => source.toLowerCase()));
    const added = [...hosts, ...extraHosts.filter((host) => /^https:\/\/[a-z0-9*.-]+$/i.test(String(host)))].filter((host) => !have.has(host.toLowerCase()) && have.add(host.toLowerCase()));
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

const SERVER_EVENT_NAMES = new Set(["purchase", "refund", "paid_task", "checkout_started", "checkout_completed", "checkout_expired", "payment_failed"]);
const EVENT_ALIASES = {
  tool_start: "task_start", tool_run: "task_start", result: "task_complete", tool_result: "task_complete",
  result_produced: "task_complete", checkout: "cta_click", checkout_click: "cta_click", buy_click: "cta_click",
  upgrade_click: "cta_click", upgrade_clicked: "cta_click", download: "export", task_failure: "task_error",
  checkout_start: "checkout_started", limit_reached: "paywall_shown", upgrade_prompt_shown: "paywall_shown",
};
const EVENT_NAME = /^[a-z][a-z0-9_]{1,39}$/;
const SITE_VERSION = /^ver_[a-zA-Z0-9_.-]{1,124}$/;
const UTM_LABEL = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const UTM_PLACEMENT = /^bl_[0-9a-f]{8}-[0-9a-f]{3}$/;
const SHORT_TAG = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const MOMENTS = new Set(["wait", "limit", "result", "export", "return", "page"]);
const PLANNED_NUMBERS = new Set(["ms", "dur_s", "kbps", "megapixels", "tempo_gap_pct", "key_dist_st"]);
const DROP_KEYS = new Set(["sid", "email", "ip", "user", "userid", "user_id", "visitor", "visitor_id", "cookie", "token", "password", "secret", "query", "url", "href", "search", "gclid", "fbclid", "msclkid", "ttclid", "order_id", "task_id", "debit_id", "provider", "amount", "amount_usd", "attempt_id", "ref", "sfr", "landing", "test_run_id", "testrunid"]);
// lib/site-config.json runtimePrivacy.analytics is aggregate and requiresConsent is false.
// Resolved the same way as lib/shipsite-measure-mode.js.
const RUNTIME_PRIVACY = { analytics: "aggregate", requiresConsent: false };
const eventHits = new Map();

function measurementMode() {
  const policy = RUNTIME_PRIVACY;
  if (policy.analytics === "none") return "none";
  if (policy.analytics === "session" && policy.requiresConsent === true) return "session";
  return "aggregate";
}

function jsonResponse(status, body) {
  return new Response(body == null ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

function noStore() {
  return new Response(null, { status: 204, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}

function headerIs1(request, name) {
  const value = (request.headers.get(name) || "").trim().toLowerCase();
  return value === "1" || value === "true";
}

function privacyOptOut(request) {
  const dnt = (request.headers.get("dnt") || request.headers.get("x-do-not-track") || "").trim().toLowerCase();
  return dnt === "1" || dnt === "yes" || headerIs1(request, "sec-gpc");
}

function canonicalEventName(name) {
  return Object.prototype.hasOwnProperty.call(EVENT_ALIASES, name) ? EVENT_ALIASES[name] : name;
}

function marked(value) {
  return value === 1 || value === true || (typeof value === "string" && (value.trim() === "1" || value.trim().toLowerCase() === "true"));
}

function automationName(name) {
  return name.startsWith("probe_") || name.startsWith("smoke_") || name.startsWith("deploy_probe_");
}

function clientAutomation(props, name) {
  if (automationName(name)) return true;
  if (!props || typeof props !== "object") return false;
  if ([props.probe, props.webdriver, props.automated, props.synthetic, props.self_test, props.own_or_test, props.ownOrTest, props.is_test, props.qa_probe, props.test].some(marked)) return true;
  if (props.livemode === false || props.livemode === 0) return true;
  if (typeof props.livemode === "string" && (props.livemode.trim() === "0" || props.livemode.trim().toLowerCase() === "false")) return true;
  if (typeof props.mode === "string" && (props.mode.trim().toLowerCase() === "test" || props.mode.trim().toLowerCase() === "sandbox")) return true;
  return [props.test_run_id, props.testRunId].some((value) => typeof value === "string" && value.trim());
}

function isQueryOrUrl(value) {
  return typeof value === "string" && (value.includes("://") || value.includes("?") || value.includes("&") || value.includes("=") || value.includes("@") || value.includes("#") || value.trim().startsWith("//"));
}

function ownHost(request) {
  try { return new URL(request.url).hostname.toLowerCase(); } catch { return ""; }
}

function hostFrom(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 300) return "";
  for (let i = 0; i < trimmed.length; i += 1) if (trimmed.charCodeAt(i) <= 32) return "";
  let host = trimmed;
  if (trimmed.includes("://") || trimmed.startsWith("//") || trimmed.includes("/") || trimmed.includes("?") || trimmed.includes("#") || trimmed.includes(String.fromCharCode(92))) {
    try {
      host = new URL(trimmed.includes("://") || trimmed.startsWith("//") ? trimmed : `https://${trimmed}`).hostname;
    } catch { return ""; }
  }
  host = host.toLowerCase();
  if (host.endsWith(".")) host = host.slice(0, -1);
  if (!host || host.length > 253 || host.includes(":") || host.split(".").length < 2) return "";
  if (!/[a-z]/.test(host) || !/^[a-z0-9.-]+$/.test(host)) return "";
  if (host.split(".").some((label) => !label || label.length > 63 || label.startsWith("-") || label.endsWith("-"))) return "";
  if (/^[0-9.]+$/.test(host)) return "";
  return host;
}

function cleanUtm(value) {
  if (typeof value !== "string" || isQueryOrUrl(value)) return "";
  const tag = value.trim().toLowerCase();
  return UTM_LABEL.test(tag) ? tag : "";
}

function cleanPlacement(value) {
  if (typeof value !== "string" || isQueryOrUrl(value)) return "";
  const tag = value.trim().toLowerCase();
  return UTM_PLACEMENT.test(tag) ? tag : "";
}

function cleanPath(value) {
  if (typeof value !== "string") return null;
  let raw = value.trim();
  if (!raw || raw.length > 500) return null;
  if (raw.includes("://") || raw.startsWith("//")) {
    try { raw = new URL(raw).pathname || "/"; } catch { return null; }
  }
  const hash = raw.indexOf("#");
  if (hash >= 0) raw = raw.slice(0, hash);
  const query = raw.indexOf("?");
  if (query >= 0) raw = raw.slice(0, query);
  const slash = String.fromCharCode(92);
  if (!raw.startsWith("/") || raw.length > 256 || raw.includes(slash) || raw.includes("..") || raw.includes("//")) return null;
  let path = raw;
  try { path = decodeURIComponent(raw); } catch { return null; }
  if (!path.startsWith("/") || path.length > 256 || path.includes("..") || path.includes(slash) || path.includes("?") || path.includes("//") || path.includes("#")) return null;
  if (path === "/") return path;
  const body = path.endsWith("/") ? path.slice(1, -1) : path.slice(1);
  if (!body) return null;
  for (const label of body.split("/")) {
    if (!label) return null;
    for (const ch of label) {
      const ok = (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || (ch >= "0" && ch <= "9") || ch === "." || ch === "_" || ch === "~" || ch === "-";
      if (!ok) return null;
    }
  }
  return path;
}

function claimedEntrance(value) {
  return value === true || value === 1 || value === "1" || value === "true";
}

function sanitizeProps(raw, { name, request, probe, mode }) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const stored = {};
  if (typeof src.site_version_id === "string" && SITE_VERSION.test(src.site_version_id)) stored.site_version_id = src.site_version_id;
  if (probe) stored.probe = 1;
  const referrerMissing = src.referrer == null || (typeof src.referrer === "string" && src.referrer.trim() === "");
  const referrer = hostFrom(src.referrer);
  const internal = Boolean(referrer) && referrer === ownHost(request);
  const entrance = name === "page_view" && claimedEntrance(src.entrance) && !internal && (referrerMissing || Boolean(referrer));
  if (entrance) {
    stored.entrance = true;
    if (referrer && !internal) stored.referrer = referrer;
    const source = cleanUtm(src.utm_source);
    if (source) {
      stored.utm_source = source;
      const medium = cleanUtm(src.utm_medium);
      const campaign = cleanUtm(src.utm_campaign);
      const content = cleanPlacement(src.utm_content);
      if (medium) stored.utm_medium = medium;
      if (campaign) stored.utm_campaign = campaign;
      if (content) stored.utm_content = content;
    }
  }
  let extraNumbers = 0;
  for (const [key, value] of Object.entries(src)) {
    if (!/^[a-z][a-z0-9_]{0,31}$/.test(key)) continue;
    if (key === "probe" || key === "entrance" || key === "referrer" || key.startsWith("utm_") || key === "site_version_id") continue;
    if (DROP_KEYS.has(key) || key.endsWith("clid") || key.includes("email") || key.includes("token") || key.includes("password")) continue;
    if (typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 1e12) {
      if (PLANNED_NUMBERS.has(key)) stored[key] = value;
      else if (extraNumbers < 4) { stored[key] = value; extraNumbers += 1; }
      continue;
    }
    if (typeof value === "boolean") {
      if (key === "retry" || key === "sample" || key === "demo" || (mode === "session" && key === "returning")) stored[key] = value;
      continue;
    }
    if (typeof value !== "string" || isQueryOrUrl(value)) continue;
    if (key === "moment") {
      const moment = value.trim().toLowerCase();
      if (MOMENTS.has(moment)) stored.moment = moment;
      continue;
    }
    if (key === "fmt" && /^[a-z0-9+]{1,40}$/i.test(value)) { stored.fmt = value.toLowerCase(); continue; }
    if (key === "reason" || key === "outcome" || key === "next" || key === "lane" || key === "use" || key === "where" || key === "source" || key === "offer_id" || key === "variant" || key === "plan_id" || key === "plan" || key === "state") {
      const tag = value.trim().toLowerCase();
      if (SHORT_TAG.test(tag)) stored[key] = tag;
    }
  }
  if (mode === "session") {
    if (typeof src.attempt_id === "string" && /^[0-9a-f]{16}$/.test(src.attempt_id)) stored.attempt_id = src.attempt_id;
    if (typeof src.ref === "string" && /^[0-9a-f]{16}$/.test(src.ref)) stored.ref = src.ref;
    const landing = cleanPath(typeof src.landing === "string" ? src.landing : "");
    if (landing) stored.landing = landing;
  }
  return stored;
}

function rateLimited(request) {
  const qa = (request.headers.get("x-shipsite-qa-visit") || "").trim().slice(0, 80);
  const key = qa ? `qa:${qa}` : `ip:${request.headers.get("cf-connecting-ip") || "local"}`;
  const now = Date.now();
  const windowMs = 60_000;
  let bucket = eventHits.get(key);
  if (!bucket || now - bucket.start >= windowMs) {
    bucket = { start: now, n: 0 };
    eventHits.set(key, bucket);
  }
  bucket.n += 1;
  if (eventHits.size > 4000) {
    for (const [id, item] of eventHits) if (now - item.start >= windowMs) eventHits.delete(id);
  }
  return bucket.n > 300;
}

function eventId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `evt_${[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

// First-party events stay in the Worker. The beacon Referer is same-origin, so entrance uses the payload referrer only.
async function siteEvents(request, env) {
  if (request.method === "OPTIONS") return noStore();
  if (request.method !== "POST") return jsonResponse(405, { ok: false });
  let body;
  try {
    const declared = Number(request.headers.get("content-length") || 0);
    if (Number.isFinite(declared) && declared > 8192) return jsonResponse(400, { ok: false });
    let text = (await request.text()).trim();
    if (text.charCodeAt(0) === 65279) text = text.slice(1).trim();
    if (!text || text.length > 8192) return jsonResponse(400, { ok: false });
    body = JSON.parse(text);
  } catch {
    return jsonResponse(400, { ok: false });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return jsonResponse(400, { ok: false });
  const rawName = typeof body.name === "string" ? body.name : "";
  if (!EVENT_NAME.test(rawName)) return jsonResponse(400, { ok: false });
  const name = canonicalEventName(rawName);
  if (!EVENT_NAME.test(name) || SERVER_EVENT_NAMES.has(rawName) || SERVER_EVENT_NAMES.has(name)) return jsonResponse(400, { ok: false });
  const path = cleanPath(body.path);
  if (!path) return jsonResponse(400, { ok: false });
  let props = body.props;
  if (typeof props === "string") {
    try { props = JSON.parse(props); } catch { return jsonResponse(400, { ok: false }); }
  }
  if (props == null) props = {};
  if (typeof props !== "object" || Array.isArray(props)) return jsonResponse(400, { ok: false });
  const mode = measurementMode();
  if (mode === "none" || privacyOptOut(request)) return noStore();
  let sid = "";
  if (mode === "session") {
    if (typeof body.sid !== "string" || !/^[0-9a-f]{16}$/.test(body.sid)) return noStore();
    sid = body.sid;
  }
  const probe = headerIs1(request, "x-shipsite-probe") || clientAutomation(props, name) || Boolean((request.headers.get("x-shipsite-qa-visit") || "").trim());
  const stored = sanitizeProps(props, { name, request, probe, mode });
  if (rateLimited(request)) return jsonResponse(429, { ok: false });
  if (!env?.DB?.prepare) return jsonResponse(503, { ok: false });
  try {
    const result = await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)").bind(eventId(), name, path, JSON.stringify(stored), new Date().toISOString(), sid).run();
    if (result && result.success === false) return jsonResponse(503, { ok: false });
  } catch {
    return jsonResponse(503, { ok: false });
  }
  return jsonResponse(200, { ok: true });
}

export default {
  async fetch(request, env, ctx) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    const canonical = publicHostRedirect(request, env);
    if (canonical) return Response.redirect(canonical, 308);
    const url=new URL(request.url);
    if(url.pathname==="/api/_site/events"||url.pathname==="/api/_site/events/") return siteEvents(request,env);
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
    if (/(^|;)\s*(connect-src|script-src|default-src)\s/i.test(policy) && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      headers.set("Content-Security-Policy", withMeasurementHosts(policy, Array.isArray(manifest?.hosts) ? manifest.hosts : []));
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
};
