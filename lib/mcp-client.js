import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_MCP_SERVERS = [
  {
    id: 'suno',
    name: 'Suno AI MCP',
    url: 'https://api.suno.com/mcp',
    enabled: true,
    builtIn: true,
    note: 'Official Suno MCP — AI song/music creation, library search, stems & downloads',
  },
];

let mcpStoreFile = '';
let mcpServers = [];
const mcpOAuthPending = new Map();
const mcpSessions = new Map();
const mcpAgentToolMap = new Map();

function sanitizeId(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28) || 'mcp';
}

function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function normalizeServerRecord(raw = {}) {
  const id = sanitizeId(raw.id || raw.name || 'custom');
  return {
    id,
    name: String(raw.name || id.toUpperCase()).trim().slice(0, 60),
    url: String(raw.url || '').trim(),
    enabled: raw.enabled !== false,
    builtIn: Boolean(raw.builtIn),
    note: String(raw.note || '').trim(),
    accessToken: String(raw.accessToken || '').trim(),
    refreshToken: String(raw.refreshToken || '').trim(),
    expiresAt: Number(raw.expiresAt || 0),
    tokenEndpoint: String(raw.tokenEndpoint || '').trim(),
    clientId: String(raw.clientId || '').trim(),
    clientSecret: String(raw.clientSecret || '').trim(),
    scopes: String(raw.scopes || '').trim(),
    sunoWorkspaceId: String(raw.sunoWorkspaceId || '').trim(),
    tools: Array.isArray(raw.tools) ? raw.tools : [],
    lastSyncAt: Number(raw.lastSyncAt || 0),
    lastError: String(raw.lastError || '').trim(),
  };
}

async function saveMcpState() {
  if (!mcpStoreFile) return;
  try {
    await mkdir(path.dirname(mcpStoreFile), { recursive: true });
    await writeFile(mcpStoreFile, JSON.stringify({ servers: mcpServers }, null, 2), 'utf8');
  } catch {
    /* ignore disk write failure */
  }
}

export async function initMcpStore(workspaceDir) {
  mcpStoreFile = path.join(workspaceDir, 'mcp-servers.json');
  let loaded = [];
  if (existsSync(mcpStoreFile)) {
    try {
      const parsed = JSON.parse(await readFile(mcpStoreFile, 'utf8'));
      if (Array.isArray(parsed?.servers)) loaded = parsed.servers;
    } catch {
      loaded = [];
    }
  }
  const byId = new Map();
  for (const def of DEFAULT_MCP_SERVERS) {
    byId.set(def.id, normalizeServerRecord(def));
  }
  for (const item of loaded) {
    const norm = normalizeServerRecord(item);
    if (!norm.url) continue;
    const base = byId.get(norm.id) || {};
    byId.set(norm.id, normalizeServerRecord({
      ...base,
      ...norm,
      builtIn: Boolean(base.builtIn || norm.builtIn),
    }));
  }
  // Optional env token override for Suno headless deploy
  const envSuno = String(process.env.SUNO_MCP_TOKEN || process.env.SUNO_API_KEY || '').trim();
  if (envSuno && byId.has('suno') && !byId.get('suno').accessToken) {
    byId.get('suno').accessToken = envSuno;
  }
  mcpServers = [...byId.values()];
  await saveMcpState();
  rebuildAgentToolMap();
  return mcpServers;
}

export function listMcpServersPublic() {
  return mcpServers.map((s) => ({
    id: s.id,
    name: s.name,
    url: s.url,
    enabled: s.enabled,
    builtIn: s.builtIn,
    note: s.note,
    connected: Boolean(s.accessToken),
    hasRefreshToken: Boolean(s.refreshToken),
    expiresAt: s.expiresAt,
    toolCount: Array.isArray(s.tools) ? s.tools.length : 0,
    tools: (s.tools || []).map((t) => ({ name: t.name, description: t.description || '' })),
    lastSyncAt: s.lastSyncAt,
    lastError: s.lastError,
  }));
}

function getServer(id) {
  return mcpServers.find((s) => s.id === String(id || '').trim().toLowerCase()) || null;
}

