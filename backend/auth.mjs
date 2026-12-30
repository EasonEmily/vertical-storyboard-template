import { productionCheckoutOrigin } from '../lib/checkout-readiness.mjs';

const sessionCookie = '__Host-vst-session';
const verifierCookie = '__Host-vst-verifier';
const sessionSeconds = 7 * 86400;
const stateSeconds = 600;
const encoder = new TextEncoder();
const opaque = /^[A-Za-z0-9_-]{43}$/;
const headers = () => new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
const json = (body, status = 200, out = headers()) => Response.json(body, { status, headers: out });
const error = (reason, status = 503) => json({ error: reason, signedIn: false }, status);

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
const digest = async value => encode(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));

function cookie(request, name) {
  const matches = (request.headers.get('cookie') ?? '').split(';').map(part => part.trim()).filter(part => part.startsWith(`${name}=`));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(name.length + 1);
  return opaque.test(value) ? value : null;
}

function setCookie(out, name, value, seconds, privateCookie = true) {
  out.append('Set-Cookie', `${name}=${value}; Path=/; Max-Age=${seconds}; Secure; SameSite=Lax${privateCookie ? '; HttpOnly' : ''}`);
}

function redirect(location, out) {
  out.set('Location', location);
  return new Response(null, { status: 303, headers: out });
}

// A browser Host header never selects the OAuth client, callback or origin.
export function authBinding(env, request) {
  const origin = new URL(request.url).origin;
  const mode = env?.SHIPSITE_ENVIRONMENT;
  if (!env?.DB?.prepare || !['production', 'preview'].includes(mode) || env.NEXT_PUBLIC_SITE_URL !== origin ||
      !origin.startsWith('https://') || (mode === 'production') !== (origin === productionCheckoutOrigin)) return null;
  const clientId = env.GOOGLE_CLIENT_ID;
  if (typeof clientId !== 'string' || !/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId) ||
      typeof env.GOOGLE_CLIENT_SECRET !== 'string' || !env.GOOGLE_CLIENT_SECRET.trim()) return null;
  return { origin, mode, clientId, key: JSON.stringify([mode, origin, clientId]), callback: `${origin}/api/auth/google/callback` };
}

// Mirrors the preview's safeReturnTo rule. Do not turn a callback query into
// another redirect, or propagate credentials to a page or analytics.
export function safeReturnTo(value, origin) {
  if (typeof value !== 'string' || value.length > 2048 || /[\\\x00-\x1f\x7f]/.test(value)) return '/';
  const path = value.split(/[?#]/, 1)[0];
  if (!/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/i.test(path) || /^\/api(?:\/|$)/i.test(path)) return '/';
  try {
    const page = new URL(value, origin);
    if (page.origin !== origin || page.pathname !== path) return '/';
    for (const key of [...page.searchParams.keys()]) {
      if (/^(?:returnTo|next|redirect|redirect_uri|code|state|token|access_token|id_token|session_id)$/i.test(key)) page.searchParams.delete(key);
    }
    return page.pathname + page.search + (/^#[a-z0-9_-]+$/i.test(page.hash) ? page.hash : '');
  } catch { return '/'; }
}

export async function readSession(request, env) {
  const site = authBinding(env, request);
  const token = cookie(request, sessionCookie);
  if (!site || !token) return null;
  const now = Date.now();
  const row = await env.DB.prepare(`SELECT user_id, email, display_name, picture, expires_ms FROM vst_sessions
    WHERE site_key = ? AND token_hash = ? AND issued_ms <= ? AND expires_ms > ? AND revoked_ms IS NULL`)
    .bind(site.key, await digest(token), now, now).first();
  if (!row || !row.user_id || !row.email || !Number.isSafeInteger(row.expires_ms) || row.expires_ms <= Date.now()) return null;
  return { userId: row.user_id, origin: site.origin, expiresAtMs: row.expires_ms,
    user: { email: row.email, name: row.display_name, picture: row.picture } };
}

async function start(request, env, site, url) {
  if (url.searchParams.getAll('returnTo').length > 1 || [...url.searchParams.keys()].some(key => key !== 'returnTo')) return error('invalid_parameters', 400);
  const state = random(), verifier = random(), nonce = random();
  const now = Date.now();
  const challenge = await digest(verifier);
  await env.DB.prepare('DELETE FROM vst_oauth_states WHERE expires_ms <= ?').bind(now).run();
  await env.DB.prepare('DELETE FROM vst_sessions WHERE expires_ms <= ?').bind(now).run();
  const stored = await env.DB.prepare(`INSERT INTO vst_oauth_states(site_key,state_hash,verifier_hash,nonce,return_to,expires_ms)
    VALUES (?,?,?,?,?,?)`).bind(site.key, await digest(state), challenge, nonce,
    safeReturnTo(url.searchParams.get('returnTo'), site.origin), now + stateSeconds * 1000).run();
  if (stored.meta?.changes !== 1) return error('auth_unavailable');
  const destination = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  destination.search = new URLSearchParams({ client_id: site.clientId, redirect_uri: site.callback,
    response_type: 'code', scope: 'openid email profile', state, nonce, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
  const out = headers();
  setCookie(out, verifierCookie, verifier, stateSeconds);
  return redirect(destination.href, out);
}

async function googleJson(url, options = {}) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(6000) });
  if (!response.ok || response.redirected || !/^application\/json\b/i.test(response.headers.get('content-type') ?? '')) throw new Error('google_response');
  return response.json();
}

function decode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('invalid_token');
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(value.length / 4) * 4, '='));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
const claimsOf = value => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(decode(value)));

