/* -------------------- Google login (OAuth 2.0) + session --------------------
 * Zero-dependency Google sign-in: Authorization Code flow + signed cookie
 * session. Koi npm package nahi — sirf `fetch` aur node crypto.
 *
 * Env vars (Render me set kiye hain):
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, (optional) GOOGLE_REDIRECT_URI
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';
const SESSION_COOKIE = 'nova_session';
const STATE_COOKIE = 'nova_oauth_state';
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

export function googleClientId() {
  return String(process.env.GOOGLE_CLIENT_ID || '').trim();
}

export function googleClientSecret() {
  return String(process.env.GOOGLE_CLIENT_SECRET || '').trim();
}

export function googleConfigured() {
  return Boolean(googleClientId() && googleClientSecret());
}

// Session signing secret — Google secret se derive (env se bhi mil sakta hai).
function sessionSecret() {
  return String(process.env.SESSION_SECRET || googleClientSecret() || 'nova-local-dev-secret').trim();
}

export function defaultRedirectUri(liveUrl = '') {
  const explicit = String(process.env.GOOGLE_REDIRECT_URI || '').trim();
  if (explicit) return explicit;
  const base = String(liveUrl || '').trim().replace(/\/+$/, '');
  return base ? `${base}/api/auth/google/callback` : '/api/auth/google/callback';
}

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sign(value) {
  return base64url(createHmac('sha256', sessionSecret()).update(value).digest());
}

export function createState() {
  const nonce = base64url(randomBytes(18));
  const payload = `${nonce}.${Date.now()}`;
  return { value: `${payload}.${sign(payload)}`, nonce };
}

export function verifyState(value) {
  const text = String(value || '');
  const index = text.lastIndexOf('.');
  if (index < 1) return false;
  const payload = text.slice(0, index);
  const signature = text.slice(index + 1);
  const expected = sign(payload);
  if (signature.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
}

export function buildGoogleAuthUrl({ state, redirectUri, origin = '' }) {
  const params = new URLSearchParams({
    client_id: googleClientId(),
    redirect_uri: redirectUri || defaultRedirectUri(origin),
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',
    prompt: 'select_account',
    include_granted_scopes: 'true',
    state: String(state || ''),
  });
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

export async function exchangeCode(code, redirectUri, origin = '') {
  const body = new URLSearchParams({
    code: String(code || ''),
    client_id: googleClientId(),
    client_secret: googleClientSecret(),
    redirect_uri: redirectUri || defaultRedirectUri(origin),
    grant_type: 'authorization_code',
  });
  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Google token exchange fail hua.');
  }
  return data;
}

export async function fetchGoogleUser(accessToken) {
  const response = await fetch(USERINFO_ENDPOINT, {
    headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.sub) {
    throw new Error(data.error_description || data.error || 'Google user info nahi mila.');
  }
  return {
    googleId: String(data.sub),
    email: String(data.email || ''),
    name: String(data.name || data.given_name || ''),
    picture: String(data.picture || ''),
    verifiedEmail: data.email_verified !== false,
  };
}

/* ------------------------------ sessions ---------------------------------- */

export function signSession(user) {
  const payload = base64url(JSON.stringify({
    uid: String(user.googleId || user.id || ''),
    email: String(user.email || ''),
    name: String(user.name || ''),
    picture: String(user.picture || ''),
    iat: Date.now(),
  }));
  return `${payload}.${sign(payload)}`;
}

export function verifySession(token) {
  const text = String(token || '');
  const index = text.lastIndexOf('.');
  if (index < 1) return null;
  const payload = text.slice(0, index);
  const signature = text.slice(index + 1);
  const expected = sign(payload);
  if (signature.length !== expected.length) return null;
  try {
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  } catch {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
    if (!data?.uid) return null;
    return data;
  } catch {
    return null;
  }
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

function cookieHeader(name, value, { maxAge, secure, httpOnly = true }) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'SameSite=Lax'];
  if (httpOnly) parts.push('HttpOnly');
  if (secure) parts.push('Secure');
  if (Number.isFinite(maxAge)) parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  return parts.join('; ');
}

export function sessionCookie(token, { secure = false } = {}) {
  return cookieHeader(SESSION_COOKIE, token, { maxAge: SESSION_MAX_AGE, secure });
}

export function clearSessionCookie({ secure = false } = {}) {
  return cookieHeader(SESSION_COOKIE, '', { maxAge: 0, secure });
}

export function stateCookie(value, { secure = false } = {}) {
  return cookieHeader(STATE_COOKIE, value, { maxAge: 600, secure });
}

export function clearStateCookie({ secure = false } = {}) {
  return cookieHeader(STATE_COOKIE, '', { maxAge: 0, secure });
}

export function sessionFromRequest(req) {
  const cookies = parseCookies(req.headers?.cookie || '');
  const token = cookies[SESSION_COOKIE];
  return token ? verifySession(token) : null;
}

export { SESSION_COOKIE, STATE_COOKIE, SESSION_MAX_AGE };