export async function upsertMcpServer({ id, name, url, enabled = true, accessToken }) {
  const cleanUrl = String(url || '').trim();
  if (!/^https?:\/\/[^\s]+$/i.test(cleanUrl)) {
    throw new Error('Valid MCP HTTP(S) URL daalein (e.g. https://api.suno.com/mcp).');
  }
  const cleanId = sanitizeId(id || name || new URL(cleanUrl).hostname);
  const existing = getServer(cleanId);
  if (existing) {
    existing.name = String(name || existing.name).trim() || existing.name;
    existing.url = cleanUrl;
    existing.enabled = Boolean(enabled);
    if (typeof accessToken === 'string' && accessToken.trim()) {
      existing.accessToken = accessToken.trim();
      existing.lastError = '';
    }
  } else {
    mcpServers.push(normalizeServerRecord({
      id: cleanId,
      name: String(name || cleanId).trim(),
      url: cleanUrl,
      enabled: Boolean(enabled),
      accessToken: String(accessToken || '').trim(),
    }));
  }
  await saveMcpState();
  rebuildAgentToolMap();
  return getServer(cleanId);
}

export async function setMcpBearerToken(serverId, token) {
  const srv = getServer(serverId);
  if (!srv) throw new Error(`MCP server '${serverId}' nahi mila.`);
  srv.accessToken = String(token || '').trim();
  srv.expiresAt = 0;
  srv.lastError = '';
  mcpSessions.delete(srv.id);
  await saveMcpState();
  if (srv.accessToken) {
    try {
      await syncMcpTools(srv.id);
    } catch (err) {
      srv.lastError = err.message;
      await saveMcpState();
    }
  }
  return listMcpServersPublic().find((s) => s.id === srv.id);
}

export async function disconnectMcpServer(serverId) {
  const srv = getServer(serverId);
  if (!srv) throw new Error(`MCP server '${serverId}' nahi mila.`);
  srv.accessToken = '';
  srv.refreshToken = '';
  srv.expiresAt = 0;
  srv.tools = [];
  srv.lastError = '';
  mcpSessions.delete(srv.id);
  await saveMcpState();
  rebuildAgentToolMap();
  return listMcpServersPublic().find((s) => s.id === srv.id);
}

export async function removeMcpServer(serverId) {
  const srv = getServer(serverId);
  if (!srv) return false;
  if (srv.builtIn) throw new Error('Built-in Suno MCP ko delete nahi kar sakte — Disconnect use karein.');
  mcpServers = mcpServers.filter((s) => s.id !== srv.id);
  mcpSessions.delete(srv.id);
  await saveMcpState();
  rebuildAgentToolMap();
  return true;
}

async function discoverOAuthMetadata(mcpUrl) {
  const parsed = new URL(mcpUrl);
  const origin = parsed.origin;
  const pathPart = parsed.pathname.replace(/\/+$/, '');
  const prmCandidates = [
    `${origin}/.well-known/oauth-protected-resource${pathPart}`,
    `${origin}/.well-known/oauth-protected-resource`,
  ];
  // Probe MCP URL directly for WWW-Authenticate header too
  let wwwAuthPrm = '';
  try {
    const probe = await fetch(mcpUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'NovaAI', version: '1.0' } } }),
      signal: AbortSignal.timeout(8000),
    });
    const www = probe.headers.get('www-authenticate') || '';
    const m = /resource_metadata="([^"]+)"/i.exec(www);
    if (m?.[1]) wwwAuthPrm = m[1];
  } catch {
    /* ignore */
  }
  if (wwwAuthPrm && !prmCandidates.includes(wwwAuthPrm)) prmCandidates.unshift(wwwAuthPrm);

  let prm = null;
  for (const u of prmCandidates) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(7000) });
      if (r.ok) {
        prm = await r.json();
        break;
      }
    } catch {
      /* next */
    }
  }
  const authServer = Array.isArray(prm?.authorization_servers) && prm.authorization_servers[0]
    ? String(prm.authorization_servers[0]).replace(/\/+$/, '')
    : origin;

  const authUrlObj = new URL(authServer);
  const asPath = authUrlObj.pathname.replace(/\/+$/, '');
  const asCandidates = [
    `${authServer}/.well-known/oauth-authorization-server`,
    `${authUrlObj.origin}/.well-known/oauth-authorization-server${asPath}`,
    `${authUrlObj.origin}/.well-known/openid-configuration${asPath}`,
  ];
  let asMeta = null;
  for (const u of asCandidates) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(7000) });
      if (r.ok) {
        asMeta = await r.json();
        break;
      }
    } catch {
      /* next */
    }
  }
  if (!asMeta?.authorization_endpoint || !asMeta?.token_endpoint) {
    throw new Error('MCP OAuth metadata discover nahi hua.');
  }
  return { prm, asMeta };
}