async function googleIdentity(idToken, site, nonce) {
  if (typeof idToken !== 'string' || idToken.length > 16384) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const header = claimsOf(parts[0]);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid || header.crit !== undefined) return null;
  const jwks = await googleJson('https://www.googleapis.com/oauth2/v3/certs');
  const keys = jwks.keys?.filter(key => key.kid === header.kid && key.kty === 'RSA' && key.use === 'sig' && key.alg === 'RS256');
  if (keys?.length !== 1) return null;
  const key = await crypto.subtle.importKey('jwk', keys[0], { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(parts[2]), encoder.encode(`${parts[0]}.${parts[1]}`))) return null;
  const claims = claimsOf(parts[1]);
  const now = Math.floor(Date.now() / 1000);
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) || claims.aud !== site.clientId ||
      (claims.azp !== undefined && claims.azp !== site.clientId) || claims.nonce !== nonce ||
      !Number.isSafeInteger(claims.exp) || claims.exp <= now || !Number.isSafeInteger(claims.iat) ||
      claims.iat > now + 60 || claims.iat < now - stateSeconds || claims.iat >= claims.exp ||
      typeof claims.sub !== 'string' || !/^[A-Za-z0-9_-]{1,240}$/.test(claims.sub) || claims.email_verified !== true ||
      typeof claims.email !== 'string' || claims.email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(claims.email)) return null;
  return { userId: `google:${claims.sub}`, email: claims.email,
    name: typeof claims.name === 'string' ? claims.name.slice(0, 160) : null,
    picture: typeof claims.picture === 'string' && /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\//i.test(claims.picture) ? claims.picture.slice(0, 2048) : null };
}

async function revoke(request, env, site) {
  const token = cookie(request, sessionCookie);
  if (token) await env.DB.prepare('UPDATE vst_sessions SET revoked_ms = ? WHERE site_key = ? AND token_hash = ? AND revoked_ms IS NULL')
    .bind(Date.now(), site.key, await digest(token)).run();
}