export async function startMcpOAuth(serverId, appOrigin) {
  const srv = getServer(serverId);
  if (!srv) throw new Error(`MCP server '${serverId}' nahi mila.`);
  const redirectUri = `${String(appOrigin).replace(/\/+$/, '')}/api/mcp/oauth/callback`;
  const { prm, asMeta } = await discoverOAuthMetadata(srv.url);

  let clientId = srv.clientId;
  let clientSecret = srv.clientSecret;
  if (!clientId && asMeta.registration_endpoint) {
    const regResp = await fetch(asMeta.registration_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        client_name: 'Nova AI Desktop',
        redirect_uris: [redirectUri],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }),
      signal: AbortSignal.timeout(10000),
    });
    const regData = await regResp.json().catch(() => ({}));
    if (!regResp.ok || !regData.client_id) {
      throw new Error(regData.error_description || regData.error || `Dynamic OAuth client registration fail (${regResp.status}).`);
    }
    clientId = String(regData.client_id);
    clientSecret = String(regData.client_secret || '');
    srv.clientId = clientId;
    srv.clientSecret = clientSecret;
    srv.tokenEndpoint = String(asMeta.token_endpoint);
    await saveMcpState();
  }
  if (!clientId) {
    throw new Error('Is MCP server par OAuth Client ID nahi mila — manual Bearer token use karein.');
  }

  const desiredScopes = Array.isArray(prm?.scopes_supported) && prm.scopes_supported.length
    ? prm.scopes_supported.join(' ')
    : (Array.isArray(asMeta.scopes_supported) ? asMeta.scopes_supported.slice(0, 8).join(' ') : '');

  const verifier = base64Url(randomBytes(32));
  const challenge = base64Url(createHash('sha256').update(verifier).digest());
  const state = base64Url(randomBytes(24));

  mcpOAuthPending.set(state, {
    serverId: srv.id,
    verifier,
    redirectUri,
    tokenEndpoint: String(asMeta.token_endpoint),
    clientId,
    clientSecret,
    resource: String(prm?.resource || new URL(srv.url).origin),
    scopes: desiredScopes,
    createdAt: Date.now(),
  });
  // Purge stale entries >15 min
  for (const [k, v] of mcpOAuthPending.entries()) {
    if (Date.now() - v.createdAt > 15 * 60 * 1000) mcpOAuthPending.delete(k);
  }

  const authUrl = new URL(asMeta.authorization_endpoint);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  if (desiredScopes) authUrl.searchParams.set('scope', desiredScopes);
  if (prm?.resource) authUrl.searchParams.set('resource', String(prm.resource));

  return { authUrl: authUrl.toString(), serverId: srv.id };
}