async function callback(request, env, site, url) {
  const query = url.searchParams;
  const state = query.get('state'), code = query.get('code'), verifier = cookie(request, verifierCookie);
  if (query.has('error') || query.getAll('state').length !== 1 || query.getAll('code').length !== 1 ||
      !opaque.test(state ?? '') || !verifier || !code || code.length > 4096) return error('invalid_callback', 400);
  // Consume state atomically before making any external call, including on a
  // provider failure. The verifier never travels in the authorization URL.
  const saved = await env.DB.prepare(`DELETE FROM vst_oauth_states WHERE site_key = ? AND state_hash = ?
    AND verifier_hash = ? AND expires_ms > ? RETURNING nonce, return_to`)
    .bind(site.key, await digest(state), await digest(verifier), Date.now()).first();
  if (!saved) return error('invalid_state', 401);
  const tokens = await googleJson('https://oauth2.googleapis.com/token', { method: 'POST',
    body: new URLSearchParams({ code, client_id: site.clientId, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: site.callback, grant_type: 'authorization_code', code_verifier: verifier }) });
  const identity = await googleIdentity(tokens.id_token, site, saved.nonce);
  if (!identity) return error('invalid_identity', 401);
  await revoke(request, env, site);
  const token = random(), now = Date.now();
  const stored = await env.DB.prepare(`INSERT INTO vst_sessions(site_key,token_hash,user_id,email,display_name,picture,issued_ms,expires_ms)
    VALUES (?,?,?,?,?,?,?,?)`).bind(site.key, await digest(token), identity.userId, identity.email, identity.name,
    identity.picture, now, now + sessionSeconds * 1000).run();
  if (stored.meta?.changes !== 1) return error('auth_unavailable');
  const out = headers();
  setCookie(out, verifierCookie, '', 0);
  setCookie(out, sessionCookie, token, sessionSeconds);
  setCookie(out, 'shipsite_session_hint', '1', sessionSeconds, false);
  return redirect(new URL(safeReturnTo(saved.return_to, site.origin), site.origin).href, out);
}

export async function auth(request, env) {
  try {
    const url = new URL(request.url);
    const route = /^\/api\/auth\/(config|me|logout|google\/start|google\/callback)$/.exec(url.pathname)?.[1];
    if (!route) return error('not_found', 404);
    if (request.method !== (route === 'logout' ? 'POST' : 'GET')) return error('method', 405);
    if (!route.startsWith('google/') && url.search) return error('invalid_parameters', 400);
    const site = authBinding(env, request);
    if (route === 'config') {
      if (!site) return json({ sign_in_ready: false });
      await env.DB.prepare(`SELECT 1 FROM vst_sessions s JOIN vst_oauth_states o ON o.site_key = s.site_key WHERE s.site_key = ? LIMIT 1`).bind(site.key).first();
      return json({ sign_in_ready: true });
    }
    if (!site) return route === 'me' ? json({ signedIn: false }, 401) : error('auth_unavailable');
    if (route === 'google/callback') return await callback(request, env, site, url);
    const source = request.headers.get('Origin');
    const fetchSite = request.headers.get('Sec-Fetch-Site');
    if ((source && source !== site.origin) || (fetchSite && !['same-origin', 'none'].includes(fetchSite))) return error('forbidden', 403);
    if (route === 'google/start') return await start(request, env, site, url);
    if (route === 'me') {
      const session = await readSession(request, env);
      return session ? json({ signedIn: true, user: session.user, plan: 'free', subscription: false }) : json({ signedIn: false }, 401);
    }
    if (source !== site.origin || request.headers.get('X-Requested-With') !== 'fetch') return error('forbidden', 403);
    await revoke(request, env, site);
    const verifier = cookie(request, verifierCookie);
    if (verifier) await env.DB.prepare('DELETE FROM vst_oauth_states WHERE site_key = ? AND verifier_hash = ?').bind(site.key, await digest(verifier)).run();
    const out = headers();
    setCookie(out, sessionCookie, '', 0);
    setCookie(out, verifierCookie, '', 0);
    setCookie(out, 'shipsite_session_hint', '', 0, false);
    return json({ ok: true }, 200, out);
  } catch { return error('auth_unavailable'); }
}