export async function completeMcpOAuthCallback(urlObj) {
  const errParam = urlObj.searchParams.get('error');
  const errDesc = urlObj.searchParams.get('error_description');
  const code = urlObj.searchParams.get('code');
  const state = urlObj.searchParams.get('state');
  if (errParam) {
    return { ok: false, error: errDesc || errParam };
  }
  const flow = state ? mcpOAuthPending.get(state) : null;
  if (!flow || !code) {
    return { ok: false, error: 'OAuth session expire ya invalid state.' };
  }
  mcpOAuthPending.delete(state);
  const srv = getServer(flow.serverId);
  if (!srv) return { ok: false, error: 'MCP server record nahi mila.' };

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: flow.redirectUri,
    client_id: flow.clientId,
    code_verifier: flow.verifier,
  });
  if (flow.clientSecret) body.set('client_secret', flow.clientSecret);
  if (flow.resource) body.set('resource', flow.resource);

  const tokenResp = await fetch(flow.tokenEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: body.toString(),
    signal: AbortSignal.timeout(15000),
  });
  const tokenData = await tokenResp.json().catch(() => ({}));
  if (!tokenResp.ok || !tokenData.access_token) {
    return { ok: false, error: tokenData.error_description || tokenData.error || `Token exchange failed (${tokenResp.status}).` };
  }

  srv.accessToken = String(tokenData.access_token);
  if (tokenData.refresh_token) srv.refreshToken = String(tokenData.refresh_token);
  srv.expiresAt = tokenData.expires_in ? Date.now() + Number(tokenData.expires_in) * 1000 : 0;
  srv.tokenEndpoint = flow.tokenEndpoint;
  srv.scopes = String(tokenData.scope || flow.scopes || '');
  srv.lastError = '';
  mcpSessions.delete(srv.id);
  await saveMcpState();

  try {
    await syncMcpTools(srv.id);
  } catch (err) {
    srv.lastError = err.message;
    await saveMcpState();
  }
  return { ok: true, serverId: srv.id, name: srv.name, toolCount: srv.tools.length };
}

async function refreshServerToken(srv) {
  if (!srv.refreshToken || !srv.tokenEndpoint || !srv.clientId) return false;
  try {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: srv.refreshToken,
      client_id: srv.clientId,
    });
    if (srv.clientSecret) body.set('client_secret', srv.clientSecret);
    const resp = await fetch(srv.tokenEndpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: body.toString(),
      signal: AbortSignal.timeout(12000),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.access_token) return false;
    srv.accessToken = String(data.access_token);
    if (data.refresh_token) srv.refreshToken = String(data.refresh_token);
    srv.expiresAt = data.expires_in ? Date.now() + Number(data.expires_in) * 1000 : 0;
    srv.lastError = '';
    await saveMcpState();
    return true;
  } catch {
    return false;
  }
}

function parseMcpBody(text, contentType = '') {
  const raw = String(text || '').trim();
  if (!raw) return null;
  if (/text\/event-stream/i.test(contentType) || raw.startsWith('event:') || raw.startsWith('data:')) {
    const lines = raw.split(/\r?\n/);
    let lastJson = null;
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const chunk = line.slice(5).trim();
      if (!chunk || chunk === '[DONE]') continue;
      try {
        lastJson = JSON.parse(chunk);
      } catch {
        /* continue */
      }
    }
    return lastJson;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

let rpcSeq = 1;

async function mcpRpc(srv, method, params = undefined, { isNotification = false, allowRetry = true } = {}) {
  if (srv.expiresAt && Date.now() > srv.expiresAt - 60_000 && srv.refreshToken) {
    await refreshServerToken(srv);
  }
  const sessionId = mcpSessions.get(srv.id) || '';
  const headers = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (srv.accessToken) headers.authorization = `Bearer ${srv.accessToken}`;
  if (sessionId) headers['mcp-session-id'] = sessionId;

  const payload = isNotification
    ? { jsonrpc: '2.0', method, ...(params !== undefined ? { params } : {}) }
    : { jsonrpc: '2.0', id: rpcSeq++, method, ...(params !== undefined ? { params } : {}) };

  const resp = await fetch(srv.url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(90_000),
  });

  if (resp.status === 401 && allowRetry && await refreshServerToken(srv)) {
    mcpSessions.delete(srv.id);
    return mcpRpc(srv, method, params, { isNotification, allowRetry: false });
  }
  const newSession = resp.headers.get('mcp-session-id');
  if (newSession) mcpSessions.set(srv.id, newSession);

  if (resp.status === 401) {
    throw new Error(`${srv.name} authorization zaroori hai (401). Settings me "Connect Suno (OAuth)" dabakar login karein.`);
  }
  if (!resp.ok && resp.status !== 202) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`${srv.name} MCP error (${resp.status}): ${detail.slice(0, 200)}`);
  }
  if (isNotification || resp.status === 202) return null;

  const cType = resp.headers.get('content-type') || '';
  const text = await resp.text();
  const parsed = parseMcpBody(text, cType);
  if (!parsed) throw new Error(`${srv.name} ne valid MCP response nahi diya.`);
  if (parsed.error) throw new Error(parsed.error.message || JSON.stringify(parsed.error));
  return parsed.result;
}

async function ensureMcpSession(srv) {
  if (mcpSessions.has(srv.id)) return;
  await mcpRpc(srv, 'initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'Nova AI', version: '1.0.0' },
  });
  await mcpRpc(srv, 'notifications/initialized', undefined, { isNotification: true }).catch(() => {});
}

export async function syncMcpTools(serverId) {
  const srv = getServer(serverId);
  if (!srv) throw new Error(`MCP server '${serverId}' nahi mila.`);
  await ensureMcpSession(srv);
  const res = await mcpRpc(srv, 'tools/list', {});
  const tools = Array.isArray(res?.tools) ? res.tools : [];
  srv.tools = tools.map((t) => ({
    name: String(t.name),
    description: String(t.description || '').slice(0, 400),
    inputSchema: t.inputSchema && typeof t.inputSchema === 'object'
      ? t.inputSchema
      : { type: 'object', properties: {} },
  }));
  srv.lastSyncAt = Date.now();
  srv.lastError = '';
  await saveMcpState();
  rebuildAgentToolMap();
  return srv.tools;
}

export function isMcpConnected(serverId = 'suno') {
  const srv = getServer(serverId);
  return Boolean(srv && srv.enabled && srv.accessToken);
}

export async function getMcpAccessToken(serverId = 'suno') {
  const srv = getServer(serverId);
  if (!srv || !srv.accessToken) return '';
  if (srv.expiresAt && Date.now() > srv.expiresAt - 60_000 && srv.refreshToken) {
    await refreshServerToken(srv);
  }
  return srv.accessToken || '';
}

const SUNO_IDEMPOTENCY_TOOLS = new Set([
  'audio-create', 'audio-covers-create', 'audio-extensions-create',
  'audio-full-song', 'audio-mashups-create', 'sounds-create', 'speech-create',
]);

export async function callMcpTool(serverId, toolName, args = {}) {
  const srv = getServer(serverId);
  if (!srv) throw new Error(`MCP server '${serverId}' nahi mila.`);
  const finalArgs = { ...(args || {}) };
  if (serverId === 'suno' && SUNO_IDEMPOTENCY_TOOLS.has(toolName) && !finalArgs.idempotency_key) {
    finalArgs.idempotency_key = randomUUID();
  }
  try {
    await ensureMcpSession(srv);
    return await mcpRpc(srv, 'tools/call', { name: toolName, arguments: finalArgs });
  } catch (err) {
    if (/session|initialize|404/i.test(err.message)) {
      mcpSessions.delete(srv.id);
      await ensureMcpSession(srv);
      return await mcpRpc(srv, 'tools/call', { name: toolName, arguments: finalArgs });
    }
    throw err;
  }
}

export async function callMcpJson(serverId, toolName, args = {}) {
  const res = await callMcpTool(serverId, toolName, args);
  const content = Array.isArray(res?.content) ? res.content : [];
  let text = content
    .map((item) => (item?.type === 'text' ? item.text : (item ? JSON.stringify(item) : '')))
    .filter(Boolean)
    .join('\n')
    .trim();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    if (res?.structuredContent && typeof res.structuredContent === 'object') {
      parsed = res.structuredContent;
    }
  }
  if (!parsed && res?.structuredContent) parsed = res.structuredContent;
  return { raw: res, text, data: parsed, isError: Boolean(res?.isError) };
}

function deepFindClipIds(obj, out = new Set()) {
  if (!obj || typeof obj !== 'object') return out;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (typeof item === 'string' && /^[0-9a-f-]{16,}$/i.test(item)) out.add(item);
      else deepFindClipIds(item, out);
    }
    return out;
  }
  if (Array.isArray(obj.clip_ids)) {
    for (const id of obj.clip_ids) if (typeof id === 'string') out.add(id);
  }
  if (typeof obj.clip_id === 'string') out.add(obj.clip_id);
  if (typeof obj.id === 'string' && /^[0-9a-f-]{16,}$/i.test(obj.id)) out.add(obj.id);
  if (Array.isArray(obj.clips)) {
    for (const c of obj.clips) deepFindClipIds(c, out);
  }
  if (Array.isArray(obj.data)) deepFindClipIds(obj.data, out);
  return out;
}

function deepFindUrlsByKeys(obj, keys, out = []) {
  if (!obj || typeof obj !== 'object') return out;
  if (Array.isArray(obj)) {
    for (const x of obj) deepFindUrlsByKeys(x, keys, out);
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && /^https?:\/\//i.test(v) && keys.some((re) => re.test(k))) {
      out.push(v);
    } else if (v && typeof v === 'object') {
      deepFindUrlsByKeys(v, keys, out);
    }
  }
  return out;
}

export async function sunoUploadAudioForCover(fileBytes, title = 'cover-reference.mp3', mimeType = 'audio/mpeg') {
  const start = await callMcpJson('suno', 'audio-upload-create', { title: String(title).slice(0, 250) });
  if (start.isError) throw new Error(`Suno upload-create failed: ${start.text}`);
  const d = start.data || {};
  const sessionId = d.id || d.upload_id || (/id["']?\s*[:=]\s*["']([a-zA-Z0-9_-]+)/i.exec(start.text)?.[1]);
  const uploadUrl = d.upload_url || d.presigned_url || d.url || (/(https:\/\/[^\s"'<>]+)/i.exec(start.text)?.[1]);
  if (!sessionId || !uploadUrl || /suno\.com\/.*upload/i.test(uploadUrl) && !/s3|storage|r2|gcs|amazonaws|cloudfront|presign/i.test(uploadUrl) && d.upload_page_url === uploadUrl) {
    // Try PUT first if upload_url looks like presigned storage; if only upload_page_url returned, explain clearly.
    if (!d.upload_url && d.upload_page_url) {
      throw new Error(`Suno ne direct binary upload URL nahi diya (sirf page URL: ${d.upload_page_url}). Apna song Suno par upload karke library/clip se cover banayein.`);
    }
  }
  const fields = d.fields || d.form_fields || null;
  if (fields && typeof fields === 'object') {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
    form.append('file', new Blob([fileBytes], { type: mimeType }), title);
    const up = await fetch(uploadUrl, { method: 'POST', body: form, signal: AbortSignal.timeout(90_000) });
    if (!up.ok) throw new Error(`Suno audio upload failed (${up.status}).`);
  } else {
    const up = await fetch(uploadUrl, {
      method: d.method || 'PUT',
      headers: { 'content-type': mimeType },
      body: fileBytes,
      signal: AbortSignal.timeout(90_000),
    });
    if (!up.ok) throw new Error(`Suno storage PUT failed (${up.status}).`);
  }
  const done = await callMcpJson('suno', 'audio-upload-complete', { id: String(sessionId), title: String(title).slice(0, 250) });
  if (done.isError) throw new Error(`Suno upload-complete failed: ${done.text}`);
  let clipIds = [...deepFindClipIds(done.data)];
  const wait = await callMcpJson('suno', 'audio-wait', {
    ...(clipIds.length ? { ids: clipIds.slice(0, 4) } : { id: String(done.data?.clip_id || sessionId) }),
    until: 'complete',
  });
  const waitedIds = [...deepFindClipIds(wait.data)];
  return waitedIds[0] || clipIds[0] || done.data?.clip_id || String(sessionId);
}

export async function sunoFetchPlayableAudioBytes(clipId, audioUrlHint = '') {
  const tryFetchAudio = async (href, withAuth = false) => {
    if (!href || !/^https?:\/\//i.test(href)) return null;
    const headers = {};
    if (withAuth) {
      const tok = await getMcpAccessToken('suno');
      if (tok) headers.authorization = `Bearer ${tok}`;
    }
    try {
      const r = await fetch(href, { headers, redirect: 'follow', signal: AbortSignal.timeout(90_000) });
      if (!r.ok) return null;
      const ctype = (r.headers.get('content-type') || '').toLowerCase();
      if (ctype.includes('text/html') || ctype.includes('application/json')) return null;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 4096) return null;
      const ext = ctype.includes('wav') ? '.wav' : ctype.includes('mp4') || ctype.includes('m4a') ? '.m4a' : '.mp3';
      return { bytes: buf, ext, sourceUrl: href };
    } catch {
      return null;
    }
  };

  // 1) Try audioUrlHint first if already direct CDN/audio URL
  if (audioUrlHint && /\.(mp3|wav|m4a|ogg)|cdn[12]?\.suno\.ai|audiopipe/i.test(audioUrlHint)) {
    const direct = await tryFetchAudio(audioUrlHint, false);
    if (direct) return direct;
  }

  let downloadBlockReason = '';
  let creditsRemaining = null;
  let lastMsg = '';

  // 2) Try official audio-download tool (confirm: false first so no unexpected credit burn)
  try {
    const dl = await callMcpJson('suno', 'audio-download', { id: clipId, format: 'mp3', confirm: false });
    if (dl.data && typeof dl.data.credits_remaining === 'number') {
      creditsRemaining = dl.data.credits_remaining;
    }
    if (dl.data?.message) lastMsg = String(dl.data.message);
    if (!dl.isError && !/requires_credit/i.test(dl.text)) {
      const urls = [
        ...deepFindUrlsByKeys(dl.data, [/download_url|url|audio/i]),
        ...collectAudioUrlsFromText(dl.text),
      ];
      for (const u of urls) {
        const res = await tryFetchAudio(u, false);
        if (res) return res;
      }
    } else if (/requires_credit/i.test(dl.text)) {
      downloadBlockReason = 'requires_download_credit';
    }
  } catch {
    /* fallback to OAuth stream */
  }

  // 3) Check direct CDN or Suno v0 stream only if allowed by account/API key
  const streamCandidates = [
    `https://api.suno.com/v0/audio/${encodeURIComponent(clipId)}/stream`,
    `https://cdn1.suno.ai/${encodeURIComponent(clipId)}.mp3`,
    `https://cdn2.suno.ai/${encodeURIComponent(clipId)}.mp3`,
  ];
  for (const href of streamCandidates) {
    const res = await tryFetchAudio(href, href.includes('api.suno.com'));
    if (res) return res;
  }
  return {
    bytes: null,
    reason: downloadBlockReason || 'stream_restricted',
    creditsRemaining,
    message: lastMsg || 'Suno OAuth app par raw MP3 streaming/download allowed nahi hai (credits_remaining=0).',
  };
}

export async function ensureSunoNovaWorkspace(workspaceName = 'NOVA AI Music') {
  const srv = getServer('suno');
  if (!srv || !srv.accessToken) return '';
  if (srv.sunoWorkspaceId) return srv.sunoWorkspaceId;

  const targetLower = workspaceName.trim().toLowerCase();
  const extractWorkspaces = (data, text) => {
    const list = [];
    if (Array.isArray(data?.workspaces)) list.push(...data.workspaces);
    else if (Array.isArray(data?.items)) list.push(...data.items);
    else if (Array.isArray(data?.data)) list.push(...data.data);
    else if (Array.isArray(data)) list.push(...data);
    if (!list.length && text) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed?.workspaces)) list.push(...parsed.workspaces);
        else if (Array.isArray(parsed?.data)) list.push(...parsed.data);
      } catch { /* ignore */ }
    }
    return list;
  };

  try {
    const listed = await callMcpJson('suno', 'workspaces-list', { query: workspaceName });
    const rows = extractWorkspaces(listed.data, listed.text);
    const exact = rows.find((w) => String(w?.name || '').trim().toLowerCase() === targetLower && w?.id);
    if (exact?.id) {
      srv.sunoWorkspaceId = String(exact.id);
      await saveMcpState();
      return srv.sunoWorkspaceId;
    }
  } catch {
    /* create if list failed */
  }

  try {
    const created = await callMcpJson('suno', 'workspaces-create', {
      name: workspaceName,
      description: 'Songs and cover tracks created automatically by Nova AI',
    });
    const newId = created.data?.id || created.data?.workspace?.id || created.data?.workspace_id
      || (/["']id["']\s*:\s*["']([^"']+)["']/i.exec(created.text || '')?.[1]);
    if (newId) {
      srv.sunoWorkspaceId = String(newId);
      await saveMcpState();
      return srv.sunoWorkspaceId;
    }
  } catch {
    /* fallback without workspace_id if plan disallows */
  }
  return '';
}

function sanitizeJsonSchema(schema) {
  if (!schema || typeof schema !== 'object') return { type: 'object', properties: {} };
  const out = {};
  if (schema.type) out.type = schema.type;
  if (schema.description) out.description = String(schema.description).slice(0, 300);
  if (Array.isArray(schema.enum)) out.enum = schema.enum.slice(0, 40);
  if (schema.properties && typeof schema.properties === 'object') {
    out.properties = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      out.properties[k] = sanitizeJsonSchema(v);
    }
  }
  if (Array.isArray(schema.required)) out.required = schema.required.filter((r) => typeof r === 'string');
  if (schema.items) out.items = sanitizeJsonSchema(schema.items);
  if (!out.type && out.properties) out.type = 'object';
  return out;
}

const SUNO_CURATED_TOOLS = new Set([
  'account-usage',
  'audio-create',
  'audio-covers-create',
  'audio-wait',
  'audio-retrieve',
  'audio-download',
  'audio-extensions-create',
  'audio-full-song',
  'library-list',
  'library-search',
  'voices-list',
  'workspaces-list',
  'sounds-create',
  'speech-create',
]);

function rebuildAgentToolMap() {
  mcpAgentToolMap.clear();
  for (const srv of mcpServers) {
    if (!srv.enabled || !srv.accessToken || !Array.isArray(srv.tools)) continue;
    for (const tool of srv.tools) {
      if (srv.id === 'suno' && !SUNO_CURATED_TOOLS.has(String(tool.name))) continue;
      const safeName = `mcp_${srv.id}__${String(tool.name).replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 64);
      mcpAgentToolMap.set(safeName, {
        serverId: srv.id,
        serverName: srv.name,
        toolName: tool.name,
        description: `[${srv.name}] ${tool.description || tool.name}`.slice(0, 360),
        parameters: sanitizeJsonSchema(tool.inputSchema),
      });
    }
  }
}

export function getMcpAgentTools() {
  rebuildAgentToolMap();
  const list = [];
  for (const [fnName, meta] of mcpAgentToolMap.entries()) {
    list.push({
      type: 'function',
      function: {
        name: fnName,
        description: meta.description,
        parameters: meta.parameters,
      },
    });
  }
  return list;
}

export function isMcpAgentTool(name) {
  return mcpAgentToolMap.has(String(name || ''));
}

function collectAudioUrlsFromText(text) {
  const urls = new Set();
  const raw = String(text || '');
  for (const m of raw.matchAll(/https?:\/\/[^\s"'<>)]+(?:\.(?:mp3|wav|m4a|ogg|aac)(?:\?[^\s"'<>)]*)?|cdn[12]?\.suno\.ai[^\s"'<>)]*|audiopipe\.suno\.ai[^\s"'<>)]*)/gi)) {
    urls.add(m[0].replace(/[),.;]+$/, ''));
  }
  return [...urls];
}

export async function executeMcpAgentTool(name, args = {}) {
  const meta = mcpAgentToolMap.get(String(name || ''));
  if (!meta) return `MCP tool '${name}' active nahi hai.`;
  const result = await callMcpTool(meta.serverId, meta.toolName, args);
  const content = Array.isArray(result?.content) ? result.content : [];
  const textParts = [];
  for (const item of content) {
    if (item?.type === 'text' && item.text) textParts.push(item.text);
    else if (item?.type === 'resource' && item.resource?.uri) textParts.push(`Resource: ${item.resource.uri}`);
    else if (item?.type === 'audio' && item.data) textParts.push(`Audio clip returned (${item.mimeType || 'audio/mpeg'}).`);
    else if (item) textParts.push(JSON.stringify(item));
  }
  const summary = textParts.join('\n').trim() || JSON.stringify(result || {});
  const audioLines = collectAudioUrlsFromText(summary).map((u) => `AUDIO_URL:${u}`);
  const finalOut = audioLines.length ? `${summary}\n${audioLines.join('\n')}` : summary;
  return result?.isError ? `MCP error (${meta.toolName}): ${finalOut}` : finalOut;
}
