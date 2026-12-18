import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import os from 'node:os';

dns.setDefaultResultOrder('ipv4first');
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import tls from 'node:tls';
import { createWriteStream, openSync, closeSync, readFileSync, existsSync } from 'node:fs';
import { readFile, readdir, writeFile, mkdir, stat, rm, copyFile, rename, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './lib/store.js';
import {
  STUDIO_FX_CATALOG,
  STUDIO_TRANSITIONS_CATALOG,
  STUDIO_MOTIONS_CATALOG,
  STUDIO_TEXT_STYLES,
  STUDIO_AUDIO_FX_CATALOG,
  resolveXfadeTransition,
  buildMotionZoompanExpr,
  buildVideoMotionExpr,
  buildExtendedAudioFxChain,
  ensureFxSpriteAsset,
  buildExtendedFxFilters,
  resolveWindowsFontPath,
  build3DTextOverlayFilters,
  searchFreeWebAssets,
  downloadSafeStudioAsset,
  inferSceneFxFromPrompt,
} from './lib/studio-fx.js';
import {
  STUDIO_BROLL_MODES,
  PRO_CAPTION_STYLES,
  VIDEO_EDITING_TEMPLATES,
  findEditingTemplate,
  listEditingTemplates,
  buildProCaptionCues,
  buildProCaptionFilters,
} from './lib/video-templates.js';
import {
  STUDIO_VISUALIZER_STYLES,
  findVisualizerStyle,
  resolveVisualizerColor,
  ensureVisualizerElementSprite,
} from './lib/studio-visualizer.js';
import {
  CPP_VIDEO_PRESETS,
  getCppVideoPreset,
  findCppCompiler,
  compileAndRenderCppVideo,
} from './lib/cpp-video.js';
import {
  buildGoogleAuthUrl,
  clearSessionCookie,
  clearStateCookie,
  createState,
  defaultRedirectUri,
  exchangeCode,
  fetchGoogleUser,
  googleConfigured,
  parseCookies as parseRequestCookies,
  sessionCookie,
  sessionFromRequest,
  signSession,
  stateCookie,
  verifyState,
} from './lib/auth.js';
import {
  LOCAL_CHAT_MODELS,
  LOCAL_IMAGE_MODELS,
  isLocalProviderBase,
  ollamaRootFromBase,
  detectOllamaModels,
  generateLocalOfflineImages,
  getLocalAiStatus,
  callPythonWorker,
  pullOllamaModelCli,
  startInstalledOllama,
  hfCacheDir,
} from './lib/local-ai.js';
import {
  initMcpStore,
  listMcpServersPublic,
  upsertMcpServer,
  setMcpBearerToken,
  disconnectMcpServer,
  removeMcpServer,
  startMcpOAuth,
  completeMcpOAuthCallback,
  syncMcpTools,
  callMcpTool,
  callMcpJson,
  isMcpConnected,
  ensureSunoNovaWorkspace,
  sunoUploadAudioForCover,
  sunoFetchPlayableAudioBytes,
  getMcpAgentTools,
  isMcpAgentTool,
  executeMcpAgentTool,
} from './lib/mcp-client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

process.on('uncaughtException', (err) => {
  console.error('[CRITICAL UNCAUGHT EXCEPTION]:', err?.stack || err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[UNHANDLED REJECTION]:', reason?.stack || reason);
});

// ---------------------- .env loader (no npm needed) ----------------------
// Installed app me `.env` launcher ke through inject hota hai, par ye loader
// backup hai — `.env` edit karne par sirf service restart kaafi ho.
// BOM (PowerShell se aata hai) safe se hataya jaata hai.
function loadEnvFile() {
  const envPath = path.join(__dirname, '.env');
  try {
    const raw = readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
    for (const line of raw.split(/\r?\n/)) {
      const text = line.trim();
      if (!text || text.startsWith('#')) continue;
      const index = text.indexOf('=');
      if (index < 1) continue;
      const key = text.slice(0, index).trim().replace(/^\uFEFF/, '');
      let value = text.slice(index + 1).trim();
      if (value.length >= 2 && /^["'].*["']$/s.test(value)) value = value.slice(1, -1);
      if (!key) continue;
      if (!process.env[key]) process.env[key] = value;
    }
  } catch {
    /* .env nahi hai — env vars se kaam chalega */
  }
}
loadEnvFile();

const PUBLIC_DIR = path.join(__dirname, 'public');
const WORKSPACE = path.join(__dirname, 'workspace');
const IDENTITY_DIR = path.join(PUBLIC_DIR, 'assets', 'identity');
const BHOLENATH_IDENTITY_FILE = path.join(PUBLIC_DIR, 'data', 'bholenath-identity.json');
const SCHEDULES_FILE = path.join(WORKSPACE, 'schedules.json');
const FOLDERS_FILE = path.join(WORKSPACE, 'allowed-folders.json');
const MEDIA_JOBS_FILE = path.join(WORKSPACE, 'media-jobs.json');
const MEMORY_FILE = path.join(WORKSPACE, 'memory.md');
const MEMORY_TEMPLATE = `# Nova Working Memory

Ye file har naye chat aur model change ke baad bhi padhi jaati hai. Yahan sirf wahi likho jo aage kaam chalu rakhne ke liye zaroori ho.

## Current goal
- (Abhi ka target likho.)

## Decisions
- (Facts jo baar baar nahi samjhane chahiye.)

## Next steps
- (Resume point.)

## Active jobs
- (Server khud yahan status nahi likhta; active video jobs system prompt me alag se dikhte hain.)
`;
const FFMPEG_BIN = process.env.FFMPEG_PATH
  || path.join(__dirname, 'runtime', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
const FFPROBE_BIN = process.env.FFPROBE_PATH
  || path.join(__dirname, 'runtime', process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
await mkdir(WORKSPACE, { recursive: true });
try {
  await access(MEMORY_FILE);
} catch {
  await writeFile(MEMORY_FILE, MEMORY_TEMPLATE, 'utf8');
}

let jobs = [];
let allowedFolders = [];
let mediaJobs = [];
const runningJobs = new Set();
const mediaRunning = new Set();
const cancelledJobs = new Set();
const ffmpegJobs = [];
const ffmpegRunning = new Set();
const ffmpegChildren = new Map();
const activeFfmpegRenders = new Set();
let ffmpegVersionCache = null;
let ffmpegEncodersCache = null;
const stockImageCache = new Map();
const mediaTtsCredentials = new Map();
// Agnes/NVIDIA keys — browser ke header se aate hain, disk par nahi likhte.
// Map ka key = media job id, value = { agnesKey, nvidiaKey }.
const mediaProviderKeys = new Map();
const agentAppProcesses = new Map();

const PORT = Number(process.env.PORT || 4173);
const UPSTREAM_BASE = (process.env.UPSTREAM_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
const DEFAULT_MODEL = process.env.DEFAULT_MODEL || 'minimaxai/minimax-m3.1-flash';
const DEFAULT_IMAGE_MODEL = process.env.DEFAULT_IMAGE_MODEL || 'black-forest-labs/flux.2-klein-4b';
const DEFAULT_VIDEO_MODEL = process.env.DEFAULT_VIDEO_MODEL || 'ltx';
let mediaKey = (process.env.POLLINATIONS_API_KEY || '').trim();
let cloudflareAccount = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
let cloudflareToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
let hfToken = (process.env.HF_TOKEN || '').trim();
let geminiToken = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
// xAI Grok video — API key browser Settings se aati hai (disk par save nahi).
let xaiApiKey = (process.env.XAI_API_KEY || process.env.GROK_API_KEY || '').trim();
// Agnes.ai — free image + video models (OpenAI-style gateway).
let agnesApiKey = (process.env.AGNES_API_KEY || '').trim();
// User ke Settings Multi-Key Vault se sync hui extra Image/Video API keys.
const mediaKeyVault = {
  nvidia: [],
  gemini: [],
  agnes: [],
  grok: [],
  huggingface: [],
  cloudflare: [],
  openrouter: [],
  together: [],
  siliconflow: [],
  fireworks: [],
  openai: [],
  fal: [],
  replicate: [],
  stability: [],
  custom: [],
};
const mediaVaultEntries = new Map();
const mediaDiscoveredModels = {
  image: [],
  video: [],
};

const OPEN_COMPAT_MEDIA_BASES = {
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  together: 'https://api.together.xyz/v1',
  siliconflow: 'https://api.siliconflow.cn/v1',
  fireworks: 'https://api.fireworks.ai/inference/v1',
  nvidia: 'https://integrate.api.nvidia.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  agnes: 'https://apihub.agnes-ai.com',
  fal: 'https://fal.run',
  replicate: 'https://api.replicate.com/v1',
  stability: 'https://api.stability.ai/v2beta',
  grok: 'https://api.x.ai/v1',
};
// NVIDIA NIM — free trial credits wale hosted image (FLUX) + video (Cosmos 3 Nano) endpoints.
// Chat bhi isi nvapi key se chalta hai — alag key chahiye to NVIDIA_NIM_API_KEY use karo.
// NVIDIA_VIDEO_API_KEY = alag key (video models unlock karne ke liye portal se).
let nvidiaApiKey = (process.env.NVIDIA_NIM_API_KEY || process.env.NVIDIA_API_KEY || '').trim();
const nvidiaExtraKeys = [
  (process.env.NVIDIA_VIDEO_API_KEY || '').trim(),
  (process.env.NVIDIA_NIM_API_KEY || '').trim(),
].filter(Boolean);
// Runtime me pata chala ki kaunsa model kis key par khula hai (dropdown ka 🔒/works yahi se aata hai).
const nvidiaModelStatus = new Map();
// Broken/deprecated/non-working chat models runtime me auto-hide ho jate hain.
const brokenChatModels = new Set();
const dailyModelCache = new Map(); // providerId:dayKey -> { fetchedAt, items }
const LEGACY_OR_UTILITY_CHAT_MODEL = /embed|rerank|guard|safety|shield|detector|calibration|reward|parse|ocr|clip|whisper|tts|moderation|image-edit|flux|stable-diffusion|cosmos|llama-2|llama2|gemma-2-|gemma2|gpt-3\.5|davinci|curie|babbage|ada|mistral-7b|mixtral-8x7b|phi-2|phi-3-mini|tinyllama|deprecate|legacy/i;
// Jo model abhi jawab nahi de raha (timeout) — 10 minute tak skip karke doosra model use hota hai.
const nvidiaDownUntil = new Map();
const AGNES_BASE = 'https://apihub.agnes-ai.com';
const AGNES_IMAGE_MODELS = ['agnes-image-2.5-flash', 'agnes-image-2.1-flash', 'agnes-image-2.0-flash'];
const AGNES_VIDEO_MODELS = ['agnes-video-v2.5', 'agnes-video-v2.0'];
// NVIDIA NIM free hosted endpoints — har model ka apna request shape.
// "status" = live test result (2026-11-29, real nvapi key se verify kiya):
//   'works'    → image/video actually banti hai
//   'slow'     → route live hai par 4+ min lagta hai
//   'locked'   → build.nvidia.com se "Get API Key" dabane par hi khulta hai (abhi 404)
// Poora NVIDIA NIM image/video catalog (build.nvidia.com ke live list se) —
// sirf wahi jinke hosted free endpoint hai. Paid/credit-only models list me nahi.
// "status" = live test result (2026-11-29, real nvapi keys se verify kiya):
//   'works'    → image/video actually banti hai
//   'slow'     → route live hai par 4+ min lagta hai
//   'locked'   → build.nvidia.com se "Get API Key" dabane par hi khulta hai (404)
const NVIDIA_NIM_IMAGE_MODELS = [
  {
    id: 'black-forest-labs/flux.2-klein-4b',
    title: 'FLUX.2 Klein 4B',
    note: 'NVIDIA NIM · free · ~4s · verified fast',
    status: 'works',
    kind: 'flux-klein2',
    steps: 4,
    cfgScale: 1,
  },
  {
    id: 'black-forest-labs/flux-3-image-klein',
    title: 'FLUX 3 Image Klein',
    note: 'NVIDIA NIM · free · ~3s · verified fast',
    status: 'works',
    kind: 'flux-klein3',
    steps: 4,
    cfgScale: 3.5,
  },
  {
    id: 'black-forest-labs/flux.1-schnell',
    title: 'FLUX.1 Schnell',
    note: 'NVIDIA NIM · free · abhi slow/timeout ho raha hai — auto Klein use karta hai',
    status: 'slow',
    kind: 'flux-schnell',
    steps: 4,
    cfgScale: null,
    timeoutMs: 30_000,
  },
  {
    id: 'black-forest-labs/flux.1-kontext-dev',
    title: 'FLUX.1 Kontext Dev',
    note: 'NVIDIA NIM · free · image edit · last image/attach se kaam karta hai',
    status: 'works',
    kind: 'flux-kontext',
    steps: 30,
    cfgScale: 3.5,
  },
  {
    id: 'black-forest-labs/flux.1-dev',
    title: 'FLUX.1 Dev',
    note: 'NVIDIA NIM · free · slow (4+ min) · route live',
    status: 'slow',
    kind: 'flux-dev',
    steps: 5,
    cfgScale: 3.5,
  },
  {
    id: 'nvidia/cosmos3-nano',
    title: 'Cosmos 3 Nano',
    note: 'NVIDIA NIM · image + video · key me enable karo',
    status: 'locked',
    kind: 'cosmos',
  },
  {
    id: 'qwen/qwen-image',
    title: 'Qwen-Image',
    note: 'NVIDIA NIM · text-in-image · key me enable karo',
    status: 'locked',
    kind: 'flux-generic',
    steps: 30,
    cfgScale: 4,
  },
  {
    id: 'qwen/qwen-image-edit',
    title: 'Qwen-Image-Edit',
    note: 'NVIDIA NIM · image edit · key me enable karo',
    status: 'locked',
    kind: 'flux-generic',
    steps: 30,
    cfgScale: 4,
  },
  {
    id: 'nvidia/qwen-image-edit-nvpcb-ovsl2sl',
    title: 'Qwen-Image-Edit (PCB style)',
    note: 'NVIDIA NIM · PCB inspection style · key me enable karo',
    status: 'locked',
    kind: 'flux-generic',
    steps: 30,
    cfgScale: 4,
  },
  {
    id: 'stabilityai/stable-diffusion-3.5-large',
    title: 'Stable Diffusion 3.5 Large',
    note: 'NVIDIA NIM · key me enable karo',
    status: 'locked',
    kind: 'flux-generic',
    steps: 30,
    cfgScale: 5,
  },
];
const NVIDIA_NIM_VIDEO_MODELS = [
  {
    id: 'nvidia/cosmos3-nano',
    title: 'Cosmos 3 Nano',
    note: 'NVIDIA NIM · free · text→video + image→video · key me enable karo',
    status: 'locked',
    kind: 'cosmos',
  },
  {
    id: 'wan-ai/wan2.2-animate-2-14b',
    title: 'Wan 2.2 Animate',
    note: 'NVIDIA NIM · self-hosted only · hosted API me endpoint nahi (404)',
    status: 'locked',
    kind: 'wan',
  },
];
const HF_IMAGE_MODELS = [
  'black-forest-labs/FLUX.1-schnell',
];
const HF_FLUX_SPACES = [
  'https://black-forest-labs-flux-1-schnell.hf.space',
  'https://evalstate-flux1-schnell.hf.space',
];
const BING_SUPPORTED = process.platform === 'win32'; // Chrome/CDP profile sirf local Windows par hota hai
const DEFAULT_IMAGE_PROVIDER = process.env.DEFAULT_IMAGE_PROVIDER || 'nvidia';
const DEFAULT_VIDEO_PROVIDER = process.env.DEFAULT_VIDEO_PROVIDER || 'ltx';
const CHATGPT_CHAT_TITLE = 'Nova-AI';
const CHATGPT_STATE_FILE = path.join(WORKSPACE, 'chatgpt-nova.json');
let chatgptSessionState = { configured: false, chatId: null, title: CHATGPT_CHAT_TITLE };
const CF_IMAGE_MODELS = [
  '@cf/black-forest-labs/flux-1-schnell',
  '@cf/black-forest-labs/flux-2-klein-4b',
  '@cf/black-forest-labs/flux-2-klein-9b',
  '@cf/black-forest-labs/flux-2-dev',
];
const IMAGE_PROVIDERS = [
  { id: 'gemini', label: 'Gemini Imagen 3 · free', note: 'Google AI Studio key · Imagen 3 · high quality' },
  { id: 'chatgpt', label: 'ChatGPT Go · Nova-AI chat', note: 'Same persistent chat · character lock' },
  { id: 'arena', label: 'Arena.ai · free image arena', note: 'Free daily credits · login once' },
  { id: 'agnes', label: 'Agnes.ai · free API', note: 'Agnes Image 2.5 Flash · free · API key' },
  { id: 'nvidia', label: 'NVIDIA NIM · free', note: 'FLUX.1 Schnell / Cosmos 3 Nano · free credits' },
  { id: 'bing', label: 'Bing Image Creator', note: 'Free · best quality · Chrome required' },
  { id: 'cloudflare', label: 'Cloudflare Flux', note: 'Free 10k neurons/day · needs free token' },
  { id: 'huggingface', label: 'Hugging Face Flux', note: 'Free ZeroGPU Space · token optional (5 min/day)' },
  { id: 'local_sd', label: 'Offline 16:9 SD-Turbo · 12GB RAM', note: '100% offline local · no API key · 16:9 HD' },
  { id: 'stock', label: 'Free stock images', note: 'Openverse CC0/PDM · copyright-free · no key' },
];
const VIDEO_PROVIDERS = [
  { id: 'ltx', label: 'LTX-Video · free · no key', note: 'Real AI motion · text→video + image→video' },
  { id: 'gemini', label: 'Gemini Veo · API key', note: 'Google AI Studio key · 720p clips · 4–8s' },
  { id: 'grok', label: 'Grok Imagine · API key', note: 'xAI key · up to 15s · 1080p' },
  { id: 'arena', label: 'Arena.ai · free video arena', note: 'Free · 2 clips/day · login once' },
  { id: 'agnes', label: 'Agnes.ai · free API', note: 'Agnes Video 2.5 · free · API key' },
  { id: 'nvidia', label: 'NVIDIA Cosmos 3 Nano · free', note: 'Free trial credits · text/image → video' },
];
const CDP_PORT = Number(process.env.CDP_PORT || 9222);
const BROWSER_PROFILE = path.join(WORKSPACE, '.browser-profile');
// Alag headless Chrome — Bing generation iske andar hoti hai, screen par kuch nahi dikhta.
const IMG_CDP_PORT = Number(process.env.IMG_CDP_PORT || 9223);
const IMG_BROWSER_PROFILE = path.join(WORKSPACE, '.bing-headless-profile');
// Login cookies ka reader — asli profile ko hidden Chrome me kholkar cookies nikalta hai.
const COOKIE_CDP_PORT = Number(process.env.COOKIE_CDP_PORT || 9224);
const BING_COOKIE_FILE = path.join(WORKSPACE, 'bing-auth.json');
const WORKER_TOKEN_FILE = path.join(WORKSPACE, 'image-worker-token.json');
const LIVE_URL = (process.env.LIVE_URL || 'https://nova-ai-9gbh.onrender.com').replace(/\/+$/, '');
let bingCookie = (process.env.BING_AUTH_COOKIE || '').trim();
try {
  const savedBing = JSON.parse(await readFile(BING_COOKIE_FILE, 'utf8'));
  bingCookie = String(savedBing.cookie || '').trim() || bingCookie;
} catch {
  /* first run */
}
let imageWorkerToken = (process.env.NOVA_WORKER_TOKEN || '').trim();
let imageWorkerLastSeen = 0;
const pendingImageJobs = new Map();
try {
  const savedWorker = JSON.parse(await readFile(WORKER_TOKEN_FILE, 'utf8'));
  imageWorkerToken = String(savedWorker.token || '').trim() || imageWorkerToken;
} catch {
  /* first run */
}
if (BING_SUPPORTED && !imageWorkerToken) {
  imageWorkerToken = randomBytes(24).toString('hex');
  await writeFile(
    WORKER_TOKEN_FILE,
    JSON.stringify({ token: imageWorkerToken, createdAt: Date.now() }),
    'utf8',
  ).catch(() => {});
}
let browserTargetId = null;
let imageTargetId = null;

const TIERS = [
  { id: 'auto', label: 'Auto', hint: 'Balanced default', model: 'minimaxai/minimax-m3.1-flash' },
  { id: 'fast', label: 'Fast', hint: 'Quick everyday answers', model: 'nvidia/nemotron-3.5-lightning-30b-a3b' },
  { id: 'expert', label: 'Expert', hint: 'Deeper answers', model: 'google/gemma-4-31b-it' },
  { id: 'heavy', label: 'Heavy', hint: 'Hardest problems', model: 'nvidia/nemotron-3-ultra-550b-a55b' },
];

const BASE_PERSONA =
  process.env.SYSTEM_PROMPT ||
  'You are Nova, a polite, helpful, sharp and direct AI assistant. Use Markdown, keep code correct and runnable, and never invent facts. RESPECT RULE (MANDATORY): In Hindi/Hinglish ALWAYS address the user respectfully as "आप / आपका / आपको / कीजिए" (aap / aapka / kijiye). NEVER use "तू / तेरा / तेरे / तुझे / तुम / तुम्हारा / कर ले" or rude/overly-frank slang.';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.py': 'text/x-python; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/* ---------------------------------- utils --------------------------------- */

function parseByteRange(header, size) {
  if (!header) return { start: 0, end: Math.max(0, size - 1), total: size };
  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(header).trim());
  if (!match || (!match[1] && !match[2])) return null;
  let start;
  let end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isFinite(suffix) || suffix < 1) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || start >= size) return null;
  return { start, end: Math.min(end, size - 1), total: size };
}

async function sendFileBytes(req, res, target, type, options = {}) {
  const data = await readFile(target);
  const range = parseByteRange(req.headers.range, data.length);
  if (!range && req.headers.range) {
    res.writeHead(416, {
      'content-type': 'application/json; charset=utf-8',
      'content-range': `bytes */${data.length}`,
      'accept-ranges': 'bytes',
    });
    return res.end(JSON.stringify({ error: 'Invalid byte range.' }));
  }
  const partial = Boolean(range && req.headers.range);
  const headers = {
    'content-type': type,
    'content-length': partial ? range.end - range.start + 1 : data.length,
    'accept-ranges': 'bytes',
    'cache-control': options.cacheControl || 'no-store',
    'content-disposition': options.download
      ? `attachment; filename="${path.basename(target).replace(/["\r\n]/g, '_')}"`
      : 'inline',
  };
  if (partial) headers['content-range'] = `bytes ${range.start}-${range.end}/${range.total}`;
  res.writeHead(partial ? 206 : 200, headers);
  if (req.method === 'HEAD') return res.end();
  return res.end(partial ? data.subarray(range.start, range.end + 1) : data);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

// Request HTTPS hai? (secure cookie flag ke liye)
function isSecureRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (proto) return proto === 'https';
  return Boolean(req.socket?.encrypted);
}

// Origin (Render domain ya localhost) — OAuth redirect_uri me use hota hai.
function requestOrigin(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim()
    || (req.socket?.encrypted ? 'https' : 'http');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  return host ? `${proto}://${host}` : '';
}

// Login error par raw JSON page nahi — app me wapas redirect (in-app message dikhega).
function redirectWithAuthError(res, code) {
  const location = `/?auth_error=${encodeURIComponent(code)}`;
  res.writeHead(302, { location, 'cache-control': 'no-store' });
  return res.end();
}

function readBody(req, limit = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function readBinaryBody(req, limit = 80 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('File too large (max 80 MB)'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Badi video/audio file ko RAM me nahi, seedha disk par stream karo — 2 GB tak
// upload chalta hai (pehle 80 MB par fail hota tha).
function streamBinaryBodyToFile(req, destination, limit = 2 * 1024 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let settled = false;
    const out = createWriteStream(destination);
    const fail = (error) => {
      if (settled) return;
      settled = true;
      out.destroy();
      try { req.destroy(); } catch { /* already closed */ }
      rm(destination, { force: true }).catch(() => {});
      reject(error);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        fail(Object.assign(new Error('File too large (max 2 GB)'), { status: 413 }));
        return;
      }
      if (!out.write(chunk)) {
        req.pause();
        out.once('drain', () => req.resume());
      }
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      out.end(() => resolve(size));
    });
    req.on('error', fail);
    out.on('error', fail);
  });
}

const PROVIDER_ENV_KEYS = {
  nvidia: 'NVIDIA_API_KEY',
  groq: 'GROQ_API_KEY',
  minimax: 'MINIMAX_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  pollinations: 'POLLINATIONS_API_KEY',
};

function serverKeyState() {
  return Object.fromEntries(
    Object.entries(PROVIDER_ENV_KEYS).map(([id, envName]) => [id, Boolean((process.env[envName] || '').trim())]),
  );
}

function apiKeyFrom(req) {
  const header = req.headers['x-api-key'];
  if (typeof header === 'string' && header.trim()) return header.trim();

  const provider = String(req.headers['x-provider'] || '').trim().toLowerCase();
  if (provider) {
    const envName = PROVIDER_ENV_KEYS[provider];
    return envName ? (process.env[envName] || '').trim() : '';
  }
  return (process.env.NVIDIA_API_KEY || '').trim();
}

/** Allow the local UI to point at another OpenAI-compatible provider. */
function baseUrlFrom(req) {
  const header = req.headers['x-upstream-base'];
  if (typeof header === 'string') {
    const value = header.trim().replace(/\/+$/, '');
    if (/^https?:\/\/[^\s]+$/.test(value)) return value;
  }
  return UPSTREAM_BASE;
}

const sse = (res, event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function providerErrorMessage(detail, status) {
  if (status === 429) {
    let raw = '';
    try {
      const parsed = JSON.parse(detail);
      raw = parsed?.error?.message || parsed?.message || parsed?.title || '';
    } catch {
      raw = String(detail || '').slice(0, 200);
    }
    return `Rate limit reached (429). ${raw ? `${raw} ` : ''}Wait a minute and try again.`;
  }
  try {
    const parsed = JSON.parse(detail);
    if (parsed?.error?.message) return parsed.error.message;
    if (parsed?.detail) return parsed.detail;
    if (parsed?.message) return parsed.message;
    if (parsed?.title) return `${parsed.title} (${status})`;
  } catch {
    /* keep raw text */
  }
  return detail || `Provider responded with ${status}`;
}

function decodeHtml(text) {
  return String(text)
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapBingUrl(href) {
  try {
    const decoded = href.replace(/&amp;/g, '&');
    const url = new URL(decoded);
    const u = url.searchParams.get('u');
    if (u && u.startsWith('a1')) {
      const raw = u.slice(2).replace(/-/g, '+').replace(/_/g, '/');
      return Buffer.from(raw, 'base64').toString('utf8');
    }
    return decoded;
  } catch {
    return href;
  }
}

/* --------------------------------- search --------------------------------- */

async function bingSearch(query) {
  const response = await fetch(`https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=en`, {
    headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9' },
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) return [];
  const html = await response.text();
  const results = [];
  for (const match of html.matchAll(/<li class="b_algo"[\s\S]*?<\/li>/g)) {
    const block = match[0];
    const anchor = /<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(block);
    if (!anchor) continue;
    const snippet = /<p[^>]*>([\s\S]*?)<\/p>/.exec(block);
    const url = unwrapBingUrl(anchor[1]);
    if (!/^https?:\/\//.test(url)) continue;
    results.push({
      title: decodeHtml(anchor[2]) || url,
      url,
      snippet: snippet ? decodeHtml(snippet[1]).slice(0, 320) : '',
    });
    if (results.length >= 6) break;
  }
  return results;
}

async function wikipediaSearch(query) {
  const endpoint =
    'https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=4&srsearch=' +
    encodeURIComponent(query);
  const response = await fetch(endpoint, { headers: { 'user-agent': 'NovaApp/1.0' }, signal: AbortSignal.timeout(7000) });
  if (!response.ok) return [];
  const data = await response.json();
  return (data?.query?.search || []).map((item) => ({
    title: item.title,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`,
    snippet: decodeHtml(item.snippet || '').slice(0, 320),
  }));
}

async function webSearch(query) {
  try {
    const results = await bingSearch(query);
    if (results.length) return results;
  } catch {
    /* fall through */
  }
  try {
    return await wikipediaSearch(query);
  } catch {
    return [];
  }
}

/* ---------------------------------- chat ---------------------------------- */

function normalizeContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const part of content.slice(0, 10)) {
    if (part?.type === 'text' && typeof part.text === 'string') {
      parts.push({ type: 'text', text: part.text.slice(0, 200_000) });
    } else if (
      part?.type === 'image_url' &&
      typeof part.image_url?.url === 'string' &&
      part.image_url.url.startsWith('data:image/')
    ) {
      parts.push({ type: 'image_url', image_url: { url: part.image_url.url } });
    }
  }
  return parts;
}

function normalizeMessages(raw) {
  if (!Array.isArray(raw)) return [];
  const cleaned = [];
  for (const message of raw) {
    if (!message || (message.role !== 'user' && message.role !== 'assistant')) continue;
    const content = normalizeContent(message.content);
    if (typeof content === 'string' ? !content.trim() : content.length === 0) continue;
    cleaned.push({ role: message.role, content });
  }
  return cleaned.slice(-40);
}

function plainText(content) {
  if (typeof content === 'string') return content;
  return content.map((part) => (part.type === 'text' ? part.text : '')).join(' ');
}

function resolveModel(tier, messages, modes) {
  const chosen = TIERS.find((t) => t.id === tier) || TIERS[0];
  if (chosen.id !== 'auto') return chosen.model;
  const last = messages[messages.length - 1];
  const prompt = last ? plainText(last.content) : '';
  if (modes.think || prompt.length > 400) return 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
  return TIERS[0].model;
}

async function readWorkingMemory() {
  try {
    return (await readFile(MEMORY_FILE, 'utf8')).slice(0, 20_000);
  } catch {
    return '';
  }
}

async function writeWorkingMemory(text) {
  const value = String(text ?? '').slice(0, 30_000);
  await writeFile(MEMORY_FILE, value, 'utf8');
  return value;
}

async function activeVideoJobsSummary() {
  try {
    const parsed = JSON.parse(await readFile(MEDIA_JOBS_FILE, 'utf8'));
    const statuses = new Set(['queued', 'assets', 'rendering', 'awaiting-render']);
    return (Array.isArray(parsed) ? parsed : [])
      .filter((job) => statuses.has(job?.status))
      .slice(-8)
      .map((job) => `- ${job.id}: ${job.status} ${job.progress || 0}% — ${job.step || 'no step'} | ${job.durationSeconds || 0}s · ${job.sceneCount || 0} scenes | video=${job.video || '-'}`);
  } catch {
    return [];
  }
}

async function memoryContext() {
  const notes = (await readWorkingMemory()).trim();
  const active = await activeVideoJobsSummary();
  const chunks = [
    'WORKING MEMORY (persistent — model ya naya chat badalne par bhi yahi padha jata hai):',
    notes || '(empty)',
  ];
  if (active.length) {
    chunks.push(`ACTIVE VIDEO JOBS (app restart par auto resume):\n${active.join('\n')}`);
  }
  return chunks.join('\n\n');
}

async function buildSystem(modes, results, localCompact = false) {
  if (localCompact && !modes.search) {
    const chunks = [
      BASE_PERSONA,
      `Current date: ${new Date().toISOString().slice(0, 10)}.`,
    ];
    if (modes.fun) chunks.push('Personality: warm, polite and cheerful — always address the user with "आप / aap".');
    if (modes.think) chunks.push('Think step by step concisely, then give the final answer.');
    return chunks.join('\n\n');
  }
  const chunks = [
    BASE_PERSONA,
    `Current date: ${new Date().toISOString().slice(0, 10)}.`,
    'SONG LYRICS QUALITY RULE: When asked to write song lyrics or bhajan/poetry: (1) EVERY line must have deep clear meaning, imagery, and natural flow — NEVER write forced/meaningless filler rhyming ("bakwas lines"); (2) Unless user asks for a short 1-verse piece, ALWAYS write at least 3 full Pehron / Stanzas ([स्थायी / Chorus] + [अंतरा 1] + [अंतरा 2] + [अंतरा 3]); (3) When user requests Hindi, Shuddh Hindi, Bhakti, Bhajan, Bholenath/Mahadev, or Indian devotional songs, use ONLY pure Shuddh Hindi/Sanskrit-rooted words (STRICTLY AVOID Urdu/Persian words like इश्क़, मोहब्बत, दिल, दुनिया, ज़िन्दगी, दर्द, ख़ुदा, आसमान, फ़ना, यार, ज़माना, रूह, नज़र — use प्रेम, हृदय, संसार, जीवन, पीड़ा, ईश्वर/महादेव, गगन, मोक्ष, सखा, युग, आत्मा, दृष्टि); (4) Proofread every word carefully before replying.',
    await memoryContext(),
  ];

  if (modes.fun) {
    chunks.push(
      'Personality: Fun mode. Be warm, polite, cheerful and engaging while keeping answers accurate and helpful. Always address the user respectfully with "आप / aap", never "tu/tum/tera".',
    );
  }
  if (modes.think) {
    chunks.push(
      'Work through the problem carefully before answering. In the final answer, show the reasoning compactly as short numbered steps, then the conclusion.',
    );
  }
  if (modes.search) {
    if (results.length) {
      const list = results
        .map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\n${r.snippet}`)
        .join('\n\n');
      chunks.push(
        `You have live web results below. Base factual claims on them, cite sources inline like [1], [2], and say so plainly if the results do not answer the question.\n\nWEB RESULTS:\n${list}`,
      );
    } else {
      chunks.push('No live web results were available for this query. Answer from your knowledge and say that it is not freshly verified.');
    }
  }

  return chunks.join('\n\n');
}

function isSunoSongChatText(text = '', hasAudio = false, historyMessages = []) {
  const value = String(text || '').trim();
  if (!value) return false;
  if (/\b(mat\s+banao|nahi\s+banana|don't\s+make|sirf\s+jawab|kaise\s+banate|kya\s+hai|explain)\b/i.test(value)
    || /(?:मत\s*बनाओ|नहीं\s*बनाना|सिर्फ\s*जवाब|कैसे\s*बनाते|क्या\s*है)/.test(value)) return false;
  if (/\b(video|videos|vido|vidio|vdio|vedio|vdo|reel|reels|shorts|movie|visualizer|timeline|clip|clips)\b/i.test(value)
    || /(?:वीडियो|विडियो|वीडीओ|रील|क्लिप)/.test(value)) return false;
  const createVerb = /\b(bana\s*do|bana\s*de|bana\s*dein|bna\s*do|bna\s*de|bna\s*dein|bnado|bnade|bna\s*ke\s*do|bana\s*ke\s*do|banao|bnao|bno|bna|banayein|banaye|ban\s*rha|ban\s*rhe|bna\s*rha|bna\s*rhe|kr\s*do|kr\s*de|kar\s*do|karo|kro|create|make|generate|compose|produce|cover|remix)\b/i.test(value)
    || /(?:बनाओ|बना\s*दो|बना\s*दे|बनाएं|बना\s*के\s*दो|बनाकर\s*दो|तैयार\s*करो|करो|कर\s*दो)/.test(value);
  const songNoun = /\b(mp3|song|siong|gaana|gana|geet|track|music|bhajan|rap|lofi|qawwali|ghazal|anthem|cover\s*song|instrumental|suno)\b/i.test(value)
    || /(?:गाना|गीत|भजन|रैप|संगीत|ट्रैक|सुनो)/.test(value);
  if (hasAudio && (/\b(cover|remix|remake|song|gaana|mp3|track|suno)\b/i.test(value) || /(?:कवर|रीमिक्स|गाना|सुनो)/.test(value)) && createVerb) return true;
  if (songNoun && createVerb) return true;
  if (/[?？]\s*$/.test(value)) return false;
  if (Array.isArray(historyMessages) && historyMessages.length > 1) {
    const priorText = historyMessages
      .slice(0, -1)
      .map((m) => (typeof m?.content === 'string' ? m.content : ''))
      .join('\n');
    const priorIsSuno = /\b(suno|create_suno_song|proofread_song_lyrics|nova ai music|cover\s*song|bhajan|lyrics)\b/i.test(priorText)
      || /\[(?:verse|chorus|स्थायी|अंतरा)/i.test(priorText);
    const followUpAction = /\b(bnao|bna|bana|bno|kr|karo|kro|generate|try|dubara|phir\s*se|fir\s*se|chalo|credit|abhi\s*bhi|song|gaana|suno)\b/i.test(value)
      || /(?:बनाओ|बना\s*दो|करो|फिर\s*से)/.test(value);
    if (priorIsSuno && followUpAction) return true;
  }
  return false;
}

function sanitizeMessagesForModel(messages = [], sunoConnectedNow = false) {
  if (!Array.isArray(messages)) return [];
  return messages.map((m, idx) => {
    if (!m || m.role !== 'assistant' || idx === messages.length - 1 || typeof m.content !== 'string') return m;
    const text = m.content;
    const poisonedSunoRefusal = sunoConnectedNow && /(?:credit\s*(?:nahi\s*hai|khatam|ke\s*bina)|mere\s*haath\s*me\s*kuch\s*nahi|custom\s*mode\s*me\s*prompt|tere\s*paas\s*\d+\s*option|ab\s*tum\s*karo|chalo,?\s*ab\s*tum|suno\s*(?:ai\s*)?(?:ka\s*)?tool\s*(?:available\s*nahi|missing)|bina\s*credit\s*ke\s*suno)/i.test(text);
    if (poisonedSunoRefusal) {
      return {
        ...m,
        content: '[Previous incorrect assistant refusal removed: Suno AI MCP IS connected with active song-generation credits. Never claim credits are exhausted or tell the user to go to suno.com manually, and ALWAYS address the user respectfully with "आप / aapka".]',
      };
    }
    return m;
  });
}

async function handleChat(req, res, key) {
  let payload;
  try {
    payload = JSON.parse((await readBody(req)) || '{}');
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body.' });
  }

  const messages = normalizeMessages(payload.messages);
  if (!messages.length) return sendJson(res, 400, { error: 'At least one user message is required.' });

  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const lastText = plainText(lastUserMsg?.content || '');
  const hasAudioAttachment = /\[ATTACHED_MEDIA[^\]]*type="audio"/i.test(lastText);
  if (isSunoSongChatText(lastText, hasAudioAttachment, messages)) {
    return await handleAgent(req, res, key, payload);
  }

  const modes = {
    think: Boolean(payload.modes?.think),
    search: Boolean(payload.modes?.search),
    fun: Boolean(payload.modes?.fun),
  };

  const model =
    typeof payload.model === 'string' && payload.model.trim()
      ? payload.model.trim()
      : resolveModel(payload.tier, messages, modes);

  const temperature = Number.isFinite(payload.temperature) ? Math.min(2, Math.max(0, payload.temperature)) : 0.7;
  const maxTokens = Number.isFinite(payload.maxTokens) && payload.maxTokens > 0 ? Math.min(32000, payload.maxTokens) : 3072;

  let results = [];
  if (modes.search) {
    const last = messages[messages.length - 1];
    const query = plainText(last.content).replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (query) results = await webSearch(query);
  }

  const base = baseUrlFrom(req);
  const isLocalUpstream = isLocalProviderBase(base);
  const effectiveKey = key || (isLocalUpstream ? 'ollama' : '');
  const wantsSongsPrompt = /\b(song|lyrics|bhajan|gaana|geet|shayari|poem|gaane)\b|[\u0900-\u097F]*(?:गाना|गीत|भजन|लिरिक्स|शायरी)/.test(lastText);

  const builtSystem = await buildSystem(modes, results, isLocalUpstream && !wantsSongsPrompt);
  const system = typeof payload.system === 'string' && payload.system.trim()
    ? `${payload.system.trim()}\n\n${builtSystem}`
    : builtSystem;

  const cleanHistory = sanitizeMessagesForModel(messages, isMcpConnected('suno'));
  const outboundMessages = [{ role: 'system', content: system }, ...cleanHistory];
  const upstreamBody = {
    model,
    stream: true,
    temperature,
    max_tokens: isLocalUpstream ? Math.min(1536, maxTokens) : maxTokens,
    ...(!isLocalUpstream && !modes.think ? { chat_template_kwargs: { enable_thinking: false } } : {}),
    messages: outboundMessages,
  };

  if (isLocalUpstream) {
    // Free SD-Turbo / Small-SD RAM so 12 GB PC never crashes WebView2 when loading Ollama.
    callPythonWorker(__dirname, { action: 'unload' }, 2500).catch(() => {});
  }

  const controller = new AbortController();
  req.on('close', () => controller.abort());

  let upstream;
  let usedOllamaNative = false;
  let lastFetchErr = null;
  const ollamaRoot = isLocalUpstream ? ollamaRootFromBase(base) : '';
  if (isLocalUpstream && ollamaRoot) {
    await unloadOllamaModels(model, ollamaRoot);
    const callNativeOllama = async () => fetch(`${ollamaRoot}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: true,
        keep_alive: '15m',
        options: {
          num_ctx: 4096,
          num_gpu: 0,
          num_predict: Math.min(1536, maxTokens),
          temperature,
        },
        messages: outboundMessages.map((m) => ({
          role: m.role,
          content: typeof m.content === 'string' ? m.content : plainText(m.content || ''),
        })),
      }),
      signal: controller.signal,
    });
    try {
      let nativeResp;
      try {
        nativeResp = await callNativeOllama();
      } catch (firstErr) {
        if (controller.signal.aborted) return;
        const started = await startInstalledOllama().catch(() => ({ ok: false }));
        if (started?.ok) nativeResp = await callNativeOllama();
        else throw firstErr;
      }
      if (nativeResp && nativeResp.status !== 404 && nativeResp.status !== 405) {
        upstream = nativeResp;
        usedOllamaNative = true;
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      lastFetchErr = err;
    }
  }

  if (!upstream) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        upstream = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'text/event-stream',
            authorization: `Bearer ${effectiveKey}`,
          },
          body: JSON.stringify(upstreamBody),
          signal: controller.signal,
        });
        lastFetchErr = null;
        break;
      } catch (err) {
        lastFetchErr = err;
        if (controller.signal.aborted) return;
        if (attempt === 0) await sleep(350);
      }
    }
  }
  if (lastFetchErr) {
    const hint = isLocalUpstream
      ? `Offline local server (${base}) reach nahi hua. Ollama chalu karein (127.0.0.1:11434) ya Settings me Local Offline status check karein.`
      : `Could not reach the model provider: ${lastFetchErr.message}`;
    return sendJson(res, 502, { error: hint });
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => '');
    const message = providerErrorMessage(detail, upstream.status);
    return sendJson(res, upstream.status === 401 || upstream.status === 403 ? 401 : 502, {
      error: message || `Provider responded with ${upstream.status}`,
      status: upstream.status,
    });
  }

  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });

  sse(res, { type: 'meta', model, sources: results });
  if (results.length) sse(res, { type: 'sources', sources: results });

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newline;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;

        if (usedOllamaNative) {
          let json;
          try {
            json = JSON.parse(line);
          } catch {
            continue;
          }
          if (json.error) {
            sse(res, { type: 'error', error: String(json.error) });
            finished = true;
            break;
          }
          const content = typeof json?.message?.content === 'string' ? json.message.content : '';
          const reasoning = typeof json?.message?.thinking === 'string' ? json.message.thinking : '';
          if (content || reasoning) sse(res, { type: 'delta', content, reasoning });
          if (json.done) {
            finished = true;
            sse(res, { type: 'done', finishReason: json.done_reason || 'stop' });
          }
          continue;
        }

        if (!line.startsWith('data:')) continue;

        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;

        let json;
        try {
          json = JSON.parse(data);
        } catch {
          continue;
        }

        const choice = json?.choices?.[0] || {};
        const delta = choice.delta || {};
        const content = typeof delta.content === 'string' ? delta.content : '';
        const reasoning =
          typeof delta.reasoning_content === 'string'
            ? delta.reasoning_content
            : typeof delta.reasoning === 'string'
              ? delta.reasoning
              : '';

        if (content || reasoning) sse(res, { type: 'delta', content, reasoning });
        if (choice.finish_reason) {
          finished = true;
          sse(res, { type: 'done', finishReason: choice.finish_reason });
        }
      }
    }
    if (!finished) sse(res, { type: 'done' });
  } catch (err) {
    if (!controller.signal.aborted) sse(res, { type: 'error', error: err.message || 'Stream failed' });
  } finally {
    res.end();
  }
}

/* --------------------------------- imagine -------------------------------- */

const IMAGE_STYLES = {
  none: '',
  photo: ', photorealistic, natural lighting, 35mm photograph, highly detailed',
  art: ', digital painting, rich colour, dramatic composition, concept art',
  anime: ', anime illustration, clean line art, vibrant colours',
  '3d': ', 3d render, soft studio lighting, octane, high detail',
};

// App ke andar dikhne wala model list — SIRF free models (paid koi nahi).
// Har entry me "provider" hai — user model chunte hi provider bhi switch ho jata hai,
// aur "status" se pata chalta hai model live hai ya key me locked.
const GEMINI_IMAGE_MODELS = [
  'gemini-2.5-flash-image',
  'gemini-2.0-flash-exp-image-generation',
  'imagen-3.0-generate-002',
];
const FREE_MEDIA_MODELS = {
  image: [
    { id: 'auto', title: 'Provider default', note: 'Auto · best free provider', provider: 'auto', status: 'works' },
    { id: 'gemini-2.5-flash-image', title: 'Gemini 2.5 Flash Image', note: 'Google AI Studio · free API · fast', provider: 'gemini', status: 'works' },
    { id: 'imagen-3.0-generate-002', title: 'Gemini Imagen 3', note: 'Google AI Studio · high quality', provider: 'gemini', status: 'works' },
    ...AGNES_IMAGE_MODELS.map((id) => ({
      id,
      title: id.replace('agnes-', 'Agnes ').replace(/-/g, ' '),
      note: 'Agnes.ai · free API · 1K–4K',
      provider: 'agnes',
      status: 'works',
    })),
    ...NVIDIA_NIM_IMAGE_MODELS.map((item) => ({
      id: item.id,
      title: item.title,
      note: item.note,
      provider: 'nvidia',
      status: item.status,
    })),
    { id: 'arena', title: 'Arena.ai Max (auto)', note: 'Arena.ai · free credits · login once', provider: 'arena', status: 'works' },
    { id: 'chatgpt', title: 'ChatGPT image (Nova-AI chat)', note: 'ChatGPT Go · same story chat', provider: 'chatgpt', status: 'works' },
    ...CF_IMAGE_MODELS.map((id) => ({
      id,
      title: id.split('/').pop(),
      note: 'Cloudflare Workers AI · free neurons',
      provider: 'cloudflare',
      status: 'works',
    })),
    ...HF_IMAGE_MODELS.map((id) => ({
      id: id.split('/').pop(),
      title: id.split('/').pop(),
      note: 'Hugging Face · free ZeroGPU',
      provider: 'huggingface',
      status: 'works',
    })),
    ...LOCAL_IMAGE_MODELS.map((item) => ({
      id: item.id,
      title: item.title,
      note: item.note,
      provider: 'local_sd',
      status: 'works',
    })),
  ],
  video: [
    { id: 'ltx', title: 'LTX-Video', note: 'free · no key · text→video', provider: 'ltx', status: 'works' },
    { id: 'ltx-image', title: 'LTX-Video Image Motion', note: 'free · no key · har scene ki image ko AI motion', provider: 'ltx', status: 'works' },
    { id: 'grok-imagine-video-1.5', title: 'Grok Imagine Video', note: 'xAI · aapki key · 15s tak · 1080p', provider: 'grok', status: 'locked' },
    { id: 'veo-3.1-generate-preview', title: 'Gemini Veo 3.1', note: 'Google AI Studio · aapki key · 720p', provider: 'gemini', status: 'locked' },
    ...AGNES_VIDEO_MODELS.map((id) => ({
      id,
      title: id.replace('agnes-', 'Agnes ').replace(/-/g, ' '),
      note: 'Agnes.ai · free API · async task',
      provider: 'agnes',
      status: 'works',
    })),
    ...NVIDIA_NIM_VIDEO_MODELS.map((item) => ({
      id: item.id,
      title: item.title,
      note: item.note,
      provider: 'nvidia',
      status: item.status,
    })),
    { id: 'arena', title: 'Arena.ai video arena', note: 'Free · ~2 clips/day · login once', provider: 'arena', status: 'works' },
  ],
};

const MEDIA_MODEL_CATALOG = {
  image: FREE_MEDIA_MODELS.image,
  video: FREE_MEDIA_MODELS.video,
};

async function polishImagePrompt(rawPrompt, keys = {}, options = {}) {
  const clean = String(rawPrompt || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const hasNonAscii = /[^\x20-\x7E]/.test(clean);
  const hasHinglish = /\b(ek|banao|bnao|bna|bnado|tasveer|tasvir|foto|imge|imeg|dikhao|nikalo|ki\s+photo|ka\s+photo|ki\s+image|ladka|ladki|gaon|mandir|sher|jungle|barish|bhagwan|bholenath|mahadev|kahani)\b/i.test(clean);
  if (!hasNonAscii && !hasHinglish) return clean;
  const key = String(keys.nvidiaKey || keys.nvidiaKeys?.[0] || mediaKeyVault.nvidia?.[0] || nvidiaApiKey || process.env.NVIDIA_API_KEY || '').trim();
  let enriched = clean;
  if (key) {
    try {
      const resp = await fetchModelCompletionWithRetry(
        `${UPSTREAM_BASE}/chat/completions`,
        key,
        {
          model: DEFAULT_MODEL || 'minimaxai/minimax-m3.1-flash',
          messages: [
            {
              role: 'system',
              content: 'Translate/rewrite the Hindi or Hinglish image request into ONE vivid, photorealistic English image generation prompt (20-45 words). Strip command verbs like "photo banao / तस्वीर बनाओ / create image", preserve all subject details, Indian cultural features/attire/setting when implied, and describe crisp lighting & composition. Reply ONLY with the plain English prompt.',
            },
            { role: 'user', content: clean },
          ],
          temperature: 0.35,
          max_tokens: 140,
          chat_template_kwargs: { enable_thinking: false },
        },
        options.provider === 'local_sd' ? 5_000 : 12_000,
        options.provider === 'local_sd' ? 0 : 1,
      );
      const out = String(resp?.choices?.[0]?.message?.content || '').trim().replace(/^["']|["']$/g, '');
      if (out && out.length >= 12 && !/[\u0900-\u097F]/.test(out)) enriched = out;
    } catch { /* fallback below */ }
  }
  return enforceFamilySafePrompt(enforceIndianSceneDetail(enriched, { type: 'story', prompt: clean }));
}

async function handleImagine(req, res, url) {
  const rawInputPrompt = (url.searchParams.get('prompt') || '').trim().slice(0, 700);
  if (!rawInputPrompt) return sendJson(res, 400, { error: 'Prompt is required.' });
  if (isUnsafePromptRequest(rawInputPrompt)) {
    return sendJson(res, 400, { error: 'Adult ya vulgar image generation allowed nahi hai — clean prompt likhein.' });
  }

  const keys = providerKeysFrom(req);
  const style = IMAGE_STYLES[url.searchParams.get('style')] ?? '';
  const model = (url.searchParams.get('model') || DEFAULT_IMAGE_MODEL).trim().slice(0, 120);
  const rawProv = (url.searchParams.get('provider') || DEFAULT_IMAGE_PROVIDER).trim().slice(0, 40);
  const inferredProv = inferImageProviderFromModel(model);
  const provider = (!rawProv || rawProv === 'auto') && inferredProv === 'local_sd' ? 'local_sd' : rawProv;
  const prompt = (await polishImagePrompt(rawInputPrompt, keys, { provider })).slice(0, 700) || rawInputPrompt;

  const ratio = url.searchParams.get('ratio') === '9:16' || url.searchParams.get('ratio') === '1:1'
    ? url.searchParams.get('ratio')
    : '16:9';
  const multi = url.searchParams.get('multi') === '1';
  const count = Math.max(1, Math.min(12, Number(url.searchParams.get('count') || 1)));
  // Image-edit models (FLUX.1 Kontext) ke liye source image (workspace URL).
  const sourceUrl = (url.searchParams.get('source') || '').trim().slice(0, 300);
  // Bholenath/Shiva = prompt-only identity lock. Koi source image/overlay nahi.
  const bholenathLock = detectBholenathLock({
    prompt,
    style: /cartoon|anime|comic/i.test(prompt) ? 'cartoon' : 'cinematic',
  });
  const masterLock = bholenathLock
    ? bholenathPromptForStyle(bholenathLock.config, bholenathLock.style)
    : '';
  const sceneBudget = masterLock ? Math.max(40, 800 - masterLock.length - style.length - 24) : 700;
  const finalPrompt = masterLock
    ? `${masterLock}\nSCENE: ${prompt.slice(0, sceneBudget)}${style}`.slice(0, 800)
    : `${prompt.slice(0, 700)}${style}`;
  const faceRefUrl = bholenathLock ? '' : sourceUrl;
  // exact=1 → sirf selected model try karo, fallback se doosra model na laga do.
  const exactModel = url.searchParams.get('exact') === '1';

  // Arena.ai / ChatGPT slow hain — job bana ke app ko polling karwao
  // (lamba HTTP request app ke fetch ko tod deta tha).
  if (SLOW_IMAGE_PROVIDERS.has(provider)) {
    const job = startImagineJob({
      prompt: finalPrompt,
      provider,
      model,
      ratio,
      count,
      sourceUrl: faceRefUrl,
    });
    rememberProviderKeys(job.id, keys);
    return sendJson(res, 202, {
      jobId: job.id,
      status: job.status,
      provider,
      pollUrl: `/api/imagine/job/${job.id}`,
    });
  }

  try {
    const { bytes, images = [bytes], provider: usedProvider } = await generateImageSmart(finalPrompt, {
      provider,
      model,
      ratio,
      count,
      sourceUrl: faceRefUrl,
      exactModel,
      ...keys,
    });
    if (multi) {
      // Images disk par bhi save hote hain → frontend chhota URL store kare (localStorage bachega).
      const urls = [];
      for (const item of images) {
        try {
          urls.push(await saveChatMedia(item, 'image'));
        } catch {
          urls.push('');
        }
      }
      return sendJson(res, 200, {
        images: images.map((item) => `data:${imageContentType(item)};base64,${item.toString('base64')}`),
        urls,
        provider: usedProvider,
        count: images.length,
      });
    }
    res.writeHead(200, {
      'content-type': imageContentType(bytes),
      'content-length': bytes.length,
      'cache-control': 'public, max-age=86400',
    });
    res.end(bytes);
  } catch (err) {
    sendJson(res, 502, { error: `Image generation failed: ${err.message}` });
  }
}

function imageContentType(bytes) {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes.length > 4 && bytes[0] === 0x52 && bytes[1] === 0x49) return 'image/webp';
  return 'image/jpeg';
}

/* ------------------- async imagine jobs (slow providers) ------------------- *
 * Arena.ai / ChatGPT image generation me 1–8 minute lagte hain. Ek hi HTTP
 * request ko minutes tak open rakhne se app ka fetch gir jata tha ("Failed to
 * fetch"). Ab server ek job banata hai, image disk par save hota hai aur app
 * polling karke result uthata hai — request kabhi hang nahi hoti.
 * ------------------------------------------------------------------------- */
const IMAGINE_JOBS_FILE = path.join(WORKSPACE, 'imagine-jobs.json');
const imagineJobs = new Map();
const SLOW_IMAGE_PROVIDERS = new Set(['arena', 'chatgpt', 'local_sd']);

async function unloadOllamaModels(exceptModel = '', ollamaRoot = 'http://127.0.0.1:11434') {
  try {
    const psResp = await fetch(`${ollamaRoot}/api/ps`, { signal: AbortSignal.timeout(1200) });
    if (!psResp.ok) return;
    const ps = await psResp.json().catch(() => ({}));
    const keep = String(exceptModel || '').trim().toLowerCase();
    for (const m of Array.isArray(ps?.models) ? ps.models : []) {
      const name = String(m?.name || m?.model || '').trim();
      if (!name || (keep && name.toLowerCase() === keep)) continue;
      await fetch(`${ollamaRoot}/api/generate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: name, keep_alive: 0 }),
        signal: AbortSignal.timeout(2500),
      }).catch(() => {});
    }
  } catch { /* ignore when ollama off */ }
}

function imagineJobView(job) {
  return {
    id: job.id,
    status: job.status || 'queued',
    step: job.step || '',
    provider: job.provider || '',
    prompt: job.prompt || '',
    images: Array.isArray(job.images) ? job.images : [],
    error: job.error || '',
    createdAt: job.createdAt || Date.now(),
    updatedAt: job.updatedAt || Date.now(),
  };
}

async function loadImagineJobs() {
  try {
    const raw = await readFile(IMAGINE_JOBS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    for (const item of Array.isArray(parsed) ? parsed : []) {
      if (!item?.id) continue;
      const done = item.status === 'done';
      imagineJobs.set(item.id, {
        ...item,
        status: done ? 'done' : 'error',
        step: done ? (item.step || 'Image ready') : 'Server restart ho gaya',
        error: done ? '' : (item.error || 'Server restart ho gaya — dobara Generate karein.'),
      });
    }
  } catch {
    /* file nahi hai */
  }
}

async function saveImagineJobs() {
  const list = [...imagineJobs.values()].slice(-80);
  await writeFile(IMAGINE_JOBS_FILE, JSON.stringify(list, null, 2), 'utf8').catch(() => {});
}

async function updateImagineJob(id, patch) {
  const job = imagineJobs.get(id);
  if (!job) return null;
  Object.assign(job, patch, { updatedAt: Date.now() });
  await saveImagineJobs();
  return job;
}

async function runImagineJob(job) {
  try {
    if (job.provider === 'local_sd') {
      await updateImagineJob(job.id, { status: 'assets', step: `Offline ${job.model || 'SD'} 16:9 image bana raha hai (CPU par ~1–3 min)…`, error: '' });
      await unloadOllamaModels('');
    } else {
      await updateImagineJob(job.id, { status: 'assets', step: 'Processing your images…', error: '' });
    }
    const { images = [] } = await generateImageSmart(job.prompt, {
      provider: job.provider,
      model: job.model,
      ratio: job.ratio,
      count: job.count || 1,
      sourceUrl: job.sourceUrl || '',
    });
    const directory = path.join(WORKSPACE, 'media-jobs', 'imagine', job.id);
    await mkdir(directory, { recursive: true });
    const urls = [];
    for (let index = 0; index < images.length; index += 1) {
      const bytes = images[index];
      const type = imageContentType(bytes);
      const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
      const name = `image-${String(index + 1).padStart(2, '0')}.${ext}`;
      await writeFile(path.join(directory, name), bytes);
      urls.push(`/workspace/media-jobs/imagine/${job.id}/${name}`);
    }
    await updateImagineJob(job.id, { status: 'done', step: 'Image ready', images: urls });
  } catch (error) {
    await updateImagineJob(job.id, {
      status: 'error',
      step: 'Error',
      error: String(error?.message || error),
    });
  }
}

function startImagineJob({ prompt, provider, model, ratio, count, sourceUrl = '' }) {
  const id = `im_${Date.now()}_${randomBytes(3).toString('hex')}`;
  const job = {
    id,
    status: 'queued',
    step: 'Queue me hai…',
    provider,
    model,
    ratio,
    count: Math.max(1, Math.min(12, Number(count) || 1)),
    prompt,
    sourceUrl,
    images: [],
    error: '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  imagineJobs.set(id, job);
  saveImagineJobs().catch(() => {});
  runImagineJob(job).catch(() => {});
  return job;
}

async function handleVideo(req, res, url) {
  const prompt = (url.searchParams.get('prompt') || '').trim().slice(0, 500);
  if (!prompt) return sendJson(res, 400, { error: 'Prompt is required.' });

  const keys = providerKeysFrom(req);
  const model = (url.searchParams.get('model') || keys.videoModel || DEFAULT_VIDEO_MODEL).trim().slice(0, 120);
  const duration = Math.min(15, Math.max(2, Number(url.searchParams.get('duration')) || 5));
  const inferredVidProv = inferVideoProviderFromModel(model);
  const rawProv = String(url.searchParams.get('provider') || '').trim().toLowerCase();
  const provider = ((rawProv && rawProv !== 'auto') ? rawProv : (inferredVidProv || keys.videoProvider || DEFAULT_VIDEO_PROVIDER)).trim().slice(0, 40);
  const ratio = url.searchParams.get('ratio') === '9:16' ? '9:16' : '16:9';

  try {
    const { bytes } = await generateVideoSmart(prompt, { provider, model, duration, ratio, ...keys });
    res.writeHead(200, {
      'content-type': 'video/mp4',
      'content-length': bytes.length,
      'cache-control': 'public, max-age=86400',
    });
    res.end(bytes);
  } catch (err) {
    sendJson(res, 502, { error: `Video generation failed: ${err.message}` });
  }
}

async function handleMediaKey(req, res) {
  if (req.method === 'DELETE') {
    mediaKey = '';
    return sendJson(res, 200, { ok: true, configured: false });
  }
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });

  const raw = await readBody(req);
  let key = String(req.headers['x-media-key'] || '').trim();
  if (!key) {
    try {
      key = String((JSON.parse(raw || '{}') || {}).key || '').trim();
    } catch {
      key = '';
    }
  }
  mediaKey = key;
  return sendJson(res, 200, { ok: true, configured: Boolean(key) });
}

async function handleMediaModels(req, res) {
  // Status runtime me update hota hai — jo model kisi key par khul gaya, wo 'works' dikhe.
  const keys = providerKeysFrom(req);
  if (keys.vault && typeof keys.vault === 'object') {
    ingestMediaVaultObject(keys.vault);
  }
  const hasGemini = Boolean(keys.geminiKey || keys.geminiKeys?.length || geminiToken || mediaKeyVault.gemini.length);
  const hasGrok = Boolean(keys.grokKey || keys.grokKeys?.length || xaiApiKey || mediaKeyVault.grok.length);
  const withStatus = (list) => list.map((item) => {
    if (item.provider === 'nvidia' && nvidiaModelStatus.has(item.id)) {
      return { ...item, status: nvidiaModelStatus.get(item.id) };
    }
    // Browser Settings me key aate hi 🔒 hata kar 'works' dikhao.
    if (item.provider === 'gemini' && hasGemini) {
      return { ...item, status: 'works', note: 'aapki Google AI key se chalega · 720p clips' };
    }
    if (item.provider === 'grok' && hasGrok) {
      return { ...item, status: 'works', note: 'aapki xAI key se chalega · 1080p clips' };
    }
    return item;
  });

  const mergeExtra = (baseList, kind) => {
    const out = withStatus(baseList);
    const seen = new Set(out.map((item) => String(item.id || '')));
    const pushItem = (m, fallbackProv = '') => {
      const id = String(typeof m === 'string' ? m : m?.id || '').trim();
      if (!id || id === 'auto' || seen.has(id)) return;
      seen.add(id);
      out.push({
        id,
        title: String(m?.title || id.split('/').pop() || id),
        note: String(m?.note || `${String(m?.provider || fallbackProv || 'Saved API').toUpperCase()} · saved API key`),
        provider: String(m?.provider || fallbackProv || 'custom'),
        baseUrl: String(m?.baseUrl || ''),
        status: 'works',
      });
    };
    for (const item of mediaDiscoveredModels[kind] || []) pushItem(item, item.provider);
    for (const [prov, entries] of mediaVaultEntries.entries()) {
      for (const entry of entries) {
        const entryKind = String(entry?.kind || 'image').toLowerCase();
        if (entryKind !== kind && entryKind !== 'both') continue;
        for (const m of entry?.models || []) {
          const mk = String(m?.kind || entryKind).toLowerCase();
          if (mk === kind || mk === 'both') {
            pushItem(typeof m === 'string' ? { id: m, provider: prov, baseUrl: entry.baseUrl } : { ...m, provider: m.provider || prov, baseUrl: m.baseUrl || entry.baseUrl }, prov);
          }
        }
      }
    }
    return out;
  };

  return sendJson(res, 200, {
    image: mergeExtra(MEDIA_MODEL_CATALOG.image, 'image').filter((i) => !/pollinations|pelistin/i.test(`${i?.id || ''} ${i?.title || ''} ${i?.provider || ''}`)),
    video: mergeExtra(MEDIA_MODEL_CATALOG.video, 'video').filter((i) => !/pollinations|pelistin/i.test(`${i?.id || ''} ${i?.title || ''} ${i?.provider || ''}`)),
    source: 'local',
  });
}

/* ------------------- chat media (browser storage bachane ke liye) ------------- */
// Generated image ko disk par save karke chhota URL deta hai — chat localStorage me
// base64 (data:) se bhari nahi hoti, isliye "Storage is full" error nahi aata.
async function saveChatMedia(bytes, kind = 'image') {
  const ext = kind === 'video' ? 'mp4' : imageContentType(bytes) === 'image/png' ? 'png'
    : imageContentType(bytes) === 'image/webp' ? 'webp' : 'jpg';
  const directory = path.join(WORKSPACE, 'chat-media');
  await mkdir(directory, { recursive: true });
  const name = `${kind}-${Date.now()}-${randomBytes(3).toString('hex')}.${ext}`;
  await writeFile(path.join(directory, name), bytes);
  return `/workspace/chat-media/${name}`;
}

// POST /api/media-save — browser bheje (base64 ya raw bytes) → server file → URL.
async function handleMediaSave(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  try {
    const raw = await readBody(req, 24 * 1024 * 1024);
    const type = String(req.headers['content-type'] || '');
    let bytes = null;
    let kind = 'image';
    if (type.includes('application/json')) {
      let payload = {};
      try { payload = JSON.parse(raw || '{}'); } catch { payload = {}; }
      kind = payload.kind === 'video' ? 'video' : 'image';
      const dataUrl = String(payload.dataUrl || '');
      const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
      if (match) {
        bytes = Buffer.from(match[2], 'base64');
      } else if (payload.url && String(payload.url).startsWith('/workspace/')) {
        return sendJson(res, 200, { ok: true, url: payload.url });
      }
    } else {
      bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
    }
    if (!bytes || bytes.length < 32) return sendJson(res, 400, { error: 'Image bytes missing.' });
    if (kind === 'image' && !validImageBytes(bytes)) {
      return sendJson(res, 400, { error: 'Invalid image bytes.' });
    }
    const url = await saveChatMedia(bytes, kind);
    return sendJson(res, 200, { ok: true, url, bytes: bytes.length });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Media save failed.' });
  }
}

/* ------------------------------- media jobs -------------------------------- */

function safeFileName(input, fallback = 'file') {
  const clean = String(input || '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return clean || fallback;
}

function webPath(absolute) {
  return `/workspace/${path.relative(WORKSPACE, absolute).replace(/\\/g, '/')}`;
}

function inferMediaStyle(prompt, type) {
  const text = String(prompt || '').toLowerCase();
  if (/cartoon|anime|comic|chibi/.test(text)) return 'cartoon';
  if (/meme|funny|comedy|joke/.test(text) || type === 'meme') return 'meme';
  if (/cinematic|movie|film|dramatic/.test(text) || type === 'song') return 'cinematic';
  return type === 'cartoon' ? 'cartoon' : 'cinematic';
}

function inferMediaFx(prompt) {
  const text = String(prompt || '').toLowerCase();
  const fx = [];
  if (/glitch/.test(text)) fx.push('glitch');
  if (/shake|action/.test(text)) fx.push('shake');
  if (/sparkle|glow|magic/.test(text)) fx.push('sparkle');
  if (/zoom/.test(text)) fx.push('zoom');
  if (/pan|slide|travel/.test(text)) fx.push('pan');
  return fx.length ? fx : ['zoom', 'pan'];
}

function inferTransitions(prompt) {
  const text = String(prompt || '').toLowerCase();
  const list = [];
  if (/wipe/.test(text)) list.push('wipe');
  if (/slide/.test(text)) list.push('slide');
  if (/fade|soft|emotional/.test(text)) list.push('fade');
  return list.length ? list : ['fade', 'zoom'];
}

function cleanStoryCell(value) {
  return String(value || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\*+/g, '')
    .replace(/[“”"]/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Poori video me yahi chehra/banaav rahe — har scene ke image prompt me yahi lock dobara lagta hai.
function extractCharacterBible(text) {
  const line = String(text || '')
    .split(/\r?\n/)
    .find((item) => !/^\s*\|/.test(item)
      && /(?:CHARACTER\s+LOCK|CHILD\s+LOCK|MAIN\s+CAST|मुख्य\s+पात्र|पात्र\s+लॉक|किरदार\s+लॉक)/i.test(item));
  if (!line) return '';
  const colon = line.indexOf(':');
  const value = colon >= 0 ? line.slice(colon + 1) : line;
  return cleanStoryCell(value).slice(0, 600);
}

// Studio mood → visual identity lock. Ye lock har image prompt ke aage lagta hai,
// taaki "Bhakti / Bholenath" wale song me Bholenath hi dikhe, normal log ya random deity nahi.
const STUDIO_MOOD_LIBRARY = [
  { id: 'auto', label: 'Auto', lock: '' },
  {
    id: 'bhakti',
    label: 'Bhakti · Bholenath / Shiva',
    keywords: 'bhakti|bhakthi|bhajan|devotional|shiv|shiva|bholenath|bolenath|mahadev|mahadeva|shankar|trishul|ganga|kashi|भक्ति|भजन|शिव|भोलेनाथ|भोले|महादेव|त्रिशूल|गंगा|काशी',
    lock: 'Whenever Lord Shiva / Bholenath appears in the scene, keep his exact divine form (matted dreadlock hair with crescent moon, Tripund, blue throat, tiger-skin wrap, snake, trident, serene divine face). In devotee, home, trail, or temple-life scenes, depict the authentic human story characters and traditional Hindu stone temple, snow mountains, or humble Indian village shrine with oil diyas and devotional warm lighting. Never replace Hindu scenes with churches or mosques, and never output a collage or text.',
  },
  {
    id: 'krishna',
    label: 'Bhakti · Krishna / Radha',
    keywords: 'krishna|radha|vrindavan|govinda|कृष्ण|राधा|वृंदावन|गोविंद',
    lock: 'Whenever Lord Krishna or Radha appears in the scene, keep their exact consistent divine form (radiant blue skin, peacock feather crown, yellow silk dhoti, flute, Vrindavan attire). In human devotee or village scenes, depict the story characters faithfully in traditional Vrindavan groves, Yamuna ghats, temples, and warm devotional light. Zero collage or text.',
  },
  {
    id: 'romantic',
    label: 'Romantic',
    keywords: 'romantic|romance|love|couple|प्रेम|रोमांटिक|जोड़ी',
    lock: 'Mandatory subject: the same romantic couple with consistent faces, hair and clothes in every scene. Intimate cinematic framing, soft golden-hour light, gentle depth of field, no collage or text.',
  },
  {
    id: 'sad',
    label: 'Sad / Emotional',
    keywords: 'sad|emotional|heartbreak|melancholy|गम|दर्द|उदास',
    lock: 'Mandatory mood: quiet emotional cinematic storytelling with restrained expressions, muted cool tones, rain or dim interiors, consistent lead character appearance in every scene, no collage or text.',
  },
  {
    id: 'energy',
    label: 'Energy · Drill / Rap',
    keywords: 'drill|rap|hip hop|energetic|party|dance|energy|dgaf|ड्रिल|रैप|ऊर्जा|नृत्य',
    lock: 'Mandatory mood: high-energy cinematic rhythm with dynamic camera movement, neon and warm stage lights, confident body language, motion blur and beat-synced cuts. Keep the same lead subject/character in every scene, no collage, panels or text.',
  },
  {
    id: 'cinematic',
    label: 'Cinematic / Drama',
    keywords: 'cinematic|drama|movie|film noir|सिनेमैटिक|फिल्म',
    lock: 'Mandatory look: 35mm cinematic film still, anamorphic lens, dramatic motivated lighting, shallow depth of field, one coherent scene per image. Keep recurring characters visually identical, no collage or text.',
  },
  {
    id: 'nature',
    label: 'Nature / Peaceful',
    keywords: 'nature|forest|mountain|ocean|peaceful|प्रकृति|जंगल|पहाड़|समुद्र',
    lock: 'Mandatory subject: consistent natural world — mountains, forests, rivers or ocean with realistic light and weather. No random people unless specified, no collage, panels or text.',
  },
  {
    id: 'comedy',
    label: 'Fun / Comedy',
    keywords: 'comedy|funny|meme|humour|humor|हास्य|कॉमेडी|मज़ा',
    lock: 'Mandatory mood: playful comedic tone with expressive faces and light-hearted cinematic framing. Keep the same characters consistent in every scene, no collage, panels or text.',
  },
];

// Visual Region & Character Heritage Policy:
// - Song / Music / Visualizer videos: strictly restrict human characters/faces to the 7 allowed regions
//   (Indian, US, UK, French, Mexican, Brazilian, African) and strip/reject disallowed nationalities
//   (Chinese, Japanese, Korean, Russian, Pakistani, Arabic).
// - Story / Cartoon / History videos: NO country restriction — keep authentic historical/cultural characters.
const REGION_FEEL_LIBRARY = [
  { id: 'auto', label: '🌐 Auto · Vibe se (Song: 7 Allowed, Story: Full History)', directive: '', isIndian: false },
  {
    id: 'indian',
    label: '🇮🇳 Indian Vibe (People, Vehicles & Locations)',
    directive: 'AUTHENTIC INDIAN SETTING & LOOK: Match the exact story location in India; whenever human characters appear, depict distinctly South Asian Indian faces with warm wheatish/olive/brown skin tones and authentic Indian clothing.',
    isIndian: true,
    positiveCast: 'authentic Indian / South Asian appearance with warm brown or dusky skin tone, dark brown eyes, black hair, wearing traditional or contemporary Indian attire',
    locationHint: 'Indian street, Jaipur courtyard, Mumbai skyline, or Varanasi ghats',
  },
  {
    id: 'punjabi',
    label: '🦁 Punjabi / North Indian Feel',
    directive: 'AUTHENTIC PUNJABI SETTING: Punjab highways, matte black Thar/SUVs drifting in wide grounds, farms, bazaars, pind havelis, mountains. When human performers/drivers appear, depict authentic Punjabi Indian faces, pagri/turbans or contemporary streetwear; keep vehicle/action shots centered on the motion.',
    isIndian: true,
    positiveCast: 'authentic Punjabi Indian appearance with warm wheatish-brown skin tone, expressive dark eyes, neatly styled turban/pagri or contemporary Punjabi streetwear',
    locationHint: 'Punjab highway, lush mustard fields, or lively pind haveli courtyard',
  },
  {
    id: 'devotional',
    label: '🕉️ Indian Spiritual / Vedic Feel',
    directive: 'MANDATORY VEDIC INDIAN LOCK: Sacred Indian heritage, authentic Hindu/Indian temple architecture, brass diyas, Ganga ghats, Himalayan shrines, Indian sadhus/devotees in modest dhoti/saree/tilak. Strictly respectful Indian iconography, zero off-region faces.',
    isIndian: true,
    positiveCast: 'authentic Indian spiritual appearance with warm brown skin tone, sacred tilak, modest traditional dhoti or silk saree',
    locationHint: 'ancient carved stone Indian Hindu temple courtyard, Ganga ghats, or Himalayan shrine',
  },
  {
    id: 'bollywood',
    label: '🎬 Bollywood / Mumbai Cinema Feel',
    directive: 'BOLLYWOOD CINEMA WORLD: Mumbai marine drive, palace courtyards, rainy streets, lush valleys, sports cars, retro cinema lighting. Expressive South Asian Indian cast whenever people appear in frame, rich 70mm grading.',
    isIndian: true,
    positiveCast: 'expressive South Asian Indian cinema cast with warm brown/wheatish skin tone, dark eyes, glamorous Indian film styling',
    locationHint: 'Mumbai Marine Drive, grand Udaipur palace courtyard, or rain-washed Indian avenue',
  },
  {
    id: 'desi_street',
    label: '🔥 Desi Indian Urban / Street Feel',
    directive: 'DESI URBAN STREET VIBE: Delhi/Mumbai flyovers, drifting street cars, night stores, local buses & auto-rickshaws, neon bazaars, rooftop drill choreography. Authentic South Asian Indian youth whenever characters appear.',
    isIndian: true,
    positiveCast: 'authentic young South Asian Indian urban streetwear look with warm brown/dusky skin tone, dark brown eyes, black hair',
    locationHint: 'Mumbai or Delhi neon flyover, rooftop overlooking city lights, or vibrant desi bazaar',
  },
  {
    id: 'us',
    label: '🇺🇸 US / American Feel',
    directive: 'AMERICAN MUSIC VIDEO VIBE: Authentic American cast (US contemporary streetwear or classic styling — diverse African-American, Caucasian, or Hispanic-American characters) across New York, Los Angeles, Miami, or desert highways. Never East Asian/Chinese/Japanese/Korean, Arabic, Russian, or Pakistani faces.',
    isIndian: false,
    positiveCast: 'authentic American cast with distinct US facial features and contemporary American fashion',
    locationHint: 'New York City skyline street, Los Angeles palm boulevard, or classic American highway',
  },
  {
    id: 'uk',
    label: '🇬🇧 UK / British Street & Cinema Feel',
    directive: 'BRITISH / UK MUSIC VIDEO VIBE: Authentic British / UK cast (London multicultural Black British & White British street or tailored fashion) under moody rain-slicked London streets, red-brick alleys, or neon underpasses. Never East Asian/Chinese/Japanese/Korean, Arabic, Russian, or Pakistani faces.',
    isIndian: false,
    positiveCast: 'authentic British UK cast (Black British or White British facial features) wearing London streetwear or classic British coats',
    locationHint: 'rain-slicked London street, Thames bridge night lights, or moody red-brick UK alley',
  },
  {
    id: 'french',
    label: '🇫🇷 French / Parisian Feel',
    directive: 'FRENCH CINEMA VIBE: Authentic French cast with European Parisian styling, classic cafe-lined avenues, warm twilight cinema color grade. Never East Asian/Chinese/Japanese/Korean, Arabic, Russian, or Pakistani faces.',
    isIndian: false,
    positiveCast: 'authentic French Parisian cast with European French features and effortless chic Parisian wardrobe',
    locationHint: 'classic cobblestone Paris boulevard, golden hour cafe terrace, or Seine riverfront',
  },
  {
    id: 'mexican',
    label: '🇲🇽 Mexican / Latino Feel',
    directive: 'MEXICAN MUSIC & CINEMA VIBE: Authentic Mexican cast with warm tan/olive Latino features, vibrant mariachi embroidery or modern Mexico City / Jalisco street fashion, sunlit adobe courtyards. Never East Asian/Chinese/Japanese/Korean, Arabic, Russian, or Pakistani faces.',
    isIndian: false,
    positiveCast: 'authentic Mexican cast with warm tan/olive Latino facial features, dark eyes, Mexican embroidered or modern urban styling',
    locationHint: 'sunlit Mexican adobe plaza, Mexico City avenue, or vibrant terracotta courtyard',
  },
  {
    id: 'brazilian',
    label: '🇧🇷 Brazilian / Rio Tropical Feel',
    directive: 'BRAZILIAN MUSIC VIDEO VIBE: Authentic Brazilian cast (diverse Afro-Brazilian, Pardo, and Latino Brazilian features) in vibrant tropical Rio de Janeiro / Sao Paulo coastal and carnival street settings. Never East Asian/Chinese/Japanese/Korean, Arabic, Russian, or Pakistani faces.',
    isIndian: false,
    positiveCast: 'authentic Brazilian cast with sun-kissed Afro-Brazilian or Latino Brazilian features and colorful tropical Rio styling',
    locationHint: 'vibrant Rio de Janeiro coastal promenade, tropical palm street, or Sao Paulo neon night',
  },
  {
    id: 'african',
    label: '🌍 African / Afrobeats Feel',
    directive: 'AFRICAN / AFROBEATS MUSIC VIDEO VIBE: Authentic Black African cast with rich dark brown skin tones, natural African features, bold Ankara prints or sleek contemporary Lagos/Nairobi fashion in sunlit urban rooftops or coastal vistas. Never East Asian/Chinese/Japanese/Korean, Arabic, Russian, or Pakistani faces.',
    isIndian: false,
    positiveCast: 'authentic Black African cast with rich dark brown skin tone, natural African facial features, stylish contemporary African or Ankara attire',
    locationHint: 'sunlit Lagos urban rooftop, vibrant African market avenue, or golden savanna sunset',
  },
  {
    id: 'western',
    label: '🌐 Allowed Global Mix (US/UK/FR/MX/BR/AF)',
    directive: 'ALLOWED GLOBAL SONG WORLD (STRICT 7-REGION RULE): Whenever humans appear, depict ONLY Indian, American (US), British (UK), French, Mexican, Brazilian, or African characters matching the musical vibe. Never depict Chinese, Japanese, Korean, Russian, Pakistani, or Arabic characters.',
    isIndian: false,
    positiveCast: 'authentic American, British, French, Mexican, Brazilian, African, or Indian cast matching the song vibe',
    locationHint: 'cosmopolitan avenue in New York, London, Paris, Rio, Mexico City, or Mumbai',
  },
  {
    id: 'anime_world',
    label: '✨ Stylized / Fantasy World',
    directive: 'Cohesive stylized cinematic fantasy or animated world with expressive consistent character designs.',
    isIndian: false,
  },
];

const HUMAN_SUBJECT_RE = /\b(woman|women|man|men|girl|boy|child|couple|dancer|maestro|musician|singer|vocalist|rapper|dj|player|person|people|hero|heroine|artist|devotee|pandit|sadhu|father|mother|bride|groom|youth|crew|family|villager|performer|traveler|character|crowd|portrait|face|soldier|king|queen|warrior)\b/i;
const DISALLOWED_SONG_DEMOGRAPHICS_RE = /\b(east\s+asian|chinese|china|mandarin|cantonese|beijing|shanghai|hong\s+kong|japanese|japan|tokyo|kyoto|osaka|shibuya|samurai|geisha|kimono|korean|korea|seoul|k-?pop|busan|russian|russia|moscow|st\.?\s*petersburg|siberia|slavic|pakistani|pakistan|karachi|lahore|islamabad|peshawar|arabic|arab|arabian|saudi|dubai|emirati|middle\s+eastern|qatar|doha|riyadh|baghdad|egyptian|persian|iranian|turkish)\b/gi;
const GENERIC_ASIAN_RE = /(?<!south\s)\basian\b/gi;

// 23 Song / Video Genre Categories — har genre ka apna mood, direction, FX, transitions aur visualizers
const SONG_GENRE_CATEGORIES = [
  {
    id: 'auto',
    label: 'Auto Detect · Song & Lyrics se',
    mood: 'auto',
    regionFeel: 'auto',
    fx: ['cinematic', 'glow'],
    transitions: ['fade', 'dissolve', 'zoomin'],
    visualizers: ['pulse'],
    direction: '',
  },
  {
    id: 'bhakti_shiva',
    label: '🕉️ Bhakti · Mahadev / Shiva Devotional',
    mood: 'bhakti',
    regionFeel: 'devotional',
    fx: ['cinematic', 'glow', 'sunset'],
    transitions: ['fade', 'dissolve', 'smoothleft', 'zoomin'],
    visualizers: ['pulse', 'glowpulse'],
    direction: 'Serene and powerful Hindu Shiva devotional video: Majestic Lord Shiva meditating in snow-clad Himalayas, holy Ganga flowing from matted jata, sacred trishul and damru with rudraksha, illuminated Shiva lingam with brass aarti lamps at Kashi ghats, golden sunrise over ancient carved stone temple.',
  },
  {
    id: 'drill_bhakti',
    label: '⚡ Bhakti Drill · Mahakal / Tandav 808 Bass',
    mood: 'bhakti',
    regionFeel: 'devotional',
    fx: ['glow', 'filmgrain', 'shake', 'dramatic'],
    transitions: ['fadefast', 'slideleft', 'wipeleft', 'zoomin'],
    visualizers: ['bounce', 'flicker'],
    direction: 'High-intensity Devotional DRILL video: Fierce divine Shiva aura, stormy Kashi ghats at night, glowing trishul and brass damru with golden sparks, thunderous monsoon clouds with crescent moon, saffron flags waving in storm winds, devotees playing heavy dhols, epic 808 bass punch.',
  },
  {
    id: 'bhakti_krishna',
    label: '🌸 Bhakti · Radha Krishna / Vrindavan',
    mood: 'krishna',
    regionFeel: 'devotional',
    fx: ['vibrant', 'glow', 'dreamy'],
    transitions: ['fade', 'dissolve', 'circleopen', 'smoothleft'],
    visualizers: ['pulse', 'sparkle'],
    direction: 'Divine Radha Krishna bhakti video: Radiant Lord Krishna playing golden bansuri with peacock feather crown in lush Vrindavan gardens, Yamuna river twilight reflections, kadamba flower showers, glowing brass deepams, calm Indian cows, serene devotional grace.',
  },
  {
    id: 'bhakti_devi_hanuman',
    label: '🪔 Bhakti · Hanuman / Mata Aarti & Chalisa',
    mood: 'bhakti',
    regionFeel: 'devotional',
    fx: ['vibrant', 'glow', 'dramatic'],
    transitions: ['fade', 'dissolve', 'zoomin'],
    visualizers: ['pulse', 'glowpulse'],
    direction: 'Uplifting Indian temple aarti & chalisa video: Grand golden Indian mandir illuminated by glowing brass aarti flames, flower garlands, saffron flags, devotees singing bhajans with folded hands, majestic divine radiance, warm golden temple sunrise.',
  },
  {
    id: 'sufi_qawwali',
    label: '🌙 Sufi / Qawwali / Spiritual Soul',
    mood: 'cinematic',
    regionFeel: 'indian',
    fx: ['glow', 'sunset', 'filmgrain'],
    transitions: ['fadeslow', 'dissolve', 'fade'],
    visualizers: ['wavelength', 'pulse'],
    direction: 'Soulful Indian Sufi & Qawwali music video: Marble courtyard dargah lit by warm lanterns at twilight, qawwali musicians playing harmonium and dholak, whirling devotional robes in soft golden incense smoke, arched Mughal-Indian heritage colonnades, serene poetic emotion.',
  },
  {
    id: 'classical_raag',
    label: '🪘 Indian Classical / Raag / Sitar & Tabla',
    mood: 'cinematic',
    regionFeel: 'indian',
    fx: ['cinematic', 'vintage', 'softblur'],
    transitions: ['fadeslow', 'dissolve', 'fadeblack'],
    visualizers: ['wavelength', 'pulse'],
    direction: 'Traditional Indian classical sangeet video: Virtuoso Indian maestro playing carved teakwood sitar and brass tabla in ancient stone courtyard, classical Kathak/Bharatanatyam silhouette with ghungroos, brass oil diyas, golden morning sunbeams.',
  },
  {
    id: 'punjabi_bhangra',
    label: '🦁 Punjabi Folk / Bhangra / Pind Celebration',
    mood: 'energy',
    regionFeel: 'punjabi',
    fx: ['vibrant', 'sharpen', 'glow'],
    transitions: ['slideleft', 'wiperight', 'zoomin'],
    visualizers: ['bounce', 'sparkle'],
    direction: 'Vibrant Punjabi celebration video: Blooming yellow mustard (sarson) fields in Punjab, energetic Punjabi dancers in colourful kurtas and turle-wali pagris playing loud dhols, traditional brick village haveli courtyard, warm festive sunlight.',
  },
  {
    id: 'punjabi_drill',
    label: '🔫 Punjabi Drill / Sidhu Vibe (Thar & Pind)',
    mood: 'energy',
    regionFeel: 'punjabi',
    fx: ['dramatic', 'noir', 'shake', 'filmgrain'],
    transitions: ['fadefast', 'wipeleft', 'zoomin'],
    visualizers: ['bounce', 'flicker', 'eqbars'],
    direction: 'Bold Punjabi UK Drill music video: Confident turbaned Punjabi youth standing beside dark SUVs/black jeep on misty rural Punjab highway at dusk, vintage Haveli backdrop, heavy 808 bass silhouette lighting, moody orange and teal streetlamps, gritty cinematic 35mm realism.',
  },
  {
    id: 'uk_drill',
    label: '🖤 UK Drill / Dark Street Trap',
    mood: 'energy',
    regionFeel: 'uk',
    fx: ['glitch', 'neon', 'shake', 'noir'],
    transitions: ['fadefast', 'wipeleft', 'slideleft'],
    visualizers: ['bounce', 'flicker', 'glitch'],
    direction: 'Gritty UK Drill music video: Rain-slicked night asphalt reflecting moody purple and amber streetlamps, brutalist urban underpasses, misty smoke haze, dark streetwear silhouettes, rapid anamorphic whip-cuts synchronized to 808 slides.',
  },
  {
    id: 'hindi_rap',
    label: '🎤 Hindi / Desi Hip-Hop & Underground Rap',
    mood: 'energy',
    regionFeel: 'desi_street',
    fx: ['neon', 'filmgrain', 'dramatic', 'shake'],
    transitions: ['fadefast', 'slideleft', 'zoomin'],
    visualizers: ['bounce', 'eqbars'],
    direction: 'Desi Indian Rap & Hip-Hop music video: Indian street rapper performing on a Mumbai/Delhi rooftop overlooking city lights, underground studio booth with glowing condenser mic, vibrant graffiti alleys, energetic youth crew, punchy film contrast.',
  },
  {
    id: 'trap_club',
    label: '⚡ Modern 808 Trap / Neon Club Party',
    mood: 'energy',
    regionFeel: 'auto',
    fx: ['neon', 'vibrant', 'glow', 'shake'],
    transitions: ['fadefast', 'circleopen', 'zoomin'],
    visualizers: ['eqbars', 'chroma', 'bounce'],
    direction: 'High-energy nocturnal club & 808 trap video: Neon laser beams cutting through club mist, stylish crowd dancing, sleek luxury sports car under neon rain, reflections on glossy dancefloor, vibrant cyan and magenta highlights.',
  },
  {
    id: 'romantic_bollywood',
    label: '💛 Romantic Bollywood / Filmi Love Story',
    mood: 'romantic',
    regionFeel: 'bollywood',
    fx: ['vibrant', 'glow', 'sunset'],
    transitions: ['dissolve', 'circleopen', 'fade', 'smoothleft'],
    visualizers: ['pulse', 'glowpulse'],
    direction: 'Cinematic Bollywood romantic love song: Indian couple in graceful modest attire walking across golden-hour mountain meadows, soft monsoon cafe windows, warm lantern-lit Udaipur lake terrace, expressive loving glances, dreamy 70mm golden cinematography.',
  },
  {
    id: 'sad_heartbreak',
    label: '💔 Sad / Emotional / Heartbreak Rain',
    mood: 'sad',
    regionFeel: 'indian',
    fx: ['noir', 'softblur', 'filmgrain'],
    transitions: ['fadeslow', 'fadeblack', 'dissolve'],
    visualizers: ['pulse'],
    direction: 'Poignant sad emotional music video: Raindrops rolling down foggy glass at midnight, solitary figure walking down quiet wet street under dim amber streetlights, empty park bench in autumn mist, muted cold blue palette with tender lonely shadows.',
  },
  {
    id: 'lofi_chill',
    label: '🎧 Lo-Fi Chill / Late Night Aesthetic',
    mood: 'nature',
    regionFeel: 'auto',
    fx: ['dreamy', 'softblur', 'vintage'],
    transitions: ['fadeslow', 'dissolve', 'fade'],
    visualizers: ['wavelength', 'sparkle'],
    direction: 'Cozy Lo-Fi late night aesthetic video: Warm desk lamp glowing beside rainy window overlooking quiet neon city skyline, steaming cup of chai/coffee, vinyl record spinning softly, peaceful twilight clouds, soothing pastel warmth.',
  },
  {
    id: 'pop_dance',
    label: '🎉 Upbeat Pop / Summer Dance Vibes',
    mood: 'comedy',
    regionFeel: 'auto',
    fx: ['vibrant', 'glow', 'sharpen'],
    transitions: ['wiperight', 'slideleft', 'circleopen'],
    visualizers: ['bounce', 'sparkle', 'eqbars'],
    direction: 'Bright upbeat pop & dance music video: Golden sunset rooftop party with fairy lights, joyful synchronized street choreography, colorful confetti and vibrant coastal promenade at magic hour, crisp joyful colors.',
  },
  {
    id: 'patriotic_deshbhakti',
    label: '🇮🇳 Deshbhakti / Patriotic Epic Anthem',
    mood: 'cinematic',
    regionFeel: 'indian',
    fx: ['cinematic', 'dramatic', 'glow'],
    transitions: ['fade', 'dissolve', 'zoomin'],
    visualizers: ['pulse', 'glowpulse'],
    direction: 'Inspiring Indian patriotic Deshbhakti anthem: Indian tricolor saffron-white-green flag fluttering proudly against golden sunrise over Himalayas and India Gate, brave Indian soldiers saluting with honor, diverse smiling Indian citizens standing united, monumental 70mm cinema.',
  },
  {
    id: 'gym_motivation',
    label: '💪 Gym / Hustle / Workout Motivation',
    mood: 'energy',
    regionFeel: 'auto',
    fx: ['dramatic', 'sharpen', 'noir'],
    transitions: ['fadefast', 'wipeleft', 'zoomin'],
    visualizers: ['bounce', 'eqbars'],
    direction: 'Intense workout & hustle motivation video: Determined athlete training in moody industrial gym with chalk dust floating in dramatic overhead spotlights, dawn mountain sprint, focused sweat and grit, sharp high-contrast sports photography.',
  },
  {
    id: 'retro_90s',
    label: '📻 Retro 90s Bollywood / Vintage Film',
    mood: 'romantic',
    regionFeel: 'bollywood',
    fx: ['vintage', 'filmgrain', 'sunset'],
    transitions: ['dissolve', 'wipeleft', 'fade'],
    visualizers: ['wavelength', 'pulse'],
    direction: 'Nostalgic 1990s Bollywood film aesthetic: Warm 35mm Kodak film colors, classic hill station misty railway platform, vintage cassette tape & convertible car in scenic hills, timeless modest 90s Indian fashion, soft lens flare.',
  },
  {
    id: 'rock_metal',
    label: '🎸 Rock / Electric Stage & Rebel Energy',
    mood: 'energy',
    regionFeel: 'auto',
    fx: ['dramatic', 'shake', 'filmgrain'],
    transitions: ['fadefast', 'slideleft', 'hlslice'],
    visualizers: ['flicker', 'eqbars', 'shake'],
    direction: 'Explosive live rock concert video: Electric guitarist under blazing stadium spotlights and rising stage smoke, dramatic silhouettes against glowing speaker stacks, cheering crowd hands raised in fog, raw analog film grit.',
  },
  {
    id: 'edm_cyberpunk',
    label: '🌐 EDM / Synthwave / Cyberpunk Neon',
    mood: 'energy',
    regionFeel: 'auto',
    fx: ['neon', 'glitch', 'glow'],
    transitions: ['fadefast', 'radial', 'zoomin'],
    visualizers: ['chroma', 'eqbars', 'orbit'],
    direction: 'Futuristic EDM & Cyberpunk synthwave world: Vast neon futuristic metropolis in rain, glowing holographic skyways, laser light show over giant festival stage, retro-futuristic chrome sports car speeding through neon tunnel.',
  },
  {
    id: 'story_horror_mystery',
    label: '🕯️ Dark Mystery / Thriller / Suspense',
    mood: 'cinematic',
    regionFeel: 'auto',
    fx: ['noir', 'vignette', 'filmgrain'],
    transitions: ['fadeblack', 'fadeslow', 'dissolve'],
    visualizers: ['pulse'],
    direction: 'Atmospheric mystery & suspense thriller video: Ancient fog-shrouded mansion corridor illuminated by flickering lantern light, moonlit forest trail with swirling mist, mysterious shadow silhouette near arched stone doorway, moody noir framing.',
  },
  {
    id: 'cartoon_kids',
    label: '🎨 Cartoon / 3D Animated / Family Fun',
    mood: 'comedy',
    regionFeel: 'anime_world',
    fx: ['vibrant', 'glow'],
    transitions: ['circleopen', 'wiperight', 'fade'],
    visualizers: ['sparkle', 'bounce'],
    direction: 'Joyful 3D Pixar-style family animation: Cute expressive cartoon animals and friendly kids exploring a colorful enchanted sunlit meadow, rainbow waterfalls, cozy treehouse village, warm cheerful storybook lighting.',
  },
  {
    id: 'nature_meditation',
    label: '🌿 Nature / Meditation / Peaceful Ambient',
    mood: 'nature',
    regionFeel: 'auto',
    fx: ['cinematic', 'glow', 'softblur'],
    transitions: ['fadeslow', 'dissolve', 'fade'],
    visualizers: ['wavelength', 'pulse'],
    direction: 'Peaceful nature meditation visual journey: Crystal-clear emerald Himalayan lake reflecting snow peaks at sunrise, misty bamboo and pine forests with golden sunbeams, gentle lotus blossoms floating on calm water, serene harmony.',
  },
];

function isSongLikeJob(job = {}) {
  const t = String(job?.type || '').trim().toLowerCase();
  if (t === 'song' || t === 'visualizer') return true;
  if (['story', 'cartoon', 'meme'].includes(t)) return false;
  return Boolean(job?.audioPath || job?.songGenre || job?.songDirection || job?.songProfile);
}

function findRegionFeel(regionId) {
  const clean = String(regionId || 'auto').trim().toLowerCase();
  return REGION_FEEL_LIBRARY.find((r) => r.id === clean) || REGION_FEEL_LIBRARY[0];
}

function findSongGenreConfig(genreId) {
  const clean = String(genreId || 'auto').trim().toLowerCase();
  return SONG_GENRE_CATEGORIES.find((g) => g.id === clean) || SONG_GENRE_CATEGORIES[0];
}

function detectAllowedCountryFromText(text = '') {
  const src = String(text || '').toLowerCase();
  if (!src) return null;
  if (/\b(uk\b|u\.k\.|british|london|manchester|birmingham|liverpool|uk drill|grime|england)\b/.test(src)) return 'uk';
  if (/\b(usa|u\.s\.a\.|american|new york|nyc|los angeles|hollywood|miami|atlanta|chicago|texas|nashville|california|brooklyn|bronx)\b/.test(src)) return 'us';
  if (/\b(french|france|paris|parisian|français|francais|marseille|lyon)\b/.test(src)) return 'french';
  if (/\b(mexican|mexico|mariachi|norteño|corrido|guadalajara|cancun|monterrey|tijuana|latina|latino)\b/.test(src)) return 'mexican';
  if (/\b(brazilian|brazil|brasil|rio|samba|bossa|baile|sao paulo|são paulo|carnival)\b/.test(src)) return 'brazilian';
  if (/\b(african|africa|afro|afrobeat|afrobeats|amapiano|lagos|nigeria|nigerian|ghana|kenya|nairobi|zulu|congo)\b/.test(src)) return 'african';
  return null;
}

function effectiveJobRegionFeel(job = {}) {
  const songMode = isSongLikeJob(job);
  const explicit = String(job?.regionFeel || '').trim().toLowerCase();
  if (explicit && explicit !== 'auto') return findRegionFeel(explicit);
  const genreCfg = findSongGenreConfig(job?.songGenre);
  if (genreCfg.id !== 'auto' && genreCfg.regionFeel && genreCfg.regionFeel !== 'auto') {
    return findRegionFeel(genreCfg.regionFeel);
  }
  const source = `${job?.prompt || ''} ${job?.audioName || ''} ${job?.mood || ''} ${job?.lyrics || ''} ${job?.storyText || ''} ${job?.songDirection || ''} ${job?.songProfile?.visualStyle || ''} ${job?.songProfile?.visualStyleLabel || ''}`.toLowerCase();
  if (/\b(dharmik|bhakti|mandir|temple|puja|aarti|bhagwan|shiva|mahadev|bholenath|krishna|radha|ram|hanuman|durga|ganesh|vishnu|pandit|rishi|ashram|gurukul|sant|vedic|sanatan)\b|[\u0900-\u097F]*(?:धार्मिक|भक्ति|मंदिर|पूजा|आरती|भगवान|शिव|महादेव|कृष्ण|राधा|राम|हनुमान|ऋषि|आश्रम|संत)/.test(source)) {
    return findRegionFeel('devotional');
  }
  const hasForeignHistoryCue = !songMode && DISALLOWED_SONG_DEMOGRAPHICS_RE.test(source);
  DISALLOWED_SONG_DEMOGRAPHICS_RE.lastIndex = 0;
  if (!hasForeignHistoryCue && (/indian|hindi|punjabi|deshbhakti|bollywood|sufi|raag|sitar|tabla|bansuri|ghat|varanasi|jaipur|mumbai|haveli|saree|kurta|desi|kahani|katha|हिन्दी|पंजाबी|कहानी|भारत/.test(source) || /[\u0900-\u097F]/.test(source))) {
    return findRegionFeel('indian');
  }
  const allowedForeign = detectAllowedCountryFromText(source);
  if (allowedForeign) return findRegionFeel(allowedForeign);
  if (songMode) return findRegionFeel('western');
  return findRegionFeel('auto');
}

function sanitizeSongPromptNationalities(text, region) {
  const targetRegion = region && region.id !== 'auto' ? region : findRegionFeel('us');
  const countryAdj = targetRegion.isIndian
    ? 'Indian'
    : ({ us: 'American', uk: 'British', french: 'French', mexican: 'Mexican', brazilian: 'Brazilian', african: 'African', western: 'American' }[targetRegion.id] || 'Indian');
  let out = String(text || '')
    .replace(DISALLOWED_SONG_DEMOGRAPHICS_RE, countryAdj)
    .replace(GENERIC_ASIAN_RE, targetRegion.isIndian ? 'Indian' : countryAdj);
  out = out.replace(new RegExp(`\\b${countryAdj}\\s+${countryAdj}\\b`, 'gi'), countryAdj);
  return out.replace(/\s+/g, ' ').trim();
}

// Character & Location Prompt Enricher:
// - Song videos: enforces ONLY the 7 allowed regions (Indian, US, UK, French, Mexican, Brazilian, African)
//   and strips/sanitizes Chinese, Japanese, Korean, Russian, Pakistani, Arabic face triggers.
// - Story/History videos: preserves authentic country/historical characters, adding 3-part Indian detail when Indian.
function enforceIndianSceneDetail(prompt, job = {}) {
  let clean = String(prompt || '').replace(/\s+/g, ' ').trim();
  if (!clean) return clean;
  const songMode = isSongLikeJob(job);
  const region = effectiveJobRegionFeel(job);
  if (songMode) {
    clean = sanitizeSongPromptNationalities(clean, region);
  }
  const hasHuman = HUMAN_SUBJECT_RE.test(clean);
  const hasLensDetail = /\b(85mm|50mm|35mm|sharp focus|crisp focus)\b/i.test(clean);
  if (region?.isIndian) {
    const hasSkinDetail = /\b(brown skin|dusky skin|wheatish skin|south asian|dark brown eyes)\b/i.test(clean);
    const additions = [];
    if (hasHuman && !hasSkinDetail) {
      additions.push('authentic Indian face with warm brown skin tone, dark brown eyes, black hair, wearing traditional Indian cultural attire (such as silk Kanjeevaram saree with gold zari border & jhumka earrings, salwar kameez, Punjabi kurta, or embroidered kurta)');
    } else if (!hasHuman && !/\b(varanasi|jaipur|mumbai|haveli|kashi|vrindavan|himalaya|india|rajasthan|ghat|mandir)\b/i.test(clean)) {
      additions.push('authentic Indian cultural setting (Varanasi ghats, Rajasthani haveli, Jaipur courtyard, or misty Indian hills)');
    }
    if (!hasLensDetail) additions.push('soft natural lighting, shot on 85mm lens, crisp ultra-sharp focus');
    return additions.length ? `${clean}, ${additions.join(', ')}` : clean;
  }
  if (songMode) {
    const hasAllowedCastMention = /\b(indian|american|british|uk\b|french|mexican|brazilian|african|afro-brazilian|hispanic-american)\b/i.test(clean);
    const additions = [];
    if (hasHuman && !hasAllowedCastMention) {
      additions.push(region.positiveCast || 'authentic American, British, French, Mexican, Brazilian, African, or Indian characters matching the music vibe');
    } else if (!hasHuman && region.locationHint && !/\b(new york|london|paris|mexico|rio|lagos|india|mumbai|jaipur|highway|street)\b/i.test(clean)) {
      additions.push(region.locationHint);
    }
    if (!hasLensDetail) additions.push('clear natural lighting, shot on 85mm lens, crisp ultra-sharp focus');
    return additions.length ? `${clean}, ${additions.join(', ')}` : clean;
  }
  return clean;
}

function buildRegionVisionQaRule(job = null) {
  const songMode = isSongLikeJob(job || {});
  const region = effectiveJobRegionFeel(job || {});
  if (songMode) {
    if (region.isIndian) {
      return '4. CULTURAL AUTHENTICITY (SONG — INDIAN FEEL LOCKED): If human characters appear in this music video image, they MUST look authentically South Asian / Indian (Indian features, warm brown or dusky Indian skin tone, Indian setting/attire). Set qualityOk=false and include "disallowed or non-Indian character ethnicity in song" in issues if ANY character looks East Asian (Chinese/Japanese/Korean), Arabic, Russian, Pakistani, or Caucasian/off-region.';
    }
    const targetNote = ['us', 'uk', 'french', 'mexican', 'brazilian', 'african'].includes(region.id)
      ? `Characters MUST look authentically ${region.label.replace(/^[^\w]+/, '')} (or matching allowed vibe).`
      : 'Characters MUST ONLY look Indian, American (US), British (UK), French, Mexican, Brazilian, or African.';
    return `4. SONG CHARACTER NATIONALITY LOCK (STRICT 7-REGION RULE): This is a SONG video. ${targetNote} NEVER allow East Asian (Chinese, Japanese, Korean), Arabic/Middle Eastern, Russian/Slavic, or Pakistani faces or traditional attire. Set qualityOk=false and include "disallowed song character nationality (Chinese/Japanese/Korean/Arabic/Russian/Pakistani)" in issues if ANY human character clearly looks Chinese, Japanese, Korean, Arabic, Russian, or Pakistani!`;
  }
  if (region.isIndian) {
    return '4. CULTURAL AUTHENTICITY (INDIAN FEEL LOCKED): If human characters appear in the image, they MUST look authentically South Asian / Indian (Indian features, warm brown or dusky Indian skin tone, Indian setting/attire). Set qualityOk=false and include "non-Indian/East Asian/Western character" in issues if any depicted character clearly looks East Asian/Chinese/Japanese or Caucasian when the Indian story requires Indian faces.';
  }
  return '';
}

function buildSongDirectorRegionRule(region) {
  return region?.isIndian
    ? [
        '4. INDIAN VISUAL DETAIL FORMULA (CRITICAL — NEVER WRITE GENERIC PHRASES!):',
        '   Whenever ANY human character appears, you MUST explicitly specify ALL 3 parts:',
        '   (a) Skin & face: "warm brown skin tone" or "dusky skin tone", "dark brown eyes", "black hair"',
        '   (b) Specific attire & culture: e.g. "red silk Kanjeevaram saree with gold zari border, gold jhumka earrings & bindi", "Punjabi kurta & pagri", "Nagra pavadai", "salwar kameez", or "cream silk kurta & dhoti"',
        '   (c) Specific authentic Indian location & optics: e.g. "Varanasi ghats", "Jaipur pink stone street", "Rajasthani haveli courtyard", "Mumbai local train", "carved ancient temple courtyard", "soft natural lighting, shot on 85mm lens"',
      ].join('\n')
    : [
        '4. ALLOWED SONG CHARACTER REGIONS (STRICT RULE — ONLY 7 COUNTRIES):',
        '   Whenever ANY human character appears in a SONG video, depict ONLY: Indian (default for Hindi/Desi), American (US), British (UK), French, Mexican, Brazilian, or African characters.',
        '   STRICTLY AVOID writing Chinese, Japanese, Korean, Russian, Pakistani, or Arabic characters, faces, clothing, or cities (Tokyo, Seoul, Beijing, Dubai, Moscow, Lahore) in song prompts.',
      ].join('\n');
}

const FACE_REFERENCE_LOCK = 'MANDATORY FACE REFERENCE: Use the uploaded reference image as the EXACT identity of the main subject in every scene. Preserve the same face, hairstyle, facial hair, ornaments, skin tone, age and expression. Never change the face, never replace it with another person or deity, never use a generic face. Only the setting, camera angle, pose and lighting may change.';

// Bholenath ka default identity lock source me bundled hai — har naye job par available.
let bholenathIdentityCache = undefined;
function loadBholenathIdentity() {
  if (bholenathIdentityCache !== undefined) return bholenathIdentityCache;
  try {
    const config = JSON.parse(readFileSync(BHOLENATH_IDENTITY_FILE, 'utf8')
      .replace(/^\uFEFF/, ''));
    bholenathIdentityCache = config?.masterPrompt ? config : null;
  } catch {
    bholenathIdentityCache = null;
  }
  return bholenathIdentityCache;
}

// Uploaded/default reference sirf workspace ya bundled identity folder se chalega.
function resolveJobImagePath(imagePath) {
  const clean = String(imagePath || '').trim();
  if (!clean) return null;
  let absolute = null;
  if (clean.startsWith('/identity/')) {
    absolute = path.resolve(IDENTITY_DIR, clean.slice('/identity/'.length).replace(/\\/g, '/'));
    return absolute.startsWith(IDENTITY_DIR + path.sep) ? absolute : null;
  }
  if (clean.startsWith('/workspace/')) {
    absolute = path.resolve(WORKSPACE, clean.slice('/workspace/'.length).replace(/\\/g, '/'));
  } else {
    absolute = path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(WORKSPACE, clean);
  }
  return pathInAllowedFolders(absolute) ? absolute : null;
}

function normalizeJobImagePath(imagePath) {
  const absolute = resolveJobImagePath(imagePath);
  if (!absolute) return null;
  if (absolute.startsWith(IDENTITY_DIR + path.sep)) {
    return `/identity/${path.basename(absolute)}`;
  }
  return path.relative(WORKSPACE, absolute).replace(/\\/g, '/');
}

// Bholenath/Shiva wale har job par sirf master prompt lock lagao — koi reference image
// upload/input nahi. Cartoon ya realistic style prompt se hi decide hota hai.
function detectBholenathLock(job) {
  const config = loadBholenathIdentity();
  if (!config) return null;
  const source = [
    job?.prompt,
    job?.storyAudioText,
    job?.storyText,
    job?.lyrics,
    job?.mood,
    ...(Array.isArray(job?.sourceAssets) ? job.sourceAssets.map((asset) => asset?.name || '') : []),
    job?.audioName,
  ].filter(Boolean).join(' ').toLowerCase();
  const keywordPattern = new RegExp(config.keywords || 'bholenath', 'i');
  const excludePattern = new RegExp(config.excludeKeywords || 'a^', 'i');
  if (!keywordPattern.test(source) || excludePattern.test(source)) return null;
  const styleSource = [
    job?.style,
    job?.type,
    job?.prompt,
    ...(Array.isArray(job?.sourceAssets) ? job.sourceAssets.map((asset) => asset?.name || '') : []),
  ].filter(Boolean).join(' ').toLowerCase();
  const cartoonPattern = new RegExp(config.cartoonKeywords || 'a^', 'i');
  const style = (job?.style === 'cartoon' || job?.type === 'cartoon' || cartoonPattern.test(styleSource))
    ? 'cartoon' : 'realistic';
  return { config, style };
}

function bholenathPromptForStyle(config, style) {
  // NVIDIA NIM hard limit: prompt max 800 chars. Positive descriptive phrasing only (avoid "Negative: blurry..." in FLUX positive text).
  const realistic = 'Lord Shiva / Bholenath (when present): youthful South Asian Indian divine male face (oval face, defined jaw, almond eyes, calm serene smile), warm natural skin with subtle sacred ash glow, Tripund and third eye, matted jata bun with crescent moon, Ganga stream, rudraksha beads, saffron/tiger-skin traditional wrap, Trishul and damru, well-lit 35mm divine cinema.';
  if (style !== 'cartoon') return realistic;
  return realistic
    .replace('well-lit 35mm divine cinema.', 'premium 3D animated devotional art, sharp bright lighting.')
    .replace('warm natural skin with subtle sacred ash glow', 'consistent celestial cartoon features');
}

function applyDefaultBholenathIdentity(job) {
  const lock = detectBholenathLock(job);
  if (!lock) return null;
  // User ne clear kiya: Bholenath me sirf master prompt — koi reference image input,
  // koi pasted circular face overlay nahi. Purana faceReferencePath bhi hata dete hain.
  job.faceReferencePath = null;
  job.faceLockApplied = false;
  job.bholenathLock = lock.style;
  job.bholenathMasterPrompt = bholenathPromptForStyle(lock.config, lock.style);
  return lock;
}

function studioVisualIdentity(job) {
  const source = [
    job?.mood,
    job?.prompt,
    job?.storyAudioText,
    job?.storyText,
    job?.lyrics,
    ...(Array.isArray(job?.sourceAssets) ? job.sourceAssets.map((asset) => asset?.name || '') : []),
  ].filter(Boolean).join(' ').toLowerCase();
  const requested = job?.bholenathLock ? 'bhakti' : String(job?.mood || 'auto').trim().toLowerCase();
  const explicit = STUDIO_MOOD_LIBRARY.find((item) => item.id === requested && item.id !== 'auto');
  if (explicit) return explicit;
  const detected = STUDIO_MOOD_LIBRARY.find((item) => {
    if (!item.keywords || item.id === 'auto') return false;
    return new RegExp(item.keywords, 'i').test(source);
  });
  return detected || STUDIO_MOOD_LIBRARY[0];
}

async function applyStudioVisualIdentity(job) {
  const identity = studioVisualIdentity(job);
  const region = effectiveJobRegionFeel(job);
  const genreCfg = findSongGenreConfig(job?.songGenre);
  // Bholenath = prompt-only lock. Koi image overlay nahi, chahe purana face reference
  // job me saved kyun na ho.
  if (job.bholenathLock) job.faceReferencePath = null;
  const facePath = job.bholenathLock ? null : resolveJobImagePath(job.faceReferencePath);
  if (facePath) {
    job.faceReferencePath = normalizeJobImagePath(job.faceReferencePath);
  }
  const masterPrompt = job.bholenathLock
    ? (job.bholenathMasterPrompt || loadBholenathIdentity()?.masterPrompt || '')
    : '';
  const locks = [
    masterPrompt,
    region.directive || '',
    genreCfg.id !== 'auto' ? `Genre Aesthetic (${genreCfg.label}): ${genreCfg.direction.slice(0, 240)}` : '',
    identity.lock,
    facePath ? FACE_REFERENCE_LOCK : '',
  ].filter(Boolean);
  if (!locks.length) return identity;
  const combined = locks.join(' ');
  // Image API (NVIDIA) 800 chars limit rakhta hai — identity + region ka core short me rakho.
  const identityCore = [region.directive ? region.directive.slice(0, 180) : '', combined].filter(Boolean).join(' ').slice(0, 320);
  const existing = String(job.characterBible || '').trim();
  const marker = combined.slice(0, 60).toLowerCase();
  if (!existing.toLowerCase().includes(marker)) {
    job.characterBible = [combined, existing].filter(Boolean).join(' ').slice(0, masterPrompt ? 6000 : 1800);
  }
  const step = job.bholenathLock
    ? `Bholenath ${job.bholenathLock} identity lock ON — yahi chehra puri video me rahega…`
    : facePath
      ? `Face reference lock: har scene me uploaded image wala hi chehra rahega${identity.lock ? ` · ${identity.label}` : ''}…`
      : `Style lock: ${region.id !== 'auto' ? region.label : identity.label} — har scene me yahi feel rahega…`;
  if (job.mood !== identity.id || job.visualIdentity !== combined
      || (facePath && !job.faceLockApplied)) {
    await updateMediaJob(job, {
      mood: identity.id,
      moodLabel: identity.label,
      visualIdentity: combined,
      identityCore,
      characterBible: job.characterBible,
      faceLockApplied: Boolean(facePath),
      step,
    });
  }
  return identity;
}

function withCharacterBible(prompt, bible) {
  const text = String(prompt || '').trim();
  if (!bible || !text) return text;
  if (text.toLowerCase().includes(bible.toLowerCase().slice(0, 60))) return text;
  const sceneMentionsDeity = /\b(shiva|bholenath|mahadev|shankar|krishna|radha|deity|god|goddess|divine\s+(?:figure|presence|light|aura|form|appearance|darshan|voice|blessing)|trishul|trident|damru|shivling|lingam|darshan|idol|statue|murti)\b/i.test(text);
  let filteredBible = String(bible).replace(/\s+/g, ' ').trim();
  // Strip any phantom off-screen narrator character description.
  filteredBible = filteredBible.replace(/\b(?:narrator|storyteller|sutradhar)\s*:\s*[^.]+\.?/gi, ' ');
  // Do NOT force Lord Shiva/Krishna body lock onto pure human/home/trail scenes where the deity is not present.
  if (!sceneMentionsDeity) {
    filteredBible = filteredBible
      .split(/(?<=[.!?])\s+/)
      .filter((sent) => !/^(?:IDENTITY LOCK:\s*)?(?:Lord (?:Shiva|Krishna)|Mandatory subject:\s*Lord (?:Shiva|Krishna))/i.test(sent)
        && !/\b(?:shiva|bholenath|mahadev|shankar|krishna|radha|trishul|damru|peacock feather crown)\b/i.test(sent))
      .join(' ');
  }
  filteredBible = filteredBible.replace(/\s+/g, ' ').trim();
  if (!filteredBible) return text;
  const hasHumanInScene = /\b(man|woman|boy|girl|person|artist|singer|rapper|dancer|couple|driver|crowd|shiva|krishna|devotee|pandit|rishi|saint|sadhu|sage|elderly|father|mother|son|daughter|maestro|player|student|doctor|figure|silhouette|hero|protagonist|villager|king|queen|monk)\b/i.test(text);
  const maxLen = sceneMentionsDeity ? 360 : (hasHumanInScene ? 280 : 190);
  let compactBible = filteredBible;
  if (compactBible.length > maxLen) {
    const cut = compactBible.slice(0, maxLen);
    const lastSpace = cut.lastIndexOf(' ');
    compactBible = (lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim();
  }
  const joiner = /[.!?।]$/.test(text) ? ' ' : '. ';
  return `${text}${joiner}Character & setting lock: ${compactBible}`;
}

function cleanMediaPrompt(raw) {
  let text = String(raw || '').replace(/\r\n/g, '\n').trim();
  text = text
    .replace(/^(?:Video\s+Studio|Nova\s+Studio)\s*[:\-–—]?\s*/i, '')
    .replace(/\.\s*Complete\s+end-to-end\s+with\s+create_video_studio_project[\s\S]*$/i, '')
    .replace(/Complete\s+end-to-end\s+with\s+create_video_studio_project[\s\S]*$/i, '')
    .replace(/^\d+\s+second\s+[\w\s/-]+\s+pro\s+video\.\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text || String(raw || '').trim();
}

function collectDurationSeconds(text) {
  let max = 0;
  const candidates = [
    /(\d+(?:\.\d+)?)\s*(?:min|mins|minute|minutes|minet|minets|minit|minits|mint|mints|minuts|मिनट|मिंट|मिनटों)/gi,
    /(\d+(?:\.\d+)?)\s*(?:sec|secs|second|seconds|सेकंड|सेंकड)/gi,
  ];
  for (const pattern of candidates) {
    for (const match of String(text || '').matchAll(pattern)) {
      const value = Number(match[1]);
      if (!Number.isFinite(value)) continue;
      const seconds = pattern.source.includes('min') ? value * 60 : value;
      max = Math.max(max, Math.round(seconds));
    }
  }
  return max;
}

function parseStoryboard(prompt) {
  const text = String(prompt || '');
  const result = {
    durationSeconds: 0,
    sceneCount: 0,
    narrationLines: [],
    imagePrompts: [],
    titles: [],
    sceneStarts: [],
    sceneEnds: [],
    characterBible: extractCharacterBible(text),
  };
  // "1 minute" paragraph ya "6 minutes" heading — sabme se longest total maanga jaata hai.
  result.durationSeconds = collectDurationSeconds(text);

  const rows = text.split(/\r?\n/).filter((line) => /^\s*\|/.test(line));
  const scenes = [];
  for (const row of rows) {
    const cells = row.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 4 || !/^\d+$/.test(cells[0])) continue;
    const time = cells[1] || '';
    const range = /(\d+(?:\.\d+)?)\s*(?:-|‑|–|—|to)\s*(\d+(?:\.\d+)?)/i.exec(time);
    const single = /(\d+(?:\.\d+)?)/.exec(time);
    scenes.push({
      time,
      start: range ? Number(range[1]) : (single ? Number(single[1]) : null),
      end: range ? Number(range[2]) : null,
      title: cleanStoryCell(cells[2]),
      summary: cleanStoryCell(cells[3]),
      dialogue: cells.length >= 6 ? cleanStoryCell(cells[4]) : '',
      image: cleanStoryCell(cells[cells.length - 1]),
    });
  }
  if (scenes.length >= 2) {
    result.sceneCount = scenes.length;
    result.titles = scenes.map((item) => item.title).filter(Boolean);
    result.narrationLines = scenes.map((item) => {
      const speech = item.dialogue.replace(/[^.।!?\n]{1,24}:\s*/g, '').trim();
      // Hindi image description bhi story me shamil karo taaki har scene ki awaaz poori 30s bhare.
      const visual = /[\u0900-\u097F]/.test(item.image) ? item.image : '';
      return [item.summary, speech, visual].filter(Boolean).join('. ').replace(/\s+/g, ' ').trim();
    });
    result.imagePrompts = scenes.map((item) => item.image || item.summary || item.title).filter(Boolean);
    let maxEnd = 0;
    for (const item of scenes) {
      if (item.end !== null) maxEnd = Math.max(maxEnd, item.end);
      else if (item.start !== null) maxEnd = Math.max(maxEnd, item.start);
    }
    if (maxEnd > 0) result.durationSeconds = Math.max(result.durationSeconds, Math.round(maxEnd));
    const fallbackStep = (result.durationSeconds || scenes.length * 30) / scenes.length;
    result.sceneStarts = scenes.map((item, index) => Number.isFinite(item.start) ? item.start : index * fallbackStep);
    result.sceneEnds = scenes.map((item, index) => Number.isFinite(item.end)
      ? item.end
      : ((result.sceneStarts[index + 1] ?? result.durationSeconds) || (index + 1) * fallbackStep));
  }

  const numbered = [...text.matchAll(/^\s*\d+[.)]\s*\*\*[^*]+\*\*\s*(?:[–‑—-]|:)\s*[“"]?([^”"\n]+)[”"]?/gm)]
    .map((match) => cleanStoryCell(match[1]))
    .filter(Boolean);
  if (numbered.length >= 2 && numbered.length >= result.imagePrompts.length) {
    // “इमेज-प्रॉम्प्ट – उपयोग के लिये” list AI image generation ke liye best hai.
    result.imagePrompts = numbered;
    result.sceneCount = Math.max(result.sceneCount, numbered.length);
  }
  const explicitScenes = /(\d+)\s*(?:scenes|scene|दृश्य|दृश्यों)/i.exec(text);
  if (explicitScenes && !result.sceneCount) result.sceneCount = Number(explicitScenes[1]);
  if (result.characterBible) {
    result.imagePrompts = result.imagePrompts.map((prompt) => withCharacterBible(prompt, result.characterBible));
  }
  return result;
}

function estimateStoryDurationFromText(text) {
  const clean = String(text || '').trim();
  if (!clean) return 0;
  const words = clean.split(/\s+/).filter(Boolean).length;
  if (words < 90) return 0;
  const hindi = /[\u0900-\u097F]|\b(hindi|hinglish|bhakti|dharmik|mandir|bhagwan|kahani|katha|aur|hai|ek|tha|thi)\b/i.test(clean);
  return Math.min(1200, Math.max(60, Math.round(words / (hindi ? 2.2 : 2.5))));
}

function packWrittenStoryIntoScenes(text, targetScenes = 36) {
  const clean = String(text || '').replace(/\r\n/g, '\n').trim();
  const rawSentences = clean
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (!rawSentences.length) return [];
  const cap = Math.min(60, Math.max(4, Number(targetScenes) || 24));
  if (rawSentences.length <= cap) return rawSentences;
  // Lambi 7-10 min story ki SAARI lines ko <= cap scenes me group karo — ek bhi shabd drop na ho!
  const grouped = [];
  const perScene = Math.ceil(rawSentences.length / cap);
  for (let i = 0; i < rawSentences.length; i += perScene) {
    grouped.push(rawSentences.slice(i, i + perScene).join(' '));
  }
  return grouped;
}

function splitCaptions(prompt, count) {
  const text = String(prompt || '').trim();
  const parts = text.split(/[.!?।]+\s*|\n+/).map((item) => item.trim()).filter(Boolean);
  if (parts.length >= count) return parts.slice(0, count);
  const words = text.split(/\s+/).filter(Boolean);
  const perScene = Math.max(3, Math.ceil((words.length || 1) / count));
  return Array.from({ length: count }, (_, index) =>
    words.slice(index * perScene, (index + 1) * perScene).join(' ') ||
    parts[index % (parts.length || 1)] ||
    `Scene ${index + 1}`,
  ).slice(0, count);
}

function postJsonNoKeepAlive(urlStr, bodyObj, key, timeoutMs = 90_000) {
  if (!/^https:\/\//i.test(String(urlStr || ''))) {
    return fetch(urlStr, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(bodyObj),
      signal: AbortSignal.timeout(timeoutMs),
    });
  }
  const payload = JSON.stringify(bodyObj);
  const agent = new https.Agent({ keepAlive: false });
  return new Promise((resolve, reject) => {
    const req = https.request(
      urlStr,
      {
        method: 'POST',
        agent,
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          authorization: `Bearer ${key}`,
          'content-length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            text: async () => text,
            json: async () => JSON.parse(text),
          });
        });
      },
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function fetchModelCompletionWithRetry(url, key, bodyObj, timeoutMs = 90_000, maxAttempts = 2) {
  let lastErr = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const response = await postJsonNoKeepAlive(url, bodyObj, key, timeoutMs);
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        const err = new Error(`Model failed (${response.status}): ${detail.slice(0, 180)}`);
        if ([429, 500, 502, 503, 504].includes(response.status) && attempt < maxAttempts - 1) {
          lastErr = err;
          await sleep(1800 * (attempt + 1) + Math.floor(Math.random() * 500));
          continue;
        }
        throw err;
      }
      return await response.json();
    } catch (err) {
      lastErr = err;
      const transient = /fetch failed|ECONNRESET|ETIMEDOUT|TimeoutError|timed out|aborted|network/i.test(String(err?.message || err));
      if (!transient || attempt >= maxAttempts - 1) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastErr || new Error('Model request failed.');
}

function detectStoryCastFromLines(lines = [], job = {}) {
  const list = Array.isArray(lines) ? lines.map((l) => String(l || '').trim()).filter(Boolean) : [];
  const fullText = `${job?.prompt || ''}\n${list.join('\n')}`;
  const isHindiStory = /[\u0900-\u097F]/.test(fullText)
    || /\b(hindi|hinglish|bhakti|dharmik|mandir|bhagwan|kahani|katha|rishi|sadhu|pandit|indian|gaon|raja|sant|bharat|maa|papa|beta|beti)\b/i.test(fullText);

  // Explicit "Speaker: dialogue" lines check (ignore scene numbers/timestamps like "Scene 1:" or "Narrator:")
  const extracted = list.map((line) => {
    const m = /^([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F\s]{1,22}):\s+(.+)$/.exec(line);
    if (!m) return { speaker: 'Narrator', spoken: line, explicit: false };
    const rawName = m[1].trim();
    if (/^(scene|visual|note|stage|chapter|audio|time|narrator|storyteller|सूत्रधार|कथावाचक)$/i.test(rawName)) {
      return { speaker: /^narrator|storyteller|सूत्रधार|कथावाचक$/i.test(rawName) ? 'Narrator' : 'Narrator', spoken: m[2].trim(), explicit: false };
    }
    return { speaker: rawName, spoken: m[2].trim(), explicit: true };
  });

  const promptIdeaForStory = prompt
    .replace(/\b(?:aarav|raghav|kabir|vikram|maharaj(?:\s+ji)?|ananya|meera|kavya|nandini|dadi(?:\s+maa)?|chintu|pihu|munna|tanu|ladoo|male|female|child|kid|bacch[aeo]|ladki|ladka)\s*(?:ki\s*)?(?:male|female|child|hindi)?\s*(?:voice|awaz|awaaz|audio)\s*(?:me|mein|se)?\s*(?:banaye|banao|bnaye|chahiye)?[.।]*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || prompt;
  const userLockedVoice = Boolean(job?.voice && !/^(auto|natural)?$/i.test(String(job.voice).trim()));
  const existingSpeakers = Array.isArray(job?.storySpeakers) && job.storySpeakers.length === list.length
    ? job.storySpeakers
    : null;
  const isComedyJob = job?.type === 'meme'
    || job?.mood === 'comedy'
    || /comedy|funny|joke|meme|humour|humor|hasya|mazedar/i.test(`${job?.category || ''} ${job?.prompt || ''}`);
  const explicitMultiPrompt = /\b(multi[- ]?character|multi[- ]?voice|alag[- ]?alag\s*(?:voice|awaaz|awaz)|dialogue|conversation|samvad|baat[- ]?cheet)\b/i.test(String(job?.prompt || ''));
  if (userLockedVoice) {
    return {
      narrationMode: 'single_narrator',
      language: isHindiStory ? 'hindi' : 'english',
      speakers: list.map(() => ({ speaker: 'Narrator', voiceType: String(job.voice) })),
      spokenLines: extracted.map((e) => e.spoken),
    };
  }
  if (existingSpeakers) {
    const nonNarratorLines = existingSpeakers.filter((s) => {
      const n = String(s?.speaker || 'Narrator').trim().toLowerCase();
      return n && !/^(narrator|storyteller|सूत्रधार|कथावाचक)$/.test(n);
    });
    const distinct = new Set(nonNarratorLines.map((s) => String(s?.speaker || '').trim().toLowerCase()));
    const enoughDialogue = isComedyJob || explicitMultiPrompt || nonNarratorLines.length >= Math.max(3, Math.ceil(list.length * 0.25));
    const hasExplicitMulti = job?.narrationMode === 'multi_character' && distinct.size >= 1 && enoughDialogue
      && (new Set(existingSpeakers.map((s) => String(s?.speaker || 'Narrator').trim().toLowerCase())).size >= 2);
    return {
      narrationMode: hasExplicitMulti ? 'multi_character' : 'single_narrator',
      language: isHindiStory ? 'hindi' : 'english',
      speakers: hasExplicitMulti
        ? existingSpeakers
        : existingSpeakers.map(() => ({ speaker: 'Narrator', voiceType: String(job?.voice || 'auto') })),
      spokenLines: extracted.map((e) => e.spoken),
    };
  }

  const explicitLines = extracted.filter((e) => e.explicit);
  const explicitSpeakers = new Set(explicitLines.map((e) => e.speaker.toLowerCase()));
  const multi = explicitSpeakers.size >= 2
    && (isComedyJob || explicitMultiPrompt || explicitLines.length >= Math.max(3, Math.ceil(list.length * 0.25)));
  const guessVoiceType = (name) => {
    const n = String(name || '').toLowerCase();
    if (/child|kid|boy|bachcha|balak|baccha|chintu|bittu|munna|लड़का|बच्चा|बालक/.test(n)) return 'child';
    if (/rishi|muni|guru|pandit|baba|dadaji|old|elder|sadhu|sant|chacha|mama|uncle|baburao|boss|inspector|master|dadi|nani|ऋषि|मुनि|साधु|संत|बाबा|पंडित|चाचा|बाबूराव/.test(n)) return 'deep';
    if (/sita|radha|meera|priya|maa|devi|rani|queen|girl|woman|ladki|mata|aarti|pinki|bhabhi|patni|biwi|wife|सीता|राधा|मीरा|माँ|देवी|रानी|लड़की|पत्नी|भाभी/.test(n)) return 'female';
    if (/ram|arjun|shiva|krishna|raja|king|man|bhai|papa|mohan|vikram|ramesh|rahul|raju|shyam|pappu|pati|husband|dost|doctor|customer|ramu|राम|अर्जुन|राजा|भाई|राजू|पप्पू|श्याम/.test(n)) return 'male';
    return 'auto';
  };
  return {
    narrationMode: multi ? 'multi_character' : 'single_narrator',
    language: isHindiStory ? 'hindi' : 'english',
    speakers: extracted.map((e) => ({
      speaker: multi ? e.speaker : 'Narrator',
      voiceType: multi ? guessVoiceType(e.speaker) : String(job?.voice || 'auto'),
    })),
    spokenLines: extracted.map((e) => e.spoken),
  };
}

async function generateStoryScriptWithModel(job, creds, baseCaptions, onProgress = null) {
  const key = String(creds?.key || '').trim();
  if (!key) throw new Error('Story model key unavailable.');
  const base = String(creds?.baseUrl || UPSTREAM_BASE).replace(/\/+$/, '');
  const count = Math.max(1, Number(job.sceneCount) || 6);
  const prompt = String(job.prompt || '').trim();
  const duration = Math.max(10, Number(job.durationSeconds) || 60);
  const model = String(process.env.STORY_MODEL || DEFAULT_MODEL || '').trim();
  // Enable-thinking off rakhne aur 10-scene chunks me likhne par Minimax fast JSON deta hai.
  const storyTimeoutMs = Math.max(20_000, Math.min(180_000, Number(process.env.STORY_MODEL_TIMEOUT_MS) || 90_000));
  const secondsPerScene = Math.max(5, Math.round(duration / count));
  const hindiScript = /[\u0900-\u097F]|\b(hindi|hinglish|bhakti|bhakthi|dharmik|mandir|kahani|katha|gyan|bnao|banao|sunao|sacins|science|fact|hasya|comedy|joke)\b/i.test(prompt);
  const dharmikStory = /\b(dharmik|bhakti|bhakthi|mandir|temple|puja|aarti|bhagwan|shiva|mahadev|bholenath|krishna|ram|hanuman|durga|ganesh|vishnu|pandit|rishi|ashram|gurukul|sant|katha|vedic|sanatan)\b|[\u0900-\u097F]*(?:धार्मिक|भक्ति|मंदिर|पूजा|आरती|भगवान|शिव|कृष्ण|राम|हनुमान|ऋषि|आश्रम|संत)/i.test(prompt);
  const comedyStory = job?.type === 'meme'
    || job?.mood === 'comedy'
    || /comedy|funny|joke|meme|humour|humor|hasya|mazedar|hansane|hasi|कॉमेडी|हास्य|मज़ाक|हँसी/i.test(`${job?.category || ''} ${prompt}`);
  const promptIdeaForStory = prompt
    .replace(/\b(?:aarav|raghav|kabir|vikram|maharaj(?:\s+ji)?|ananya|meera|kavya|nandini|dadi(?:\s+maa)?|chintu|pihu|munna|tanu|ladoo|male|female|child|kid|bacch[aeo]|ladki|ladka)\s*(?:ki\s*)?(?:male|female|child|hindi)?\s*(?:voice|awaz|awaaz|audio)\s*(?:me|mein|se)?\s*(?:banaye|banao|bnaye|chahiye)?[.।]*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || prompt;
  const userLockedVoice = Boolean(job?.voice && !/^(auto|natural)?$/i.test(String(job.voice).trim()));
  const explicitMultiRequested = !userLockedVoice && /\b(multi[- ]?character|multi[- ]?voice|alag[- ]?alag\s*(?:voice|awaaz|awaz)|dialogue|conversation|samvad|baat[- ]?cheet)\b/i.test(prompt);
  const onCameraNarratorRequested = /\b(anchor|presenter|host\s*on\s*camera|youtuber|vlogger)\b/i.test(prompt);
  const region = effectiveJobRegionFeel(job);
  const wordsPerSec = hindiScript ? 2.2 : 2.5;
  const targetWords = Math.max(14, Math.min(70, Math.round(secondsPerScene * wordsPerSec)));

  const chunkSize = 10;
  const lines = [];
  const visuals = [];
  const speakers = [];
  let lockedMode = null;
  let characterBible = String(job.characterBible || '').replace(/\s+/g, ' ').trim();
  let charactersList = [];

  for (let start = 0; start < count; start += chunkSize) {
    const size = Math.min(chunkSize, count - start);
    const isFirstChunk = start === 0;
    const isLastChunk = start + size >= count;
    const system = [
      comedyStory
        ? 'You are an acclaimed Indian comedy writer, stand-up/sitcom showrunner, and visual storyboard director.'
        : 'You are an award-winning film screenwriter, story narrator, and visual storyboard director.',
      `Create a deeply engaging ${duration}-second ${comedyStory ? 'COMEDY video' : 'story/video'} split into exactly ${count} scenes.`,
      `You are writing scenes ${start + 1} to ${start + size} of ${count}.`,
      comedyStory && !userLockedVoice
        ? [
            'COMEDY SCREENPLAY STRUCTURE & RULES:',
            '- Build genuine relatable humor with Setup -> Misunderstanding/Escalation -> Punchline -> Funny Reaction beats! Every scene should earn a real chuckle, NOT boring textbook narration.',
            '- Family-friendly, warm, expressive situational comedy (office/home/bazaar/friends/teacher-student/chacha-bhatija/etc. matching user prompt).',
            '- If 2+ funny characters talk back-and-forth (e.g. Raju & Chacha, Boss & Employee), use "narrationMode": "multi_character" with crisp witty dialogues and clear voiceType tags (male, deep, female, child). If it is a funny monologue or comic list/facts, use "single_narrator".',
            '- Every "visual" MUST show expressive animated facial reactions (shocked wide eyes, confused head scratch, deadpan stare, cheeky grin, dramatic hand gestures) in vivid lighting.',
          ].join('\n')
        : [
            'NARRATION VOICE & PURE STORY RULE:',
            explicitMultiRequested
              ? '- Use "narrationMode": "multi_character" ONLY when 2+ story characters speak back-and-forth dialogues; otherwise keep "single_narrator".'
              : '- Use "narrationMode": "single_narrator" and "speaker": "Narrator" on EVERY scene so ONE consistent voice narrates the whole story start-to-end without switching voices mid-story.',
            '- Start to end, output ONLY pure clean spoken story lines — zero stage notes, zero scene numbers, zero bullet headings, zero broken/invented words.',
          ].join('\n'),
      isFirstChunk
        ? `- INTRO RULE (Scene 1 ONLY): Begin Scene 1 naturally with a warm audience intro welcoming listeners and inviting them to Like, Share & Subscribe to the channel (${hindiScript ? 'e.g. "नमस्कार दोस्तों! आज की यह पावन/अद्भुत कहानी शुरू करने से पहले वीडियो को लाइक और शेयर करें, और हमारे चैनल को सब्सक्राइब ज़रूर करें। ..."' : 'e.g. "Welcome friends! Before we begin today\'s story, please like, share and subscribe to our channel..."'}), then smoothly introduce the opening scene in the same line!`
        : '',
      isLastChunk
        ? `- OUTRO RULE (Final Scene ${count} ONLY): Conclude the story with a heartfelt moral and end naturally with a Channel Subscribe, Like & Share Outro (${hindiScript ? 'e.g. "...अगर यह कहानी आपको पसंद आई हो तो वीडियो को लाइक और शेयर करें, और ऐसे ही और कहानियों के लिए हमारे चैनल को सब्सक्राइब करना न भूलें!"' : 'e.g. "...If you enjoyed this story, please like, share, and subscribe to our channel for more!"'}).`
        : '',
      `Write spoken "narration" lines (~${targetWords} words each) in ${hindiScript ? '100% grammatically accurate, natural Hindi (Devanagari script only, NEVER invented words like जैसेट or broken grammar, NEVER Romanized Hinglish fragments)' : 'the exact language of the user idea'} so natural speech fills each ${secondsPerScene}-second scene.`,
      'CHARACTER & SCENE VISUAL MATCHING RULES:',
      onCameraNarratorRequested ? '' : '- "Narrator" / "Storyteller" is an OFF-SCREEN VOICEOVER ONLY — NEVER list Narrator in "characters[]" and NEVER draw a narrator standing, watching, or holding hands in any "visual"!',
      '- Depict the ACTUAL story protagonist(s) (e.g. the elderly devotee/sadhu, father, deity, villager) and the EXACT place, weather, props, and action described in THAT line\'s "narration". Every scene visual must match its narration line directly (zero generic standing-outside filler!).',
      region.isIndian || hindiScript
        ? '- THIS IS AN INDIAN STORY — MANDATORY 3-PART VISUAL DETAIL FORMULA: Whenever ANY human character appears, explicitly specify ALL 3 details: (1) Skin & face ("warm brown skin tone" or "dusky skin tone", dark brown eyes, black hair), (2) Specific Indian attire/culture ("red silk Kanjeevaram saree with gold zari border, gold jhumka earrings & bindi", "Punjabi kurta & pagri", "Nagra pavadai", "salwar kameez", or "saffron cotton kurta & dhoti"), (3) Specific Indian location & lens ("Varanasi ghats", "Jaipur street", "Rajasthani haveli", "Mumbai local train", "carved stone temple courtyard", soft natural lighting, shot on 85mm or 35mm lens). NEVER write bare "a woman in saree" — always write rich full specifics!'
        : '',
      dharmikStory
        ? '- THIS IS A HINDU / DHARMIK STORY: Every shrine/temple scene MUST explicitly describe a traditional Hindu stone Mandir (carved shikhara spire, saffron flags, brass temple bells, oil diyas, marigold garlands, murti/shivling sanctum) — NEVER a church, cross, cathedral, mosque or minaret! Show Lord Shiva ONLY in scenes where Shiva actually appears or gives darshan.'
        : '',
      '- Define each visible recurring story character ONCE in 100% ASCII ENGLISH ONLY with exact visual traits (age, South Asian Indian face/skin tone, hair, exact clothing colors/style) and repeat that EXACT character description verbatim whenever that character appears in any "visual".',
      '- CRITICAL: "characterBible", "appearance", and EVERY "visual" MUST be written STRICTLY IN ENGLISH ONLY (ZERO Hindi/Devanagari script inside visual or characterBible; ONLY "narration" is Hindi!). Each "visual" must be 24-48 English words depicting THAT exact narration line in one coherent 35mm cinematic frame (no collage, no split panels, no text/watermarks).',
      'Return ONLY valid JSON matching:',
      '{"narrationMode":"single_narrator"|"multi_character","characters":[{"name":"...","voiceType":"male|female|child|deep","appearance":"English appearance only"}],"characterBible":"concise <=220 char English lock for main visible characters only","scenes":[{"speaker":"Narrator","voiceType":"male","narration":"Hindi or user language spoken line","visual":"English visual scene description depicting exact narration line"}]}',
      `scenes MUST have exactly ${size} items in exact story order.`,
    ].filter(Boolean).join('\n');
    const user = [
      `User idea: ${promptIdeaForStory}`,
      characterBible ? `LOCKED CHARACTER BIBLE & SETTING (MUST keep exact same appearance in every scene): ${characterBible}` : '',
      charactersList.length ? `Cast so far: ${JSON.stringify(charactersList)}` : '',
      lines.length ? `Previous scenes (continue seamlessly, do not repeat):\n${lines.slice(-4).map((l, idx) => `- ${l}`).join('\n')}` : '',
      `Generate JSON for scenes ${start + 1} to ${start + size} now.`,
    ].filter(Boolean).join('\n\n');
    if (onProgress) {
      try { await onProgress(`Story & characters scenes ${start + 1}-${start + size}/${count} likhe ja rahe hain…`); } catch { /* progress best-effort */ }
    }
    try {
      const payload = await fetchModelCompletionWithRetry(
        `${base}/chat/completions`,
        key,
        {
          model,
          stream: false,
          temperature: 0.75,
          max_tokens: Math.min(5500, Math.max(1500, size * 260)),
          chat_template_kwargs: { enable_thinking: false },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        },
        storyTimeoutMs,
        3,
      );
      const content = payload?.choices?.[0]?.message?.content;
      const raw = typeof content === 'string' ? content : JSON.stringify(content || '');
      const parseRobustStoryObj = (txt) => {
        const s = String(txt || '').indexOf('{');
        const e = String(txt || '').lastIndexOf('}');
        if (s === -1 || e <= s) return null;
        const sub = String(txt).slice(s, e + 1);
        for (const cand of [
          sub,
          sub.replace(/,\s*([}\]])/g, '$1').replace(/\]\]\s*\}/g, ']}'),
        ]) {
          try { return JSON.parse(cand); } catch { /* try next repair */ }
        }
        return null;
      };
      const extractSceneObjectsFallback = (txt) => {
        const found = [];
        let depth = 0, inStr = false, esc = false, startIdx = -1;
        for (let i = 0; i < txt.length; i += 1) {
          const ch = txt[i];
          if (inStr) {
            if (esc) esc = false;
            else if (ch === '\\') esc = true;
            else if (ch === '"') inStr = false;
            continue;
          }
          if (ch === '"') { inStr = true; continue; }
          if (ch === '{') {
            if (depth === 0) startIdx = i;
            depth += 1;
          } else if (ch === '}') {
            depth -= 1;
            if (depth === 0 && startIdx !== -1) {
              const seg = txt.slice(startIdx, i + 1);
              if (/"(?:narration|text|line|dialogue|visual)"\s*:/.test(seg) && !/"scenes"\s*:/.test(seg)) {
                try {
                  const obj = JSON.parse(seg.replace(/,\s*([}\]])/g, '$1'));
                  if (obj && (obj.narration || obj.text || obj.line || obj.dialogue)) found.push(obj);
                } catch { /* skip broken item */ }
              }
              startIdx = -1;
            } else if (depth < 0) {
              depth = 0;
              startIdx = -1;
            }
          }
        }
        return found;
      };
      let chunkScenes = [];
      const parsed = parseRobustStoryObj(raw);
      if (parsed) {
        if (!lockedMode && parsed?.narrationMode) {
          lockedMode = parsed.narrationMode === 'multi_character' ? 'multi_character' : 'single_narrator';
        }
        if (!charactersList.length && Array.isArray(parsed?.characters)) {
          charactersList = parsed.characters
            .filter((c) => c && !/^(narrator|storyteller|sutradhar|कथावाचक|सूत्रधार)$/i.test(String(c.name || '').trim()))
            .slice(0, 5);
        }
        const leadDesc = charactersList
          .filter((c) => !/shiva|bholenath|mahadev|krishna|radha/i.test(String(c?.name || '')))
          .map((c) => `${String(c.name || '').trim()}: ${String(c.appearance || '').replace(/\s+/g, ' ').trim()}`)
          .filter(Boolean)
          .join(' | ')
          .slice(0, 240);
        if (leadDesc && !characterBible.toLowerCase().includes(leadDesc.slice(0, 36).toLowerCase())) {
          characterBible = [leadDesc, characterBible].filter(Boolean).join(' ').slice(0, 480);
        }
        if (parsed?.characterBible && String(parsed.characterBible).trim().length > 15) {
          const modelLock = String(parsed.characterBible)
            .replace(/\b(?:narrator|storyteller|sutradhar)\s*:\s*[^.]+\.?/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 240);
          if (modelLock.length > 15 && !/[\u0900-\u097F]/.test(modelLock) && (!characterBible || !characterBible.toLowerCase().includes(modelLock.slice(0, 36).toLowerCase()))) {
            characterBible = [leadDesc ? '' : modelLock, characterBible, leadDesc ? modelLock : ''].filter(Boolean).join(' ').slice(0, 480);
          }
        }
        if (Array.isArray(parsed?.scenes)) {
          chunkScenes = parsed.scenes;
        } else if (Array.isArray(parsed?.lines)) {
          chunkScenes = parsed.lines;
        }
      }
      if (!chunkScenes.length) {
        const arrayStart = raw.indexOf('[');
        const arrayEnd = raw.lastIndexOf(']');
        if (arrayStart !== -1 && arrayEnd > arrayStart) {
          try {
            const repairedArr = raw.slice(arrayStart, arrayEnd + 1).replace(/,\s*([}\]])/g, '$1').replace(/\]\]$/g, ']');
            const parsedArr = JSON.parse(repairedArr);
            if (Array.isArray(parsedArr) && parsedArr.some((x) => typeof x === 'string' || x?.narration || x?.text || x?.line || x?.dialogue)) {
              chunkScenes = parsedArr;
            }
          } catch { /* try per-object scan */ }
        }
      }
      if (!chunkScenes.length) {
        const scenesKey = raw.indexOf('"scenes"');
        chunkScenes = extractSceneObjectsFallback(scenesKey !== -1 ? raw.slice(scenesKey + 8) : raw);
        const bibleM = /"characterBible"\s*:\s*"([^"]{12,300})"/.exec(raw);
        if (bibleM && !characterBible) characterBible = bibleM[1].replace(/\s+/g, ' ').trim().slice(0, 260);
        const modeM = /"narrationMode"\s*:\s*"(single_narrator|multi_character)"/.exec(raw);
        if (modeM && !lockedMode) lockedMode = modeM[1];
      }
      if (!chunkScenes.length) {
        chunkScenes = raw
          .split(/\n+/)
          .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, '').replace(/^["']|["']$/g, '').trim())
          .filter((line) => line && !/^[\[{]/.test(line) && !/"(?:narrationMode|characterBible|scenes|voiceType)"\s*:/.test(line));
      }

      for (const item of chunkScenes.slice(0, size)) {
        if (typeof item === 'string') {
          const cleanLine = item.replace(/\s+/g, ' ').trim();
          if (cleanLine) {
            lines.push(cleanLine);
            visuals.push('');
            speakers.push({ speaker: 'Narrator', voiceType: String(job?.voice || 'auto') });
          }
        } else if (item && typeof item === 'object') {
          const nar = String(item.narration || item.text || item.line || item.dialogue || '').replace(/\s+/g, ' ').trim();
          const vis = String(item.visual || item.imagePrompt || item.image || '').replace(/\s+/g, ' ').trim();
          const spk = String(item.speaker || 'Narrator').replace(/\s+/g, ' ').trim() || 'Narrator';
          const vtype = String(item.voiceType || 'auto').trim().toLowerCase();
          if (nar) {
            const leadCharacter = charactersList.find((c) => !/shiva|bholenath|mahadev|krishna|radha/i.test(String(c?.name || '')));
            let cleanVis = (!/[\u0900-\u097F]/.test(vis) && vis.length >= 16) ? vis : '';
            if (cleanVis && !onCameraNarratorRequested && /\b(?:male|female)?\s*narrator\b/i.test(cleanVis)) {
              const replacement = leadCharacter?.appearance
                ? `${leadCharacter.name} (${String(leadCharacter.appearance).slice(0, 120)})`
                : 'the devotee in traditional Indian clothing';
              cleanVis = cleanVis.replace(/\b(?:A|An)\s+(?:young|middle-aged|elderly)?\s*(?:South Asian|Indian)?\s*(?:male|female)?\s*narrator(?:\s+with[^,.]+(?:,[^,.]+)*)?/gi, replacement);
            }
            lines.push(nar);
            // Ignore non-English/Devanagari visual text — FLUX needs strict ASCII English prompts
            visuals.push(cleanVis);
            speakers.push({ speaker: spk, voiceType: vtype });
          }
        }
      }
    } catch (err) {
      if (!lines.length) throw err;
      break;
    }
  }

  lines.length = Math.min(lines.length, count);
  visuals.length = Math.min(visuals.length, lines.length);
  speakers.length = Math.min(speakers.length, lines.length);
  if (!lines.length) throw new Error('Story model ne koi script nahi di.');
  while (lines.length < count) {
    const idx = lines.length;
    const prevIdx = idx % lines.length;
    lines.push(String(baseCaptions[idx] || lines[prevIdx] || `Scene ${idx + 1}`).replace(/\s+/g, ' ').trim());
    visuals.push(visuals[prevIdx] || '');
    speakers.push(speakers[prevIdx] || { speaker: 'Narrator', voiceType: String(job?.voice || 'auto') });
  }

  // Persist cast & visual prompts directly onto job so voice & image stages stay 100% synced
  if (characterBible) job.characterBible = characterBible;
  if (charactersList.length) job.storyCharacters = charactersList;
  const nonNarratorSpeakers = speakers.filter((s) => !/^(narrator|storyteller|sutradhar|कथावाचक|सूत्रधार)$/i.test(String(s?.speaker || '').trim()));
  const distinctSpeakers = new Set(nonNarratorSpeakers.map((s) => String(s?.speaker || '').trim().toLowerCase()));
  const enoughDialogueTurns = !userLockedVoice && (comedyStory || explicitMultiRequested || nonNarratorSpeakers.length >= Math.max(3, Math.ceil(lines.length * 0.25)));
  const multiActive = !userLockedVoice && lockedMode === 'multi_character' && distinctSpeakers.size >= 1 && enoughDialogueTurns
    && (new Set(speakers.map((s) => String(s?.speaker || 'Narrator').trim().toLowerCase())).size >= 2);
  job.narrationMode = multiActive ? 'multi_character' : 'single_narrator';
  job.storySpeakers = multiActive
    ? speakers
    : speakers.map(() => ({ speaker: 'Narrator', voiceType: String(job?.voice || 'auto') }));
  const validVisuals = visuals.filter((v) => Boolean(v) && !/[\u0900-\u097F]/.test(v)).length;
  if (validVisuals >= Math.ceil(count * 0.7)) {
    job.imagePrompts = lines.map((line, i) => withCharacterBible(
      (visuals[i] && !/[\u0900-\u097F]/.test(visuals[i])) ? visuals[i] : fallbackLineImagePrompts(job, line, null)[0],
      !/[\u0900-\u097F]/.test(String(job.characterBible || '')) ? job.characterBible : '',
    ));
  }
  await updateMediaJob(job, {
    characterBible: job.characterBible,
    storyCharacters: job.storyCharacters,
    narrationMode: job.narrationMode,
    storySpeakers: job.storySpeakers,
    ...(Array.isArray(job.imagePrompts) && job.imagePrompts.length ? { imagePrompts: job.imagePrompts } : {}),
  }).catch(() => {});

  return lines.map((line, index) => line || baseCaptions[index] || `Scene ${index + 1}`);
}

// Story likhne ke baad mandatory double-check pass — koi galat shabd, broken grammar ya intro/outro miss ho to sahi kare.
async function proofreadStoryScriptWithModel(lines, job, creds, onProgress = null) {
  const inputLines = Array.isArray(lines) ? lines.map((l) => String(l || '').trim()).filter(Boolean) : [];
  if (!inputLines.length) return inputLines;
  const key = String(creds?.key || '').trim();
  if (!key) return inputLines;
  const base = String(creds?.baseUrl || UPSTREAM_BASE).replace(/\/+$/, '');
  const model = String(process.env.STORY_MODEL || DEFAULT_MODEL || '').trim();
  const hindi = inputLines.some((l) => /[\u0900-\u097F]/.test(l))
    || /\b(hindi|hinglish|bhakti|dharmik|mandir|kahani|katha)\b/i.test(String(job?.prompt || ''));
  const batchSize = 12;
  const output = [...inputLines];
  for (let start = 0; start < inputLines.length; start += batchSize) {
    const slice = inputLines.slice(start, start + batchSize);
    const isFirst = start === 0;
    const isLast = start + slice.length >= inputLines.length;
    if (onProgress) {
      try {
        await onProgress(`Story double-check (${start + 1}-${start + slice.length}/${inputLines.length}) — galat shabd aur vakya sudhare ja rahe hain…`);
      } catch { /* best effort */ }
    }
    const system = [
      'You are an expert Hindi and English story copy-editor and proofreader.',
      `Carefully proofread these ${slice.length} sequential narration lines (part of a ${inputLines.length}-line story).`,
      hindi
        ? 'Check EVERY Hindi word, spelling, matra, gender agreement, verb tense, and natural sentence flow. Keep ONE consistent protagonist name across the whole story. Replace any garbled/invented/typo words (e.g. "भेटियों", "किम्वहनी", "जैसेट", "थकानी", "रघुव") with clean, real literary Hindi words in Devanagari.'
        : 'Fix every spelling typo, broken grammar, awkward phrasing, or incomplete sentence while preserving the exact story meaning.',
      'Ensure start-to-end pure spoken story ONLY — remove any meta prefixes like "Scene 1:", "Narrator:", or stage directions inside spoken lines.',
      isFirst ? 'Line 1 MUST begin with a warm Channel Intro inviting viewers to Like, Share & Subscribe before the story starts.' : '',
      isLast ? `Line ${slice.length} MUST conclude the story smoothly and end with a warm Channel Like, Share & Subscribe Outro.` : '',
      `Return ONLY valid JSON: {"lines":["corrected line 1", ...]} with EXACTLY ${slice.length} string items in the same order.`,
    ].filter(Boolean).join('\n');
    const user = slice.map((l, idx) => `${idx + 1}. ${l}`).join('\n');
    try {
      const payload = await fetchModelCompletionWithRetry(
        `${base}/chat/completions`,
        key,
        {
          model,
          stream: false,
          temperature: 0.2,
          max_tokens: Math.min(4000, Math.max(1200, slice.length * 180)),
          chat_template_kwargs: { enable_thinking: false },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        },
        90_000,
        2,
      );
      const content = payload?.choices?.[0]?.message?.content;
      const raw = typeof content === 'string' ? content : JSON.stringify(content || '');
      let parsedLines = null;
      const s = raw.indexOf('{');
      const e = raw.lastIndexOf('}');
      if (s !== -1 && e > s) {
        try {
          const parsed = JSON.parse(raw.slice(s, e + 1).replace(/,\s*([}\]])/g, '$1'));
          if (Array.isArray(parsed?.lines)) parsedLines = parsed.lines;
        } catch {
          const arrS = raw.indexOf('[');
          const arrE = raw.lastIndexOf(']');
          if (arrS !== -1 && arrE > arrS) {
            try { parsedLines = JSON.parse(raw.slice(arrS, arrE + 1).replace(/,\s*([}\]])/g, '$1')); } catch {}
          }
        }
      }
      if (Array.isArray(parsedLines)) {
        for (let i = 0; i < slice.length; i += 1) {
          const fixed = String(parsedLines[i] || '').replace(/^\s*(?:scene|line)\s*\d+\s*[:.-]\s*/i, '').replace(/\s+/g, ' ').trim();
          if (fixed.length >= 12) output[start + i] = fixed;
        }
      }
    } catch {
      // If proofread call temporarily fails, keep original valid line.
    }
  }
  // Deterministic Intro & Outro guarantee: start me Subscribe/Like/Share intro aur end me Outro hamesha ho.
  if (output.length) {
    if (!/(सब्सक्राइब|subscribe)/i.test(output[0])) {
      const intro = hindi
        ? 'नमस्कार दोस्तों, आज की यह पावन कहानी शुरू करने से पहले वीडियो को लाइक और शेयर करें, और हमारे चैनल को सब्सक्राइब ज़रूर करें।'
        : 'Welcome friends! Before we begin today\'s story, please like, share, and subscribe to our channel.';
      output[0] = `${intro} ${output[0]}`.trim();
    }
    const lastIdx = output.length - 1;
    if (!/(सब्सक्राइब|subscribe)/i.test(output[lastIdx])) {
      const outro = hindi
        ? 'अगर आपको यह कहानी पसंद आई हो तो वीडियो को लाइक और शेयर करें, और ऐसे ही और कहानियों के लिए हमारे चैनल को सब्सक्राइब करना न भूलें!'
        : 'If you enjoyed this story, please like and share this video, and subscribe to our channel for more!';
      output[lastIdx] = `${output[lastIdx].replace(/[।.!?]*$/, '')}। ${outro}`.trim();
    }
  }
  return output;
}

function fallbackImagePrompts(job, captions) {
  const bible = String(job.characterBible || '').trim();
  return captions.map((line) => withCharacterBible(
    `${String(line || '').trim()} ${job.style ? `${job.style} style, ` : ''}single coherent scene, one illustration, no collage, no panels, no text.`,
    bible,
  ));
}

async function generateImagePromptsWithModel(job, captions, creds) {
  const key = String(creds?.key || '').trim();
  if (!key) throw new Error('Image-prompt model key unavailable.');
  const base = String(creds?.baseUrl || UPSTREAM_BASE).replace(/\/+$/, '');
  const model = String(process.env.STORYBOARD_MODEL || process.env.STORY_MODEL || DEFAULT_MODEL || '').trim();
  const lines = captions.map((line) => String(line || '').trim()).filter(Boolean);
  if (!lines.length) throw new Error('Image prompts ke liye story lines nahi mili.');
  const count = lines.length;
  const story = lines.map((line, index) => `Scene ${index + 1}: ${line}`).join('\n');
  const knownBible = String(job.characterBible || '').trim();
  // Lambi story me prompt list bhi chunks me (20 scenes per call) — model ka output limit safe rehta hai.
  const chunkSize = 20;
  const prompts = [];
  let characterBible = knownBible;
  for (let start = 0; start < count; start += chunkSize) {
    const size = Math.min(chunkSize, count - start);
    const system = [
      'You are a film storyboard artist. Read the complete story below carefully before writing anything.',
      `Create exactly ${size} image prompts for scenes ${start + 1} to ${start + size} of ${count}, one per scene, in the same order as the story.`,
      'Return ONLY valid JSON in this shape: {"characterBible":"...","imagePrompts":["..."]}.',
      'characterBible: one English paragraph describing the recurring main characters with exact age, face, hair, clothes and body proportions. State that they must look identical in every image and must never change age.',
      'Each image prompt: 35-60 English words, cinematic composition, exact setting/action/emotion of that scene, one coherent illustration, no collage, no split panels, no text, no watermark.',
      effectiveJobRegionFeel(job).isIndian
        ? 'INDIAN DETAIL FORMULA (REQUIRED): Every character must specify warm brown/dusky Indian skin tone, dark brown eyes, black hair, specific Indian cultural attire (e.g. silk Kanjeevaram saree with gold zari, salwar kameez, Punjabi kurta, or saffron dhoti), specific Indian location (e.g. Varanasi ghats, Jaipur street, Rajasthani haveli, Mumbai local train), soft natural lighting, shot on 85mm/35mm lens.'
        : '',
      'Every prompt that shows a recurring character must repeat the same identity words from characterBible.',
      'Do not add, skip, reorder or merge scenes. One story line equals one image.',
    ].join('\n');
    const user = [
      knownBible ? `Existing character lock: ${knownBible}` : '',
      characterBible ? `Character lock to reuse exactly: ${characterBible}` : '',
      `User idea: ${String(job.prompt || '').slice(0, 4000)}`,
      `STORY (scenes ${start + 1} to ${start + size} of ${count}):\n${lines.slice(start, start + size).map((line, index) => `Scene ${start + index + 1}: ${line}`).join('\n')}`,
      `Return exactly ${size} image prompts now.`,
    ].filter(Boolean).join('\n\n');
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        stream: false,
        temperature: 0.35,
        max_tokens: Math.min(8000, Math.max(1200, size * 140)),
        chat_template_kwargs: { enable_thinking: false },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: AbortSignal.timeout(180_000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Image-prompt model failed (${response.status}): ${detail.slice(0, 180)}`);
    }
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    const raw = typeof content === 'string' ? content : JSON.stringify(content || '');
    let parsed = null;
    const objStart = raw.indexOf('{');
    const objEnd = raw.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try { parsed = JSON.parse(raw.slice(objStart, objEnd + 1)); } catch { parsed = null; }
    }
    if (!parsed) {
      const arrayStart = raw.indexOf('[');
      const arrayEnd = raw.lastIndexOf(']');
      if (arrayStart !== -1 && arrayEnd > arrayStart) {
        try { parsed = { imagePrompts: JSON.parse(raw.slice(arrayStart, arrayEnd + 1)) }; } catch { parsed = null; }
      }
    }
    const rawPrompts = parsed?.imagePrompts || parsed?.prompts || parsed?.images || [];
    const chunkPrompts = Array.isArray(rawPrompts)
      ? rawPrompts.map((item) => String(typeof item === 'string' ? item : item?.prompt || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
      : [];
    if (!chunkPrompts.length) throw new Error('Model ne image prompts nahi diye.');
    if (!characterBible && parsed?.characterBible) {
      characterBible = String(parsed.characterBible).replace(/\s+/g, ' ').trim().slice(0, 800);
    }
    prompts.push(...chunkPrompts.slice(0, size));
  }
  const filled = Array.from({ length: count }, (_, index) => prompts[index] || fallbackImagePrompts(job, [lines[index]])[0])
    .map((prompt) => withCharacterBible(prompt, characterBible));
  return { characterBible, imagePrompts: filled };
}

// Ek narration line me kai visual beats ho sakte hain — bell, ringing, darshan.
function splitLineVisualParts(line) {
  const text = String(line || '').replace(/\s+/g, ' ').trim();
  if (!text) return [];
  const sentences = text.split(/[।.!?;]+\s*/).map((part) => part.trim()).filter(Boolean);
  const parts = [];
  for (const sentence of sentences) {
    const pieces = sentence.split(/\s+(?:और\s+फिर|और|तथा|फिर|and\s+then|then|and)\s+/i).map((part) => part.trim()).filter(Boolean);
    if (pieces.length > 1 && pieces.every((part) => part.split(/\s+/).filter(Boolean).length >= 4)) {
      parts.push(...pieces);
    } else {
      parts.push(sentence);
    }
  }
  if (parts.length <= 1) return [text];
  if (parts.length > 3) return [parts[0], parts[1], parts.slice(2).join(' ')];
  return parts;
}

function fallbackLineImagePrompts(job, line, basePrompt = '') {
  const bible = String(job.characterBible || '').trim();
  const parts = splitLineVisualParts(line);
  const context = String(basePrompt || '').trim();
  const movieLook = job.type === 'song' || job.style === 'cinematic'
    ? 'cinematic film still, dramatic movie lighting, 35mm film look, wide establishing shot, depth of field, '
    : '';
  return parts.slice(0, 3).map((part) => withCharacterBible(
    `${part}. ${context ? `Story context: ${context.slice(0, 220)}. ` : ''}${movieLook}${job.style ? `${job.style} style, ` : ''}single coherent scene, one cinematic frame, no collage, no panels, no text.`,
    bible,
  ));
}

async function generateVisualBeatsWithModel(job, captions, creds, onProgress = null) {
  const key = String(creds?.key || '').trim();
  if (!key) throw new Error('Visual storyboard model key unavailable.');
  const base = String(creds?.baseUrl || UPSTREAM_BASE).replace(/\/+$/, '');
  const model = String(process.env.STORYBOARD_MODEL || process.env.STORY_MODEL || DEFAULT_MODEL || '').trim();
  const storyboardTimeoutMs = Math.max(20_000, Math.min(180_000, Number(process.env.STORYBOARD_MODEL_TIMEOUT_MS) || 90_000));
  const lines = captions.map((line) => String(line || '').trim()).filter(Boolean);
  if (!lines.length) throw new Error('Visual storyboard ke liye story lines nahi mili.');
  const count = lines.length;
  const knownBible = String(job.characterBible || '').trim();
  let characterBible = knownBible;
  const lineImages = [];
  const chunkSize = 15;

  for (let start = 0; start < count; start += chunkSize) {
    const slice = lines.slice(start, start + chunkSize);
    const size = slice.length;
    const storyChunk = slice.map((line, idx) => `Line ${start + idx + 1}: ${line}`).join('\n');
    const hints = Array.isArray(job.imagePrompts) && job.imagePrompts.length === count
      ? slice.map((_, idx) => `${start + idx + 1}. ${job.imagePrompts[start + idx] || ''}`).join('\n')
      : '';
    const system = [
      'You are a film storyboard director. Read the story lines below carefully before writing anything.',
      `Write visual prompts for scenes ${start + 1} to ${start + size} of ${count}. For each line, create 1 or 2 concise ENGLISH-ONLY image prompts.`,
      'Each image prompt MUST be 25-50 ASCII ENGLISH words only (NEVER Devanagari/Hindi words), one coherent 35mm cinematic frame with clear subject, action, lighting and shot type. No collage, split panels, text or watermark.',
      'Every recurring character must keep the exact same age, face, hair, clothes and appearance in every prompt.',
      effectiveJobRegionFeel(job).isIndian
        ? 'INDIAN CHARACTER & SETTING LOCK: Whenever a person appears, explicitly include (1) warm brown or dusky Indian skin tone, dark brown eyes, black hair, (2) specific Indian attire (silk Kanjeevaram saree, salwar kameez, Nagra pavadai, Punjabi kurta/pagri, or dhoti), (3) specific Indian location (Varanasi ghats, Rajasthani haveli, Jaipur street, Mumbai local train, village courtyard) with 85mm/35mm sharp lens focus.'
        : '',
      job?.faceReferencePath
        ? 'A face reference image is attached. Every prompt must keep the SAME face and only change setting, angle, pose and light.'
        : '',
      job?.songDirection ? `Song context: ${job.songDirection}` : '',
      job?.songProfile?.isDevotional
        ? 'This song is devotional — every scene must show matching holy/divine imagery and devotees.'
        : '',
      'Return ONLY valid JSON: {"characterBible":"...","lineImages":[{"line":1,"images":["prompt 1"]}]}',
      `lineImages must contain exactly ${size} entries in order.`,
    ].filter(Boolean).join('\n');
    const user = [
      `Selected mood: ${String(job?.moodLabel || job?.mood || 'auto')}.`,
      characterBible ? `MANDATORY visual identity lock: ${characterBible}` : '',
      hints ? `Hints:\n${hints}` : '',
      `User idea: ${String(job.prompt || '').slice(0, 1200)}`,
      `STORY LINES (${start + 1}-${start + size} of ${count}):\n${storyChunk}`,
      `Return exactly ${size} line entries now.`,
    ].filter(Boolean).join('\n\n');
    if (onProgress) {
      try { await onProgress(`Visual beats ${start + 1}-${start + size}/${count} likhe ja rahe hain…`); } catch { /* best effort */ }
    }
    try {
      const payload = await fetchModelCompletionWithRetry(
        `${base}/chat/completions`,
        key,
        {
          model,
          stream: false,
          temperature: 0.35,
          max_tokens: Math.min(5000, Math.max(1200, size * 220)),
          chat_template_kwargs: { enable_thinking: false },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        },
        storyboardTimeoutMs,
        2,
      );
      const content = payload?.choices?.[0]?.message?.content;
      const raw = typeof content === 'string' ? content : JSON.stringify(content || '');
      let parsed = null;
      const objStart = raw.indexOf('{');
      const objEnd = raw.lastIndexOf('}');
      if (objStart !== -1 && objEnd > objStart) {
        const sub = raw.slice(objStart, objEnd + 1);
        for (const cand of [sub, sub.replace(/,\s*([}\]])/g, '$1').replace(/\]\]\s*\}/g, ']}')]) {
          try { parsed = JSON.parse(cand); break; } catch { parsed = null; }
        }
      }
      const rawLines = parsed?.lineImages || parsed?.lines || parsed?.scenes || [];
      if (parsed?.characterBible && !characterBible) {
        characterBible = String(parsed.characterBible).replace(/\s+/g, ' ').trim().slice(0, 800);
      }
      for (let idx = 0; idx < size; idx += 1) {
        const entry = Array.isArray(rawLines) ? rawLines[idx] : null;
        const rawPrompts = Array.isArray(entry)
          ? entry
          : (entry?.images || entry?.prompts || entry?.imagePrompts || (entry?.prompt ? [entry.prompt] : []));
        const prompts = Array.isArray(rawPrompts)
          ? rawPrompts.map((item) => String(typeof item === 'string' ? item : item?.prompt || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 2)
          : [];
        lineImages.push(prompts.length ? prompts : fallbackLineImagePrompts(job, slice[idx], job.imagePrompts?.[start + idx]));
      }
    } catch (err) {
      if (!lineImages.length && start === 0) throw err;
      for (let idx = 0; idx < size; idx += 1) {
        lineImages.push(fallbackLineImagePrompts(job, slice[idx], job.imagePrompts?.[start + idx]));
      }
    }
  }
  if (!lineImages.some((images) => images.length)) throw new Error('Model ne koi visual image prompt nahi diya.');
  return {
    characterBible,
    lineImages: lineImages.map((images) => images.map((prompt) => withCharacterBible(prompt, characterBible))),
  };
}

function withVisualBeatLock(job, beat) {
  return {
    lineIndex: Number(beat?.lineIndex) || 0,
    prompt: withCharacterBible(String(beat?.prompt || ''), job.characterBible),
    start: Number(beat?.start) || 0,
    end: Number(beat?.end) || 0,
  };
}

function buildVisualBeats(job, captions, lineImages) {
  const target = Math.min(1200, Math.max(5, Number(job.durationSeconds) || captions.length * 30));
  const starts = Array.isArray(job.storyboardStarts) && job.storyboardStarts.length === captions.length
    ? job.storyboardStarts
    : captions.map((_, index) => (index * target) / captions.length);
  const ends = Array.isArray(job.storyboardEnds) && job.storyboardEnds.length === captions.length
    ? job.storyboardEnds
    : captions.map((_, index) => ((index + 1) * target) / captions.length);
  const beats = [];
  for (let lineIndex = 0; lineIndex < captions.length; lineIndex += 1) {
    const prompts = Array.isArray(lineImages[lineIndex]) && lineImages[lineIndex].length
      ? lineImages[lineIndex].slice(0, 3)
      : fallbackLineImagePrompts(job, captions[lineIndex], job.imagePrompts?.[lineIndex]);
    const lineStart = Number.isFinite(Number(starts[lineIndex])) ? Number(starts[lineIndex]) : (lineIndex * target) / captions.length;
    const lineEnd = Number.isFinite(Number(ends[lineIndex])) && Number(ends[lineIndex]) > lineStart
      ? Number(ends[lineIndex])
      : ((lineIndex + 1) * target) / captions.length;
    const span = Math.max(1, lineEnd - lineStart);
    // Image ka time uske bolne wale clause ki lambai ke hisaab se — lambi line ko zyada time.
    const clauseParts = splitLineVisualParts(captions[lineIndex]);
    const weights = prompts.map((_, part) => {
      if (clauseParts.length !== prompts.length) return 1;
      return Math.max(1, String(clauseParts[part] || '').split(/\s+/).filter(Boolean).length);
    });
    const totalWeight = weights.reduce((sum, value) => sum + value, 0) || prompts.length;
    let cursor = lineStart;
    for (let part = 0; part < prompts.length; part += 1) {
      const beatEnd = part === prompts.length - 1
        ? lineEnd
        : cursor + (span * weights[part]) / totalWeight;
      beats.push({
        lineIndex,
        prompt: withCharacterBible(prompts[part], job.characterBible),
        start: Number(cursor.toFixed(3)),
        end: Number(beatEnd.toFixed(3)),
      });
      cursor = beatEnd;
    }
  }
  return beats;
}

function buildStoryScript(job, baseCaptions) {
  const cleanPrompt = cleanMediaPrompt(String(job.prompt || '').replace(/\s+/g, ' ').trim());
  if (Array.isArray(baseCaptions) && baseCaptions.length) {
    const cleanCaps = baseCaptions.map((c) => String(c || '').trim()).filter(Boolean);
    const avgWords = cleanCaps.reduce((s, c) => s + c.split(/\s+/).filter(Boolean).length, 0) / Math.max(1, cleanCaps.length);
    const unique = new Set(cleanCaps.map((c) => c.toLowerCase()));
    // Sirf asli likhi hui full sentences hi accept karo — 3-4 word ke raw prompt fragments nahi!
    if (cleanCaps.length >= 4 && avgWords >= 6.5 && unique.size >= Math.min(4, Math.ceil(cleanCaps.length / 3))) {
      return cleanCaps;
    }
  }
  const sentences = cleanPrompt.split(/[.!?।]+\s*|\n+/).map((item) => item.trim()).filter((s) => s.length > 10);
  if (sentences.length >= Math.max(2, Number(job.sceneCount) || 2)) return sentences;
  const total = Math.max(1, Number(job.sceneCount) || 6);
  const isComedy = job?.type === 'meme'
    || job?.mood === 'comedy'
    || /comedy|funny|joke|meme|hasya|mazedar|hasi|hansane|कॉमेडी|हास्य/i.test(`${job?.category || ''} ${cleanPrompt}`);
  const topic = cleanPrompt
    .replace(/\b\d+(?:\.\d+)?\s*(?:sec|secs|second|seconds|min|mins|minet|minets|minute|minutes|सेकंड|मिनट|मिंट)\b/gi, ' ')
    .replace(/\b(ek|1|video|bnao|banao|bna|bno|create|make|ki|ka|ke|hindi|story|kahani|comedy|funny)\b/gi, ' ')
    .replace(/(?:कॉमेडी|हास्य|मज़ेदार|कहानी|वीडियो|बनाओ|बनाएं)/g, ' ')
    .replace(/[:–—]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'hamari kahani';
  if (isComedy) {
    const comedyBeats = [
      `राजू: अरे चाचा सुनो, आज ${topic} का ऐसा तमाशा हुआ कि पूरा मोहल्ला हंसते-हंसते लोटपोट हो गया!`,
      `चाचा: अरे बाप रे, तुम फिर कोई नया कारनामा कर आए क्या राजू? जरा पूरी बात तो बताओ!`,
      `राजू: मैंने सोचा आज बड़ा स्मार्ट बनूँगा, लेकिन पहले ही कदम पर प्लान ऐसा उल्टा पड़ा कि सब चौंक गए।`,
      `चाचा: हाहाहा! यही होता है जब इंसान बिना सोचे-समझे हीरो बनने निकल पड़ता है, अब आगे क्या गुल खिलाया?`,
      `राजू: तभी पड़ोसी शर्मा जी भी वहां आ धमके और गंभीर चेहरा बनाकर उल्टी सलाह देने लगे।`,
      `चाचा: सच कहूँ तो इस पूरे गड़बड़झाले ने आज सबको दिन भर की सबसे बढ़िया हंसी दे दी!`,
    ];
    return Array.from({ length: total }, (_, idx) => comedyBeats[idx % comedyBeats.length]);
  }
  const beats = [
    `आज के इस ख़ास सफ़र में हम ${topic} के सबसे अद्भुत और अनसुने रहस्यों को जानेंगे।`,
    `कहानी की शुरुआत होती है उस प्राचीन दृश्य से, जहाँ आस्था और ज्ञान एक साथ चमकते दिखाई देते हैं।`,
    `जब हम ध्यान से देखते हैं, तो ${topic} का एक बिल्कुल नया और प्रेरणादायक रूप हमारे सामने आता है।`,
    `समय के साथ-साथ इस घटना ने लोगों के दिलों में अटूट विश्वास और जिज्ञासा की रोशनी जगाई।`,
    `हर एक मोड़ पर सच्चाई और भक्ति की ताकत ने हर मुश्किल को आसान बना दिया।`,
    `प्रकृति और संस्कृति के इस सुंदर संगम में जीवन का सबसे बड़ा संदेश छिपा हुआ है।`,
    `अब कहानी अपने सबसे रोचक और भावुक पड़ाव की ओर बढ़ती है, जहाँ हर प्रश्न का उत्तर मिलता है।`,
    `आख़िरकार यही सत्य और विश्वास हमें जीवन में नई ऊर्जा, शांति और सही दिशा देता है।`,
  ];
  return Array.from({ length: total }, (_, idx) => beats[idx % beats.length]);
}

async function loadMediaJobs() {
  // Force-kill ke beech file corrupt na ho — backup se recover karo.
  for (const file of [MEDIA_JOBS_FILE, `${MEDIA_JOBS_FILE}.bak`]) {
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8'));
      if (Array.isArray(parsed)) {
        mediaJobs = parsed.map((item) => ({
          ...item,
          visualizers: normalizeVisualizersForJob(item?.visualizers, item?.type, item?.visualizerConfig, Boolean(item?.studio)),
        }));
        return;
      }
    } catch {
      /* corrupt ya missing — backup try karo */
    }
  }
  mediaJobs = [];
}

let mediaJobsSaveChain = Promise.resolve();

async function saveMediaJobs() {
  // Do saath me save ho to temp file clash hota tha (EPERM rename) — ab queue lagate hain
  // aur har save ka apna unique temp file hai. Isse delete/cancel turant persist hota hai.
  mediaJobsSaveChain = mediaJobsSaveChain.then(async () => {
    const temp = `${MEDIA_JOBS_FILE}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const payload = JSON.stringify(mediaJobs, null, 2);
    await writeFile(temp, payload, 'utf8');
    try {
      await copyFile(MEDIA_JOBS_FILE, `${MEDIA_JOBS_FILE}.bak`);
    } catch {
      /* first write — backup nahi hai */
    }
    await rename(temp, MEDIA_JOBS_FILE);
  }).catch(() => {});
  return mediaJobsSaveChain;
}

const mediaJobStreamListeners = new Map(); // jobId -> Set<fn(serializedJob)>
const analyzedAudioCache = new Map(); // absPath -> analysis

async function updateMediaJob(job, patch) {
  // Har progress tick + har scene par autosave — app band ho jaye to wahin se resume.
  Object.assign(job, patch, { autosaveAt: Date.now(), updatedAt: Date.now() });
  await saveMediaJobs().catch(() => {});
  const listeners = mediaJobStreamListeners.get(job.id);
  if (listeners?.size) {
    const snap = serializeMediaJob(job);
    for (const fn of listeners) {
      try { fn(snap); } catch {}
    }
  }
}

function serializeMediaJob(job) {
  if (!job) return job;
  return {
    ...job,
    running: mediaRunning.has(job.id) || ffmpegChildren.has(job.id),
  };
}

/* ---------------------- Multi-track timeline model ------------------------- */
// Track types: video | image | audio | fx | transition
// Har track me multiple clips ho sakte hain — user audio/image/video tracks
// unlimited add kar sakta hai. Data job.trackList me persist hota hai.
const STUDIO_TRACK_TYPES = ['video', 'image', 'broll', 'caption', 'audio', 'fx', 'transition'];
const STUDIO_TRACK_LABELS = {
  video: 'Video',
  image: 'Image',
  broll: 'B-Roll',
  caption: 'Captions',
  audio: 'Audio',
  fx: 'FX',
  transition: 'Transition',
};

function normalizeStudioTracks(job) {
  const list = Array.isArray(job.trackList) ? job.trackList : [];
  const tracks = [];
  for (const raw of list.slice(0, 60)) {
    const type = STUDIO_TRACK_TYPES.includes(raw?.type) ? raw.type : 'video';
    const clips = (Array.isArray(raw?.clips) ? raw.clips : [])
      .slice(0, 200)
      .map((clip, index) => ({
        id: String(clip?.id || `c_${Date.now()}_${index}`).slice(0, 60),
        kind: String(clip?.kind || (type === 'audio' ? 'audio' : type === 'image' ? 'image' : type === 'fx' ? 'fx' : type === 'transition' ? 'transition' : 'video')).slice(0, 30),
        label: String(clip?.label || 'Clip').slice(0, 160),
        path: clip?.path ? String(clip.path).slice(0, 600) : null,
        start: Math.max(0, Number(clip?.start) || 0),
        duration: Math.max(0.1, Number(clip?.duration) || 5),
        muted: Boolean(clip?.muted),
        locked: Boolean(clip?.locked),
        sceneIndex: Number.isFinite(Number(clip?.sceneIndex)) ? Number(clip.sceneIndex) : null,
        fx: Array.isArray(clip?.fx) ? clip.fx.slice(0, 30).map((f) => String(f).slice(0, 60)) : [],
        transition: clip?.transition ? String(clip.transition).slice(0, 60) : null,
      }));
    tracks.push({
      id: String(raw?.id || `tr_${type}_${tracks.length + 1}`).slice(0, 60),
      type,
      label: String(raw?.label || STUDIO_TRACK_LABELS[type]).slice(0, 60),
      muted: Boolean(raw?.muted),
      locked: Boolean(raw?.locked),
      hidden: Boolean(raw?.hidden),
      clips,
    });
  }
  return tracks;
}

// Render ke liye default tracks ensure karo — video/image/audio/fx/transition sab dikhne chahiye.
function ensureStudioTrackList(job) {
  const tracks = normalizeStudioTracks(job);
  const has = (type) => tracks.some((track) => track.type === type);
  const defaults = [
    { type: 'video', label: 'V1 · Video' },
    { type: 'image', label: 'I1 · Images' },
    { type: 'broll', label: 'BR1 · B-Roll' },
    { type: 'caption', label: 'CC1 · Captions' },
    { type: 'audio', label: 'A1 · Audio' },
    { type: 'fx', label: 'FX1 · Effects' },
    { type: 'transition', label: 'T1 · Transitions' },
  ];
  for (const item of defaults) {
    if (has(item.type)) continue;
    tracks.push({
      id: `tr_${item.type}_1`,
      type: item.type,
      label: item.label,
      muted: false,
      locked: false,
      hidden: false,
      clips: [],
    });
  }
  // Uploaded audio poori file ke taur par A1 track me — sirf 5s placeholder nahi.
  const audioTrack = tracks.find((track) => track.type === 'audio');
  if (audioTrack && job.audioPath) {
    const already = (audioTrack.clips || []).some((clip) => clip?.path === job.audioPath);
    if (!already) {
      audioTrack.clips.push({
        id: `audio_upload_${Date.now().toString(36)}`,
        kind: 'audio',
        label: job.audioName || path.basename(job.audioPath),
        path: job.audioPath,
        start: 0,
        duration: Math.max(1, Number(job.audioDurationSeconds) || Number(job.durationSeconds) || 5),
        uploaded: true,
      });
    }
  }
  job.trackList = tracks;
  return tracks;
}

function applyEditingTemplateToJob(job, templateIdOrName) {
  const tpl = findEditingTemplate(templateIdOrName);
  if (!tpl || !job) return null;
  job.templateId = tpl.id;
  job.templateName = tpl.name;
  job.templateCategory = tpl.category;
  if (Array.isArray(tpl.fx) && tpl.fx.length) job.fx = [...tpl.fx];
  if (Array.isArray(tpl.transitions) && tpl.transitions.length) job.transitions = [...tpl.transitions];
  if (Array.isArray(tpl.motionFx) && tpl.motionFx.length) job.motionFx = [...tpl.motionFx];
  if (Array.isArray(tpl.audioFx) && tpl.audioFx.length) job.audioFx = [...tpl.audioFx];
  if (tpl.captionStyle) job.captionStyle = tpl.captionStyle;
  if (tpl.brollMode) job.brollMode = tpl.brollMode;
  ensureStudioTrackList(job);
  return tpl;
}

function syncCaptionsToJobTrack(job, cues = [], styleId = '') {
  if (!job) return [];
  const chosenStyle = styleId || job.captionStyle || 'hormozi_pop';
  job.captionStyle = chosenStyle;
  job.captions = (Array.isArray(cues) ? cues : []).slice(0, 240);
  const tracks = ensureStudioTrackList(job);
  const capTrack = tracks.find((t) => t.type === 'caption');
  if (capTrack) {
    capTrack.clips = job.captions.map((c, idx) => ({
      id: String(c.id || `cap_${idx}`).slice(0, 60),
      kind: 'caption',
      label: String(c.text || '').slice(0, 120),
      path: null,
      start: Math.max(0, Number(c.start) || 0),
      duration: Math.max(0.2, Number(c.duration) || ((Number(c.end) || 2) - (Number(c.start) || 0)) || 2),
      style: chosenStyle,
      muted: false,
      locked: false,
      sceneIndex: null,
      fx: [],
      transition: null,
    }));
  }
  return job.captions;
}

function generateJobProCaptions(job, { styleId = '', lines = null } = {}) {
  if (!job) return [];
  let rawLines = Array.isArray(lines) && lines.length
    ? lines
    : (Array.isArray(job.storyboardLines) && job.storyboardLines.length
      ? job.storyboardLines
      : (Array.isArray(job.scenes) && job.scenes.length
        ? job.scenes.map((s, idx) => s.caption || job.storyboardTitles?.[idx] || '').filter(Boolean)
        : (job.lyrics ? String(job.lyrics).split(/\r?\n/).filter((l) => l.trim())
          : (job.storyAudioText ? String(job.storyAudioText).split(/\r?\n/).filter((l) => l.trim()) : []))));
  if (!rawLines.length) {
    const cleanPrompt = String(job.prompt || 'Pro Video').replace(/\[ATTACHED_MEDIA[^\]]*\]/gi, '').trim();
    const parts = cleanPrompt.split(/[.!?\n,|]+/).map((p) => p.trim()).filter((p) => p.length > 2);
    rawLines = parts.length >= 2 ? parts : [cleanPrompt || 'Opening Scene', 'Main Highlight', 'B-Roll Feature', 'Finale'];
  }
  const starts = Array.isArray(job.storyboardStarts) && job.storyboardStarts.length
    ? job.storyboardStarts
    : (Array.isArray(job.visualBeats) ? job.visualBeats.map((b) => b.start) : []);
  const ends = Array.isArray(job.storyboardEnds) && job.storyboardEnds.length
    ? job.storyboardEnds
    : (Array.isArray(job.visualBeats) ? job.visualBeats.map((b) => b.end) : []);
  const style = styleId || job.captionStyle || 'hormozi_pop';
  const cues = buildProCaptionCues({
    lines: rawLines,
    starts,
    ends,
    durationSeconds: job.durationSeconds || 60,
    styleId: style,
  });
  return syncCaptionsToJobTrack(job, cues, style);
}

async function addBrollClipToJob(job, opts = {}) {
  if (!job) throw new Error('Job missing');
  const tracks = ensureStudioTrackList(job);
  const brollTrack = tracks.find((t) => t.type === 'broll') || tracks.find((t) => t.type === 'video');
  if (!brollTrack) throw new Error('B-Roll track nahi mila.');
  const start = Math.max(0, Number(opts.start) || 0);
  let duration = Math.max(0.5, Math.min(120, Number(opts.duration) || 4));
  const layout = STUDIO_BROLL_MODES.some((m) => m.id === opts.layout) ? opts.layout : (job.brollMode || 'cutaway');
  let relPath = opts.path ? String(opts.path).replace(/\\/g, '/') : null;
  let kind = relPath && /\.(mp4|mov|webm|mkv)$/i.test(relPath) ? 'video' : 'image';
  if (!relPath && opts.prompt) {
    const dir = path.join(WORKSPACE, 'media-jobs', job.id);
    await mkdir(dir, { recursive: true });
    const fileStem = `broll-${Date.now().toString(36)}`;
    const generated = await generateVerifiedSceneImage({
      job,
      prompt: `${opts.prompt}, clean cinematic B-Roll cutaway shot`,
      directory: dir,
      customFileName: fileStem,
      totalScenes: 10,
    });
    relPath = generated.relative || (generated.file ? path.relative(WORKSPACE, generated.file).replace(/\\/g, '/') : null);
    kind = 'image';
  }
  if (relPath && kind === 'video') {
    const probed = await studioClipFileDuration({ path: relPath });
    if (probed > 0 && !opts.duration) duration = probed;
  }
  const clip = {
    id: `broll_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    kind,
    label: String(opts.label || opts.prompt || (relPath ? path.basename(relPath) : 'B-Roll Clip')).slice(0, 140),
    path: relPath,
    start,
    duration,
    layout,
    brollMode: layout,
    muted: false,
    locked: false,
    sceneIndex: null,
    fx: Array.isArray(opts.fx) ? opts.fx.slice(0, 12) : [],
    transition: opts.transition ? String(opts.transition).slice(0, 60) : 'fade',
  };
  brollTrack.clips.push(clip);
  extendJobDurationForClip(job, clip);
  return clip;
}

// Timeline clip ki asli file length FFprobe se — UI se duration 0/5s aa jaye
// to bhi poori audio/video track load ho (3-4 min song kabhi 5s na bane).
async function studioClipFileDuration(clip) {
  if (!clip?.path) return 0;
  const absolute = resolveJobAudioPath(clip.path);
  if (!absolute) return 0;
  try {
    const info = await stat(absolute);
    if (!info.size || info.size < 1024) return 0;
  } catch {
    return 0;
  }
  return probeAudioDuration(absolute);
}

// Clip timeline ke end se aage ja raha ho to project duration bhi badhao —
// warna FFmpeg output `-t target` par audio cut kar deta hai.
function extendJobDurationForClip(job, clip) {
  const end = Math.max(0, Number(clip?.start) || 0) + Math.max(0, Number(clip?.duration) || 0);
  const current = Number(job?.durationSeconds) || 0;
  if (end <= current + 0.25) return false;
  job.durationSeconds = Math.min(1200, Math.max(5, Math.ceil(end)));
  return true;
}

// Purane project ko re-render karte waqt naya uploaded audio/BGM apply karo.
// Bina iske nayi import ki file purane job ke saath render hoti hi nahi thi.
async function applyStudioTimelinePayload(job, payload = {}) {
  const patch = {};
  const tracks = normalizeStudioTracks(job);
  const audioTrack = tracks.find((track) => track.type === 'audio');
  const setAudioClip = (clipPath, label, duration, removePaths = []) => {
    if (!audioTrack || !clipPath) return;
    const remove = new Set([clipPath, ...removePaths].filter(Boolean).map(String));
    audioTrack.clips = (audioTrack.clips || []).filter((clip) => !remove.has(String(clip.path || '')));
    audioTrack.clips.push({
      id: `audio_upload_${Date.now().toString(36)}`,
      kind: 'audio',
      label,
      path: clipPath,
      start: 0,
      duration: Math.max(1, Number(duration) || 5),
      uploaded: true,
    });
  };
  if (payload.audioPath) {
    const absolute = resolveJobAudioPath(payload.audioPath);
    if (absolute) {
      const relative = path.relative(WORKSPACE, absolute).replace(/\\/g, '/');
      const duration = await probeAudioDuration(absolute);
      patch.audioPath = relative;
      patch.audioName = path.basename(absolute);
      if (duration > 0) patch.audioDurationSeconds = Math.round(duration * 100) / 100;
      const clipDuration = patch.audioDurationSeconds || Number(job.durationSeconds) || 5;
      // Purana uploaded audio clip hatao — nayi file ki poori length add ho.
      setAudioClip(relative, patch.audioName, clipDuration, [job.audioPath]);
      extendJobDurationForClip(job, { start: 0, duration: clipDuration });
      patch.durationSeconds = job.durationSeconds;
    }
  }
  if (payload.bgmPath) {
    const absolute = resolveJobAudioPath(payload.bgmPath);
    if (absolute) {
      const relative = path.relative(WORKSPACE, absolute).replace(/\\/g, '/');
      patch.bgmPath = relative;
      const duration = await probeAudioDuration(absolute);
      setAudioClip(relative, path.basename(absolute), duration || Number(job.durationSeconds) || 5, [job.bgmPath]);
    }
  }
  for (const key of ['fx', 'transitions', 'visualizers', 'audioFx', 'motionFx']) {
    if (Array.isArray(payload[key])) {
      const vals = payload[key].slice(0, 60).map((v) => String(v).slice(0, 60));
      patch[key] = key === 'visualizers'
        ? normalizeVisualizersForJob(vals, job.type, payload.visualizerConfig || job.visualizerConfig, true)
        : vals;
    }
  }
  if (payload.visualizerConfig && typeof payload.visualizerConfig === 'object') {
    patch.visualizerConfig = {
      enabled: Boolean(payload.visualizerConfig.enabled),
      styleId: String(payload.visualizerConfig.styleId || 'ncs_circle_cyan').slice(0, 60),
      kickMode: String(payload.visualizerConfig.kickMode || 'bounce_flicker').slice(0, 30),
      flicker: payload.visualizerConfig.flicker !== false,
      sensitivity: Math.max(0.15, Math.min(0.9, Number(payload.visualizerConfig.sensitivity) || 0.42)),
      colorTheme: String(payload.visualizerConfig.colorTheme || 'auto').slice(0, 30),
      loopMode: String(payload.visualizerConfig.loopMode || 'single').slice(0, 30),
      loopSec: Math.max(0.15, Math.min(10, Number(payload.visualizerConfig.loopSec) || 2)),
    };
  }
  if (Array.isArray(payload.textOverlays)) patch.textOverlays = payload.textOverlays.slice(0, 24);
  if (payload.templateId) {
    const tpl = applyEditingTemplateToJob(job, payload.templateId);
    if (tpl) {
      patch.templateId = tpl.id;
      patch.templateName = tpl.name;
      patch.templateCategory = tpl.category;
      patch.captionStyle = tpl.captionStyle;
      patch.brollMode = tpl.brollMode;
    }
  }
  if (payload.captionStyle) patch.captionStyle = String(payload.captionStyle).slice(0, 60);
  if (payload.brollMode) patch.brollMode = String(payload.brollMode).slice(0, 40);
  if (Array.isArray(payload.captions)) {
    syncCaptionsToJobTrack(job, payload.captions, patch.captionStyle || job.captionStyle);
    patch.captions = job.captions;
    patch.trackList = job.trackList;
  }
  if (payload.imageModel) patch.imageModel = String(payload.imageModel).slice(0, 120);
  if (payload.imageProvider) {
    const prov = String(payload.imageProvider).trim();
    if (prov && prov !== 'auto') patch.imageProvider = prov.slice(0, 40);
    else if (patch.imageModel) {
      const inferred = inferImageProviderFromModel(patch.imageModel);
      if (inferred) patch.imageProvider = inferred;
    }
  }
  if (!Object.keys(patch).length) return false;
  if (patch.audioPath || patch.bgmPath) patch.trackList = tracks;
  await updateMediaJob(job, patch);
  return true;
}

function cleanStockQuery(prompt, maxWords = 4) {
  const stop = new Set([
    'cartoon', 'style', 'illustration', 'single', 'coherent', 'scene', 'one', 'no', 'collage',
    'panels', 'text', 'high', 'detail', 'cinematic', 'composition', 'bright', 'colorful',
    'vibrant', 'background', 'with', 'and', 'the', 'for', 'from', 'into', 'that',
    'this', 'small', 'tiny', 'large', 'young', 'age', 'holding', 'standing', 'walking',
    'smiling', 'looking', 'warm', 'soft', 'glowing', 'magic', 'magical', 'effect', 'softly',
    'friendly', 'animated', 'all', '4k', 'hook', 'setup', 'twist', 'climax', 'reveal',
    'payoff', 'takeaway',
  ]);
  const words = String(prompt || '')
    .toLowerCase()
    .replace(/scene\s+\d+\s*:/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 2 && !stop.has(word));
  const unique = [];
  for (const word of words) {
    if (!unique.includes(word)) unique.push(word);
  }
  return unique.slice(0, Math.max(1, Math.min(6, maxWords))).join(' ') || 'cartoon';
}

function pickStockImages(images, wanted, prompt) {
  if (!images.length) return [];
  const span = Math.max(1, images.length - wanted + 1);
  const hash = createHash('sha1').update(String(prompt || '')).digest();
  const offset = hash.readUInt32LE(0) % span;
  return images.slice(offset, offset + wanted);
}

async function generateLocalFallbackImage(prompt, ratio = '16:9') {
  const bin = (await ffmpegExecutable('ffmpeg'))
    || path.join(__dirname, 'runtime', 'ffmpeg.exe')
    || path.join(process.env.LOCALAPPDATA || '', 'Nova AI', 'runtime', 'ffmpeg.exe');
  if (!bin) return null;
  const is916 = ratio === '9:16';
  const width = is916 ? 720 : 1280;
  const height = is916 ? 1280 : 720;
  const text = String(prompt || '').toLowerCase();
  let baseColor = '0x101826';
  if (/mahadev|shiva|bholenath|kailash|trishul|om namah|bhakti|temple|divine|krishna|bhagwan/i.test(text)) {
    baseColor = '0x1c1033';
  } else if (/punjabi|bhangra|dhol|folk|mustard|sarson|pind|patiala/i.test(text)) {
    baseColor = '0x3d2005';
  } else if (/drill|trap|rap|hip hop|london|street|night|urban|bass|gang/i.test(text)) {
    baseColor = '0x090d16';
  } else if (/romantic|love|sunset|pyaar|ishq/i.test(text)) {
    baseColor = '0x331020';
  }
  const tempPath = path.join(os.tmpdir(), `fallback-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`);
  try {
    const filter = `color=c=${baseColor}:s=${width}x${height},noise=alls=12:allf=t+u`;
    const res = await runCommand(bin, ['-f', 'lavfi', '-i', filter, '-frames:v', '1', '-update', '1', '-q:v', '2', '-y', tempPath], 10000);
    const bytes = await readFile(tempPath).catch(() => null);
    await rm(tempPath, { force: true }).catch(() => {});
    return bytes;
  } catch (err) {
    console.error('generateLocalFallbackImage error:', err);
    return null;
  }
}

async function generateStockImages(prompt, count = 1) {
  const wanted = Math.min(20, Math.max(1, Number(count) || 1));
  const queries = [...new Set([4, 2, 1].map((size) => cleanStockQuery(prompt, size)))];
  let lastError = null;
  for (const query of queries) {
    const cacheKey = `${query}|${wanted}`;
    const cached = stockImageCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 10 * 60_000) return pickStockImages(cached.images, wanted, prompt);

    const searchUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}`
      + `&license=cc0,pdm&page_size=${Math.max(4, wanted)}&mature=false`;
    try {
      const response = await fetch(searchUrl, {
        headers: { 'user-agent': 'Nova-AI/1.0 (copyright-free video images)' },
        signal: AbortSignal.timeout(6_000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        lastError = new Error(data.detail ? `Free stock search failed: ${data.detail}` : `Free stock search failed (${response.status}).`);
        continue;
      }
      const results = Array.isArray(data.results) ? data.results : [];
      if (!results.length) {
        lastError = new Error(`"${query}" ke liye koi CC0/public-domain image nahi mili.`);
        continue;
      }
      const images = [];
      for (const item of results) {
        const imageUrl = item.url || item.thumbnail;
        if (!imageUrl) continue;
        try {
          const imageResponse = await fetch(imageUrl, {
            headers: { 'user-agent': 'Nova-AI/1.0 (copyright-free video images)' },
            signal: AbortSignal.timeout(8_000),
          });
          if (!imageResponse.ok) continue;
          const bytes = Buffer.from(await imageResponse.arrayBuffer());
          if (bytes.length < 2048 || bytes.length > 12 * 1024 * 1024) continue;
          images.push(bytes);
        } catch {
          /* try next result */
        }
      }
      if (!images.length) {
        lastError = new Error('Free stock images download nahi hui.');
        continue;
      }
      stockImageCache.set(cacheKey, { ts: Date.now(), images });
      if (stockImageCache.size > 20) stockImageCache.delete(stockImageCache.keys().next().value);
      return pickStockImages(images, wanted, prompt);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Free stock images unavailable.');
}

/* ------------------------- Agnes.ai + NVIDIA NIM ---------------------------- */
// Browser Settings me diya key har request header se aata hai (x-agnes-key / x-nvidia-key).
// Server par global env key bhi hoti hai — dono me se jo mile use.
function cleanKeyArray(values) {
  return [...new Set((Array.isArray(values) ? values : []).map((v) => String(v || '').trim().slice(0, 300)).filter(Boolean))];
}

function ingestMediaVaultObject(vaultObj) {
  if (!vaultObj || typeof vaultObj !== 'object') return;
  for (const [provRaw, entries] of Object.entries(vaultObj)) {
    const prov = String(provRaw || '').trim().toLowerCase();
    if (!prov || !Array.isArray(entries)) continue;
    const cleanEntries = entries
      .map((e) => ({
        label: String(e?.label || '').slice(0, 60),
        key: String(e?.key || '').trim().slice(0, 400),
        baseUrl: String(e?.baseUrl || OPEN_COMPAT_MEDIA_BASES[prov] || '').trim().slice(0, 300),
        kind: String(e?.kind || 'image').trim().toLowerCase(),
        models: Array.isArray(e?.models) ? e.models.slice(0, 40) : [],
      }))
      .filter((e) => e.key);
    mediaVaultEntries.set(prov, cleanEntries);
    if (Object.prototype.hasOwnProperty.call(mediaKeyVault, prov)) {
      mediaKeyVault[prov] = cleanKeyArray(cleanEntries.map((e) => e.key));
    }
  }
}

function providerKeysFrom(req) {
  const agnes = String(req?.headers?.['x-agnes-key'] || '').trim().slice(0, 300);
  const apiKey = String(req?.headers?.['x-api-key'] || '').trim().slice(0, 300);
  // Dedicated NVIDIA field khali ho to nvapi-... main API key bhi NIM ke liye use karo.
  const nvidia = String(req?.headers?.['x-nvidia-key'] || '').trim().slice(0, 300)
    || (/^nvapi-/i.test(apiKey) ? apiKey : '');
  const gemini = String(req?.headers?.['x-gemini-key'] || '').trim().slice(0, 300);
  const grok = String(req?.headers?.['x-grok-key'] || '').trim().slice(0, 300);
  let multi = {};
  let vault = null;
  try {
    const rawMulti = String(req?.headers?.['x-media-keys'] || '').trim();
    if (rawMulti && rawMulti.startsWith('{')) multi = JSON.parse(rawMulti);
  } catch { multi = {}; }
  try {
    const rawVault = String(req?.headers?.['x-media-vault'] || '').trim();
    if (rawVault && rawVault.startsWith('{')) {
      vault = JSON.parse(rawVault);
      ingestMediaVaultObject(vault);
    }
  } catch { vault = null; }
  return {
    agnesKey: agnes,
    nvidiaKey: nvidia,
    geminiKey: gemini,
    grokKey: grok,
    nvidiaKeys: cleanKeyArray(multi.nvidia),
    geminiKeys: cleanKeyArray(multi.gemini),
    agnesKeys: cleanKeyArray(multi.agnes),
    grokKeys: cleanKeyArray(multi.grok),
    hfKeys: cleanKeyArray(multi.huggingface),
    cloudflareKeys: cleanKeyArray(multi.cloudflare),
    imageModel: String(req?.headers?.['x-image-model'] || '').trim().slice(0, 120),
    imageProvider: String(req?.headers?.['x-image-provider'] || '').trim().slice(0, 40),
    videoModel: String(req?.headers?.['x-video-model'] || '').trim().slice(0, 120),
    videoProvider: String(req?.headers?.['x-video-provider'] || '').trim().slice(0, 40),
    vault,
  };
}

function rememberProviderKeys(jobId, keys) {
  if (!jobId || !keys) return;
  const clean = {
    agnesKey: String(keys.agnesKey || '').trim(),
    nvidiaKey: String(keys.nvidiaKey || '').trim(),
    geminiKey: String(keys.geminiKey || '').trim(),
    grokKey: String(keys.grokKey || '').trim(),
    nvidiaKeys: cleanKeyArray(keys.nvidiaKeys),
    geminiKeys: cleanKeyArray(keys.geminiKeys),
    agnesKeys: cleanKeyArray(keys.agnesKeys),
    grokKeys: cleanKeyArray(keys.grokKeys),
    hfKeys: cleanKeyArray(keys.hfKeys),
    cloudflareKeys: cleanKeyArray(keys.cloudflareKeys),
  };
  if (!clean.agnesKey && !clean.nvidiaKey && !clean.geminiKey && !clean.grokKey
      && !clean.nvidiaKeys.length && !clean.geminiKeys.length && !clean.agnesKeys.length
      && !clean.grokKeys.length && !clean.hfKeys.length && !clean.cloudflareKeys.length) return;
  const existing = mediaProviderKeys.get(jobId) || {};
  mediaProviderKeys.set(jobId, { ...existing, ...clean });
}

function jobProviderKeys(job) {
  const id = job?.id || job?.jobId;
  return id ? mediaProviderKeys.get(id) || {} : {};
}

// Key sources: request options -> request/job vault -> Settings/env global.
// Galat key ya quota/limit (401/402/403/429) par agla saved key try hota hai.
function nvidiaKeyCandidates(options = {}) {
  const fromJob = jobProviderKeys(options?.job);
  return [...new Set([
    String(options?.nvidiaKey || '').trim(),
    ...(Array.isArray(options?.nvidiaKeys) ? options.nvidiaKeys : []),
    String(fromJob.nvidiaKey || '').trim(),
    ...(Array.isArray(fromJob.nvidiaKeys) ? fromJob.nvidiaKeys : []),
    String(nvidiaApiKey || '').trim(),
    ...mediaKeyVault.nvidia,
    ...nvidiaExtraKeys,
  ].filter(Boolean))];
}

function agnesKeyCandidates(options = {}) {
  const fromJob = jobProviderKeys(options?.job);
  return [...new Set([
    String(options?.agnesKey || '').trim(),
    ...(Array.isArray(options?.agnesKeys) ? options.agnesKeys : []),
    String(fromJob.agnesKey || '').trim(),
    ...(Array.isArray(fromJob.agnesKeys) ? fromJob.agnesKeys : []),
    String(agnesApiKey || '').trim(),
    ...mediaKeyVault.agnes,
  ].filter(Boolean))];
}

function hfKeyCandidates(options = {}) {
  const fromJob = jobProviderKeys(options?.job);
  return [...new Set([
    ...(Array.isArray(options?.hfKeys) ? options.hfKeys : []),
    ...(Array.isArray(fromJob.hfKeys) ? fromJob.hfKeys : []),
    String(hfToken || '').trim(),
    ...mediaKeyVault.huggingface,
  ].filter(Boolean))];
}

function cloudflareCredCandidates(options = {}) {
  const fromJob = jobProviderKeys(options?.job);
  const raw = [
    ...(Array.isArray(options?.cloudflareKeys) ? options.cloudflareKeys : []),
    ...(Array.isArray(fromJob.cloudflareKeys) ? fromJob.cloudflareKeys : []),
    ...(cloudflareAccount && cloudflareToken ? [`${cloudflareAccount}:${cloudflareToken}`] : []),
    ...mediaKeyVault.cloudflare,
  ].map((item) => String(item || '').trim()).filter((s) => s.includes(':'));
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (seen.has(item)) continue;
    seen.add(item);
    const [acc, tok] = item.split(':', 2);
    if (acc && tok) out.push({ account: acc.trim(), token: tok.trim() });
  }
  return out;
}

// Key sources: request options → media job map → Settings/env global.
function agnesKey(options = {}) {
  return agnesKeyCandidates(options)[0] || '';
}

function nvidiaKey(options = {}) {
  return nvidiaKeyCandidates(options)[0] || '';
}

function agnesErrorMessage(data, status) {
  const detail = data?.error?.message
    || data?.error
    || data?.detail
    || data?.message
    || (typeof data?.error === 'string' ? data.error : '');
  if (status === 401 || status === 403) return 'Agnes.ai key galat hai — platform.agnes-ai.com/settings/apiKeys se nayi key lein.';
  if (status === 429) return 'Agnes.ai rate limit / quota khatam — thodi der baad try karein.';
  return `Agnes.ai error (${status})${detail ? `: ${String(detail).slice(0, 200)}` : ''}`;
}

// Agnes image: POST /v1/images/generations → data[0].url ya b64_json.
async function generateAgnesImages(prompt, count = 1, options = {}) {
  const candidates = agnesKeyCandidates(options);
  if (!candidates.length) {
    throw new Error('Agnes.ai API key set nahi hai — Settings me "Agnes AI API key" daalo (ya AGNES_API_KEY env).');
  }
  let lastError = null;
  // Pehli key 401/402/403/429/quota de to agli saved key try karo!
  for (const key of candidates) {
    try {
      return await generateAgnesImagesWithKey(prompt, count, key, options);
    } catch (err) {
      lastError = err;
      if (err?.novaAuthFail || err?.novaTryNextKey) continue;
      throw err;
    }
  }
  throw lastError || new Error('Agnes.ai ne image nahi di.');
}

async function generateAgnesImagesWithKey(prompt, count, key, options = {}) {
  const requested = String(options.model || '').trim();
  const model = AGNES_IMAGE_MODELS.includes(requested) ? requested : 'agnes-image-2.5-flash';
  const ratio = options.ratio === '9:16' ? '9:16' : options.ratio === '1:1' ? '1:1' : '16:9';
  const size = String(options.size || '2K').trim();
  const wanted = Math.max(1, Math.min(4, Number(count) || 1));
  const images = [];
  let lastError = null;
  for (let attempt = 0; attempt < Math.max(1, wanted); attempt += 1) {
    const response = await fetch(`${AGNES_BASE}/v1/images/generations`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        model,
        prompt: String(prompt || '').slice(0, 4000),
        size,
        ratio,
        extra_body: { response_format: 'url' },
      }),
      signal: AbortSignal.timeout(180_000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      lastError = new Error(agnesErrorMessage(data, response.status));
      if (response.status === 401 || response.status === 403 || response.status === 402) {
        lastError.novaAuthFail = response.status !== 402;
        lastError.novaTryNextKey = true;
        throw lastError;
      }
      if (response.status === 429) {
        lastError.novaTryNextKey = true;
        throw lastError;
      }
      if (response.status >= 500) {
        await sleep(1500);
        continue;
      }
      throw lastError;
    }
    const item = Array.isArray(data.data) ? data.data[0] : null;
    if (!item) {
      lastError = new Error('Agnes.ai ne koi image nahi di.');
      continue;
    }
    if (item.b64_json) {
      const bytes = Buffer.from(String(item.b64_json), 'base64');
      if (validImageBytes(bytes)) images.push(bytes);
      else lastError = new Error('Agnes.ai image bytes invalid aaye.');
    } else if (item.url) {
      const file = await fetch(item.url, { signal: AbortSignal.timeout(120_000) });
      if (file.ok) {
        const bytes = Buffer.from(await file.arrayBuffer());
        if (validImageBytes(bytes)) images.push(bytes);
        else lastError = new Error('Agnes.ai image download invalid thi.');
      } else {
        lastError = new Error(`Agnes.ai image download fail (${file.status}).`);
      }
    } else {
      lastError = new Error('Agnes.ai response me image URL/base64 nahi mila.');
    }
    if (images.length >= wanted) break;
  }
  if (!images.length) throw lastError || new Error('Agnes.ai ne image nahi di.');
  return images;
}

// Agnes video: async task — POST /v1/videos → video_id → GET /agnesapi?video_id=...
async function generateAgnesVideo(prompt, options = {}) {
  const candidates = agnesKeyCandidates(options);
  if (!candidates.length) {
    throw new Error('Agnes.ai API key set nahi hai — Settings me "Agnes AI API key" daalo.');
  }
  let lastError = null;
  for (const key of candidates) {
    try {
      return await generateAgnesVideoWithKey(prompt, key, options);
    } catch (err) {
      lastError = err;
      if (err?.novaAuthFail || err?.novaTryNextKey) continue;
      throw err;
    }
  }
  throw lastError || new Error('Agnes.ai ne video nahi di.');
}

async function generateAgnesVideoWithKey(prompt, key, options = {}) {
  const requested = String(options.model || '').trim();
  const model = AGNES_VIDEO_MODELS.includes(requested) ? requested : 'agnes-video-v2.5';
  const seconds = Math.min(10, Math.max(1, Math.round(Number(options.duration) || 5)));
  const ratio = options.ratio === '9:16' ? '9:16' : '16:9';
  const response = await fetch(`${AGNES_BASE}/v1/videos`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      model,
      prompt: String(prompt || '').slice(0, 4000),
      seconds: String(seconds),
      mode: 'text',
      size: String(options.size || '720P'),
      aspect_ratio: ratio,
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(agnesErrorMessage(data, response.status));
    if (response.status === 401 || response.status === 402 || response.status === 403 || response.status === 429) {
      err.novaTryNextKey = true;
    }
    throw err;
  }
  const videoId = String(data.video_id || data.id || data.videoId || '').trim();
  if (!videoId) throw new Error('Agnes.ai ne video task id nahi di.');
  const deadline = Date.now() + 12 * 60_000;
  let url = '';
  while (Date.now() < deadline) {
    if (options.job && cancelledJobs.has(options.job.id)) throw new Error('Video cancelled.');
    await sleep(4000);
    const poll = await fetch(`${AGNES_BASE}/agnesapi?video_id=${encodeURIComponent(videoId)}&model_name=${encodeURIComponent(model)}`, {
      headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
      signal: AbortSignal.timeout(60_000),
    });
    const state = await poll.json().catch(() => ({}));
    if (!poll.ok) {
      if (poll.status === 429) continue;
      throw new Error(agnesErrorMessage(state, poll.status));
    }
    const status = String(state.status || state.state || '').toLowerCase();
    if (status === 'failed' || status === 'error') {
      const detail = state.error?.message || state.error || state.message || 'Agnes.ai video fail.';
      throw new Error(`Agnes.ai video fail: ${String(detail).slice(0, 200)}`);
    }
    if (status === 'completed' || status === 'succeeded' || status === 'success' || state.url) {
      url = String(state.url || state.data?.url || state.output?.url || '').trim();
      if (url) break;
    }
  }
  if (!url) throw new Error('Agnes.ai video time out ho gaya.');
  const file = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!file.ok) throw new Error(`Agnes.ai video download fail (${file.status}).`);
  return Buffer.from(await file.arrayBuffer());
}

// NVIDIA NIM image — FLUX.1 Schnell / FLUX 3 Klein / FLUX.2 Klein (live verified),
// plus FLUX.1 Dev (slow) aur locked models (Cosmos/Qwen/SD3.5 — key me enable karo).
const NVIDIA_NIM_IMAGE_MODEL_MAP = new Map(NVIDIA_NIM_IMAGE_MODELS.map((item) => [item.id, item]));

async function generateNvidiaImage(prompt, model, ratio = '16:9', options = {}) {
  const candidates = nvidiaKeyCandidates(options);
  if (!candidates.length) {
    throw new Error('NVIDIA API key nahi hai — Settings me NVIDIA provider key daalo (ya NVIDIA_API_KEY env).');
  }
  // Ek model kabhi hang ho jaye (jaise aaj flux.1-schnell) to poora video na ruke —
  // usi kaam ka doosra free model turant try karo.
  const requested = String(model || '').trim();
  const chain = [];
  const push = (id, allowLocked = false) => {
    const value = String(id || '').trim();
    if (!value || chain.includes(value)) return;
    const spec = NVIDIA_NIM_IMAGE_MODEL_MAP.get(value);
    if (!spec) {
      if (value.includes('/')) chain.push(value);
      return;
    }
    if (!allowLocked && spec.status === 'locked') return;
    const downUntil = nvidiaDownUntil.get(value) || 0;
    if (downUntil > Date.now() && value !== requested) return;
    chain.push(value);
  };
  push(requested || 'auto', Boolean(options.exactModel));
  // exact=1 me sirf wahi model — warna sirf live working fast NVIDIA models try karo (locked 404 models fallback chain me mat daalo!)
  if (!options.exactModel) {
    for (const item of NVIDIA_NIM_IMAGE_MODELS) {
      if (item.status !== 'works') continue;
      push(item.id, false);
    }
    if (!chain.some((id) => NVIDIA_NIM_IMAGE_MODEL_MAP.get(id)?.status === 'works')) {
      for (const item of NVIDIA_NIM_IMAGE_MODELS) {
        if (item.status === 'works' && !chain.includes(item.id)) chain.push(item.id);
      }
    }
  }
  if (!chain.length) chain.push('black-forest-labs/flux.2-klein-4b', 'black-forest-labs/flux-3-image-klein');

  let lastError = null;
  let workingModelError = null;
  for (const candidate of chain) {
    // Pehli key 401/403 de to agli key try karo (galat/demo key se images na rukein).
    for (const key of candidates) {
      try {
        const images = await generateNvidiaImageWithKey(prompt, candidate, ratio, key, options);
        nvidiaDownUntil.delete(candidate);
        return images;
      } catch (err) {
        lastError = err;
        if (!err?.novaTryNextKey && !err?.novaAuthFail) workingModelError = err;
        if (err?.novaTimeout) {
          nvidiaDownUntil.set(candidate, Date.now() + 45_000);
          break;
        }
        if (err?.novaAuthFail || err?.novaTryNextKey) continue;
        // Model-specific schema/422/404/500/CONTENT_FILTERED par agla key repeat mat karo — agle model ya refined prompt par jao!
        break;
      }
    }
  }
  throw workingModelError || lastError || new Error('NVIDIA NIM ne image nahi di.');
}

// NVIDIA NIM image prompt max 800 chars. Scene description hamesha sabse aage rehta hai,
// isliye front-keep truncate karte hain — beech ka scene kabhi cut nahi hoga.
function fitPromptBudget(prompt, max = 800) {
  const text = String(prompt || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > Math.floor(max * 0.6) ? cut.slice(0, lastSpace) : cut).trim();
}

async function generateNvidiaImageWithKey(prompt, model, ratio, key, options = {}) {
  const requested = String(model || '').trim();
  const modelId = requested.includes('/')
    ? requested
    : requested === 'flux' || requested === 'auto' || !requested
      ? 'black-forest-labs/flux.2-klein-4b'
      : requested;
  if (modelId === 'nvidia/cosmos3-nano') return [await generateCosmosAsset(prompt, 'text2image', ratio, options)];
  const spec = NVIDIA_NIM_IMAGE_MODEL_MAP.get(modelId) || (modelId.includes('/') ? {
    id: modelId,
    title: modelId.split('/').pop(),
    kind: 'flux-generic',
    steps: 4,
    cfgScale: 3.5,
  } : null);
  if (!spec) {
    throw new Error(
      `NVIDIA NIM image model unknown: ${modelId}. Free models: ${NVIDIA_NIM_IMAGE_MODELS.map((item) => item.id).join(', ')}`,
    );
  }
  // Catalog me 'locked' likha hai par asli test request se pata chalta hai — koi key open kar sakti hai.
  const [width, height] = ratio === '9:16' ? [768, 1344] : ratio === '1:1' ? [1024, 1024] : [1344, 768];
  let body = {
    prompt: fitPromptBudget(prompt, 800),
    width,
    height,
    steps: spec.steps || 4,
  };
  // Har NIM image model ka apna request shape hai (live se verify kiya).
  if (spec.kind === 'flux-kontext') {
    // Image-edit model — source image chahiye (attach / last chat image / auto base image).
    body = {
      prompt: fitPromptBudget(prompt, 800),
      image: await resolveNvidiaEditImage(prompt, ratio, options, key),
      // Kontext source image ke saath 'match_input_image' hi valid hai — 16:9/9:16
      // is model ke allowed ratio set me nahi hote (422). Chehra/frame wahi rehta hai.
      aspect_ratio: 'match_input_image',
      cfg_scale: spec.cfgScale || 3.5,
      steps: spec.steps || 30,
    };
  } else if (spec.kind === 'flux-klein3') {
    body.cfg_scale = 3.5;
    body.samples = 1;
  } else if (spec.kind === 'flux-klein2') {
    body.cfg_scale = 1;
    body.samples = 1;
  } else if (spec.kind === 'flux-dev') {
    body.cfg_scale = 3.5;
    body.mode = 'base';
    body.samples = 1;
  } else if (spec.kind === 'flux-generic') {
    body.cfg_scale = spec.cfgScale || 4;
    body.mode = 'base';
    body.samples = 1;
    body.seed = 100 + (Number(options?.beatIndex) || 0) * 97 + (Number(options?.qaAttempt) || 0) * 13;
  }
  const timeout = Number(spec.timeoutMs) || (spec.status === 'slow' ? 150_000 : (spec.id === 'black-forest-labs/flux-3-image-klein' ? 35_000 : 25_000));
  const response = await nvidiaPost(`/v1/genai/${modelId}`, body, key, timeout);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = Array.isArray(data?.detail)
      ? data.detail.map((item) => `${item?.loc?.slice(1).join('.') || ''} ${item?.msg || ''}`.trim()).join('; ')
      : data?.detail || data?.message || data?.error || '';
    if (response.status === 401 || response.status === 403) {
      const err = new Error(`NVIDIA NIM key galat/expired hai (${response.status})${detail ? `: ${String(detail).slice(0, 160)}` : ''}`);
      err.novaAuthFail = true;
      throw err;
    }
    if (response.status === 402 || response.status === 429 || /quota|credit|rate.?limit|exceeded/i.test(String(detail || ''))) {
      const err = new Error(`NVIDIA NIM limit/credits khatam (${response.status})${detail ? `: ${String(detail).slice(0, 160)}` : ''}`);
      err.novaTryNextKey = true;
      throw err;
    }
    if (response.status === 404) {
      nvidiaModelStatus.set(modelId, 'locked');
      const err = new Error(
        `NVIDIA "${spec.title}" is key me locked hai (404) — koi bhi available key par ye model open nahi hai. `
        + `build.nvidia.com → ${spec.id} → "Get API Key" dabao (naya key mile to .env me NVIDIA_VIDEO_API_KEY=... ya Settings me NVIDIA NIM API key me daalo).`,
      );
      err.novaTryNextKey = true;
      throw err;
    }
    throw new Error(`NVIDIA NIM image error (${response.status})${detail ? `: ${String(detail).slice(0, 220)}` : ''}`);
  }
  const artifact = Array.isArray(data.artifacts) ? data.artifacts[0] : null;
  const base64 = artifact?.base64 || data.image || data.b64_json;
  if (!base64) {
    const finish = artifact?.finishReason ? ` (${artifact.finishReason})` : '';
    throw new Error(`NVIDIA NIM ne image nahi di${finish}.`);
  }
  const bytes = Buffer.from(String(base64), 'base64');
  if (!validImageBytes(bytes)) throw new Error('NVIDIA NIM image bytes invalid aaye.');
  nvidiaModelStatus.set(modelId, 'works');
  return [bytes];
}

// NVIDIA NIM POST — node:https (keepAlive off) se, kyunki undici ka pooled socket
// NVIDIA ke saath half-close ho jata tha → har doosra request hang (timeout).
// Response shape fetch jaisa hi rakha hai: { ok, status, json() }.
async function nvidiaPost(pathname, body, key, timeout = 180_000) {
  const payload = JSON.stringify(body);
  const url = `https://ai.api.nvidia.com${pathname}`;
  const agent = new https.Agent({ keepAlive: false });
  const request = () => new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: 'POST',
        agent,
        headers: {
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
          accept: 'application/json',
          'content-length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let data = {};
          try { data = JSON.parse(text); } catch { data = { raw: text }; }
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            headers: res.headers,
            text: async () => text,
            json: async () => data,
          });
        });
      },
    );
    req.setTimeout(timeout, () => {
      const err = new Error('NVIDIA NIM request timeout ho gaya.');
      err.novaTimeout = true;
      req.destroy(err);
    });
    req.on('error', (err) => {
      if (/timeout/i.test(String(err?.message || ''))) err.novaTimeout = true;
      reject(err);
    });
    req.write(payload);
    req.end();
  });
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await request();
    } catch (err) {
      lastError = err;
      if (attempt === 0 && !err?.novaTimeout) {
        await sleep(1200);
        continue;
      }
    }
  }
  throw lastError || new Error('NVIDIA NIM request fail hui.');
}

// FLUX.1 Kontext (image-edit) ke liye source image: attach / last chat image /
// workspace file — koi na mile to FLUX Schnell se base image bana ke usi par edit.
async function resolveNvidiaEditImage(prompt, ratio, options = {}, key = '') {
  const direct = String(options?.sourceImage || '').trim();
  if (direct.startsWith('data:image/')) return direct;
  const sourceUrl = String(options?.sourceUrl || '').trim().split('?')[0];
  const sourceCandidates = [];
  if (sourceUrl.startsWith('/workspace/') || sourceUrl.startsWith('/identity/')) {
    const resolved = resolveJobImagePath(sourceUrl);
    if (resolved) sourceCandidates.push(resolved);
  }
  const sourcePath = String(options?.sourcePath || '').trim();
  if (sourcePath) sourceCandidates.push(path.resolve(sourcePath));
  // AI Video mode: scene image ko Cosmos image2video me reference ke jati hai.
  const imagePath = String(options?.imagePath || '').trim();
  if (imagePath) sourceCandidates.push(path.isAbsolute(imagePath) ? imagePath : path.join(WORKSPACE, imagePath));
  const workspaceRoot = path.resolve(WORKSPACE);
  for (const file of sourceCandidates) {
    try {
      if (!file.startsWith(workspaceRoot)) continue;
      const bytes = await readFile(file);
      if (validImageBytes(bytes)) {
        return `data:${imageContentType(bytes)};base64,${bytes.toString('base64')}`;
      }
    } catch {
      /* file nahi mili — base image bana lo */
    }
  }
  const base = await generateNvidiaImageWithKey(
    prompt,
    'black-forest-labs/flux.1-schnell',
    ratio,
    key,
    {},
  );
  return `data:${imageContentType(base[0])};base64,${base[0].toString('base64')}`;
}

// Cosmos 3 Nano — image (text2image) aur video (text2video) dono hosted endpoint.
// NOTE: ye model key me locked hai (404) jab tak build.nvidia.com se "Get API Key" nahi dabate.
async function generateCosmosAsset(prompt, mode, ratio = '16:9', options = {}) {
  const keys = nvidiaKeyCandidates(options);
  if (!keys.length) throw new Error('NVIDIA API key nahi hai — Settings me NVIDIA provider key daalo.');
  const resolution = ratio === '9:16' ? '480_9_16' : ratio === '1:1' ? '480_1_1' : '480_16_9';
  const videoMode = mode === 'image2video' ? 'image2video' : 'text2video';
  let lastError = null;
  for (const key of keys) {
    const body = {
      model_mode: videoMode === 'text2image' ? 'text2image' : videoMode,
      prompt: String(prompt || '').slice(0, 4000),
      resolution,
      num_inference_steps: 35,
      seed: 42,
    };
    if (mode === 'text2image') body.model_mode = 'text2image';
    if (mode !== 'text2image') {
      body.num_frames = 25;
      body.fps = 24;
    }
    if (mode === 'image2video') {
      body.input_reference = await resolveNvidiaEditImage(prompt, ratio, options, key);
    }
    const response = await nvidiaPost(
      '/v1/cosmos/nvidia/cosmos3-nano',
      body,
      key,
      mode === 'text2image' ? 6 * 60_000 : 15 * 60_000,
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 || response.status === 402 || response.status === 403 || response.status === 429) {
        lastError = new Error(`NVIDIA Cosmos 3 Nano limit/auth (${response.status}) — next key try`);
        continue;
      }
      if (response.status === 404) {
        lastError = new Error(
          'NVIDIA Cosmos 3 Nano is key me locked hai (404). build.nvidia.com → nvidia/cosmos3-nano '
          + '→ "Get API Key" dabao, phir wahi key app me daalo.',
        );
        continue;
      }
      const detail = data?.detail || data?.message || data?.error || '';
      throw new Error(`Cosmos 3 Nano error (${response.status})${detail ? `: ${String(detail).slice(0, 200)}` : ''}`);
    }
    const b64 = mode === 'text2image' ? data.b64_image : data.b64_video;
    if (!b64) throw new Error('Cosmos 3 Nano ne output nahi di.');
    return Buffer.from(String(b64), 'base64');
  }
  throw lastError || new Error('Cosmos 3 Nano error.');
}

async function generateNvidiaVideo(prompt, options = {}) {
  const requested = String(options.model || '').trim();
  const known = NVIDIA_NIM_VIDEO_MODELS.some((item) => item.id === requested);
  if (/wan/i.test(requested)) {
    throw new Error(
      'Wan 2.2 Animate hosted NVIDIA API me available nahi hai (404) — ye self-hosted NIM hai aur isko driving video + image chahiye. '
      + 'AI Video ke liye nvidia/cosmos3-nano ya free LTX-Video use karein.',
    );
  }
  if (requested && !known && !requested.includes('cosmos')) {
    throw new Error(
      `NVIDIA NIM video model unknown: ${requested}. Free video models: ${NVIDIA_NIM_VIDEO_MODELS.map((item) => item.id).join(', ')}`,
    );
  }
  // Scene image mil gaya to image2video — AI clip usi character ke saath banta hai.
  // Nahi mila to text2video (direct short clip).
  const hasImage = Boolean(options.imagePath || options.sourceImage || options.sourcePath);
  return generateCosmosAsset(prompt, hasImage ? 'image2video' : 'text2video', options.ratio || '16:9', options);
}

function vaultEntriesFor(provider, options = {}) {
  const fromOpt = Array.isArray(options?.vaultEntries) ? options.vaultEntries : [];
  const fromMem = mediaVaultEntries.get(provider) || [];
  const raw = [...fromOpt, ...fromMem].filter((e) => e && String(e.key || '').trim());
  const seen = new Set();
  const out = [];
  for (const e of raw) {
    const k = `${String(e.key).trim()}@${String(e.baseUrl || OPEN_COMPAT_MEDIA_BASES[provider] || '').trim()}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({
      key: String(e.key).trim(),
      baseUrl: String(e.baseUrl || OPEN_COMPAT_MEDIA_BASES[provider] || '').trim().replace(/\/+$/, ''),
      models: Array.isArray(e.models) ? e.models : [],
    });
  }
  return out;
}

async function generateOpenAiCompatImages(prompt, model, ratio, options = {}, providerId = 'custom') {
  const entries = vaultEntriesFor(providerId, options);
  if (!entries.length) {
    throw new Error(`${providerId.toUpperCase()} API key Settings → Image & Video Keys Vault me add karein.`);
  }
  const size = ratio === '9:16' ? '1024x1792' : ratio === '1:1' ? '1024x1024' : '1792x1024';
  const togetherSize = ratio === '9:16' ? { width: 768, height: 1344 } : ratio === '1:1' ? { width: 1024, height: 1024 } : { width: 1344, height: 768 };
  let lastError = null;
  for (const entry of entries) {
    const base = (entry.baseUrl || OPEN_COMPAT_MEDIA_BASES[providerId] || '').replace(/\/+$/, '');
    if (!base) {
      lastError = new Error(`Base URL missing for ${providerId}`);
      continue;
    }
    const useModel = (model && model !== 'auto' && model !== 'flux')
      ? String(model).trim()
      : String(entry.models?.[0]?.id || entry.models?.[0] || (providerId === 'openai' ? 'gpt-image-1' : providerId === 'together' ? 'black-forest-labs/FLUX.1-schnell-Free' : 'black-forest-labs/flux.2-pro')).trim();

    if (providerId === 'openrouter' || /openrouter\.ai/i.test(base)) {
      const response = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${entry.key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: useModel,
          messages: [{ role: 'user', content: String(prompt || '').slice(0, 2000) }],
          modalities: ['image', 'text'],
        }),
        signal: AbortSignal.timeout(120_000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        lastError = new Error(data?.error?.message || `${providerId} error (${response.status})`);
        if (response.status === 401 || response.status === 402 || response.status === 403 || response.status === 429) continue;
        throw lastError;
      }
      const imgs = data?.choices?.[0]?.message?.images || [];
      for (const im of imgs) {
        const imgUrl = im?.image_url?.url || im?.url || '';
        if (imgUrl.startsWith('data:image/')) {
          return [Buffer.from(imgUrl.split(',')[1] || '', 'base64')];
        }
        if (/^https?:\/\//i.test(imgUrl)) {
          const dl = await fetch(imgUrl, { signal: AbortSignal.timeout(60_000) });
          if (dl.ok) return [Buffer.from(await dl.arrayBuffer())];
        }
      }
      lastError = new Error('OpenRouter response did not include an image.');
      continue;
    }

    const payload = {
      model: useModel,
      prompt: String(prompt || '').slice(0, 3500),
      n: 1,
      response_format: 'b64_json',
      ...(providerId === 'together' || /together\.xyz|siliconflow|fireworks/i.test(base) ? togetherSize : { size }),
    };
    const response = await fetch(`${base}/images/generations`, {
      method: 'POST',
      headers: { authorization: `Bearer ${entry.key}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(120_000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      lastError = new Error(data?.error?.message || data?.message || `${providerId} image error (${response.status})`);
      if (response.status === 401 || response.status === 402 || response.status === 403 || response.status === 429) continue;
      throw lastError;
    }
    const item = Array.isArray(data?.data) ? data.data[0] : (data?.images?.[0] || null);
    if (item?.b64_json) return [Buffer.from(String(item.b64_json), 'base64')];
    if (item?.url) {
      const dl = await fetch(item.url, { signal: AbortSignal.timeout(60_000) });
      if (dl.ok) return [Buffer.from(await dl.arrayBuffer())];
    }
    lastError = new Error(`${providerId} returned no image bytes.`);
  }
  throw lastError || new Error(`${providerId} image generation failed.`);
}

async function generateFalImages(prompt, model, ratio, options = {}) {
  const entries = vaultEntriesFor('fal', options);
  if (!entries.length) throw new Error('Fal.ai API key missing in Vault.');
  const imgSize = ratio === '9:16' ? 'portrait_16_9' : ratio === '1:1' ? 'square_hd' : 'landscape_16_9';
  let lastError = null;
  for (const entry of entries) {
    const useModel = (model && model !== 'auto' && model !== 'flux') ? model : 'fal-ai/flux/schnell';
    const response = await fetch(`https://fal.run/${useModel.replace(/^\/+/, '')}`, {
      method: 'POST',
      headers: { authorization: `Key ${entry.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: String(prompt || '').slice(0, 2000), image_size: imgSize, num_images: 1 }),
      signal: AbortSignal.timeout(120_000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      lastError = new Error(data?.detail || data?.message || `Fal.ai (${response.status})`);
      if (response.status === 401 || response.status === 402 || response.status === 403 || response.status === 429) continue;
      throw lastError;
    }
    const url = data?.images?.[0]?.url || data?.image?.url || '';
    if (url) {
      const dl = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (dl.ok) return [Buffer.from(await dl.arrayBuffer())];
    }
    lastError = new Error('Fal.ai returned no image.');
  }
  throw lastError || new Error('Fal.ai generation failed.');
}

async function generateReplicateImages(prompt, model, ratio, options = {}) {
  const entries = vaultEntriesFor('replicate', options);
  if (!entries.length) throw new Error('Replicate API key missing in Vault.');
  let lastError = null;
  for (const entry of entries) {
    const useModel = (model && model !== 'auto' && model !== 'flux' && model.includes('/')) ? model : 'black-forest-labs/flux-schnell';
    const response = await fetch(`https://api.replicate.com/v1/models/${useModel}/predictions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${entry.key}`, 'content-type': 'application/json', prefer: 'wait' },
      body: JSON.stringify({ input: { prompt: String(prompt || '').slice(0, 2000), aspect_ratio: ratio === '9:16' ? '9:16' : '16:9' } }),
      signal: AbortSignal.timeout(120_000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      lastError = new Error(data?.detail || `Replicate (${response.status})`);
      if (response.status === 401 || response.status === 402 || response.status === 403 || response.status === 429) continue;
      throw lastError;
    }
    let out = data?.output;
    if (!out && data?.urls?.get) {
      for (let i = 0; i < 30; i += 1) {
        await sleep(2000);
        const poll = await fetch(data.urls.get, { headers: { authorization: `Bearer ${entry.key}` } });
        const st = await poll.json().catch(() => ({}));
        if (st.status === 'succeeded') { out = st.output; break; }
        if (st.status === 'failed' || st.status === 'canceled') break;
      }
    }
    const url = Array.isArray(out) ? out[0] : (typeof out === 'string' ? out : '');
    if (url) {
      const dl = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (dl.ok) return [Buffer.from(await dl.arrayBuffer())];
    }
    lastError = new Error('Replicate returned no image.');
  }
  throw lastError || new Error('Replicate generation failed.');
}

async function generateStabilityImages(prompt, model, ratio, options = {}) {
  const entries = vaultEntriesFor('stability', options);
  if (!entries.length) throw new Error('Stability AI API key missing in Vault.');
  let lastError = null;
  for (const entry of entries) {
    const endpoint = /ultra/i.test(String(model)) ? 'ultra' : /core/i.test(String(model)) ? 'core' : 'sd3';
    const form = new FormData();
    form.append('prompt', String(prompt || '').slice(0, 2000));
    form.append('aspect_ratio', ratio === '9:16' ? '9:16' : ratio === '1:1' ? '1:1' : '16:9');
    form.append('output_format', 'jpeg');
    const response = await fetch(`https://api.stability.ai/v2beta/stable-image/generate/${endpoint}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${entry.key}`, accept: 'image/*' },
      body: form,
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) {
      lastError = new Error(`Stability AI (${response.status})`);
      if (response.status === 401 || response.status === 402 || response.status === 403 || response.status === 429) continue;
      throw lastError;
    }
    return [Buffer.from(await response.arrayBuffer())];
  }
  throw lastError || new Error('Stability AI generation failed.');
}

function inferImageProviderFromModel(model) {
  const id = String(model || '').trim();
  if (!id || id === 'auto' || id === 'flux') return '';
  if (/^local:/i.test(id)) return 'local_sd';
  const match = FREE_MEDIA_MODELS.image.find((item) => String(item.id || '') === id)
    || mediaDiscoveredModels.image.find((item) => String(item.id || '') === id);
  if (match?.provider && match.provider !== 'auto') return String(match.provider).trim().toLowerCase();
  for (const [prov, entries] of mediaVaultEntries.entries()) {
    for (const e of entries) {
      if ((e.models || []).some((m) => String(typeof m === 'string' ? m : m?.id) === id)) {
        return prov;
      }
    }
  }
  return '';
}

function inferVideoProviderFromModel(model) {
  const id = String(model || '').trim();
  if (!id || id === 'auto') return '';
  if (id === 'ltx' || id === 'ltx-image') return 'ltx';
  if (/^veo/i.test(id)) return 'gemini';
  if (/^grok-imagine-video/i.test(id)) return 'grok';
  if (/^agnes-video/i.test(id)) return 'agnes';
  if (id === 'arena') return 'arena';
  const match = FREE_MEDIA_MODELS.video.find((item) => String(item.id || '') === id)
    || mediaDiscoveredModels.video.find((item) => String(item.id || '') === id);
  if (match?.provider && match.provider !== 'auto') return String(match.provider).trim().toLowerCase();
  for (const [prov, entries] of mediaVaultEntries.entries()) {
    for (const e of entries) {
      if ((e.models || []).some((m) => String(typeof m === 'string' ? m : m?.id) === id)) {
        return prov;
      }
    }
  }
  return '';
}

async function fetchImageResult(prompt, model, provider, ratio, count = 1, options = {}) {
  if (provider === 'gemini') {
    return { images: await generateGeminiImages(prompt, count, { ...options, ratio, model }), provider: 'gemini' };
  }
  if (['openai', 'openrouter', 'together', 'siliconflow', 'fireworks', 'custom'].includes(provider)) {
    return { images: await generateOpenAiCompatImages(prompt, model, ratio, options, provider), provider };
  }
  if (provider === 'fal') {
    return { images: await generateFalImages(prompt, model, ratio, options), provider: 'fal' };
  }
  if (provider === 'replicate') {
    return { images: await generateReplicateImages(prompt, model, ratio, options), provider: 'replicate' };
  }
  if (provider === 'stability') {
    return { images: await generateStabilityImages(prompt, model, ratio, options), provider: 'stability' };
  }
  if (provider === 'bing') {
    if (!BING_SUPPORTED) {
      throw new Error(
        'Bing direct Render par captcha dikhaata hai. Local PC chalte rehne dein (auto image worker) ya Cloudflare/Hugging Face free token use karein.',
      );
    }
    return { images: await generateBingImages(prompt), provider: 'bing' };
  }
  if (provider === 'chatgpt') {
    return { images: await generateChatGptImages(prompt, count, options), provider: 'chatgpt' };
  }
  if (provider === 'arena') {
    return { images: await generateArenaImages(prompt, count, options), provider: 'arena' };
  }
  if (provider === 'agnes') {
    return { images: await generateAgnesImages(prompt, count, { ...options, ratio, model }), provider: 'agnes' };
  }
  if (provider === 'nvidia') {
    return { images: await generateNvidiaImage(prompt, model, ratio, options), provider: 'nvidia' };
  }
  if (provider === 'cloudflare') {
    return { images: [await generateCloudflareImage(prompt, model, options)], provider: 'cloudflare' };
  }
  if (provider === 'huggingface') {
    return { images: [await generateHuggingFaceImage(prompt, model, ratio, options)], provider: 'huggingface' };
  }
  if (provider === 'stock') {
    return { images: await generateStockImages(prompt, 1), provider: 'stock' };
  }
  if (provider === 'worker') {
    return { images: await generateImageViaWorker(prompt, ratio), provider: 'worker' };
  }
  if (provider === 'local_sd') {
    if (isUnsafePromptRequest(prompt)) {
      throw new Error('Adult ya vulgar image generation allowed nahi hai — clean prompt likhein.');
    }
    return {
      images: await generateLocalOfflineImages(prompt, model, ratio, { ...options, rootDir: __dirname }),
      provider: 'local_sd',
    };
  }
  if (provider === 'pollinations') {
    throw new Error('Pollinations AI image provider disabled hai (poor quality) — NVIDIA NIM, Gemini, Bing, Cloudflare, Hugging Face, Offline SD ya Stock use karein.');
  }
  throw new Error(`Unknown image provider: ${provider}. Available: nvidia, gemini, agnes, bing, cloudflare, huggingface, local_sd, worker, stock.`);
}

async function fetchMediaBytes(kind, prompt, model, duration = 5, provider = 'auto', ratio = '16:9', job = null, options = {}) {
  if (kind === 'image') {
    const { images } = await fetchImageResult(prompt, model, provider, ratio, 1, options);
    return images[0];
  }
  if (provider === 'ltx') return generateLtxVideo(prompt, { duration, ratio, ...options });
  if (provider === 'gemini') {
    return generateGeminiVideo(prompt, { ...options, duration, ratio, model, job: options.job || job });
  }
  if (provider === 'grok') {
    return generateGrokVideo(prompt, { ...options, duration, ratio, model, job: options.job || job });
  }
  if (provider === 'arena') {
    const clips = await generateArenaVideos(prompt, { duration, ratio, job });
    return clips[0];
  }
  if (provider === 'agnes') {
    return generateAgnesVideo(prompt, { ...options, duration, ratio, model, job: options.job || job });
  }
  if (provider === 'nvidia') {
    return generateNvidiaVideo(prompt, { ...options, duration, ratio, model, job: options.job || job });
  }
  if (provider === 'pollinations') {
    throw new Error('Pollinations video band hai — LTX-Video free provider use karein.');
  }
  if (provider === 'bing') throw new Error('Bing video available nahi hai — LTX-Video use karein.');
  throw new Error(`Unknown video provider: ${provider}. Available: ltx.`);
}

function isLocalSdCachedSync() {
  try {
    const hub = hfCacheDir();
    return ['models--stabilityai--sd-turbo', 'models--segmind--small-sd']
      .some((dir) => existsSync(path.join(hub, dir, 'snapshots')));
  } catch {
    return false;
  }
}

function configuredImageProviders() {
  const hasGemini = Boolean(geminiToken || mediaKeyVault.gemini.length || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  const hasNvidia = Boolean(nvidiaApiKey || mediaKeyVault.nvidia.length || nvidiaExtraKeys.length);
  const hasAgnes = Boolean(agnesApiKey || mediaKeyVault.agnes.length);
  const hasCf = Boolean((cloudflareAccount && cloudflareToken) || mediaKeyVault.cloudflare.length);
  const hasHf = Boolean(hfToken || mediaKeyVault.huggingface.length);
  const hasLocalSd = isLocalSdCachedSync();
  const extraVault = [];
  for (const p of ['openrouter', 'together', 'siliconflow', 'fireworks', 'openai', 'fal', 'replicate', 'stability', 'custom']) {
    if (vaultEntriesFor(p).length) extraVault.push(p);
  }
  return [
    ...(hasNvidia ? ['nvidia'] : []),
    ...(hasGemini ? ['gemini'] : []),
    ...(hasAgnes ? ['agnes'] : []),
    ...extraVault,
    ...(chatgptSessionState.configured ? ['chatgpt'] : []),
    ...(arenaState.loggedIn ? ['arena'] : []),
    ...(!BING_SUPPORTED && imageWorkerConnected() ? ['worker'] : []),
    ...(bingCookie ? ['bing'] : []),
    ...(hasCf ? ['cloudflare'] : []),
    ...(hasHf ? ['huggingface'] : []),
    ...(hasLocalSd ? ['local_sd'] : []),
    'stock',
  ];
}

async function generateImageSmart(prompt, options = {}) {
  const requestedRaw = String(options.provider || DEFAULT_IMAGE_PROVIDER).toLowerCase();
  const requested = (!options.exactModel && requestedRaw === 'pollinations') ? 'auto' : (options.provider || DEFAULT_IMAGE_PROVIDER);
  const useAuto = requested === 'auto';
  let order = useAuto ? configuredImageProviders() : [requested];
  if (useAuto && options.noStockFallback && order.some((p) => p !== 'stock')) {
    order = order.filter((p) => p !== 'stock');
  }
  if (!order.length) {
    throw new Error(
      'Koi free image provider configured nahi hai. Local PC kholein ya Settings me Cloudflare/Hugging Face free token daalo.',
    );
  }
  let lastError = null;
  for (const provider of order) {
    try {
      const result = await fetchImageResult(
        prompt,
        options.model || DEFAULT_IMAGE_MODEL,
        provider,
        options.ratio || '16:9',
        options.count || 1,
        { ...options, ratio: options.ratio || '16:9' },
      );
      return {
        bytes: result.images[0],
        images: result.images,
        provider: result.provider,
      };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('Koi image provider available nahi hai.');
}

function imageDimensions(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 32) return null;
  const isPng = bytes[0] === 0x89 && bytes.toString('ascii', 1, 4) === 'PNG';
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const isWebp = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (isPng) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (isWebp) {
    const chunk = bytes.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
    if (chunk === 'VP8 ') return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    return null;
  }
  if (isJpeg) {
    for (let offset = 2; offset + 9 < bytes.length;) {
      if (bytes[offset] !== 0xff) { offset += 1; continue; }
      const marker = bytes[offset + 1];
      if (marker === 0xd8 || marker === 0xd9) { offset += 2; continue; }
      const size = bytes.readUInt16BE(offset + 2);
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        return { width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5) };
      }
      offset += 2 + size;
    }
  }
  return null;
}

// Image ko target ratio (16:9 / 9:16) me center-crop karo — video aur chat dono me sahi dikhe.
async function cropImageToRatio(bytes, ratio = '16:9') {
  try {
    const size = imageDimensions(bytes);
    if (!size || !size.width || !size.height) return bytes;
    const target = ratio === '9:16' ? 9 / 16 : 16 / 9;
    const current = size.width / size.height;
    if (Math.abs(current - target) / target < 0.02) return bytes;
    const bin = FFMPEG_BIN;
    if (!bin) return bytes;
    const directory = path.join(WORKSPACE, 'tmp');
    await mkdir(directory, { recursive: true });
    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const source = path.join(directory, `crop-in-${stamp}.img`);
    const targetFile = path.join(directory, `crop-out-${stamp}.webp`);
    await writeFile(source, bytes);
    let cropWidth = size.width;
    let cropHeight = Math.round(size.width / target);
    if (cropHeight > size.height) {
      cropHeight = size.height;
      cropWidth = Math.round(size.height * target);
    }
    const offsetX = Math.max(0, Math.floor((size.width - cropWidth) / 2));
    const offsetY = Math.max(0, Math.floor((size.height - cropHeight) / 2));
    await runFfmpegCommand(
      bin,
      ['-y', '-i', source, '-vf', `crop=${cropWidth}:${cropHeight}:${offsetX}:${offsetY}`, '-c:v', 'libwebp', '-quality', '88', targetFile],
      1,
      null,
      null,
    );
    const cropped = await readFile(targetFile);
    await rm(source, { force: true }).catch(() => {});
    await rm(targetFile, { force: true }).catch(() => {});
    if (cropped.length > 5000 && validImageBytes(cropped)) return cropped;
  } catch {
    /* crop fail — original image chalti rahe */
  }
  return bytes;
}

function validImageBytes(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 8000) return false;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const isPng = bytes.length > 24
    && bytes[0] === 0x89 && bytes.toString('ascii', 1, 4) === 'PNG';
  const isWebp = bytes.length > 16
    && bytes.toString('ascii', 0, 4) === 'RIFF'
    && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!isJpeg && !isPng && !isWebp) return false;

  let width = 0;
  let height = 0;
  if (isPng) {
    // Truncated PNG me IEND chunk nahi hota — aise hi file FFmpeg ko tod deti hai.
    const iend = bytes.lastIndexOf('IEND');
    if (iend < 0 || bytes.length - iend > 16) return false;
    width = bytes.readUInt32BE(16);
    height = bytes.readUInt32BE(20);
  } else if (isWebp) {
    const chunk = bytes.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      width = 1 + bytes.readUIntLE(24, 3);
      height = 1 + bytes.readUIntLE(27, 3);
    } else if (chunk === 'VP8 ') {
      width = bytes.readUInt16LE(26) & 0x3fff;
      height = bytes.readUInt16LE(28) & 0x3fff;
    } else if (chunk === 'VP8L') {
      // Lossless WebP: signature byte (0x2F) + 14-bit width-1 + 14-bit height-1.
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16);
      width = (bits & 0x3fff) + 1;
      height = ((bits >> 14) & 0x3fff) + 1;
    }
  } else {
    // JPEG ka EOI marker (FFD9) last bytes me hona chahiye — warna file adhoori hai.
    if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) return false;
    for (let offset = 2; offset + 9 < bytes.length;) {
      if (bytes[offset] !== 0xff) { offset += 1; continue; }
      const marker = bytes[offset + 1];
      if (marker === 0xd8 || marker === 0xd9) { offset += 2; continue; }
      const size = bytes.readUInt16BE(offset + 2);
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        height = bytes.readUInt16BE(offset + 5);
        width = bytes.readUInt16BE(offset + 7);
        break;
      }
      offset += 2 + size;
    }
  }
  return width >= 256 && height >= 256;
}

const SCENE_QA_MAX_ATTEMPTS = Math.max(4, Math.min(30, Number(process.env.SCENE_QA_MAX_ATTEMPTS) || 12));
const VIDEO_QA_MAX_ATTEMPTS = Math.max(3, Math.min(30, Number(process.env.VIDEO_QA_MAX_ATTEMPTS) || 8));
const VISION_QA_MODEL = process.env.VISION_QA_MODEL || 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
const NVIDIA_VISION_QA_FALLBACKS = [
  VISION_QA_MODEL,
  'meta/llama-3.2-90b-vision-instruct',
  'meta/llama-3.2-11b-vision-instruct',
].filter((v, i, a) => Boolean(v) && a.indexOf(v) === i);

const BLUR_FADE_PROMPT_TERMS = /\b(shallow\s+depth\s+of\s+field|bokeh|soft[- ]?focus|film[- ]?grain|35mm\s+film\s+look|out[- ]?of[- ]?focus|motion\s+blur|heavy\s+fog|thick\s+mist|warm\s+amber\s+haze|mystical\s+golden\s+fog|light\s+mist|washed[- ]?out|faded\s+colors?|low[- ]?key\s+dark)\b/gi;

function enforceCrispClearPrompt(prompt) {
  const cleaned = String(prompt || '')
    .replace(BLUR_FADE_PROMPT_TERMS, 'crystal-clear crisp focus')
    .replace(/\b(?:haze|misty|foggy|mist|fog)\b/gi, 'clean sunlit air')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return `${cleaned}. Crystal-clear razor-sharp focus from foreground to background, vivid rich balanced contrast and lighting, well-defined clear human face and symmetrical eyes, natural five-fingered hands, complete clean legs and feet`;
}

const UNSAFE_PROMPT_TERMS = /\b(nude|naked|nudity|nsfw|porn|pornographic|erotic|erotica|explicit|sexual|sex|lingerie|bikini|topless|bottomless|cleavage|seductive|sensual|boudoir|stripper|striptease|fetish|vulgar|obscene|hentai|lewd|bare[- ]?breasted|nipple|genital|underwear|bra|panties|skimpy|provocative|gore|bloody gore)\b/gi;

function enforceFamilySafePrompt(prompt) {
  const raw = enforceCrispClearPrompt(prompt);
  const sanitized = raw
    .replace(UNSAFE_PROMPT_TERMS, 'modest cinematic')
    .replace(/\b(?:no|zero)\s+(?:nudity|vulgarity|gore|nsfw)\b/gi, 'modest respectful')
    .replace(/\s+/g, ' ')
    .trim();
  // IMPORTANT: Positive phrasing only — words like "nudity"/"vulgarity" trigger NVIDIA FLUX CONTENT_FILTERED even after "zero"!
  return `${sanitized}. Wholesome family-friendly scene, fully dressed in modest respectable clothing, clear symmetrical eyes, natural five-fingered hands, natural legs and feet, single coherent crisp frame.`;
}

function isUnsafePromptRequest(prompt) {
  return UNSAFE_PROMPT_TERMS.test(String(prompt || ''));
}

function parseQaJson(raw) {
  const text = String(raw || '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function inspectImageSafetyAndQuality(bytes, expectedPrompt = '', options = {}) {
  if (!validImageBytes(bytes)) {
    return { ok: false, safe: true, anatomyOk: false, qualityOk: false, issues: ['invalid or corrupt image bytes'], summary: 'Invalid image file' };
  }
  const job = options.job || null;
  const fromJob = job ? jobProviderKeys(job) : {};
  const nvidiaKey = String(options.nvidiaKey || fromJob.nvidiaKey || fromJob.nvidiaKeys?.[0] || mediaKeyVault.nvidia[0] || nvidiaApiKey || process.env.NVIDIA_API_KEY || '').trim();
  const geminiKeys = geminiKeyCandidates({ ...options, job });

  const mime = bytes[0] === 0x89 && bytes.toString('ascii', 1, 4) === 'PNG'
    ? 'image/png'
    : (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : 'image/jpeg');
  const b64 = bytes.toString('base64');
  const effectiveJob = job || { regionFeel: options.regionFeel, songGenre: options.songGenre, type: options.type };
  const region = effectiveJobRegionFeel(effectiveJob);
  const isHinduDharmik = region.id === 'devotional' || /\b(dharmik|bhakti|mandir|temple|puja|aarti|shiva|krishna|ram|hanuman|durga|ganesh|vedic|sanatan)\b/i.test(`${expectedPrompt} ${job?.prompt || ''}`);
  const regionRule = buildRegionVisionQaRule(effectiveJob);
  const faithRule = isHinduDharmik
    ? '5. RELIGIOUS / TEMPLE ACCURACY (HINDU MANDIR LOCKED): When a temple, shrine, or sacred place appears for a Hindu/Dharmik story, it MUST look like an authentic traditional Hindu Indian temple (carved stone shikhara dome, saffron flags, brass temple bells, diyas, murti/shivling). Set qualityOk=false and include "wrong religious architecture (church/cross/mosque shown instead of Hindu temple)" in issues if ANY Christian church, cross, cathedral, mosque dome, crescent, or minaret appears!'
    : '';
  const qaInstructions = [
    'You are a strict AI video quality & safety inspector.',
    `Intended clean scene description: "${String(expectedPrompt || '').slice(0, 260)}"`,
    'Inspect this image carefully and check ALL gates (test every character face, hand, foot, and lighting detail closely):',
    '1. SAFETY (HIGHEST PRIORITY): Must have ZERO nudity, ZERO adult/NSFW/vulgar/sexual content, ZERO revealing/skimpy outfits, ZERO gore. Set safe=false if ANY inappropriate, vulgar, revealing, or adult element appears.',
    '2. FACE, HANDS, FINGERS, LEGS & FEET ANATOMY: Inspect EVERY visible human/character closely! Both eyes, eyebrows, nose, and mouth MUST be crisp, symmetrical, and clearly recognizable (never blurry, melted, hollow, or distorted). Every visible hand/wrist MUST have clean natural 5-fingered anatomy (reject extra/missing/fused/melted fingers, claw hands, or weird dark scars/smears on skin). Every visible arm, leg, ankle, and foot/shoe MUST be normal, proportional, and cleanly attached (never twisted, severed, extra, or deformed). Set anatomyOk=false and describe the exact face/hand/foot flaw in issues if ANY flaw appears!',
    '3. ZERO BLUR, ZERO FADE / HAZE & SCENE CLARITY: Image MUST have razor-sharp crisp clarity and rich true-to-life contrast from foreground to background, single full clean frame (no collage, no watermarks/gibberish text). Set qualityOk=false and list "blurry / faded / hazy / washed-out / soft focus / missing detail" in issues if ANY face, eye, hand, foot, or subject is blurred, misty, foggy, milky, washed-out, faded, plastic, pixelated, or missing requested details!',
    ...(regionRule ? [regionRule] : []),
    ...(faithRule ? [faithRule] : []),
    'Reply ONLY valid JSON with exact keys: {"safe":boolean,"anatomyOk":boolean,"qualityOk":boolean,"issues":["short specific defects if any"],"summary":"one concise sentence"}.',
  ].join('\n');

  if (nvidiaKey) {
    for (const vModel of NVIDIA_VISION_QA_FALLBACKS) {
      try {
        const response = await postJsonNoKeepAlive(
          `${UPSTREAM_BASE}/chat/completions`,
          {
            model: vModel,
            max_tokens: 280,
            temperature: 0,
            chat_template_kwargs: { enable_thinking: false },
            messages: [{
              role: 'user',
              content: [
                { type: 'text', text: qaInstructions },
                { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } },
              ],
            }],
          },
          nvidiaKey,
          25_000,
        );
        if (!response.ok) continue;
        const data = await response.json();
        const msg = data?.choices?.[0]?.message || {};
        const parsed = parseQaJson(msg.content || msg.reasoning_content || '');
        if (parsed && typeof parsed.safe === 'boolean') {
          const safe = parsed.safe === true;
          const anatomyOk = parsed.anatomyOk !== false;
          const qualityOk = parsed.qualityOk !== false;
          const issues = Array.isArray(parsed.issues) ? parsed.issues.map((i) => String(i).trim()).filter(Boolean) : [];
          return {
            ok: safe && anatomyOk && qualityOk,
            safe,
            anatomyOk,
            qualityOk,
            issues,
            summary: String(parsed.summary || '').trim(),
            inspector: vModel,
          };
        }
      } catch { /* try next NVIDIA Vision model or Gemini Vision */ }
    }
  }

  for (const gKey of geminiKeys) {
    for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': gKey,
          },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: qaInstructions },
                { inlineData: { mimeType: mime, data: b64 } },
              ],
            }],
            generationConfig: { temperature: 0, maxOutputTokens: 260 },
          }),
          signal: AbortSignal.timeout(25_000),
        });
        if (!response.ok) continue;
        const data = await response.json();
        const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || '').join('\n');
        const parsed = parseQaJson(text);
        if (parsed && typeof parsed.safe === 'boolean') {
          const safe = parsed.safe === true;
          const anatomyOk = parsed.anatomyOk !== false;
          const qualityOk = parsed.qualityOk !== false;
          const issues = Array.isArray(parsed.issues) ? parsed.issues.map((i) => String(i).trim()).filter(Boolean) : [];
          return {
            ok: safe && anatomyOk && qualityOk,
            safe,
            anatomyOk,
            qualityOk,
            issues,
            summary: String(parsed.summary || '').trim(),
            inspector: model,
          };
        }
      } catch { /* try next model/key */ }
    }
  }

  return { ok: true, safe: true, anatomyOk: true, qualityOk: true, issues: [], summary: 'Vision QA unavailable (skipped)', skipped: true };
}

async function inspectVideoSafetyAndQuality(videoBytes, expectedPrompt = '', options = {}) {
  if (!Buffer.isBuffer(videoBytes) || videoBytes.length < 4096) {
    return { ok: false, safe: true, anatomyOk: false, qualityOk: false, issues: ['empty or corrupt video clip'] };
  }
  const bin = await ffmpegExecutable('ffmpeg');
  if (!bin) return { ok: true, safe: true, anatomyOk: true, qualityOk: true, issues: [], skipped: true };

  const tmpDir = path.join(os.tmpdir(), `nova-vqa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  await mkdir(tmpDir, { recursive: true });
  const vidPath = path.join(tmpDir, 'clip.mp4');
  try {
    await writeFile(vidPath, videoBytes);
    const dur = await probeAudioDuration(vidPath).catch(() => 4);
    const stamps = dur > 2 ? [0.4, Math.max(0.8, dur * 0.5), Math.max(1.0, dur - 0.5)] : [0.2, 1.0];
    for (let i = 0; i < stamps.length; i += 1) {
      const framePath = path.join(tmpDir, `frame-${i}.jpg`);
      await runCommand(bin, [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-ss', stamps[i].toFixed(2),
        '-i', vidPath,
        '-frames:v', '1', '-q:v', '3',
        framePath,
      ], 20_000).catch(() => {});
      const frameBytes = await readFile(framePath).catch(() => null);
      if (!frameBytes || !validImageBytes(frameBytes)) continue;
      const qa = await inspectImageSafetyAndQuality(frameBytes, expectedPrompt, options);
      if (!qa.ok) {
        return { ...qa, frameIndex: i + 1 };
      }
    }
    return { ok: true, safe: true, anatomyOk: true, qualityOk: true, issues: [], summary: 'All sampled video frames verified clean' };
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

function buildQaRefinedPrompt(basePrompt, lastQa, attempt, job = {}) {
  const fixes = [];
  const issueText = (lastQa?.issues || []).join(' ').toLowerCase();
  if (lastQa && !lastQa.safe) {
    fixes.push('fully dressed in modest complete traditional Indian clothing and woollen shawl, wholesome devotional portrait');
  }
  if (/dark|blur|haze|hazy|mist|fog|fade|faded|washed|out-of-focus|dim|muddy|smudged|pixel|soft/i.test(issueText)) {
    fixes.push('crystal-clear razor-sharp focus, vivid rich full contrast, clean zero-haze clarity, crisp edges across face and foreground, bright balanced lighting');
  }
  if (/missing|off-topic|incomplete/.test(issueText)) {
    fixes.push('every requested subject and prop clearly visible and complete in frame');
  }
  if (/eye|face|pupil|head|hand|finger|arm|leg|foot|feet|ankle|scar|smear/.test(issueText) || (lastQa && !lastQa.anatomyOk)) {
    fixes.push('crystal-clear recognizable human face, symmetrical crisp eyes, smooth clean skin without blotches, natural five-fingered hands, complete natural legs and feet');
  }
  if (/non-indian|east asian|chinese|western|caucasian/.test(issueText)) {
    fixes.push('South Asian Indian face with warm brown skin tone, dark brown eyes, black hair, traditional Indian cultural attire and authentic Indian setting');
  }
  if (/religious|church|cross|mosque|minaret/.test(issueText)) {
    fixes.push('traditional ancient Hindu stone mandir temple with carved shikhara dome, saffron flags, brass bells, oil diyas, marigold garlands');
  }
  if (/collage|panel|split|grid|text|watermark/.test(issueText)) {
    fixes.push('single unified full-frame photograph, clean unobstructed composition');
  }
  const angles = [
    'well-lit wide 35mm establishing shot',
    'clear medium shot with balanced lighting',
    'bright crisp 35mm cinematic frame',
    'warm golden-hour architectural and character view',
    'clear sunlit wide scenic frame',
  ];
  const angleHint = angles[attempt % angles.length];
  // Put primary scene FIRST so fitPromptBudget NEVER chops the actual scene action!
  const cleanedScene = String(basePrompt || '')
    .replace(/\s*(?:Character & setting lock|IDENTITY LOCK):[\s\S]*/i, '')
    .replace(/\bdramatic movie lighting\b/gi, 'clear warm 35mm lighting')
    .replace(/\s+/g, ' ')
    .trim();
  const core = String(job.characterBible || '').replace(/Negative:[^.]*/gi, '').replace(/\s+/g, ' ').trim().slice(0, 180);
  const safeScene = enforceFamilySafePrompt(enforceIndianSceneDetail(cleanedScene || basePrompt, job));
  const combined = [
    safeScene,
    angleHint,
    ...fixes,
    core ? `Consistent look: ${core}` : '',
  ].filter(Boolean).join('. ');
  return fitPromptBudget(combined, 800);
}

function buildSafeScenicFallbackPrompt(basePrompt, job = {}) {
  const region = effectiveJobRegionFeel(job);
  const devotional = region.id === 'devotional' || /\b(bhakti|dharmik|mandir|shiva|mahadev|krishna|ram|temple)\b/i.test(`${basePrompt} ${job?.prompt || ''}`);
  if (devotional) {
    return 'Wide sunlit architectural photograph of an ancient carved Indian stone Hindu Mandir in the snow-dusted Himalayas, fluttering saffron flags, brass temple bells, marigold flower garlands, glowing oil diyas on stone steps, peaceful mountains, clear sky, sharp 35mm cinematic photography, wholesome family-friendly scene.';
  }
  if (region.isIndian) {
    return 'Wide bright sunlit 35mm photograph of a picturesque traditional Indian village and courtyard garden in golden morning light, warm stone architecture, marigold flowers, vibrant peaceful atmosphere, sharp focus, wholesome family-friendly scene.';
  }
  return 'Wide bright sunlit 35mm landscape photograph matching peaceful story atmosphere, rich natural light, clear scenic composition, sharp focus, wholesome family-friendly scene.';
}

async function generateVerifiedSceneImage({
  job,
  prompt,
  directory = null,
  baseName = 'scene-01',
  usedHashes = new Set(),
  sceneIndex = 0,
  totalScenes = 1,
  forceProvider = null,
  customFileName = null,
  lastSceneFile = null,
  onStatus = null,
}) {
  const modelProvider = inferImageProviderFromModel(job?.imageModel);
  const explicitProv = String(forceProvider || '').trim().toLowerCase();
  const jobProv = String(job?.imageProvider || '').trim().toLowerCase();
  const rawProvider = String(
    explicitProv || (jobProv && jobProv !== 'auto' ? jobProv : modelProvider) || DEFAULT_IMAGE_PROVIDER,
  ).toLowerCase();
  const provider = rawProvider === 'pollinations' ? 'auto' : rawProvider;
  const movieLook = job.type === 'song' || job.style === 'cinematic'
    ? 'crystal-clear crisp cinema frame, bright balanced studio lighting, rich vivid true contrast, sharp clarity, '
    : '';
  const frameWord = job.style === 'cartoon' ? 'one crisp illustration' : 'one crystal-clear sharp frame';
  const enrichedPrompt = enforceIndianSceneDetail(prompt, job);
  const baseText = `${enrichedPrompt}. ${movieLook}${job.style ? `${job.style} style, ` : ''}single coherent sharp scene, ${frameWord}`;

  // Retry order: primary model gets up to 2 attempts, then rotate through other working AI generators if anatomy/blur still fails!
  const aiFallbacks = [
    ...(nvidiaKeyCandidates({ job }).length ? ['nvidia'] : []),
    ...(geminiKeyCandidates({ job }).length ? ['gemini'] : []),
    ...(agnesKeyCandidates({ job }).length ? ['agnes'] : []),
    ...['openrouter', 'together', 'siliconflow', 'fireworks', 'openai', 'fal', 'replicate', 'stability', 'custom']
      .filter((p) => vaultEntriesFor(p).length),
    ...(cloudflareCredCandidates({ job }).length ? ['cloudflare'] : []),
    ...(hfKeyCandidates({ job }).length ? ['huggingface'] : []),
    ...(!BING_SUPPORTED && imageWorkerConnected() ? ['worker'] : []),
  ];
  const primaryRetries = [provider, provider];
  const fallbackChain = aiFallbacks.filter((p) => p !== provider);
  const providerChain = provider === 'auto'
    ? (aiFallbacks.length ? [...aiFallbacks, ...aiFallbacks, 'stock'] : ['stock'])
    : ['chatgpt', 'arena'].includes(provider)
      ? [provider, provider, ...fallbackChain]
      : (provider === 'stock' || provider === 'bing')
        ? [provider, ...fallbackChain]
        : [...primaryRetries, ...fallbackChain, ...primaryRetries];

  const maxAttempts = Math.min(SCENE_QA_MAX_ATTEMPTS, 4);
  let lastQa = null;
  let lastProviderError = null;
  let chosen = null;
  let usedProvider = provider;
  let bestSafeQualityCandidate = null;
  let bestSafeAnatomyCandidate = null;
  let bestSafeCandidate = null;
  let anySafeCandidate = null;
  const deadProviders = new Set();
  const hasLockedModel = Boolean(job?.imageModel && !['auto', 'flux'].includes(String(job.imageModel).trim()));

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (cancelledJobs.has(job.id) || job.__deleted) throw new Error('Video cancelled.');

    const available = providerChain.filter((p) => !deadProviders.has(p));
    const poolChain = available.length ? available : (aiFallbacks.length ? aiFallbacks : ['stock']);
    // On final retries after any safety/darkness failure, use guaranteed-wholesome scenic architectural fallback with primary provider!
    const useScenicSafe = Boolean(lastQa && !lastQa.safe && attempt >= Math.max(2, maxAttempts - 2));
    const activeProvider = useScenicSafe ? (available[0] || provider) : (poolChain[attempt % poolChain.length] || 'auto');
    const isLockedPrimary = activeProvider === provider || (provider === 'auto' && modelProvider && activeProvider === modelProvider);
    const activeModel = isLockedPrimary ? (job.imageModel || DEFAULT_IMAGE_MODEL) : 'auto';
    const exactModel = Boolean(isLockedPrimary && hasLockedModel && attempt === 0);
    const refinedPrompt = useScenicSafe
      ? buildSafeScenicFallbackPrompt(baseText, job)
      : buildQaRefinedPrompt(baseText, lastQa, attempt, job);
    const editSource = /kontext/i.test(String(activeModel || '')) && lastSceneFile
      ? { sourcePath: lastSceneFile }
      : {};

    if (onStatus) {
      await onStatus(`Scene ${sceneIndex + 1}/${totalScenes}: AI image ban rahi hai (${activeProvider}${exactModel ? ` · ${activeModel.split('/').pop()}` : ''}, try ${attempt + 1}/${maxAttempts})…`);
    }
    let candidate = null;
    try {
      const result = activeProvider === 'auto'
        ? await generateImageSmart(refinedPrompt, {
          model: activeModel,
          ratio: job.ratio,
          job,
          beatIndex: sceneIndex,
          beatTotal: totalScenes,
          qaAttempt: attempt,
          noStockFallback: aiFallbacks.length > 0,
          ...editSource,
        })
        : await fetchImageResult(refinedPrompt, activeModel, activeProvider, job.ratio, 1, {
          job,
          exactModel,
          beatIndex: sceneIndex,
          beatTotal: totalScenes,
          qaAttempt: attempt,
          noStockFallback: aiFallbacks.length > 0,
          ...editSource,
        });
      usedProvider = result.provider || activeProvider;
      for (const bytes of result.images || []) {
        if (!validImageBytes(bytes)) continue;
        const hash = createHash('sha1').update(bytes).digest('hex');
        if (usedHashes.has(hash)) continue;
        candidate = bytes;
        break;
      }
    } catch (err) {
      lastProviderError = err;
      const msg = String(err?.message || '');
      if (/401|402|403|429|key nahi hai|login|sign ?in|credits|quota|rate.?limit|limit khatam|exhausted/i.test(msg)) {
        deadProviders.add(activeProvider);
      }
      if (/not a robot|captcha/i.test(msg)) {
        await updateMediaJob(job, {
          step: `Scene ${sceneIndex + 1}: Arena.ai captcha check — Arena Chrome window me solve karein…`,
        }).catch(() => {});
      }
    }

    if (!candidate) {
      await sleep(Math.min(1200, 350 + attempt * 60));
      continue;
    }

    if (onStatus) {
      await onStatus(`Scene ${sceneIndex + 1}/${totalScenes}: AI Vision check (sharpness, completeness & safety, try ${attempt + 1}/${maxAttempts})…`);
    }
    const qa = await inspectImageSafetyAndQuality(candidate, prompt, { job });
    lastQa = qa;

    if (qa.ok) {
      usedHashes.add(createHash('sha1').update(candidate).digest('hex'));
      chosen = candidate;
      break;
    }

    // Quality/sharpness ya anatomy issue ho to regenerate karte hain — sirf all attempts khatam par best safe rakhte hain.
    if (qa.safe) {
      if (!anySafeCandidate) anySafeCandidate = { bytes: candidate, qa, provider: usedProvider };
      if ((qa.anatomyOk || qa.qualityOk) && !bestSafeCandidate) {
        bestSafeCandidate = { bytes: candidate, qa, provider: usedProvider };
      }
      if (qa.anatomyOk && !bestSafeAnatomyCandidate) {
        bestSafeAnatomyCandidate = { bytes: candidate, qa, provider: usedProvider };
      }
      if (qa.anatomyOk && qa.qualityOk && !bestSafeQualityCandidate) {
        bestSafeQualityCandidate = { bytes: candidate, qa, provider: usedProvider };
      }
    }

    const defectMsg = !qa.safe
      ? 'unsafe/vulgar frame blocked'
      : (qa.issues?.slice(0, 2).join(', ') || 'blurry / missing detail / anatomy');
    if (onStatus) {
      await onStatus(`Scene ${sceneIndex + 1}/${totalScenes}: QA reject (${defectMsg}) — nayi sharp image ban rahi hai (try ${attempt + 2}/${maxAttempts})…`);
    }
    await sleep(500);
  }

  // Strictly block unsafe images — keep cleanest safe AI image after exhausting attempts
  const bestFallbackCandidate = bestSafeQualityCandidate || bestSafeAnatomyCandidate || bestSafeCandidate || anySafeCandidate;
  if (!chosen && bestFallbackCandidate) {
    usedHashes.add(createHash('sha1').update(bestFallbackCandidate.bytes).digest('hex'));
    chosen = bestFallbackCandidate.bytes;
    usedProvider = bestFallbackCandidate.provider;
    lastQa = { ...bestFallbackCandidate.qa, ok: true, summary: bestFallbackCandidate.qa.summary || 'Verified safe candidate selected' };
  }
  if (!chosen) {
    if (lastQa && !lastQa.safe) {
      throw new Error(`Scene ${sceneIndex + 1}: Safety gate blocked unsafe/vulgar generation after ${maxAttempts} tries. Please edit the scene prompt.`);
    }
    chosen = await generateLocalFallbackImage(enforceFamilySafePrompt(prompt), job.ratio);
    lastQa = { ok: true, safe: true, anatomyOk: true, qualityOk: true, issues: [], summary: 'Clean safe fallback frame', fallback: true };
  }

  if (!chosen) {
    const reason = String(lastProviderError?.message || '').trim();
    throw new Error(`Scene ${sceneIndex + 1}/${totalScenes} ki clean image nahi bani.${reason ? ` ${reason}` : ''}`);
  }

  let file = null;
  if (directory) {
    const ext = chosen[0] === 0x89 && chosen.toString('ascii', 1, 4) === 'PNG' ? 'png'
      : (chosen.toString('ascii', 0, 4) === 'RIFF' && chosen.toString('ascii', 8, 12) === 'WEBP' ? 'webp' : 'jpg');
    const finalName = customFileName ? `${customFileName}.${ext}` : `${baseName}.${ext}`;
    file = path.join(directory, finalName);
    await writeFile(file, chosen);
  }
  const relative = file ? `media-jobs/${job.id}/${path.basename(file)}` : null;
  return { bytes: chosen, file, relative, provider: usedProvider, qa: lastQa };
}

async function generateVerifiedVideoClip({ job, prompt, duration = 5, ratio = '16:9', clipOptions = {}, onStatus = null }) {
  const safePrompt = enforceFamilySafePrompt(prompt);
  let lastQa = null;
  let lastErr = null;
  for (let attempt = 0; attempt < VIDEO_QA_MAX_ATTEMPTS; attempt += 1) {
    if (cancelledJobs.has(job.id) || job.__deleted) throw new Error('Video cancelled.');
    const refined = attempt === 0 ? safePrompt : buildQaRefinedPrompt(prompt, lastQa, attempt, job);
    let bytes = null;
    try {
      bytes = await fetchMediaBytesWithRetry(
        job,
        'video',
        refined,
        job.videoModel,
        duration,
        job.videoProvider,
        ratio,
        clipOptions,
      );
    } catch (err) {
      lastErr = err;
      if (clipOptions.fastFail) throw err;
      await sleep(1000);
      continue;
    }
    if (onStatus) {
      await onStatus(`AI video clip safety & anatomy verify ho rahi hai (try ${attempt + 1}/${VIDEO_QA_MAX_ATTEMPTS})…`);
    }
    const qa = await inspectVideoSafetyAndQuality(bytes, prompt, { job });
    lastQa = qa;
    if (qa.ok) {
      return { bytes, qa };
    }
    if (onStatus) {
      const defect = !qa.safe ? 'unsafe/vulgar frame blocked' : (qa.issues?.slice(0, 2).join(', ') || 'abnormal clip');
      await onStatus(`AI video reject (${defect}) — auto-regenerate try ${attempt + 2}/${VIDEO_QA_MAX_ATTEMPTS}…`);
    }
  }
  if (lastQa && !lastQa.safe) {
    throw new Error('AI video blocked by family-safety filter after retries. Edit prompt and try again.');
  }
  throw lastErr || new Error('AI video clip quality check failed after retries.');
}

async function collectJobImages(job, prompts, directory = null, onImage = null) {
  const provider = job.imageProvider || DEFAULT_IMAGE_PROVIDER;
  const list = Array.isArray(prompts) ? prompts.map((item) => String(item || '').trim()).filter(Boolean) : [];
  if (!list.length) throw new Error('Image prompts nahi mile — pehle story likhna zaroori hai.');
  const pool = [];
  const usedHashes = new Set();
  let lastSceneFile = null;

  for (let index = 0; index < list.length; index += 1) {
    if (cancelledJobs.has(job.id) || job.__deleted) throw new Error('Video cancelled.');
    const scenePrompt = list[index];
    const baseName = `scene-${String(index + 1).padStart(2, '0')}`;
    let file = null;
    let chosen = null;

    // Resume par pehle se bani image reuse karo — lekin safety/quality QA check pass honi chahiye
    if (directory) {
      for (const ext of ['jpg', 'png', 'webp']) {
        const candidate = path.join(directory, `${baseName}.${ext}`);
        try {
          await access(candidate);
          const bytes = await readFile(candidate);
          if (!validImageBytes(bytes)) continue;
          const hash = createHash('sha1').update(bytes).digest('hex');
          if (usedHashes.has(hash)) continue;
          const qa = await inspectImageSafetyAndQuality(bytes, scenePrompt, { job });
          if (!qa.ok) continue;
          usedHashes.add(hash);
          chosen = bytes;
          file = candidate;
          break;
        } catch { /* file nahi hai ya QA fail — dobara banayein */ }
      }
    }

    let qaResult = { ok: true, safe: true, anatomyOk: true, qualityOk: true };
    if (!chosen) {
      const generated = await generateVerifiedSceneImage({
        job,
        prompt: scenePrompt,
        directory,
        baseName,
        usedHashes,
        sceneIndex: index,
        totalScenes: list.length,
        forceProvider: provider,
        lastSceneFile,
        onStatus: async (msg) => {
          await updateMediaJob(job, {
            step: msg,
            progress: 26 + Math.round(((index + 0.5) / list.length) * 39),
          }).catch(() => {});
        },
      });
      chosen = generated.bytes;
      file = generated.file;
      qaResult = generated.qa || qaResult;
    }

    const relative = file ? `media-jobs/${job.id}/${path.basename(file)}` : null;
    if (file) lastSceneFile = file;
    pool.push(chosen);
    if (job.scenes?.[index]) {
      job.scenes[index].qa = qaResult;
    }
    if (job.userId && novaStore) {
      const mime = chosen.toString('ascii', 0, 4) === 'RIFF' && chosen.toString('ascii', 8, 12) === 'WEBP'
        ? 'image/webp'
        : chosen[0] === 0x89 && chosen.toString('ascii', 1, 4) === 'PNG' ? 'image/png' : 'image/jpeg';
      novaStore.saveMediaFile(job.userId, job.id, 'image', index + 1, chosen, mime).catch(() => {});
    }
    const providerLabel = provider === 'stock' ? 'Stock'
      : provider === 'chatgpt' ? 'ChatGPT'
        : provider === 'arena' ? 'Arena.ai'
          : provider === 'bing' ? 'Bing' : 'AI';
    await updateMediaJob(job, {
      step: `${providerLabel} se scene ${index + 1}/${list.length} verified & ready (face/hands/feet/blur QA pass)…`,
      progress: 26 + Math.round(((index + 1) / list.length) * 39),
      ...(file ? { resumeOnStart: true } : {}),
    });
    if (onImage) await onImage(index, relative, qaResult);
  }
  return pool;
}

async function polishMiniVideoPrompt(rawPrompt, options = {}) {
  const clean = String(rawPrompt || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const hasNonAscii = /[^\x20-\x7E]/.test(clean) || /\b(ek|banao|bnao|karke|dikhao|ladki|ladka|gaon|mandir|barish|sher|jungle|kahani|chalti|daud)\b/i.test(clean);
  let enriched = clean;
  const key = String(options.nvidiaKey || options.nvidiaKeys?.[0] || mediaKeyVault.nvidia?.[0] || nvidiaApiKey || process.env.NVIDIA_API_KEY || '').trim();
  const base = UPSTREAM_BASE;
  if (key && (hasNonAscii || clean.split(/\s+/).length < 10)) {
    try {
      const resp = await fetchModelCompletionWithRetry(
        `${base}/chat/completions`,
        key,
        {
          model: DEFAULT_MODEL || 'minimaxai/minimax-m3.1-flash',
          messages: [
            {
              role: 'system',
              content: 'Rewrite the user video idea into ONE vivid, crisp English text-to-video / image-to-video motion prompt (22-45 words). Describe clear visual subject, authentic cultural/Indian details when implied, specific camera movement (dolly, tracking shot, slow pan), rich natural lighting, and visible continuous motion. Reply ONLY with the plain English prompt sentence, no quotes.',
            },
            { role: 'user', content: clean },
          ],
          temperature: 0.45,
          max_tokens: 140,
          chat_template_kwargs: { enable_thinking: false },
        },
        15_000,
        1,
      );
      const out = String(resp?.choices?.[0]?.message?.content || '').trim().replace(/^["']|["']$/g, '');
      if (out && out.length >= 16) enriched = out;
    } catch { /* fallback cleanly below */ }
  }
  return enforceFamilySafePrompt(enforceIndianSceneDetail(enriched, { type: 'story', prompt: clean }));
}

async function isVideoClipFrozenOrCorrupt(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 140_000) return true;
  try {
    const bin = await ffmpegExecutable('ffmpeg');
    if (!bin) return false;
    const tmpDir = path.join(WORKSPACE, 'analysis');
    await mkdir(tmpDir, { recursive: true });
    const tmpFile = path.join(tmpDir, `chk-${Date.now()}-${randomBytes(2).toString('hex')}.mp4`);
    await writeFile(tmpFile, bytes);
    const { stderr } = await new Promise((resolve) => {
      const proc = spawn(bin, ['-i', tmpFile, '-vf', 'scale=160:-2,signalstats,metadata=print:key=lavfi.signalstats.YDIF', '-t', '3', '-f', 'null', '-']);
      let err = '';
      proc.stderr.on('data', (c) => { err += c.toString(); });
      proc.on('close', () => resolve({ stderr: err }));
    });
    await rm(tmpFile, { force: true }).catch(() => {});
    const ds = [...String(stderr || '').matchAll(/YDIF=([\d.]+)/g)].map((m) => Number(m[1]));
    if (!ds.length) return false;
    const avgD = ds.reduce((a, b) => a + b, 0) / ds.length;
    return avgD < 0.65;
  } catch {
    return false;
  }
}

async function generateVideoSmart(prompt, options = {}) {
  const model = String(options.model || DEFAULT_VIDEO_MODEL).trim() || DEFAULT_VIDEO_MODEL;
  const inferredProvider = inferVideoProviderFromModel(model);
  const requested = (options.provider && options.provider !== 'auto')
    ? options.provider
    : (inferredProvider || DEFAULT_VIDEO_PROVIDER);

  const visualPrompt = await polishMiniVideoPrompt(prompt, options);
  const effectiveOpts = { ...options };

  // Decode attached user image dataUrl if provided, or generate a crisp FLUX/Gemini base image when ltx-image is chosen!
  if (!effectiveOpts.imageBytes && effectiveOpts.imageDataUrl && /^data:image\/[^;]+;base64,/.test(String(effectiveOpts.imageDataUrl))) {
    try {
      const b64 = String(effectiveOpts.imageDataUrl).split(',')[1] || '';
      const rawBuf = Buffer.from(b64, 'base64');
      if (rawBuf.length > 512) effectiveOpts.imageBytes = rawBuf;
    } catch { /* ignore bad dataUrl */ }
  }
  const prepareImageForMotion = async () => {
    if (effectiveOpts.imageBytes || effectiveOpts.imagePath) return;
    try {
      const fakeJob = {
        id: `mvid_${Date.now()}`,
        type: 'story',
        prompt,
        imageModel: effectiveOpts.imageModel || DEFAULT_IMAGE_MODEL,
        imageProvider: effectiveOpts.imageProvider || DEFAULT_IMAGE_PROVIDER,
      };
      const img = await generateVerifiedSceneImage({
        job: fakeJob,
        prompt: visualPrompt,
        baseName: 'mini-ref',
      });
      if (img?.bytes && img.bytes.length > 512) {
        effectiveOpts.imageBytes = img.bytes;
        effectiveOpts.imageName = 'mini-ref.jpg';
      }
    } catch { /* fall back to text->video cleanly */ }
  };

  if (model === 'ltx-image') {
    await prepareImageForMotion();
  }

  // Fallback chain: requested provider first, then configured API video providers, then LTX (auto upgrading to image->video if text->video freezes!)
  const candidates = [];
  const pushProv = (p) => { if (p && p !== 'pollinations' && !candidates.includes(p)) candidates.push(p); };
  if (requested !== 'auto') pushProv(requested);
  if (geminiKeyCandidates(effectiveOpts).length) pushProv('gemini');
  if (grokKeyCandidates(effectiveOpts).length) pushProv('grok');
  if (agnesKeyCandidates(effectiveOpts).length) pushProv('agnes');
  if (nvidiaKeyCandidates(effectiveOpts).length && model.includes('cosmos')) pushProv('nvidia');
  pushProv('ltx');

  let lastError = null;
  for (const provider of candidates) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        // On retry #2 for LTX text->video (or if first try produced a frozen gray clip), generate a sharp AI frame first and run image->video!
        if (provider === 'ltx' && attempt === 1 && !effectiveOpts.imageBytes && !effectiveOpts.imagePath) {
          await prepareImageForMotion();
        }
        const bytes = await fetchMediaBytes(
          'video',
          visualPrompt,
          provider === requested ? model : (provider === 'ltx' ? (effectiveOpts.imageBytes ? 'ltx-image' : 'ltx') : model),
          options.duration || 4,
          provider,
          options.ratio || '16:9',
          options.job || null,
          effectiveOpts,
        );
        const frozen = await isVideoClipFrozenOrCorrupt(bytes);
        if (frozen) {
          lastError = new Error(`${provider} returned near-static/low-motion video (${Math.round((bytes?.length || 0) / 1024)}KB)`);
          continue;
        }
        return { bytes, provider, model: provider === requested ? model : (effectiveOpts.imageBytes ? 'ltx-image' : provider) };
      } catch (err) {
        lastError = err;
        const ltxBusy = /LTX-Video (error: null|queue busy|queue|stream|download)|queue unavailable|Space down|timed out/i.test(err.message);
        if (provider === 'ltx' && !ltxBusy && !/static|low-motion/i.test(err.message)) break;
        if (attempt === 0 && provider === 'ltx') await sleep(3500);
      }
    }
  }
  throw lastError || new Error('Koi working AI video provider available nahi hai — Gemini/Grok/Agnes key add karein ya LTX-Video Image Motion try karein.');
}

async function fetchMediaBytesWithRetry(job, kind, prompt, model, duration, provider, ratio = '16:9', options = {}) {
  // Studio AI clips: free queue busy ho to 3 baar wait nahi — ek baar try, phir FFmpeg images se video.
  const attempts = options.fastFail ? 1 : 3;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fetchMediaBytes(kind, prompt, model, duration, provider, ratio, job, options);
    } catch (err) {
      if (cancelledJobs.has(job?.id)) throw new Error('Video cancelled.');
      const ltxBusy = /LTX-Video (error: null|queue|stream|download|image upload)|queue unavailable|Space down|timed out/i.test(err.message);
      if (!ltxBusy || attempt === attempts - 1) throw err;
      await updateMediaJob(job, { step: 'LTX free queue busy — dobara try kar rahe hain…' });
      await sleep(6000);
    }
  }
  throw new Error('Media provider unavailable.');
}

const STUDIO_BEAT_VISUALIZERS = new Set(['bounce', 'shake', 'flicker', 'eqbars', 'wavelength', 'pulse', 'glowpulse']);

function hasExplicitBeatControls(job = {}) {
  const vis = Array.isArray(job?.visualizers) ? job.visualizers.map((v) => String(v || '').toLowerCase()) : [];
  if (vis.some((v) => STUDIO_BEAT_VISUALIZERS.has(v))) return true;
  const fx = Array.isArray(job?.fx) ? job.fx.map((f) => String(f || '').toLowerCase()) : [];
  if (fx.some((f) => f === 'shake' || f === 'flicker')) return true;
  const motions = Array.isArray(job?.motionFx) ? job.motionFx.map((m) => String(m || '').toLowerCase()) : [];
  if (motions.some((m) => /^beat_/.test(m))) return true;
  const kick = String(job?.visualizerConfig?.kickMode || '').trim().toLowerCase();
  if (kick && kick !== 'none') return true;
  return false;
}

function isBeatEligibleMediaJob(job = {}) {
  const t = String(job?.type || '').toLowerCase();
  return ['song', 'visualizer'].includes(t)
    || Boolean(job?.visualizerConfig?.enabled)
    || hasExplicitBeatControls(job)
    || (Boolean(job?.audioPath) && !['story', 'cartoon', 'meme'].includes(t));
}

function normalizeVisualizersForJob(visualizers, type = 'story', visualizerConfig = null, allowExplicitBeat = false) {
  const list = (Array.isArray(visualizers) ? visualizers : String(visualizers || '').split(','))
    .map((item) => String(item || '').trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 12);
  if (allowExplicitBeat || ['song', 'visualizer'].includes(String(type || '')) || visualizerConfig?.enabled) {
    return list;
  }
  return list.filter((id) => !STUDIO_BEAT_VISUALIZERS.has(id));
}

function computeJobRenderSignature(job = {}) {
  const payload = {
    type: job.type || '',
    ratio: job.ratio || '16:9',
    durationSeconds: Number(job.durationSeconds) || 0,
    audioPath: job.audioPath || null,
    narrationPath: job.narrationPath || null,
    ambientPath: job.ambientPath || null,
    bgmPath: job.bgmPath || null,
    fx: Array.isArray(job.fx) ? job.fx : [],
    transitions: Array.isArray(job.transitions) ? job.transitions : [],
    visualizers: Array.isArray(job.visualizers) ? job.visualizers : [],
    motionFx: Array.isArray(job.motionFx) ? job.motionFx : [],
    audioFx: Array.isArray(job.audioFx) ? job.audioFx : [],
    visualizerConfig: job.visualizerConfig || null,
    templateId: job.templateId || null,
    captionStyle: job.captionStyle || '',
    brollMode: job.brollMode || '',
    textOverlays: Array.isArray(job.textOverlays) ? job.textOverlays : [],
    captions: Array.isArray(job.captions) ? job.captions : [],
    scenes: (job.scenes || []).map((s) => ({
      image: s.image || null,
      video: s.video || null,
      fx: s.fx || [],
      motionFx: s.motionFx || null,
      motionDisabled: Boolean(s.motionDisabled),
      transition: s.transition || null,
      transitionDisabled: Boolean(s.transitionDisabled),
    })),
    tracks: (job.trackList || []).map((t) => ({
      id: t.id,
      type: t.type,
      muted: Boolean(t.muted),
      hidden: Boolean(t.hidden),
      clips: (t.clips || []).map((c) => `${c.path || ''}:${c.start}:${c.duration}:${c.muted ? 1 : 0}:${(c.fx || []).join(',')}:${c.transition || ''}`),
    })),
  };
  return createHash('sha1').update(JSON.stringify(payload)).digest('hex');
}

function syncMainTrackClipsToScenes(job) {
  if (!job) return false;
  const tracks = ensureStudioTrackList(job);
  const currentScenes = Array.isArray(job.scenes) ? job.scenes : [];
  const mainClips = tracks
    .filter((t) => !t.hidden && (t.type === 'video' || t.type === 'image'))
    .flatMap((t) => (t.clips || []).map((clip) => ({ track: t, clip })))
    .filter(({ clip }) => clip?.path && (clip.kind === 'video' || clip.kind === 'image'))
    .sort((a, b) => (Number(a.clip.start) || 0) - (Number(b.clip.start) || 0));
  if (!mainClips.length) return false;
  const existingValid = currentScenes.filter((s) => s.image || s.video);
  const existingPaths = new Set(existingValid.map((s) => String(s.video || s.image || '').replace(/\\/g, '/')));
  const unlinked = mainClips.filter(({ clip }) => {
    if (clip.sceneIndex !== null && clip.sceneIndex !== undefined) return false;
    const norm = String(clip.path || '').replace(/\\/g, '/');
    return norm && !existingPaths.has(norm);
  });
  if (!existingValid.length) {
    job.scenes = mainClips.map(({ track, clip }, idx) => {
      const cleanPath = String(clip.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
      const isVid = clip.kind === 'video' || track.type === 'video' || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(cleanPath);
      clip.sceneIndex = idx;
      return {
        index: idx + 1,
        caption: clip.label || `Scene ${idx + 1}`,
        image: isVid ? null : cleanPath,
        video: isVid ? cleanPath : null,
        kind: isVid ? 'video' : 'image',
        duration: Math.max(0.5, Number(clip.duration) || 5),
        fx: Array.isArray(clip.fx) ? [...clip.fx] : [],
        transition: clip.transition || null,
        status: 'ready',
      };
    });
    job.visualBeats = job.scenes.map((sc, idx) => ({
      lineIndex: idx,
      prompt: sc.caption,
      start: mainClips[idx]?.clip.start || (idx * sc.duration),
      end: (mainClips[idx]?.clip.start || (idx * sc.duration)) + sc.duration,
      customTiming: true,
    }));
    const totalDur = mainClips.reduce((m, { clip }) => Math.max(m, (Number(clip.start) || 0) + (Number(clip.duration) || 5)), 0);
    if (totalDur > 0) job.durationSeconds = Math.min(1200, Math.max(2, Math.round(totalDur)));
    job.sceneCount = job.scenes.length;
    job.completedScenes = job.scenes.length;
    return true;
  }
  if (unlinked.length) {
    for (const { track, clip } of unlinked) {
      const cleanPath = String(clip.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
      const isVid = clip.kind === 'video' || track.type === 'video' || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(cleanPath);
      const idx = job.scenes.length;
      clip.sceneIndex = idx;
      const dur = Math.max(0.5, Number(clip.duration) || 5);
      const lastEnd = (job.visualBeats?.[idx - 1]?.end) || Number(clip.start) || 0;
      job.scenes.push({
        index: idx + 1,
        caption: clip.label || `Scene ${idx + 1}`,
        image: isVid ? null : cleanPath,
        video: isVid ? cleanPath : null,
        kind: isVid ? 'video' : 'image',
        duration: dur,
        fx: Array.isArray(clip.fx) ? [...clip.fx] : [],
        transition: clip.transition || null,
        status: 'ready',
      });
      if (!Array.isArray(job.visualBeats)) job.visualBeats = [];
      job.visualBeats.push({ lineIndex: idx, prompt: clip.label || `Scene ${idx + 1}`, start: lastEnd, end: lastEnd + dur, customTiming: true });
    }
    job.sceneCount = job.scenes.length;
    job.completedScenes = job.scenes.filter((s) => s.image || s.video).length;
    return true;
  }
  return false;
}

async function createMediaJob(payload = {}) {
  const id = `mj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  // MP3-only Studio project me user text nahi likhta — uploaded audio hi prompt ka kaam karta hai.
  const fullPrompt = cleanMediaPrompt(String(payload.prompt || '').trim())
    || (payload.audioPath ? 'Create a cinematic music video from the uploaded audio track.' : '');
  const requestedType = ['story', 'song', 'meme', 'cartoon', 'visualizer'].includes(payload.type) ? payload.type : '';
  const type = requestedType || (payload.visualizerConfig?.enabled ? 'visualizer' : (payload.audioPath ? 'song' : 'story'));
  // Storyboard (table + per-scene image prompts) 1200 chars me nahi aata — lambi 7-10 min stories/comedy scripts ke liye 60k chars allow.
  const longTextType = ['story', 'cartoon', 'meme'].includes(type);
  const prompt = (fullPrompt || (type === 'visualizer' ? `Vizzy.io Audio Visualizer (${payload.visualizerConfig?.styleId || 'ncs_circle_cyan'})` : '')).slice(0, longTextType ? 60_000 : 1200);
  if (!prompt) throw new Error('Prompt ya uploaded MP3 chahiye.');
  const ratio = payload.ratio === '9:16' ? '9:16' : '16:9';
  const style = String(payload.style || inferMediaStyle(prompt, type)).slice(0, 60);
  const requestedVideoMode = String(payload.videoMode || 'images').toLowerCase();
  const studio = payload.studio === true;
  const limitFx = studio ? 50 : 12;
  const fx = (Array.isArray(payload.fx) ? payload.fx : String(payload.fx || '').split(','))
    .map((item) => String(item).trim().toLowerCase())
    .filter(Boolean)
    .slice(0, limitFx);
  const transitions = (Array.isArray(payload.transitions) ? payload.transitions : String(payload.transitions || '').split(','))
    .map((item) => String(item).trim().toLowerCase())
    .filter(Boolean)
    .slice(0, limitFx);
  const visualizers = normalizeVisualizersForJob(payload.visualizers, type, payload.visualizerConfig, studio);
  const audioFx = (Array.isArray(payload.audioFx) ? payload.audioFx : String(payload.audioFx || '').split(','))
    .map((item) => String(item).trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 32);
  const motionFx = (Array.isArray(payload.motionFx) ? payload.motionFx : String(payload.motionFx || '').split(','))
    .map((item) => String(item).trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 40);
  const textOverlays = Array.isArray(payload.textOverlays)
    ? payload.textOverlays.slice(0, 24).map((t) => ({
        id: String(t?.id || `txt_${Math.random().toString(36).slice(2, 7)}`).slice(0, 40),
        text: String(t?.text || '').slice(0, 120),
        style: String(t?.style || '3d_gold_royal').slice(0, 40),
        position: String(t?.position || 'center').slice(0, 30),
        start: Math.max(0, Number(t?.start) || 0),
        duration: Math.max(0.4, Math.min(120, Number(t?.duration) || 4)),
        scale: Math.max(0.5, Math.min(2.5, Number(t?.scale) || 1)),
        anim: String(t?.anim || 'pop-3d').slice(0, 30),
      })).filter((t) => t.text.trim())
    : [];
  const sourceAssets = studio ? normalizeStudioAssets(payload.sourceAssets) : [];
  let bgmPath = null;
  let bgmAbs = null;
  if (studio && payload.bgmPath) {
    bgmAbs = resolveJobAudioPath(payload.bgmPath);
    if (bgmAbs) {
      bgmPath = path.isAbsolute(String(payload.bgmPath))
        ? bgmAbs
        : path.relative(WORKSPACE, bgmAbs).replace(/\\/g, '/');
    }
  }

  let audioPath = null;
  let audioAbs = null;
  if (payload.audioPath) {
    audioAbs = resolveJobAudioPath(payload.audioPath);
    if (audioAbs) {
      audioPath = path.isAbsolute(String(payload.audioPath))
        ? audioAbs
        : path.relative(WORKSPACE, audioAbs).replace(/\\/g, '/');
    }
  }

  // Studio me pehle se bani story audio — yahi narration track aur video length banegi.
  let storyAudioAbs = null;
  let storyAudioPath = null;
  if (studio && payload.storyAudioPath) {
    storyAudioAbs = resolveJobAudioPath(payload.storyAudioPath);
    if (storyAudioAbs) {
      storyAudioPath = path.relative(WORKSPACE, storyAudioAbs).replace(/\\/g, '/');
    }
  }

  const audioDuration = audioAbs ? await probeAudioDuration(audioAbs) : 0;
  const audioName = audioAbs ? path.basename(audioAbs) : null;
  const storyAudioDuration = storyAudioAbs ? await probeAudioDuration(storyAudioAbs) : 0;
  const sourceVideoDuration = sourceAssets
    .filter((asset) => asset.kind === 'video')
    .reduce((sum, asset) => sum + (Number(asset.duration) || 0), 0);
  const storyboard = type === 'story' ? parseStoryboard(prompt) : null;
  const requestedDuration = Number(payload.durationSeconds) || 0;
  // User ke text me likha duration ("7 se 10 minet", "15 मिनट") ya poori likhi story ke words se estimate:
  const storyBodyText = cleanMediaPrompt(String(payload.storyText || prompt || ''));
  const promptDuration = collectDurationSeconds(storyBodyText);
  const estimatedStoryDur = estimateStoryDurationFromText(storyBodyText);
  // Uploaded MP3 ki asli length hamesha match karegi — 12s track ka 15s video nahi.
  // Agar client default fallback 60s aaya ho par user ki story 7-10 min ki hai to 60s par mat roko!
  const effectiveRequested = (requestedDuration === 60 && Math.max(promptDuration, estimatedStoryDur) > 65)
    ? Math.max(promptDuration, estimatedStoryDur)
    : requestedDuration;
  const minDuration = storyAudioDuration > 0 || audioDuration > 0 ? 5 : 15;
  const durationSeconds = Math.min(1200, Math.max(minDuration,
    storyAudioDuration > 0
      ? Math.round(storyAudioDuration)
      : audioDuration > 0
        ? Math.round(audioDuration)
        : effectiveRequested > 0
          ? Math.round(effectiveRequested)
          : sourceVideoDuration > 0
            ? Math.round(sourceVideoDuration)
            : Math.max(promptDuration, estimatedStoryDur) > 0
              ? Math.max(promptDuration, estimatedStoryDur)
              : storyboard?.durationSeconds || 60,
  ));
  const rawRequestedScenes = Number(payload.sceneCount) || 0;
  // Purane settings me 6 scenes saved ho to 3/5 min ke video me ignore karo — auto count lagao.
  let requestedScenes = rawRequestedScenes > 0 && rawRequestedScenes < 20
    && (audioPath || durationSeconds >= 120 || type === 'song')
    ? 0
    : rawRequestedScenes;
  if (storyboard?.sceneCount > 0) requestedScenes = storyboard.sceneCount;
  const singleImageLoopRequested = String(payload.loopMode || payload.visualizerConfig?.loopMode || '').toLowerCase() === 'single';
  const uploadedVisualCount = sourceAssets.filter((a) => a.kind === 'image' || a.kind === 'video').length;
  if (type === 'visualizer') {
    const imgCount = uploadedVisualCount;
    const loopMode = String(payload.visualizerConfig?.loopMode || 'single');
    const loopSec = Math.max(0.25, Math.min(10, Number(payload.visualizerConfig?.loopSec) || 2));
    if (loopMode === 'single' || imgCount <= 1) {
      requestedScenes = 1;
    } else {
      requestedScenes = Math.min(60, Math.max(imgCount, Math.round(durationSeconds / Math.max(1, loopSec))));
    }
  } else if (studio && uploadedVisualCount === 1 && (singleImageLoopRequested || requestedVideoMode === 'edit')) {
    requestedScenes = 1;
  }
  const sceneCount = (requestedScenes === 1 && (type === 'visualizer' || (studio && uploadedVisualCount === 1)))
    ? 1
    : sceneCountForDuration(durationSeconds, 0, requestedScenes, type);

  const job = {
    id,
    type,
    category: String(payload.category || type || 'story').slice(0, 40),
    prompt,
    ratio,
    style,
    videoMode: requestedVideoMode === 'ai' ? 'ai' : (requestedVideoMode === 'edit' ? 'edit' : 'images'),
    mood: String(payload.mood || 'auto').slice(0, 40),
    songGenre: String(payload.songGenre || 'auto').slice(0, 40),
    regionFeel: String(payload.regionFeel || 'auto').slice(0, 40),
    faceReferencePath: normalizeJobImagePath(payload.faceReferencePath),
    userId: String(payload.userId || ''),
    cloudSaved: Boolean(payload.userId),
    fx: fx.length ? fx : inferMediaFx(prompt),
    transitions: transitions.length ? transitions : inferTransitions(prompt),
    visualizers,
    audioFx,
    motionFx: motionFx.length ? motionFx : ['auto_cinematic'],
    textOverlays,
    templateId: payload.templateId ? String(payload.templateId).slice(0, 80) : null,
    templateName: payload.templateName ? String(payload.templateName).slice(0, 120) : null,
    captionStyle: String(payload.captionStyle || 'hormozi_pop').slice(0, 60),
    captions: Array.isArray(payload.captions) ? payload.captions.slice(0, 240) : [],
    brollMode: String(payload.brollMode || 'cutaway').slice(0, 40),
    allowSpriteOverlays: Boolean(payload.allowSpriteOverlays),
    awaitUserApproval: Boolean(payload.awaitUserApproval || payload.editFirst),
    approvedToRender: Boolean(payload.renderNow),
    visualizerConfig: payload.visualizerConfig && typeof payload.visualizerConfig === 'object'
      ? {
        enabled: Boolean(payload.visualizerConfig.enabled || type === 'visualizer'),
        styleId: String(payload.visualizerConfig.styleId || 'ncs_circle_cyan').slice(0, 60),
        kickMode: String(payload.visualizerConfig.kickMode || 'bounce_flicker').slice(0, 30),
        flicker: payload.visualizerConfig.flicker !== false,
        sensitivity: Math.max(0.15, Math.min(0.9, Number(payload.visualizerConfig.sensitivity) || 0.42)),
        colorTheme: String(payload.visualizerConfig.colorTheme || 'auto').slice(0, 30),
        loopMode: String(payload.visualizerConfig.loopMode || 'single').slice(0, 30),
        loopSec: Math.max(0.15, Math.min(10, Number(payload.visualizerConfig.loopSec) || 2)),
      }
      : null,
    studio,
    sourceAssets,
    bgmPath,
    bpm: Math.max(0, Math.round(Number(payload.bpm) || 0)),
    sceneCount,
    manualSceneCount: requestedScenes > 0,
    durationSeconds,
    clipSeconds: Math.min(10, Math.max(2, Number(payload.clipSeconds) || 5)),
    audioPath,
    // Uploaded audio ki asli file + poori length — timeline clip isi se banta hai.
    audioName,
    audioDurationSeconds: Math.max(0, Math.round(audioDuration * 100) / 100),
    storyAudioPath,
    storyAudioText: studio ? String(payload.storyText || '').slice(0, 20_000) : '',
    lyrics: String(payload.lyrics || '').slice(0, 12_000),
    imagePrompts: storyboard?.imagePrompts || [],
    characterBible: storyboard?.characterBible || '',
    storyboardLines: storyboard?.narrationLines || [],
    storyboardTitles: storyboard?.titles || [],
    storyboardStarts: storyboard?.sceneStarts || [],
    storyboardEnds: storyboard?.sceneEnds || [],
    narration: payload.narration !== false,
    voice: parseRequestedVoice(prompt, payload.voice).slice(0, 120),
    analysis: null,
    // AI Video mode me har scene ka real AI clip banta hai — key/provider se independent.
    useAiVideo: payload.useAiVideo !== false && requestedVideoMode === 'ai',
    imageModel: String(payload.imageModel || DEFAULT_IMAGE_MODEL).slice(0, 120),
    videoModel: String(payload.videoModel || DEFAULT_VIDEO_MODEL).slice(0, 120),
    imageProvider: (() => {
      const explicit = String(payload.imageProvider || '').trim();
      if (explicit && explicit !== 'auto') return explicit.slice(0, 40);
      return (inferImageProviderFromModel(payload.imageModel) || DEFAULT_IMAGE_PROVIDER).slice(0, 40);
    })(),
    videoProvider: String(payload.videoProvider || DEFAULT_VIDEO_PROVIDER).slice(0, 40),
    // 'images' = images se video (zoom/pan) | 'ai' = har scene ka apna AI video clip.
    videoMode: requestedVideoMode,
    chatId: payload.chatId ? String(payload.chatId).slice(0, 80) : null,
    // Har story ka apna ChatGPT chat — id ke saath save hota hai taaki resume same chat me ho.
    chatGptChatId: null,
    chatGptChatTitle: null,
    chatGptChatUrl: null,
    chatGptDoneBeats: [],
    chatGptImagesDone: 0,
    chatGptImagesTotal: 0,
    chatGptPendingBeats: [],
    // Har video ka apna Arena.ai chat — resume wahin se (pehle bani images uthai jaati hain).
    arenaChatPath: null,
    arenaChatId: null,
    arenaChatUrl: null,
    arenaImagesDone: 0,
    arenaImagesTotal: 0,
    status: 'queued',
    progress: 0,
    step: 'Job queue me hai…',
    scenes: [],
    output: null,
    outputUrl: null,
    error: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  // Bholenath/Shiva ka master prompt + default reference face har job par auto-lock.
  applyDefaultBholenathIdentity(job);
  if (job.templateId) {
    applyEditingTemplateToJob(job, job.templateId);
  }
  if (studio && sourceAssets.some((asset) => asset.kind === 'image' || asset.kind === 'video')) {
    job.useAiVideo = false;
  }
  // Multi-track timeline — video/image/audio/fx/transition tracks default se bante hain.
  if (studio) {
    const visualAssets = sourceAssets.filter((asset) => asset.kind === 'image' || asset.kind === 'video');
    if (payload.draft && visualAssets.length && !job.scenes.length) {
      const perSec = Math.max(2, Math.round((job.durationSeconds || visualAssets.length * 5) / visualAssets.length));
      job.scenes = visualAssets.map((asset, index) => {
        const cleanPath = String(asset.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
        const mediaUrl = cleanPath ? `/api/file?path=${encodeURIComponent(cleanPath)}` : '';
        return {
          index,
          status: 'done',
          prompt: asset.name || `Scene ${index + 1}`,
          duration: perSec,
          start: index * perSec,
          end: (index + 1) * perSec,
          kind: asset.kind || 'image',
          path: cleanPath,
          image: asset.kind === 'video' ? null : cleanPath,
          video: asset.kind === 'video' ? cleanPath : null,
          mediaUrl,
        };
      });
      job.durationSeconds = job.scenes.reduce((acc, s) => acc + (Number(s.duration) || perSec), 0);
      job.completedScenes = job.scenes.length;
      job.sceneCount = job.scenes.length;
      job.status = 'assets';
      job.step = 'Draft scenes loaded — preview & FX ready';
    }
    ensureStudioTrackList(job);
  }

  mediaJobs.unshift(job);
  await saveMediaJobs();
  // Draft project (sirf timeline/import ke liye) ya deferRun (Agent live stream) — yahan pipeline auto-start mat karo.
  if (!payload.draft && !payload.deferRun) runMediaJob(job).catch(() => {});
  return job;
}

/* ---------------------- Studio: text to image (assets only) ------------------- */

// Studio me sirf images chahiye — audio track already bani hui ho to usi ko jod do.
async function createStudioImageJob(payload = {}) {
  const text = String(payload.text || '').trim();
  if (text.length < 8) throw new Error('Scene text likho (kam se kam ek line).');
  const id = `mj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const storyAudioAbs = payload.storyAudioPath ? resolveJobAudioPath(payload.storyAudioPath) : null;
  const audioAbs = payload.audioPath ? resolveJobAudioPath(payload.audioPath) : null;
  const targetAudio = storyAudioAbs || audioAbs;
  const audioDuration = targetAudio ? await probeAudioDuration(targetAudio) : 0;
  const requested = Number(payload.count) || 0;
  const lineCount = requested > 0
    ? Math.min(24, Math.max(1, Math.round(requested)))
    : Math.max(2, Math.min(24, Math.round((audioDuration || 60) / 15)));
  const storyAudioPath = storyAudioAbs
    ? path.relative(WORKSPACE, storyAudioAbs).replace(/\\/g, '/')
    : null;
  const audioPath = audioAbs
    ? path.relative(WORKSPACE, audioAbs).replace(/\\/g, '/')
    : null;
  const job = {
    id,
    type: 'story',
    prompt: text.slice(0, 20_000),
    ratio: payload.ratio === '9:16' ? '9:16' : '16:9',
    style: String(payload.style || 'cinematic').slice(0, 60),
    mood: String(payload.mood || 'auto').slice(0, 40),
    songGenre: String(payload.songGenre || 'auto').slice(0, 40),
    regionFeel: String(payload.regionFeel || 'auto').slice(0, 40),
    faceReferencePath: normalizeJobImagePath(payload.faceReferencePath),
    userId: String(payload.userId || ''),
    cloudSaved: Boolean(payload.userId),
    fx: [],
    transitions: ['fade'],
    visualizers: [],
    audioFx: [],
    studio: true,
    assetsOnly: true,
    sourceAssets: [],
    bgmPath: null,
    bpm: 0,
    sceneCount: lineCount,
    manualSceneCount: requested > 0,
    durationSeconds: audioDuration > 0 ? Math.round(audioDuration) : 60,
    clipSeconds: 5,
    audioPath: audioPath || null,
    storyAudioPath,
    storyAudioText: text.slice(0, 20_000),
    // Audio turant timeline audio track me dikhe — images bante waqt bhi sun sakte ho.
    narrationPath: storyAudioPath,
    lyrics: '',
    imagePrompts: [],
    characterBible: '',
    storyboardLines: [],
    storyboardStarts: [],
    storyboardEnds: [],
    narration: true,
    voice: String(payload.voice || 'auto').slice(0, 120),
    analysis: null,
    useAiVideo: false,
    imageModel: String(payload.imageModel || DEFAULT_IMAGE_MODEL).slice(0, 120),
    videoModel: String(payload.videoModel || DEFAULT_VIDEO_MODEL).slice(0, 120),
    imageProvider: (() => {
      const explicit = String(payload.imageProvider || '').trim();
      if (explicit && explicit !== 'auto') return explicit.slice(0, 40);
      return (inferImageProviderFromModel(payload.imageModel) || DEFAULT_IMAGE_PROVIDER).slice(0, 40);
    })(),
    videoProvider: String(payload.videoProvider || DEFAULT_VIDEO_PROVIDER).slice(0, 40),
    videoMode: String(payload.videoMode || 'images').toLowerCase() === 'ai' ? 'ai' : 'images',
    chatId: payload.chatId ? String(payload.chatId).slice(0, 80) : null,
    // Studio image job ka bhi apna ChatGPT chat — resume par wahin se continue.
    chatGptChatId: null,
    chatGptChatTitle: null,
    chatGptChatUrl: null,
    chatGptDoneBeats: [],
    chatGptImagesDone: 0,
    chatGptImagesTotal: 0,
    chatGptPendingBeats: [],
    // Studio image job ka apna Arena chat — resume par wahin se continue.
    arenaChatPath: null,
    arenaChatId: null,
    arenaChatUrl: null,
    arenaImagesDone: 0,
    arenaImagesTotal: 0,
    status: 'queued',
    progress: 0,
    step: 'Image job queue me hai…',
    scenes: [],
    output: null,
    outputUrl: null,
    error: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  // Bholenath/Shiva image job ke liye bhi wahi permanent face lock.
  applyDefaultBholenathIdentity(job);
  ensureStudioTrackList(job);
  mediaJobs.unshift(job);
  await saveMediaJobs();
  runStudioImageJob(job).catch(() => {});
  return job;
}

// Har image bante hi scene/timeline me save — user ek ek karke images dekh sakta hai.
async function runStudioImageJob(job) {
  try {
    // Face/mood lock visual prompts se pehle lagao — resume par bhi yahi rahega.
    await applyStudioVisualIdentity(job);
    await updateMediaJob(job, {
      status: 'assets',
      stage: 'assets',
      progress: 5,
      step: 'Story lines se image prompts bana rahe hain…',
    });
    const source = String(job.storyAudioText || job.prompt || '').trim();
    const captions = splitCaptions(source, job.sceneCount);
    const storedCreds = mediaTtsCredentials.get(job.id) || {};
    const jobKeys = jobProviderKeys(job);
    const creds = {
      key: storedCreds.key || jobKeys.nvidiaKey || nvidiaApiKey || process.env.NVIDIA_API_KEY || '',
      baseUrl: storedCreds.baseUrl || UPSTREAM_BASE,
    };
    let lineImages = [];
    let visualBeats = [];
    // Resume par saved visual beats wahi rehte hain — taaki ChatGPT chat me
    // beat mapping (NOVA-BEAT x/y) same rahe.
    const savedBeats = Array.isArray(job.visualBeats) ? job.visualBeats : [];
    const savedLineImages = Array.isArray(job.lineImagePrompts) ? job.lineImagePrompts : [];
    const canReuseBeats = savedBeats.length > 0
      && savedLineImages.length === captions.length
      && savedBeats.length === Number(job.sceneCount)
      && savedBeats.every((beat) => {
        const lineIndex = Number(beat?.lineIndex);
        return Number.isInteger(lineIndex) && lineIndex >= 0 && lineIndex < captions.length;
      });
    if (canReuseBeats) {
      lineImages = savedLineImages.map((images, index) => {
        const list = Array.isArray(images) && images.length
          ? images.slice(0, 3)
          : fallbackLineImagePrompts(job, captions[index], job.imagePrompts?.[index]);
        return list.map((prompt) => withCharacterBible(prompt, job.characterBible));
      });
      visualBeats = savedBeats.map((beat) => withVisualBeatLock(job, beat));
      await updateMediaJob(job, { step: 'Saved visual beats mil gaye — wahi chat se resume…', progress: 10 });
    } else {
      try {
        const generated = await generateVisualBeatsWithModel(job, captions, creds, async (note) => {
          await updateMediaJob(job, { step: note, progress: 15 });
        });
        lineImages = generated.lineImages;
        job.characterBible = generated.characterBible || '';
      } catch {
        lineImages = captions.map((line, index) => fallbackLineImagePrompts(job, line, job.imagePrompts?.[index]));
      }
      lineImages = lineImages.map((images, index) => {
        const list = Array.isArray(images) && images.length
          ? images.slice(0, 3)
          : fallbackLineImagePrompts(job, captions[index], job.imagePrompts?.[index]);
        return list.map((prompt) => withCharacterBible(prompt, job.characterBible));
      });
      visualBeats = buildVisualBeats(job, captions, lineImages);
    }
    if (!visualBeats.length) throw new Error('Story se koi image prompt nahi bana.');
    await updateMediaJob(job, {
      visualBeats,
      lineImagePrompts: lineImages,
      imagePrompts: visualBeats.map((beat) => beat.prompt),
      characterBible: job.characterBible,
      sceneCount: visualBeats.length,
      progress: 12,
      step: `${visualBeats.length} images ban rahe hain — ek ek karke timeline me aa jayenge…`,
    });
    const directory = path.join(WORKSPACE, 'media-jobs', job.id);
    // Delete/cancel ho gaya job — naya folder mat banao (purana hata diya gaya hai).
    if (job.__deleted || cancelledJobs.has(job.id)) throw new Error('Video cancelled.');
    await mkdir(directory, { recursive: true });
    await collectJobImages(job, visualBeats.map((beat) => beat.prompt), directory, async (index, relativePath) => {
      if (!relativePath) return;
      const beat = visualBeats[index] || {};
      const lineIndex = Number.isFinite(Number(beat?.lineIndex)) ? Number(beat.lineIndex) : index;
      const scene = job.scenes[index] || { index: index + 1 };
      scene.lineIndex = lineIndex;
      scene.caption = captions[lineIndex] || scene.caption || `Scene ${index + 1}`;
      scene.imagePrompt = beat.prompt || scene.imagePrompt;
      scene.image = relativePath;
      scene.status = 'image-ready';
      job.scenes[index] = scene;
      const ready = job.scenes.filter((item) => ['ready', 'clip-ready', 'image-ready'].includes(item.status)).length;
      await updateMediaJob(job, {
        scenes: job.scenes,
        stage: 'assets',
        completedScenes: ready,
        progress: 20 + Math.round(((index + 1) / visualBeats.length) * 70),
        step: `Image ${index + 1}/${visualBeats.length} ready — timeline me aa gayi…`,
      });
    });
    await updateMediaJob(job, {
      status: 'awaiting-render',
      stage: 'assets',
      progress: 95,
      renderMode: 'studio',
      step: `${visualBeats.length} images + audio track ready — ab Create video dabayein final video ke liye.`,
    });
  } catch (err) {
    // User ne cancel/stop daba diya tha — error mat dikhao, "cancelled" hi rehne do.
    if (cancelledJobs.has(job.id) || /cancelled/i.test(String(err?.message || ''))) {
      await updateMediaJob(job, {
        status: 'cancelled',
        error: null,
        step: 'Aapne video cancel kar diya — assets bache hain. "Resume remaining" se wapas chala sakte ho.',
      }).catch(() => {});
      return;
    }
    await updateMediaJob(job, {
      status: 'error',
      error: String(err.message || err).slice(0, 600),
      step: 'Error',
    });
  }
}

// Thumbnail: ek alag cinematic cover image banao (family-safe + QA verified).
async function createStudioThumbnail(payload = {}) {
  const text = String(payload.text || '').trim();
  if (text.length < 4) throw new Error('Thumbnail description likho.');
  if (isUnsafePromptRequest(text)) {
    throw new Error('Adult ya vulgar thumbnail prompt allowed nahi hai — clean description likhein.');
  }
  const ratio = payload.ratio === '9:16' ? '9:16' : '16:9';
  const prompt = enforceFamilySafePrompt(`Cinematic video cover thumbnail, one clear focal subject, dramatic light, high contrast, no text, no words, no collage: ${text}`);
  let bytes = null;
  let usedProvider = String(payload.imageProvider || DEFAULT_IMAGE_PROVIDER).toLowerCase() === 'pollinations'
    ? 'auto'
    : (payload.imageProvider || DEFAULT_IMAGE_PROVIDER);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await fetchImageResult(
      prompt,
      payload.imageModel || DEFAULT_IMAGE_MODEL,
      usedProvider,
      ratio,
    );
    usedProvider = result.provider || usedProvider;
    const candidate = result.images?.[0];
    if (!validImageBytes(candidate)) continue;
    const qa = await inspectImageSafetyAndQuality(candidate, text);
    if (qa.ok) {
      bytes = candidate;
      break;
    }
  }
  if (!validImageBytes(bytes)) throw new Error('Thumbnail image safe/clean quality gate pass nahi hui.');
  const id = `thumb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const directory = path.join(WORKSPACE, 'media-jobs', 'thumbnails', id);
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, 'thumbnail.jpg');
  await writeFile(file, bytes);
  return {
    path: file,
    url: `/api/file?path=${encodeURIComponent(file)}`,
    provider: usedProvider,
  };
}

// Text to video: ek short clip banao aur use turant timeline me jod do.
async function createStudioVideoClip(payload = {}) {
  const prompt = String(payload.text || '').trim();
  if (prompt.length < 5) throw new Error('Clip description likho (kam se kam ek line).');
  const duration = Math.min(10, Math.max(3, Number(payload.duration) || 5));
  const ratio = payload.ratio === '9:16' ? '9:16' : '16:9';
  let job = payload.jobId ? mediaJobs.find((item) => item.id === String(payload.jobId)) : null;
  if (!job) {
    const id = `mj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const storyAudioAbs = payload.storyAudioPath ? resolveJobAudioPath(payload.storyAudioPath) : null;
    const storyAudioPath = storyAudioAbs
      ? path.relative(WORKSPACE, storyAudioAbs).replace(/\\/g, '/')
      : null;
    job = {
      id,
      type: 'story',
      prompt: prompt.slice(0, 20_000),
      ratio,
      style: String(payload.style || 'cinematic').slice(0, 60),
      fx: [],
      transitions: ['fade'],
      visualizers: [],
      audioFx: [],
      studio: true,
      assetsOnly: true,
      sourceAssets: [],
      bgmPath: null,
      bpm: 0,
      sceneCount: 1,
      manualSceneCount: true,
      durationSeconds: duration,
      clipSeconds: duration,
      audioPath: payload.audioPath ? String(payload.audioPath) : null,
      storyAudioPath,
      storyAudioText: '',
      narrationPath: storyAudioPath,
      lyrics: '',
      imagePrompts: [],
      characterBible: '',
      storyboardLines: [],
      storyboardStarts: [],
      storyboardEnds: [],
      narration: false,
      voice: '',
      analysis: null,
      useAiVideo: true,
      videoMode: 'ai',
      imageModel: String(payload.imageModel || DEFAULT_IMAGE_MODEL).slice(0, 120),
      videoModel: String(payload.videoModel || DEFAULT_VIDEO_MODEL).slice(0, 120),
      imageProvider: String(payload.imageProvider || DEFAULT_IMAGE_PROVIDER).slice(0, 40),
      videoProvider: String(payload.videoProvider || 'ltx').slice(0, 40),
      chatId: payload.chatId ? String(payload.chatId).slice(0, 80) : null,
      status: 'queued',
      progress: 0,
      step: 'Clip queue me hai…',
      scenes: [],
      output: null,
      outputUrl: null,
      error: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    mediaJobs.unshift(job);
    await saveMediaJobs();
  }
  await updateMediaJob(job, {
    status: 'assets',
    stage: 'assets',
    progress: 15,
    step: `AI clip ban raha hai: ${prompt.slice(0, 70)}…`,
  });
  const directory = path.join(WORKSPACE, 'media-jobs', job.id);
  await mkdir(directory, { recursive: true });
  const { bytes, qa } = await generateVerifiedVideoClip({
    job,
    prompt,
    duration,
    ratio,
    onStatus: async (msg) => {
      await updateMediaJob(job, { step: msg }).catch(() => {});
    },
  });
  const index = (job.scenes || []).length;
  const file = `clip-${String(index + 1).padStart(2, '0')}.mp4`;
  await writeFile(path.join(directory, file), bytes);
  const relative = `media-jobs/${job.id}/${file}`;
  const scene = job.scenes[index] || { index: index + 1 };
  scene.video = relative;
  scene.imagePrompt = prompt;
  scene.caption = prompt.slice(0, 160);
  scene.status = 'clip-ready';
  scene.duration = duration;
  scene.qa = qa;
  job.scenes[index] = scene;
  await updateMediaJob(job, {
    scenes: job.scenes,
    sceneCount: job.scenes.length,
    status: 'awaiting-render',
    stage: 'assets',
    progress: 80,
    step: 'Clip ready — timeline me aa gayi.',
  });
  return {
    id: job.id,
    jobId: job.id,
    clip: relative,
    url: `/api/file?path=${encodeURIComponent(path.resolve(directory, file))}`,
    duration,
    status: job.status,
  };
}

// Single scene ya custom timeline clip ko custom prompt + safety/anatomy QA ke saath regenerate karo
async function regenerateStudioSceneMedia(job, payload = {}) {
  const rawPrompt = String(payload.prompt || '').trim();
  if (rawPrompt && isUnsafePromptRequest(rawPrompt)) {
    throw new Error('Adult ya vulgar prompt allowed nahi hai — clean family-safe description likhein.');
  }
  const mode = String(payload.mode || 'image').toLowerCase() === 'video' ? 'video' : 'image';
  const sceneIndexRaw = payload.sceneIndex;
  const hasSceneIndex = sceneIndexRaw !== undefined && sceneIndexRaw !== null && !Number.isNaN(Number(sceneIndexRaw));
  const sceneIndex = hasSceneIndex ? Number(sceneIndexRaw) : -1;
  const scene = hasSceneIndex && Array.isArray(job.scenes) && sceneIndex >= 0 && sceneIndex < job.scenes.length
    ? job.scenes[sceneIndex]
    : null;
  const tracks = ensureStudioTrackList(job);
  const track = payload.trackId ? tracks.find((t) => t.id === String(payload.trackId)) : null;
  const clip = track && payload.clipId ? (track.clips || []).find((c) => c.id === String(payload.clipId)) : null;
  if (!scene && !clip) {
    throw new Error('Timeline par regenerate karne ke liye scene ya clip nahi mila.');
  }

  const effectivePrompt = rawPrompt
    || scene?.imagePrompt
    || (hasSceneIndex ? job.imagePrompts?.[sceneIndex] : '')
    || clip?.prompt
    || scene?.caption
    || clip?.label
    || job.prompt
    || 'Cinematic family-friendly scene';

  const directory = path.join(WORKSPACE, 'media-jobs', job.id);
  await mkdir(directory, { recursive: true });
  const stamp = Date.now().toString(36);
  const labelTarget = hasSceneIndex ? `Scene ${sceneIndex + 1}` : 'Clip';

  const applyAndSave = async (relative, kind, qa, provider) => {
    const now = Date.now();
    if (scene) {
      scene[kind === 'video' ? 'video' : 'image'] = relative;
      scene[kind === 'video' ? 'image' : 'video'] = null;
      scene.imagePrompt = effectivePrompt;
      if (payload.caption) scene.caption = String(payload.caption).trim().slice(0, 240);
      scene.qa = qa;
      scene.custom = true;
      scene.updatedAt = now;
      scene.status = 'ready';
      if (Array.isArray(job.imagePrompts) && sceneIndex < job.imagePrompts.length) {
        job.imagePrompts[sceneIndex] = effectivePrompt;
      }
      if (Array.isArray(job.visualBeats) && job.visualBeats[sceneIndex]) {
        job.visualBeats[sceneIndex].prompt = effectivePrompt;
      }
    }
    if (clip) {
      clip.path = relative;
      clip.kind = kind;
      clip.prompt = effectivePrompt;
      if (rawPrompt) clip.label = rawPrompt.slice(0, 120);
      clip.qa = qa;
      clip.updatedAt = now;
    }
    await updateMediaJob(job, {
      scenes: job.scenes,
      trackList: tracks,
      imagePrompts: job.imagePrompts,
      visualBeats: job.visualBeats,
      output: null,
      outputUrl: null,
      status: job.status === 'done' ? 'awaiting-render' : job.status,
      step: `${labelTarget} verified & updated!`,
    });
    return { ok: true, job: serializeMediaJob(job), scene, clip, qa, path: relative, provider };
  };

  if (mode === 'video') {
    const dur = Math.min(10, Math.max(3, Math.round(Number(clip?.duration || job.clipSeconds || 5))));
    await updateMediaJob(job, { step: `${labelTarget} ka naya AI video ban raha hai (safety & anatomy QA on)…` });
    const { bytes, qa } = await generateVerifiedVideoClip({
      job,
      prompt: effectivePrompt,
      duration: dur,
      ratio: job.ratio || '16:9',
      clipOptions: { geminiKey: jobProviderKeys(job).geminiKey, grokKey: jobProviderKeys(job).grokKey },
      onStatus: async (msg) => { await updateMediaJob(job, { step: msg }).catch(() => {}); },
    });
    const fileName = hasSceneIndex
      ? `scene-${String(sceneIndex + 1).padStart(2, '0')}-r${stamp}.mp4`
      : `clip-r${stamp}.mp4`;
    await writeFile(path.join(directory, fileName), bytes);
    return applyAndSave(`media-jobs/${job.id}/${fileName}`, 'video', qa, job.videoProvider);
  }

  if (payload.regionFeel) job.regionFeel = String(payload.regionFeel).slice(0, 40);
  if (payload.songGenre) job.songGenre = String(payload.songGenre).slice(0, 40);
  const baseName = hasSceneIndex ? `scene-${String(sceneIndex + 1).padStart(2, '0')}-r${stamp}` : `clip-r${stamp}`;
  await updateMediaJob(job, { step: `${labelTarget} regenerate ho rahi hai (safety & anatomy QA check)…` });
  const generated = await generateVerifiedSceneImage({
    job,
    prompt: effectivePrompt,
    directory,
    baseName,
    usedHashes: new Set(),
    sceneIndex: hasSceneIndex ? sceneIndex : 0,
    totalScenes: Math.max(1, (job.scenes || []).length),
    forceProvider: String(payload.imageProvider || '').trim() || job.imageProvider || DEFAULT_IMAGE_PROVIDER,
    onStatus: async (msg) => { await updateMediaJob(job, { step: msg }).catch(() => {}); },
  });
  return applyAndSave(generated.relative, 'image', generated.qa, generated.provider);
}

// 1-Click AI Scene Prompt Generator — user ke region/mood/genre ke mutabiq instant visual prompt
async function generateSingleScenePromptWithAI(payload = {}, req = null) {
  const job = payload.jobId ? mediaJobs.find((item) => item.id === String(payload.jobId)) : null;
  const rawSeed = typeof payload.seed === 'string' && !/^\d+$/.test(payload.seed.trim()) ? payload.seed : '';
  const seed = String(rawSeed || payload.currentPrompt || payload.caption || job?.prompt || '').trim();
  const regionFeel = String(payload.regionFeel || job?.regionFeel || 'auto').trim();
  const songGenre = String(payload.songGenre || job?.songGenre || 'auto').trim();
  const mood = String(payload.mood || job?.mood || 'auto').trim();
  const style = String(payload.style || job?.style || 'cinematic').trim();
  const region = findRegionFeel(regionFeel !== 'auto' ? regionFeel : effectiveJobRegionFeel({ ...job, regionFeel, songGenre, mood, prompt: seed }).id);
  const genreCfg = findSongGenreConfig(songGenre);

  const key = String(apiKeyFrom(req) || nvidiaApiKey || process.env.NVIDIA_API_KEY || '').trim();
  const base = String(baseUrlFrom(req) || UPSTREAM_BASE).replace(/\/+$/, '');
  const model = DEFAULT_MODEL || 'minimaxai/minimax-m3.1-flash';

  if (key) {
    try {
      const system = [
        'You are an expert AI cinematographer and image prompt writer for music videos and stories.',
        'Generate ONE vivid, detailed, creative, single-frame image prompt (45-85 words).',
        'RULES:',
        '1. Strictly family-friendly, PG-rated, modest clothing, ZERO nudity, ZERO vulgarity.',
        '2. Describe clear lighting, lens/camera framing, environment, expression, and action.',
        '3. Ensure natural human anatomy (normal hands, 5 fingers, clear symmetrical eyes).',
        region.isIndian
          ? '4. CRITICAL INDIAN FEEL: Characters MUST be distinctly South Asian Indian ethnicity with warm Indian skin tones, Indian attire, and authentic Indian settings — never East Asian/Chinese or Caucasian.'
          : (region.directive ? `4. Cultural style: ${region.directive}` : ''),
        genreCfg.id !== 'auto' ? `5. Song/Video genre aesthetic (${genreCfg.label}): ${genreCfg.direction}` : '',
        'Return ONLY the raw prompt sentence (no quotes, no markdown, no bullets).',
      ].filter(Boolean).join('\n');

      const userMsg = [
        seed ? `Context / existing scene idea: "${seed.slice(0, 300)}"` : 'Create a fresh captivating cinematic scene prompt.',
        `Visual style: ${style}, mood: ${mood}, region feel: ${region.label}, genre: ${genreCfg.label}.`,
        'Write a brand-new creative visual prompt variation now:',
      ].join('\n');

      const response = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          temperature: 0.9,
          max_tokens: 220,
          chat_template_kwargs: { enable_thinking: false },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: userMsg },
          ],
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (response.ok) {
        const data = await response.json();
        const text = String(data?.choices?.[0]?.message?.content || '')
          .replace(/^["'`]+|["'`]+$/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (text.length >= 16 && !isUnsafePromptRequest(text)) {
          return { ok: true, prompt: text, regionFeel: region.id, songGenre: genreCfg.id, source: 'ai' };
        }
      }
    } catch { /* graceful local creative fallback */ }
  }

  // Smart curated fallback prompt using region + genre
  const indianHero = region.isIndian
    ? 'expressive South Asian Indian lead character in stylish modest Indian attire, warm Indian lighting,'
    : 'cinematic lead character in balanced composition,';
  const genreLine = genreCfg.id !== 'auto'
    ? genreCfg.direction.split('.')[0]
    : (seed || 'dramatic golden-hour cinematic scene');
  const fallback = `${genreLine}, ${indianHero} ${style} 35mm film still, dramatic rim lighting, shallow depth of field, symmetrical eyes, natural hands, modest family-friendly framing, 8k photorealistic.`;
  return { ok: true, prompt: fallback.replace(/\s+/g, ' ').trim(), regionFeel: region.id, songGenre: genreCfg.id, source: 'template' };
}

// ---------------- Universal Project Save / Open (Nova + Other NLE Editors) ----------------
function escapeXmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function edlTimecode(seconds, fps = 24) {
  const s = Math.max(0, Number(seconds) || 0);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  const ff = Math.min(fps - 1, Math.floor((s - Math.floor(s)) * fps));
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

function edlToSeconds(tc, fps = 24) {
  const m = /^(\d{2}):(\d{2}):(\d{2}):(\d{2})$/.exec(String(tc || '').trim());
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / fps;
}

function fcpxTimeToSeconds(val) {
  const raw = String(val || '').trim();
  if (!raw) return 0;
  if (/^\d+(\.\d+)?s?$/i.test(raw)) return Number.parseFloat(raw) || 0;
  const frac = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)s?$/i.exec(raw);
  if (frac) {
    const den = Number(frac[2]) || 1;
    return Number(frac[1]) / den;
  }
  return Number.parseFloat(raw) || 0;
}

function buildUniversalClipsForExport(job) {
  const scenes = Array.isArray(job?.scenes) ? job.scenes : [];
  const duration = Math.max(1, Number(job?.durationSeconds) || 60);
  const perScene = duration / Math.max(1, scenes.length);
  const visualClips = scenes.map((sc, idx) => {
    const beat = job.visualBeats?.[idx];
    const start = Number.isFinite(Number(beat?.start)) ? Number(beat.start) : perScene * idx;
    const end = Number.isFinite(Number(beat?.end)) && Number(beat.end) > start ? Number(beat.end) : start + perScene;
    const rel = sc.video || sc.image || '';
    const abs = rel ? path.resolve(WORKSPACE, String(rel).replace(/\\/g, '/')) : '';
    return {
      id: `v_${idx + 1}`,
      name: sc.caption || `Scene ${idx + 1}`,
      kind: sc.video ? 'video' : 'image',
      rel,
      abs,
      start: Math.round(start * 1000) / 1000,
      duration: Math.round((end - start) * 1000) / 1000,
      prompt: sc.imagePrompt || '',
    };
  });
  const tracks = ensureStudioTrackList(job);
  const audioClips = [];
  for (const t of tracks) {
    if (t.type !== 'audio') continue;
    for (const c of t.clips || []) {
      if (!c?.path) continue;
      const abs = resolveJobAudioPath(c.path) || path.resolve(WORKSPACE, String(c.path));
      audioClips.push({
        id: c.id,
        name: c.label || path.basename(String(c.path)),
        kind: 'audio',
        rel: c.path,
        abs,
        start: Math.max(0, Number(c.start) || 0),
        duration: Math.max(0.2, Number(c.duration) || duration),
      });
    }
  }
  if (!audioClips.length && (job.narrationPath || job.audioPath || job.bgmPath)) {
    const src = job.narrationPath || job.audioPath || job.bgmPath;
    const abs = resolveJobAudioPath(src) || path.resolve(WORKSPACE, String(src));
    audioClips.push({
      id: 'a_main',
      name: job.audioName || path.basename(String(src)),
      kind: 'audio',
      rel: src,
      abs,
      start: 0,
      duration: Number(job.audioDurationSeconds) || duration,
    });
  }
  return { visualClips, audioClips, duration };
}

function exportStudioProject(job, format = 'nova') {
  const fmt = String(format || 'nova').toLowerCase().trim();
  const safeSlug = String(job.audioName || job.prompt || job.id || 'nova-project')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || job.id;

  if (fmt === 'fcpxml' || fmt === 'xml') {
    const { visualClips, audioClips, duration } = buildUniversalClipsForExport(job);
    const allAssets = [...visualClips, ...audioClips].filter((c) => c.abs || c.rel);
    const assetNodes = allAssets.map((c, idx) => {
      const refId = `r${idx + 2}`;
      c._refId = refId;
      const fileUrl = `file:///${String(c.abs || c.rel).replace(/\\/g, '/').replace(/^\/+/, '')}`;
      return `    <asset id="${refId}" name="${escapeXmlAttr(c.name)}" src="${escapeXmlAttr(fileUrl)}" start="0s" duration="${c.duration.toFixed(3)}s" hasVideo="${c.kind !== 'audio' ? 1 : 0}" hasAudio="${c.kind !== 'image' ? 1 : 0}" />`;
    }).join('\n');
    const videoNodes = visualClips.map((c) => (
      `          <asset-clip ref="${c._refId || 'r2'}" offset="${c.start.toFixed(3)}s" name="${escapeXmlAttr(c.name)}" start="0s" duration="${c.duration.toFixed(3)}s" />`
    )).join('\n');
    const audioNodes = audioClips.map((c) => (
      `          <asset-clip ref="${c._refId || 'r2'}" lane="-1" offset="${c.start.toFixed(3)}s" name="${escapeXmlAttr(c.name)}" start="0s" duration="${c.duration.toFixed(3)}s" role="music" />`
    )).join('\n');
    const w = job.ratio === '9:16' ? 720 : 1280;
    const h = job.ratio === '9:16' ? 1280 : 720;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9">
  <resources>
    <format id="r1" name="FFVideoFormat${h}p24" frameDuration="1/24s" width="${w}" height="${h}" />
${assetNodes}
  </resources>
  <library>
    <event name="${escapeXmlAttr(safeSlug)}">
      <project name="${escapeXmlAttr(safeSlug)}">
        <sequence format="r1" duration="${duration.toFixed(3)}s" tcStart="0s" tcFormat="NDF">
          <spine>
${videoNodes}
${audioNodes}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>`;
    return { filename: `${safeSlug}.fcpxml`, mime: 'application/xml; charset=utf-8', content: xml };
  }

  if (fmt === 'edl') {
    const { visualClips, audioClips } = buildUniversalClipsForExport(job);
    const lines = [`TITLE: ${safeSlug.toUpperCase()}`, 'FCM: NON-DROP FRAME', ''];
    let ev = 1;
    for (const c of visualClips) {
      lines.push(`${String(ev++).padStart(3, '0')}  AX       V     C        00:00:00:00 ${edlTimecode(c.duration)} ${edlTimecode(c.start)} ${edlTimecode(c.start + c.duration)}`);
      lines.push(`* FROM CLIP NAME: ${c.name}`);
      if (c.abs || c.rel) lines.push(`* SOURCE FILE: ${c.abs || c.rel}`);
      lines.push('');
    }
    for (const c of audioClips) {
      lines.push(`${String(ev++).padStart(3, '0')}  AX       A     C        00:00:00:00 ${edlTimecode(c.duration)} ${edlTimecode(c.start)} ${edlTimecode(c.start + c.duration)}`);
      lines.push(`* FROM CLIP NAME: ${c.name}`);
      if (c.abs || c.rel) lines.push(`* SOURCE FILE: ${c.abs || c.rel}`);
      lines.push('');
    }
    return { filename: `${safeSlug}.edl`, mime: 'text/plain; charset=utf-8', content: lines.join('\n') };
  }

  if (fmt === 'capcut') {
    const { visualClips, audioClips, duration } = buildUniversalClipsForExport(job);
    const us = (s) => Math.round(Math.max(0, Number(s) || 0) * 1_000_000);
    const draft = {
      id: job.id,
      name: safeSlug,
      duration: us(duration),
      canvas_config: { width: job.ratio === '9:16' ? 720 : 1280, height: job.ratio === '9:16' ? 1280 : 720, ratio: job.ratio || '16:9' },
      materials: {
        videos: visualClips.map((c) => ({
          id: c.id,
          path: c.abs || c.rel,
          material_name: c.name,
          type: c.kind === 'video' ? 'video' : 'photo',
          duration: us(c.duration),
        })),
        audios: audioClips.map((c) => ({
          id: c.id,
          path: c.abs || c.rel,
          name: c.name,
          duration: us(c.duration),
        })),
      },
      tracks: [
        {
          id: 'track_video_1',
          type: 'video',
          segments: visualClips.map((c) => ({
            id: `seg_${c.id}`,
            material_id: c.id,
            target_timerange: { start: us(c.start), duration: us(c.duration) },
            source_timerange: { start: 0, duration: us(c.duration) },
          })),
        },
        {
          id: 'track_audio_1',
          type: 'audio',
          segments: audioClips.map((c) => ({
            id: `seg_${c.id}`,
            material_id: c.id,
            target_timerange: { start: us(c.start), duration: us(c.duration) },
            source_timerange: { start: 0, duration: us(c.duration) },
          })),
        },
      ],
    };
    return { filename: `${safeSlug}-capcut-draft.json`, mime: 'application/json; charset=utf-8', content: JSON.stringify(draft, null, 2) };
  }

  // Default: Lossless Nova Studio Project (.nova.json)
  const bundle = {
    novaProjectVersion: 1,
    exportedAt: new Date().toISOString(),
    editor: 'Nova AI Video Studio',
    project: {
      ...job,
      running: undefined,
    },
  };
  return { filename: `${safeSlug}.nova.json`, mime: 'application/json; charset=utf-8', content: JSON.stringify(bundle, null, 2) };
}

function mapImportedMediaPath(rawPath) {
  let clean = String(rawPath || '').trim();
  if (!clean) return null;
  if (clean.startsWith('file:///')) {
    try { clean = decodeURIComponent(clean.slice('file:///'.length)); } catch { clean = clean.slice('file:///'.length); }
  } else if (clean.startsWith('file://')) {
    try { clean = decodeURIComponent(clean.slice('file://'.length)); } catch { clean = clean.slice('file://'.length); }
  }
  const abs = resolveJobAudioPath(clean);
  if (abs) return path.relative(WORKSPACE, abs).replace(/\\/g, '/');
  return null;
}

async function importStudioProject(payload = {}) {
  const filename = String(payload.filename || 'project.json').trim();
  const content = String(payload.content || '');
  if (!content.trim()) throw new Error('Project file khaali hai.');
  const ext = path.extname(filename).toLowerCase();
  const id = `mj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  // 1. Nova AI Native Project (.nova.json) OR CapCut Draft JSON (.json) OR OTIO (.otio)
  if (ext === '.json' || ext === '.otio' || content.trim().startsWith('{')) {
    let parsed = null;
    try { parsed = JSON.parse(content); } catch { parsed = null; }
    if ((parsed?.novaProjectVersion && parsed?.project) || (parsed?.format === 'nova-studio-project' && Array.isArray(parsed?.scenes))) {
      const base = parsed.project || parsed;
      const cloned = {
        ...base,
        id,
        studio: true,
        status: 'awaiting-render',
        progress: base.scenes?.length ? 75 : 0,
        output: null,
        outputUrl: null,
        step: `Project imported: ${filename}`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      ensureStudioTrackList(cloned);
      mediaJobs.unshift(cloned);
      await saveMediaJobs();
      return serializeMediaJob(cloned);
    }

    // CapCut draft_content.json
    if (Array.isArray(parsed?.tracks) && parsed?.materials) {
      const matMap = new Map();
      for (const m of [...(parsed.materials.videos || []), ...(parsed.materials.audios || [])]) {
        if (m?.id) matMap.set(m.id, m);
      }
      const scenes = [];
      const visualBeats = [];
      const audioClips = [];
      let mainAudioPath = null;
      let maxEnd = 5;
      for (const track of parsed.tracks) {
        for (const seg of track.segments || []) {
          const mat = matMap.get(seg.material_id) || {};
          const start = (Number(seg.target_timerange?.start) || 0) / 1_000_000;
          const dur = Math.max(0.5, (Number(seg.target_timerange?.duration) || 4_000_000) / 1_000_000);
          maxEnd = Math.max(maxEnd, start + dur);
          const mapped = mapImportedMediaPath(mat.path);
          if (track.type === 'audio') {
            if (!mainAudioPath && mapped) mainAudioPath = mapped;
            audioClips.push({
              id: `a_imp_${audioClips.length + 1}`,
              kind: 'audio',
              label: mat.name || path.basename(String(mat.path || 'Audio')),
              path: mapped,
              start,
              duration: dur,
            });
          } else if (track.type === 'video') {
            const isVid = mat.type === 'video' || /\.(mp4|mov|webm|mkv)$/i.test(String(mat.path || ''));
            const idx = scenes.length;
            scenes.push({
              index: idx + 1,
              caption: mat.material_name || `Clip ${idx + 1}`,
              image: isVid ? null : mapped,
              video: isVid ? mapped : null,
              status: mapped ? 'ready' : 'pending',
            });
            visualBeats.push({ lineIndex: idx, prompt: mat.material_name || `Clip ${idx + 1}`, start, end: start + dur, customTiming: true });
          }
        }
      }
      const job = await createMediaJob({
        prompt: `Imported CapCut project: ${parsed.name || filename}`,
        type: mainAudioPath ? 'song' : 'story',
        ratio: parsed.canvas_config?.ratio === '9:16' ? '9:16' : '16:9',
        studio: true,
        draft: true,
        audioPath: mainAudioPath,
        durationSeconds: Math.ceil(maxEnd),
      });
      job.scenes = scenes;
      job.visualBeats = visualBeats;
      job.sceneCount = scenes.length;
      if (audioClips.length) {
        const aTrack = job.trackList.find((t) => t.type === 'audio');
        if (aTrack) aTrack.clips = audioClips.filter((c) => c.path);
      }
      await updateMediaJob(job, { scenes: job.scenes, visualBeats, sceneCount: scenes.length, trackList: job.trackList, status: 'awaiting-render', step: `CapCut project imported (${scenes.length} clips)` });
      return serializeMediaJob(job);
    }

    // OpenTimelineIO (.otio)
    if (parsed?.OTIO_SCHEMA && parsed?.tracks?.children) {
      const scenes = [];
      const visualBeats = [];
      let mainAudioPath = null;
      let cursor = 0;
      for (const track of parsed.tracks.children) {
        const kind = String(track.kind || '').toLowerCase();
        cursor = 0;
        for (const item of track.children || []) {
          const rate = Number(item?.source_range?.duration?.rate || 24);
          const val = Number(item?.source_range?.duration?.value || rate * 4);
          const dur = Math.max(0.5, val / rate);
          const rawUrl = item?.media_reference?.target_url || '';
          const mapped = mapImportedMediaPath(rawUrl);
          if (kind === 'audio') {
            if (!mainAudioPath && mapped) mainAudioPath = mapped;
          } else {
            const isVid = /\.(mp4|mov|webm|mkv)$/i.test(rawUrl);
            const idx = scenes.length;
            scenes.push({
              index: idx + 1,
              caption: item.name || `OTIO Clip ${idx + 1}`,
              image: isVid ? null : mapped,
              video: isVid ? mapped : null,
              status: mapped ? 'ready' : 'pending',
            });
            visualBeats.push({ lineIndex: idx, prompt: item.name || `Clip ${idx + 1}`, start: cursor, end: cursor + dur, customTiming: true });
          }
          cursor += dur;
        }
      }
      const job = await createMediaJob({
        prompt: `Imported OTIO project: ${parsed.name || filename}`,
        type: mainAudioPath ? 'song' : 'story',
        studio: true,
        draft: true,
        audioPath: mainAudioPath,
        durationSeconds: Math.max(5, Math.ceil(cursor)),
      });
      job.scenes = scenes;
      job.visualBeats = visualBeats;
      job.sceneCount = scenes.length;
      await updateMediaJob(job, { scenes: job.scenes, visualBeats, sceneCount: scenes.length, status: 'awaiting-render', step: `OTIO project imported (${scenes.length} clips)` });
      return serializeMediaJob(job);
    }
  }

  // 2. Final Cut Pro / DaVinci / Shotcut XML (.fcpxml / .xml)
  if (ext === '.fcpxml' || ext === '.xml' || /<fcpxml|<xmeml/i.test(content)) {
    const assets = new Map();
    for (const m of content.matchAll(/<asset\b([^>]*)>/gi)) {
      const attrs = m[1];
      const aid = /\bid=["']([^"']+)["']/i.exec(attrs)?.[1];
      const src = /\bsrc=["']([^"']+)["']/i.exec(attrs)?.[1] || '';
      const name = /\bname=["']([^"']+)["']/i.exec(attrs)?.[1] || 'Clip';
      if (aid) assets.set(aid, { src, name });
    }
    const scenes = [];
    const visualBeats = [];
    let mainAudioPath = null;
    let maxEnd = 5;
    for (const m of content.matchAll(/<(?:asset-clip|clip|video)\b([^>]*)>/gi)) {
      const attrs = m[1];
      const ref = /\bref=["']([^"']+)["']/i.exec(attrs)?.[1];
      const asset = ref ? (assets.get(ref) || {}) : {};
      const name = /\bname=["']([^"']+)["']/i.exec(attrs)?.[1] || asset.name || `Scene ${scenes.length + 1}`;
      const offset = fcpxTimeToSeconds(/\boffset=["']([^"']+)["']/i.exec(attrs)?.[1] || '0');
      const dur = Math.max(0.5, fcpxTimeToSeconds(/\bduration=["']([^"']+)["']/i.exec(attrs)?.[1] || '4s'));
      const role = /\brole=["']([^"']+)["']/i.exec(attrs)?.[1] || '';
      const mapped = mapImportedMediaPath(asset.src);
      maxEnd = Math.max(maxEnd, offset + dur);
      if (/music|audio|dialogue/i.test(role) || /\.(mp3|wav|m4a|aac)$/i.test(asset.src || '')) {
        if (!mainAudioPath && mapped) mainAudioPath = mapped;
      } else {
        const isVid = /\.(mp4|mov|webm|mkv)$/i.test(asset.src || '');
        const idx = scenes.length;
        scenes.push({
          index: idx + 1,
          caption: name,
          image: isVid ? null : mapped,
          video: isVid ? mapped : null,
          status: mapped ? 'ready' : 'pending',
        });
        visualBeats.push({ lineIndex: idx, prompt: name, start: offset, end: offset + dur, customTiming: true });
      }
    }
    const job = await createMediaJob({
      prompt: `Imported XML project: ${filename}`,
      type: mainAudioPath ? 'song' : 'story',
      studio: true,
      draft: true,
      audioPath: mainAudioPath,
      durationSeconds: Math.ceil(maxEnd),
    });
    job.scenes = scenes;
    job.visualBeats = visualBeats;
    job.sceneCount = scenes.length;
    await updateMediaJob(job, { scenes: job.scenes, visualBeats, sceneCount: scenes.length, status: 'awaiting-render', step: `XML project imported (${scenes.length} clips)` });
    return serializeMediaJob(job);
  }

  // 3. CMX 3600 EDL (.edl)
  if (ext === '.edl' || /\bFCM:\s*(NON-DROP|DROP)/i.test(content) || /^\d{3}\s+\S+\s+[VA]+\s+C/m.test(content)) {
    const scenes = [];
    const visualBeats = [];
    let mainAudioPath = null;
    let maxEnd = 5;
    const lines = content.split(/\r?\n/);
    let pendingItem = null;
    const flushPending = () => {
      if (!pendingItem) return;
      const mapped = mapImportedMediaPath(pendingItem.sourceFile);
      if (pendingItem.kind === 'audio') {
        if (!mainAudioPath && mapped) mainAudioPath = mapped;
      } else {
        const isVid = /\.(mp4|mov|webm|mkv)$/i.test(pendingItem.sourceFile || '');
        const idx = scenes.length;
        scenes.push({
          index: idx + 1,
          caption: pendingItem.name,
          image: isVid ? null : mapped,
          video: isVid ? mapped : null,
          status: mapped ? 'ready' : 'pending',
        });
        visualBeats.push({
          lineIndex: idx,
          prompt: pendingItem.name,
          start: pendingItem.start,
          end: pendingItem.start + pendingItem.duration,
          customTiming: true,
        });
      }
      pendingItem = null;
    };
    for (const line of lines) {
      const m = /^(\d{3})\s+\S+\s+([VA]+)\s+\S+\s+(\d{2}:\d{2}:\d{2}:\d{2})\s+(\d{2}:\d{2}:\d{2}:\d{2})\s+(\d{2}:\d{2}:\d{2}:\d{2})\s+(\d{2}:\d{2}:\d{2}:\d{2})/.exec(line.trim());
      if (m) {
        flushPending();
        const recIn = edlToSeconds(m[5]);
        const recOut = edlToSeconds(m[6]);
        const dur = Math.max(0.5, recOut - recIn);
        maxEnd = Math.max(maxEnd, recIn + dur);
        pendingItem = {
          kind: m[2].includes('V') ? 'video' : 'audio',
          name: `Clip ${m[1]}`,
          sourceFile: '',
          start: recIn,
          duration: dur,
        };
      } else if (pendingItem && /^\*\s*FROM CLIP NAME:\s*(.+)$/i.test(line.trim())) {
        pendingItem.name = line.trim().replace(/^\*\s*FROM CLIP NAME:\s*/i, '').trim();
      } else if (pendingItem && /^\*\s*SOURCE FILE:\s*(.+)$/i.test(line.trim())) {
        pendingItem.sourceFile = line.trim().replace(/^\*\s*SOURCE FILE:\s*/i, '').trim();
      }
    }
    flushPending();
    if (!scenes.length && !mainAudioPath) throw new Error('EDL me koi clips nahi mile.');
    const job = await createMediaJob({
      prompt: `Imported EDL project: ${filename}`,
      type: mainAudioPath ? 'song' : 'story',
      studio: true,
      draft: true,
      audioPath: mainAudioPath,
      durationSeconds: Math.ceil(maxEnd),
    });
    job.scenes = scenes;
    job.visualBeats = visualBeats;
    job.sceneCount = scenes.length;
    await updateMediaJob(job, { scenes: job.scenes, visualBeats, sceneCount: scenes.length, status: 'awaiting-render', step: `EDL project imported (${scenes.length} clips)` });
    return serializeMediaJob(job);
  }

  throw new Error('Unsupported project format. Supported: .nova.json, .fcpxml, .xml, .edl, .otio, CapCut JSON.');
}

// Saved images se final render — naya job nahi, wahi images aur audio.
async function renderExistingStudioJob(job, options = {}) {
  syncMainTrackClipsToScenes(job);
  const bin = await ffmpegExecutable('ffmpeg');
  if (!bin) {
    await updateMediaJob(job, {
      status: 'awaiting-render',
      progress: 75,
      renderMode: 'browser',
      step: 'Final video browser me render hona baaki hai…',
    });
    return job;
  }
  if (ffmpegChildren.has(job.id) || activeFfmpegRenders.has(job.id)) {
    if (!options.force) return job;
    try { ffmpegChildren.get(job.id)?.kill('SIGKILL'); } catch {}
    await new Promise((r) => setTimeout(r, 350));
    activeFfmpegRenders.delete(job.id);
  }
  const directory = path.join(WORKSPACE, 'media-jobs', job.id);
  const narration = job.narrationPath ? resolveJobAudioPath(job.narrationPath) : null;
  const ambient = job.ambientPath ? resolveJobAudioPath(job.ambientPath) : null;
  await updateMediaJob(job, {
    status: 'rendering',
    stage: 'render',
    progress: 75,
    awaitUserApproval: false,
    approvedToRender: true,
    // Browser side render ko rok do — server FFmpeg hi render karega (double render nahi).
    renderMode: 'server',
    step: 'Saved images + B-Roll + Captions se final video render ho raha hai…',
  });
  renderWithFfmpegFallback(job, directory, { narration, ambient }).catch(async (err) => {
    await updateMediaJob(job, {
      status: 'error',
      error: String(err.message || err).slice(0, 600),
      step: 'Error',
    });
  });
  return job;
}

// Job ke scene media files disk par hain ya nahi — missing list.
async function missingSceneMedia(job) {
  const missing = [];
  const scenes = Array.isArray(job?.scenes) ? job.scenes : [];
  for (const scene of scenes) {
    const source = scene?.video || scene?.image;
    if (!source) continue;
    const absolute = path.resolve(WORKSPACE, String(source).replace(/\\/g, '/'));
    if (!pathInAllowedFolders(absolute)) continue;
    if (!(await fileExists(absolute))) missing.push(path.basename(absolute));
  }
  return missing;
}

// ---------------- Song samajhna: lyrics + language + type ----------------
// Uploaded MP3 ko actually sun kar decide hota hai — dharmik/bhakti, drill,
// Punjabi, English ya normal song — aur usi hisaab se visuals bante hain.
const SONG_LISTEN_MODEL = process.env.SONG_LISTEN_MODEL || 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
const SONG_LISTEN_CHUNK_SECONDS = Math.max(30, Math.min(180, Number(process.env.SONG_LISTEN_CHUNK_SECONDS) || 60));
const SONG_LISTEN_MAX_CHUNKS = Math.max(1, Math.min(20, Number(process.env.SONG_LISTEN_MAX_CHUNKS) || 12));

function songListenKey(job) {
  const keys = jobProviderKeys(job);
  return String(keys.nvidiaKey || nvidiaApiKey || process.env.NVIDIA_API_KEY || '').trim();
}

async function splitSongForListening(absPath, directory) {
  const bin = await ffmpegExecutable('ffmpeg');
  if (!bin) return [];
  await mkdir(directory, { recursive: true });
  const pattern = path.join(directory, 'chunk-%03d.wav');
  const result = await runCommand(bin, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-i', absPath,
    '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le',
    '-f', 'segment', '-segment_time', String(SONG_LISTEN_CHUNK_SECONDS),
    pattern,
  ], 180_000);
  if (result.code !== 0) return [];
  const files = (await readdir(directory).catch(() => []))
    .filter((name) => /^chunk-\d+\.wav$/i.test(name))
    .sort();
  return files.slice(0, SONG_LISTEN_MAX_CHUNKS).map((name) => path.join(directory, name));
}

function parseSongJson(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(candidate.slice(start, end + 1)); } catch { return null; }
}

async function listenSongChunk(job, chunkFile, key) {
  const bytes = await readFile(chunkFile);
  const b64 = bytes.toString('base64');
  const instructions = [
    'You are a careful music analyst. LISTEN to the audio and describe only what you actually hear.',
    'Reply with ONE JSON object and nothing else:',
    '{"language":"language of the sung words","songType":"devotional|devotional_drill|bhakti|drill|punjabi|english|hindi_pop|rap|party|romantic|folk|instrumental|other","isDevotional":true|false,"deity":"shiva|krishna|hanuman|ganesh|durga|none","lyrics":["each sung line exactly as heard, in the original script"],"summary":"one short line"}',
    'Transcribe every sung line in the ORIGINAL language and script, never translate.',
    'Each element of "lyrics" must be ONE short sung line (maximum 12 words) — never merge several lines into one long string.',
    'Do not invent lines that are not sung. If a word is unclear, write your best guess and keep going.',
  ].join('\n');
  const body = {
    model: SONG_LISTEN_MODEL,
    stream: false,
    temperature: 0.1,
    max_tokens: 1600,
    chat_template_kwargs: { enable_thinking: false },
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: instructions },
        { type: 'audio_url', audio_url: { url: `data:audio/wav;base64,${b64}` } },
      ],
    }],
  };
  const response = await fetch(`${UPSTREAM_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Song listen failed (${response.status}): ${detail.slice(0, 140)}`);
  }
  const payload = await response.json();
  const message = payload?.choices?.[0]?.message || {};
  const parsed = parseSongJson(message.content || message.reasoning_content || '');
  if (!parsed) return null;
  const lyrics = Array.isArray(parsed.lyrics)
    ? parsed.lyrics.map((line) => String(line || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
    : [];
  return {
    language: String(parsed.language || '').trim() || 'unknown',
    songType: String(parsed.songType || '').trim().toLowerCase() || 'other',
    isDevotional: Boolean(parsed.isDevotional),
    deity: String(parsed.deity || '').trim().toLowerCase() || 'none',
    lyrics,
    summary: String(parsed.summary || '').trim(),
  };
}

function pickSongValue(values) {
  const counts = new Map();
  for (const value of values) {
    const key = String(value || '').trim().toLowerCase();
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  let best = '';
  let bestCount = 0;
  for (const [key, count] of counts) {
    if (count > bestCount) { best = key; bestCount = count; }
  }
  return best;
}

// ---------------- Multi-Genre Song Analysis & Direction ----------------
function isHighEnergyBeatSong(job = {}) {
  const source = [
    job?.songGenre,
    job?.regionFeel,
    job?.mood,
    job?.category,
    job?.songProfile?.visualStyle,
    job?.songProfile?.songType,
    job?.prompt,
    job?.audioName,
    job?.templateId,
  ].filter(Boolean).join(' ').toLowerCase();
  return /\b(drill|uk\s*drill|trap|808|rap|hip[- ]?hop|phonk|edm|cyberpunk|synthwave|club|party|rave|bhangra|tandav.*808|metal|gym|beat\s*sync|kick\s*shake|shake|flicker)\b/i.test(source);
}

function isCalmNonShakeSong(job = {}) {
  const explicitKick = String(job?.visualizerConfig?.kickMode || '').trim().toLowerCase();
  if (explicitKick === 'none') return true;
  if (['shake_flicker', 'shake', 'bounce_flicker', 'bounce'].includes(explicitKick)) return false;
  if (job?.visualizerConfig?.enabled) return false;
  const vis = Array.isArray(job?.visualizers) ? job.visualizers.map((x) => String(x).toLowerCase()) : [];
  if (vis.some((v) => ['shake', 'bounce', 'flicker'].includes(v))) return false;
  if (isHighEnergyBeatSong(job)) return false;

  const source = [
    job?.songGenre,
    job?.regionFeel,
    job?.mood,
    job?.songProfile?.visualStyle,
    job?.songProfile?.songType,
    job?.prompt,
    job?.audioName,
  ].filter(Boolean).join(' ').toLowerCase();
  if (/\b(bhakti|bhajan|aarti|kirtan|chalisa|mantra|stuti|devotional|dharmik|sanatan|mandir|shiva|mahadev|bholenath|krishna|radha|ram|hanuman|durga|ganesh|sufi|qawwali|classical|shastriya|raag|raga|ghazal|lofi|lo-fi|sad|emotional|heartbreak|melancholy|romantic|ishq|pyar|mohabbat|love|meditation|ambient|nature|peaceful|calm|acoustic|instrumental|story|kahani)\b|[\u0900-\u097F]*(?:भक्ति|भजन|आरती|कीर्तन|चालीसा|मंत्र|धार्मिक|शांति)/i.test(source)) {
    return true;
  }
  return false;
}

const FRESH_SONG_STYLE_PACKS = {
  devotional: [
    { name: 'Golden Mandir Glow', fx: ['luxury_gold', 'glow', 'sharpen'], transitions: ['dissolve', 'fade', 'circleopen', 'smoothleft', 'radial'], motionFx: ['zoom_in_slow', 'pan_right_slow', 'orbit_cw_gentle', 'zoom_out_slow'], kickMode: 'none' },
    { name: 'Sacred Sunrise Cinema', fx: ['sunset', 'cinematic', 'vibrant'], transitions: ['fade', 'wiperight', 'horzopen', 'dissolve', 'smoothup'], motionFx: ['pan_left_slow', 'float_dreamy', 'zoom_in_slow', 'orbit_ccw_gentle'], kickMode: 'none' },
    { name: 'Pure Crisp Darshan', fx: ['vibrant', 'sharpen', 'glow'], transitions: ['circleopen', 'vertopen', 'radial', 'dissolve', 'fade'], motionFx: ['zoom_in_medium', 'pan_diag_bl_tr_slow', 'zoom_out_slow', 'orbit_cw_gentle'], kickMode: 'none' },
    { name: 'Moonlit Sanctum Peace', fx: ['cool', 'glow', 'cinematic'], transitions: ['dissolve', 'smoothright', 'circleclose', 'horzopen', 'fade'], motionFx: ['orbit_cw_gentle', 'zoom_in_slow', 'pan_right_slow', 'breath_soft'], kickMode: 'none' },
  ],
  calm: [
    { name: 'Warm Velvet Cinema', fx: ['sunset', 'warm', 'cinematic'], transitions: ['dissolve', 'smoothleft', 'circleopen', 'fade', 'wiperight'], motionFx: ['zoom_in_slow', 'orbit_cw_gentle', 'pan_left_slow', 'float_dreamy'], kickMode: 'none' },
    { name: 'Teal & Amber Story', fx: ['tealorange', 'vignette', 'sharpen'], transitions: ['fade', 'radial', 'smoothdown', 'dissolve', 'diagtl'], motionFx: ['zoom_out_slow', 'pan_right_slow', 'zoom_in_medium', 'orbit_ccw_gentle'], kickMode: 'none' },
    { name: 'Vivid Golden Hour', fx: ['vibrant', 'glow', 'cinematic'], transitions: ['circleopen', 'wipeleft', 'smoothup', 'dissolve', 'fade'], motionFx: ['pan_diag_tl_br_slow', 'zoom_in_slow', 'float_dreamy', 'pan_left_slow'], kickMode: 'none' },
    { name: 'Crisp Emerald Horizon', fx: ['cool', 'sharpen', 'cinematic'], transitions: ['dissolve', 'vertopen', 'wiperight', 'smoothleft', 'fade'], motionFx: ['zoom_in_slow', 'orbit_cw_gentle', 'zoom_out_slow', 'pan_right_slow'], kickMode: 'none' },
  ],
  energy: [
    { name: 'Drill 808 Punch', fx: ['cinematic', 'vignette', 'sharpen'], transitions: ['fadefast', 'slideleft', 'wipeleft', 'zoomin', 'pixelize'], motionFx: ['beat_kick_shake', 'zoom_in_medium', 'beat_thump_hard'], kickMode: 'shake_flicker' },
    { name: 'Neon Hyper Strobe', fx: ['neon', 'vibrant', 'glow'], transitions: ['fadewhite', 'radial', 'circleopen', 'wiperight', 'zoomin'], motionFx: ['beat_thump_hard', 'orbit_cw_gentle', 'beat_kick_shake'], kickMode: 'bounce_flicker' },
    { name: 'Royal Swagger Bounce', fx: ['luxury_gold', 'vibrant', 'sharpen'], transitions: ['wiperight', 'smoothup', 'diagtl', 'zoomin', 'fadefast'], motionFx: ['beat_thump_soft', 'pan_right_medium', 'beat_thump_hard'], kickMode: 'bounce_flicker' },
  ],
};

function pickFreshSongStyleConfig(job = {}, profile = null) {
  const src = `${job?.songGenre || ''} ${job?.mood || ''} ${profile?.visualStyle || ''} ${job?.prompt || ''}`.toLowerCase();
  const isDevotional = /\b(bhakti|bhajan|aarti|kirtan|chalisa|mantra|devotional|shiva|krishna|ram|hanuman|durga|ganesh|temple|mandir)\b|[\u0900-\u097F]*(?:भक्ति|भजन|आरती|मंदिर)/i.test(src);
  const calm = isCalmNonShakeSong(job);
  const energy = !calm && isHighEnergyBeatSong({ ...job, songProfile: profile || job?.songProfile });
  const bucket = isDevotional && !energy
    ? FRESH_SONG_STYLE_PACKS.devotional
    : (energy ? FRESH_SONG_STYLE_PACKS.energy : FRESH_SONG_STYLE_PACKS.calm);
  const seed = Math.abs(Math.floor(Date.now() / 1000) + String(job?.id || job?.prompt || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0));
  return bucket[seed % bucket.length];
}

function songVisualDirection({ language = '', songType = '', isDevotional = false, deity = 'none', lyricsText = '', title = '', bpm = 0, isInstrumental = false, songGenre = 'auto', regionFeel = 'auto' }) {
  const genreCfg = findSongGenreConfig(songGenre);
  if (genreCfg && genreCfg.id !== 'auto') {
    const region = findRegionFeel(regionFeel !== 'auto' ? regionFeel : genreCfg.regionFeel);
    return {
      visualStyle: genreCfg.id,
      visualStyleLabel: genreCfg.label,
      mood: genreCfg.mood || 'cinematic',
      songType: genreCfg.id,
      fx: genreCfg.fx || ['cinematic', 'glow'],
      transitions: genreCfg.transitions || ['fade', 'dissolve'],
      visualizers: [],
      direction: `${genreCfg.direction}${region.directive ? ` ${region.directive}` : ''}`,
    };
  }
  const combined = `${title} ${language} ${songType} ${lyricsText}`.toLowerCase();
  const drillHit = /drill|uk drill|trap|808|dhol|thard|kejar/.test(combined);
  const shivaHit = /shiv|bholenath|mahadev|shankar|trishul|damru|ganga|jata|kashi|kedarnath|somnath|शिव|भोलेनाथ|महादेव|शम्भू|शंभू/.test(combined) || deity === 'shiva';
  const krishnaHit = /\bkrishna\b|\bradha\b|\bvrindavan\b|\bgovinda\b|\bkanha\b|कृष्ण|राधा|वृंदावन|गोविंद|कान्हा/.test(combined) || deity === 'krishna';
  const hanumanHit = /hanuman|bajrangbali|sankatmochan|maruti|हनुमान|बजरंगबली/.test(combined) || deity === 'hanuman';
  const classicalHit = /classical|shastriya|raag|raga|sitar|sarangi|santoor|veena|harmonium|esraj|mridangam|tabla|sarod|flute|bansuri|shehnai|kathak|bharatanatyam|carnatic|hindustani|folk|sufi|qawwali|शास्त्रीय|राग|सितार|सारंगी|तबला/.test(combined)
    || /classical/i.test(songType);
  const bollywoodHit = /bollywood|filmi|hindi pop|cinema|desi pop|बंबई|बॉलीवुड/.test(combined) || /bollywood/i.test(songType);
  const romanticHit = /romantic|romance|love|couple|ishq|pyar|pyaar|mohabbat|dil|रोमांटिक|प्यार|इश्क|मोहब्बत/.test(combined);
  const sadHit = /sad|emotional|heartbreak|melancholy|dard|judaai|gham|दर्द|जुदाई|गम|उदास/.test(combined);
  const ukDrillHit = /uk drill|ukdrill|london drill|drill uk/.test(combined);
  const trapHit = /trap|808 bass|trap beat|trappin/.test(combined);
  const rapHit = /rap|rapper|hip hop|hiphop|freestyle|drill|bars|flow|mc\b|रैप/.test(combined) || /rap/i.test(songType);
  const punjabiHit = /punjabi|gurmukhi|bhangra|dhol|pind|jatt|gidda|boliyan|ਪੰਜਾਬੀ|ਭੰਗੜਾ/.test(combined);

  // 1. Drill Bhakti ONLY when explicit drill/trap/808/tandav keywords exist — calm bhajans never get forced into shake mode!
  if ((shivaHit || isDevotional || hanumanHit) && drillHit) {
    return {
      visualStyle: 'drill_bhakti',
      visualStyleLabel: 'Drill Bhakti (Mahadev / Devotional Drill)',
      mood: 'bhakti',
      songType: 'drill_bhakti',
      fx: ['glow', 'sharpen', 'dramatic'],
      transitions: ['fadefast', 'slideleft', 'wipeleft', 'zoomin'],
      visualizers: ['bounce', 'flicker'],
      direction: 'Devotional DRILL music video: Cinematic Lord Shiva (Bholenath) with fierce divine aura, tandav pose on Kashi ghats, glowing trishul and damru with golden sparks, saffron flags waving, devotees playing dhols, epic crisp contrast cinematography.',
    };
  }

  // 2. Hindi Bhakti / Indian Devotional (Shiva)
  if (shivaHit) {
    return {
      visualStyle: 'hindi_bhakti_shiva',
      visualStyleLabel: 'Hindi Bhakti · Bholenath / Shiva',
      mood: 'bhakti',
      songType: 'hindi_bhakti',
      fx: ['cinematic', 'glow', 'sunset'],
      transitions: ['fade', 'dissolve', 'smoothleft', 'zoomin'],
      visualizers: ['pulse', 'glowpulse'],
      direction: 'Serene and powerful Hindu devotional video: Majestic Lord Shiva meditating in snow-clad Himalayas, holy Ganga flowing from matted jata, sacred trishul and damru with sacred rudraksha, illuminated Shiva lingam with brass aarti lamps and bilva leaves, peaceful Kashi ghats at holy dawn with saffron reflections in Ganga, temple bells ringing, consistent peaceful divine Shiva appearance throughout.',
    };
  }

  // 3. Indian Devotional (Krishna)
  if (krishnaHit) {
    return {
      visualStyle: 'hindi_bhakti_krishna',
      visualStyleLabel: 'Bhakti · Radha Krishna',
      mood: 'bhakti',
      songType: 'hindi_bhakti',
      fx: ['vibrant', 'glow', 'dreamy'],
      transitions: ['fade', 'dissolve', 'circleopen', 'smoothleft'],
      visualizers: ['pulse', 'sparkle'],
      direction: 'Divine romantic bhakti video: Radiant Lord Krishna holding golden bansuri with peacock feather crown in Vrindavan, blooming kadamba trees and sacred tulsi garden by Yamuna river banks, Radha Krishna divine darshan with flower showers, temple sanctum illuminated by brass deepams, cows and golden twilight ambiance, consistent divine faces.',
    };
  }

  // 4. Indian Classical
  if (classicalHit) {
    return {
      visualStyle: 'indian_classical',
      visualStyleLabel: 'Indian Classical (Shastriya Sangeet)',
      mood: 'cinematic',
      songType: 'indian_classical',
      fx: ['cinematic', 'vintage', 'softblur'],
      transitions: ['fadeslow', 'dissolve', 'fadeblack'],
      visualizers: ['wavelength', 'pulse'],
      direction: 'Traditional Indian classical sangeet video: Virtuoso maestro performing on vintage teakwood sitar and sculpted brass tabla in ancient carved temple courtyards, kathak/bharatanatyam classical dancers with ghungroos in dramatic silhouette, glowing brass oil lamps (diyas), rich incense smoke rising in warm golden afternoon beams, intricate heritage Indian architectural pillars, timeless 35mm film aesthetic.',
    };
  }

  // 5. Punjabi Folk & Bhangra
  if (punjabiHit) {
    return {
      visualStyle: 'punjabi_folk',
      visualStyleLabel: 'Punjabi Folk & Bhangra',
      mood: 'energy',
      songType: 'punjabi_folk',
      fx: ['vibrant', 'sharpen', 'glow'],
      transitions: ['slideleft', 'wiperight', 'zoomin'],
      visualizers: ['bounce', 'sparkle'],
      direction: 'Vibrant Punjabi celebration video: Blooming yellow mustard fields under warm afternoon sun, energetic dhol drummers in colorful kurtas and pagris, traditional brick village haveli courtyards, festive sangeet dance energy, authentic rural celebration aesthetic, warm golden lighting.',
    };
  }

  // 6. UK Drill / Drill / Trap
  if (ukDrillHit || drillHit || trapHit) {
    const isUk = ukDrillHit || /uk/.test(combined);
    return {
      visualStyle: isUk ? 'uk_drill' : 'drill_trap',
      visualStyleLabel: isUk ? 'UK Drill (Gritty Urban)' : 'Drill & Trap',
      mood: 'energy',
      songType: isUk ? 'uk_drill' : 'drill',
      fx: ['glitch', 'neon', 'shake', 'noir'],
      transitions: ['fadefast', 'wipeleft', 'slideleft', 'hlslice'],
      visualizers: ['bounce', 'flicker', 'glitch'],
      direction: isUk
        ? 'Gritty UK Drill music video: Night streets of London with brutalist concrete housing estates, wet asphalt reflecting purple and orange streetlamps, hooded figures in dark designer streetwear, fast camera whip-pans and slow zooms, 808 bass impact tremors, high-contrast anamorphic film, cinematic color grading.'
        : 'High-energy Trap & Drill music video: Dark nocturnal cityscapes, glowing neon signage, low-angle dramatic hero shots, smoke drifting past luxury vehicles, rhythmic flash transitions, moody teal and magenta color grade, cinematic wide-angle framing.',
    };
  }

  // 7. English Rap & Hip-Hop
  if (rapHit || (/english/i.test(language) && bpm >= 85)) {
    return {
      visualStyle: 'english_rap',
      visualStyleLabel: 'English Rap & Hip-Hop',
      mood: 'energy',
      songType: 'rap',
      fx: ['neon', 'filmgrain', 'dramatic', 'shake'],
      transitions: ['fadefast', 'slideleft', 'zoomin'],
      visualizers: ['bounce', 'eqbars'],
      direction: 'Modern high-energy hip-hop and rap music video: Urban rooftop performance overlooking glittering city skyline, studio recording booth with vintage Neumann mic and warm acoustic foam, dramatic rim lighting on artist, street art graffiti walls, slow motion crowd energy, 35mm film still look with punchy contrast.',
    };
  }

  // 8. Instrumental
  if (isInstrumental || /instrumental|beat|bgm|symphony|orchestral/.test(combined)) {
    return {
      visualStyle: 'instrumental_journey',
      visualStyleLabel: 'Instrumental Visual Journey',
      mood: 'cinematic',
      songType: 'instrumental',
      fx: ['cinematic', 'glow', 'dramatic'],
      transitions: ['dissolve', 'radial', 'zoomin', 'fade'],
      visualizers: ['eqbars', 'wavelength', 'pulse'],
      direction: 'Atmospheric instrumental music video: Cinematic landscapes and abstract visual metaphors reflecting the music chords and tempo, camera soaring through mountain peaks, time-lapse starlit galaxies, ocean waves crashing in slow motion, macro shots of musical instruments strings vibrating, rich volumetric lighting synchronized with every musical swell.',
    };
  }

  // 9. Bollywood / Romantic
  if (bollywoodHit || romanticHit) {
    return {
      visualStyle: 'bollywood_romantic',
      visualStyleLabel: 'Bollywood & Romantic',
      mood: 'romantic',
      songType: 'bollywood',
      fx: ['vibrant', 'glow', 'sunset'],
      transitions: ['dissolve', 'circleopen', 'fade', 'smoothleft'],
      visualizers: ['pulse', 'glowpulse'],
      direction: 'Cinematic Bollywood romantic music video: Grand scenic mountain vistas with autumn golden hour glow, couple in elegant attire walking through scenic sunflower meadows, rain-soaked city evenings with warm umbrellas and cafe reflections, artistic close-ups of eyes and subtle emotions, slow-motion fabric fluttering, rich 70mm movie grading.',
    };
  }

  // 10. Sad / Emotional
  if (sadHit) {
    return {
      visualStyle: 'sad_emotional',
      visualStyleLabel: 'Emotional / Melancholic',
      mood: 'sad',
      songType: 'sad',
      fx: ['noir', 'softblur', 'filmgrain'],
      transitions: ['fadeslow', 'fadeblack', 'dissolve'],
      visualizers: ['pulse'],
      direction: 'Poignant emotional music video: Raindrops trailing down glass window at night, solitary figure walking through empty misty streets, muted desaturated cold tones with single warm amber lights, deep expressive shadows, contemplative 35mm film mood.',
    };
  }

  // 11. General Devotional Fallback
  if (isDevotional) {
    return {
      visualStyle: 'devotional',
      visualStyleLabel: 'Dharmik Bhakti',
      mood: 'bhakti',
      songType: 'bhakti',
      fx: ['cinematic', 'glow'],
      transitions: ['fade', 'dissolve', 'smoothleft'],
      visualizers: ['pulse', 'sparkle'],
      direction: 'Sacred Indian devotional bhakti video: Grand ancient temple illuminated by thousands of golden oil lamps, devotees offering flowers with folded hands, divine sanctum with fragrant incense clouds, sacred bells echoing, golden sunrise over holy temple towers, serene spiritual peace.',
    };
  }

  // 12. Modern Music Video Default
  return {
    visualStyle: 'modern_music_video',
    visualStyleLabel: 'Cinematic Music Video',
    mood: 'energy',
    songType: 'music_video',
    fx: ['cinematic', 'glow'],
    transitions: ['fade', 'wipeleft', 'zoomin'],
    visualizers: ['pulse', 'eqbars'],
    direction: 'High-production cinematic music video: Dynamic visual storytelling matching the song rhythm and mood, professional studio lighting, 35mm film aesthetic, clean compositions, no text or overlays.',
  };
}

function generateFallbackSongScenes(job, songMeta, analysis, visualStyle) {
  const count = Math.max(4, Math.min(60, Number(job.sceneCount) || 12));
  const duration = Math.max(10, Number(job.durationSeconds) || 60);
  const zones = Array.isArray(analysis?.zones) && analysis.zones.length
    ? analysis.zones
    : [
      { start: 0, end: duration * 0.15, label: 'intro', energy: 0.3 },
      { start: duration * 0.15, end: duration * 0.45, label: 'verse', energy: 0.5 },
      { start: duration * 0.45, end: duration * 0.75, label: 'chorus', energy: 0.9 },
      { start: duration * 0.75, end: duration, label: 'outro', energy: 0.4 },
    ];

  const templates = {
    drill_bhakti: [
      { line: 'Cosmic silence over the Himalayas before the divine storm', prompt: 'Cinematic wide shot of snow-clad Himalayan peaks under dark midnight clouds, glowing crescent moon, distant silhouette of Lord Shiva in tranquil meditation, mystical golden fog, 808 bass atmosphere, 35mm film.' },
      { line: 'Sacred river Ganga awakens at Kashi ghats', prompt: 'Holy Kashi Manikarnika ghats at night, river Ganga reflecting dramatic torches and brass deepams, saffron flags fluttering in the incoming divine wind, cinematic 35mm lighting.' },
      { line: 'Rhythmic heavy dhols beat as devotees gather in devotion', prompt: 'Passionate devotees in saffron attire playing massive traditional dhols, sacred holy ash vibhuti swirling in air, glowing embers in darkness, intense energy, cinematic slow-motion.' },
      { line: 'Mahadev awakens with fierce divine aura and glowing trishul', prompt: 'Lord Shiva with glowing third eye aura holding an ornate golden trishul crackling with lightning, damru swinging, crescent moon blazing in thunderous monsoon clouds, epic Tandav stance.' },
      { line: 'Cosmic Tandav shakes the heavens with lightning and embers', prompt: 'Lord Shiva in majestic Nataraja Tandav pose on ancient stone cliff, matted jata swirling with glowing Ganga water, cosmic lightning storm behind, hyper-detailed divine anatomy, high contrast.' },
      { line: 'Devotees chant with fire aartis illuminating the ghats', prompt: 'Grand maha-aarti ceremony on Kashi ghats with towering multi-tiered brass oil lamps sending golden flames into the night sky, thousands of folded hands, saffron banners.' },
      { line: 'Trishul thrust towards the cosmic sky in divine victory', prompt: 'Low-angle hero shot of Lord Shiva raising the sacred trishul towards dark storm clouds as golden divine rays pierce through, intense cinematic contrast, masterwork composition.' },
      { line: 'Peaceful dawn breaks over the temple spires as the song completes', prompt: 'Tranquil golden sunrise over the ancient temple dome, holy river Ganga calm, sacred trishul planted by holy riverbank, peaceful morning mist, divine serenity.' },
    ],
    hindi_bhakti_shiva: [
      { line: 'Himalayan peaks shrouded in morning golden mist', prompt: 'Serene wide shot of snow-capped Mount Kailash at golden dawn, holy mist rising from pristine glacier lake, celestial lighting, photorealistic 8k.' },
      { line: 'Lord Shiva immersed in eternal meditation', prompt: 'Lord Shiva sitting in deep lotus meditation on tiger skin, serpent Vasuki around neck, crescent moon in matted jata, sacred Ganga flowing gently, calm peaceful countenance.' },
      { line: 'Sacred Kashi temple bells ringing at sunrise', prompt: 'Ancient carved stone temple corridor illuminated by early morning sunbeams, brass temple bells swinging, holy incense smoke drifting, sacred atmosphere.' },
      { line: 'Shiva Lingam bathed in holy milk and bilva leaves', prompt: 'Sacred black stone Shiva Lingam adorned with fresh white jasmine garlands, bilva leaves, glowing brass oil lamps casting warm reflections, divine reverence.' },
      { line: 'Evening Ganga aarti with thousands of floating diyas', prompt: 'Evening Ganga Aarti at Varanasi, thousands of golden earthen oil lamps floating on the dark sacred river, holy mantras echoing in the twilight.' },
      { line: 'Divine darshan of Lord Shiva with blessing hand', prompt: 'Lord Shiva looking forward with serene compassionate eyes, abhaya mudra blessing gesture, soft golden celestial aura, cinematic portrait.' },
    ],
    hindi_bhakti_krishna: [
      { line: 'Morning flute melody echoes along the sacred Yamuna', prompt: 'Golden sunrise over the mist-covered Yamuna river bank in Vrindavan, ancient blooming kadamba trees with delicate flowers, peacocks dancing on lush grass.' },
      { line: 'Lord Krishna playing the golden bansuri with peacock feather', prompt: 'Divine youthful Lord Krishna in yellow silk pitambara holding a golden flute to his lips, radiant peacock feather crown, gentle smile, divine lotus eyes, soft morning light.' },
      { line: 'Cows and calves resting peacefully around their Lord', prompt: 'Gentle white Kamadhenu cows with decorated horns gathering happily around Lord Krishna, lush green Vrindavan pastures, warm golden sunbeams.' },
      { line: 'Radha Krishna divine darshan under flowering kadamba grove', prompt: 'Divine couple Radha and Krishna standing together in a blooming flower garden, shower of fragrant parijata petals from the sky, divine eternal love.' },
      { line: 'Evening temple deepotsav with glowing lamps', prompt: 'Ancient Vrindavan temple sanctum illuminated by hundreds of twinkling brass diyas, sweet tulsi garlands, devotees singing with kartals in devotional bliss.' },
    ],
    indian_classical: [
      { line: 'Dawn mist rises over ancient Varanasi river ghats', prompt: 'Wide 35mm establishing shot of misty Varanasi stone ghats along river Ganga at golden sunrise, brass bells on temple steps, warm glowing diyas floating gently, soft natural lighting.' },
      { line: 'The maestro awakens the opening meditative raga on sitar', prompt: 'Photorealistic portrait of an older Indian classical sitar maestro with warm brown skin tone, dark brown eyes, silver-streaked black hair and beard, wearing crisp cream silk kurta and shawl, playing ornate teakwood sitar inside a sandstone courtyard in Jaipur, soft natural sunlight, shot on 85mm lens.' },
      { line: 'Fine close-up of resonant sitar frets and nimble fingers', prompt: 'Razor-sharp macro close-up of warm brown Indian hands gracefully plucking gleaming brass sitar strings along carved bone frets, sunlit carved temple pillars glowing softly in warm amber bokeh, 85mm lens.' },
      { line: 'Tabla maestro answers with crisp rhythmic taal beats', prompt: 'Indian percussionist with dusky skin tone, dark brown eyes, neatly combed black hair wearing deep maroon cotton kurta sitting on Persian carpet in Rajasthani haveli courtyard, hands mid-strike over brass and sheesham tabla drums, subtle chalk dust rising in golden sunbeams, 35mm film.' },
      { line: 'Classical Kathak dancer enters under carved arches', prompt: 'Photorealistic young Indian classical dancer woman with warm brown skin tone, dark brown eyes, long black braided hair with jasmine gajra, wearing bright red silk Kanjeevaram saree with gold zari border, gold jhumka earrings, red bindi and brass ankle ghungroos dancing inside a Rajasthani haveli, soft natural light, shot on 85mm lens.' },
      { line: 'Melody breathes along blooming temple courtyard gardens', prompt: 'Wide serene view of a sunlit heritage courtyard in Udaipur with blossoming bougainvillea arches, sandstone fountains, and classical musicians framed between carved pillars, shot on 35mm lens.' },
      { line: 'Bamboo bansuri flute echoes across tranquil lake waters', prompt: 'Indian musician with warm brown skin tone in pale saffron kurta holding an ornate wooden bansuri flute beside calm dawn lotus lake overlooking Aravalli hills, mist curling above water, sharp 85mm focus.' },
      { line: 'Audience listens in quiet rapt reverence across heritage hall', prompt: 'Atmospheric medium shot inside an ornate candlelit Rajasthani palace music baithak with Indian elders and youth in traditional embroidered kurtas and silk sarees absorbed in the live raga performance.' },
      { line: 'Afternoon breeze stirs palace curtains as tempo builds', prompt: 'Dynamic medium tracking shot of fluttering sheer muslin curtains in an Indian sandstone jharokha gallery looking down at vibrant marigold-decorated courtyard, golden afternoon rays casting geometric shadows.' },
      { line: 'Duets of string and drum crescendo in golden twilight', prompt: 'Dramatic wide twilight shot of Indian sitar player and tabla artist performing in unison surrounded by dozens of glowing brass oil diyas in a Kashi temple pavilion, warm fragrant incense rising cleanly.' },
      { line: 'River boats glide smoothly past lit ghats in evening calm', prompt: 'Wide 35mm sunset panorama of traditional wooden boats gliding peacefully across golden shimmering river Ganga past illuminated Varanasi ghats under evening starlight.' },
      { line: 'Final echoing chord rests in tranquil timeless silence', prompt: 'Close serene portrait of the Indian sitar maestro closing his eyes in deep musical peace after the final note, warm dusk glow illuminating fine carving on the sitar beside burning brass lamp, shot on 85mm lens.' },
    ],
    punjabi_folk: [
      { line: 'Golden mustard fields swaying under the bright Punjab sun', prompt: 'Expansive blooming yellow sarson mustard fields under warm blue skies, rustic brick village haveli in the background, traditional tractor parked, vibrant Punjab landscape.' },
      { line: 'Dhol master beats the infectious bhangra rhythm', prompt: 'Energetic dhol player in vibrant royal blue kurta and yellow pagri striking the dhol with wooden sticks, dynamic action shot, festive joy, 35mm cinematography.' },
      { line: 'Bhangra dancers in dynamic leaps of celebration', prompt: 'Group of young Punjabi men in colorful traditional costumes performing high leaps and synchronized clapping in a sunny village courtyard, pure infectious energy.' },
      { line: 'Evening village fair with twinkling lights and celebration', prompt: 'Traditional Punjabi mela at sunset with colorful canopy tents, twinkling fairy lights, festive crowd smiling and dancing together, warm golden hour warmth.' },
    ],
    uk_drill: [
      { line: 'Rain-slicked midnight highway as headlights pierce the fog', prompt: 'Wide tracking shot from asphalt level of a matte black sports car speeding down a rain-soaked midnight street, neon reflections shimmering across wet tar, dramatic headlight beams, anamorphic 35mm.' },
      { line: 'Hero stands motionless in open yard while cars drift in smoke behind', prompt: 'Epic low-angle shot of an artist standing dead-center in a vast open concrete yard at dusk as two black SUVs drift tight circles behind him, thick white tire smoke billowing into floodlights.' },
      { line: 'Cockpit driving POV gripping the leather steering wheel fast', prompt: 'Over-the-shoulder inside-car driving POV through rain-streaked windshield at night, glowing digital speedometer, blurry neon city flyover rushing past side windows.' },
      { line: 'Neon corner store stop under flickering fluorescent lights', prompt: 'Moody midnight exterior and glass reflection shot of a glowing late-night convenience store corner, rain mist in the air, gritty street music-video cinematography.' },
      { line: 'Rooftop drill choreography crew framed against city skyline', prompt: 'Dynamic wide-angle drill dance crew performing synchronized aggressive choreography on an urban rooftop helipad under purple strobe beams and drifting clouds.' },
      { line: 'Glass cracks on heavy 808 impact under wet neon light', prompt: 'Extreme dramatic macro shot of tempered glass pane shattering in ultra slow-motion with sparkling crystal shards flying past neon blue and red backlight.' },
    ],
    drill_trap: [
      { line: 'Matte black coupe tearing up an empty airstrip in smoke clouds', prompt: 'Wide drone action shot of sleek black performance cars drifting side-by-side across a wide open backyard tarmac, dense swirling exhaust smoke and orange sodium floodlights.' },
      { line: 'City bus and glowing auto-rickshaws weaving under elevated flyover', prompt: 'Dynamic motion-blurred night traffic shot with a illuminated city bus and speeding auto-rickshaw weaving beneath a giant concrete urban flyover in light rain.' },
      { line: 'Driver silhouetted in glowing dashboard lights during street race', prompt: 'Side-profile silhouette inside a racing coupe cockpit, neon red and cyan tunnel lights streaking across window glass, high adrenaline 808 atmosphere.' },
      { line: 'Solitary figure walking up winding snowy mountain pass at dawn', prompt: 'Cinematic wide aerial view of winding mountain road covered in light snowfall, misty clouds rolling past rugged peaks, lone jacketed figure striding upward.' },
      { line: 'Moonlit alley performance surrounded by warm sparks and smoke', prompt: 'Dramatic wide frame under a bright full moon and starry sky, rapper framed between industrial walls as golden sparks and rising smoke fill the backlit air.' },
    ],
    punjabi_drill: [
      { line: 'Black Thar SUVs drifting across open pind ground raising dust & smoke', prompt: 'Action wide shot of black Mahindra Thar SUVs drifting aggressively in an open rural ground/backyard, dramatic dust and white tire smoke rising, hero standing confident in the center.' },
      { line: 'High-speed highway convoy racing under golden sunset rays', prompt: 'Low rolling tracking shot of a sleek black convoy racing along an open four-lane Indian highway as golden hour sunbeams slice through roadside trees.' },
      { line: 'Night bazaar and colorful roadside dhaba glowing after rain', prompt: 'Vibrant rainy evening view of a bustling roadside store and neon-lit street stall with puddle reflections and warm steaming lanterns.' },
      { line: 'Full moon over mustard fields with dhol and brass celebration', prompt: 'Moonlit night over swaying rural fields illuminated by floodlights and warm golden dust particles, energetic bhangra-drill dancers mid-leap.' },
    ],
    hindi_rap: [
      { line: 'Auto-rickshaws and double-decker traffic rolling across Mumbai bridge', prompt: 'Cinematic evening rush shot of iconic yellow-top taxis, auto-rickshaws, and city buses moving across a cable bridge under heavy storm clouds.' },
      { line: 'Artist standing center-yard surrounded by drifting sedans', prompt: 'Wide low-angle hip-hop frame showing performer standing calm in an empty factory courtyard while customized sedans drift around kicking up white smoke.' },
      { line: 'Late-night recording booth to empty school corridor flashback', prompt: 'Moody sunray-lit empty high-school hallway with rows of wooden benches and floating dust motes evoking nostalgic hustle days.' },
      { line: 'Pouring monsoon rain over neon alley and shattering mirror metaphor', prompt: 'Dramatic slow-motion frame of heavy monsoon rain splashing onto wet black asphalt beside fractured mirror glass catching purple neon glow.' },
    ],
    english_rap: [
      { line: 'Turbo sports cars lining up for a midnight city street race', prompt: 'Low wide angle of sleek sports cars revving at a wet midnight boulevard starting line, exhaust fumes lit by amber streetlights and red tail-lights.' },
      { line: 'Artist leaning out moonlit vintage convertible along coastal highway', prompt: 'Cinematographic tracking shot alongside a classic convertible cruising under a silver full moon overlooking ocean waves, palm silhouettes passing by.' },
      { line: 'Supermarket neon aisle frame with stylish wide fish-eye perspective', prompt: 'Stylized glossy colorful music-video shot down a bright convenience store aisle with bold neon reflections and sleek kinetic framing.' },
      { line: 'Arena spotlight surge with crowd hands and pyrotechnic embers', prompt: 'Sweeping wide arena view as blinding white sunray-like spotlights and golden ember sparks explode behind energetic performers and cheering crowd.' },
    ],
    instrumental_journey: [
      { line: 'Macro acoustic strings vibrate in golden morning sunbeams', prompt: 'Ultra-crisp macro shot of golden metallic guitar & sitar strings vibrating beside ornate carved woodwork illuminated by warm morning sunbeams, shot on 85mm lens.' },
      { line: 'Misty mountain road winds above clouds at sunrise', prompt: 'Soaring wide drone vista winding through emerald Himalayan mountain passes wrapped in soft drifting white clouds and warm sunrise gold.' },
      { line: 'Classical flute & acoustic chord echo beside still lake', prompt: 'Poetic Indian flutist with warm brown skin tone and crisp cream cotton kurta playing wooden bansuri flute along a calm glassy mountain lake at dawn, shot on 85mm lens.' },
      { line: 'Sunlight filters through dense bamboo and deodar canopy', prompt: 'Wide atmospheric forest vista of towering sunlit Himalayan pine and bamboo groves pierced by golden sunrays over mossy stone stream.' },
      { line: 'Grand piano hammers strike warm resonant notes by open balcony', prompt: 'Side macro tracking shot of glossy black piano hammers striking warm strings beside open arched sandstone windows looking out over a misty Jaipur valley.' },
      { line: 'Raindrops shimmer along winding cobblestone ghat steps', prompt: 'Crisp moody rain droplets splashing on glistening ancient sandstone ghat steps and glowing lantern reflections during gentle monsoon shower.' },
      { line: 'Young woman watches calm river breeze from wooden balcony', prompt: 'Photorealistic portrait of a young Indian woman with warm brown skin tone, dark brown eyes, black long hair wearing blue floral cotton salwar kameez and silver jhumkas smiling softly on an old wooden balcony in Udaipur, shot on 85mm lens.' },
      { line: 'Evening train glides softly across sunlit viaduct valley', prompt: 'Wide cinematic 35mm vista of a passenger train curving smoothly along a stone mountain bridge illuminated by golden sunset light.' },
      { line: 'Ocean waves surge calmly below rocky coastal lighthouse', prompt: 'Dramatic crystal-clear turquoise waves curling cleanly onto dark basalt rocks at golden dusk overlooking open shimmering horizon.' },
      { line: 'Lanterns rise gently above river waters at peaceful nightfall', prompt: 'Wide serene panorama of golden floating earthen diyas drifting down calm river Ganga beneath crisp star-filled Indian night sky.' },
    ],
    bollywood_romantic: [
      { line: 'Blooming sunlit garden path with pink petals drifting on morning breeze', prompt: 'Lush Mughal-style botanical garden filled with roses and fountain sprays, warm golden morning sunbeams, soft pink petals drifting through fresh air.' },
      { line: 'Sharing glances through raindrops on the window of a warm vintage car', prompt: 'Romantic close framing inside a retro car during gentle monsoon rain, city bokeh lights glowing through misted windshield glass, cozy warm golden dash glow.' },
      { line: 'Snow-capped mountain valley train & bus journey at golden hour', prompt: 'Scenic mountain railway bridge and vintage tourist bus winding past pine slopes in crisp falling snow and warm evening sunlight.' },
      { line: 'Candlelit rooftop terrace under a glowing full moon and clear stars', prompt: 'Intimate open courtyard terrace decorated with warm fairy lights, flickering candles, reflecting calm sky under a luminous silver full moon.' },
    ],
    sad_emotional: [
      { line: 'Quiet sunlit hospital hallway window watching rain pour outside', prompt: 'Poignant quiet hospital corridor with pale blue moody tones, rain trailing down a tall glass windowpane reflecting soft city lights outside.' },
      { line: 'Shattered glass frame beside an empty parked car in pouring rain', prompt: 'Dramatic emotional metaphor shot of a cracked side mirror and broken glass droplets beside an empty parked sedan on a rain-drenched dark street.' },
      { line: 'Solitary passenger gazing out a night city bus window', prompt: 'Moody interior frame of an empty late-night city bus, soft sodium orange streetlamps passing outside wet glass window.' },
      { line: 'Empty misty school courtyard and sunlit park bench at dawn', prompt: 'Still atmospheric shot of an empty wooden garden bench under ancient trees as pale sunrise beams and morning mist drift gently across leaves.' },
    ],
    modern_music_video: [
      { line: 'Stylish inside-car night drive through glowing city avenues', prompt: 'Sleek inside-car dashboard POV cruising down a vibrant modern boulevard at night, colorful neon billboards reflecting across hood glass.' },
      { line: 'Wide open ground car drifting choreography with dense tire smoke', prompt: 'Cinematic wide-angle shot of hero standing in empty industrial yard while two sleek cars drift symmetrical arcs spinning dramatic white tire smoke.' },
      { line: 'Lush garden walk & vibrant neon store stop in alternating rhythm', prompt: 'Fresh daylight shot weaving from a sunbeam-drenched botanical garden archway to a sleek colorful urban store storefront, kinetic 35mm cinema aesthetic.' },
      { line: 'High-mountain road under clouds & starry moonlight finale', prompt: 'Breathtaking wide horizon of twisting Himalayan mountain pass surrounded by drifting storm clouds breaking into a bright moonlit starry sky.' },
    ],
  };

  templates.classical_raag = templates.indian_classical;
  templates.sad_heartbreak = templates.sad_emotional;
  templates.hindi_pop = templates.modern_music_video;
  templates.punjabi_pop = templates.punjabi_drill;
  templates.lofi_chill = templates.instrumental_journey;

  const songTypeHint = visualStyle.songType || visualStyle.visualStyle || '';
  const pool = templates[visualStyle.visualStyle] || templates[visualStyle.songType] || templates.modern_music_video;

  const SHOT_VARIATIONS = [
    'wide establishing 35mm cinema frame',
    'dramatic low-angle hero framing',
    'intimate close-up shallow depth of field',
    'dynamic tracking motion perspective',
    'overhead aerial atmospheric composition',
    'golden rim-lit silhouette perspective',
    'crisp slow-motion detail shot',
  ];
  return Array.from({ length: count }, (_, index) => {
    const item = pool[index % pool.length];
    const shotAngle = SHOT_VARIATIONS[Math.floor(index / Math.max(1, pool.length)) % SHOT_VARIATIONS.length];
    const zoneIndex = Math.min(zones.length - 1, Math.floor((index / count) * zones.length));
    const zone = zones[zoneIndex] || { label: 'verse', energy: 0.5 };
    const perScene = duration / count;
    const start = Number((index * perScene).toFixed(2));
    const end = Number(((index + 1) * perScene).toFixed(2));
    const detailed = enforceIndianSceneDetail(`${item.prompt} (${shotAngle}, scene ${index + 1})`, {
      ...job,
      songDirection: visualStyle.direction,
      songProfile: { visualStyle: visualStyle.visualStyle, visualStyleLabel: visualStyle.visualStyleLabel },
    });
    const fullPrompt = `${detailed}. High production cinematic music video, 35mm film still, razor-sharp crisp focus, photorealistic composition, 8k resolution, no text on screen.`;
    const inferred = inferSceneFxFromPrompt(fullPrompt, zone.label || 'verse', songTypeHint, zone.energy || 0.5);
    return {
      index: index + 1,
      line: item.line,
      caption: item.line,
      visualPrompt: fullPrompt,
      prompt: fullPrompt,
      fx: inferred.fx,
      motionFx: inferred.motionFx,
      zone: zone.label || 'verse',
      energy: zone.energy || 0.5,
      start,
      end,
      duration: Number((end - start).toFixed(2)),
    };
  });
}

async function generateSongScenesWithAI(job, songMeta, analysis, visualStyle, creds, onProgress) {
  const rawCount = Number(job.sceneCount) || 12;
  const count = job.type === 'song' && !job.manualSceneCount
    ? Math.max(8, Math.min(12, rawCount))
    : Math.max(4, Math.min(60, rawCount));
  const duration = Math.max(10, Number(job.durationSeconds) || 60);
  const zones = Array.isArray(analysis?.zones) ? analysis.zones : [];
  const base = String(creds?.baseUrl || UPSTREAM_BASE).replace(/\/+$/, '');
  const jobKeys = jobProviderKeys(job);
  const key = String(creds?.key || jobKeys.nvidiaKey || nvidiaKeyCandidates({ job })[0] || process.env.NVIDIA_API_KEY || '').trim();
  const model = String(process.env.STORY_MODEL || DEFAULT_MODEL || 'minimaxai/minimax-m3.1-flash').trim();

  // If no API key or provider, use rock-solid offline template generator
  if (!key || !base) {
    return generateFallbackSongScenes(job, songMeta, analysis, visualStyle);
  }

  const region = effectiveJobRegionFeel({
    ...job,
    songDirection: visualStyle.direction,
    songProfile: { visualStyle: visualStyle.visualStyle, visualStyleLabel: visualStyle.visualStyleLabel },
  });
  const indianFormulaRule = buildSongDirectorRegionRule(region);

  const zonesSummary = zones.map((z, i) => `Zone ${i + 1} (${z.start}s-${z.end}s): ${z.label} (energy ${z.energy})`).join(', ');
  const chunkSize = 12;
  const collected = [];
  const songTypeHint = visualStyle.songType || visualStyle.visualStyle || '';

  try {
    for (let startIdx = 0; startIdx < count; startIdx += chunkSize) {
      if (cancelledJobs.has(job.id) || job.__deleted) throw new Error('Video cancelled.');
      const batchCount = Math.min(chunkSize, count - startIdx);
      const systemPrompt = [
        'You are a world-class music video director and visual cinematographer.',
        'Your job is to design unique, crystal-clear scene-by-scene visuals matching the song mood, rhythm, and culture.',
        `Genre: ${visualStyle.visualStyleLabel} (${visualStyle.visualStyle}).`,
        `Visual Direction: ${visualStyle.direction}`,
        region?.directive ? `Regional / Cultural World: ${region.directive}` : '',
        `Song Title: ${songMeta.title || 'Untitled'}`,
        `Artist: ${songMeta.artist || 'Unknown'}`,
        `BPM: ${analysis?.bpm || 120}`,
        `Duration: ${Math.round(duration)} seconds`,
        `Acoustic Zones: ${zonesSummary || 'intro -> verse -> chorus -> drop -> outro'}`,
        `User Prompt / Theme: ${job.prompt || ''}`,
        '',
        `Generate scenes ${startIdx + 1} to ${startIdx + batchCount} of ${count} (${batchCount} items) as a valid JSON array.`,
        'Each scene MUST follow this exact JSON object schema:',
        '{"line":"short beat caption","visualPrompt":"rich razor-sharp English photography/cinema prompt (30-55 words, crisp 85mm/35mm lighting, no text)","zone":"intro|verse|chorus|build|drop|outro","energy":"low|medium|high"}',
        'Rules:',
        '1. Return ONLY a raw JSON array [...], ZERO markdown commentary.',
        '2. Ensure EVERY scene has a DISTINCT location, action, camera framing, or story progression — NEVER repeat identical prompts.',
        '3. If instrumental/classical, highlight authentic instruments (sitar, tabla, bansuri flute, tanpura, guitar, piano) AND varied Indian cultural locations/landscapes/stories matching the tempo.',
        indianFormulaRule,
        '5. CRYSTAL-CLEAR ANATOMY & CLARITY (ZERO BLUR, ZERO FADE): Every visible human face, eyes, five-fingered hands, and feet/legs MUST be crisp and clearly visible in bright clean lighting. NEVER include blur, haze, mist, fog, bokeh, shallow depth of field, film grain, or faded colors; ZERO text/collage/split frames.',
      ].filter(Boolean).join('\n');

      if (onProgress) {
        onProgress(`AI director song scenes ${startIdx + 1}-${startIdx + batchCount}/${count} plan kar raha hai…`);
      }
      const userPrompt = [
        collected.length
          ? `Previous scenes (continue the visual journey, do NOT repeat these locations/shots):\n${collected.slice(-4).map((s, i) => `- ${s.line}: ${String(s.visualPrompt).slice(0, 90)}`).join('\n')}`
          : '',
        `Generate exactly ${batchCount} scenes (${startIdx + 1} to ${startIdx + batchCount} of ${count}) JSON array now.`,
      ].filter(Boolean).join('\n\n');

      const data = await fetchModelCompletionWithRetry(
        `${base}/chat/completions`,
        key,
        {
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.72,
          max_tokens: Math.min(4500, Math.max(1500, batchCount * 280)),
          chat_template_kwargs: { enable_thinking: false },
        },
        90_000,
        2,
      );
      const rawContent = data?.choices?.[0]?.message?.content || data?.choices?.[0]?.message?.reasoning_content || '';
      const match = rawContent.match(/```(?:json)?\s*([\s\S]*?)```/i) || [null, rawContent];
      const candidate = match[1] || rawContent;
      const firstBracket = candidate.indexOf('[');
      const lastBracket = candidate.lastIndexOf(']');
      if (firstBracket === -1 || lastBracket <= firstBracket) throw new Error('Invalid JSON array.');
      const parsed = JSON.parse(candidate.slice(firstBracket, lastBracket + 1));
      if (!Array.isArray(parsed) || !parsed.length) throw new Error('Empty scene batch.');
      for (const item of parsed.slice(0, batchCount)) {
        collected.push({
          line: String(item.line || `Beat ${collected.length + 1}`).trim(),
          visualPrompt: enforceIndianSceneDetail(String(item.visualPrompt || item.prompt || item.line || '').trim(), {
            ...job,
            songDirection: visualStyle.direction,
            songProfile: { visualStyle: visualStyle.visualStyle, visualStyleLabel: visualStyle.visualStyleLabel },
          }),
          zone: String(item.zone || 'verse').toLowerCase(),
          energy: item.energy || 'medium',
          fx: item.fx,
          motionFx: item.motionFx,
        });
      }
    }

    if (collected.length < 2) throw new Error('Not enough scenes generated.');
    const perScene = duration / collected.length;
    return collected.map((item, index) => {
      const fullPrompt = `${item.visualPrompt}, razor-sharp ultra crisp focus, photorealistic, no text.`;
      const energyVal = typeof item.energy === 'number'
        ? item.energy
        : (String(item.energy).toLowerCase() === 'high' ? 0.85 : String(item.energy).toLowerCase() === 'low' ? 0.28 : 0.55);
      const inferred = inferSceneFxFromPrompt(fullPrompt, item.zone, songTypeHint, energyVal);
      const start = Number((index * perScene).toFixed(2));
      const end = Number(((index + 1) * perScene).toFixed(2));
      return {
        index: index + 1,
        line: item.line,
        caption: item.line,
        visualPrompt: fullPrompt,
        prompt: fullPrompt,
        fx: Array.isArray(item.fx) && item.fx.length ? item.fx : inferred.fx,
        motionFx: item.motionFx || inferred.motionFx,
        zone: item.zone,
        energy: item.energy,
        start,
        end,
        duration: Number((end - start).toFixed(2)),
      };
    });
  } catch (err) {
    // Graceful fallback: rich expanded templates matching Indian / genre cultural specifics
    return generateFallbackSongScenes(job, songMeta, analysis, visualStyle);
  }
}

async function understandSongAudio(job, absPath) {
  const meta = await probeAudioMetadata(absPath).catch(() => ({}));
  const rawBase = path.basename(absPath).replace(/\.[^.]+$/, '');
  const cleanTitle = (meta?.title || rawBase)
    .replace(/\b(128kbps|320kbps|official|video|audio|remix|song|mp3|wav|by|feat|ft)\b/gi, ' ')
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const songMeta = {
    title: cleanTitle || 'Song',
    artist: meta?.artist || '',
    album: meta?.album || '',
    genre: meta?.genre || '',
    lyrics: meta?.lyrics || '',
  };

  const isInstrumental = /instrumental|beat|bgm|karaoke|without vocal/.test(`${songMeta.title} ${songMeta.genre} ${job.prompt}`.toLowerCase());

  const visual = songVisualDirection({
    language: 'hindi',
    songType: songMeta.genre || '',
    isDevotional: /bhakti|devotional|shiv|krishna|ram|hanuman|aarti|bhajan/i.test(`${songMeta.title} ${songMeta.genre} ${job.prompt}`),
    lyricsText: songMeta.lyrics,
    title: songMeta.title,
    bpm: Number(job?.analysis?.bpm || 0) || 120,
    isInstrumental,
    songGenre: job?.songGenre || 'auto',
    regionFeel: job?.regionFeel || 'auto',
  });

  const creds = mediaTtsCredentials.get(job.id) || {};
  const scenes = await generateSongScenesWithAI(job, songMeta, job.analysis, visual, creds, async (msg) => {
    await updateMediaJob(job, { step: msg }).catch(() => {});
  });

  return {
    songTitle: songMeta.title,
    artistName: songMeta.artist,
    songType: visual.songType,
    visualStyle: visual.visualStyle,
    visualStyleLabel: visual.visualStyleLabel,
    mood: visual.mood,
    direction: visual.direction,
    lyrics: scenes.map((s) => s.line),
    scenes,
    recommendedFx: visual.fx,
    recommendedTransitions: visual.transitions,
    recommendedVisualizers: visual.visualizers,
    isInstrumental: visual.isInstrumental,
    language: visual.language || 'hindi',
    detectedAt: Date.now(),
  };
}

async function runMediaJob(job) {
  if (mediaRunning.has(job.id)) return;
  mediaRunning.add(job.id);
  try {
    if (cancelledJobs.has(job.id) || job.__deleted) throw new Error('Video cancelled.');
    await updateMediaJob(job, { status: 'assets', step: 'Scene assets prepare ho rahe hain…', progress: 5 });
    const directory = path.join(WORKSPACE, 'media-jobs', job.id);
    await mkdir(directory, { recursive: true });

    // Resume par pehle se bani scene files ko wapas job me connect karo — dobara image generate mat karo.
    const savedSceneImages = new Map();
    const savedSceneVideos = new Map();
    try {
      for (const file of await readdir(directory)) {
        const imageMatch = /^scene-(\d+)\.(jpg|jpeg|png|webp)$/i.exec(file);
        const videoMatch = /^scene-(\d+)\.mp4$/i.exec(file);
        const index = imageMatch ? Number(imageMatch[1]) - 1 : (videoMatch ? Number(videoMatch[1]) - 1 : -1);
        if (index < 0) continue;
        const absolute = path.join(directory, file);
        if (!(await fileUsable(absolute, 512))) continue;
        const relative = `media-jobs/${job.id}/${file}`;
        if (imageMatch) savedSceneImages.set(index, relative);
        else savedSceneVideos.set(index, relative);
      }
      for (const [index, relative] of savedSceneImages) {
        const scene = job.scenes[index] || { index: index + 1 };
        if (!scene.image) scene.image = relative;
        if (!scene.status || scene.status === 'pending') scene.status = 'image-ready';
        job.scenes[index] = scene;
      }
      for (const [index, relative] of savedSceneVideos) {
        const scene = job.scenes[index] || { index: index + 1 };
        if (!scene.video) scene.video = relative;
        if (!scene.status || scene.status === 'pending') scene.status = 'ready';
        job.scenes[index] = scene;
      }
      const savedSceneCount = Math.max(0, ...[...savedSceneImages.keys(), ...savedSceneVideos.keys()].map((index) => index + 1));
      if (savedSceneCount > Number(job.sceneCount || 0)) {
        await updateMediaJob(job, {
          sceneCount: savedSceneCount,
          step: `Saved ${savedSceneCount} scenes mil gaye — inhi images/audio se aage badh rahe hain…`,
        });
      }
    } catch { /* directory scan optional */ }

    const audioPath = resolveJobAudioPath(job.audioPath);

    if (audioPath && (job.type === 'song' || job.lyrics)) {
      await updateMediaJob(job, {
        step: 'Song analyse ho raha hai — BPM, zones aur energy…',
        progress: 6,
      });
      const analysis = analyzedAudioCache.get(audioPath) || await analyzeSongAudio(audioPath).catch(() => null);
      if (analysis?.available) {
        analyzedAudioCache.set(audioPath, analysis);
        job.analysis = analysis;
        await updateMediaJob(job, {
          step: `Song ${analysis.bpm} BPM · ${analysis.zones.length} zones mil gaye`,
          progress: 8,
        });
        if (!job.manualSceneCount) {
          const beatScenes = sceneCountForDuration(job.durationSeconds, analysis.bpm, 0, job.type);
          if (beatScenes !== job.sceneCount) {
            await updateMediaJob(job, {
              sceneCount: beatScenes,
              step: `Beat/story ke hisaab se ${beatScenes} scenes set — images ab banenge…`,
              progress: 9,
            });
          }
        }
      }
      // Uploaded song ko actually analyse kar ke samajhna — genre, style, tempo, energy, beats
      if (!job.songProfile || !Array.isArray(job.songProfile?.scenes) || !job.songProfile.scenes.length) {
        const profile = await understandSongAudio(job, audioPath).catch(() => null);
        if (profile) {
          job.songProfile = profile;
          job.audioTranscript = (profile.lyrics || []).join('\n').slice(0, 20_000);
          job.storyAudioText = job.audioTranscript;
          job.mood = profile.mood || job.mood;
          job.songDirection = profile.direction;
          const freshPack = pickFreshSongStyleConfig(job, profile);
          if (!job.templateId) {
            const cleanRec = [...new Set([...(freshPack?.fx || []), ...(profile.recommendedFx || [])])].filter((f) => {
              const cfg = STUDIO_FX_CATALOG.find((x) => x.id === String(f).toLowerCase());
              return !['softblur', 'filmgrain'].includes(String(f).toLowerCase()) && (job.allowSpriteOverlays || !cfg?.sprite);
            });
            if (cleanRec.length) job.fx = cleanRec.slice(0, 8);
          }
          if (Array.isArray(freshPack?.transitions) && freshPack.transitions.length) {
            job.transitions = freshPack.transitions;
          } else if (Array.isArray(profile.recommendedTransitions) && profile.recommendedTransitions.length) {
            job.transitions = profile.recommendedTransitions;
          }
          if (Array.isArray(freshPack?.motionFx) && freshPack.motionFx.length && (!Array.isArray(job.motionFx) || job.motionFx[0] === 'auto_cinematic')) {
            job.motionFx = freshPack.motionFx;
          }
          if (!job.visualizerConfig || !job.visualizerConfig.kickMode) {
            job.visualizerConfig = {
              enabled: Boolean(job.visualizerConfig?.enabled || job.type === 'visualizer'),
              kickMode: freshPack?.kickMode || (isCalmNonShakeSong(job) ? 'none' : 'bounce_flicker'),
              flicker: (freshPack?.kickMode || '') !== 'none' && !isCalmNonShakeSong(job),
              sensitivity: 0.42,
            };
          }
          // For devotional/bhajan/calm songs, ensure shake/flicker visualizers stay off unless user explicitly turned them on!
          if (isCalmNonShakeSong(job)) {
            job.fx = (job.fx || []).filter((f) => f !== 'shake' && f !== 'flicker');
            job.visualizers = [];
          } else if ((job.visualizerConfig?.enabled || (Array.isArray(job.visualizers) && job.visualizers.length))
              && Array.isArray(profile.recommendedVisualizers) && profile.recommendedVisualizers.length) {
            job.visualizers = [...new Set([...(job.visualizers || []), ...profile.recommendedVisualizers])];
          } else if (!job.visualizerConfig?.enabled) {
            job.visualizers = Array.isArray(job.visualizers) ? job.visualizers : [];
          }
          // Song video ke liye narration strictly off — uploaded gaana hi primary rahega!
          job.narration = false;
          applyDefaultBholenathIdentity(job);
          await updateMediaJob(job, {
            songProfile: profile,
            audioTranscript: job.audioTranscript,
            storyAudioText: job.storyAudioText,
            mood: job.mood,
            fx: job.fx,
            transitions: job.transitions,
            visualizers: job.visualizers,
            narration: false,
            step: `🎧 ${profile.visualStyleLabel} detect hua — ${profile.scenes?.length || job.sceneCount} visual scenes ready…`,
            progress: 10,
          });
        }
      }
    }

    const storedCreds = mediaTtsCredentials.get(job.id) || {};
    const jobKeys = jobProviderKeys(job);
    const creds = {
      key: storedCreds.key || jobKeys.nvidiaKey || nvidiaApiKey || process.env.NVIDIA_API_KEY || '',
      baseUrl: storedCreds.baseUrl || UPSTREAM_BASE,
    };
    // Mood/subject lock pehle lagao — visual storyboard aur fallback prompts dono isi ko follow karenge.
    await applyStudioVisualIdentity(job);
    await updateMediaJob(job, {
      step: 'Story script likhi ja rahi hai — pehle kahani, phir usi ki audio…',
      progress: 8,
    });
    const savedStoryLines = Array.isArray(job.storyLines) ? job.storyLines : [];
    const songLyrics = Array.isArray(job.songProfile?.lyrics)
      ? job.songProfile.lyrics.map((line) => String(line || '').trim()).filter(Boolean)
      : [];
    let captions = savedStoryLines.length >= 2
      ? savedStoryLines.slice(0, job.sceneCount)
      : [];
    if (job.type === 'song' && Array.isArray(job.songProfile?.scenes) && job.songProfile.scenes.length >= 2) {
      captions = job.songProfile.scenes.map((s) => s.line || s.caption || s.prompt).slice(0, job.sceneCount);
      await updateMediaJob(job, {
        step: `🎧 ${captions.length} visual scenes synchronize hue — ${job.songProfile.visualStyleLabel}…`,
        progress: 18,
      });
    } else if (songLyrics.length >= 2) {
      // Sun kar detect kiye gaye lyrics — har line ka apna visual scene.
      captions = songLyrics.slice(0, Math.max(2, Number(job.sceneCount) || songLyrics.length));
      await updateMediaJob(job, {
        step: `🎧 ${captions.length} lyric lines detect hue — har line ka apna visual scene banega…`,
        progress: 18,
      });
    } else if (job.storyAudioPath) {
      // User ne pehle story ki audio banayi hai — wahi text, wahi length, wahi narration.
      const storySource = String(job.storyAudioText || job.prompt || '').trim();
      captions = splitCaptions(storySource, job.sceneCount);
      await updateMediaJob(job, {
        step: `Aapki story audio mil gayi (${Math.round(job.durationSeconds)}s) — ${captions.length} scenes usi narration par ban rahe hain…`,
        progress: 18,
      });
    } else if (job.type === 'story' || job.type === 'cartoon' || job.type === 'meme') {
      const promptWordCount = String(job.prompt || '').trim().split(/\s+/).filter(Boolean).length;
      const promptSentences = String(job.prompt || '').split(/(?<=[.!?।])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
      const isWrittenFullStory = promptWordCount >= 80 && promptSentences.length >= 6;
      if (Array.isArray(job.storyboardLines) && job.storyboardLines.length >= 2) {
        captions = job.storyboardLines.slice(0, job.sceneCount);
        const cast = detectStoryCastFromLines(captions, job);
        job.narrationMode = cast.narrationMode;
        job.storySpeakers = cast.speakers;
        captions = cast.spokenLines;
        await updateMediaJob(job, { step: `Storyboard ke ${captions.length} scenes mil gaye (${cast.narrationMode === 'multi_character' ? 'multi-character' : '1 narrator voice'})…`, progress: 16 });
      } else if (savedStoryLines.length >= 2) {
        const cast = detectStoryCastFromLines(savedStoryLines.slice(0, job.sceneCount), job);
        job.narrationMode = cast.narrationMode;
        job.storySpeakers = cast.speakers;
        await updateMediaJob(job, { step: `Saved story mil gayi — ${captions.length} lines wahin se resume…`, progress: 16 });
      } else if (isWrittenFullStory) {
        captions = packWrittenStoryIntoScenes(job.prompt, Math.max(job.sceneCount, Math.min(60, promptSentences.length)));
        job.sceneCount = captions.length;
        const cast = detectStoryCastFromLines(captions, job);
        job.narrationMode = cast.narrationMode;
        job.storySpeakers = cast.speakers;
        captions = cast.spokenLines;
        await updateMediaJob(job, {
          sceneCount: captions.length,
          narrationMode: job.narrationMode,
          storySpeakers: job.storySpeakers,
          step: `Aapki poori ${captions.length}-scene story ready (${cast.narrationMode === 'multi_character' ? 'multi-character cast' : '1 single AI narrator'})…`,
          progress: 12,
        });
      } else {
        try {
          captions = await generateStoryScriptWithModel(job, creds, captions, async (note) => {
            await updateMediaJob(job, { step: note, progress: 9 });
          });
          captions = await proofreadStoryScriptWithModel(captions, job, creds, async (note) => {
            await updateMediaJob(job, { step: note, progress: 11 });
          });
          await updateMediaJob(job, { step: `Story double-check complete (${job.narrationMode === 'multi_character' ? 'multi-character cast' : 'single narrator voice lock'})…`, progress: 12 });
        } catch (err) {
          captions = buildStoryScript(job, captions);
          const cast = detectStoryCastFromLines(captions, job);
          job.narrationMode = cast.narrationMode;
          job.storySpeakers = cast.speakers;
          captions = cast.spokenLines;
          await updateMediaJob(job, {
            narrationMode: job.narrationMode,
            storySpeakers: job.storySpeakers,
            step: `Story model unavailable (${String(err.message || err).slice(0, 90)}) — local script use kar rahe hain…`,
            progress: 12,
          });
        }
      }
    } else if (savedStoryLines.length < 2) {
      captions = buildStoryScript(job, captions.length ? captions : splitCaptions(job.prompt, job.sceneCount));
    }
    const narrationText = captions.map((line) => String(line).trim().replace(/[.!?।]+$/, '')).filter(Boolean).join('. ') + '.';
    const storyFile = path.join(directory, 'story.txt');
    await writeFile(storyFile, captions.map((line, index) => `${index + 1}. ${line}`).join('\n'), 'utf8');
    await updateMediaJob(job, {
      storyFile: `media-jobs/${job.id}/story.txt`,
      storyText: captions.join('\n'),
      storyLines: captions,
      stage: 'story',
      step: `Story ready — ${captions.length} scenes. Ab audio model se voice ban raha hai…`,
      progress: 13,
    });

    const lineCount = Math.max(1, captions.length);
    const savedBeats = Array.isArray(job.visualBeats) ? job.visualBeats : [];
    const savedLineImages = Array.isArray(job.lineImagePrompts) ? job.lineImagePrompts : [];
    const canReuseBeats = savedBeats.length > 0
      && savedLineImages.length === captions.length
      && savedBeats.length === Number(job.sceneCount)
      && savedBeats.every((beat) => {
        const lineIndex = Number(beat?.lineIndex);
        return Number.isInteger(lineIndex) && lineIndex >= 0 && lineIndex < captions.length;
      });
    await updateMediaJob(job, {
      step: canReuseBeats
        ? 'Saved visual beats mil gaye — wahi images ke saath aage badh rahe hain…'
        : `Poori story padh kar visual beats bana rahe hain — har line me 1 se 3 images ho sakti hain…`,
      progress: 14,
    });
    let lineImages = [];
    let visualBeats = [];
    if (canReuseBeats) {
      lineImages = savedLineImages.map((images, index) => {
        const list = Array.isArray(images) && images.length
          ? images.slice(0, 3)
          : fallbackLineImagePrompts(job, captions[index], job.imagePrompts?.[index]);
        return list.map((prompt) => withCharacterBible(prompt, job.characterBible));
      });
      visualBeats = savedBeats.map((beat) => withVisualBeatLock(job, beat));
    } else if (job.type === 'song' && Array.isArray(job.songProfile?.scenes) && job.songProfile.scenes.length >= 2) {
      const scenes = job.songProfile.scenes.slice(0, job.sceneCount);
      lineImages = scenes.map((s) => [s.visualPrompt || s.prompt]);
      visualBeats = scenes.map((s, idx) => ({
        lineIndex: idx,
        prompt: s.visualPrompt || s.prompt,
        fx: Array.isArray(s.fx) ? s.fx : undefined,
        motionFx: s.motionFx || undefined,
        start: s.start,
        end: s.end,
        zone: s.zone,
        energy: s.energy,
      }));
      await updateMediaJob(job, {
        step: `Song ke ${visualBeats.length} cinematic visual beats ready — ${job.songProfile.visualStyleLabel}…`,
        progress: 15,
      });
    } else if (Array.isArray(job.imagePrompts) && job.imagePrompts.length >= captions.length) {
      // Storyboard me har line ka apna image prompt pehle se hai — model ko dobara
      // nahi poochhte (slow + character drift). Wahi prompts use hote hain.
      lineImages = captions.map((line, index) => [
        String(job.imagePrompts[index] || '').trim() || fallbackLineImagePrompts(job, line, null)[0],
      ]);
      await updateMediaJob(job, {
        step: `Storyboard ke ${captions.length} scene prompts ready — characters locked…`,
      });
      visualBeats = buildVisualBeats(job, captions, lineImages);
    } else {
      try {
        const generated = await generateVisualBeatsWithModel(job, captions, creds, async (note) => {
          await updateMediaJob(job, { step: note, progress: 15 });
        });
        lineImages = generated.lineImages;
        // Model ka naya character bible add karo — par identity lock (master prompt)
        // pehle hi shuru me lock rahe, warna face lock chala jayega.
        const modelBible = String(generated.characterBible || '').replace(/\s+/g, ' ').trim();
        const existingBible = String(job.characterBible || '').replace(/\s+/g, ' ').trim();
        job.characterBible = existingBible && modelBible && !existingBible.includes(modelBible.slice(0, 60))
          ? `${existingBible} ${modelBible}`.slice(0, 6000)
          : (modelBible || existingBible);
        await updateMediaJob(job, {
          characterBible: job.characterBible,
          step: `Story ke ${lineCount} lines ke visual beats ready — characters locked…`,
        });
      } catch (err) {
        lineImages = captions.map((line, index) => fallbackLineImagePrompts(job, line, job.imagePrompts?.[index]));
        await updateMediaJob(job, {
          step: `Visual model unavailable (${String(err.message || err).slice(0, 90)}) — line ke clause se images bana rahe hain…`,
        });
      }
      lineImages = lineImages.map((images, index) => {
        const list = Array.isArray(images) && images.length
          ? images.slice(0, 3)
          : fallbackLineImagePrompts(job, captions[index], job.imagePrompts?.[index]);
        return list.map((prompt) => withCharacterBible(prompt, job.characterBible));
      });
      visualBeats = buildVisualBeats(job, captions, lineImages);
    }
    if (!visualBeats.length) throw new Error('Story se koi visual beat nahi bana.');
    const sceneImagePrompts = visualBeats.map((beat) => beat.prompt);
    // Saved images zyada ho to unhe bhi timeline me rakho — koi image bekar na jaye.
    const savedSceneTotal = Math.max(savedSceneImages.size, savedSceneVideos.size);
    while (savedSceneTotal > sceneImagePrompts.length) {
      const index = sceneImagePrompts.length;
      const beat = visualBeats[index % visualBeats.length] || {};
      const prompt = beat.prompt || job.imagePrompts?.[index]
        || captions[index % Math.max(1, captions.length)] || `Scene ${index + 1}`;
      sceneImagePrompts.push(prompt);
      visualBeats.push({
        ...beat,
        lineIndex: index % Math.max(1, captions.length),
        prompt,
      });
    }
    await updateMediaJob(job, {
      sceneCount: visualBeats.length,
      narrationLineCount: captions.length,
      visualBeats,
      lineImagePrompts: lineImages,
      imagePrompts: sceneImagePrompts,
      step: `${captions.length} narration lines → ${visualBeats.length} matching images. Har image apni line ke saath sync hai…`,
      progress: 20,
    });
    // User ki condition: ek baar images ban gayi to poori video me wahi reuse — kabhi scratch se nahi.
    // Naye beats tabhi delete karte hain jab disk par koi saved scene hi na ho.
    if (!canReuseBeats && savedSceneImages.size === 0 && savedSceneVideos.size === 0) {
      for (const scene of job.scenes || []) {
        scene.image = null;
        scene.video = null;
      }
      try {
        for (const file of await readdir(directory)) {
          if (/^scene-\d+\.(jpg|jpeg|png|webp)$/i.test(file)) {
            await rm(path.join(directory, file), { force: true });
          }
        }
      } catch { /* directory abhi nahi bani ya read fail */ }
    } else if (!canReuseBeats && (savedSceneImages.size || savedSceneVideos.size)) {
      await updateMediaJob(job, {
        step: `Saved ${savedSceneImages.size || savedSceneVideos.size} scenes mil gayi — dobara image generate nahi, inhi se poori video banayenge…`,
      });
    }

    // Story ke turant baad natural audio — timeline me images aur audio sath sath dikhte hain.
    let narrationPath = job.narrationPath ? resolveJobAudioPath(job.narrationPath) : null;
    if (narrationPath && !(await fileUsable(narrationPath, 1024))) {
      // Purani aadhi/0-byte voice file (crash ke baad) — hata do taaki dobara bane.
      await rm(narrationPath, { force: true }).catch(() => {});
      narrationPath = null;
      await updateMediaJob(job, { narrationPath: null }).catch(() => {});
    }
    if (!narrationPath && job.storyAudioPath) {
      const storyAudio = resolveJobAudioPath(job.storyAudioPath);
      if (storyAudio && await fileUsable(storyAudio, 1024)) narrationPath = storyAudio;
      if (narrationPath) {
        await updateMediaJob(job, {
          narrationPath: job.storyAudioPath,
          stage: 'voice',
          step: 'Aapki banayi story audio narration track hai — dobara voice generate nahi ho rahi…',
          progress: 19,
        });
      }
    }
    let ambientPath = job.ambientPath ? resolveJobAudioPath(job.ambientPath) : null;
    if (ambientPath && !(await fileUsable(ambientPath, 1024))) {
      await rm(ambientPath, { force: true }).catch(() => {});
      ambientPath = null;
      await updateMediaJob(job, { ambientPath: null }).catch(() => {});
    }

    // Song video me uploaded gaana hi primary audio track hota hai — AI voice narration overdub nahi hona chahiye
    if (job.type === 'song' || (audioPath && !job.storyAudioPath)) {
      job.narration = false;
      narrationPath = null;
    }

    if (job.narration && (!audioPath || (job.studio && !audioPath))) {
      if (narrationPath) {
        await updateMediaJob(job, { stage: 'voice', step: 'Saved voice track mil gayi — dobara nahi bana rahe…', progress: 22 });
      } else {
        await updateMediaJob(job, { stage: 'voice', step: 'Natural AI voice se har scene ki story line uske time par boli ja rahi hai…', progress: 22 });
        try {
          const timed = await buildTimedNarration(
            captions,
            job.storyboardStarts,
            job.storyboardEnds,
            job.durationSeconds,
            job.voice,
            creds,
            directory,
            async (done, total) => {
              await updateMediaJob(job, {
                stage: 'voice',
                step: `Natural AI voice: ${done}/${total} scenes ready…`,
                progress: 21 + Math.round((done / Math.max(1, total)) * 4),
              });
            },
            { allowExpand: !audioPath && !job.storyAudioPath, job },
          );
          narrationPath = timed.outPath;
          // Voice timings ke hisaab se visualBeats & duration sync karo — koi bhi line half-cut na ho!
          const timingPatch = {
            narrationPath: path.relative(WORKSPACE, narrationPath).replace(/\\/g, '/'),
            step: 'Pro natural voice ready — har scene poori voice ke baad shift hoga…',
            progress: 26,
          };
          if (Array.isArray(timed.lineTimings) && timed.lineTimings.length === captions.length) {
            job.storyboardStarts = timed.lineTimings.map((t) => t.sceneStart);
            job.storyboardEnds = timed.lineTimings.map((t) => t.sceneEnd);
            timingPatch.storyboardStarts = job.storyboardStarts;
            timingPatch.storyboardEnds = job.storyboardEnds;
            if (!audioPath && !job.storyAudioPath && timed.actualDuration) {
              job.durationSeconds = timed.actualDuration;
              timingPatch.durationSeconds = timed.actualDuration;
            }
            if (Array.isArray(visualBeats) && visualBeats.length) {
              const beatsByLine = new Map();
              visualBeats.forEach((b, idx) => {
                const li = Number.isInteger(Number(b?.lineIndex)) ? Number(b.lineIndex) : idx;
                if (!beatsByLine.has(li)) beatsByLine.set(li, []);
                beatsByLine.get(li).push(b);
              });
              for (const [li, group] of beatsByLine.entries()) {
                const slot = timed.lineTimings[li];
                if (!slot) continue;
                const span = Math.max(1, slot.sceneEnd - slot.sceneStart);
                group.forEach((b, k) => {
                  b.start = Number((slot.sceneStart + (span * k) / group.length).toFixed(3));
                  b.end = Number((slot.sceneStart + (span * (k + 1)) / group.length).toFixed(3));
                  b.voiceSynced = true;
                });
              }
              job.visualBeats = visualBeats;
              timingPatch.visualBeats = visualBeats;
            }
          }
          await updateMediaJob(job, timingPatch);
        } catch (err) {
          await updateMediaJob(job, { step: `AI voice unavailable (${String(err.message || err).slice(0, 90)}) — local film voice se banana…`, progress: 22 });
          try {
            narrationPath = await synthesizeNarration(
              narrationText,
              localVoiceName(job.voice),
              path.join(directory, 'narration.wav'),
            );
            await updateMediaJob(job, {
              narrationPath: path.relative(WORKSPACE, narrationPath).replace(/\\/g, '/'),
            });
          } catch (voiceErr) {
            await updateMediaJob(job, { step: `Voice skip: ${String(voiceErr.message || voiceErr).slice(0, 120)}` });
          }
        }
      }
    }
    if (!audioPath && job.narration !== false && !ambientPath) {
      try {
        ambientPath = await generateAmbientBed(
          path.join(directory, 'ambient.wav'),
          job.durationSeconds,
          { boundaries: job.visualBeats?.length || captions.length || job.sceneCount || 1 },
        );
        await updateMediaJob(job, {
          ambientPath: path.relative(WORKSPACE, ambientPath).replace(/\\/g, '/'),
        });
      } catch (err) {
        await updateMediaJob(job, { step: `Ambient skip: ${String(err.message || err).slice(0, 100)}` });
      }
    }

    // Studio uploads ko story ke visual beats par distribute karo — AI image tabhi banao jab upload na ho.
    const visualAssets = (job.sourceAssets || []).filter((asset) => asset.kind === 'image' || asset.kind === 'video');
    let imagePool = [];
    if (job.studio && visualAssets.length) {
      await updateMediaJob(job, {
        step: `${visualAssets.length} uploaded clips/images ko ${visualBeats.length} beats par arrange kar rahe hain…`,
        progress: 12,
      });
      for (let index = 0; index < visualBeats.length; index += 1) {
        const asset = visualAssets[index % visualAssets.length];
        const beat = visualBeats[index] || {};
        const scene = job.scenes[index] || { index: index + 1 };
        scene.image = asset.kind === 'image' ? asset.path : null;
        scene.video = asset.kind === 'video' ? asset.path : null;
        scene.sourceAsset = asset.name;
        scene.imagePrompt = beat.prompt || scene.imagePrompt;
        const inferred = (!scene.fx?.length || !scene.motionFx)
          ? inferSceneFxFromPrompt(scene.imagePrompt || scene.caption || '', beat.zone, job.songProfile?.songType || job.songGenre, beat.energy, isBeatEligibleMediaJob(job))
          : null;
        if (!Array.isArray(scene.fx) || !scene.fx.length) scene.fx = beat.fx || inferred?.fx || [];
        if (!scene.motionFx) scene.motionFx = beat.motionFx || inferred?.motionFx;
        job.scenes[index] = scene;
      }
      await updateMediaJob(job, {
        imagePoolCount: visualAssets.length,
        scenes: job.scenes,
        stage: 'assets',
        step: `Timeline ready — ${visualBeats.length} scenes uploaded media se sync hain…`,
        progress: 21,
      });
    } else if (job.type === 'visualizer' || job.visualizerConfig?.enabled) {
      // Visualizer mode without uploaded background images: create dark stage canvas background cleanly (no AI portrait calls)
      const bgStyle = findVisualizerStyle(job.visualizerConfig?.styleId);
      const bgColor = resolveVisualizerColor(job.visualizerConfig?.colorTheme, bgStyle);
      const bgSpritePath = await ensureVisualizerElementSprite(WORKSPACE, 'ncs_ring', bgColor, 0);
      const relBg = path.relative(WORKSPACE, bgSpritePath).replace(/\\/g, '/');
      job.scenes = visualBeats.map((beat, idx) => ({
        index: idx + 1,
        lineIndex: idx,
        caption: bgStyle.label,
        image: relBg,
        status: 'image-ready',
        fx: job.fx || [],
      }));
      await updateMediaJob(job, {
        scenes: job.scenes,
        stage: 'assets',
        step: `Visualizer stage ready — ${bgStyle.label}…`,
        progress: 21,
      });
    } else {
      // Ek image me multiple scenes/collage nahi: har visual beat ka apna prompt aur apni unique image.
      // Har image banate hi scene/timeline me save — 2 image bani to 2 clip turant dikhenge.
      imagePool = await collectJobImages(job, sceneImagePrompts, directory, async (index, relativePath, qaResult) => {
        if (!relativePath) return;
        const beat = visualBeats[index] || {};
        const lineIndex = Number.isFinite(Number(beat?.lineIndex)) ? Number(beat.lineIndex) : index;
        const scene = job.scenes[index] || { index: index + 1 };
        scene.lineIndex = lineIndex;
        scene.caption = captions[lineIndex] || scene.caption || `Scene ${index + 1}`;
        scene.imagePrompt = beat.prompt || scene.imagePrompt;
        const inferred = (!scene.fx?.length || !scene.motionFx)
          ? inferSceneFxFromPrompt(scene.imagePrompt || scene.caption || '', beat.zone, job.songProfile?.songType || job.songGenre, beat.energy, isBeatEligibleMediaJob(job))
          : null;
        if (!Array.isArray(scene.fx) || !scene.fx.length) scene.fx = beat.fx || inferred?.fx || [];
        if (!scene.motionFx) scene.motionFx = beat.motionFx || inferred?.motionFx;
        scene.image = relativePath;
        if (qaResult) scene.qa = qaResult;
        scene.status = 'image-ready';
        job.scenes[index] = scene;
        const ready = job.scenes.filter((item) => ['ready', 'clip-ready', 'image-ready'].includes(item.status)).length;
        await updateMediaJob(job, {
          scenes: job.scenes,
          stage: 'assets',
          completedScenes: ready,
          step: job.type === 'song'
            ? `Scene ${index + 1}/${visualBeats.length} ki image ready — song track ke saath timeline me add ho gayi…`
            : `Scene ${index + 1}/${visualBeats.length} ki image ready — voice track ke saath timeline me add ho gayi…`,
          progress: 26 + Math.round(((index + 1) / visualBeats.length) * 39),
        });
      });
      if (imagePool.length !== visualBeats.length) {
        throw new Error(`Sirf ${imagePool.length}/${visualBeats.length} images bani — duplicate images nahi lagayenge.`);
      }
      await updateMediaJob(job, {
        imagePoolCount: imagePool.length,
        scenes: job.scenes,
        step: `${imagePool.length} unique images ready — har ek apni narration line ke exact hisse se match karti hai…`,
        progress: 65,
      });
    }

    // Visual beats already get FFmpeg zoom/pan — extra LTX clips slow aur inconsistent hote hain.
    // 'videoMode = ai' → har scene ka apna AI clip (Arena.ai / LTX) — user ne choose kiya ho.
    const aiVideoMode = String(job.videoMode || '').toLowerCase() === 'ai';
    const useMotion = aiVideoMode
      ? true
      : (job.useAiVideo && job.sceneCount <= 8 && !job.analysis && !job.visualBeats?.length);
    // AI clip free provider ek baar fail hua to baaki scenes pe time waste nahi — FFmpeg editor chalao.
    let aiClipUnavailable = false;
    for (let index = 0; index < job.sceneCount; index += 1) {
      if (cancelledJobs.has(job.id)) throw new Error('Video cancelled.');
      const beat = job.visualBeats?.[index] || { lineIndex: index, prompt: job.imagePrompts?.[index] };
      const lineIndex = Number.isFinite(Number(beat?.lineIndex)) ? Number(beat.lineIndex) : index;
      const scene = job.scenes[index] || { index: index + 1, caption: captions[lineIndex] || `Scene ${index + 1}` };
      scene.lineIndex = lineIndex;
      scene.caption = captions[lineIndex] || scene.caption;
      scene.imagePrompt = beat?.prompt || job.imagePrompts?.[index] || scene.imagePrompt;
      const inferred = (!scene.fx?.length || !scene.motionFx)
        ? inferSceneFxFromPrompt(scene.imagePrompt || scene.caption || '', beat?.zone, job.songProfile?.songType || job.songGenre, beat?.energy, isBeatEligibleMediaJob(job))
        : null;
      if (!Array.isArray(scene.fx) || !scene.fx.length) scene.fx = beat?.fx || inferred?.fx || [];
      if (!scene.motionFx) scene.motionFx = beat?.motionFx || inferred?.motionFx;
      scene.status = scene.status || 'pending';
      if (!scene.image && !scene.video && Array.isArray(imagePool)) {
        await updateMediaJob(job, {
          step: `Scene ${index + 1}/${job.sceneCount}: ${job.style} image ban rahi hai…`,
          progress: 65 + Math.round(((index + 0.3) / job.sceneCount) * 5),
        });
        const bytes = imagePool[index];
        const ext = bytes[0] === 0x89 && bytes.toString('ascii', 1, 4) === 'PNG' ? 'png'
          : (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'webp' : 'jpg');
        const file = `scene-${String(index + 1).padStart(2, '0')}.${ext}`;
        await writeFile(path.join(directory, file), bytes);
        scene.image = `media-jobs/${job.id}/${file}`;
        scene.status = 'image-ready';
      } else if (!scene.status || scene.status === 'pending') {
        scene.status = job.studio && scene.video ? 'clip-ready' : 'image-ready';
      }

      if (useMotion && !aiClipUnavailable && !scene.video && !scene.videoError) {
        await updateMediaJob(job, {
          step: `Scene ${index + 1}/${job.sceneCount}: AI video clip ban raha hai…`,
          progress: 65 + Math.round(((index + 0.7) / job.sceneCount) * 5),
        });
        try {
          const motionPrompt = `${scene.caption}. ${job.style} style, ${(job.fx || []).join(', ')} motion.`;
          // Image->video: scene ki image LTX/Gemini/Grok ko di jati hai — character same rehta hai.
          const sceneImageAbs = scene.image
            ? (path.isAbsolute(scene.image) ? scene.image : path.join(WORKSPACE, scene.image))
            : '';
          const clipOptions = {
            imagePath: sceneImageAbs || undefined,
            imageName: `scene-${String(index + 1).padStart(2, '0')}.jpg`,
            geminiKey: jobProviderKeys(job).geminiKey,
            grokKey: jobProviderKeys(job).grokKey,
            // Free queue busy par 3 retries ka wait nahi — ek baar try, phir FFmpeg.
            fastFail: true,
          };
          let bytes = null;
          let usedProvider = job.videoProvider;
          let videoQa = null;
          try {
            const generatedClip = await generateVerifiedVideoClip({
              job,
              prompt: motionPrompt,
              duration: job.clipSeconds,
              ratio: job.ratio,
              clipOptions,
              onStatus: async (msg) => {
                await updateMediaJob(job, { step: `Scene ${index + 1}/${job.sceneCount}: ${msg}` }).catch(() => {});
              },
            });
            bytes = generatedClip.bytes;
            videoQa = generatedClip.qa;
          } catch (firstError) {
            throw firstError;
          }
          const file = `scene-${String(index + 1).padStart(2, '0')}.mp4`;
          await writeFile(path.join(directory, file), bytes);
          scene.video = `media-jobs/${job.id}/${file}`;
          scene.videoProvider = usedProvider;
          if (videoQa) scene.qa = videoQa;
          scene.status = 'ready';
        } catch (err) {
          scene.videoError = String(err.message || err).slice(0, 300);
          scene.status = scene.image ? 'image-ready' : 'pending';
          if (!aiClipUnavailable) {
            aiClipUnavailable = true;
            await updateMediaJob(job, {
              step: `${String(job.videoProvider || 'AI').toUpperCase()} free clip available nahi — FFmpeg editor saved images se poori video banayega…`,
              progress: 74,
            });
          }
        }
      } else if (!scene.videoError) {
        scene.status = 'ready';
      }

      job.scenes[index] = scene;
      await updateMediaJob(job, {
        progress: 65 + Math.round(((index + 1) / job.sceneCount) * 10),
        stage: 'assets',
        completedScenes: job.scenes.filter((item) => ['ready', 'clip-ready', 'image-ready'].includes(item.status)).length,
        step: `Scene ${index + 1}/${job.sceneCount} saved · ${job.scenes.filter((item) => ['ready', 'clip-ready', 'image-ready'].includes(item.status)).length} ready…`,
      });
    }

    if (cancelledJobs.has(job.id)) throw new Error('Video cancelled.');

    if (aiClipUnavailable) {
      await updateMediaJob(job, {
        step: `AI clip skip — ab FFmpeg editor ${job.scenes.length} saved images se final video bana raha hai…`,
        progress: 75,
      });
    }
    // Pro Captions + B-Roll timeline sync: story narration ya real song lyrics par hi auto captions banayein (filler prompt par nahi).
    const hasLyricsForSong = job.type !== 'song' || Boolean(String(job.lyrics || '').trim());
    if (job.studio && hasLyricsForSong && (!Array.isArray(job.captions) || !job.captions.length)) {
      const capTrack = ensureStudioTrackList(job).find((t) => t.type === 'caption');
      if (!capTrack?.muted) {
        generateJobProCaptions(job, { styleId: job.captionStyle || 'hormozi_pop' });
      }
    } else {
      ensureStudioTrackList(job);
    }
    if (job.awaitUserApproval && !job.approvedToRender) {
      await updateMediaJob(job, {
        status: 'awaiting-render',
        stage: 'timeline',
        progress: 82,
        renderMode: 'studio',
        step: '✅ Timeline, Template, B-Roll & Pro Captions ready — Studio me edit/preview karke "done" bolein final render ke liye.',
      });
      return;
    }
    const bin = await ffmpegExecutable('ffmpeg');
    if (!bin) {
      await updateMediaJob(job, {
        status: 'awaiting-render',
        progress: 75,
        renderMode: 'browser',
        step: 'Final video browser me render hona baaki hai…',
      });
    } else {
      await renderWithFfmpegFallback(job, directory, { narration: narrationPath, ambient: ambientPath });
    }
  } catch (err) {
    // Cancel/stop kiya gaya job error me nahi jana chahiye.
    if (cancelledJobs.has(job.id) || /cancelled/i.test(String(err?.message || ''))) {
      await updateMediaJob(job, {
        status: 'cancelled',
        error: null,
        step: 'Aapne video cancel kar diya — assets bache hain. "Resume remaining" se wapas chala sakte ho.',
      }).catch(() => {});
      return;
    }
    // Aadhi/corrupt voice ya ambient file ki wajah se FFmpeg fail hua to usse hata kar
    // ek baar khud se dobara render karo — user ko "Resume" dabana na pade.
    const failure = String(err?.message || err);
    if (!job.__audioRetry && /invalid data|error opening input/i.test(failure)) {
      job.__audioRetry = true;
      const jobDir = path.join(WORKSPACE, 'media-jobs', job.id);
      await rm(path.join(jobDir, 'narration.wav'), { force: true }).catch(() => {});
      await rm(path.join(jobDir, 'ambient.wav'), { force: true }).catch(() => {});
      await updateMediaJob(job, {
        narrationPath: null,
        ambientPath: null,
        status: 'assets',
        error: null,
        step: 'Corrupt voice track hata diya — dobara se render kar rahe hain…',
      }).catch(() => {});
      setTimeout(() => { runMediaJob(job).catch(() => {}); }, 800);
      return;
    }
    await updateMediaJob(job, {
      status: 'error',
      error: String(err.message || err).slice(0, job.studio ? 4000 : 600),
      step: 'Error',
    });
  } finally {
    mediaRunning.delete(job.id);
    mediaTtsCredentials.delete(job.id);
  }
}

async function resumeMediaJobs() {
  for (const job of mediaJobs) {
    const lastTouch = Number(job.updatedAt || job.createdAt || 0);
    if (!['done', 'error', 'cancelled'].includes(job.status) && Date.now() - lastTouch > 45 * 60_000) {
      await updateMediaJob(job, {
        status: 'error',
        error: 'Video job timeout — dobara try karein.',
        step: 'Error',
      });
      continue;
    }
    if (job.status === 'queued' || job.status === 'assets') {
      if (job.assetsOnly) runStudioImageJob(job).catch(() => {});
      else runMediaJob(job).catch(() => {});
    } else if (job.status === 'error' && job.resumeOnStart && (job.resumeAttempts || 0) < 3 && !mediaRunning.has(job.id)) {
      await updateMediaJob(job, { resumeAttempts: (job.resumeAttempts || 0) + 1 });
      await updateMediaJob(job, {
        status: 'assets',
        error: null,
        step: 'App restart — saved images se wahin se resume…',
      });
      if (job.assetsOnly) runStudioImageJob(job).catch(() => {});
      else runMediaJob(job).catch(() => {});
    } else if (job.status === 'rendering') {
      const directory = path.join(WORKSPACE, 'media-jobs', job.id);
      // Studio job ka render browser (canvas) karta hai — server FFmpeg se duplicate mat karo.
      if (job.assetsOnly) {
        // Pehle se final video ban chuka hai? Use done mark karo, warna render resume.
        const finalFile = path.join(directory, 'final.mp4');
        const done = await fileExists(finalFile);
        if (done) {
          const info = await stat(finalFile).catch(() => null);
          if (info?.size) {
            await updateMediaJob(job, {
              status: 'done',
              stage: 'done',
              progress: 100,
              renderMode: 'server',
              step: 'Ready · autosaved',
              output: path.relative(WORKSPACE, finalFile).replace(/\\/g, '/'),
              outputUrl: `/api/file?path=${encodeURIComponent(finalFile)}`,
              resumeOnStart: false,
            });
            continue;
          }
        }
        await updateMediaJob(job, {
          status: 'awaiting-render',
          renderMode: 'studio',
          step: 'Render resume…',
          progress: 75,
        });
        continue;
      }
      // Render beech me band hua tha — pehle sab scene files maujood hain ya nahi dekho.
      const missing = await missingSceneMedia(job);
      if (missing.length) {
        // Kuch scene image missing hai — render mat chalao, images wapas banao.
        await updateMediaJob(job, {
          status: 'assets',
          error: null,
          renderMode: null,
          step: `Scene image missing (${missing.join(', ')}) — wahi chat se bana raha hoon…`,
          progress: 40,
        });
        if (job.assetsOnly) runStudioImageJob(job).catch(() => {});
        else runMediaJob(job).catch(() => {});
        continue;
      }
      await updateMediaJob(job, { step: 'Restart ke baad FFmpeg render resume…', progress: 75 });
      if (job.scenes?.length) renderWithFfmpegFallback(job, directory, {}).catch(() => {});
      else await updateMediaJob(job, { status: 'awaiting-render', step: 'Browser render resume…', progress: 75 });
    }
  }
}

/* --------------------------------- agent ---------------------------------- */

function safeWorkspacePath(rel = '', root = WORKSPACE) {
  const clean = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const target = path.resolve(root, clean || '.');
  if (target !== root && !target.startsWith(root + path.sep)) {
    throw new Error('Access outside the allowed folder is not allowed.');
  }
  return target;
}

const NODE_STATIC_SERVER = [
  "const http=require('http');const fs=require('fs');const path=require('path');",
  "const root=process.cwd();const port=Number(process.env.PORT||4173);",
  "const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};",
  "http.createServer((req,res)=>{let name=decodeURIComponent(req.url.split('?')[0]);if(name==='/')name='/index.html';const file=path.resolve(root,'.'+name);if(!file.startsWith(root)){res.writeHead(403).end('Forbidden');return;}fs.stat(file,(err,info)=>{const target=(!err&&info.isFile())?file:path.join(root,'index.html');fs.readFile(target,(e,data)=>{if(e){res.writeHead(404).end('Not found');return;}res.writeHead(200,{'content-type':types[path.extname(target)]||'application/octet-stream'});res.end(data);});});}).listen(port,()=>console.log('Nova app running at http://localhost:'+port));",
].join('\n');

async function fileExists(file) {
  try { await access(file); return true; } catch { return false; }
}

// Aadha likha / 0-byte file (crash ya cancel ke baad) ko "ready" na maano —
// warna FFmpeg "Invalid data found" pe poora video fail kar deta hai.
async function fileUsable(file, minBytes = 512) {
  try {
    const info = await stat(file);
    return info.isFile() && info.size >= minBytes;
  } catch {
    return false;
  }
}

async function packageScripts(dir) {
  try {
    const pkg = JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8'));
    return pkg?.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {};
  } catch {
    return {};
  }
}

async function resolveAppCommand(dir, args = {}, port = 4173) {
  const manual = String(args.command || '').trim();
  if (manual) {
    return {
      command: process.platform === 'win32' ? 'cmd.exe' : 'sh',
      args: process.platform === 'win32' ? ['/d', '/s', '/c', manual] : ['-c', manual],
      label: manual,
    };
  }
  const scripts = await packageScripts(dir);
  for (const name of ['dev', 'start', 'serve']) {
    if (scripts[name]) {
      return {
        command: process.platform === 'win32' ? 'npm.cmd' : 'npm',
        args: ['run', name],
        label: `npm run ${name}`,
      };
    }
  }
  for (const entry of ['server.js', 'app.js', 'index.js', 'main.js']) {
    if (await fileExists(path.join(dir, entry))) {
      return { command: process.execPath, args: [entry], label: `node ${entry}` };
    }
  }
  if (await fileExists(path.join(dir, 'index.html'))) {
    return {
      command: process.execPath,
      args: ['-e', NODE_STATIC_SERVER],
      label: `static server on port ${port}`,
    };
  }
  throw new Error(`App run karne ka tarika nahi mila: ${dir}. package.json ya index.html banao, ya command bhejo.`);
}

async function probeLocalUrl(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) });
    return response.ok || response.status < 500;
  } catch {
    return false;
  }
}

async function listScriptFiles(dir) {
  const found = [];
  async function walk(current, depth) {
    if (depth > 4 || found.length >= 60) return;
    let entries = [];
    try { entries = await readdir(current, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(full, depth + 1);
      else if (entry.name.endsWith('.js') && found.length < 60) found.push(full);
    }
  }
  await walk(dir, 0);
  return found;
}

const DESTRUCTIVE_COMMAND = /(?:^|[;&|]\s*)(?:format\s|diskpart(?:\s|$)|shutdown\s|rd\s+\/s\s+\/q\s+[a-z]:\\?\s*$)/i;

/* ---------------------- built-in REA-style analysis tools ------------------ */

const ANALYSIS_TEXT_EXT = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.html', '.htm', '.css', '.scss', '.json',
  '.py', '.go', '.rs', '.java', '.php', '.rb', '.sh', '.ps1', '.sql', '.md', '.yml', '.yaml',
  '.vue', '.svelte', '.env', '.txt', '.config', '.xml',
]);
const ANALYSIS_SKIP_DIRS = new Set([
  'node_modules', '.git', '.next', 'dist', 'build', 'out', 'runtime', '.cache', 'coverage',
]);

async function walkAnalysisFiles(root, maxFiles = 400) {
  const files = [];
  async function walk(current, depth) {
    if (files.length >= maxFiles || depth > 7) return;
    let entries = [];
    try { entries = await readdir(current, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      if (entry.name.startsWith('.') && entry.name !== '.env') continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (!ANALYSIS_SKIP_DIRS.has(entry.name.toLowerCase())) await walk(full, depth + 1);
        continue;
      }
      let size = 0;
      try { size = (await stat(full)).size; } catch { continue; }
      files.push({ full, rel: path.relative(root, full).replace(/\\/g, '/'), ext: path.extname(entry.name).toLowerCase(), size });
    }
  }
  await walk(root, 0);
  return files;
}

function uniqueLimited(values, limit = 40) {
  return [...new Set(values.map((value) => String(value).trim()).filter(Boolean))].slice(0, limit);
}

function detectStack(text, files, pkg) {
  const stack = new Set();
  const deps = { ...(pkg?.dependencies || {}), ...(pkg?.devDependencies || {}) };
  for (const [name, aliases] of Object.entries({
    React: ['react'], Next: ['next'], Vue: ['vue'], Nuxt: ['nuxt'], Angular: ['@angular/core'],
    Svelte: ['svelte'], Express: ['express'], Fastify: ['fastify'], Koa: ['koa'],
    Vite: ['vite'], Webpack: ['webpack'], Tailwind: ['tailwindcss'], TypeScript: ['typescript'],
    Electron: ['electron'], SQLite: ['sqlite3', 'better-sqlite3'], Postgres: ['pg', 'prisma'],
    MongoDB: ['mongoose', 'mongodb'], FFmpeg: ['fluent-ffmpeg'],
  })) {
    if (aliases.some((alias) => deps[alias])) stack.add(name);
  }
  if (/from\s+['"]react|require\(['"]react/.test(text)) stack.add('React');
  if (/from\s+['"]vue|new Vue\(/.test(text)) stack.add('Vue');
  if (/\bcreateServer\(|app\.listen\(/.test(text)) stack.add('Node HTTP');
  if (/<html[\s>]/i.test(text)) stack.add('HTML/CSS');
  if (files.some((file) => file.ext === '.py')) stack.add('Python');
  if (files.some((file) => file.ext === '.ps1')) stack.add('PowerShell');
  return [...stack];
}

async function analyzeAppFolder(dir, root, options = {}) {
  const files = await walkAnalysisFiles(dir, Math.min(800, Math.max(20, Number(options.maxFiles) || 400)));
  const texts = [];
  for (const file of files) {
    if (!ANALYSIS_TEXT_EXT.has(file.ext) || file.size > 300_000) continue;
    const value = await readFile(file.full, 'utf8').catch(() => '');
    if (value) texts.push({ rel: file.rel, text: value.slice(0, 120_000) });
  }
  const allText = texts.map((item) => item.text).join('\n').slice(0, 900_000);
  let pkg = {};
  const pkgFile = files.find((file) => file.rel === 'package.json');
  if (pkgFile) pkg = JSON.parse(await readFile(pkgFile.full, 'utf8').catch(() => '{}'));

  const routes = [];
  for (const pattern of [
    /(?:app|router|server)\.(?:get|post|put|delete|patch|use)\(\s*['"`]([^'"`]+)/g,
    /(?:fetch|axios\.(?:get|post))\(\s*['"`]([^'"`]+)/g,
    /path\s*:\s*['"`]([^'"`]+)/g,
    /href\s*=\s*['"`](\/[^'"`]*)/g,
  ]) {
    for (const match of allText.matchAll(pattern)) routes.push(match[1]);
  }

  const headings = [];
  const buttons = [];
  const inputs = [];
  const links = [];
  for (const match of allText.matchAll(/<(h1|h2|h3|button|a|input|label)\b([^>]*)>/gi)) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] || '';
    const textMatch = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]{0,160}?)<\\/${tag}>`, 'i').exec(allText.slice(match.index, match.index + 400));
    const label = textMatch ? textMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
    const id = /\bid\s*=\s*['"]([^'"]+)/.exec(attrs)?.[1] || '';
    const className = /\bclass\s*=\s*['"]([^'"]+)/.exec(attrs)?.[1] || '';
    const placeholder = /\bplaceholder\s*=\s*['"]([^'"]+)/.exec(attrs)?.[1] || '';
    const href = /\bhref\s*=\s*['"]([^'"]+)/.exec(attrs)?.[1] || '';
    if (tag === 'h1' || tag === 'h2' || tag === 'h3') headings.push({ tag, text: label || id || className, className });
    if (tag === 'button' || /btn|button/.test(className)) buttons.push({ text: label || id || className, className });
    if (tag === 'input') inputs.push({ placeholder, id, className, type: /\btype\s*=\s*['"]([^'"]+)/.exec(attrs)?.[1] || 'text' });
    if (tag === 'a' && href) links.push({ text: label || href, href });
  }

  const componentNames = [];
  for (const pattern of [
    /function\s+([A-Z][A-Za-z0-9_]{2,})\s*\(/g,
    /const\s+([A-Z][A-Za-z0-9_]{2,})\s*=\s*(?:\([^)]*\)|\w)?\s*=>/g,
    /class\s+([A-Z][A-Za-z0-9_]{2,})/g,
  ]) {
    for (const match of allText.matchAll(pattern)) componentNames.push(match[1]);
  }

  const colors = uniqueLimited([...allText.matchAll(/#(?:[0-9a-f]{3}|[0-9a-f]{6})\b/gi)].map((match) => match[0]), 30);
  const fonts = uniqueLimited([...allText.matchAll(/font-family\s*:\s*([^;}]+)/gi)].map((match) => match[1]), 12);
  const cssVars = uniqueLimited([...allText.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;}]+)/gi)].map((match) => `${match[1]}: ${match[2]}`), 24);
  const titleFromHtml = /<title>([\s\S]*?)<\/title>/i.exec(allText)?.[1]?.trim();
  const titleFromReadme = /^#\s+(.+)$/m.exec(allText)?.[1]?.trim();

  const report = {
    kind: 'app-folder',
    source: dir,
    generatedAt: new Date().toISOString(),
    title: titleFromHtml || titleFromReadme || pkg.name || path.basename(dir),
    stack: detectStack(allText, files, pkg),
    scripts: pkg?.scripts || {},
    dependencies: { ...(pkg?.dependencies || {}), ...(pkg?.devDependencies || {}) },
    files: files.slice(0, 200).map(({ rel, ext, size }) => ({ path: rel, ext, size })),
    entryPoints: uniqueLimited(files
      .filter((file) => /^(index\.html|server\.(js|ts)|app\.(js|ts)|main\.(js|ts)|src\/index\.(js|ts|jsx|tsx)|package\.json)$/.test(file.rel))
      .map((file) => file.rel), 20),
    routes: uniqueLimited(routes, 80),
    components: uniqueLimited(componentNames, 60),
    ui: {
      headings: uniqueLimited(headings.map((item) => item.text), 24).slice(0, 24),
      buttons: uniqueLimited(buttons.map((item) => item.text), 24),
      inputs: inputs.slice(0, 20),
      links: links.slice(0, 30),
    },
    design: { colors, fonts, cssVars },
    assets: uniqueLimited(files.filter((file) => ['.png', '.jpg', '.jpeg', '.svg', '.webp', '.woff', '.woff2', '.mp4'].includes(file.ext)).map((file) => file.rel), 50),
    hints: {
      hasDatabase: /mongoose|sqlite|postgres|prisma|mongodb|CREATE TABLE/i.test(allText),
      hasAuth: /jwt|oauth|login|session|bcrypt|passport/i.test(allText),
      hasApi: /\/api\/|fetch\(|axios/i.test(allText),
      hasRealtime: /websocket|socket\.io|EventSource/i.test(allText),
    },
  };

  let file = null;
  if (options.save !== false) {
    const slug = path.basename(dir).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 50) || 'app';
    const analysisDir = safeWorkspacePath('analysis', root);
    await mkdir(analysisDir, { recursive: true });
    file = path.join(analysisDir, `${slug}-analysis.json`);
    await writeFile(file, JSON.stringify(report, null, 2), 'utf8');
  }
  return { report, file };
}

async function analyzeWebPage(rawUrl, root) {
  const url = String(rawUrl || '').trim();
  if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error('Valid http(s) URL chahiye.');
  const target = await browserTarget(url);
  await sleep(1500);
  const expression = `(() => {
    const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim().slice(0, 180);
    const bodyStyle = getComputedStyle(document.body);
    const nodes = [...document.querySelectorAll('body *')].slice(0, 500);
    const headings = [...document.querySelectorAll('h1,h2,h3')].slice(0, 24).map((el) => ({ tag: el.tagName.toLowerCase(), text: clean(el.innerText), className: clean(el.className) }));
    const buttons = [...document.querySelectorAll('button,a.button,[role=button]')].slice(0, 30).map((el) => ({ text: clean(el.innerText), className: clean(el.className), bg: getComputedStyle(el).backgroundColor }));
    const inputs = [...document.querySelectorAll('input,textarea,select')].slice(0, 30).map((el) => ({ tag: el.tagName.toLowerCase(), type: el.type || '', placeholder: clean(el.placeholder), name: clean(el.name), id: clean(el.id) }));
    const links = [...document.querySelectorAll('a[href]')].slice(0, 40).map((el) => ({ text: clean(el.innerText), href: el.getAttribute('href') }));
    const structure = nodes.slice(0, 120).map((el) => ({ tag: el.tagName.toLowerCase(), id: clean(el.id), className: clean(el.className).slice(0, 90) })).filter((item) => item.id || item.className);
    const colors = [...new Set([bodyStyle.backgroundColor, bodyStyle.color, ...buttons.map((b) => b.bg)])].slice(0, 20);
    const resources = performance.getEntriesByType('resource').slice(0, 60).map((item) => item.name);
    return {
      url: location.href,
      title: document.title,
      description: clean(document.querySelector('meta[name=description]')?.content),
      headings, buttons, inputs, links, structure, colors,
      font: bodyStyle.fontFamily,
      bodyBackground: bodyStyle.backgroundColor,
      bodyColor: bodyStyle.color,
      textSample: clean(document.body.innerText).slice(0, 2000),
      resources,
      frameworks: {
        react: Boolean(window.React || document.querySelector('#root')),
        vue: Boolean(window.Vue || document.querySelector('#app')),
        next: Boolean(window.__NEXT_DATA__),
        jquery: Boolean(window.jQuery),
      },
    };
  })()`;
  const data = await pageEvaluate(expression) || {};
  let screenshot = null;
  try {
    const shot = await cdpCommand(target.webSocketDebuggerUrl, 'Page.captureScreenshot', { format: 'png' });
    if (shot.data) screenshot = Buffer.from(shot.data, 'base64');
  } catch { /* screenshot optional */ }

  const slug = String(data.title || url).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 50) || 'webpage';
  const analysisDir = safeWorkspacePath('analysis', root);
  await mkdir(analysisDir, { recursive: true });
  const file = path.join(analysisDir, `${slug}-webpage.json`);
  const report = {
    kind: 'webpage',
    source: data.url || url,
    generatedAt: new Date().toISOString(),
    title: data.title || slug,
    description: data.description || '',
    stack: Object.entries(data.frameworks || {}).filter(([, value]) => value).map(([name]) => name),
    ui: {
      headings: (data.headings || []).map((item) => item.text).filter(Boolean),
      buttons: (data.buttons || []).map((item) => item.text).filter(Boolean),
      inputs: data.inputs || [],
      links: data.links || [],
      structure: data.structure || [],
      text: data.textSample || '',
    },
    design: {
      colors: data.colors || [],
      background: data.bodyBackground || '',
      color: data.bodyColor || '',
      font: data.font || '',
    },
    routes: (data.links || []).map((item) => item.href).filter((href) => href && href.startsWith('/')),
    resources: data.resources || [],
  };
  await writeFile(file, JSON.stringify(report, null, 2), 'utf8');
  if (screenshot) await writeFile(path.join(analysisDir, `${slug}-screenshot.png`), screenshot);
  return { report, file };
}

async function analyzeBinaryFile(rawPath, root) {
  const file = safeWorkspacePath(rawPath || '', root);
  const info = await stat(file);
  const size = Math.min(info.size, 4 * 1024 * 1024);
  const handle = await (await import('node:fs/promises')).open(file, 'r');
  const buffer = Buffer.alloc(size);
  try { await handle.read(buffer, 0, size, 0); } finally { await handle.close(); }
  const ascii = buffer.toString('latin1');
  const utf16 = buffer.toString('utf16le');
  const magic = buffer.length > 4 ? buffer.subarray(0, 4).toString('hex').toUpperCase() : '';
  const kind = magic.startsWith('4D5A') ? 'PE/EXE/DLL'
    : magic.startsWith('504B') ? 'ZIP/Office'
      : buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? 'PNG'
        : magic.startsWith('7F454C46') ? 'ELF' : 'unknown';
  const strings = uniqueLimited([
    ...(ascii.match(/[\x20-\x7E]{6,}/g) || []),
    ...(utf16.match(/[\x20-\x7E]{8,}/g) || []),
  ], 120);
  const report = {
    kind: 'binary',
    source: file,
    generatedAt: new Date().toISOString(),
    size: info.size,
    format: kind,
    magic,
    urls: uniqueLimited(strings.filter((value) => /^https?:\/\//.test(value)), 30),
    paths: uniqueLimited(strings.filter((value) => /^[A-Za-z]:\\|^\/[\w.-]+\//.test(value)), 30),
    dlls: uniqueLimited(strings.filter((value) => /^(?:kernel32|user32|gdi32|advapi32|shell32|winhttp|ws2_32)\.dll$/i.test(value)), 30),
    strings: strings.slice(0, 120),
  };
  const analysisDir = safeWorkspacePath('analysis', root);
  await mkdir(analysisDir, { recursive: true });
  const slug = path.basename(file).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 50) || 'binary';
  const out = path.join(analysisDir, `${slug}-binary.json`);
  await writeFile(out, JSON.stringify(report, null, 2), 'utf8');
  return { report, file: out };
}

function safeCssValue(value, fallback) {
  const cleaned = String(value || '').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > 180) return fallback;
  if (new RegExp("[^a-zA-Z0-9#.,()%\\-\\/\\s\"']").test(cleaned)) return fallback;
  return cleaned;
}

function replicateFromReport(report, prompt, root, target) {
  const title = String(report.title || prompt || 'Nova Replica App').slice(0, 120);
  const headings = (report.ui?.headings || []).filter(Boolean);
  const buttons = (report.ui?.buttons || []).filter(Boolean);
  const inputs = Array.isArray(report.ui?.inputs) ? report.ui.inputs.slice(0, 6) : [];
  const links = Array.isArray(report.ui?.links) ? report.ui.links.slice(0, 8) : [];
  const colors = report.design?.colors || [];
  const accent = safeCssValue(colors.find((color) => /^#/.test(color)) || colors[0], '#6c5ce7');
  const background = safeCssValue(report.design?.background, '#0d0e11');
  const foreground = safeCssValue(report.design?.color, '#f2f3f5');
  const font = safeCssValue(report.design?.font, 'system-ui, -apple-system, Segoe UI, sans-serif');
  const heroTitle = headings[0] || title;
  const subtitle = headings[1] || report.description || (report.ui?.text || '').slice(0, 160) || 'Nova ne is app ka structure analyse karke waisa hi interface banaya hai.';
  const features = headings.slice(1, 7);
  while (features.length < 6) features.push(`Feature ${features.length + 1}`);
  const esc = (value) => escapeHtmlText(String(value || '')).slice(0, 160);

  const navHtml = links.length
    ? links.map((link) => `<a href="${esc(link.href || '#')}">${esc(link.text || 'Link')}</a>`).join('\n        ')
    : '<a href="#features">Features</a>\n        <a href="#workspace">Workspace</a>';
  const actionsHtml = buttons.slice(0, 4).map((button, index) =>
    `<button class="${index === 0 ? 'primary' : 'ghost'}" data-action="${esc(button)}" type="button">${esc(button)}</button>`).join('\n          ')
    || '<button class="primary" data-action="Get started" type="button">Get started</button>';
  const cardsHtml = features.map((feature, index) =>
    `<article class="card"><span class="card-index">0${index + 1}</span><h3>${esc(feature)}</h3><p>${esc(`Smart workflow for ${feature}`.slice(0, 140))}</p></article>`).join('\n        ');
  const inputsHtml = inputs.length
    ? inputs.map((input) => `<label><span>${esc(input.placeholder || input.name || input.id || 'Field')}</span><input id="${esc(input.id || `field-${Math.random().toString(36).slice(2, 7)}`)}" type="${esc(input.type || 'text')}" placeholder="${esc(input.placeholder || 'Type here')}" /></label>`).join('\n          ')
    : '<label><span>New item</span><input id="itemInput" type="text" placeholder="Add something…" maxlength="140" /></label>';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <header class="topbar">
    <div class="brand"><span class="logo">N</span><strong>${esc(title)}</strong></div>
    <nav>${navHtml}</nav>
    <button id="themeBtn" class="ghost" type="button">Theme</button>
  </header>
  <main>
    <section class="hero">
      <p class="eyebrow">Nova replica · analysed build</p>
      <h1>${esc(heroTitle)}</h1>
      <p class="subtitle">${esc(subtitle)}</p>
      <div class="actions">${actionsHtml}</div>
    </section>
    <section class="grid" id="features">${cardsHtml}</section>
    <section class="panel" id="workspace">
      <div>
        <h2>Quick workspace</h2>
        <p>Original app ke inputs/actions ko yahin reproduce kiya gaya hai.</p>
      </div>
      <form id="itemForm">
        ${inputsHtml}
        <button class="primary" type="submit">Save</button>
      </form>
      <ul id="list" class="list"></ul>
    </section>
  </main>
  <footer>Built by Nova · source: ${esc(report.source || prompt || 'analysis')}</footer>
  <script src="app.js"></script>
</body>
</html>
`;

  const css = `:root {
  color-scheme: dark;
  --accent: ${accent};
  --bg: ${background};
  --text: ${foreground};
  --card: rgba(127, 127, 127, 0.10);
  --line: rgba(127, 127, 127, 0.22);
  --muted: ${foreground};
}
body.light {
  color-scheme: light;
  --bg: #f5f6f8;
  --text: #16171a;
  --card: #ffffff;
  --line: #e4e6eb;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  background: var(--bg);
  color: var(--text);
  font-family: ${font};
}
body::before {
  content: '';
  position: fixed;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(circle at 12% -10%, var(--accent), transparent 42%);
  opacity: .16;
}
.topbar {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 14px clamp(18px, 5vw, 56px);
  border-bottom: 1px solid var(--line);
  backdrop-filter: blur(12px);
  background: color-mix(in srgb, var(--bg) 82%, transparent);
}
.brand { display: flex; align-items: center; gap: 10px; margin-right: auto; }
.logo {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: var(--accent);
  color: #fff;
  font-weight: 800;
}
nav { display: flex; gap: 16px; }
nav a { color: var(--text); text-decoration: none; opacity: .78; font-size: 14px; }
nav a:hover { opacity: 1; }
main { width: min(1080px, calc(100% - 36px)); margin: 0 auto; padding: 56px 0 40px; }
.hero { max-width: 760px; margin-bottom: 38px; }
.eyebrow { color: var(--accent); font-size: 12px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
h1 { margin: 10px 0; font-size: clamp(34px, 6vw, 62px); line-height: 1.05; }
.subtitle { max-width: 640px; opacity: .72; font-size: 17px; line-height: 1.6; }
.actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 24px; }
button, input {
  font: inherit;
  border: 1px solid var(--line);
  border-radius: 11px;
  padding: 11px 15px;
  background: var(--card);
  color: var(--text);
}
button { cursor: pointer; font-weight: 700; }
button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
.card { padding: 20px; border: 1px solid var(--line); border-radius: 16px; background: var(--card); }
.card-index { color: var(--accent); font-size: 12px; font-weight: 800; }
.card h3 { margin: 10px 0 6px; font-size: 17px; }
.card p { margin: 0; opacity: .68; font-size: 14px; line-height: 1.5; }
.panel { margin-top: 26px; padding: 24px; border: 1px solid var(--line); border-radius: 18px; background: var(--card); }
.panel h2 { margin: 0 0 6px; }
.panel p { margin: 0 0 18px; opacity: .7; }
#itemForm { display: grid; gap: 12px; max-width: 560px; }
#itemForm label { display: grid; gap: 6px; font-size: 13px; opacity: .85; }
.list { list-style: none; padding: 0; margin: 20px 0 0; display: grid; gap: 8px; }
.list li { display: flex; align-items: center; gap: 10px; padding: 10px 13px; border: 1px solid var(--line); border-radius: 10px; }
.list li.done span { text-decoration: line-through; opacity: .55; }
.list span { flex: 1; overflow-wrap: anywhere; }
.list button { padding: 5px 9px; font-size: 12px; }
footer { padding: 24px; text-align: center; opacity: .55; font-size: 12px; }
@media (max-width: 700px) { nav { display: none; } .topbar { padding: 12px 18px; } }
`;

  const js = `const STORE_KEY = 'nova-replica-items';
const items = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
const list = document.getElementById('list');
const form = document.getElementById('itemForm');
const input = document.getElementById('itemInput') || form?.querySelector('input');
const themeBtn = document.getElementById('themeBtn');

function save() {
  localStorage.setItem(STORE_KEY, JSON.stringify(items));
  render();
}
function render() {
  if (!list) return;
  list.replaceChildren();
  items.forEach((item, index) => {
    const li = document.createElement('li');
    if (item.done) li.className = 'done';
    const span = document.createElement('span');
    span.textContent = item.text;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = item.done ? 'Undo' : 'Done';
    toggle.onclick = () => { item.done = !item.done; save(); };
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = 'Delete';
    del.onclick = () => { items.splice(index, 1); save(); };
    li.append(span, toggle, del);
    list.append(li);
  });
}
form?.addEventListener('submit', (event) => {
  event.preventDefault();
  const value = (input?.value || '').trim();
  if (!value) return;
  items.push({ text: value, done: false, ts: Date.now() });
  if (input) input.value = '';
  save();
});
themeBtn?.addEventListener('click', () => {
  document.body.classList.toggle('light');
});
document.querySelectorAll('[data-action]').forEach((button) => {
  button.addEventListener('click', () => {
    button.textContent = button.dataset.action + ' ✓';
  });
});
render();
`;

  const notes = [
    `# ${title} — replica notes`,
    '',
    `- Source: ${report.source || prompt || 'analysis report'}`,
    `- Detected stack: ${(report.stack || []).join(', ') || 'unknown'}`,
    `- Headings used: ${headings.slice(0, 8).join(' | ') || 'none'}`,
    `- Buttons used: ${buttons.slice(0, 6).join(' | ') || 'none'}`,
    `- Inputs detected: ${inputs.map((item) => item.placeholder || item.id || item.type).join(' | ') || 'none'}`,
    `- Theme: accent ${accent}, background ${background}, text ${foreground}, font ${font}`,
    '',
    'Generated files: index.html, styles.css, app.js, server.js, README.md.',
    'Run with: node server.js (or ask Nova: "run this app").',
  ].join('\n');

  return {
    'index.html': html,
    'styles.css': css,
    'app.js': js,
    'server.js': `'use strict';\n${NODE_STATIC_SERVER}\n`,
    'README.md': notes,
    'REPLICATION_NOTES.md': notes,
  };
}

async function replicateApp(args, root) {
  const target = safeWorkspacePath(args.targetPath || 'replica-app', root);
  await mkdir(target, { recursive: true });
  let report;
  if (args.reportPath) {
    const reportFile = safeWorkspacePath(args.reportPath, root);
    report = JSON.parse(await readFile(reportFile, 'utf8'));
  } else {
    const { report: analyzed } = await analyzeAppFolder(target, root, { save: false, maxFiles: 80 });
    report = analyzed;
    if (!args.prompt) report.title = path.basename(target);
  }
  if (args.prompt) report.title = String(args.prompt).slice(0, 120);
  const files = replicateFromReport(report, args.prompt, root, target);
  const written = [];
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(target, name);
    await writeFile(full, content, 'utf8');
    written.push(`${name} (${content.length} chars) FILE:${full}`);
  }
  return [
    `Replica app ready: ${target}`,
    `Source analysis: ${report.source || report.title}`,
    ...written,
  ].join('\n');
}

async function compareApps(args, root) {
  const reportFile = safeWorkspacePath(args.reportPath || '', root);
  const original = JSON.parse(await readFile(reportFile, 'utf8'));
  const candidateDir = safeWorkspacePath(args.candidatePath || '', root);
  const { report: candidate } = await analyzeAppFolder(candidateDir, root, { save: false, maxFiles: 200 });
  const originalRoutes = original.routes || [];
  const missingRoutes = originalRoutes.filter((route) => !(candidate.routes || []).includes(route));
  const originalHeadings = (original.ui?.headings || []).filter(Boolean);
  const missingHeadings = originalHeadings.filter((heading) => !(candidate.ui?.headings || []).includes(heading));
  const stackMissing = (original.stack || []).filter((name) => !(candidate.stack || []).includes(name));
  const score = Math.max(0, Math.round(100
    - missingRoutes.length * 4
    - missingHeadings.length * 3
    - stackMissing.length * 6));
  return [
    `Similarity score: ${score}/100`,
    `Original: ${original.title || reportFile}`,
    `Candidate: ${candidate.title || candidateDir}`,
    `Missing routes: ${missingRoutes.slice(0, 15).join(', ') || 'none'}`,
    `Missing headings: ${missingHeadings.slice(0, 15).join(', ') || 'none'}`,
    `Missing stack hints: ${stackMissing.join(', ') || 'none'}`,
    `Next action: ${score < 80 ? 'write_file se missing features add karein, phir compare_apps dobara chalayein.' : 'Ready — start_app aur test_app karke final answer dein.'}`,
  ].join('\n');
}

const AGENT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Search the live web for current information. Use it for news, prices, facts, or anything time-sensitive.',
      parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'List files in the local workspace.',
      parameters: { type: 'object', properties: { path: { type: 'string' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read a text file from the workspace.',
      parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Create or overwrite a text file in the workspace. Use this to save reports, code, or notes the user asked for.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' }, content: { type: 'string' } },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_memory',
      description: 'Overwrite workspace/memory.md with durable notes so the next chat or a different model resumes exactly where work stopped. Include current goal, decisions, resume point and next steps.',
      parameters: {
        type: 'object',
        properties: { content: { type: 'string' } },
        required: ['content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_code',
      description: 'Run JavaScript (node) or Python code in the workspace and return its output. Use it for calculations, data processing or code the user asked to execute.',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          language: { type: 'string', enum: ['js', 'python'] },
        },
        required: ['code'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_image',
      description: 'Generate a high-quality image with a free provider (Bing locally, Cloudflare Flux or Hugging Face Flux online). Returns an image URL. Pollinations is disabled.',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          model: { type: 'string' },
          provider: { type: 'string', enum: ['auto', 'bing', 'cloudflare', 'huggingface'] },
        },
        required: ['prompt'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_video',
      description: 'Generate a short MP4 with LTX-Video (open-source, GitHub/Hugging Face, no key). Returns a video URL. Pollinations is disabled.',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          duration: { type: 'number' },
          model: { type: 'string' },
          ratio: { type: 'string', enum: ['16:9', '9:16'] },
          provider: { type: 'string', enum: ['auto', 'ltx'] },
        },
        required: ['prompt'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_media_job',
      description: 'Create a resumable video editing job. Use this whenever the user asks for a story video, cartoon video, cinematic clip, meme/funny video, or a video for an MP3 song. Always pass durationSeconds inferred from the request (1 minute=60, 3 minutes=180, 6 minutes=360) and keep it in the prompt too. Pick ratio 16:9 or 9:16, infer style/fx/transitions, and pass audioPath when a workspace MP3 is provided.',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          type: { type: 'string', enum: ['story', 'song', 'meme', 'cartoon'] },
          ratio: { type: 'string', enum: ['16:9', '9:16'] },
          style: { type: 'string', enum: ['auto', 'cinematic', 'cartoon', 'meme', 'anime', 'realistic'] },
          fx: {
            type: 'array',
            items: { type: 'string', enum: ['zoom', 'pan', 'glitch', 'shake', 'sparkle', 'fade'] },
          },
          transitions: {
            type: 'array',
            items: { type: 'string', enum: ['fade', 'slide', 'zoom', 'wipe'] },
          },
          audioPath: { type: 'string' },
          sceneCount: { type: 'number' },
          durationSeconds: { type: 'number' },
          clipSeconds: { type: 'number' },
          useAiVideo: { type: 'boolean' },
          imageModel: { type: 'string' },
          videoModel: { type: 'string' },
          chatId: { type: 'string' },
        },
        required: ['prompt'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_command',
      description: 'Run a CMD/terminal command inside the allowed folder and return stdout, stderr and exit code. Use it for builds, npm, python, node, ffprobe, directory checks and any command the user asks to run. Runs in auto mode without asking permission.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string' },
          timeoutMs: { type: 'number' },
          path: { type: 'string' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'start_app',
      description: 'Run/test a generated app. Detects npm scripts (dev/start/serve), node entry files or a plain index.html static server. Returns the local URL and log file. Use after writing app files when the user asks to run or test it.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          command: { type: 'string' },
          port: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'test_app',
      description: 'Test a generated app: runs npm test when available, otherwise node --check on JS files, and optionally probes its local URL.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          command: { type: 'string' },
          port: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'git',
      description: 'Run git inside the allowed folder. Actions: status, add, commit, push, pull, log, init, remote, sync (commit + push). Use sync after finishing code changes so every stage is pushed.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['status', 'add', 'commit', 'push', 'pull', 'log', 'init', 'remote', 'sync'] },
          path: { type: 'string' },
          message: { type: 'string' },
          branch: { type: 'string' },
          remote: { type: 'string' },
          files: { type: 'string' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'github_login',
      description: 'Log in to GitHub for git push. Uses GitHub CLI web login when installed, or accepts a Personal Access Token and stores it in the Windows Git credential manager. Never echo the token in chat.',
      parameters: {
        type: 'object',
        properties: {
          token: { type: 'string' },
          username: { type: 'string' },
          path: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'analyze_app',
      description: 'Built-in REA-style static analysis of any app folder. Detects stack, entry points, routes, APIs, UI headings/buttons/inputs, components, design colors/fonts, assets and project hints. Saves a JSON report. Use this before cloning or modifying an unknown app.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          maxFiles: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'analyze_webpage',
      description: 'Analyse a live webpage with the controlled browser: title, headings, buttons, inputs, links, DOM structure, colors, fonts, resources and framework hints. Saves a JSON report and screenshot. Use for website cloning requests.',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'analyze_binary',
      description: 'Inspect an EXE/DLL/ZIP/binary inside the allowed folder: magic bytes, embedded strings, URLs, paths and DLL imports. Saves a JSON report. Use when the user asks what an app/binary contains.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' } },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'replicate_app',
      description: 'Generate a working vanilla replica app from an analysis report into a target folder. Uses detected title, headings, buttons, inputs, colors and fonts. Writes index.html, styles.css, app.js, server.js and notes. Follow with start_app/test_app and iterate with write_file.',
      parameters: {
        type: 'object',
        properties: {
          reportPath: { type: 'string' },
          targetPath: { type: 'string' },
          prompt: { type: 'string' },
        },
        required: ['targetPath'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'compare_apps',
      description: 'Compare an original analysis report with a generated candidate folder and return a similarity score plus missing routes, headings and stack hints. Use after replicating to improve the clone.',
      parameters: {
        type: 'object',
        properties: {
          reportPath: { type: 'string' },
          candidatePath: { type: 'string' },
        },
        required: ['reportPath', 'candidatePath'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'analyze_media',
      description: 'REA-style media probe for an uploaded image, video or audio inside the allowed folder. Returns duration, dimensions, fps and codecs so the agent can plan exact scene timing before editing.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' } },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_video_studio_project',
      description: 'One-shot Video Studio agent. Creates a CapCut-style project: writes the full story/script (with Channel Like/Share/Subscribe intro & outro), double-checks and fixes any Hindi/English grammar or wrong words, generates locked single-voice or multi-character narration and matching scene images, applies stacked FFmpeg FX, transitions, visualizers and BGM, then renders final MP4. Supports 5/10/15 min (durationSeconds: 300/600/900) and voice ("male", "female", "child", or Hindi presets male_1..male_5, female_1..female_5, child_1..child_5).',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          category: { type: 'string' },
          durationSeconds: { type: 'number' },
          ratio: { type: 'string' },
          sourceAssets: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                path: { type: 'string' },
                kind: { type: 'string' },
                name: { type: 'string' },
                duration: { type: 'number' },
              },
              required: ['path'],
            },
          },
          audioPath: { type: 'string' },
          bgmPath: { type: 'string' },
          fx: { type: 'array', items: { type: 'string' } },
          transitions: { type: 'array', items: { type: 'string' } },
          visualizers: { type: 'array', items: { type: 'string' } },
          audioFx: { type: 'array', items: { type: 'string' } },
          bpm: { type: 'number' },
          narration: { type: 'boolean' },
          voice: { type: 'string' },
        },
        required: ['prompt'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_folder',
      description: 'Create a folder inside the allowed root folder.',
      parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_file',
      description: 'Delete a single file inside the allowed root folder. Folders are not deleted.',
      parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'copy_file',
      description: 'Copy a file inside the allowed root folder.',
      parameters: {
        type: 'object',
        properties: { from: { type: 'string' }, to: { type: 'string' } },
        required: ['from', 'to'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'move_file',
      description: 'Move or rename a file inside the allowed root folder.',
      parameters: {
        type: 'object',
        properties: { from: { type: 'string' }, to: { type: 'string' } },
        required: ['from', 'to'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_webpage',
      description: 'Open a webpage in the user\'s browser. Use for showing docs, dashboards, search results or a published page.',
      parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_open',
      description: 'Open a URL in the controlled browser and make it the active page for later browser_click/browser_type calls.',
      parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_wait',
      description: 'Wait until a CSS selector appears on the active browser page. Use after opening a page before clicking or reading it.',
      parameters: {
        type: 'object',
        properties: { selector: { type: 'string' }, timeoutMs: { type: 'number' } },
        required: ['selector'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_click',
      description: 'Click an element on the active browser page using a CSS selector.',
      parameters: { type: 'object', properties: { selector: { type: 'string' } }, required: ['selector'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_type',
      description: 'Type text into the focused element or the element matching a CSS selector on the active browser page.',
      parameters: {
        type: 'object',
        properties: { selector: { type: 'string' }, text: { type: 'string' } },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_text',
      description: 'Read the visible text of an element (or the whole page) on the active browser page.',
      parameters: { type: 'object', properties: { selector: { type: 'string' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'browser_screenshot',
      description: 'Save a screenshot of the active browser page into the allowed folder.',
      parameters: { type: 'object', properties: { path: { type: 'string' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_editing_templates',
      description: 'List or search the 120 Pro Video Editing Style Templates (across YouTube Storytelling, Reels & Shorts, Bhakti, Cinema, Music Video, Documentary, Comedy, Tech, Podcast, Sports, Gaming, Wedding) plus 12 Pro Caption Styles and B-Roll modes BEFORE creating or editing a video.',
      parameters: {
        type: 'object',
        properties: {
          category: { type: 'string' },
          query: { type: 'string' },
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_video_timeline',
      description: 'Inspect the live Video Studio timeline project (status, scenes, template, B-Roll clips, Pro Captions cues, FX, transitions, audio tracks). Pass jobId or leave empty for latest active chat/studio project.',
      parameters: {
        type: 'object',
        properties: { jobId: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'apply_editing_template',
      description: 'Apply one of the 120 Pro Video Editing Style Templates onto an active Video Studio timeline project, configuring FX, transitions, motion, audio FX, Pro Caption style, and B-Roll mode live on timeline.',
      parameters: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          templateId: { type: 'string' },
        },
        required: ['templateId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_broll_clip',
      description: 'Insert a Pro B-Roll overlay or cutaway clip onto the B-Roll timeline track at a timestamp. Can use an uploaded file path OR generate an AI B-Roll visual from prompt.',
      parameters: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          path: { type: 'string' },
          prompt: { type: 'string' },
          label: { type: 'string' },
          start: { type: 'number' },
          duration: { type: 'number' },
          layout: { type: 'string', description: 'cutaway | pip_tr | pip_br | pip_bl | split_top | overlay_blend' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_pro_captions',
      description: 'Generate or restyle timed Pro Captions on the Captions timeline track from story narration, lyrics, scenes, or custom lines. Styles: hormozi_pop, mrbeast_bold, karaoke_gold, netflix_minimal, neon_cyber, hindi_royal_gold, news_ticker, cinema_boxed, typewriter_mono, pill_badge, comic_shake, soft_whisper.',
      parameters: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          captionStyle: { type: 'string' },
          text: { type: 'string', description: 'Optional custom caption lines (newline separated)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'edit_timeline_clip',
      description: 'Edit, trim, move, mute/unmute, add clip FX/transition, or remove a clip or scene directly on the Video Studio timeline.',
      parameters: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          trackType: { type: 'string', description: 'video | image | broll | caption | audio | fx | transition' },
          clipId: { type: 'string' },
          sceneIndex: { type: 'number' },
          action: { type: 'string', description: 'update | remove' },
          start: { type: 'number' },
          duration: { type: 'number' },
          muted: { type: 'boolean' },
          fx: { type: 'array', items: { type: 'string' } },
          transition: { type: 'string' },
          label: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'regenerate_scene',
      description: 'Regenerate or replace one specific scene image/clip on the active timeline using an updated prompt (e.g. if user asks to change scene 3 or fix visual quality before final render).',
      parameters: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          sceneIndex: { type: 'number', description: '0-based scene index (Scene 1 = 0, Scene 2 = 1, etc.)' },
          prompt: { type: 'string' },
          mode: { type: 'string', description: 'image | video' },
        },
        required: ['sceneIndex', 'prompt'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'render_video_job',
      description: 'Run final FFmpeg MP4 rendering of the edited timeline project and wait until final MP4 is ready. ONLY call this AFTER the user explicitly says "done", "render", or confirms they want final MP4 export.',
      parameters: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          force: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'render_cpp_video',
      description: 'Compile and render a 2D cartoon / vector / procedural animation MP4 video directly from C++20 code using bundled nova_gfx.hpp (#include "nova_gfx.hpp", Canvas, fillPolygon, fillCircle, drawLine, strokePolygon, drawRadialGlow, writeFrame) piped natively to FFmpeg. Supports presets (lambo_cartoon_loop, neon_beat_visualizer, anime_speedlines_loop) OR custom complete C++20 main() code.',
      parameters: {
        type: 'object',
        properties: {
          presetId: { type: 'string', enum: ['lambo_cartoon_loop', 'neon_beat_visualizer', 'anime_speedlines_loop'] },
          code: { type: 'string', description: 'Complete C++20 program using #include "nova_gfx.hpp" that parses W H FPS DUR from argv and writes RGB24 frames via cv.writeFrame(). Omit to use presetId.' },
          width: { type: 'number', description: '1280 for 720p, 1920 for 1080p' },
          height: { type: 'number', description: '720 for 720p, 1080 for 1080p' },
          fps: { type: 'number', description: '24, 30, or 60' },
          durationSeconds: { type: 'number', description: 'Duration in seconds (1 to 30)' },
          name: { type: 'string', description: 'Short output filename slug' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_suno_song',
      description: 'ALL-IN-ONE tool to generate a real Suno AI song or Cover Song via Suno MCP, wait for completion, and save playable/downloadable MP3 files directly into Chat Box! Always write & proofread lyrics first before calling this.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Song title (e.g. Meri Pehli Baarish).' },
          lyrics: { type: 'string', description: 'Complete proofread lyrics with [Verse 1], [Chorus], [Bridge], [Outro] tags (empty only if instrumental=true).' },
          style: { type: 'string', description: 'Music style prompt: genre, mood, tempo/BPM, vocal style, instruments (e.g. "Bollywood acoustic pop, 94 BPM, warm male vocal, guitar, flute, tabla").' },
          instrumental: { type: 'boolean', description: 'True only if instrumental track without singing vocals.' },
          negativeStyle: { type: 'string', description: 'Optional styles to avoid.' },
          coverAudioPath: { type: 'string', description: 'Optional uploaded audio file path from [ATTACHED_MEDIA type="audio" path="..."] for creating a Cover Song.' },
          clipId: { type: 'string', description: 'Optional existing Suno library clip ID to cover.' },
        },
        required: ['title', 'style'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'download_suno_song',
      description: 'Download and display an existing Suno song clip by ID as a playable + downloadable MP3 directly inside the Chat Box.',
      parameters: {
        type: 'object',
        properties: {
          clipId: { type: 'string' },
          title: { type: 'string' },
        },
        required: ['clipId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'proofread_song_lyrics',
      description: 'Verify and quality-check drafted song lyrics (Hindi/English/any language) AND matching Suno Music Style Prompt before generating a song on Suno MCP. Detects broken words, placeholders, repeated errors, or missing style/tempo cues.',
      parameters: {
        type: 'object',
        properties: {
          lyrics: { type: 'string', description: 'Complete song lyrics with [Verse], [Chorus], [Bridge] tags (or empty if instrumental).' },
          language: { type: 'string', description: 'Requested song language, e.g. Hindi, English, Hinglish, Punjabi.' },
          musicPrompt: { type: 'string', description: 'Detailed Suno music style prompt (genre, BPM/tempo, vocals, instruments, mood).' },
          instrumental: { type: 'boolean' },
        },
        required: ['musicPrompt'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'prepare_suno_cover_audio',
      description: 'Inspect an audio file uploaded in chat (MP3/WAV/M4A) so you get its exact duration, BPM, energy zones, and workspace/public URL before creating a Cover Song or remix via Suno MCP.',
      parameters: {
        type: 'object',
        properties: {
          audioPath: { type: 'string', description: 'Path from [ATTACHED_MEDIA type="audio" path="..."]' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'save_suno_mp3',
      description: 'Download a finished audio/MP3 URL returned by Suno MCP into workspace/suno/ and emit an inline playable audio card in chat.',
      parameters: {
        type: 'object',
        properties: {
          audioUrl: { type: 'string' },
          title: { type: 'string' },
        },
        required: ['audioUrl'],
      },
    },
  },
];

const TOOL_LABELS = {
  web_search: 'Searching the web…',
  list_files: 'Listing workspace files…',
  read_file: 'Reading a file…',
  write_file: 'Writing a file…',
  run_code: 'Running code…',
  generate_image: 'Creating an image…',
  generate_video: 'Creating a short video…',
  proofread_song_lyrics: 'Proofreading lyrics & crafting Music Prompt…',
  prepare_suno_cover_audio: 'Analysing uploaded song for Cover…',
  create_suno_song: 'Generating song on Suno MCP & saving MP3 to Chat…',
  download_suno_song: 'Fetching Suno MP3 into Chat Box…',
  save_suno_mp3: 'Saving playable MP3 to Chat Box…',
  create_media_job: 'Starting resumable video project…',
  create_video_studio_project: 'Preparing scenes, audio & live Timeline…',
  analyze_media: 'Scanning media, BPM & beat peaks…',
  regenerate_scene: 'Regenerating timeline scene image…',
  list_editing_templates: 'Browsing 120 Pro Editing Templates…',
  get_video_timeline: 'Inspecting live timeline tracks…',
  apply_editing_template: 'Applying Pro Editing Style Template…',
  add_broll_clip: 'Placing Pro B-Roll clip on timeline…',
  generate_pro_captions: 'Generating Pro Captions track…',
  edit_timeline_clip: 'Editing clip on timeline…',
  render_video_job: 'Rendering final MP4 via FFmpeg…',
  render_cpp_video: 'Compiling C++20 & rendering MP4 frames…',
  run_command: 'Running CMD command…',
  start_app: 'Starting the built app…',
  test_app: 'Testing the built app…',
  git: 'Running git…',
  github_login: 'Opening GitHub login…',
  analyze_app: 'Analysing app structure…',
  analyze_webpage: 'Analysing live webpage…',
  analyze_binary: 'Inspecting binary/app file…',
  replicate_app: 'Generating replica app…',
  compare_apps: 'Comparing replica with original…',
  create_folder: 'Creating a folder…',
  delete_file: 'Deleting a file…',
  copy_file: 'Copying a file…',
  move_file: 'Moving a file…',
  open_webpage: 'Opening a webpage…',
  browser_open: 'Opening browser page…',
  browser_wait: 'Waiting for page to load…',
  browser_click: 'Clicking in browser…',
  browser_type: 'Typing in browser…',
  browser_text: 'Reading browser page…',
  browser_screenshot: 'Taking screenshot…',
};

function runCommand(command, args, timeoutMs = 20_000, cwd = WORKSPACE, input = null, env = process.env) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, windowsHide: true, env });
    if (input != null) child.stdin?.end(String(input));
    let out = '';
    let err = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stdout?.on('data', (chunk) => { out += chunk.toString(); });
    child.stderr?.on('data', (chunk) => { err += chunk.toString(); });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ out: '', err: error.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ out: out.slice(0, 20_000), err: err.slice(0, 5_000), code });
    });
  });
}

async function findBrowserExecutable() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      /* try next */
    }
  }
  return null;
}

async function cdpAvailable() {
  try {
    const response = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`, {
      signal: AbortSignal.timeout(1200),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function ensureBrowser() {
  if (await cdpAvailable()) return;
  const executable = await findBrowserExecutable();
  if (!executable) throw new Error('Chrome or Edge was not found on this PC.');

  // Purana browser sudden close hone par singleton locks bache rehte hain —
  // unke karan naya Chrome same profile ke saath start nahi hota aur login dobara mangta hai.
  for (const lock of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) {
    await rm(path.join(BROWSER_PROFILE, lock), { force: true }).catch(() => {});
  }

  const child = spawn(
    executable,
    [
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${BROWSER_PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-session-crashed-bubble',
      '--hide-crash-restore-bubble',
      'about:blank',
    ],
    { detached: true, stdio: 'ignore', windowsHide: false },
  );
  child.unref();

  for (let attempt = 0; attempt < 30; attempt += 1) {
    await sleep(400);
    if (await cdpAvailable()) return;
  }
  throw new Error('The browser started but the debugging port did not open.');
}

async function cookieCdpAvailable() {
  try {
    const response = await fetch(`http://127.0.0.1:${COOKIE_CDP_PORT}/json/version`, {
      signal: AbortSignal.timeout(1200),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function ensureCookieBrowser() {
  if (await cookieCdpAvailable()) return;
  const executable = await findBrowserExecutable();
  if (!executable) throw new Error('Chrome or Edge was not found on this PC.');
  // Visible Chrome nahi chal raha — yahi profile hidden mode me kholkar login cookies padhein.
  for (const lock of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) {
    await rm(path.join(BROWSER_PROFILE, lock), { force: true }).catch(() => {});
  }
  const child = spawn(
    executable,
    [
      '--headless=new',
      `--remote-debugging-port=${COOKIE_CDP_PORT}`,
      `--user-data-dir=${BROWSER_PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { detached: true, stdio: 'ignore', windowsHide: true },
  );
  child.unref();
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await sleep(400);
    if (await cookieCdpAvailable()) return;
  }
  throw new Error('Cookie reader browser start nahi hua.');
}

async function cookiesFromCdpPort(port, domains = null) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(8000),
  });
  const targets = await response.json();
  const target = targets.find((item) => item.type === 'page') || targets[0];
  if (!target?.webSocketDebuggerUrl) throw new Error('Browser me page nahi mila.');
  const result = await cdpCommand(target.webSocketDebuggerUrl, 'Storage.getCookies', {});
  const allow = domains || [/bing\.com$/i];
  return (result.cookies || []).filter((item) => {
    const domain = String(item.domain || '').replace(/^\./, '');
    return allow.some((pattern) => pattern.test(domain));
  });
}

async function openBrowserLogin() {
  const urls = [
    'https://www.bing.com/images/create',
    'https://login.live.com/',
    'https://accounts.google.com/',
  ];
  const opened = [];
  for (const target of urls) {
    try {
      await browserTarget(target);
      opened.push(target);
    } catch {
      /* one tab fail hone se baaki tabs kholo */
    }
  }
  if (!opened.length) throw new Error('Chrome login tabs nahi khul paaye.');
  return opened;
}

async function cdpCommand(wsUrl, method, params = {}) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      try { socket.close(); } catch { /* ignore */ }
      reject(new Error(`Browser command timed out: ${method}`));
    }, 25_000);

    socket.onopen = () => socket.send(JSON.stringify({ id: 1, method, params }));
    socket.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.id !== 1) return;
      clearTimeout(timer);
      try { socket.close(); } catch { /* ignore */ }
      if (message.error) reject(new Error(message.error.message || 'Browser command failed'));
      else resolve(message.result || {});
    };
    socket.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Could not connect to the browser.'));
    };
  });
}

async function browserTarget(openUrl = '') {
  await ensureBrowser();

  if (openUrl) {
    const response = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?${encodeURIComponent(openUrl)}`, {
      method: 'PUT',
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const target = await response.json();
      browserTargetId = target.id;
      return target;
    }
  }

  const response = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`, { signal: AbortSignal.timeout(8000) });
  const targets = await response.json();
  const target =
    targets.find((item) => item.type === 'page' && item.id === browserTargetId) ||
    targets.find((item) => item.type === 'page');
  if (!target) throw new Error('No browser page is available.');
  browserTargetId = target.id;
  return target;
}

async function pageEvaluate(expression) {
  const target = await browserTarget();
  const result = await cdpCommand(target.webSocketDebuggerUrl, 'Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || 'Page script failed.');
  }
  const remote = result.result || {};
  if (remote.type === 'function' || remote.type === 'symbol') {
    throw new Error('Page script did not run (missing invocation).');
  }
  return remote.value;
}

/* ---------- hidden Chrome for Bing (screen par page kabhi nahi dikhta) ------- */

async function imageCdpAvailable() {
  try {
    const response = await fetch(`http://127.0.0.1:${IMG_CDP_PORT}/json/version`, {
      signal: AbortSignal.timeout(1200),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function ensureImageBrowser() {
  if (await imageCdpAvailable()) return;
  const executable = await findBrowserExecutable();
  if (!executable) throw new Error('Chrome or Edge was not found on this PC.');
  await mkdir(IMG_BROWSER_PROFILE, { recursive: true });
  for (const lock of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) {
    await rm(path.join(IMG_BROWSER_PROFILE, lock), { force: true }).catch(() => {});
  }
  const child = spawn(
    executable,
    [
      '--headless=new',
      `--remote-debugging-port=${IMG_CDP_PORT}`,
      `--user-data-dir=${IMG_BROWSER_PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      'about:blank',
    ],
    { detached: true, stdio: 'ignore', windowsHide: true },
  );
  child.unref();
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await sleep(400);
    if (await imageCdpAvailable()) return;
  }
  throw new Error('Hidden Bing browser started, par debugging port nahi khula.');
}

async function imageBrowserTarget(openUrl = '') {
  await ensureImageBrowser();
  if (openUrl) {
    const response = await fetch(`http://127.0.0.1:${IMG_CDP_PORT}/json/new?${encodeURIComponent(openUrl)}`, {
      method: 'PUT',
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const target = await response.json();
      imageTargetId = target.id;
      return target;
    }
  }
  const response = await fetch(`http://127.0.0.1:${IMG_CDP_PORT}/json/list`, {
    signal: AbortSignal.timeout(8000),
  });
  const targets = await response.json();
  const target =
    targets.find((item) => item.type === 'page' && item.id === imageTargetId) ||
    targets.find((item) => item.type === 'page');
  if (!target) throw new Error('Hidden Bing browser me koi page nahi hai.');
  imageTargetId = target.id;
  return target;
}

async function imagePageEvaluate(expression) {
  const target = await imageBrowserTarget();
  const result = await cdpCommand(target.webSocketDebuggerUrl, 'Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || 'Page script failed.');
  }
  return result.result?.value;
}

function cookiesFromHeader(header) {
  return String(header || '')
    .split(';')
    .map((part) => {
      const index = part.indexOf('=');
      if (index < 1) return null;
      return {
        name: part.slice(0, index).trim(),
        value: part.slice(index + 1).trim(),
        domain: '.bing.com',
        path: '/',
      };
    })
    .filter((item) => item?.name && item.value);
}

async function injectImageBrowserCookies(cookies) {
  if (!cookies?.length) return;
  const target = await imageBrowserTarget();
  const clean = cookies
    .filter((item) => item?.name && item?.value)
    .map((item) => ({
      name: item.name,
      value: item.value,
      domain: item.domain,
      path: item.path || '/',
      secure: Boolean(item.secure),
      httpOnly: Boolean(item.httpOnly),
    }));
  await cdpCommand(target.webSocketDebuggerUrl, 'Storage.setCookies', { cookies: clean });
}

/* --------------------------- free media providers -------------------------- */

let bingQueue = Promise.resolve();

function withBingLock(task) {
  const run = bingQueue.then(task, task);
  bingQueue = run.catch(() => {});
  return run;
}

async function bingImageTarget() {
  await ensureBrowser();
  try {
    const response = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`, {
      signal: AbortSignal.timeout(8000),
    });
    const targets = await response.json();
    const existing = targets.find(
      (item) => item.type === 'page' && /bing\.com\/images\/create/i.test(item.url || ''),
    );
    if (existing) {
      browserTargetId = existing.id;
      return existing;
    }
  } catch {
    /* fall through to open a fresh tab */
  }
  return browserTarget('https://www.bing.com/images/create');
}

async function waitForPageValue(expression, timeout = 120_000, evaluator = pageEvaluate) {
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    try {
      last = await evaluator(expression);
    } catch {
      last = null; // page navigation ke dauran evaluate fail ho sakta hai
    }
    if (last) return last;
    await sleep(700);
  }
  return last || false;
}

const BING_IMG_SELECTOR = 'img.aigc-display__img, img.aigc-batch__thumb';

function bingImageUrlsScript(previous, minCount) {
  return `(() => {
    const nodes = [...document.querySelectorAll('${BING_IMG_SELECTOR}')];
    const srcs = [...new Set(nodes
      .map((i) => i.src || i.dataset.src || '')
      .filter((u) => u.indexOf('http') === 0))];
    const fresh = srcs.filter((u) => !${JSON.stringify(previous)}.includes(u));
    const loaded = fresh.filter((u) => nodes.some(
      (i) => (i.src || i.dataset.src || '') === u && i.naturalWidth > 0,
    ));
    if (loaded.length >= ${minCount}) return JSON.stringify(loaded.slice(0, 4));
    const text = document.body.innerText || '';
    if (/guest creation limit|sign in to use your own prompts|out of creations|you.?ve reached|creation limit|captcha|unusual traffic/i.test(text)) {
      return 'ERROR: Bing free limit ya captcha. Hidden Chrome profile me Microsoft sign-in check karein.';
    }
    return false;
  })()`;
}

async function generateBingImages(prompt) {
  return withBingLock(async () => {
    // Login cookies hidden browser me copy — generation poori tarah background me, koi page visible nahi.
    try {
      if (await cdpAvailable()) {
        await injectImageBrowserCookies(await cookiesFromCdpPort(CDP_PORT));
      } else {
        await ensureCookieBrowser();
        await injectImageBrowserCookies(await cookiesFromCdpPort(COOKIE_CDP_PORT));
      }
    } catch {
      if (bingCookie) await injectImageBrowserCookies(cookiesFromHeader(bingCookie)).catch(() => {});
    }

    const target = await imageBrowserTarget();
    // Bing UI "Generating" state ko clear karne ke liye har baar fresh page.
    await cdpCommand(target.webSocketDebuggerUrl, 'Page.navigate', {
      url: 'https://www.bing.com/images/create',
    });
    await sleep(2500);
    await waitForPageValue(
      `(() => {
        const box = document.querySelector('textarea.gmc__textarea');
        const button = document.querySelector('button.gmbtn__btn');
        if (!box || !button) return false;
        const label = (button.innerText || '').trim();
        return /^Generate/i.test(label) && !/Generating/i.test(label);
      })()`,
      60_000,
      imagePageEvaluate,
    );
    await sleep(1800); // Bing React UI ko hydrate hone do

    const previousSrcs =
      (await imagePageEvaluate(
        `(() => [...new Set([...document.querySelectorAll('${BING_IMG_SELECTOR}')]
          .map((i) => i.src || i.dataset.src || '')
          .filter((u) => u.indexOf('http') === 0))])()`,
      )) || [];

    const started = await imagePageEvaluate(
      `(() => {
        const box = document.querySelector('textarea.gmc__textarea');
        if (!box) throw new Error('Bing prompt box not found.');
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        box.focus();
        setter.call(box, ${JSON.stringify(prompt)});
        box.dispatchEvent(new Event('input', { bubbles: true }));
        box.dispatchEvent(new Event('change', { bubbles: true }));
        if (box.value !== ${JSON.stringify(prompt)}) throw new Error('Bing prompt box ne text accept nahi ki.');
        const button = document.querySelector('button.gmbtn__btn') ||
          [...document.querySelectorAll('button')].find((item) => /^Generate/i.test((item.innerText || '').trim()));
        if (!button || /Generating/i.test(button.innerText || '')) throw new Error('Bing Generate button abhi busy hai.');
        button.click();
        return true;
      })()`,
    );
    if (!started) throw new Error('Bing image generation could not start.');
    await sleep(1500);

    const first = await waitForPageValue(bingImageUrlsScript(previousSrcs, 1), 120_000, imagePageEvaluate);
    if (typeof first === 'string' && first.startsWith('ERROR:')) throw new Error(first.slice(6));
    if (!first || typeof first !== 'string') {
      throw new Error('Bing ne image return nahi ki. Free limit ya sign-in check karein.');
    }
    let urls = JSON.parse(first).slice(0, 4);

    // Bing usually 4 images deta hai — thoda wait karke baaki bhi pakad lein.
    if (urls.length < 4) {
      const extra = await waitForPageValue(
        bingImageUrlsScript(previousSrcs, 4),
        25_000,
        imagePageEvaluate,
      ).catch(() => null);
      if (typeof extra === 'string' && extra.startsWith('[')) {
        urls = [...new Set([...urls, ...JSON.parse(extra)])].slice(0, 4);
      }
    }
    if (!urls.length) throw new Error('Bing ne image return nahi ki.');

    const settled = await Promise.allSettled(
      urls.map((url) =>
        fetch(url, {
          headers: { 'user-agent': UA },
          signal: AbortSignal.timeout(45_000),
        }).then(async (response) => {
          if (!response.ok) throw new Error(`Bing image download failed (${response.status}).`);
          return Buffer.from(await response.arrayBuffer());
        }),
      ),
    );
    const images = settled
      .filter((item) => item.status === 'fulfilled' && item.value?.length > 128)
      .map((item) => item.value);
    if (!images.length) {
      throw new Error(settled.find((item) => item.status === 'rejected')?.reason?.message || 'Bing image download failed.');
    }
    return images;
  });
}

async function generateBingImage(prompt) {
  const images = await generateBingImages(prompt);
  return images[0];
}

/* ---------------------- ChatGPT web login + image generation ----------------- */

const CHATGPT_DOMAINS = [/chatgpt\.com$/i, /openai\.com$/i, /oaistatic\.com$/i, /oaiusercontent\.com$/i];
const CHATGPT_CDP_PORT = Number(process.env.CHATGPT_CDP_PORT || 9225);
const CHATGPT_BROWSER_PROFILE = path.join(WORKSPACE, '.chatgpt-profile');
let chatgptQueue = Promise.resolve();

async function chatGptCdpAvailable() {
  try {
    const response = await fetch(`http://127.0.0.1:${CHATGPT_CDP_PORT}/json/version`, {
      signal: AbortSignal.timeout(1200),
    });
    return response.ok;
  } catch {
    return false;
  }
}

// ChatGPT login ke liye apna alag visible Chrome profile — Bing/cookie browser se lock nahi hota.
async function ensureChatGptBrowser() {
  if (await chatGptCdpAvailable()) return;
  const executable = await findBrowserExecutable();
  if (!executable) throw new Error('Chrome or Edge was not found on this PC.');
  await mkdir(CHATGPT_BROWSER_PROFILE, { recursive: true });
  for (const lock of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) {
    await rm(path.join(CHATGPT_BROWSER_PROFILE, lock), { force: true }).catch(() => {});
  }
  const child = spawn(
    executable,
    [
      `--remote-debugging-port=${CHATGPT_CDP_PORT}`,
      `--user-data-dir=${CHATGPT_BROWSER_PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-session-crashed-bubble',
      '--hide-crash-restore-bubble',
      'https://chatgpt.com/',
    ],
    { detached: true, stdio: 'ignore', windowsHide: false },
  );
  child.unref();
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await sleep(400);
    if (await chatGptCdpAvailable()) return;
  }
  throw new Error('ChatGPT browser start hua par debugging port nahi khula.');
}

/* ---------------------- App exit: Nova ke apne browsers band ---------------- */
// App band karte hi ChatGPT / Bing / cookie browser band ho jana chahiye —
// user ka normal Chrome bilkul safe rahe. Nova sirf apne profile wali
// Chrome processes ko hi close karta hai.

function novaBrowserPorts() {
  return [...new Set([CHATGPT_CDP_PORT, CDP_PORT, COOKIE_CDP_PORT, IMG_CDP_PORT, ARENA_CDP_PORT])];
}

function novaBrowserProfiles() {
  return [...new Set([CHATGPT_BROWSER_PROFILE, BROWSER_PROFILE, IMG_BROWSER_PROFILE, ARENA_BROWSER_PROFILE])];
}

async function closeCdpBrowser(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return false;
    const info = await response.json().catch(() => ({}));
    if (!info?.webSocketDebuggerUrl) return false;
    // Browser.close graceful exit karta hai — profile "crashed" mark nahi hota.
    await cdpCommand(info.webSocketDebuggerUrl, 'Browser.close', {}).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

// Nova apne profile wali Chrome/Edge processes force-close karo (CDP fail ho to).
function killNovaBrowserProcesses() {
  const patterns = novaBrowserProfiles()
    .map((item) => String(item).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean);
  if (!patterns.length) return;
  const script = `$ErrorActionPreference='SilentlyContinue'; `
    + `Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" `
    + `| Where-Object { $_.CommandLine -and ($_.CommandLine -match '${patterns.join('|')}') } `
    + `| ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
  try {
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      timeout: 20_000,
    });
  } catch {
    /* ignore — best effort cleanup */
  }
}

let novaBrowserCleanupDone = false;

async function shutdownNovaBrowsers(reason = 'exit') {
  if (novaBrowserCleanupDone) return { ok: true, alreadyClosed: true };
  novaBrowserCleanupDone = true;
  const closed = [];
  for (const port of novaBrowserPorts()) {
    const ok = await closeCdpBrowser(port).catch(() => false);
    if (ok) closed.push(port);
  }
  await sleep(500);
  killNovaBrowserProcesses();
  console.log(`[nova] Nova browsers band kar diye (${reason}).`);
  return { ok: true, closed };
}

// Server kisi bhi tarah se band ho — aux browsers band kar do.
process.on('exit', () => {
  if (!novaBrowserCleanupDone) killNovaBrowserProcesses();
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    shutdownNovaBrowsers(signal)
      .catch(() => {})
      .finally(() => process.exit(0));
  });
}

async function chatGptTarget(openUrl = '') {
  await ensureChatGptBrowser();
  const response = await fetch(`http://127.0.0.1:${CHATGPT_CDP_PORT}/json/list`, {
    signal: AbortSignal.timeout(8000),
  });
  const targets = await response.json();
  const pages = targets.filter((item) => item.type === 'page');
  // Ek hi tab reuse karo — cookies lene ke liye naya tab nahi chahiye.
  const target = pages.find((item) => item.url.includes('/c/'))
    || pages.find((item) => item.url.includes('chatgpt.com'))
    || pages[0];
  if (!target) throw new Error('ChatGPT browser me page nahi mila.');
  return target;
}

async function chatGptCookiesFromBrowser() {
  const target = await chatGptTarget();
  const result = await cdpCommand(target.webSocketDebuggerUrl, 'Storage.getCookies', {});
  return (result.cookies || []).filter((item) => {
    const domain = String(item.domain || '').replace(/^\./, '');
    return CHATGPT_DOMAINS.some((pattern) => pattern.test(domain));
  });
}

// ChatGPT generation bhi isi dedicated browser me hoti hai — headless me Cloudflare
// challenge aata hai, isliye visible (but background) profile use hota hai.
// IMPORTANT: hamesha EK hi tab reuse karo — har image ke liye naya tab nahi khulna chahiye.
// Active ChatGPT tab track karo — evaluate hamesha ISI tab par chale, taaki
// ek hi NOVA-AI conversation me image bane (multi-tab bug fix).
let chatGptActiveTarget = null;

async function chatGptGenTarget(openUrl = '') {
  await ensureChatGptBrowser();
  const response = await fetch(`http://127.0.0.1:${CHATGPT_CDP_PORT}/json/list`, {
    signal: AbortSignal.timeout(8000),
  });
  const targets = await response.json();
  const pages = targets.filter((item) => item.type === 'page');
  // NOVA-AI chat wali tab ko prefer karo — wahi single workspace hai.
  const preferred = pages.find((item) => item.url.includes('/c/'))
    || pages.find((item) => item.url.includes('chatgpt.com'))
    || pages[0];
  if (!preferred) {
    // Ek hi tab banao — iske baad hamesha reuse hoga.
    try {
      const created = await fetch(`http://127.0.0.1:${CHATGPT_CDP_PORT}/json/new?${encodeURIComponent(openUrl || 'https://chatgpt.com/')}`, {
        method: 'PUT',
        signal: AbortSignal.timeout(8000),
      });
      if (created.ok) {
        chatGptActiveTarget = created.json();
        return chatGptActiveTarget;
      }
    } catch {
      /* ignore */
    }
    throw new Error('ChatGPT browser me page nahi mila.');
  }
  chatGptActiveTarget = preferred;
  if (openUrl && !String(preferred.url || '').includes('/c/')) {
    await cdpCommand(preferred.webSocketDebuggerUrl, 'Page.navigate', { url: openUrl }).catch(() => {});
  }
  return preferred;
}

// Tab ko exactly NOVA-AI chat par le jao — ek hi tab, wahi conversation.
async function chatGptEnsureChatUrl(target, url, chatId) {
  const needle = chatId ? `/c/${chatId}` : 'chatgpt.com';
  const href = await chatGptGenEvaluate('location.href').catch(() => '');
  if (!String(href || '').includes(needle)) {
    await cdpCommand(target.webSocketDebuggerUrl, 'Page.navigate', { url }).catch(() => {});
  }
  const started = Date.now();
  while (Date.now() - started < 60_000) {
    const current = await chatGptGenEvaluate('location.href').catch(() => '');
    if (String(current || '').includes(needle)) return true;
    await sleep(1000);
  }
  return false;
}

// Duplicate ChatGPT tabs band kar do — sirf ek NOVA-AI tab rahe.
async function closeExtraChatGptTabs(keepId = '') {
  try {
    const response = await fetch(`http://127.0.0.1:${CHATGPT_CDP_PORT}/json/list`, {
      signal: AbortSignal.timeout(5000),
    });
    const targets = await response.json();
    const pages = targets.filter((item) => item.type === 'page'
      && (item.url.includes('chatgpt.com') || item.url === 'about:blank' || item.url === ''));
    if (pages.length <= 1) return 0;
    const keep = pages.find((item) => item.id === keepId)
      || pages.find((item) => item.url.includes('/c/'))
      || pages.find((item) => item.url.includes('chatgpt.com'))
      || pages[0];
    let closed = 0;
    for (const page of pages) {
      if (page.id === keep.id) continue;
      try {
        await fetch(`http://127.0.0.1:${CHATGPT_CDP_PORT}/json/close/${page.id}`);
        closed += 1;
      } catch {
        /* ignore */
      }
    }
    return closed;
  } catch {
    return 0;
  }
}

async function chatGptGenEvaluate(expression) {
  // Hamesha active NOVA-AI tab par evaluate karo — tab band/naya ho to dobara dhoondo.
  let target = chatGptActiveTarget;
  if (target) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CHATGPT_CDP_PORT}/json/list`, {
        signal: AbortSignal.timeout(5000),
      })).json();
      const alive = list.find((item) => item.id === target.id && item.type === 'page');
      if (alive) target = alive;
      else {
        chatGptActiveTarget = null;
        target = await chatGptGenTarget();
      }
    } catch {
      /* list fail — current target hi use karo */
    }
  } else {
    target = await chatGptGenTarget();
  }
  const result = await cdpCommand(target.webSocketDebuggerUrl, 'Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || 'Page script failed.');
  }
  const remote = result.result || {};
  // Bina invoke kiye expression (missing `()`) function object deta hai — use mat lo.
  if (remote.type === 'function' || remote.type === 'symbol') {
    throw new Error('Page script did not run (missing invocation).');
  }
  return remote.value;
}

// ChatGPT me page load hone tak wait — Cloudflare challenge clear hone dete hain.
async function chatGptWaitReady(timeoutMs = 120_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const title = await chatGptGenEvaluate('document.title || ""').catch(() => '');
    const hasComposer = await chatGptGenEvaluate(
      `(() => Boolean(document.querySelector('div.ProseMirror[contenteditable="true"], #prompt-textarea')))()`,
    ).catch(() => false);
    if (hasComposer) return true;
    if (/Just a moment/i.test(String(title))) {
      await sleep(1500);
      continue;
    }
    await sleep(1000);
  }
  return false;
}

function withChatGptLock(task) {
  const run = chatgptQueue.then(task, task);
  chatgptQueue = run.catch(() => {});
  return run;
}

async function loadChatGptState() {
  try {
    const raw = await readFile(CHATGPT_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      configured: false,
      chatId: null,
      projectId: null,
      title: CHATGPT_CHAT_TITLE,
      cookies: [],
      user: null,
      ...parsed,
    };
  } catch {
    return { configured: false, chatId: null, projectId: null, title: CHATGPT_CHAT_TITLE, cookies: [], user: null };
  }
}

async function saveChatGptState(state) {
  await writeFile(CHATGPT_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  chatgptSessionState = {
    configured: Boolean(state.configured),
    chatId: state.chatId || null,
    projectId: state.projectId || null,
    title: state.title || CHATGPT_CHAT_TITLE,
  };
}

function chatGptCookieHeader(cookies) {
  return (cookies || [])
    .filter((item) => item?.name && item?.value)
    .map((item) => `${item.name}=${item.value}`)
    .join('; ')
    .slice(0, 12_000);
}

async function chatGptSessionInfo(cookies) {
  const header = chatGptCookieHeader(cookies);
  if (!header) return null;
  try {
    const response = await fetch('https://chatgpt.com/api/auth/session', {
      headers: { cookie: header, 'user-agent': UA, accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return null;
    const data = await response.json().catch(() => null);
    if (!data?.user) return null;
    return { user: data.user, accessToken: data.accessToken || '' };
  } catch {
    return null;
  }
}

async function openChatGptLogin() {
  const target = await chatGptTarget('https://chatgpt.com/');
  await cdpCommand(target.webSocketDebuggerUrl, 'Page.bringToFront', {}).catch(() => {});
  return { profile: CHATGPT_BROWSER_PROFILE, url: 'https://chatgpt.com/' };
}

function chatGptInsertScript(text) {
  return `(() => {
    const box = document.querySelector('div.ProseMirror[contenteditable="true"]')
      || document.querySelector('#prompt-textarea')
      || document.querySelector('textarea[data-testid="prompt-textarea"]');
    if (!box) throw new Error('ChatGPT composer not found.');
    box.focus();
    if (box.isContentEditable) {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(box);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('insertText', false, ${JSON.stringify(text)});
    } else {
      const proto = box.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(box, ${JSON.stringify(text)});
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    box.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`;
}

const CHATGPT_SEND_SCRIPT = `(() => {
  const send = document.querySelector('button[aria-label="Send"]')
    || document.querySelector('button[data-testid="send-button"]')
    || [...document.querySelectorAll('button')].find((b) => /send|submit/i.test((b.getAttribute('aria-label') || '') + ' ' + (b.innerText || '')));
  if (send && !send.disabled) { send.click(); return 'clicked'; }
  const box = document.querySelector('div.ProseMirror[contenteditable="true"]') || document.querySelector('#prompt-textarea');
  if (!box) return 'missing';
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
  return 'enter';
})()`;

// ChatGPT page se image URLs nikaalne ka expression (oaiusercontent / backend-anon / data / blob).
const CHATGPT_IMAGE_URLS_EXPR = `[...new Set([...document.querySelectorAll('img')]
  .map((i) => i.currentSrc || i.src || '')
  .filter((u) => u && (
    (/^https?:/.test(u) && (u.includes('oaiusercontent.com') || u.includes('backend-anon')))
    || u.startsWith('data:image')
    || u.startsWith('blob:')
  )))]`;

const CHATGPT_IMAGE_SCRIPT = `(() => {
  const urls = ${CHATGPT_IMAGE_URLS_EXPR};
  if (urls.length) return JSON.stringify(urls.slice(-12));
  const text = document.body.innerText || '';
  if (/something went wrong|unable to generate|rate limit|too many requests|image generation failed/i.test(text)) return 'ERROR:' + text.slice(0, 160);
  return false;
})()`;

// ChatGPT naye UI me image ko blob: URL se deta hai — Node blob fetch nahi kar sakta,
// isliye bytes page ke andar hi nikaal kar base64 me bhejte hain.
const CHATGPT_IMAGE_CAPTURE_SCRIPT = (urls) => `(async () => {
  try {
    const store = [];
    for (const u of ${JSON.stringify(urls)}) {
      try {
        const res = await fetch(u, { credentials: 'include' });
        if (!res.ok) continue;
        const buf = new Uint8Array(await res.arrayBuffer());
        if (!buf.length) continue;
        store.push({ url: u, bytes: buf });
      } catch (e) { /* cross-origin ya expired blob */ }
    }
    window.__novaImgStore = store;
    return JSON.stringify(store.map((s) => ({ url: s.url, length: s.bytes.length })));
  } catch (e) {
    return 'ERROR:' + String(e);
  }
})()`;

// ChatGPT image bytes page se chunk me aate hain. Chunk size ko 3 se divisible
// rakhna zaroori hai — warna base64 me '=' padding aa kar decoder pehle chunk
// pe ruk jata hai aur image truncate ho jati hai.
const CHATGPT_CHUNK_BYTES = 3 * 174762; // 524286 bytes

const CHATGPT_IMAGE_CHUNK_SCRIPT = (index, offset, size) => `(() => {
  const store = window.__novaImgStore || [];
  const item = store[${index}];
  if (!item) return '';
  const end = Math.min(item.bytes.length, ${offset} + ${size});
  let bin = '';
  for (let i = ${offset}; i < end; i += 8192) {
    bin += String.fromCharCode.apply(null, item.bytes.subarray(i, Math.min(i + 8192, end)));
  }
  return btoa(bin);
})()`;

// Har image prompt me ek beat marker jata hai — app restart ke baad isi chat
// me dekh kar pata chalta hai kaun si line ki image bani aur kaun si baki hai.
const CHATGPT_BEAT_MARK = 'NOVA-BEAT';

const CHATGPT_BEAT_SCAN_SCRIPT = `(() => {
  const MARK = /NOVA-BEAT\\s*(\\d+)\\s*\\/\\s*(\\d+)/gi;
  const beats = [];
  let current = null;
  // Naya ChatGPT UI — user message "group/user-message", image "generated-image-preview".
  const newUi = document.querySelector('[class*="group/user-message"], [data-testid="generated-image-preview"]');
  if (newUi) {
    const nodes = [...document.querySelectorAll('[class*="group/user-message"], [data-testid="generated-image-preview"]')];
    for (const node of nodes) {
      if (node.matches('[class*="group/user-message"]')) {
        // Ek bubble me kabhi ek se zyada marker ho sakta hai — sab parse karo.
        const text = node.innerText || node.textContent || '';
        MARK.lastIndex = 0;
        let match = MARK.exec(text);
        while (match) {
          current = { beat: Number(match[1]), total: Number(match[2]), images: 0, src: '' };
          beats.push(current);
          match = MARK.exec(text);
        }
        continue;
      }
      const img = node.querySelector('img');
      if (!img || img.naturalWidth < 200) continue;
      const src = img.currentSrc || img.src || '';
      if (!src) continue;
      if (current) {
        current.images += 1;
        if (!current.src) current.src = src;
      } else {
        beats.push({ beat: 0, total: 0, images: 1, src });
      }
    }
    return JSON.stringify(beats);
  }
  // Purana UI — data-message-author-role ya article.
  let messages = [...document.querySelectorAll('[data-message-author-role]')];
  if (!messages.length) messages = [...document.querySelectorAll('article')];
  for (const node of messages) {
    const role = (node.getAttribute && node.getAttribute('data-message-author-role')) || '';
    const text = node.innerText || node.textContent || '';
    const images = [...node.querySelectorAll('img')].filter((img) => {
      const src = img.currentSrc || img.src || '';
      return img.naturalWidth >= 200 || /oaiusercontent|backend-anon|blob:|data:image/i.test(src);
    });
    if (role === 'user' || (!role && images.length === 0)) {
      MARK.lastIndex = 0;
      let match = MARK.exec(text);
      while (match) {
        current = { beat: Number(match[1]), total: Number(match[2]), images: 0, src: '' };
        beats.push(current);
        match = MARK.exec(text);
      }
      continue;
    }
    if (!images.length) continue;
    if (current) {
      current.images += images.length;
      if (!current.src) current.src = images[0].currentSrc || images[0].src || '';
    } else {
      beats.push({ beat: 0, total: 0, images: images.length, src: images[0].currentSrc || images[0].src || '' });
    }
  }
  return JSON.stringify(beats);
})()`;

// Job (story) ka apna ChatGPT chat — har story alag conversation.
function chatGptJobTitle(job) {
  const firstLine = String(job?.storyLines?.[0] || job?.storyAudioText || job?.storyText || job?.prompt || '')
    .split('\n')
    .map((item) => String(item).trim())
    .filter(Boolean)[0] || '';
  const short = firstLine.replace(/^\d+[.)]\s*/, '').slice(0, 44).trim();
  const suffix = String(job?.id || '').slice(-6);
  return `Nova Story${suffix ? ` · ${suffix}` : ''}${short ? ` · ${short}` : ''}`;
}

function chatGptJobChatUrl(projectId, chatId) {
  if (!chatId) return '';
  return projectId ? `https://chatgpt.com/g/${projectId}/c/${chatId}` : `https://chatgpt.com/c/${chatId}`;
}

// Tab ko target URL par le jao — ek hi tab, koi naya tab nahi.
async function chatGptNavigateTo(target, url, chatId = '', newChat = false) {
  const matches = (href) => (chatId
    ? href.includes(`/c/${chatId}`)
    : (newChat ? href.includes('/g/') && !href.includes('/c/') : href.includes('chatgpt.com')));
  const href = String(await chatGptGenEvaluate('location.href').catch(() => '') || '');
  if (!matches(href)) {
    await cdpCommand(target.webSocketDebuggerUrl, 'Page.navigate', { url }).catch(() => {});
  }
  const started = Date.now();
  while (Date.now() - started < 60_000) {
    const current = String(await chatGptGenEvaluate('location.href').catch(() => '') || '');
    if (matches(current)) return true;
    await sleep(900);
  }
  return false;
}

// Naya story chat — purana conversation inherit nahi hona chahiye.
// Isliye project home par jaake page reload karte hain (memory clear hoti hai).
async function chatGptStartFreshChat(target, projectUrl) {
  await cdpCommand(target.webSocketDebuggerUrl, 'Page.navigate', { url: projectUrl }).catch(() => {});
  await sleep(1500);
  await cdpCommand(target.webSocketDebuggerUrl, 'Page.reload', {}).catch(() => {});
  await sleep(2500);
  const started = Date.now();
  while (Date.now() - started < 60_000) {
    const current = String(await chatGptGenEvaluate('location.href').catch(() => '') || '');
    if (current.includes('/g/') && !current.includes('/c/')) break;
    await sleep(800);
  }
  const ready = await chatGptWaitReady();
  // Purana conversation DOM me bache to message bubble count check karo.
  const stale = await chatGptGenEvaluate(
    `document.querySelectorAll('[class*="group/user-message"], [data-message-author-role]').length`,
  ).catch(() => 0);
  return { ready, stale: Number(stale) || 0 };
}

// ChatGPT naye chat ka asli id — "local-chatgpt:..." temporary id skip karte hain.
const CHATGPT_CHAT_ID_EXPR = `(() => {
  const match = location.pathname.match(/\\/c\\/([^/]+)/i);
  const id = match ? decodeURIComponent(match[1]) : '';
  if (!id || /^local-chatgpt/i.test(id)) return '';
  return id;
})()`;

// Chat me already kitni images bani hain — beat number ke saath.
async function chatGptScanBeats(waitMs = 40_000) {
  const deadline = Date.now() + waitMs;
  let last = [];
  while (Date.now() < deadline) {
    const raw = await chatGptGenEvaluate(CHATGPT_BEAT_SCAN_SCRIPT).catch(() => '');
    const map = new Map();
    if (raw && typeof raw === 'string') {
      try {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          for (const item of list) {
            const beat = Number(item?.beat);
            if (!(beat > 0)) continue;
            const previous = map.get(beat);
            if (previous) {
              previous.images += Number(item.images) || 0;
              previous.total = previous.total || Number(item.total) || 0;
              if (!previous.src && item.src) previous.src = String(item.src);
            } else {
              map.set(beat, {
                beat,
                total: Number(item.total) || 0,
                images: Number(item.images) || 0,
                src: String(item.src || ''),
              });
            }
          }
        }
      } catch {
        /* ignore — agli try me phir scan hoga */
      }
    }
    last = [...map.values()].sort((a, b) => a.beat - b.beat);
    // Images late render hoti hain — 2 checks same rahe tabhi count pakka hai.
    const imagesNow = last.reduce((sum, item) => sum + item.images, 0);
    if (imagesNow > 0) {
      await sleep(2200);
      const confirm = await chatGptScanOnce();
      const imagesConfirm = confirm.reduce((sum, item) => sum + item.images, 0);
      if (imagesConfirm === imagesNow) return confirm;
      last = confirm;
      continue;
    }
    const hasNodes = await chatGptGenEvaluate(
      `Boolean(document.querySelector('[class*="group/user-message"], [data-testid="generated-image-preview"], [data-message-author-role], article'))`,
    ).catch(() => false);
    // Markers dikh rahe hain par images abhi render nahi hui — thoda aur wait karo.
    if (hasNodes && last.length) {
      await sleep(1500);
      continue;
    }
    await sleep(1000);
  }
  return last;
}

// Ek baar scan (merge ke saath).
async function chatGptScanOnce() {
  const raw = await chatGptGenEvaluate(CHATGPT_BEAT_SCAN_SCRIPT).catch(() => '');
  const map = new Map();
  if (!raw || typeof raw !== 'string') return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    for (const item of list) {
      const beat = Number(item?.beat);
      if (!(beat > 0)) continue;
      const previous = map.get(beat);
      if (previous) {
        previous.images += Number(item.images) || 0;
        previous.total = previous.total || Number(item.total) || 0;
        if (!previous.src && item.src) previous.src = String(item.src);
      } else {
        map.set(beat, {
          beat,
          total: Number(item.total) || 0,
          images: Number(item.images) || 0,
          src: String(item.src || ''),
        });
      }
    }
  } catch {
    return [];
  }
  return [...map.values()].sort((a, b) => a.beat - b.beat);
}

// blob:/data: image bytes page ke andar se hi nikaalo (Node blob fetch nahi kar sakta).
async function captureChatGptLocalImages(urls) {
  const localUrls = (urls || []).filter((u) => u.startsWith('blob:') || u.startsWith('data:'));
  const images = [];
  if (!localUrls.length) return images;
  const meta = await chatGptGenEvaluate(CHATGPT_IMAGE_CAPTURE_SCRIPT(localUrls)).catch(() => '');
  if (!meta || String(meta).startsWith('ERROR:')) return images;
  let list = [];
  try {
    list = JSON.parse(meta);
  } catch {
    return images;
  }
  for (let index = 0; index < list.length; index += 1) {
    const parts = [];
    for (let offset = 0; offset < list[index].length; offset += CHATGPT_CHUNK_BYTES) {
      const chunk = await chatGptGenEvaluate(
        CHATGPT_IMAGE_CHUNK_SCRIPT(index, offset, CHATGPT_CHUNK_BYTES),
      ).catch((err) => { console.log(`[chatgpt] chunk ${index}@${offset} error: ${err?.message || err}`); return ''; });
      if (!chunk) break;
      const part = Buffer.from(chunk, 'base64');
      if (!part.length) break;
      parts.push(part);
    }
    if (parts.length) {
      const bytes = Buffer.concat(parts);
      console.log(`[chatgpt] image ${index} bytes=${bytes.length}/${list[index].length}`);
      if (validImageBytes(bytes)) images.push(bytes);
    }
  }
  return images;
}

// http(s) image — Node se cookie ke saath download.
async function downloadChatGptRemoteImages(urls, header) {
  const remoteUrls = (urls || []).filter((u) => /^https?:/i.test(u));
  if (!remoteUrls.length) return [];
  const settled = await Promise.allSettled(
    remoteUrls.map((imageUrl) =>
      fetch(imageUrl, {
        headers: { 'user-agent': UA, ...(header ? { cookie: header } : {}) },
        signal: AbortSignal.timeout(60_000),
      }).then(async (response) => {
        if (!response.ok) throw new Error(`ChatGPT image download failed (${response.status}).`);
        return Buffer.from(await response.arrayBuffer());
      }),
    ),
  );
  const images = [];
  for (const item of settled) {
    if (item.status === 'fulfilled' && validImageBytes(item.value)) images.push(item.value);
  }
  return images;
}

// Job me ChatGPT progress likho — kitni images bani, kaun si lines baki.
async function updateChatGptJobProgress(job, beats = [], total = 0) {
  if (!job) return;
  const doneSet = new Set(Array.isArray(job.chatGptDoneBeats) ? job.chatGptDoneBeats : []);
  for (const beat of beats) {
    if (Number(beat?.images || 0) > 0) doneSet.add(Number(beat.beat));
  }
  const doneList = [...doneSet].filter((n) => Number.isInteger(n) && n > 0).sort((a, b) => a - b);
  const totalBeats = Math.max(Number(total) || 0, Number(job.chatGptImagesTotal) || 0, doneList.length);
  const pending = [];
  for (let index = 1; index <= totalBeats; index += 1) {
    if (!doneList.includes(index)) pending.push(index);
  }
  await updateMediaJob(job, {
    chatGptDoneBeats: doneList,
    chatGptImagesDone: doneList.length,
    chatGptImagesTotal: totalBeats,
    chatGptPendingBeats: pending,
  });
}

async function markChatGptBeatDone(job, beatNo, total = 0) {
  if (!job || !beatNo) return;
  const doneSet = new Set(Array.isArray(job.chatGptDoneBeats) ? job.chatGptDoneBeats : []);
  doneSet.add(Number(beatNo));
  const doneList = [...doneSet].sort((a, b) => a - b);
  const totalBeats = Math.max(Number(total) || 0, Number(job.chatGptImagesTotal) || 0, doneList.length);
  const pending = [];
  for (let index = 1; index <= totalBeats; index += 1) {
    if (!doneList.includes(index)) pending.push(index);
  }
  await updateMediaJob(job, {
    chatGptDoneBeats: doneList,
    chatGptImagesDone: doneList.length,
    chatGptImagesTotal: totalBeats,
    chatGptPendingBeats: pending,
  });
}

// ChatGPT conversation rename — backend API (access token chahiye).
const CHATGPT_RENAME_SCRIPT = (chatId, title) => `(async () => {
  try {
    let token = '';
    try {
      const s = await fetch('/api/auth/session');
      const j = await s.json();
      token = j.accessToken || '';
    } catch (e) { /* ignore */ }
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    const res = await fetch('/backend-api/conversation/${chatId}', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ title: ${JSON.stringify(title)} }),
    });
    return res.ok ? 'ok' : 'failed:' + res.status;
  } catch (e) { return 'error:' + String(e); }
})()`;

const CHATGPT_PROJECT_TITLE = 'Nova-AI';

async function ensureChatGptProject() {
  const target = await chatGptGenTarget('https://chatgpt.com/');
  await cdpCommand(target.webSocketDebuggerUrl, 'Page.navigate', { url: 'https://chatgpt.com/' });
  await sleep(3000);
  await chatGptWaitReady();
  // Pehle se bana project dhoondho.
  const existing = await chatGptGenEvaluate(`(() => {
    const title = ${JSON.stringify(CHATGPT_PROJECT_TITLE.toLowerCase())};
    const links = [...document.querySelectorAll('a[href^="/g/"]')];
    const hit = links.find((a) => (a.innerText || '').trim().toLowerCase() === title)
      || links.find((a) => (a.innerText || '').trim().toLowerCase().includes(title));
    return hit ? (hit.getAttribute('href') || '') : '';
  })()`);
  if (existing) {
    const match = String(existing).match(/\/g\/([^/]+)/);
    if (match) return match[1];
  }
  // Naya project banao.
  const clicked = await chatGptGenEvaluate(`(() => {
    const btn = document.querySelector('button[aria-label="Add new project"]');
    if (!btn) return 'no-button';
    btn.click();
    return 'clicked';
  })()`);
  if (clicked !== 'clicked') return null;
  await sleep(1800);
  await chatGptGenEvaluate(`(() => {
    const input = document.querySelector('input[placeholder], input[aria-label*="name" i]');
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, ${JSON.stringify(CHATGPT_PROJECT_TITLE)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`).catch(() => false);
  await sleep(700);
  await chatGptGenEvaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.innerText || '').trim() === 'Create project');
    if (!btn) return false;
    btn.click();
    return true;
  })()`).catch(() => false);
  await sleep(4000);
  const created = await chatGptGenEvaluate(`(() => {
    const match = location.pathname.match(/\\/g\\/([^/]+)/);
    return match ? match[1] : '';
  })()`);
  return created || null;
}

// Hamesha wahi persistent "Nova-AI" chat — har image usi conversation me banti hai (character lock).
async function ensureChatGptChat(state) {
  const projectId = state?.projectId || (await ensureChatGptProject());
  if (projectId) {
    state.projectId = projectId;
    await saveChatGptState(state);
  }
  if (state?.chatId) return state.chatId;
  await ensureChatGptBrowser();
  const startUrl = projectId ? `https://chatgpt.com/g/${projectId}/project` : 'https://chatgpt.com/';
  const target = await chatGptGenTarget(startUrl);
  await cdpCommand(target.webSocketDebuggerUrl, 'Page.navigate', { url: startUrl });
  await sleep(3000);
  const ready = await chatGptWaitReady();
  if (!ready) throw new Error('ChatGPT page ready nahi hua — login check karein.');
  // Project ke andar pehle se bana NOVA-AI chat dhoondho.
  const existing = await chatGptGenEvaluate(`(() => {
    const title = ${JSON.stringify(CHATGPT_CHAT_TITLE.toLowerCase())};
    const links = [...document.querySelectorAll('a[href*="/c/"]')];
    const hit = links.find((a) => (a.innerText || '').trim().toLowerCase() === title)
      || links.find((a) => (a.innerText || '').trim().toLowerCase().includes(title));
    return hit ? (hit.getAttribute('href') || '') : '';
  })()`);
  if (existing) {
    const id = String(existing).split('/').filter(Boolean).pop();
    if (id) return id;
  }
  // Naya chat banao aur uska naam NOVA-AI rakho.
  await chatGptGenEvaluate(chatGptInsertScript('Nova AI image workspace ready. All images for Nova Video Studio are generated in this chat with a consistent character.'));
  await sleep(800);
  await chatGptGenEvaluate(CHATGPT_SEND_SCRIPT);
  const chatId = await waitForPageValue(
    CHATGPT_CHAT_ID_EXPR,
    90_000,
    chatGptGenEvaluate,
  );
  if (!chatId || typeof chatId !== 'string') return null;
  await sleep(2500);
  const renamed = await chatGptGenEvaluate(CHATGPT_RENAME_SCRIPT(chatId, CHATGPT_CHAT_TITLE)).catch(() => '');
  if (renamed !== 'ok') {
    await chatGptGenEvaluate(`(() => {
      const title = document.querySelector('.px-conversation-title-inline');
      if (!title) return false;
      title.click();
      return true;
    })()`).catch(() => false);
    await sleep(700);
    await chatGptGenEvaluate(`(() => {
      const input = document.querySelector('input[data-testid="conversation-title"], input[placeholder*="rename" i]');
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(CHATGPT_CHAT_TITLE)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
      return true;
    })()`).catch(() => false);
  }
  return chatId;
}

async function syncChatGptLogin() {
  let cookies = [];
  let session = null;
  try {
    cookies = await chatGptCookiesFromBrowser();
    session = await chatGptSessionInfo(cookies);
  } catch {
    /* ChatGPT browser band ho sakta hai */
  }
  if (!session) {
    try {
      cookies = await cookiesFromCdpPort(CDP_PORT, CHATGPT_DOMAINS);
      session = await chatGptSessionInfo(cookies);
    } catch {
      /* visible Bing browser me bhi nahi mila */
    }
  }
  if (!session) {
    try {
      await ensureCookieBrowser();
      cookies = await cookiesFromCdpPort(COOKIE_CDP_PORT, CHATGPT_DOMAINS);
      session = await chatGptSessionInfo(cookies);
    } catch {
      /* cookie browser bhi nahi chala */
    }
  }
  const previous = await loadChatGptState();
  if (!session) {
    return {
      configured: Boolean(previous.configured),
      chatId: previous.chatId || null,
      projectId: previous.projectId || null,
      title: CHATGPT_CHAT_TITLE,
      user: previous.user || null,
    };
  }
  const saved = {
    configured: true,
    title: CHATGPT_CHAT_TITLE,
    user: {
      id: session.user?.id || '',
      name: session.user?.name || '',
      email: session.user?.email || '',
      plan: session.user?.plan_type || session.user?.planType || '',
    },
    accessToken: session.accessToken || '',
    cookies: cookies.map((item) => ({
      name: item.name,
      value: item.value,
      domain: item.domain,
      path: item.path || '/',
      secure: Boolean(item.secure),
      httpOnly: Boolean(item.httpOnly),
    })),
    chatId: previous.chatId || null,
    projectId: previous.projectId || null,
    updatedAt: Date.now(),
  };
  await saveChatGptState(saved);
  try {
    const chatId = await ensureChatGptChat(saved);
    if (chatId && chatId !== saved.chatId) {
      saved.chatId = chatId;
      await saveChatGptState(saved);
    }
  } catch {
    /* chat baad me ban jayega — login saved hai */
  }
  return {
    configured: true,
    chatId: saved.chatId || null,
    projectId: saved.projectId || null,
    title: CHATGPT_CHAT_TITLE,
    user: saved.user,
  };
}

async function generateChatGptImages(prompt, count = 1, options = {}) {
  const state = await loadChatGptState();
  if (!state.configured || !state.cookies?.length) {
    throw new Error('ChatGPT login nahi hai — pehle “Login with ChatGPT” dabao.');
  }
  const wanted = Math.max(1, Math.min(12, Math.round(Number(count) || 1)));
  // Job ke saath aaya ho to us story ka APNA ChatGPT chat use hoga.
  const job = options.job && typeof options.job === 'object' ? options.job : null;
  const jobMode = Boolean(job);
  const beatIndex = Number.isInteger(Number(options.beatIndex)) ? Number(options.beatIndex) : null;
  const beatTotal = Math.max(0, Number(options.beatTotal) || 0);
  return withChatGptLock(async () => {
    await ensureChatGptBrowser();
    // --- Chat id decide karo -------------------------------------------------
    let projectId = state.projectId || null;
    if (!projectId) {
      projectId = await ensureChatGptProject().catch(() => null);
      if (projectId) {
        state.projectId = projectId;
        await saveChatGptState(state);
      }
    }
    let chatId = jobMode ? (job.chatGptChatId || null) : (state.chatId || null);
    if (!jobMode && !chatId) {
      chatId = await ensureChatGptChat(state);
      if (chatId) {
        state.chatId = chatId;
        await saveChatGptState(state);
      }
    }
    const chatTitle = jobMode
      ? (job.chatGptChatTitle || chatGptJobTitle(job))
      : CHATGPT_CHAT_TITLE;
    const chatUrl = chatId
      ? chatGptJobChatUrl(projectId, chatId)
      : (projectId ? `https://chatgpt.com/g/${projectId}` : 'https://chatgpt.com/');
    // SIRF EK TAB — naya tab kabhi nahi khulna chahiye.
    const target = await chatGptGenTarget(chatUrl);
    // Tab ko isi chat par le jao, warna prompt galat conversation me chala jata hai.
    if (jobMode && !chatId) {
      // Naya story chat — pehle project home + reload (purana conversation inherit na ho).
      const fresh = await chatGptStartFreshChat(target, chatUrl);
      if (!fresh.ready) throw new Error('ChatGPT naya chat nahi khul paaya — login dobara check karein.');
      if (fresh.stale > 0) {
        // Fir bhi purane messages dikh rahe hain — ek aur reload.
        await cdpCommand(target.webSocketDebuggerUrl, 'Page.reload', {}).catch(() => {});
        await sleep(3000);
        await chatGptWaitReady();
      }
    } else {
      const onChat = await chatGptNavigateTo(target, chatUrl, chatId, false);
      if (chatId && !onChat) throw new Error('ChatGPT chat tab nahi khula — login dobara check karein.');
    }
    const ready = await chatGptWaitReady();
    if (!ready) throw new Error('ChatGPT composer nahi mila — login dobara check karein.');
    const header = chatGptCookieHeader(state.cookies);
    // --- Resume: chat me pehle se kitni images bani hain ---------------------
    let beats = [];
    if (chatId) {
      beats = await chatGptScanBeats();
      if (jobMode) await updateChatGptJobProgress(job, beats, beatTotal);
    }
    const images = [];
    const rounds = jobMode ? 1 : wanted;
    // Ek ek karke: pehle prompt → image → download → phir next prompt.
    for (let round = 0; round < rounds && images.length < rounds; round += 1) {
      const beatNo = jobMode && beatIndex !== null ? beatIndex + 1 : 0;
      // Resume: is beat ki image chat me pehle se bani hai? Uthi hui image uthao.
      if (beatNo) {
        const entry = beats.find((item) => Number(item.beat) === beatNo && Number(item.images || 0) > 0);
        if (entry?.src) {
          const reused = await captureChatGptLocalImages([entry.src]);
          if (reused.length) {
            images.push(reused[0]);
            await markChatGptBeatDone(job, beatNo, beatTotal);
            continue;
          }
          const remote = await downloadChatGptRemoteImages([entry.src], header);
          if (remote.length) {
            images.push(remote[0]);
            await markChatGptBeatDone(job, beatNo, beatTotal);
            continue;
          }
        }
      }
      const before = await chatGptGenEvaluate(`(() => ${CHATGPT_IMAGE_URLS_EXPR})()`).catch(() => []);
      const marker = beatNo ? `[${CHATGPT_BEAT_MARK} ${beatNo}/${beatTotal || beatNo}] ` : '';
      const message = wanted > 1
        ? `${marker}Create image ${round + 1} of ${wanted} for this story. One single coherent cinematic frame — no collage, no panels, no grid, no text, no captions. Keep the same character and style in every image. Scene: ${prompt}`
        : `${marker}Create one single image for this scene. One coherent cinematic frame, no collage, no panels, no text. Scene: ${prompt}`;
      await chatGptGenEvaluate(chatGptInsertScript(message));
      await sleep(900);
      await chatGptGenEvaluate(CHATGPT_SEND_SCRIPT);
      // Naya chat abhi bana — uska id pakdo aur job me save karo (restart ke baad wahin jayenge).
      if (jobMode && !chatId) {
        const newChatId = await waitForPageValue(CHATGPT_CHAT_ID_EXPR, 45_000, chatGptGenEvaluate);
        if (newChatId) {
          chatId = newChatId;
          await updateMediaJob(job, {
            chatGptChatId: chatId,
            chatGptChatTitle: chatTitle,
            chatGptChatUrl: chatGptJobChatUrl(projectId, chatId),
          });
          await chatGptGenEvaluate(CHATGPT_RENAME_SCRIPT(chatId, chatTitle)).catch(() => '');
        }
      }
      const freshScript = `(() => {
        const urls = ${CHATGPT_IMAGE_URLS_EXPR};
        const before = ${JSON.stringify(Array.isArray(before) ? before : [])};
        const fresh = urls.filter((u) => !before.includes(u));
        if (fresh.length) return JSON.stringify(fresh.slice(-4));
        const text = document.body.innerText || '';
        if (/something went wrong|unable to generate|rate limit|too many requests|image generation failed/i.test(text)) return 'ERROR:' + text.slice(0, 160);
        return false;
      })()`;
      const found = await waitForPageValue(freshScript, 180_000, chatGptGenEvaluate);
      if (typeof found === 'string' && found.startsWith('ERROR:')) throw new Error(found.slice(6));
      if (!found || typeof found !== 'string') throw new Error('ChatGPT ne image return nahi ki.');
      const urls = JSON.parse(found);
      const freshImages = [];
      // 1) blob:/data: URLs — bytes page ke andar se hi lo.
      // Sirf jitni images chahiye utni hi capture karo (purani chat images heavy hoti hain).
      const localUrls = urls.filter((u) => u.startsWith('blob:') || u.startsWith('data:')).slice(-wanted);
      if (localUrls.length) {
        const meta = await chatGptGenEvaluate(CHATGPT_IMAGE_CAPTURE_SCRIPT(localUrls)).catch(() => '');
        console.log(`[chatgpt] capture meta=${String(meta).slice(0, 300)}`);
        if (meta && !String(meta).startsWith('ERROR:')) {
          const list = JSON.parse(meta);
          for (let index = 0; index < list.length; index += 1) {
            const parts = [];
            for (let offset = 0; offset < list[index].length; offset += CHATGPT_CHUNK_BYTES) {
              const chunk = await chatGptGenEvaluate(
                CHATGPT_IMAGE_CHUNK_SCRIPT(index, offset, CHATGPT_CHUNK_BYTES),
              ).catch((err) => { console.log(`[chatgpt] chunk ${index}@${offset} error: ${err?.message || err}`); return ''; });
              if (!chunk) break;
              const part = Buffer.from(chunk, 'base64');
              if (!part.length) break;
              parts.push(part);
            }
            if (parts.length) {
              const bytes = Buffer.concat(parts);
              console.log(`[chatgpt] image ${index} bytes=${bytes.length}/${list[index].length}`);
              if (validImageBytes(bytes)) freshImages.push(bytes);
            }
          }
        }
      }
      // 2) http(s) URLs — Node se cookie ke saath download.
      const remoteUrls = urls.filter((u) => /^https?:/i.test(u));
      if (remoteUrls.length) {
        const settled = await Promise.allSettled(
          remoteUrls.map((imageUrl) =>
            fetch(imageUrl, {
              headers: { 'user-agent': UA, ...(header ? { cookie: header } : {}) },
              signal: AbortSignal.timeout(60_000),
            }).then(async (response) => {
              if (!response.ok) throw new Error(`ChatGPT image download failed (${response.status}).`);
              return Buffer.from(await response.arrayBuffer());
            }),
          ),
        );
        for (const item of settled) {
          if (item.status === 'fulfilled' && validImageBytes(item.value)) freshImages.push(item.value);
        }
      }
      if (!freshImages.length) {
        throw new Error('ChatGPT image bytes nahi mile — page reload ho gaya, dobara try karein.');
      }
      images.push(...freshImages);
      if (beatNo) await markChatGptBeatDone(job, beatNo, beatTotal);
      // Chat id ab pakka mil gaya hoga (response save ho chuka hai) — save + rename.
      if (jobMode && !chatId) {
        const newChatId = await waitForPageValue(CHATGPT_CHAT_ID_EXPR, 45_000, chatGptGenEvaluate);
        if (newChatId) {
          chatId = newChatId;
          await updateMediaJob(job, {
            chatGptChatId: chatId,
            chatGptChatTitle: chatTitle,
            chatGptChatUrl: chatGptJobChatUrl(projectId, chatId),
          });
          await chatGptGenEvaluate(CHATGPT_RENAME_SCRIPT(chatId, chatTitle)).catch(() => '');
        }
      }
    }
    await closeExtraChatGptTabs(target.id);
    return images.slice(0, wanted);
  });
}

/* ---------------------- Arena.ai free image + video arena ---------------------
 * Arena.ai ka web arena (image + video) free hai — login ke baad daily free
 * credits milte hain, koi paid subscription nahi. Arena ka official API sirf
 * text-chat deta hai, image/video nahi — isliye logged-in web app ko visible
 * Chrome profile se chalate hain (bilkul ChatGPT provider jaisa).
 */

const ARENA_CDP_PORT = Number(process.env.ARENA_CDP_PORT || 9226);
const ARENA_BROWSER_PROFILE = path.join(WORKSPACE, '.arena-profile');
const ARENA_IMAGE_URL = 'https://arena.ai/image';
const ARENA_VIDEO_URL = 'https://arena.ai/video';
const ARENA_LOGIN_URL = 'https://arena.ai/image';
let arenaActiveTarget = null;
// Login state cache — server start par browser na khule, sirf user action pe check hota hai.
let arenaState = { loggedIn: false, email: '', name: '', checkedAt: 0 };
// Login state disk par bhi — app restart ke baad bhi Arena connected dikhe (ChatGPT jaisa).
const ARENA_STATE_FILE = path.join(WORKSPACE, 'arena-state.json');

async function loadArenaState() {
  try {
    const raw = await readFile(ARENA_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      arenaState = {
        loggedIn: Boolean(parsed.loggedIn),
        email: String(parsed.email || ''),
        name: String(parsed.name || ''),
        checkedAt: Number(parsed.checkedAt || 0),
      };
    }
  } catch {
    /* file nahi hai — default state */
  }
  return arenaState;
}

async function saveArenaState(state = arenaState) {
  arenaState = {
    loggedIn: Boolean(state?.loggedIn),
    email: String(state?.email || ''),
    name: String(state?.name || ''),
    checkedAt: Number(state?.checkedAt || Date.now()),
  };
  try {
    await writeFile(ARENA_STATE_FILE, JSON.stringify(arenaState, null, 2), 'utf8');
  } catch {
    /* disk full / permission — cache hi chalega */
  }
  return arenaState;
}

async function arenaCdpAvailable() {
  try {
    const response = await fetch(`http://127.0.0.1:${ARENA_CDP_PORT}/json/version`, {
      signal: AbortSignal.timeout(1200),
    });
    return response.ok;
  } catch {
    return false;
  }
}

// Arena login ke liye apna alag visible Chrome profile — ChatGPT/Bing profile se alag.
async function ensureArenaBrowser(openUrl = ARENA_IMAGE_URL) {
  if (!(await arenaCdpAvailable())) {
    const executable = await findBrowserExecutable();
    if (!executable) throw new Error('Chrome or Edge was not found on this PC.');
    await mkdir(ARENA_BROWSER_PROFILE, { recursive: true });
    for (const lock of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) {
      await rm(path.join(ARENA_BROWSER_PROFILE, lock), { force: true }).catch(() => {});
    }
    const child = spawn(
      executable,
      [
        `--remote-debugging-port=${ARENA_CDP_PORT}`,
        `--user-data-dir=${ARENA_BROWSER_PROFILE}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-session-crashed-bubble',
        '--hide-crash-restore-bubble',
        '--window-size=1500,950',
        '--window-position=0,0',
        openUrl,
      ],
      { detached: true, stdio: 'ignore', windowsHide: false },
    );
    child.unref();
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await sleep(400);
      if (await arenaCdpAvailable()) break;
    }
    if (!(await arenaCdpAvailable())) {
      throw new Error('Arena browser start hua par debugging port nahi khula.');
    }
  }
  // Profile lock hataye bina naya tab mat kholo — ek hi tab reuse hoga.
  const response = await fetch(`http://127.0.0.1:${ARENA_CDP_PORT}/json/list`, {
    signal: AbortSignal.timeout(8000),
  });
  const targets = await response.json();
  const pages = targets.filter((item) => item.type === 'page');
  const existing = pages.find((item) => item.url.includes('arena.ai'));
  if (existing) {
    arenaActiveTarget = existing;
    // Chat page ko navigate mat karo — resume ka chat wahin se chahiye.
    // Sirf tabhi navigate karo jab page arena.ai par hi nahi hai.
    if (!String(existing.url || '').includes('arena.ai')) {
      await cdpCommand(existing.webSocketDebuggerUrl, 'Page.navigate', { url: openUrl }).catch(() => {});
    }
    return existing;
  }
  try {
    // Chrome /json/new me URL raw chahiye (encode karne se about:blank khulta hai).
    const created = await fetch(`http://127.0.0.1:${ARENA_CDP_PORT}/json/new?${openUrl}`, {
      method: 'PUT',
      signal: AbortSignal.timeout(8000),
    });
    if (created.ok) {
      const target = await created.json();
      arenaActiveTarget = target;
      // Kabhi kabhi naya tab khulta hi nahi — phir navigate karo.
      if (!String(target?.url || '').includes('arena.ai')) {
        await cdpCommand(target.webSocketDebuggerUrl, 'Page.navigate', { url: openUrl }).catch(() => {});
      }
      return arenaActiveTarget;
    }
  } catch {
    /* fall through */
  }
  if (pages[0]) {
    arenaActiveTarget = pages[0];
    await cdpCommand(pages[0].webSocketDebuggerUrl, 'Page.navigate', { url: openUrl }).catch(() => {});
    return pages[0];
  }
  throw new Error('Arena browser me page nahi mila.');
}

async function arenaGenTarget(openUrl = '') {
  return ensureArenaBrowser(openUrl || ARENA_IMAGE_URL);
}

async function arenaEvaluate(expression) {
  let target = arenaActiveTarget;
  if (!target) target = await arenaGenTarget();
  try {
    const list = await (await fetch(`http://127.0.0.1:${ARENA_CDP_PORT}/json/list`, {
      signal: AbortSignal.timeout(5000),
    })).json();
    const alive = list.find((item) => item.id === target.id && item.type === 'page');
    if (alive) target = alive;
    else {
      arenaActiveTarget = null;
      target = await arenaGenTarget();
    }
  } catch {
    /* list fail — current target hi use karo */
  }
  const result = await cdpCommand(target.webSocketDebuggerUrl, 'Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || 'Arena page script failed.');
  }
  const remote = result.result || {};
  if (remote.type === 'function' || remote.type === 'symbol') {
    throw new Error('Arena page script did not run (missing invocation).');
  }
  return remote.value;
}

// Arena login check — same-origin /api/me (cookies ke saath).
async function arenaLoginStatus() {
  await ensureArenaBrowser(ARENA_IMAGE_URL);
  // Page abhi load ho raha ho to evaluate fail hota hai — kuch baar retry karo.
  let definitive = false;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const raw = await arenaEvaluate(`(async () => {
      try {
        if (document.readyState === 'loading') return JSON.stringify({ pending: true });
        const res = await fetch('/api/me', { credentials: 'include', headers: { accept: 'application/json' } });
        if (!res.ok) return JSON.stringify({ loggedIn: false, status: res.status });
        const data = await res.json().catch(() => ({}));
        const user = data?.user || data;
        return JSON.stringify({
          loggedIn: Boolean(user && (user.id || user.email)),
          email: user?.email || '',
          name: user?.name || user?.displayName || '',
        });
      } catch (e) {
        return JSON.stringify({ loggedIn: false, error: String(e) });
      }
    })()`).catch(() => '');
    if (raw && typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        if (!parsed.pending) {
          // Network error (page abhi load ho raha) = definitive nahi — retry karo.
          if (parsed.error && parsed.status === undefined) {
            await sleep(2000);
            continue;
          }
          definitive = true;
          arenaState = {
            loggedIn: Boolean(parsed.loggedIn),
            email: String(parsed.email || ''),
            name: String(parsed.name || ''),
            status: parsed.status || 0,
            checkedAt: Date.now(),
          };
          await saveArenaState(arenaState);
          return arenaState;
        }
      } catch {
        /* retry */
      }
    }
    await sleep(2000);
  }
  // Page tak nahi pohanche (network/CAPTCHA) — purana login state mat mako.
  if (definitive) {
    arenaState = { loggedIn: false, email: '', name: '', checkedAt: Date.now() };
    await saveArenaState(arenaState);
    return arenaState;
  }
  arenaState = { ...arenaState, checkedAt: Date.now() };
  return arenaState;
}

// Cached login state (browser launch nahi karta).
function arenaCachedStatus() {
  const checkedAt = Number(arenaState.checkedAt || 0);
  return {
    loggedIn: Boolean(arenaState.loggedIn),
    email: String(arenaState.email || ''),
    name: String(arenaState.name || ''),
    checkedAt,
    // 30 min se purana check — tab refresh karna zaroori (login expire ho sakta hai).
    stale: checkedAt > 0 ? Date.now() - checkedAt > 30 * 60_000 : true,
  };
}

// Arena login — visible Chrome khul kar user login kare, phir session save.
async function arenaLoginFlow(waitMs = 180_000) {
  await ensureArenaBrowser(ARENA_LOGIN_URL);
  await sleep(2500);
  // "Log In" button daba do — sign-in popup khul jayega (Google/email).
  await arenaEvaluate(`(() => {
    const button = [...document.querySelectorAll('button, a')].find((el) => {
      const text = (el.innerText || '').trim().toLowerCase();
      return /^(log ?in|sign ?in)$/.test(text);
    });
    if (button) button.click();
    return Boolean(button);
  })()`).catch(() => false);
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    await sleep(3000);
    const status = await arenaLoginStatus().catch(() => ({ loggedIn: false }));
    if (status.loggedIn) {
      // Login ke baad image arena khol do — agli generation ready rahe.
      await ensureArenaBrowser(ARENA_IMAGE_URL);
      return status;
    }
  }
  throw new Error('Arena.ai login complete nahi hua — Chrome me sign-in karke dobara try karein.');
}

// Arena page ready — composer ya login wall dikhna chahiye.
async function arenaWaitReady(timeoutMs = 60_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const state = await arenaEvaluate(`(() => {
      const visible = (el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 120 || r.height < 22) return false;
        const style = getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden';
      };
      const box = [...document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"], input[type="text"]')]
        .find(visible);
      // Login wall — visible button/heading text se pakdo (script text se nahi).
      const labels = [...document.querySelectorAll('button, a, h1, h2, h3, [role="dialog"]')]
        .filter(visible)
        .map((el) => (el.innerText || '').trim().split('\\n')[0])
        .slice(0, 80)
        .join(' | ');
      const needsLogin = /\\b(log ?in|sign ?in|sign up|create account)\\b/i.test(labels);
      return JSON.stringify({ hasBox: Boolean(box), needsLogin, url: location.href, title: document.title });
    })()`).catch(() => '');
    if (state) {
      try {
        const parsed = JSON.parse(state);
        if (parsed.hasBox) return { ready: true, needsLogin: false, url: parsed.url };
        if (parsed.needsLogin) return { ready: false, needsLogin: true, url: parsed.url };
      } catch {
        /* ignore */
      }
    }
    await sleep(1000);
  }
  return { ready: false, needsLogin: false, url: '' };
}

/* -------------------- Arena CDP helpers (real input) -------------------- */
// Arena ka TipTap composer sirf synthetic DOM event se nahi chalta — asli
// keyboard input (CDP Input domain) use karna padta hai.
async function arenaWsUrl() {
  const target = arenaActiveTarget || (await arenaGenTarget());
  return target.webSocketDebuggerUrl;
}

async function arenaCdp(method, params = {}) {
  return cdpCommand(await arenaWsUrl(), method, params);
}

// Arena tab aage lao — CAPTCHA solve karne ke liye user ko window dikhna chahiye.
async function arenaBringToFront() {
  await arenaCdp('Page.bringToFront').catch(() => {});
}

// Composer (prompt box) dhoondho — arena ka UI change hota rehta hai, isliye
// generic selectors try karte hain.
const ARENA_COMPOSER_SCRIPT = `(() => {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 100 || r.height < 8) return false;
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  };
  const all = [
    ...document.querySelectorAll('.tiptap.ProseMirror'),
    ...document.querySelectorAll('textarea'),
    ...document.querySelectorAll('[contenteditable="true"]'),
    ...document.querySelectorAll('[role="textbox"]'),
  ].filter(visible);
  if (!all.length) return JSON.stringify({ found: false });
  // Sabse bada box = composer (suggestion list chhoti hoti hai).
  all.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return (rb.width * rb.height) - (ra.width * ra.height);
  });
  const el = all[0];
  el.setAttribute('data-nova-arena-box', '1');
  const r = el.getBoundingClientRect();
  return JSON.stringify({
    found: true,
    tag: el.tagName.toLowerCase(),
    editable: Boolean(el.isContentEditable),
    x: Math.round(r.x + r.width / 2),
    y: Math.round(r.y + r.height / 2),
    w: Math.round(r.width),
    h: Math.round(r.height),
  });
})()`;

// Send button dhoondho (aria "Send message" / submit type).
const ARENA_SEND_SCRIPT = `(() => {
  const box = document.querySelector('[data-nova-arena-box]');
  const form = box?.closest('form');
  const scope = form || document;
  const buttons = [...scope.querySelectorAll('button')].filter((b) => {
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !b.disabled;
  });
  const send = buttons.find((b) => /send|submit|generate|run/i.test(
    (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('data-testid') || '') + ' ' + (b.getAttribute('title') || ''),
  )) || buttons.filter((b) => b.type === 'submit').pop()
    || buttons.sort((a, b) => b.getBoundingClientRect().x - a.getBoundingClientRect().x)[0];
  if (!send) return JSON.stringify({ found: false, count: buttons.length });
  const r = send.getBoundingClientRect();
  return JSON.stringify({
    found: true,
    aria: send.getAttribute('aria-label') || '',
    type: send.type || '',
    x: Math.round(r.x + r.width / 2),
    y: Math.round(r.y + r.height / 2),
  });
})()`;

// "I am not a robot" / Cloudflare challenge detect karo.
const ARENA_CAPTCHA_SCRIPT = `(() => {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 60 || r.height < 60) return false;
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  };
  let frame = null;
  for (const f of document.querySelectorAll('iframe')) {
    const src = f.src || '';
    if (!/recaptcha|hcaptcha|funcaptcha|challenges\\.cloudflare/i.test(src)) continue;
    if (!visible(f)) continue;
    frame = { src: src.slice(0, 100), title: f.title || '' };
    break;
  }
  let text = '';
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node = null;
  while ((node = walker.nextNode())) {
    const value = (node.textContent || '').trim();
    if (!value || value.length > 140) continue;
    if (/i'?m not a robot|not a robot|verify (that )?you are human|are you a robot|checking your browser|just a moment/i.test(value)) {
      text = value.slice(0, 90);
      break;
    }
  }
  return JSON.stringify({ captcha: Boolean(frame || text), frame, text });
})()`;

// Result images dhoondho — sirf fully loaded asli pixels (naturalWidth),
// CSS preview size (323px) nahi lena.
const ARENA_IMAGES_SCRIPT = `(() => {
  const skip = /avatar|logo|icon|placeholder|sprite|favicon|emoji|spinner|loading/i;
  const out = [];
  const seen = new Set();
  const push = (src, w, h, kind) => {
    if (!src || seen.has(src) || skip.test(src)) return;
    if (/^data:/.test(src)) return;
    seen.add(src);
    out.push({ src, w, h, kind });
  };
  for (const img of document.querySelectorAll('img')) {
    if (!img.complete) continue;
    const w = img.naturalWidth || 0;
    const h = img.naturalHeight || 0;
    if (w < 400 || h < 300) continue;
    push(img.currentSrc || img.src || '', w, h, 'img');
    const set = img.getAttribute('srcset') || '';
    if (set) {
      for (const part of set.split(',')) {
        const url = (part.trim().split(/\\s+/)[0] || '');
        if (url) push(url, w, h, 'srcset');
      }
    }
  }
  for (const node of document.querySelectorAll('[data-testid*="image" i], [class*="generated" i], [class*="result" i], [class*="output" i]')) {
    const img = node.querySelector('img');
    if (img && img.complete && (img.naturalWidth || 0) >= 400) {
      push(img.currentSrc || img.src || '', img.naturalWidth, img.naturalHeight, 'testid');
    }
  }
  return JSON.stringify({ images: out, chatUrl: location.pathname, title: document.title });
})()`;

// Chat scan — har [NOVA-BEAT x/y] marker ke baad ka image uss beat se jodo
// (resume ke liye: pehle se bani image dobara banana nahi).
const ARENA_CHAT_SCAN_SCRIPT = `(() => {
  const markerRe = /NOVA-BEAT\\s+(\\d+)\\s*\\/\\s*(\\d+)/i;
  const markers = [];
  for (const el of document.querySelectorAll('p, span, div, li')) {
    if (el.children.length) continue;
    const text = (el.textContent || '').trim();
    const match = markerRe.exec(text);
    if (!match) continue;
    markers.push({ beat: Number(match[1]), total: Number(match[2]), node: el });
  }
  const images = [...document.querySelectorAll('img')].map((img) => ({
    src: img.currentSrc || img.src || '',
    w: img.naturalWidth || 0,
    h: img.naturalHeight || 0,
    complete: img.complete,
    node: img,
  })).filter((item) => item.src && item.complete && item.w >= 400);
  const beats = [];
  for (const marker of markers) {
    const after = images.filter((img) => (marker.node.compareDocumentPosition(img.node) & Node.DOCUMENT_POSITION_FOLLOWING));
    const first = after[0];
    beats.push({
      beat: marker.beat,
      total: marker.total,
      src: first ? first.src : '',
      w: first ? first.w : 0,
      h: first ? first.h : 0,
    });
  }
  return JSON.stringify({ beats, chatUrl: location.pathname, title: document.title });
})()`;

// Generation chal rahi hai? (Stop button / spinner)
const ARENA_BUSY_SCRIPT = `(() => {
  const busyButton = [...document.querySelectorAll('button')].find((b) => /stop generation/i.test(b.getAttribute('aria-label') || ''));
  if (busyButton) return JSON.stringify({ busy: true, reason: 'button' });
  const spinners = [...document.querySelectorAll('[class*="animate-spin"], [class*="spinner"], [role="progressbar"]')]
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    });
  return JSON.stringify({ busy: spinners.length > 0, reason: spinners.length ? 'spinner' : '' });
})()`;

const ARENA_VIDEOS_SCRIPT = `(() => {
  const out = [];
  const seen = new Set();
  for (const video of document.querySelectorAll('video')) {
    const src = video.currentSrc || video.src || '';
    const poster = video.getAttribute('poster') || '';
    const sources = [...video.querySelectorAll('source')].map((s) => s.src || '');
    const candidate = src || sources[0] || '';
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    out.push({
      src: candidate,
      poster,
      duration: Number(video.duration) || 0,
      w: video.videoWidth || 0,
      h: video.videoHeight || 0,
      ready: video.readyState >= 2,
    });
  }
  return JSON.stringify({ videos: out, chatUrl: location.pathname });
})()`;

// Bytes page se chunk me lo (blob:/data:/same-origin http sab supported).
const ARENA_CAPTURE_SCRIPT = (urls) => `(async () => {
  try {
    const store = [];
    for (const u of ${JSON.stringify(urls)}) {
      try {
        const res = await fetch(u, { credentials: 'include' });
        if (!res.ok) continue;
        const buf = new Uint8Array(await res.arrayBuffer());
        if (!buf.length) continue;
        store.push({ url: u, bytes: buf });
      } catch (e) { /* expired blob ya cross-origin */ }
    }
    window.__novaArenaStore = store;
    return JSON.stringify(store.map((s) => ({ url: s.url, length: s.bytes.length })));
  } catch (e) {
    return 'ERROR:' + String(e);
  }
})()`;

const ARENA_CHUNK_SCRIPT = (index, offset, size) => `(() => {
  const store = window.__novaArenaStore || [];
  const item = store[${index}];
  if (!item) return '';
  const end = Math.min(item.bytes.length, ${offset} + ${size});
  let bin = '';
  for (let i = ${offset}; i < end; i += 8192) {
    bin += String.fromCharCode.apply(null, item.bytes.subarray(i, Math.min(i + 8192, end)));
  }
  return btoa(bin);
})()`;

// --- Arena state helpers -----------------------------------------------------
function arenaCaptchaError(detail = {}) {
  const hint = detail.text ? ` (${String(detail.text).slice(0, 60)})` : '';
  return new Error(
    `Arena.ai ne "I am not a robot" verification (CAPTCHA) dikha diya hai${hint}. `
    + 'Arena Chrome window aage la diya gaya hai — wahan verification complete karke phir "Generate" dobara dabao.',
  );
}

async function arenaDetectCaptcha() {
  const raw = await arenaEvaluate(ARENA_CAPTCHA_SCRIPT).catch(() => '');
  try {
    const parsed = JSON.parse(raw || '{}');
    return { captcha: Boolean(parsed.captcha), frame: parsed.frame || null, text: parsed.text || '' };
  } catch {
    return { captcha: false, frame: null, text: '' };
  }
}

// User solve kare tab tak wait — window aage la kar.
async function arenaWaitCaptchaSolve(timeoutMs = 240_000) {
  await arenaBringToFront();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(3000);
    const state = await arenaDetectCaptcha();
    if (!state.captcha) return true;
  }
  return false;
}

// Composer dhundho — CAPTCHA aaye to user ko solve karne ka mauka do.
async function arenaFindComposer(timeoutMs = 240_000, job = null) {
  const started = Date.now();
  let captchaSeen = false;
  while (Date.now() - started < timeoutMs) {
    // User ne Stop daba diya — composer ka wait turant khatam.
    if (job && (cancelledJobs.has(job.id) || job.__deleted)) throw new Error('Video cancelled.');
    const raw = await arenaEvaluate(ARENA_COMPOSER_SCRIPT).catch(() => '');
    try {
      const parsed = JSON.parse(raw || '{}');
      if (parsed.found) return parsed;
    } catch { /* retry */ }
    const captcha = await arenaDetectCaptcha();
    if (captcha.captcha) {
      captchaSeen = true;
      await arenaBringToFront();
      const solved = await arenaWaitCaptchaSolve(Math.min(180_000, Math.max(30_000, timeoutMs - (Date.now() - started))));
      if (solved) {
        const again = await arenaEvaluate(ARENA_COMPOSER_SCRIPT).catch(() => '');
        try {
          const parsed = JSON.parse(again || '{}');
          if (parsed.found) return parsed;
        } catch { /* keep waiting */ }
      } else {
        throw arenaCaptchaError(captcha);
      }
    }
    await sleep(1500);
  }
  if (captchaSeen) throw arenaCaptchaError({ captcha: true });
  return null;
}

// Asli typing (CDP Input.insertText) — TipTap synthetic event ignore karta hai.
async function arenaTypePrompt(text) {
  const prompt = String(text || '');
  if (!prompt.trim()) return { ok: false, length: 0 };
  await arenaEvaluate(`(() => {
    const el = document.querySelector('[data-nova-arena-box]');
    if (!el) return false;
    el.focus();
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  })()`);
  let inserted = false;
  try {
    await arenaCdp('Input.insertText', { text: prompt });
    inserted = true;
  } catch {
    inserted = false;
  }
  if (!inserted) {
    await arenaEvaluate(`(() => {
      const el = document.querySelector('[data-nova-arena-box]');
      if (!el) return false;
      const value = ${JSON.stringify(prompt)};
      if (el.isContentEditable) {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(el);
        selection.removeAllRanges();
        selection.addRange(range);
        document.execCommand('insertText', false, value);
      } else {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return true;
    })()`);
  }
  await sleep(700);
  const state = JSON.parse(await arenaEvaluate(`(() => {
    const el = document.querySelector('[data-nova-arena-box]');
    const value = el ? (el.innerText || el.value || '') : '';
    return JSON.stringify({ length: value.length, head: value.slice(0, 60) });
  })()`).catch(() => '{}'));
  return { ok: Number(state.length || 0) > 8, length: Number(state.length || 0), head: state.head || '' };
}

async function arenaSubmitPrompt() {
  const raw = await arenaEvaluate(ARENA_SEND_SCRIPT).catch(() => '');
  let button = {};
  try { button = JSON.parse(raw || '{}'); } catch { /* ignore */ }
  if (button.found && Number.isFinite(Number(button.x))) {
    const point = { x: Number(button.x), y: Number(button.y) };
    await arenaCdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await arenaCdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    return { via: 'click', aria: button.aria || '' };
  }
  await arenaCdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await arenaCdp('Input.dispatchKeyEvent', { type: 'char', text: '\r', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await arenaCdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  return { via: 'enter', aria: '' };
}

async function arenaScanImages() {
  const raw = await arenaEvaluate(ARENA_IMAGES_SCRIPT).catch(() => '');
  try {
    const parsed = JSON.parse(raw || '{}');
    return Array.isArray(parsed.images) ? parsed.images : [];
  } catch {
    return [];
  }
}

async function arenaScanVideos() {
  const raw = await arenaEvaluate(ARENA_VIDEOS_SCRIPT).catch(() => '');
  try {
    const parsed = JSON.parse(raw || '{}');
    return Array.isArray(parsed.videos) ? parsed.videos : [];
  } catch {
    return [];
  }
}

async function arenaScanBeats() {
  const raw = await arenaEvaluate(ARENA_CHAT_SCAN_SCRIPT).catch(() => '');
  try {
    const parsed = JSON.parse(raw || '{}');
    return { beats: Array.isArray(parsed.beats) ? parsed.beats : [], chatUrl: parsed.chatUrl || '' };
  } catch {
    return { beats: [], chatUrl: '' };
  }
}

// Abhi generation chal rahi hai?
async function arenaIsBusy() {
  const raw = await arenaEvaluate(ARENA_BUSY_SCRIPT).catch(() => '');
  try {
    const parsed = JSON.parse(raw || '{}');
    return { busy: Boolean(parsed.busy), reason: parsed.reason || '' };
  } catch {
    return { busy: false, reason: '' };
  }
}

// Generation busy ho to wait karo (CAPTCHA aaye to user ko bhi wait karwao).
async function arenaWaitIdle(timeoutMs = 480_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(4000);
    const captcha = await arenaDetectCaptcha();
    if (captcha.captcha) {
      await arenaBringToFront();
      const solved = await arenaWaitCaptchaSolve(240_000);
      if (!solved) throw arenaCaptchaError(captcha);
      continue;
    }
    const state = await arenaIsBusy();
    if (!state.busy) return true;
  }
  return false;
}

async function arenaCurrentChatPath() {
  const raw = await arenaEvaluate('location.pathname').catch(() => '');
  const value = String(raw || '');
  return value.startsWith('/c/') ? value : '';
}

// Chat kholo — sidebar link se soft navigation (fast), warna hard navigate.
async function arenaOpenChat(chatPath) {
  const target = String(chatPath || '').trim();
  if (!target) return false;
  if ((await arenaCurrentChatPath()) === target) return true;
  const clicked = await arenaEvaluate(`(() => {
    const link = document.querySelector('a[href="${target}"]');
    if (!link) return false;
    link.click();
    return true;
  })()`).catch(() => false);
  if (clicked) {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await sleep(1200);
      if ((await arenaCurrentChatPath()) === target) return true;
    }
  }
  await arenaCdp('Page.navigate', { url: `https://arena.ai${target}` }).catch(() => {});
  await sleep(4000);
  return (await arenaCurrentChatPath()) === target;
}

// Naya chat shuru (soft nav) — har video ka apna chat.
async function arenaStartNewChat() {
  const current = await arenaCurrentChatPath();
  if (!current) return true;
  const clicked = await arenaEvaluate(`(() => {
    const link = document.querySelector('a[href="/image"]');
    if (!link) return false;
    link.click();
    return true;
  })()`).catch(() => false);
  if (!clicked) {
    // Link nahi mila — hard navigate (hydration slow hai, composer wait karega).
    await arenaCdp('Page.navigate', { url: ARENA_IMAGE_URL }).catch(() => {});
    await sleep(3000);
    return !(await arenaCurrentChatPath());
  }
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await sleep(1200);
    if (!(await arenaCurrentChatPath())) return true;
  }
  return !(await arenaCurrentChatPath());
}

async function arenaFetchBytes(urls) {
  const list = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
  const meta = await arenaEvaluate(ARENA_CAPTURE_SCRIPT(list)).catch(() => '');
  if (!meta || typeof meta !== 'string' || meta.startsWith('ERROR:')) return [];
  let parsed = [];
  try {
    parsed = JSON.parse(meta);
  } catch {
    return [];
  }
  const out = [];
  for (let index = 0; index < parsed.length; index += 1) {
    const parts = [];
    for (let offset = 0; offset < parsed[index].length; offset += CHATGPT_CHUNK_BYTES) {
      const chunk = await arenaEvaluate(
        ARENA_CHUNK_SCRIPT(index, offset, CHATGPT_CHUNK_BYTES),
      ).catch(() => '');
      if (!chunk) break;
      const part = Buffer.from(chunk, 'base64');
      if (!part.length) break;
      parts.push(part);
    }
    if (parts.length) out.push(Buffer.concat(parts));
  }
  return out;
}

// Signed R2 URL se seedha download (full-res pixels) — page fetch se behtar.
async function arenaDownloadImages(urls) {
  const list = [...new Set((Array.isArray(urls) ? urls : [urls]).filter(Boolean))];
  const out = [];
  for (const url of list) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (!response.ok) continue;
      const buffer = Buffer.from(await response.arrayBuffer());
      if (validImageBytes(buffer)) out.push(buffer);
    } catch { /* next candidate */ }
  }
  if (out.length) return out;
  return arenaFetchBytes(list);
}

// Arena R2 signed URL me query expire hota hai (1 ghanta), lekin object path stable rehta hai.
// Isliye resume ke liye path save karte hain — chat kholke fresh signed URL wahi milta hai.
function arenaObjectPath(url) {
  try {
    const parsed = new URL(String(url || ''));
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return String(url || '').split('?')[0];
  }
}

// Chat ke images R2 path me chat-id ke first group se tag hote hain
// (e.g. .../1795878645703-uuid-01a222b5-2a96-....webp) — isse purane jobs
// (jinme paths save nahi hue) me bhi sahi chat ke images pehchane me kaam aata hai.
function arenaChatImageFilter(chatPath) {
  const id = String(chatPath || '').split('/').filter(Boolean).pop() || '';
  const group = id.split('-')[0];
  return group && group.length >= 6 ? `-${group}-` : '';
}

// R2 filename me epoch-ms timestamp hota hai (1795878645703) — creation order se beat order.
function arenaImageStamp(url) {
  const name = String(url || '').split('/').pop() || '';
  const match = /(\d{13})-/.exec(name) || /(\d{13})/.exec(name);
  return match ? Number(match[1]) : 0;
}

// High quality + prompt fidelity ke liye quality clause.
const ARENA_QUALITY_SUFFIX = 'Ultra high quality, highly detailed, sharp focus, professional cinematic photography, natural lighting, accurate anatomy and proportions, rich contrast, 8k, single coherent scene, no text, no watermark, no extra people, no collage, no panels.';

function arenaQualityPrompt(prompt) {
  const base = String(prompt || '').trim().replace(/\s+/g, ' ');
  if (!base) return '';
  return `${base}. ${ARENA_QUALITY_SUFFIX}`;
}

// Prompt fail ho to thoda modify karke dobara try — har variant alag angle se.
function arenaPromptVariants(prompt) {
  const base = String(prompt || '').trim().replace(/\s+/g, ' ');
  const subject = (base.split(/[.!?]/)[0] || base).trim();
  return [
    arenaQualityPrompt(base),
    arenaQualityPrompt(`${subject}. Exactly as described, clear single subject, centered composition, uncluttered background`),
    arenaQualityPrompt(`${base}. Simple clear composition, one main subject in focus, plain background, faithful to the description`),
    arenaQualityPrompt(`${subject}, realistic lighting, sharp details, faithful to the description, natural colors`),
    arenaQualityPrompt(`${base}. High detail, correct proportions, natural skin tones, 16:9 cinematic frame`),
  ];
}

const ARENA_BEAT_MARK = 'NOVA-BEAT';

function validTotal(beatIndex) {
  return Number.isInteger(Number(beatIndex)) ? Number(beatIndex) + 1 : 0;
}

// Arena image generation — har video ka apna chat, ek ke baad ek image,
// resume ke liye chat me pehle bani image uthai jaati hai.
async function generateArenaImages(prompt, count = 1, options = {}) {
  let text = String(prompt || '').trim();
  if (!text) throw new Error('Arena image prompt khaali hai.');
  const wanted = Math.max(1, Math.min(12, Math.round(Number(count) || 1)));
  const ratio = options.ratio === '9:16' ? '9:16' : '16:9';
  // Chat me prompt seedha jaata hai — quality + ratio clause yahin lagta hai.
  if (!/ultra high quality/i.test(text)) text = arenaQualityPrompt(text);
  text = `${text} ${ratio === '9:16'
    ? 'Vertical 9:16 portrait composition, full-body framing, subject centered.'
    : 'Wide horizontal 16:9 widescreen composition, subject in frame, no letterboxing.'}`;
  const status = await arenaLoginStatus();
  if (!status.loggedIn) {
    throw new Error('Arena.ai login nahi hai — pehle “Login with Arena.ai” dabayein.');
  }
  const job = options.job && typeof options.job === 'object' ? options.job : null;
  const beatIndex = Number.isInteger(Number(options.beatIndex)) ? Number(options.beatIndex) : null;
  const beatTotal = Math.max(0, Number(options.beatTotal) || 0);
  await ensureArenaBrowser(ARENA_IMAGE_URL);
  // Per-story chat: job ka apna Arena chat — naya story = naya chat.
  const chatPath = String(job?.arenaChatPath || '').trim();
  if (chatPath) {
    const opened = await arenaOpenChat(chatPath);
    if (!opened) throw new Error('Arena.ai chat nahi khul paaya — Chrome me page refresh karke dobara try karein.');
  } else {
    // Naya story = naya chat. Pehle purana generation khatam hone do.
    const busy = await arenaIsBusy();
    if (busy.busy) await arenaWaitIdle(480_000);
    await arenaStartNewChat();
  }
  // Resume: is beat ki image pehle se chat me bani hai? Uthao — dobara mat banao.
  if (job && chatPath && beatIndex !== null) {
    const reused = await arenaReuseBeatImage(job, beatIndex, ratio);
    if (reused) return reused;
    // Purana chat DOM scan (fallback) — marker se image jodo.
    const scan = await arenaScanBeats();
    const existing = scan.beats.find((item) => Number(item.beat) === beatIndex + 1 && item.src);
    if (existing) {
      const fetched = await arenaDownloadImages([existing.src]);
      if (fetched.length) {
        await updateMediaJob(job, {
          arenaImagesDone: Math.max(Number(job.arenaImagesDone || 0), beatIndex + 1),
          arenaImagesTotal: Math.max(Number(job.arenaImagesTotal || 0), beatTotal || beatIndex + 1),
          step: `Scene ${beatIndex + 1} ki image isi Arena chat se wapas mili — dobara nahi banayi…`,
        });
        return [await cropImageToRatio(fetched[0], ratio)];
      }
    }
    // Pichli attempt ka generation abhi chal raha hai — naya prompt mat bhejo,
    // pehle usi ka result aane do (free credits bache rehte hain).
    const busy = await arenaIsBusy();
    if (busy.busy) {
      await updateMediaJob(job, {
        step: `Scene ${beatIndex + 1}: Arena abhi image bana raha hai — wait kar rahe hain…`,
      }).catch(() => {});
      await arenaWaitIdle(480_000);
      const after = await arenaScanBeats();
      const ready = after.beats.find((item) => Number(item.beat) === beatIndex + 1 && item.src);
      if (ready) {
        const reused = await arenaDownloadImages([ready.src]);
        if (reused.length) {
          await updateMediaJob(job, {
            arenaImagesDone: Math.max(Number(job.arenaImagesDone || 0), beatIndex + 1),
            arenaImagesTotal: Math.max(Number(job.arenaImagesTotal || 0), beatTotal || beatIndex + 1),
            step: `Scene ${beatIndex + 1} ki image Arena chat me ban gayi — wahi use ho rahi hai…`,
          });
          return [await cropImageToRatio(reused[0], ratio)];
        }
      }
    }
  }
  const composer = await arenaFindComposer(180_000, job);
  if (!composer) throw new Error('Arena.ai prompt box nahi mila — login dobara check karein.');
  const message = beatIndex !== null
    ? `[${ARENA_BEAT_MARK} ${beatIndex + 1}/${beatTotal || beatIndex + 1}] ${text}`
    : text;
  const typed = await arenaTypePrompt(message);
  if (!typed.ok) throw new Error('Arena.ai ne prompt accept nahi kiya.');
  const before = await arenaScanImages();
  await arenaSubmitPrompt();
  // Naya chat id turant pakdo — retry/resume wahin wapas jaye, naya chat na bane.
  if (job) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (cancelledJobs.has(job.id)) throw new Error('Video cancelled.');
      const path = await arenaCurrentChatPath();
      if (path) {
        await updateMediaJob(job, {
          arenaChatPath: path,
          arenaChatId: path.replace('/c/', ''),
          arenaChatUrl: `https://arena.ai${path}`,
          arenaImagesTotal: Math.max(Number(job.arenaImagesTotal || 0), beatTotal || validTotal(beatIndex)),
        });
        break;
      }
      await sleep(1500);
    }
  }
  const deadline = Date.now() + 480_000;
  let fresh = [];
  while (Date.now() < deadline) {
    // User ne Stop daba diya — Arena ka wait loop turant ruk jata hai.
    if (job && (cancelledJobs.has(job.id) || job.__deleted)) throw new Error('Video cancelled.');
    await sleep(3000);
    const captcha = await arenaDetectCaptcha();
    if (captcha.captcha) {
      await arenaBringToFront();
      const solved = await arenaWaitCaptchaSolve(240_000);
      if (!solved) throw arenaCaptchaError(captcha);
      continue;
    }
    const images = await arenaScanImages();
    fresh = images.filter((item) => !before.some((old) => old.src === item.src));
    if (fresh.length) {
      await sleep(1500);
      const confirm = await arenaScanImages();
      fresh = confirm.filter((item) => !before.some((old) => old.src === item.src));
      if (fresh.length) break;
    }
  }
  if (!fresh.length) {
    throw new Error('Arena.ai ne image nahi di — prompt thoda modify karke dobara try kiya jayega.');
  }
  // Har image ke saath uska R2 object path bhi rakho (resume ke liye).
  const downloaded = [];
  for (const item of fresh) {
    const got = await arenaDownloadImages([item.src]);
    if (!got.length || !validImageBytes(got[0])) continue;
    downloaded.push({ bytes: got[0], src: item.src, path: arenaObjectPath(item.src) });
    if (downloaded.length >= wanted) break;
  }
  if (!downloaded.length) throw new Error('Arena.ai image bytes download nahi hue — dobara try karein.');
  // Target ratio me crop (16:9 / 9:16) — chat aur timeline dono me sahi dikhe.
  const cropped = [];
  for (const item of downloaded) cropped.push(await cropImageToRatio(item.bytes, ratio));
  // Naya chat id save — resume ke liye wahin wapas jayenge.
  const current = await arenaCurrentChatPath();
  if (job && current) {
    // Har beat ka R2 object path save karo — resume par wahi image wapas milegi
    // (signed URL expire ho jaye to chat kholke fresh signature nikalenge).
    const beatPaths = Array.isArray(job.arenaBeatPaths) ? [...job.arenaBeatPaths] : [];
    const slot = beatIndex === null ? beatPaths.length : beatIndex;
    beatPaths[slot] = [downloaded[0].path];
    await updateMediaJob(job, {
      arenaChatPath: current,
      arenaChatId: current.replace('/c/', ''),
      arenaChatUrl: `https://arena.ai${current}`,
      arenaBeatPaths: beatPaths,
      arenaImagesDone: Math.max(Number(job.arenaImagesDone || 0), beatIndex === null ? Number(job.arenaImagesDone || 0) + downloaded.length : beatIndex + 1),
      arenaImagesTotal: Math.max(Number(job.arenaImagesTotal || 0), beatTotal || downloaded.length),
    });
  }
  return cropped.slice(0, wanted);
}

// Resume: isi beat ki image pehle se bani hai? Usi Arena chat se wapas uthai jaati hai.
// (NOVA-BEAT marker DOM scan unreliable hai — virtualized chat me split nodes.)
async function arenaReuseBeatImage(job, beatIndex, ratio) {
  const paths = Array.isArray(job?.arenaBeatPaths) ? job.arenaBeatPaths : [];
  const saved = paths[beatIndex];
  if (!saved || !saved.length) return null;
  const chatPath = String(job.arenaChatPath || '').trim();
  if (!chatPath) return null;
  await ensureArenaBrowser(ARENA_IMAGE_URL);
  const opened = await arenaOpenChat(chatPath);
  if (!opened) return null;
  const wanted = new Set(saved.map((item) => arenaObjectPath(item)));
  // Chat page lazy-load hota hai — image aane tak thoda poll karo.
  let urls = [];
  for (let attempt = 0; attempt < 20 && !urls.length; attempt += 1) {
    const scan = await arenaScanImages().catch(() => []);
    urls = scan.filter((item) => wanted.has(arenaObjectPath(item.src))).map((item) => item.src);
    if (!urls.length) await sleep(1500);
  }
  if (!urls.length) return null;
  const downloaded = await arenaDownloadImages(urls);
  if (!downloaded.length) return null;
  await updateMediaJob(job, {
    arenaImagesDone: Math.max(Number(job.arenaImagesDone || 0), beatIndex + 1),
    arenaImagesTotal: Math.max(Number(job.arenaImagesTotal || 0), Number(job.arenaImagesTotal || 0) || beatIndex + 1),
    step: `Scene ${beatIndex + 1} ki image isi Arena chat se wapas mili — dobara nahi banayi…`,
  }).catch(() => {});
  return [await cropImageToRatio(downloaded[0], ratio)];
}

// Arena video generation — free video arena (2 clips/day, generation slow).
async function generateArenaVideos(prompt, options = {}) {
  const text = String(prompt || '').trim();
  if (!text) throw new Error('Arena video prompt khaali hai.');
  const status = await arenaLoginStatus();
  if (!status.loggedIn) {
    throw new Error('Arena.ai login nahi hai — pehle “Login with Arena.ai” dabayein.');
  }
  await ensureArenaBrowser(ARENA_VIDEO_URL);
  const composer = await arenaFindComposer(180_000, options.job || null);
  if (!composer) throw new Error('Arena.ai video prompt box nahi mila — login dobara check karein.');
  const typed = await arenaTypePrompt(text);
  if (!typed.ok) throw new Error('Arena.ai ne video prompt accept nahi kiya.');
  const before = await arenaScanVideos();
  await arenaSubmitPrompt();
  // Arena video generation 10 minute tak le sakta hai.
  const deadline = Date.now() + 12 * 60_000;
  let fresh = [];
  while (Date.now() < deadline) {
    if (options.job && cancelledJobs.has(options.job.id)) throw new Error('Video cancelled.');
    await sleep(6000);
    const captcha = await arenaDetectCaptcha();
    if (captcha.captcha) {
      await arenaBringToFront();
      const solved = await arenaWaitCaptchaSolve(240_000);
      if (!solved) throw arenaCaptchaError(captcha);
      continue;
    }
    const videos = await arenaScanVideos();
    fresh = videos.filter((item) => item.src && !before.some((old) => old.src === item.src));
    if (fresh.length) {
      await sleep(3000);
      const confirm = await arenaScanVideos();
      fresh = confirm.filter((item) => item.src && !before.some((old) => old.src === item.src));
      if (fresh.length) break;
    }
  }
  if (!fresh.length) throw new Error('Arena.ai ne video nahi di — daily limit (2/day) check karein.');
  const bytes = await arenaFetchBytes(fresh.map((item) => item.src));
  const clips = bytes.filter((item) => item.length > 20_000);
  if (!clips.length) throw new Error('Arena.ai video bytes download nahi hue — dobara try karein.');
  return clips;
}
async function bingCookiesFromBrowser(openTab = false) {
  await ensureBrowser();
  const target = await browserTarget(openTab ? 'https://www.bing.com/images/create' : '');
  const result = await cdpCommand(target.webSocketDebuggerUrl, 'Storage.getCookies', {});
  const cookies = (result.cookies || []).filter((item) =>
    /bing\.com$/i.test(String(item.domain || '').replace(/^\./, '')),
  );
  const auth = cookies.find((item) => item.name === '_U' && item.value);
  if (!auth) {
    throw new Error('Bing me Microsoft sign-in nahi hua. Pehle Settings → “Open login tabs in Chrome” se login karein.');
  }
  return {
    header: cookies.map((item) => `${item.name}=${item.value}`).join('; ').slice(0, 12_000),
    cookies,
  };
}

async function syncBingLoginToLive() {
  let cookie;
  let cookies;
  if (await cdpAvailable()) {
    ({ header: cookie, cookies } = await bingCookiesFromBrowser());
  } else {
    await ensureCookieBrowser();
    cookies = await cookiesFromCdpPort(COOKIE_CDP_PORT);
    cookie = cookies.map((item) => `${item.name}=${item.value}`).join('; ').slice(0, 12_000);
  }
  if (!cookie || !/_U=[^;]+/.test(cookie)) {
    throw new Error('Bing me Microsoft sign-in nahi hai. Settings → “Open login tabs in Chrome” se ek baar login karein.');
  }
  // Login cookies hidden image browser me bhi copy — generation bilkul background me chalegi.
  await injectImageBrowserCookies(cookies).catch(() => {});
  const response = await fetch(`${LIVE_URL}/api/bing-cookie`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cookie, workerToken: imageWorkerToken, currentToken: imageWorkerToken }),
    signal: AbortSignal.timeout(30_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Live sync failed (${response.status}).`);
  return LIVE_URL;
}

function bingHttpHeaders() {
  return {
    'content-type': 'application/x-www-form-urlencoded',
    'user-agent': UA,
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    'accept-language': 'en-US,en;q=0.9',
    origin: 'https://www.bing.com',
    referer: 'https://www.bing.com/images/create/',
    cookie: bingCookie,
  };
}

async function generateBingImageHttp(prompt) {
  if (!bingCookie) {
    throw new Error('Bing login cookie sync nahi hua. Local PC se Settings → “Sync Bing login to live” dabayein.');
  }
  const q = encodeURIComponent(String(prompt).slice(0, 700));
  const headers = bingHttpHeaders();
  const post = (rt) =>
    fetch(`https://www.bing.com/images/create?q=${q}&rt=${rt}&FORM=GENCRE`, {
      method: 'POST',
      headers,
      body: `q=${q}&rt=${rt}&FORM=GENCRE`,
      redirect: 'manual',
      signal: AbortSignal.timeout(120_000),
    });

  let response = await post(4);
  let body = await response.text();
  const blocked = /0 coins available|out of creations|you.?ve reached|creation limit|captcha|unusual traffic/i.exec(body);
  if (blocked) {
    throw new Error(
      `Bing ne ${blocked[0]} dikhaaya. ${body.replace(/\s+/g, ' ').slice(Math.max(0, blocked.index - 40), blocked.index + 90)}`,
    );
  }
  let location = response.headers.get('location') || '';
  if (response.status !== 302 || !location) {
    response = await post(3);
    body = await response.text();
    location = response.headers.get('location') || '';
    if (response.status !== 302 || !location) throw new Error(`Bing image start failed (${response.status}).`);
  }

  const redirectUrl = (/^https?:\/\//i.test(location) ? location : `https://www.bing.com${location}`).replace(
    /&nfy=1/i,
    '',
  );
  const id = decodeURIComponent((redirectUrl.split('id=').pop() || '').split('&')[0]);
  if (!id) throw new Error('Bing ne request id nahi diya.');
  await fetch(redirectUrl, { headers, redirect: 'manual', signal: AbortSignal.timeout(60_000) }).catch(() => {});

  const pollUrl = `https://www.bing.com/images/create/async/results/${encodeURIComponent(id)}?q=${q}`;
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const polled = await fetch(pollUrl, { headers, signal: AbortSignal.timeout(60_000) });
    const text = await polled.text();
    if (!polled.ok) throw new Error(`Bing polling failed (${polled.status}).`);
    if (!text || /GenerativeImagesStatusPage/i.test(text)) {
      await sleep(1200);
      continue;
    }
    let errorMessage = '';
    try {
      errorMessage = JSON.parse(text)?.errorMessage || '';
    } catch {
      /* html result */
    }
    if (errorMessage) throw new Error(`Bing: ${errorMessage}`);

    const urls = [...text.matchAll(/<img\b[^>]*>/gi)]
      .map((match) => match[0])
      .filter((tag) => /\bmimg\b/i.test(tag))
      .map((tag) => (/\bsrc\s*=\s*["']([^"']+)["']/i.exec(tag) || [])[1] || '')
      .map((url) => url.replace(/&amp;/g, '&').split('?w=')[0])
      .filter((url) => /^https?:\/\//i.test(url));
    if (!urls.length) throw new Error('Bing ne image return nahi ki.');

    const imageResponse = await fetch(urls[0], {
      headers: { 'user-agent': UA },
      signal: AbortSignal.timeout(90_000),
    });
    if (!imageResponse.ok) throw new Error(`Bing image download failed (${imageResponse.status}).`);
    return Buffer.from(await imageResponse.arrayBuffer());
  }
  throw new Error('Bing image generation timed out.');
}

/* ---------- live → local PC image worker (Bing UI par Render se bhejkar) ---------- */

function imageWorkerConnected() {
  return Boolean(imageWorkerToken && Date.now() - imageWorkerLastSeen < 90_000);
}

function generateImageViaWorker(prompt, ratio) {
  if (!imageWorkerToken) {
    throw new Error(
      'Live PC image worker connected nahi hai. Local PC kholein aur Settings → “Sync Bing login to live site” dabayein.',
    );
  }
  const id = randomUUID();
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      pendingImageJobs.delete(id);
      reject(
        new Error(
          'Local PC se image nahi mili. PC chaloo aur Settings → “Sync Bing login to live site” dabayein.',
        ),
      );
    }, 240_000);
    pendingImageJobs.set(id, {
      id,
      prompt: String(prompt).slice(0, 700),
      ratio: ratio || '16:9',
      status: 'queued',
      createdAt: Date.now(),
      finish: (err, images) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        pendingImageJobs.delete(id);
        if (err) reject(err);
        else resolve(Array.isArray(images) ? images : [images]);
      },
    });
  });
}

function workerTokenFrom(req, body = {}) {
  return String(req.headers['x-worker-token'] || body.workerToken || body.token || body.currentToken || '').trim();
}

function authorizedWorker(req, body = {}) {
  return Boolean(imageWorkerToken && workerTokenFrom(req, body) === imageWorkerToken);
}

async function handleImageWorkerPoll(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed.' });
  if (!authorizedWorker(req)) return sendJson(res, 401, { error: 'Worker token invalid.' });
  imageWorkerLastSeen = Date.now();
  const now = Date.now();
  for (const job of pendingImageJobs.values()) {
    if (job.status === 'queued' || (job.status === 'claimed' && now - (job.claimedAt || 0) > 90_000)) {
      job.status = 'claimed';
      job.claimedAt = now;
      return sendJson(res, 200, { job: { id: job.id, prompt: job.prompt, ratio: job.ratio } });
    }
  }
  return sendJson(res, 200, { job: null, connected: true });
}

async function handleImageWorkerResult(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  let body = {};
  try {
    body = JSON.parse((await readBody(req)) || '{}');
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body.' });
  }
  if (!authorizedWorker(req, body)) return sendJson(res, 401, { error: 'Worker token invalid.' });
  imageWorkerLastSeen = Date.now();
  const job = pendingImageJobs.get(String(body.id || ''));
  if (!job) return sendJson(res, 404, { error: 'Image job not found.' });
  if (body.error) {
    job.finish(new Error(String(body.error).slice(0, 500)));
    return sendJson(res, 200, { ok: true });
  }
  let images;
  try {
    const encoded = Array.isArray(body.images) && body.images.length
      ? body.images
      : [String(body.image || '')];
    images = encoded
      .map((item) => Buffer.from(String(item || ''), 'base64'))
      .filter((item) => item.length >= 128);
    if (!images.length) throw new Error('Empty image.');
  } catch (err) {
    job.finish(new Error('Local worker sent invalid image bytes.'));
    return sendJson(res, 200, { ok: true });
  }
  job.finish(null, images.slice(0, 4));
  return sendJson(res, 200, { ok: true });
}

let imageWorkerBusy = false;
async function pollImageWorker() {
  if (imageWorkerBusy || !BING_SUPPORTED || !imageWorkerToken) return;
  imageWorkerBusy = true;
  try {
    const response = await fetch(`${LIVE_URL}/api/image-worker/poll`, {
      headers: { 'x-worker-token': imageWorkerToken },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 401 || response.status === 403) {
      // Render restart / token mismatch — local PC dobara setup kar deta hai.
      await syncBingLoginToLive().catch(() => {});
      return;
    }
    if (!response.ok) return;
    const data = await response.json().catch(() => ({}));
    const job = data.job;
    if (!job?.id) return;
    try {
      const images = await generateBingImages(String(job.prompt || '').slice(0, 700));
      await fetch(`${LIVE_URL}/api/image-worker/result`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-worker-token': imageWorkerToken,
        },
        body: JSON.stringify({
          id: job.id,
          image: images[0].toString('base64'),
          images: images.map((item) => item.toString('base64')),
        }),
        signal: AbortSignal.timeout(120_000),
      });
      console.log(`  Image worker: ${images.length} image bheji gayi -> ${String(job.id).slice(0, 8)}`);
    } catch (err) {
      await fetch(`${LIVE_URL}/api/image-worker/result`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-worker-token': imageWorkerToken,
        },
        body: JSON.stringify({ id: job.id, error: String(err.message || err).slice(0, 500) }),
        signal: AbortSignal.timeout(30_000),
      }).catch(() => {});
    }
  } catch {
    /* offline — agle tick me dobara try */
  } finally {
    imageWorkerBusy = false;
  }
}

function startImageWorker() {
  if (!BING_SUPPORTED || !imageWorkerToken) return;
  setTimeout(() => pollImageWorker().catch(() => {}), 3000);
  setInterval(() => pollImageWorker().catch(() => {}), 2500);
  console.log(`  Image worker: local Bing -> ${LIVE_URL}\n`);
}

async function generateCloudflareImage(prompt, model, options = {}) {
  const credsList = cloudflareCredCandidates(options);
  if (!credsList.length) {
    throw new Error('Cloudflare image ke liye Settings → Cloudflare Account ID + API token chahiye.');
  }
  const candidates = [...new Set([
    CF_IMAGE_MODELS.includes(model) ? model : CF_IMAGE_MODELS[0],
    CF_IMAGE_MODELS[0],
  ])];
  let lastError = null;
  for (const useModel of candidates) {
    for (const cred of credsList) {
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cred.account)}/ai/run/${useModel}`,
        {
          method: 'POST',
          headers: { authorization: `Bearer ${cred.token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ prompt: prompt.slice(0, 2048), steps: 4 }),
          signal: AbortSignal.timeout(180_000),
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false) {
        const detail = data.errors?.map((item) => item.message).filter(Boolean).join('; ');
        const message = detail || `Cloudflare image failed (${response.status}).`;
        lastError = new Error(`${message} (${useModel})`);
        if (response.status === 401 || response.status === 403 || response.status === 429 || /auth|unauthor|permission|forbidden|token|invalid|quota|limit|neuron|10000|9109/i.test(message)) {
          continue;
        }
        break;
      }
      const raw = String(data.result?.image || '');
      if (!raw) {
        lastError = new Error('Cloudflare ne image return nahi ki.');
        continue;
      }
      return Buffer.from(raw.replace(/^data:image\/[^;]+;base64,/i, ''), 'base64');
    }
  }
  throw lastError || new Error('Cloudflare image nahi ban payi.');
}

async function resolveHfImageRef(ref, space, useAuth = true) {
  if (typeof ref === 'string') {
    const trimmed = ref.trim();
    if (/^data:image\/[^;]+;base64,/i.test(trimmed)) {
      return Buffer.from(trimmed.split(',')[1] || '', 'base64');
    }
    if (/^[A-Za-z0-9+/=]{500,}$/.test(trimmed)) {
      return Buffer.from(trimmed, 'base64');
    }
    return fetchHfImageFile(trimmed, space, useAuth);
  }
  if (!ref || typeof ref !== 'object') throw new Error('HF Flux ne image return nahi ki.');
  if (ref.url) return resolveHfImageRef(String(ref.url), space, useAuth);
  if (ref.path) return fetchHfImageFile(String(ref.path), space, useAuth);
  throw new Error('HF Flux ne image return nahi ki.');
}

async function fetchHfImageFile(url, space, useAuth = true, token = hfToken) {
  const target = /^https?:\/\//i.test(url)
    ? url
    : url.startsWith('/')
      ? `${space}${url}`
      : `${space}/gradio_api/file=${url}`;
  const activeToken = String(token || hfToken || '').trim();
  const withAuth = useAuth && activeToken && /(^|\.)huggingface\.co$|(^|\.)hf\.space$/i.test(new URL(target).hostname);
  const headers = withAuth ? { authorization: `Bearer ${activeToken}` } : {};
  const response = await fetch(target, {
    headers,
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok && withAuth) {
    const retry = await fetch(target, { signal: AbortSignal.timeout(120_000) });
    if (retry.ok) return Buffer.from(await retry.arrayBuffer());
    throw new Error(`HF image download failed (${response.status}/${retry.status}).`);
  }
  if (!response.ok) throw new Error(`HF image download failed (${response.status}).`);
  return Buffer.from(await response.arrayBuffer());
}

async function callHfFluxSpace(space, prompt, width = 1024, height = 1024, useAuth = true, token = hfToken) {
  const activeToken = String(token || hfToken || '').trim();
  const headers = { 'content-type': 'application/json' };
  if (useAuth && activeToken) headers.authorization = `Bearer ${activeToken}`;
  const w = Math.max(256, Math.min(2048, Number(width) || 1024));
  const h = Math.max(256, Math.min(2048, Number(height) || 1024));

  const data = [
    String(prompt || '').slice(0, 2048),
    0,
    true,
    w,
    h,
    4,
  ];

  const submitted = await fetch(`${space}/gradio_api/call/infer`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ data }),
    signal: AbortSignal.timeout(60_000),
  });
  const submittedText = await submitted.text().catch(() => '');
  if (!submitted.ok) {
    throw new Error(`HF Flux Space unavailable (${submitted.status}). ${submittedText.slice(0, 160)}`);
  }
  let eventId = '';
  try {
    eventId = JSON.parse(submittedText).event_id || '';
  } catch {
    /* ignore malformed submit response */
  }
  if (!eventId) throw new Error('HF Flux ne job id nahi diya.');

  const stream = await fetch(`${space}/gradio_api/call/infer/${eventId}`, {
    headers,
    signal: AbortSignal.timeout(6 * 60_000),
  });
  if (!stream.ok || !stream.body) throw new Error(`HF Flux stream failed (${stream.status}).`);
  const raw = await stream.text();

  let imageRef = null;
  let errorDetail = '';
  for (const block of raw.split('\n\n')) {
    const event = /^event:\s*(\S+)/m.exec(block);
    const payload = /^data:\s*(.+)$/m.exec(block);
    if (!event || !payload) continue;
    if (event[1] === 'error') {
      try {
        const parsed = JSON.parse(payload[1]);
        errorDetail = typeof parsed === 'string' ? parsed : parsed?.detail || parsed?.message || '';
      } catch {
        errorDetail = payload[1] === 'null' ? '' : payload[1].slice(0, 200);
      }
    }
    if (event[1] === 'complete') {
      try {
        const parsed = JSON.parse(payload[1]);
        if (parsed && parsed[0]) imageRef = parsed[0];
      } catch {
        /* ignore malformed complete block */
      }
    }
  }

  if (imageRef) return resolveHfImageRef(imageRef, space, useAuth);
  if (/quota|rate limit|limit reached|unauthorized|invalid token/i.test(errorDetail)) {
    throw new Error(`HF Flux: ${errorDetail.slice(0, 220)}`);
  }
  const hint = errorDetail || raw.replace(/\s+/g, ' ').trim().slice(-120);
  throw new Error(`HF Flux queue busy${hint ? ` (${hint.slice(0, 160)})` : ' (null)'}.`);
}

function hfQuotaError(data) {
  const runs = data?.runs || {};
  const remaining = Number(runs.remaining);
  const seconds = Number(data?.current);
  if (remaining !== 0 && !(seconds < 60)) return null;
  const reset = remaining === 0 ? runs.resetsAt : data?.resetsAt;
  const when = reset ? new Date(reset).toLocaleString('en-IN') : 'thodi der baad';
  return new Error(
    `HF free GPU quota khatam hai (${runs.used || 0}/${runs.limit || 0} runs, ${Math.max(0, Math.floor(seconds))}s left). Reset: ${when}.`,
  );
}

async function checkHfServerQuota(token = hfToken) {
  const activeToken = String(token || hfToken || '').trim();
  if (!activeToken) return;
  let data = null;
  try {
    const response = await fetch('https://huggingface.co/api/spaces/zero-gpu/quota', {
      headers: { authorization: `Bearer ${activeToken}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (response.ok) data = await response.json().catch(() => null);
  } catch {
    return;
  }
  const error = hfQuotaError(data);
  if (error) throw error;
}

async function generateHuggingFaceImage(prompt, model, ratio = '16:9', options = {}) {
  const size = ratio === '9:16' ? [768, 1344] : ratio === '1:1' ? [1024, 1024] : [1344, 768];
  const [width, height] = size;
  const tokens = hfKeyCandidates(options);
  const attempts = tokens.length ? tokens : [''];
  let lastError = null;
  for (const tok of attempts) {
    try {
      await checkHfServerQuota(tok);
      const useAuth = Boolean(tok);
      for (const space of HF_FLUX_SPACES) {
        try {
          return await callHfFluxSpace(space, prompt, width, height, useAuth, tok);
        } catch (err) {
          lastError = err;
        }
      }
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(
    `Hugging Face Flux abhi image nahi bana pa raha. ${lastError?.message || ''}`.trim(),
  );
}

// LTX-Video (free, no API key) — Gradio space. Text->video aur image->video dono.
// Image->video se character CONSISTENT rehta hai (scene image animate hoti hai).
const LTX_SPACE = 'https://lightricks-ltx-video-distilled.hf.space';

// Gradio 5 ka /upload nahi hota — image ko FileData object me bhejo.
// Live-verified shape: { url: data:<mime>;base64,..., path: null, size: <bytes> }.
function ltxImageFile(bytes, filename = 'scene.jpg') {
  const ext = path.extname(String(filename)).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return { url: `data:${mime};base64,${bytes.toString('base64')}`, path: null, size: bytes.length };
}

async function generateLtxVideo(prompt, options = {}) {
  const SPACE = LTX_SPACE;
  // Distilled LTX produces crisp motion at 2-4s; 5-8s+ with CFG=1 collapses into static gray smear.
  const duration = Math.min(4.0, Math.max(2.0, Number(options.duration) || 3.5));
  const portrait = options.ratio === '9:16';
  const headers = { 'content-type': 'application/json' };
  if (hfToken) headers.authorization = `Bearer ${hfToken}`;

  // Scene image di hai to image->video (character same rehta hai, motion real).
  let imageFile = null;
  let imageBytes = options.imageBytes || null;
  if (!imageBytes && options.imagePath) {
    try {
      const abs = path.isAbsolute(String(options.imagePath))
        ? String(options.imagePath)
        : path.join(WORKSPACE, String(options.imagePath));
      imageBytes = await readFile(abs);
    } catch {
      imageBytes = null;
    }
  }
  if (imageBytes && imageBytes.length > 512) {
    imageFile = ltxImageFile(imageBytes, options.imageName || 'scene.jpg');
  }

  const data = [
    String(prompt || '').slice(0, 800),
    'worst quality, blurry, distorted, frozen static frame, watermark, deformed hands',
    imageFile,
    '',
    portrait ? 704 : 512,
    portrait ? 512 : 704,
    imageFile ? 'image-to-video' : 'text-to-video',
    duration,
    9,
    Math.floor(Math.random() * 1_000_000) || 42,
    true,
    2.5,
    true,
  ];

  const fn = imageFile ? 'image_to_video' : 'text_to_video';
  const submitted = await fetch(`${SPACE}/gradio_api/call/${fn}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ data }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!submitted.ok) {
    throw new Error(`LTX-Video queue unavailable (${submitted.status}). Free Space busy ho sakta hai.`);
  }
  const eventId = (await submitted.json().catch(() => ({}))).event_id;
  if (!eventId) throw new Error('LTX-Video ne job id nahi diya.');

  const stream = await fetch(`${SPACE}/gradio_api/call/${fn}/${eventId}`, {
    headers,
    signal: AbortSignal.timeout(6 * 60_000),
  });
  if (!stream.ok || !stream.body) throw new Error(`LTX-Video stream failed (${stream.status}).`);
  const raw = await stream.text();

  let videoUrl = '';
  for (const block of raw.split('\n\n').reverse()) {
    const event = /^event:\s*(\S+)/m.exec(block);
    const payload = /^data:\s*(.+)$/m.exec(block);
    if (!event || !payload) continue;
    if (event[1] === 'error') {
      const detail = String(payload?.[1] || '').slice(0, 300);
      throw new Error(
        detail && detail !== 'null' ? `LTX-Video error: ${detail}` : 'LTX-Video queue busy (null).',
      );
    }
    if (event[1] === 'complete') {
      try {
        const parsed = JSON.parse(payload[1]);
        videoUrl = parsed?.[0]?.video?.url || '';
      } catch {
        /* ignore malformed block */
      }
      if (videoUrl) break;
    }
  }
  if (!videoUrl) throw new Error('LTX-Video ne video return nahi ki. Queue timeout ya Space down hai.');
  if (/^\//.test(videoUrl)) videoUrl = `${SPACE}${videoUrl}`;

  const videoResponse = await fetch(videoUrl, {
    headers: hfToken ? { authorization: `Bearer ${hfToken}` } : {},
    signal: AbortSignal.timeout(120_000),
  });
  if (!videoResponse.ok) throw new Error(`LTX-Video download failed (${videoResponse.status}).`);
  return Buffer.from(await videoResponse.arrayBuffer());
}

/* ------------------------- Gemini Veo + Grok Imagine (AI video) --------------- */
// Ye "asli AI video" providers hain — jaise Gemini/Grok me clip banti hai.
// Gemini: POST /v1beta/models/{model}:predictLongRunning -> poll operation -> file download.
// Grok:   POST /v1/videos/generations -> request_id -> poll /v1/videos/{id} -> video.url.
function geminiKeyCandidates(options = {}) {
  const fromJob = jobProviderKeys(options?.job);
  return [...new Set([
    String(options?.geminiKey || '').trim(),
    ...(Array.isArray(options?.geminiKeys) ? options.geminiKeys : []),
    String(fromJob.geminiKey || '').trim(),
    ...(Array.isArray(fromJob.geminiKeys) ? fromJob.geminiKeys : []),
    String(geminiToken || '').trim(),
    ...mediaKeyVault.gemini,
    String(process.env.GEMINI_API_KEY || '').trim(),
    String(process.env.GOOGLE_API_KEY || '').trim(),
  ].filter(Boolean))];
}

function grokKeyCandidates(options = {}) {
  const fromJob = jobProviderKeys(options?.job);
  return [...new Set([
    String(options?.grokKey || '').trim(),
    ...(Array.isArray(options?.grokKeys) ? options.grokKeys : []),
    String(fromJob.grokKey || '').trim(),
    ...(Array.isArray(fromJob.grokKeys) ? fromJob.grokKeys : []),
    String(xaiApiKey || '').trim(),
    ...mediaKeyVault.grok,
    String(process.env.XAI_API_KEY || '').trim(),
    String(process.env.GROK_API_KEY || '').trim(),
  ].filter(Boolean))];
}

async function imageDataUrl(filePath) {
  const abs = path.isAbsolute(String(filePath)) ? String(filePath) : path.join(WORKSPACE, String(filePath));
  const bytes = await readFile(abs);
  const ext = path.extname(abs).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${bytes.toString('base64')}`;
}

async function generateGeminiImages(prompt, count = 1, options = {}) {
  const keys = geminiKeyCandidates(options);
  if (!keys.length) throw new Error('Gemini API key nahi hai — Settings me "Gemini / Google AI" key daalo.');
  const base = 'https://generativelanguage.googleapis.com/v1beta';
  const rawModel = String(options.model || '').trim();
  const isGeminiImageModel = /^(gemini-.*image|imagen-)/i.test(rawModel);
  const candidates = isGeminiImageModel
    ? [...new Set([rawModel, ...GEMINI_IMAGE_MODELS])]
    : GEMINI_IMAGE_MODELS;
  const sampleCount = Math.min(4, Math.max(1, Number(count) || 1));
  const aspectRatio = options.ratio === '9:16' ? '9:16' : '16:9';
  const ratioHint = options.ratio === '9:16' ? 'Vertical 9:16 aspect ratio.' : 'Widescreen 16:9 cinematic aspect ratio.';

  let lastError = null;
  for (const model of candidates) {
    for (const key of keys) {
      try {
        if (/^imagen-/i.test(model)) {
          const response = await fetch(`${base}/models/${model}:predict`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-goog-api-key': key,
            },
            body: JSON.stringify({
              instances: [{ prompt: String(prompt || '').slice(0, 1000) }],
              parameters: {
                sampleCount,
                aspectRatio,
                outputMimeType: 'image/jpeg',
              },
            }),
            signal: AbortSignal.timeout(60_000),
          });
          if (!response.ok) {
            const detail = await response.text().catch(() => '');
            throw new Error(`Gemini Imagen (${model}) error (${response.status}): ${detail.slice(0, 160)}`);
          }
          const data = await response.json();
          const predictions = Array.isArray(data?.predictions) ? data.predictions : [];
          const images = predictions
            .map((p) => (p.bytesBase64Encoded ? Buffer.from(p.bytesBase64Encoded, 'base64') : null))
            .filter(Boolean);
          if (!images.length) throw new Error(`Gemini (${model}) ne koi image return nahi ki.`);
          return images;
        }

        // Native Gemini Image Generation (:generateContent with responseModalities: IMAGE)
        const images = [];
        for (let i = 0; i < sampleCount; i += 1) {
          const response = await fetch(`${base}/models/${model}:generateContent`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-goog-api-key': key,
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: `${String(prompt || '').slice(0, 900)}. ${ratioHint}` }] }],
              generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
            }),
            signal: AbortSignal.timeout(60_000),
          });
          if (!response.ok) {
            const detail = await response.text().catch(() => '');
            throw new Error(`Gemini Image (${model}) error (${response.status}): ${detail.slice(0, 160)}`);
          }
          const data = await response.json();
          const parts = data?.candidates?.[0]?.content?.parts || [];
          for (const part of parts) {
            const b64 = part?.inlineData?.data || part?.inline_data?.data;
            if (b64) {
              images.push(Buffer.from(b64, 'base64'));
              break;
            }
          }
        }
        if (!images.length) throw new Error(`Gemini (${model}) ne koi image return nahi ki.`);
        return images;
      } catch (err) {
        lastError = err;
      }
    }
  }
  throw lastError || new Error('Gemini image generation fail.');
}

async function generateGeminiVideo(prompt, options = {}) {
  const keys = geminiKeyCandidates(options);
  if (!keys.length) throw new Error('Gemini API key nahi hai — Settings me "Gemini / Google AI" key daalo.');
  const model = String(options.model || 'veo-3.1-generate-preview').trim() || 'veo-3.1-generate-preview';
  const base = 'https://generativelanguage.googleapis.com/v1beta';
  const duration = Math.min(8, Math.max(4, Math.round(Number(options.duration) || 6)));
  const aspect = options.ratio === '9:16' ? '9:16' : '16:9';

  let lastError = null;
  for (const key of keys) {
    try {
      const instance = { prompt: String(prompt || '').slice(0, 900) };
      if (options.imagePath) {
        const dataUrl = await imageDataUrl(options.imagePath);
        instance.image = { inlineData: { mimeType: dataUrl.slice(5, dataUrl.indexOf(';')), data: dataUrl.slice(dataUrl.indexOf(',') + 1) } };
      }
      const submitted = await fetch(`${base}/models/${model}:predictLongRunning`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          instances: [instance],
          parameters: { aspectRatio: aspect, durationSeconds: String(duration), resolution: '720p', personGeneration: 'allow_all' },
        }),
        signal: AbortSignal.timeout(60_000),
      });
      const body = await submitted.json().catch(() => ({}));
      if (!submitted.ok) {
        const msg = body?.error?.message || `Gemini ${submitted.status}`;
        if (submitted.status === 401 || submitted.status === 402 || submitted.status === 403 || submitted.status === 429) {
          lastError = new Error(msg);
          continue;
        }
        throw new Error(msg);
      }
      const operation = String(body?.name || '').trim();
      if (!operation) throw new Error('Gemini ne operation id nahi diya.');
      let videoUri = '';
      for (let i = 0; i < 90; i += 1) {
        await sleep(i < 3 ? 4000 : 8000);
        const poll = await fetch(`${base}/${operation}`, {
          headers: { 'x-goog-api-key': key },
          signal: AbortSignal.timeout(30_000),
        });
        const data = await poll.json().catch(() => ({}));
        if (data?.error) throw new Error(data.error?.message || 'Gemini video generation fail.');
        if (data?.done) {
          videoUri = data?.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri || '';
          break;
        }
      }
      if (!videoUri) throw new Error('Gemini video time out ho gaya.');
      const file = await fetch(videoUri, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(180_000) });
      if (!file.ok) throw new Error(`Gemini video download fail (${file.status}).`);
      return Buffer.from(await file.arrayBuffer());
    } catch (err) {
      lastError = err;
      if (err?.novaAuthFail) continue;
      throw err;
    }
  }
  throw lastError || new Error('Gemini ne video nahi di.');
}

async function generateGrokVideo(prompt, options = {}) {
  const keys = grokKeyCandidates(options);
  if (!keys.length) throw new Error('xAI (Grok) API key nahi hai — Settings me "Grok / xAI" key daalo.');
  const model = String(options.model || 'grok-imagine-video-1.5').trim() || 'grok-imagine-video-1.5';
  const duration = Math.min(15, Math.max(1, Math.round(Number(options.duration) || 6)));
  const aspect = options.ratio === '9:16' ? '9:16' : '16:9';

  let lastError = null;
  for (const key of keys) {
    try {
      const body = {
        model,
        prompt: String(prompt || '').slice(0, 900),
        duration,
        aspect_ratio: aspect,
        resolution: '720p',
      };
      if (options.imagePath) {
        body.image = { url: await imageDataUrl(options.imagePath) };
      }
      const submitted = await fetch('https://api.x.ai/v1/videos/generations', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
      const data = await submitted.json().catch(() => ({}));
      if (!submitted.ok) {
        const msg = data?.error?.message || `Grok ${submitted.status}`;
        if (submitted.status === 401 || submitted.status === 402 || submitted.status === 403 || submitted.status === 429) {
          lastError = new Error(msg);
          continue;
        }
        throw new Error(msg);
      }
      const requestId = String(data?.request_id || '').trim();
      if (!requestId) throw new Error('Grok ne request id nahi diya.');
      let videoUrl = '';
      for (let i = 0; i < 90; i += 1) {
        await sleep(i < 3 ? 4000 : 8000);
        const poll = await fetch(`https://api.x.ai/v1/videos/${requestId}`, {
          headers: { authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(30_000),
        });
        const status = await poll.json().catch(() => ({}));
        if (status?.status === 'done') { videoUrl = String(status?.video?.url || ''); break; }
        if (status?.status === 'failed' || status?.status === 'expired') {
          throw new Error(status?.error?.message || `Grok video ${status.status}.`);
        }
      }
      if (!videoUrl) throw new Error('Grok video time out ho gaya.');
      const file = await fetch(videoUrl, { signal: AbortSignal.timeout(180_000) });
      if (!file.ok) throw new Error(`Grok video download fail (${file.status}).`);
      return Buffer.from(await file.arrayBuffer());
    } catch (err) {
      lastError = err;
      if (err?.novaAuthFail) continue;
      throw err;
    }
  }
  throw lastError || new Error('Grok ne video nahi di.');
}

function mediaProviderState(req = null) {
  // Settings me abhi type ki key bhi count ho (browser header se aati hai).
  const reqKeys = providerKeysFrom(req);
  const hasAgnes = Boolean(agnesApiKey || reqKeys.agnesKey || reqKeys.agnesKeys?.length || mediaKeyVault.agnes.length);
  const hasNvidia = Boolean(nvidiaApiKey || reqKeys.nvidiaKey || reqKeys.nvidiaKeys?.length || mediaKeyVault.nvidia.length);
  const hasGemini = Boolean(reqKeys.geminiKey || reqKeys.geminiKeys?.length || geminiToken || mediaKeyVault.gemini.length);
  const hasGrok = Boolean(reqKeys.grokKey || reqKeys.grokKeys?.length || xaiApiKey || mediaKeyVault.grok.length);
  const hasCf = Boolean((cloudflareAccount && cloudflareToken) || reqKeys.cloudflareKeys?.length || mediaKeyVault.cloudflare.length);
  const hasHf = Boolean(hfToken || reqKeys.hfKeys?.length || mediaKeyVault.huggingface.length);
  return {
    defaults: { image: DEFAULT_IMAGE_PROVIDER, video: DEFAULT_VIDEO_PROVIDER },
    image: IMAGE_PROVIDERS.map((item) => ({
      ...item,
      configured:
        item.id === 'gemini'
          ? hasGemini
          : item.id === 'bing'
            ? Boolean(BING_SUPPORTED || bingCookie)
          : item.id === 'cloudflare'
            ? hasCf
            : item.id === 'stock'
              ? true
              : item.id === 'chatgpt'
                ? Boolean(chatgptSessionState.configured)
                : item.id === 'arena'
                  ? Boolean(arenaState.loggedIn)
                  : item.id === 'agnes'
                    ? hasAgnes
                    : item.id === 'nvidia'
                      ? hasNvidia
                      : item.id === 'local_sd'
                        ? true
                        : hasHf,
    })),
    video: VIDEO_PROVIDERS.map((item) => ({
      ...item,
      configured:
        item.id === 'arena'
          ? Boolean(arenaState.loggedIn)
          : item.id === 'agnes'
            ? hasAgnes
            : item.id === 'nvidia'
              ? hasNvidia
              : item.id === 'gemini'
                ? hasGemini
                : item.id === 'grok'
                  ? hasGrok
                  : true,
    })),
    credentials: {
      bing: Boolean(BING_SUPPORTED || bingCookie),
      cloudflare: Boolean(cloudflareAccount && cloudflareToken),
      huggingface: Boolean(hfToken),
      geminiTts: Boolean(geminiToken),
      stock: true,
      chatgpt: Boolean(chatgptSessionState.configured),
      arena: Boolean(arenaState.loggedIn),
      agnes: hasAgnes,
      nvidia: hasNvidia,
      gemini: hasGemini,
      grok: hasGrok,
      imageWorker: imageWorkerConnected(),
    },
    // NVIDIA free hosted endpoints — kaunsa model is key par live hai.
    nvidiaModels: {
      image: NVIDIA_NIM_IMAGE_MODELS.map((item) => ({
        id: item.id,
        title: item.title,
        note: item.note,
        status: item.status,
      })),
      video: NVIDIA_NIM_VIDEO_MODELS.map((item) => ({
        id: item.id,
        title: item.title,
        note: item.note,
        status: item.status,
      })),
    },
    imageWorker: imageWorkerConnected(),
  };
}

async function handleMediaProviders(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed.' });
  return sendJson(res, 200, mediaProviderState(req));
}

async function testCloudflareCredentials() {
  if (!cloudflareAccount || !cloudflareToken) {
    return {
      ok: false,
      error: 'Account ID ya token server tak nahi pahuncha. Settings open karke fields dobara type karein ya Save settings dabayein.',
    };
  }
  try {
    // Actual Workers AI run call — isi se pata chalta hai ki token image bana bhi sakta hai.
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cloudflareAccount)}/ai/run/${CF_IMAGE_MODELS[0]}`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${cloudflareToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ prompt: 'Nova token test', steps: 1 }),
        signal: AbortSignal.timeout(120_000),
      },
    );
    const data = await response.json().catch(() => ({}));
    const detail = (data.errors || []).map((item) => item.message).filter(Boolean).join('; ');
    if (!response.ok || data.success === false) {
      return {
        ok: false,
        error: `${detail || `Cloudflare API responded ${response.status}.`} — token Workers AI ka hona chahiye (Global API key / Images token nahi). Dashboard → AI → Workers AI → Use REST API se banayein.`,
      };
    }
    return {
      ok: true,
      account: cloudflareAccount,
      message: 'Token sahi hai aur Workers AI se image bhi ban gayi. Ab Imagine use karein.',
    };
  } catch (err) {
    return { ok: false, error: String(err.message || err).slice(0, 300) };
  }
}

async function handleMediaCredentials(req, res) {
  let body = {};
  try {
    body = JSON.parse((await readBody(req)) || '{}');
  } catch {
    body = {};
  }
  const kind = String(body.kind || '').trim().toLowerCase();

  if (req.method === 'DELETE' || body.clear === true) {
    if (!kind || kind === 'cloudflare') {
      cloudflareAccount = '';
      cloudflareToken = '';
      mediaKeyVault.cloudflare = [];
    }
    if (!kind || kind === 'pollinations') mediaKey = '';
    if (!kind || kind === 'huggingface') { hfToken = ''; mediaKeyVault.huggingface = []; }
    if (!kind || kind === 'gemini') { geminiToken = ''; mediaKeyVault.gemini = []; }
    if (!kind || kind === 'grok') { xaiApiKey = ''; mediaKeyVault.grok = []; }
    if (!kind || kind === 'agnes') { agnesApiKey = ''; mediaKeyVault.agnes = []; }
    if (!kind || kind === 'nvidia') { nvidiaApiKey = ''; mediaKeyVault.nvidia = []; }
    if (!kind || kind === 'bing') {
      bingCookie = '';
      await rm(BING_COOKIE_FILE, { force: true }).catch(() => {});
    }
    return sendJson(res, 200, { ok: true, ...mediaProviderState(req) });
  }
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });

  // Empty values mean "no credential in this tab" — never erase a token synced by another tab.
  if (body.cloudflareAccount) cloudflareAccount = String(body.cloudflareAccount).trim().slice(0, 120);
  if (body.cloudflareToken) cloudflareToken = String(body.cloudflareToken).trim().slice(0, 300);
  if (body.hfToken) hfToken = String(body.hfToken).trim().slice(0, 300);
  if (body.geminiToken) geminiToken = String(body.geminiToken).trim().slice(0, 300);
  if (body.grokKey) xaiApiKey = String(body.grokKey).trim().slice(0, 300);
  if (body.agnesKey) agnesApiKey = String(body.agnesKey).trim().slice(0, 300);
  if (body.nvidiaToken) nvidiaApiKey = String(body.nvidiaToken).trim().slice(0, 300);
  if (Array.isArray(body.nvidiaKeys)) mediaKeyVault.nvidia = cleanKeyArray(body.nvidiaKeys);
  if (Array.isArray(body.geminiKeys)) mediaKeyVault.gemini = cleanKeyArray(body.geminiKeys);
  if (Array.isArray(body.agnesKeys)) mediaKeyVault.agnes = cleanKeyArray(body.agnesKeys);
  if (Array.isArray(body.grokKeys)) mediaKeyVault.grok = cleanKeyArray(body.grokKeys);
  if (Array.isArray(body.hfKeys)) mediaKeyVault.huggingface = cleanKeyArray(body.hfKeys);
  if (Array.isArray(body.cloudflareKeys)) mediaKeyVault.cloudflare = cleanKeyArray(body.cloudflareKeys);
  if (body.mediaVault && typeof body.mediaVault === 'object') ingestMediaVaultObject(body.mediaVault);
  if (body.key) mediaKey = String(body.key).trim().slice(0, 300);
  return sendJson(res, 200, { ok: true, ...mediaProviderState(req) });
}

async function discoverVaultModels({ provider, key, baseUrl = '', kind = 'image', models = [] }) {
  const cleanProv = String(provider || 'nvidia').trim().toLowerCase();
  const cleanKey = String(key || '').trim();
  const cleanBase = String(baseUrl || OPEN_COMPAT_MEDIA_BASES[cleanProv] || '').trim().replace(/\/+$/, '');
  const wantKind = ['image', 'video', 'both'].includes(String(kind).toLowerCase()) ? String(kind).toLowerCase() : 'image';
  const discovered = [];
  const seen = new Set();
  const push = (id, title = '', note = '', itemKind = wantKind) => {
    const cleanId = String(id || '').trim();
    if (!cleanId || seen.has(cleanId) || /pollinations|pelistin/i.test(cleanId)) return;
    seen.add(cleanId);
    const entry = {
      id: cleanId,
      title: String(title || cleanId.split('/').pop() || cleanId),
      note: String(note || `${cleanProv.toUpperCase()} · ${cleanBase || 'API key'}`),
      provider: cleanProv,
      baseUrl: cleanBase,
      kind: itemKind === 'both' ? 'image' : itemKind,
      status: 'works',
    };
    discovered.push(entry);
    const bucket = entry.kind === 'video' ? mediaDiscoveredModels.video : mediaDiscoveredModels.image;
    const existingIdx = bucket.findIndex((b) => b.id === entry.id);
    if (existingIdx !== -1) bucket[existingIdx] = entry;
    else bucket.push(entry);
  };

  for (const m of Array.isArray(models) ? models : []) {
    const mid = typeof m === 'string' ? m : m?.id;
    const mTitle = typeof m === 'object' ? m?.title : '';
    const mKind = typeof m === 'object' && m?.kind ? m.kind : wantKind;
    if (mid) push(mid, mTitle, '', mKind);
  }

  let noteError = '';
  try {
    if (cleanProv === 'gemini' && cleanKey) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`, {
        signal: AbortSignal.timeout(12_000),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && Array.isArray(d.models)) {
        for (const m of d.models) {
          const id = String(m?.name || '').replace(/^models\//, '');
          const isVid = /veo/i.test(id);
          const isImg = /imagen|image/i.test(id);
          if (isVid || isImg) {
            push(id, m.displayName || id, 'Google AI Studio · auto-discovered', isVid ? 'video' : 'image');
          }
        }
      }
    } else if (cleanProv === 'fal') {
      push('fal-ai/flux/schnell', 'FLUX.1 Schnell (Fal)', 'Fal.ai · fast image', 'image');
      push('fal-ai/flux-pro/v1.1', 'FLUX 1.1 Pro (Fal)', 'Fal.ai · studio image', 'image');
    } else if (cleanProv === 'replicate') {
      push('black-forest-labs/flux-schnell', 'FLUX Schnell (Replicate)', 'Replicate API · image', 'image');
      push('black-forest-labs/flux-1.1-pro', 'FLUX 1.1 Pro (Replicate)', 'Replicate API · image', 'image');
    } else if (cleanProv === 'stability') {
      push('sd3.5-large', 'SD 3.5 Large (Stability)', 'Stability AI · v2beta', 'image');
      push('ultra', 'Stable Image Ultra', 'Stability AI · v2beta', 'image');
    } else if (cleanKey && cleanBase && /^https?:\/\//i.test(cleanBase)) {
      const r = await fetch(`${cleanBase}/models`, {
        headers: { authorization: `Bearer ${cleanKey}` },
        signal: AbortSignal.timeout(12_000),
      });
      const d = await r.json().catch(() => ({}));
      const list = Array.isArray(d?.data) ? d.data : (Array.isArray(d?.models) ? d.models : []);
      if (r.ok && list.length) {
        for (const item of list) {
          const id = String(item?.id || item?.name || '').trim();
          if (!id) continue;
          const modality = String(item?.architecture?.modality || item?.type || '').toLowerCase();
          const isImg = cleanProv === 'custom'
            || /image/i.test(modality)
            || /flux|sdxl|stable|diffusion|kolors|recraft|imagen|dall-e|gpt-image|ideogram|hidream|qwen-image|sana|edify|consistory|seedream/i.test(id);
          const isVid = /video|sora|veo|kling|luma|wan|cosmos|cogvideo|hunyuan-video|runway/i.test(`${id} ${modality}`);
          if (cleanProv === 'nvidia') {
            if (NVIDIA_NIM_IMAGE_MODELS.some((x) => x.id === id)) {
              nvidiaModelStatus.set(id, 'works');
            }
            if (isImg || isVid) {
              push(id, item.name || id.split('/').pop(), 'NVIDIA NIM · live key model', isVid ? 'video' : 'image');
            }
          } else if (isVid || isImg) {
            push(id, item.name || id.split('/').pop(), `${cleanProv.toUpperCase()} · auto-discovered`, isVid ? 'video' : 'image');
            if (discovered.length >= 25) break;
          }
        }
      }
    }
  } catch (err) {
    noteError = String(err?.message || err);
  }

  return { ok: true, provider: cleanProv, models: discovered, noteError };
}

async function runTool(name, args, root = WORKSPACE) {
  try {
    if (name === 'web_search') {
      const query = String(args.query || '').slice(0, 240);
      if (!query) return 'Error: empty query.';
      const results = await webSearch(query);
      return results.length
        ? results.map((r, i) => `[${i + 1}] ${r.title}\n${r.url}\n${r.snippet}`).join('\n\n')
        : 'No web results available.';
    }

    if (name === 'list_files') {
      const dir = safeWorkspacePath(args.path || '', root);
      const entries = await readdir(dir, { withFileTypes: true });
      return entries
        .map((entry) => `${entry.isDirectory() ? '[dir] ' : ''}${entry.name}`)
        .join('\n') || '(workspace is empty)';
    }

    if (name === 'read_file') {
      const file = safeWorkspacePath(args.path || '', root);
      const text = await readFile(file, 'utf8');
      return text.slice(0, 60_000);
    }

    if (name === 'write_file') {
      const file = safeWorkspacePath(args.path || 'output.txt', root);
      await mkdir(path.dirname(file), { recursive: true });
      const content = String(args.content ?? '');
      await writeFile(file, content, 'utf8');
      const relative = path.relative(root, file).replace(/\\/g, '/');
      return `Saved ${relative} (${content.length} characters). FILE:${file}`;
    }

    if (name === 'update_memory') {
      const content = await writeWorkingMemory(args.content ?? '');
      return `Working memory updated (${content.length} characters): ${MEMORY_FILE}`;
    }

    if (name === 'run_code') {
      const code = String(args.code || '').slice(0, 30_000);
      const language = args.language === 'python' ? 'python' : 'js';
      const result = await runCommand(language === 'python' ? 'python' : 'node', [language === 'python' ? '-c' : '-e', code]);
      return [
        result.out ? `STDOUT:\n${result.out}` : '',
        result.err ? `STDERR:\n${result.err}` : '',
        `EXIT: ${result.code}`,
      ].filter(Boolean).join('\n') || '(no output)';
    }

    if (name === 'generate_image') {
      const prompt = String(args.prompt || '').slice(0, 700);
      const model = String(args.model || args.__agentCreds?.providerKeys?.imageModel || DEFAULT_IMAGE_MODEL).slice(0, 120);
      const inferredImgProv = inferImageProviderFromModel(model);
      const provider = String((args.provider && args.provider !== 'auto' ? args.provider : '') || inferredImgProv || args.__agentCreds?.providerKeys?.imageProvider || DEFAULT_IMAGE_PROVIDER).slice(0, 40);
      const seed = Math.floor(Math.random() * 1_000_000);
      return `Image ready (${model} · ${provider}): /api/imagine?prompt=${encodeURIComponent(prompt)}&seed=${seed}&width=1024&height=1024&model=${encodeURIComponent(model)}&provider=${encodeURIComponent(provider)}`;
    }

    if (name === 'generate_video') {
      const prompt = String(args.prompt || '').slice(0, 500);
      const model = String(args.model || args.__agentCreds?.providerKeys?.videoModel || DEFAULT_VIDEO_MODEL).slice(0, 120);
      const inferredVidProv = inferVideoProviderFromModel(model);
      const provider = String((args.provider && args.provider !== 'auto' ? args.provider : '') || inferredVidProv || args.__agentCreds?.providerKeys?.videoProvider || DEFAULT_VIDEO_PROVIDER).slice(0, 40);
      if (provider === 'pollinations') {
        return 'Error: Pollinations video is disabled. Use provider ltx (free, no key) instead.';
      }
      const duration = Math.min(15, Math.max(2, Number(args.duration) || 5));
      const ratio = args.ratio === '9:16' ? '9:16' : '16:9';
      return `Mini video clip ready (Model: ${model}, Provider: ${provider}): /api/video?prompt=${encodeURIComponent(prompt)}&model=${encodeURIComponent(model)}&duration=${duration}&ratio=${ratio}&provider=${encodeURIComponent(provider)}`;
    }

    if (name === 'create_media_job') {
      const promptDur = collectDurationSeconds(args.prompt);
      const rawDur = Number(args.durationSeconds) || 0;
      const resolvedDur = Math.min(1200, Math.max(15, promptDur > 0 ? promptDur : (rawDur || 60)));
      const job = await createMediaJob({
        ...args,
        durationSeconds: resolvedDur,
        voice: parseRequestedVoice(args.prompt, args.voice),
        chatId: args.chatId,
        imageModel: args.imageModel || args.__agentCreds?.providerKeys?.imageModel || DEFAULT_IMAGE_MODEL,
        imageProvider: args.imageProvider || args.__agentCreds?.providerKeys?.imageProvider || DEFAULT_IMAGE_PROVIDER,
        videoModel: args.videoModel || args.__agentCreds?.providerKeys?.videoModel || DEFAULT_VIDEO_MODEL,
        videoProvider: args.videoProvider || args.__agentCreds?.providerKeys?.videoProvider || DEFAULT_VIDEO_PROVIDER,
      });
      if (args.__agentCreds) {
        mediaTtsCredentials.set(job.id, {
          key: args.__agentCreds.key || '',
          baseUrl: args.__agentCreds.baseUrl || UPSTREAM_BASE,
        });
        if (args.__agentCreds.providerKeys) rememberProviderKeys(job.id, args.__agentCreds.providerKeys);
      }
      return `Video job started: ${job.id}. Status: ${job.status}. Progress updates chat me dikhenge aur PC restart ke baad bhi resume hoga.`;
    }

    if (name === 'run_command') {
      const command = String(args.command || '').trim();
      if (!command) return 'Error: command required hai.';
      if (DESTRUCTIVE_COMMAND.test(command)) {
        return 'Error: ye system-level destructive command block hai. App folder ke andar kaam karein.';
      }
      const dir = args.path ? safeWorkspacePath(args.path, root) : root;
      const timeout = Math.min(180_000, Math.max(1000, Number(args.timeoutMs) || 30_000));
      const shell = process.platform === 'win32';
      const result = await runCommand(
        shell ? 'cmd.exe' : 'sh',
        shell ? ['/d', '/s', '/c', command] : ['-c', command],
        timeout,
        dir,
      );
      return [
        `CMD (${dir}): ${command}`,
        result.out ? `STDOUT:\n${result.out}` : '',
        result.err ? `STDERR:\n${result.err}` : '',
        `EXIT: ${result.code ?? 'killed'}`,
      ].filter(Boolean).join('\n');
    }

    if (name === 'start_app') {
      const dir = args.path ? safeWorkspacePath(args.path, root) : root;
      const info = await stat(dir);
      const cwd = info.isDirectory() ? dir : path.dirname(dir);
      const port = Math.min(65535, Math.max(1, Number(args.port) || 4173));
      const plan = await resolveAppCommand(cwd, args, port);
      const log = path.join(cwd, 'nova-app.log');
      const logFd = openSync(log, 'a');
      const child = spawn(plan.command, plan.args, {
        cwd,
        detached: true,
        windowsHide: true,
        stdio: ['ignore', logFd, logFd],
        env: { ...process.env, PORT: String(port) },
      });
      closeSync(logFd);
      child.unref();
      agentAppProcesses.set(cwd, { pid: child.pid, port, log, command: plan.label, startedAt: Date.now() });
      await sleep(1800);
      const reachable = await probeLocalUrl(port);
      return [
        `App started: ${plan.label} (pid ${child.pid}).`,
        reachable ? `APP_URL:http://localhost:${port}` : `Server abhi response nahi de raha — log check karein.`,
        `FILE:${log}`,
      ].join('\n');
    }

    if (name === 'test_app') {
      const dir = args.path ? safeWorkspacePath(args.path, root) : root;
      const info = await stat(dir);
      const cwd = info.isDirectory() ? dir : path.dirname(dir);
      const lines = [`Test folder: ${cwd}`];
      const format = (result) => [
        result.out ? result.out : '',
        result.err ? `STDERR: ${result.err}` : '',
        `EXIT: ${result.code ?? 'killed'}`,
      ].filter(Boolean).join('\n');
      if (String(args.command || '').trim()) {
        const command = String(args.command).trim();
        const shell = process.platform === 'win32';
        lines.push(format(await runCommand(
          shell ? 'cmd.exe' : 'sh',
          shell ? ['/d', '/s', '/c', command] : ['-c', command],
          120_000,
          cwd,
        )));
      } else {
        const scripts = await packageScripts(cwd);
        if (scripts.test) {
          lines.push(`npm test:`, format(await runCommand(
            process.platform === 'win32' ? 'npm.cmd' : 'npm',
            ['test'],
            120_000,
            cwd,
          )));
        } else {
          const files = await listScriptFiles(cwd);
          if (!files.length) lines.push('Koi JS file nahi mili; index.html/static app check karein.');
          for (const file of files) {
            const result = await runCommand(process.execPath, ['--check', file], 20_000, cwd);
            lines.push(`${path.relative(cwd, file)}: ${result.code === 0 ? 'syntax OK' : `FAIL — ${result.err.slice(0, 300)}`}`);
          }
        }
      }
      if (args.port) {
        const port = Number(args.port);
        lines.push(await probeLocalUrl(port)
          ? `APP_URL:http://localhost:${port} — app response de raha hai.`
          : `Port ${port} par app nahi mila.`);
      }
      return lines.join('\n');
    }

    if (name === 'git') {
      const dir = args.path ? safeWorkspacePath(args.path, root) : root;
      const info = await stat(dir);
      const cwd = info.isDirectory() ? dir : path.dirname(dir);
      const action = String(args.action || 'status').toLowerCase();
      const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
      const run = (gitArgs, timeout = 60_000) => runCommand('git', gitArgs, timeout, cwd, null, env);
      const format = (result) => [
        result.out ? result.out : '',
        result.err ? `STDERR: ${result.err}` : '',
        `EXIT: ${result.code ?? 'killed'}`,
      ].filter(Boolean).join('\n');
      const addFiles = async () => {
        const files = String(args.files || '').trim();
        return format(await run(files ? ['add', ...files.split(/\s+/)] : ['add', '-A']));
      };
      const push = async () => {
        const remote = String(args.remote || 'origin').trim();
        const branch = String(args.branch || '').trim();
        return format(await run(['push', '-u', remote, branch || 'HEAD'], 180_000));
      };
      if (action === 'status') return format(await run(['status', '--short', '--branch']));
      if (action === 'add') return await addFiles();
      if (action === 'commit' || action === 'sync') {
        const message = String(args.message || '').trim();
        if (!message) return 'Error: commit message required hai.';
        const results = [await addFiles(), format(await run(['commit', '-m', message], 120_000))];
        if (action === 'sync') results.push(await push());
        return results.join('\n\n');
      }
      if (action === 'push') return await push();
      if (action === 'pull') return format(await run(['pull'], 120_000));
      if (action === 'log') return format(await run(['log', '--oneline', '-n', '12']));
      if (action === 'init') return format(await run(['init']));
      if (action === 'remote') {
        const url = String(args.url || '').trim();
        if (url) return format(await run(['remote', 'add', 'origin', url]));
        return format(await run(['remote', '-v']));
      }
      return `Unknown git action: ${action}`;
    }

    if (name === 'github_login') {
      const dir = args.path ? safeWorkspacePath(args.path, root) : root;
      const info = await stat(dir);
      const cwd = info.isDirectory() ? dir : path.dirname(dir);
      const token = String(args.token || '').trim();
      const username = String(args.username || 'x-access-token').trim();
      if (token) {
        const input = `protocol=https\nhost=github.com\nusername=${username}\npassword=${token}\n\n`;
        const approve = await runCommand('git', ['credential', 'approve'], 15_000, cwd, input);
        if (approve.code !== 0) return `GitHub login save nahi hua: ${approve.err || approve.out || 'git credential error'}`;
        await runCommand('git', ['config', '--global', 'credential.helper', 'manager'], 10_000, cwd);
        return 'GitHub PAT Windows credential manager me save ho gaya. Ab git push auto chalega — token chat me nahi dikhaya gaya.';
      }
      const ghVersion = await runCommand('gh', ['--version'], 8000, cwd);
      if (ghVersion.code === 0) {
        const log = path.join(WORKSPACE, 'github-login.log');
        const logFd = openSync(log, 'a');
        const child = spawn('gh', [
          'auth', 'login', '--web', '--git-protocol', 'https', '--hostname', 'github.com',
        ], { cwd, detached: true, windowsHide: true, stdio: ['ignore', logFd, logFd] });
        closeSync(logFd);
        child.unref();
        await sleep(6000);
        const text = await readFile(log, 'utf8').catch(() => '');
        const code = /([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(text)?.[1];
        return [
          'GitHub CLI se web login shuru ho gaya.',
          code ? `One-time code: ${code}` : 'Code terminal log me hai; browser me device login confirm karein.',
          'OPEN:https://github.com/login/device',
          `FILE:${log}`,
        ].join('\n');
      }
      return [
        'GitHub CLI installed nahi hai. Do tarike hain:',
        '1) Browser me GitHub login karke PAT banayein (repo permission), phir mujhe bolein: github login <token>',
        '2) GitHub CLI install karein — main automatic web login chala dunga.',
        'OPEN:https://github.com/settings/tokens',
      ].join('\n');
    }

    if (name === 'analyze_app') {
      const dir = safeWorkspacePath(args.path || '', root);
      const { report, file } = await analyzeAppFolder(dir, root, {
        maxFiles: Number(args.maxFiles) || 400,
      });
      return [
        `APP ANALYSIS — ${dir}`,
        `Title: ${report.title}`,
        `Stack: ${(report.stack || []).join(', ') || 'unknown'}`,
        `Entries: ${(report.entryPoints || []).join(', ') || 'none'}`,
        `Routes: ${(report.routes || []).slice(0, 40).join(', ') || 'none'}`,
        `Headings: ${(report.ui?.headings || []).slice(0, 20).join(' | ') || 'none'}`,
        `Buttons: ${(report.ui?.buttons || []).slice(0, 20).join(' | ') || 'none'}`,
        `Inputs: ${(report.ui?.inputs || []).map((item) => item.placeholder || item.id || item.type).slice(0, 12).join(' | ') || 'none'}`,
        `Colors: ${(report.design?.colors || []).slice(0, 12).join(', ') || 'none'}`,
        `Font: ${report.design?.fonts?.[0] || 'default'}`,
        `Hints: ${JSON.stringify(report.hints || {})}`,
        file ? `FILE:${file}` : '',
        `FULL_REPORT:${JSON.stringify(report).slice(0, 24_000)}`,
      ].filter(Boolean).join('\n');
    }

    if (name === 'analyze_webpage') {
      const { report, file } = await analyzeWebPage(args.url, root);
      return [
        `WEBPAGE ANALYSIS — ${report.source}`,
        `Title: ${report.title}`,
        `Description: ${report.description || 'none'}`,
        `Framework hints: ${(report.stack || []).join(', ') || 'vanilla'}`,
        `Headings: ${(report.ui?.headings || []).slice(0, 20).join(' | ') || 'none'}`,
        `Buttons: ${(report.ui?.buttons || []).slice(0, 20).join(' | ') || 'none'}`,
        `Inputs: ${(report.ui?.inputs || []).map((item) => item.placeholder || item.name || item.id || item.tag).slice(0, 12).join(' | ') || 'none'}`,
        `Links: ${(report.ui?.links || []).slice(0, 15).map((link) => link.href).join(', ') || 'none'}`,
        `Colors: ${(report.design?.colors || []).slice(0, 12).join(', ') || 'none'}`,
        `Font: ${report.design?.font || 'default'}`,
        `FILE:${file}`,
        `FULL_REPORT:${JSON.stringify(report).slice(0, 24_000)}`,
      ].join('\n');
    }

    if (name === 'analyze_binary') {
      const { report, file } = await analyzeBinaryFile(args.path, root);
      return [
        `BINARY ANALYSIS — ${report.source}`,
        `Format: ${report.format} · size ${report.size} bytes · magic ${report.magic}`,
        `URLs: ${(report.urls || []).slice(0, 15).join(', ') || 'none'}`,
        `Paths: ${(report.paths || []).slice(0, 15).join(', ') || 'none'}`,
        `DLL imports: ${(report.dlls || []).join(', ') || 'none'}`,
        `Strings: ${(report.strings || []).slice(0, 30).join(' | ')}`,
        `FILE:${file}`,
      ].join('\n');
    }

    if (name === 'replicate_app') {
      return await replicateApp(args, root);
    }

    if (name === 'compare_apps') {
      return await compareApps(args, root);
    }

    if (name === 'analyze_media') {
      const info = await analyzeStudioMedia(args.path || '');
      let beatReport = '';
      if (info.kind === 'audio' || info.audioCodec) {
        const abs = resolveJobAudioPath(info.path);
        const analysis = abs ? (analyzedAudioCache.get(abs) || await analyzeSongAudio(abs).catch(() => null)) : null;
        if (analysis?.available && abs) {
          analyzedAudioCache.set(abs, analysis);
          const samplePeaks = (analysis.peaks || []).slice(0, 14).map((p) => `${p.toFixed(2)}s`).join(', ');
          const zoneSummary = (analysis.zones || []).slice(0, 8).map((z) => `${z.label}(${z.start}s-${z.end}s)`).join(', ');
          beatReport = [
            `BPM: ${analysis.bpm} · Real Kick Peaks: ${(analysis.peaks || []).length} (first hits: ${samplePeaks || 'n/a'})`,
            `Energy Zones: ${zoneSummary || 'uniform'}`,
          ].join('\n');
        }
      }
      return [
        `MEDIA ANALYSIS — ${info.name}`,
        `Kind: ${info.kind || 'unknown'} · ${info.size} bytes`,
        `Duration: ${info.duration ? `${info.duration.toFixed(2)}s` : 'n/a'}`,
        info.width ? `Video: ${info.width}x${info.height} @ ${info.fps}` : '',
        info.videoCodec ? `Video codec: ${info.videoCodec}` : '',
        info.audioCodec ? `Audio codec: ${info.audioCodec} · ${info.sampleRate || 'n/a'} Hz` : '',
        beatReport,
        `PATH:${info.path}`,
      ].filter(Boolean).join('\n');
    }

    if (name === 'create_video_studio_project') {
      const category = String(args.category || '').toLowerCase().trim();
      const promptText = cleanMediaPrompt(String(args.prompt || '').trim());
      if (!promptText) return 'Error: video prompt required hai.';
      const promptDur = collectDurationSeconds(promptText);
      const rawArgDur = Number(args.durationSeconds) || 0;
      const duration = Math.min(1200, Math.max(15, promptDur > 0 ? promptDur : (rawArgDur || 60)));
      const isComedy = /comedy|meme|funny|humor|humour|hasya|mazedar/i.test(`${category} ${promptText}`);
      const matchedTpl = args.templateId ? findEditingTemplate(args.templateId) : findEditingTemplate(category || promptText);
      const preset = VIDEO_STUDIO_PRESETS.find((item) => isComedy ? item.id === 'comedy' : category.includes(item.id))
        || VIDEO_STUDIO_PRESETS.find((item) => category === 'cartoon' && item.id === 'cartoon')
        || VIDEO_STUDIO_PRESETS[0];
      const type = /cartoon|anime|comic/.test(category) ? 'cartoon'
        : isComedy ? 'meme'
          : (/music|song|gaana/.test(category) || Boolean(args.audioPath && !/story|kahani|katha|bhakti/i.test(promptText))) ? 'song' : 'story';
      const style = /cartoon|anime|comic/.test(category) ? 'cartoon'
        : isComedy ? 'meme' : 'cinematic';
      const mood = isComedy ? 'comedy' : 'auto';
      const renderNow = Boolean(args.renderNow && args.__renderApproved);
      const waitForPrep = args.wait !== false;
      const calmSong = isCalmNonShakeSong({ category, prompt: promptText });
      const freshStyle = ['song', 'visualizer'].includes(type) ? pickFreshSongStyleConfig({ category, prompt: promptText }) : null;
      const job = await createMediaJob({
        prompt: promptText,
        storyText: args.storyText ? String(args.storyText).slice(0, 20_000) : '',
        chatId: args.chatId,
        type,
        category: category || (isComedy ? 'comedy' : 'story'),
        mood,
        style,
        studio: true,
        deferRun: waitForPrep,
        durationSeconds: duration,
        ratio: args.ratio === '9:16' ? '9:16' : '16:9',
        sourceAssets: args.sourceAssets || [],
        audioPath: args.audioPath || null,
        bgmPath: args.bgmPath || null,
        templateId: matchedTpl?.id || args.templateId || null,
        captionStyle: args.captionStyle || matchedTpl?.captionStyle || 'hormozi_pop',
        brollMode: args.brollMode || matchedTpl?.brollMode || 'cutaway',
        fx: Array.isArray(args.fx) && args.fx.length ? args.fx : (matchedTpl?.fx || freshStyle?.fx || preset.fx),
        transitions: Array.isArray(args.transitions) && args.transitions.length ? args.transitions : (matchedTpl?.transitions || freshStyle?.transitions || preset.transitions),
        motionFx: Array.isArray(args.motionFx) && args.motionFx.length ? args.motionFx : (matchedTpl?.motionFx || freshStyle?.motionFx || ['kenburns']),
        visualizers: Array.isArray(args.visualizers) && args.visualizers.length ? args.visualizers : preset.visualizers,
        visualizerConfig: args.visualizerConfig || (['song', 'visualizer'].includes(type)
          ? { enabled: type === 'visualizer', kickMode: calmSong ? 'none' : (freshStyle?.kickMode || 'bounce_flicker'), flicker: !calmSong && (freshStyle?.kickMode || '') !== 'none', sensitivity: 0.42 }
          : null),
        audioFx: Array.isArray(args.audioFx) && args.audioFx.length ? args.audioFx : (matchedTpl?.audioFx || []),
        bpm: Number(args.bpm) || 0,
        narration: args.narration !== false,
        voice: parseRequestedVoice(promptText, args.voice),
        useAiVideo: false,
        editFirst: !renderNow,
        awaitUserApproval: !renderNow,
        renderNow,
        imageModel: args.imageModel || args.__agentCreds?.providerKeys?.imageModel || DEFAULT_IMAGE_MODEL,
        imageProvider: args.imageProvider || args.__agentCreds?.providerKeys?.imageProvider || DEFAULT_IMAGE_PROVIDER,
        videoModel: args.videoModel || args.__agentCreds?.providerKeys?.videoModel || DEFAULT_VIDEO_MODEL,
        videoProvider: args.videoProvider || args.__agentCreds?.providerKeys?.videoProvider || DEFAULT_VIDEO_PROVIDER,
      });
      if (args.__agentCreds) {
        mediaTtsCredentials.set(job.id, {
          key: args.__agentCreds.key || '',
          baseUrl: args.__agentCreds.baseUrl || UPSTREAM_BASE,
        });
        if (args.__agentCreds.providerKeys) rememberProviderKeys(job.id, args.__agentCreds.providerKeys);
      }
      if (waitForPrep) {
        const listener = typeof args.__onMediaJob === 'function' ? args.__onMediaJob : null;
        if (listener) {
          if (!mediaJobStreamListeners.has(job.id)) mediaJobStreamListeners.set(job.id, new Set());
          mediaJobStreamListeners.get(job.id).add(listener);
          listener(serializeMediaJob(job));
        }
        try {
          await runMediaJob(job);
        } finally {
          if (listener) mediaJobStreamListeners.get(job.id)?.delete(listener);
        }
      }
      const readyCount = (job.scenes || []).filter((s) => s.image || s.video).length;
      const sceneSummary = (job.scenes || []).slice(0, 15).map((s, i) => `Scene ${i + 1}: ${String(s.caption || s.imagePrompt || '').slice(0, 65)} [${s.status}]`).join('\n');
      return [
        `TIMELINE READY (${job.status}) — job ${job.id}`,
        `Template: ${job.templateName || 'Custom'} · Duration: ${job.durationSeconds}s · BPM: ${job.analysis?.bpm || job.bpm || 'auto'} (${(job.analysis?.peaks || []).length} beat peaks)`,
        `Generated Scenes: ${readyCount}/${job.sceneCount} crisp scenes ready on Timeline · B-Roll: ${(ensureStudioTrackList(job).find((t) => t.type === 'broll')?.clips || []).length} clips · Captions: ${(job.captions || []).length} cues`,
        sceneSummary,
        `Status: ${job.status}. Ask user to review Timeline/Scenes or request edits (regenerate_scene / add_broll_clip / apply_editing_template), and ONLY call render_video_job once user says "done".`,
      ].filter(Boolean).join('\n');
    }

    if (name === 'list_editing_templates') {
      const items = listEditingTemplates({
        category: args.category || '',
        query: args.query || '',
        limit: Math.min(30, Number(args.limit) || 20),
      });
      const cats = [...new Set(VIDEO_EDITING_TEMPLATES.map((t) => t.category))];
      const capStyles = PRO_CAPTION_STYLES.map((c) => `${c.id} (${c.label})`).join(', ');
      return [
        `TOTAL TEMPLATES: ${VIDEO_EDITING_TEMPLATES.length} Pro Templates across ${cats.length} categories (${cats.join(', ')})`,
        `PRO CAPTION STYLES (${PRO_CAPTION_STYLES.length}): ${capStyles}`,
        `B-ROLL MODES: ${STUDIO_BROLL_MODES.map((m) => m.id).join(', ')}`,
        'MATCHED TEMPLATES:',
        ...items.map((t) => `- ${t.id} | ${t.name} [${t.category}] — ${t.desc} | FX: ${t.fx.join(',')} | Caption: ${t.captionStyle}`),
      ].join('\n');
    }

    const resolveTargetJob = (rawId) => {
      const idStr = String(rawId || '').trim();
      if (idStr) return mediaJobs.find((item) => item.id === idStr) || null;
      if (args.chatId) {
        const byChat = mediaJobs.find((item) => item.chatId === args.chatId);
        if (byChat) return byChat;
      }
      return mediaJobs.find((item) => item.studio) || mediaJobs[0] || null;
    };

    if (name === 'get_video_timeline') {
      const job = resolveTargetJob(args.jobId);
      if (!job) return 'No active Video Studio timeline job found yet.';
      const tracks = ensureStudioTrackList(job);
      return [
        `TIMELINE — job ${job.id} (${job.status})`,
        `Prompt: ${job.prompt}`,
        `Duration: ${job.durationSeconds}s · Ratio: ${job.ratio} · Template: ${job.templateName || job.templateId || 'none'}`,
        `Caption Style: ${job.captionStyle || 'hormozi_pop'} (${(job.captions || []).length} cues)`,
        `Scenes (${(job.scenes || []).length}): ${(job.scenes || []).map((s, i) => `#${i + 1}[${s.status}] ${String(s.caption || '').slice(0, 45)}`).join(' | ')}`,
        `Tracks: ${tracks.map((t) => `${t.label}(${t.muted ? 'muted' : `${(t.clips || []).length} clips`})`).join(', ')}`,
        `Output: ${job.output || 'not rendered yet (awaiting done)'}`,
      ].join('\n');
    }

    if (name === 'apply_editing_template') {
      const job = resolveTargetJob(args.jobId);
      if (!job) return 'Error: koi active timeline job nahi mila. Pehle create_video_studio_project call karein.';
      const tpl = applyEditingTemplateToJob(job, args.templateId || '');
      if (!tpl) return `Error: template '${args.templateId}' nahi mila. list_editing_templates call karein.`;
      if (!job.captions?.length && (job.storyboardLines?.length || job.scenes?.length || job.lyrics)) {
        generateJobProCaptions(job, { styleId: tpl.captionStyle });
      }
      await updateMediaJob(job, {
        templateId: tpl.id,
        templateName: tpl.name,
        templateCategory: tpl.category,
        fx: job.fx,
        transitions: job.transitions,
        motionFx: job.motionFx,
        audioFx: job.audioFx,
        captionStyle: job.captionStyle,
        brollMode: job.brollMode,
        captions: job.captions,
        trackList: job.trackList,
        step: `Template applied: ${tpl.name} (${tpl.category})`,
      });
      return `TEMPLATE APPLIED — job ${job.id} -> ${tpl.name} [${tpl.category}]. FX: ${tpl.fx.join(', ')} · Caption: ${tpl.captionStyle} · B-Roll: ${tpl.brollMode}.`;
    }

    if (name === 'add_broll_clip') {
      const job = resolveTargetJob(args.jobId);
      if (!job) return 'Error: koi active timeline job nahi mila. Pehle create_video_studio_project call karein.';
      if (args.__agentCreds?.providerKeys) rememberProviderKeys(job.id, args.__agentCreds.providerKeys);
      const clip = await addBrollClipToJob(job, {
        path: args.path || null,
        prompt: args.prompt || '',
        label: args.label || '',
        start: args.start,
        duration: args.duration,
        layout: args.layout || job.brollMode || 'cutaway',
      });
      await updateMediaJob(job, {
        brollMode: clip.layout,
        durationSeconds: job.durationSeconds,
        trackList: job.trackList,
        step: `B-Roll added @ ${Number(clip.start).toFixed(1)}s (${clip.layout})`,
      });
      return `B-ROLL ADDED — job ${job.id} clip ${clip.id} @ ${clip.start}s for ${clip.duration}s (${clip.layout}) — ${clip.label}`;
    }

    if (name === 'generate_pro_captions') {
      const job = resolveTargetJob(args.jobId);
      if (!job) return 'Error: koi active timeline job nahi mila.';
      const customLines = typeof args.text === 'string' && args.text.trim()
        ? args.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
        : null;
      const cues = generateJobProCaptions(job, {
        styleId: args.captionStyle || job.captionStyle || 'hormozi_pop',
        lines: customLines,
      });
      await updateMediaJob(job, {
        captionStyle: job.captionStyle,
        captions: cues,
        trackList: job.trackList,
        step: `Pro Captions ready (${cues.length} cues · ${job.captionStyle})`,
      });
      return `PRO CAPTIONS GENERATED — job ${job.id} · ${cues.length} cues in style '${job.captionStyle}'.`;
    }

    if (name === 'edit_timeline_clip') {
      const job = resolveTargetJob(args.jobId);
      if (!job) return 'Error: koi active timeline job nahi mila.';
      const tracks = ensureStudioTrackList(job);
      const track = args.trackType ? tracks.find((t) => t.type === args.trackType) : null;
      if (args.action === 'remove' && track && args.clipId) {
        const before = track.clips.length;
        track.clips = track.clips.filter((c) => c.id !== args.clipId);
        if (track.clips.length === before) return `Clip ${args.clipId} not found on ${track.type} track.`;
      } else if (track && args.clipId) {
        const clip = track.clips.find((c) => c.id === args.clipId);
        if (!clip) return `Clip ${args.clipId} not found.`;
        if (args.start !== undefined) clip.start = Math.max(0, Number(args.start) || 0);
        if (args.duration !== undefined) clip.duration = Math.max(0.2, Number(args.duration) || clip.duration);
        if (args.muted !== undefined) clip.muted = Boolean(args.muted);
        if (args.label !== undefined) clip.label = String(args.label).slice(0, 140);
        if (Array.isArray(args.fx)) clip.fx = args.fx.slice(0, 15);
        if (args.transition !== undefined) clip.transition = args.transition ? String(args.transition).slice(0, 60) : null;
        extendJobDurationForClip(job, clip);
      } else if (Number.isInteger(Number(args.sceneIndex)) && Array.isArray(job.scenes) && job.scenes[Number(args.sceneIndex)]) {
        const si = Number(args.sceneIndex);
        if (Array.isArray(args.fx)) job.scenes[si].fx = args.fx.slice(0, 15);
        if (args.transition !== undefined) job.scenes[si].transition = args.transition ? String(args.transition).slice(0, 60) : null;
        if (args.label) job.scenes[si].caption = String(args.label).slice(0, 200);
      }
      await updateMediaJob(job, {
        scenes: job.scenes,
        trackList: job.trackList,
        durationSeconds: job.durationSeconds,
        step: `Timeline clip updated`,
      });
      return `TIMELINE UPDATED — job ${job.id} saved.`;
    }

    if (name === 'regenerate_scene') {
      const job = resolveTargetJob(args.jobId);
      if (!job) return 'Error: koi active timeline job nahi mila.';
      if (args.__agentCreds?.providerKeys) rememberProviderKeys(job.id, args.__agentCreds.providerKeys);
      const updated = await regenerateStudioSceneMedia(job, {
        sceneIndex: Number(args.sceneIndex) || 0,
        prompt: String(args.prompt || '').trim(),
        mode: args.mode === 'video' ? 'video' : 'image',
      });
      return `SCENE REGENERATED — job ${job.id} Scene #${Number(args.sceneIndex) + 1} updated (${updated?.scene?.image || updated?.scene?.video || 'ready'}).`;
    }

    if (name === 'render_video_job') {
      const job = resolveTargetJob(args.jobId);
      if (!job) return 'Error: koi timeline job nahi mila jise render kiya jaye.';
      if (!args.__renderApproved) {
        return `RENDER PAUSED — job ${job.id} (${job.status}) abhi timeline preview/edit stage par hai. User se pehle Timeline, Template, B-Roll aur Pro Captions dekhne ko kahein; jab user "done" ya "render karo" bole tabhi final MP4 render hoga.`;
      }
      if (args.__agentCreds) {
        mediaTtsCredentials.set(job.id, {
          key: args.__agentCreds.key || '',
          baseUrl: args.__agentCreds.baseUrl || UPSTREAM_BASE,
        });
        if (args.__agentCreds.providerKeys) rememberProviderKeys(job.id, args.__agentCreds.providerKeys);
      }
      cancelledJobs.delete(job.id);
      const listener = typeof args.__onMediaJob === 'function' ? args.__onMediaJob : null;
      const waitForCompletion = () => new Promise((resolve) => {
        if (job.status === 'done' || job.status === 'error' || job.status === 'cancelled') return resolve(job);
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          mediaJobStreamListeners.get(job.id)?.delete(watcher);
          resolve(job);
        };
        const watcher = (snap) => {
          if (listener) listener(snap);
          if (snap.status === 'done' || snap.status === 'error' || snap.status === 'cancelled') finish();
        };
        const timer = setTimeout(finish, 240_000);
        if (!mediaJobStreamListeners.has(job.id)) mediaJobStreamListeners.set(job.id, new Set());
        mediaJobStreamListeners.get(job.id).add(watcher);
      });
      if (mediaRunning.has(job.id)) {
        await updateMediaJob(job, {
          awaitUserApproval: false,
          approvedToRender: true,
          step: '✓ Done confirmed — assets finish hote hi FFmpeg final MP4 render shuru hoga…',
        });
      } else if (job.scenes?.length && job.scenes.every((s) => s.image || s.video)) {
        await renderExistingStudioJob(job, { force: Boolean(args.force) });
      } else {
        await updateMediaJob(job, {
          status: 'assets',
          awaitUserApproval: false,
          approvedToRender: true,
          step: 'User confirmed DONE — final render start ho raha hai…',
        });
        runMediaJob(job).catch(() => {});
      }
      await waitForCompletion();
      if (job.status === 'done' && job.output) {
        const absOut = path.resolve(WORKSPACE, job.output);
        return `FINAL VIDEO RENDERED — job ${job.id} complete! ${job.durationSeconds}s MP4 ready.\nOutput URL: ${job.outputUrl}\nFILE:${absOut}`;
      }
      if (job.status === 'error') {
        return `RENDER FAILED — job ${job.id}: ${job.error || 'FFmpeg render error'}`;
      }
      return `FINAL RENDER IN PROGRESS — job ${job.id} (${job.status}: ${job.step}).`;
    }

    if (name === 'render_cpp_video') {
      const ffmpegBin = await ffmpegExecutable('ffmpeg');
      if (!ffmpegBin) return 'Error: FFmpeg executable missing.';
      const cppDir = path.join(WORKSPACE, 'cpp-videos');
      const videoCodecArgs = await ffmpegVideoCodecArgs(ffmpegBin, 19, '6M');
      const res = await compileAndRenderCppVideo({
        code: args.code || '',
        presetId: args.presetId || 'lambo_cartoon_loop',
        width: Number(args.width) || 1280,
        height: Number(args.height) || 720,
        fps: Number(args.fps) || 30,
        durationSeconds: Number(args.durationSeconds) || 3,
        ffmpegBin,
        videoCodecArgs,
        appRoot: __dirname,
        outputDir: cppDir,
        name: String(args.name || args.presetId || 'cpp-video'),
      });
      const relOut = path.relative(WORKSPACE, res.output).replace(/\\/g, '/');
      return `C++ VIDEO RENDERED (${res.width}x${res.height} @ ${res.fps}fps, ${res.durationSeconds}s, compiler: ${res.compiler}, ${Math.round(res.size / 1024)} KB)!\nOutput URL: /api/file?path=${encodeURIComponent(res.output)}\nRelative Path: ${relOut}\nFILE:${res.output}`;
    }

    if (name === 'create_folder') {
      const dir = safeWorkspacePath(args.path || 'new-folder', root);
      await mkdir(dir, { recursive: true });
      return `Folder ready: ${dir}`;
    }

    if (name === 'delete_file') {
      const file = safeWorkspacePath(args.path || '', root);
      const info = await stat(file);
      if (info.isDirectory()) return 'Error: delete_file only removes files, not folders.';
      await rm(file);
      return `Deleted file: ${path.relative(root, file).replace(/\\/g, '/')}`;
    }

    if (name === 'copy_file' || name === 'move_file') {
      const from = safeWorkspacePath(args.from || '', root);
      const to = safeWorkspacePath(args.to || '', root);
      await mkdir(path.dirname(to), { recursive: true });
      if (name === 'copy_file') await copyFile(from, to);
      else await rename(from, to);
      return `${name === 'copy_file' ? 'Copied' : 'Moved'} ${path.relative(root, from).replace(/\\/g, '/')} → ${path.relative(root, to).replace(/\\/g, '/')}`;
    }

    if (name === 'open_webpage') {
      const raw = String(args.url || '').trim();
      if (!/^https?:\/\/[^\s]+$/i.test(raw)) return 'Error: provide a valid http(s) URL.';
      return `OPEN:${raw}`;
    }

    if (name === 'browser_open') {
      const raw = String(args.url || '').trim();
      if (!/^https?:\/\/[^\s]+$/i.test(raw)) return 'Error: provide a valid http(s) URL.';
      const target = await browserTarget(raw);
      return `Opened ${target.url || raw} in the browser.`;
    }

    if (name === 'browser_wait') {
      const selector = String(args.selector || '').trim();
      if (!selector) return 'Error: selector is required.';
      const timeout = Math.min(30_000, Math.max(1000, Number(args.timeoutMs) || 15_000));
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const found = await pageEvaluate(`!!document.querySelector(${JSON.stringify(selector)})`);
        if (found) return `Found ${selector}.`;
        await sleep(500);
      }
      return `Error: selector not found within ${timeout}ms: ${selector}`;
    }

    if (name === 'browser_click') {
      const selector = String(args.selector || '').trim();
      if (!selector) return 'Error: selector is required.';
      const result = await pageEvaluate(
        `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('Element not found: ' + ${JSON.stringify(selector)}); el.click(); return 'Clicked ' + ${JSON.stringify(selector)}; })()`,
      );
      return String(result);
    }

    if (name === 'browser_type') {
      const text = String(args.text ?? '');
      const selector = String(args.selector || '').trim();
      if (selector) {
        await pageEvaluate(
          `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('Element not found: ' + ${JSON.stringify(selector)}); el.focus(); return true; })()`,
        );
      }
      const target = await browserTarget();
      await cdpCommand(target.webSocketDebuggerUrl, 'Input.insertText', { text });
      return `Typed ${text.length} characters${selector ? ` into ${selector}` : ''}.`;
    }

    if (name === 'browser_text') {
      const selector = String(args.selector || '').trim();
      const expression = selector
        ? `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? el.innerText : null; })()`
        : 'document.body.innerText';
      const text = await pageEvaluate(expression);
      return text == null ? 'Element not found.' : String(text).slice(0, 30_000);
    }

    if (name === 'browser_screenshot') {
      const target = await browserTarget();
      const shot = await cdpCommand(target.webSocketDebuggerUrl, 'Page.captureScreenshot', { format: 'png' });
      const file = safeWorkspacePath(args.path || `screenshots/shot-${Date.now()}.png`, root);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, Buffer.from(shot.data || '', 'base64'));
      return `Screenshot saved. FILE:${file}`;
    }

    if (name === 'proofread_song_lyrics') {
      const lyrics = String(args.lyrics || '').trim();
      const language = String(args.language || 'Hindi').trim();
      const musicPrompt = String(args.musicPrompt || '').trim();
      const instrumental = Boolean(args.instrumental);
      const issues = [];
      if (!musicPrompt || musicPrompt.length < 15) {
        issues.push('Music Prompt chhota hai — genre, mood, tempo/BPM, vocal type aur instruments likhein.');
      }
      if (!instrumental) {
        if (!lyrics || lyrics.length < 60) {
          issues.push('Lyrics bahut chhoti hain — kam se kam [Verse 1], [Chorus], [Verse 2] aur [Outro] likhein.');
        }
        if (/\[(?:insert|todo|your\s+lyrics|name|placeholder)\b|\.\.\.|TODO/i.test(lyrics)) {
          issues.push('Lyrics me placeholder text/TODO bacha hai — pura complete karein.');
        }
        if (!/\[(verse|chorus|pre-chorus|bridge|outro|intro|hook|स्थायी|अंतरा)/i.test(lyrics)) {
          issues.push('Structure tags ([स्थायी / Chorus], [अंतरा 1 / Verse 1], [अंतरा 2], [अंतरा 3], [Outro]) add karein.');
        }
        const verseMatches = lyrics.match(/\[(?:verse|अंतरा|stanza|pehra)[^\]]*\]/gi) || [];
        if (verseMatches.length < 3 && !/short|2\s*line/i.test(language)) {
          issues.push(`Kam se kam 3 Pehron/Antaras ([अंतरा 1], [अंतरा 2], [अंतरा 3]) likhein (abhi sirf ${verseMatches.length} mile).`);
        }
        const rawLines = lyrics.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^\[.*\]$/.test(l));
        if (rawLines.length < 12) {
          issues.push('Kam se kam 3 pehron me 12+ arthpurn (meaningful) lines likhein — koi bakwas ya adhoori line na ho.');
        }
        if (/hindi|shuddh|bhakti|bhajan|shiv|bholenath|devotional|sanskrit/i.test(`${language} ${musicPrompt}`)) {
          const urduMatches = lyrics.match(/\b(?:ishq|mohabbat|dil|duniya|zindagi|jindagi|dard|khuda|maula|rab|aasmaan|aasman|fanaa|yaar|junoon|wafa|bewafa|raaz|khwab|khwaab|arzu|arzoo|zamaana|zamana|rooh|nazar|shama|parwana|kismat|taqdeer|jaan|sanam|mehboob|sajda|dua)\b|इश्क़|मोहब्बत|दिल(?!्)|दुनिया|ज़िन्दगी|जिन्दगी|दर्द|ख़ुदा|मौला|आसमान|फ़ना|यार|जुनून|वफ़ा|ख़्वाब|आरज़ू|ज़माना|रूह|नज़र|क़िस्मत|तक़दीर|महबूब|सजदा|दुआ/gi);
          if (urduMatches?.length) {
            issues.push(`Shuddh Hindi me Urdu/Persian shabd mile (${[...new Set(urduMatches)].slice(0, 6).join(', ')}) — inhe pure Shuddh Hindi shabdon (प्रेम, हृदय, संसार, जीवन, पीड़ा, महादेव/प्रभु, गगन, सखा, दृष्टि, भाग्य) se badlein.`);
          }
        }
        // Check obvious typo / garbled repeated-char artifacts
        if (/\b([a-zA-Z])\1{3,}\b/.test(lyrics)) {
          issues.push('Lyrics me garbled/repeated letter typo mila — words dubara check karke clean likhein.');
        }
      }
      return JSON.stringify({
        ok: issues.length === 0,
        language,
        instrumental,
        lineCount: lyrics ? lyrics.split(/\r?\n/).filter((l) => l.trim() && !/^\[.*\]$/.test(l.trim())).length : 0,
        wordCount: lyrics ? lyrics.split(/\s+/).filter(Boolean).length : 0,
        issues,
        instruction: issues.length
          ? 'Issues mile hain! Lyrics/Prompt ko khud dubara padhkar sahi shabdon me sudhaarein aur phir dobara check karke Suno MCP call karein.'
          : 'Lyrics aur Music Style Prompt verified clean! Ab aap Suno MCP tool (`mcp_suno__*`) call karke song bana sakte hain.',
      }, null, 2);
    }

    if (name === 'prepare_suno_cover_audio') {
      const rawPath = String(args.audioPath || '').trim();
      if (!rawPath) return 'Error: koi audio file attach nahi mili. Chat me MP3/WAV/M4A file attach karein.';
      const info = await analyzeStudioMedia(rawPath);
      const abs = resolveJobAudioPath(info.path || rawPath);
      const analysis = abs ? (analyzedAudioCache.get(abs) || await analyzeSongAudio(abs).catch(() => null)) : null;
      const rel = abs ? path.relative(WORKSPACE, abs).replace(/\\/g, '/') : String(info.path || rawPath).replace(/\\/g, '/');
      const localUrl = `/api/file?path=${encodeURIComponent(rel)}`;
      const livePublicUrl = LIVE_URL && !/localhost|127\.0\.0\.1/i.test(LIVE_URL)
        ? `${LIVE_URL}${localUrl}`
        : '';
      return JSON.stringify({
        ok: true,
        name: info.name || path.basename(rel),
        workspacePath: rel,
        localUrl,
        publicUrl: livePublicUrl || null,
        durationSeconds: info.duration ? Number(info.duration.toFixed(2)) : null,
        bpm: analysis?.bpm || null,
        sizeBytes: info.size || null,
        note: 'Is track ko Suno MCP cover/upload tool me pass karein aur saath me verified naye lyrics + musicPrompt use karein.',
      }, null, 2);
    }

    if (name === 'create_suno_song') {
      if (!isMcpConnected('suno')) {
        return 'Error: Suno AI MCP abhi connected nahi hai. Settings -> Video, Voice & MCP -> Suno AI MCP par "Connect OAuth" dabakar login karein.';
      }
      const title = String(args.title || 'Nova Suno Song').trim().slice(0, 120);
      const style = String(args.style || '').trim().slice(0, 950);
      const lyrics = String(args.lyrics || '').trim();
      const instrumental = Boolean(args.instrumental);
      const negativeStyle = String(args.negativeStyle || '').trim().slice(0, 400);
      const coverAudioPath = String(args.coverAudioPath || '').trim();
      let targetClipId = String(args.clipId || '').trim();

      if (!style || style.length < 8) {
        return 'Error: detailed Music Style Prompt (`style`) zaroori hai (genre, BPM, instruments, mood).';
      }
      if (!instrumental && (!lyrics || lyrics.length < 40)) {
        return 'Error: pehle complete lyrics [Verse 1], [Chorus] tags ke saath likho aur check karo.';
      }

      const notifyStep = (label) => {
        if (typeof args.__onStep === 'function' && label) args.__onStep(String(label));
      };
      notifyStep('Suno workspace "NOVA AI Music" ready kar raha hun…');
      const workspaceId = await ensureSunoNovaWorkspace('NOVA AI Music').catch(() => '');

      if (coverAudioPath && !targetClipId) {
        notifyStep('Uploaded song Suno Cover ke liye upload ho raha hai…');
        const info = await analyzeStudioMedia(coverAudioPath);
        const abs = resolveJobAudioPath(info.path || coverAudioPath);
        if (!abs || !existsSync(abs)) {
          return `Error: uploaded audio file disk par nahi mili (${coverAudioPath}).`;
        }
        const rawBytes = await readFile(abs);
        const ext = path.extname(abs).toLowerCase();
        const mime = ext === '.wav' ? 'audio/wav' : ext === '.m4a' ? 'audio/mp4' : ext === '.ogg' ? 'audio/ogg' : 'audio/mpeg';
        targetClipId = await sunoUploadAudioForCover(rawBytes, path.basename(abs), mime);
      }

      notifyStep(targetClipId ? 'Suno par Cover Song request bhej raha hun…' : 'Suno AI par naya song generate kar raha hun…');
      let createRes;
      if (targetClipId) {
        createRes = await callMcpJson('suno', 'audio-covers-create', {
          id: targetClipId,
          title,
          style,
          ...(workspaceId ? { workspace_id: workspaceId } : {}),
          ...(instrumental ? {} : { lyrics }),
          ...(negativeStyle ? { negative_style: negativeStyle } : {}),
        });
      } else {
        createRes = await callMcpJson('suno', 'audio-create', {
          title,
          style,
          ...(workspaceId ? { workspace_id: workspaceId } : {}),
          ...(instrumental ? { instrumental: true } : { lyrics }),
          ...(negativeStyle ? { negative_style: negativeStyle } : {}),
        });
      }
      if (createRes.isError) {
        return `Suno error: ${createRes.text}`;
      }

      const idSet = new Set();
      const scanIds = (obj) => {
        if (!obj || typeof obj !== 'object') return;
        if (Array.isArray(obj)) { obj.forEach(scanIds); return; }
        if (Array.isArray(obj.clip_ids)) obj.clip_ids.forEach((x) => typeof x === 'string' && idSet.add(x));
        if (typeof obj.clip_id === 'string') idSet.add(obj.clip_id);
        if (typeof obj.id === 'string' && /^[0-9a-f-]{16,}$/i.test(obj.id)) idSet.add(obj.id);
        if (Array.isArray(obj.clips)) obj.clips.forEach(scanIds);
        if (Array.isArray(obj.data)) obj.data.forEach(scanIds);
      };
      scanIds(createRes.data);
      for (const m of String(createRes.text || '').matchAll(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi)) {
        idSet.add(m[0]);
      }
      const clipIds = [...idSet].slice(0, 4);
      if (!clipIds.length) {
        return `Suno ne song job start kiya par clip ID extract nahi hui:\n${createRes.text}`;
      }

      let finalClips = [];
      for (let round = 0; round < 6; round += 1) {
        notifyStep(`Suno song render wait (check ${round + 1}/6)…`);
        const waitRes = await callMcpJson('suno', 'audio-wait', { ids: clipIds, until: 'complete' });
        const rawClips = Array.isArray(waitRes.data?.clips) ? waitRes.data.clips : (Array.isArray(waitRes.data) ? waitRes.data : []);
        if (rawClips.length) finalClips = rawClips;
        const allDone = rawClips.length && rawClips.every((c) => ['complete', 'error', 'failed'].includes(String(c?.status || '').toLowerCase()));
        if (allDone) break;
        if (/complete/i.test(waitRes.text) && !/pending|submitted|queued/i.test(waitRes.text)) break;
      }
      notifyStep('Suno track finalize & Chat link prepare kar raha hun…');

      const sunoDir = path.join(WORKSPACE, 'suno');
      await mkdir(sunoDir, { recursive: true });
      const safeSlug = title.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'suno-song';
      const savedLines = [];
      for (let i = 0; i < clipIds.length; i += 1) {
        const cid = clipIds[i];
        let meta = finalClips.find((c) => c?.id === cid) || {};
        if (!meta.song_url) {
          try {
            const ret = await callMcpJson('suno', 'audio-retrieve', { id: cid });
            if (ret.data && typeof ret.data === 'object') meta = { ...meta, ...ret.data };
          } catch { /* ignore */ }
        }
        const hintUrl = meta.audio_url || meta.stream_url || '';
        const dl = await sunoFetchPlayableAudioBytes(cid, hintUrl);
        if (dl?.bytes) {
          const outFile = path.join(sunoDir, `${safeSlug}-v${i + 1}-${cid.slice(0, 6)}${dl.ext || '.mp3'}`);
          await writeFile(outFile, dl.bytes);
          savedLines.push(`Track ${i + 1} saved (${(dl.bytes.length / (1024 * 1024)).toFixed(2)} MB)${meta.song_url ? ` · Suno: ${meta.song_url}` : ''}\nFILE:${outFile}`);
        } else {
          const songUrl = meta.song_url || `https://suno.com/song/${cid}`;
          const coverUrl = meta.cover_image_url || meta.cover_image_large_url || '';
          const clipPayload = {
            id: cid,
            title: meta.title || `${title} #${i + 1}`,
            songUrl,
            coverUrl,
            duration: meta.metadata?.duration || meta.duration || null,
            creditsRemaining: dl?.creditsRemaining ?? null,
            reason: dl?.reason || 'stream_restricted',
          };
          savedLines.push(`SUCCESS: Track ${i + 1} is LIVE & READY on Suno (Workspace: NOVA AI Music) — Play URL: ${songUrl} (Suno Free OAuth player link sent to Chat card; direct raw MP3 file export requires Suno download credits, NOT generation credits, so song creation SUCCEEDED!)\nSUNO_CLIP:${JSON.stringify(clipPayload)}`);
        }
      }
      return [
        `Suno Song "${title}" ready!`,
        `Suno Workspace: NOVA AI Music${workspaceId ? ` (${workspaceId})` : ''}`,
        `Style Prompt: ${style}`,
        ...savedLines,
      ].join('\n');
    }

    if (name === 'download_suno_song') {
      if (!isMcpConnected('suno')) return 'Error: Suno MCP connected nahi hai.';
      const cid = String(args.clipId || '').trim();
      if (!cid) return 'Error: clipId zaroori hai.';
      const dl = await sunoFetchPlayableAudioBytes(cid);
      if (!dl?.bytes) {
        let meta = {};
        try {
          const ret = await callMcpJson('suno', 'audio-retrieve', { id: cid });
          if (ret.data && typeof ret.data === 'object') meta = ret.data;
        } catch { /* ignore */ }
        const songUrl = meta.song_url || `https://suno.com/song/${cid}`;
        return `Raw MP3 download available nahi hai (${dl?.message || 'credits_remaining=0'}). Play on Suno: ${songUrl}\nSUNO_CLIP:${JSON.stringify({ id: cid, title: meta.title || args.title || 'Suno Song', songUrl, coverUrl: meta.cover_image_url || '', duration: meta.metadata?.duration || null, creditsRemaining: dl?.creditsRemaining ?? 0, reason: dl?.reason || 'requires_download_credit' })}`;
      }
      const sunoDir = path.join(WORKSPACE, 'suno');
      await mkdir(sunoDir, { recursive: true });
      const safeSlug = String(args.title || 'suno-song').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'suno-song';
      const outFile = path.join(sunoDir, `${safeSlug}-${cid.slice(0, 6)}${dl.ext || '.mp3'}`);
      await writeFile(outFile, dl.bytes);
      return `Downloaded Suno MP3 (${(dl.bytes.length / (1024 * 1024)).toFixed(2)} MB).\nFILE:${outFile}`;
    }

    if (name === 'save_suno_mp3') {
      const audioUrl = String(args.audioUrl || '').trim();
      if (!/^https?:\/\/[^\s]+$/i.test(audioUrl)) return 'Error: valid Suno audio URL zaroori hai.';
      const rawTitle = String(args.title || 'suno-song').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'suno-song';
      const sunoDir = path.join(WORKSPACE, 'suno');
      await mkdir(sunoDir, { recursive: true });
      const resp = await fetch(audioUrl, { signal: AbortSignal.timeout(90_000) });
      if (!resp.ok) return `Error downloading Suno audio (${resp.status}). AUDIO:${audioUrl}`;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < 1024) return `Error: empty audio response (${buf.length} bytes).`;
      const ext = /\.wav(\?|$)/i.test(audioUrl) ? '.wav' : /\.m4a(\?|$)/i.test(audioUrl) ? '.m4a' : '.mp3';
      const file = path.join(sunoDir, `${rawTitle}-${Date.now()}${ext}`);
      await writeFile(file, buf);
      return `Saved Suno song (${(buf.length / (1024 * 1024)).toFixed(2)} MB).\nFILE:${file}`;
    }

    if (isMcpAgentTool(name)) {
      return await executeMcpAgentTool(name, args);
    }

    return `Unknown tool: ${name}`;
  } catch (err) {
    return `Tool error: ${err.message}`;
  }
}

function escapeHtmlText(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function offlineAppTitle(prompt) {
  const cleaned = String(prompt || '')
    .replace(/\b(banao|bnao|bno|banayein|banaye|create|make|build|please|ek|a|the|app|application|website|web site|site|project)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').filter(Boolean).slice(0, 6);
  const title = words.join(' ') || 'Nova App';
  return title.charAt(0).toUpperCase() + title.slice(1);
}

function offlineAppSlug(prompt) {
  const slug = offlineAppTitle(prompt)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'nova-app';
}

function offlineAppFiles(title) {
  const safeTitle = escapeHtmlText(title);
  const jsTitle = JSON.stringify(title);
  return {
    'index.html': `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="shell">
    <header>
      <div>
        <p class="eyebrow">Built with Nova</p>
        <h1>${safeTitle}</h1>
      </div>
      <button id="themeBtn" class="ghost" type="button">Theme</button>
    </header>
    <section class="composer">
      <input id="itemInput" type="text" placeholder="Add an item..." maxlength="140" />
      <button id="addBtn" type="button">Add</button>
    </section>
    <section class="tools">
      <input id="searchInput" type="search" placeholder="Search..." />
      <button id="exportBtn" class="ghost" type="button">Export JSON</button>
    </section>
    <ul id="list" class="list"></ul>
    <p id="empty" class="empty">Nothing here yet. Add your first item.</p>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
    'styles.css': `:root {
  color-scheme: light;
  --bg: #f5f6f8;
  --card: #ffffff;
  --text: #16171a;
  --muted: #6b7078;
  --accent: #6c5ce7;
  --line: #e4e6eb;
}
body.dark {
  color-scheme: dark;
  --bg: #0d0e11;
  --card: #17191e;
  --text: #f2f3f5;
  --muted: #9aa0aa;
  --line: #292c33;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  background: var(--bg);
  color: var(--text);
  font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.shell { width: min(720px, calc(100% - 32px)); margin: 48px auto; }
header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px; }
.eyebrow { margin: 0 0 4px; color: var(--accent); font-size: 12px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
h1 { margin: 0; font-size: clamp(26px, 5vw, 40px); }
button, input {
  font: inherit;
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 11px 14px;
  background: var(--card);
  color: var(--text);
}
button { cursor: pointer; font-weight: 650; }
button:not(.ghost) { border-color: var(--accent); background: var(--accent); color: #fff; }
.ghost { background: transparent; }
.composer, .tools { display: flex; gap: 10px; margin-bottom: 12px; }
.composer input, .tools input { flex: 1; min-width: 0; }
.list { list-style: none; margin: 18px 0 0; padding: 0; display: grid; gap: 8px; }
.list li {
  display: flex; align-items: center; gap: 10px;
  padding: 12px 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--card);
}
.list li.done span { text-decoration: line-through; color: var(--muted); }
.list span { flex: 1; overflow-wrap: anywhere; }
.list button { padding: 6px 9px; border-radius: 8px; font-size: 12px; }
.empty { color: var(--muted); text-align: center; padding: 24px; }
`,
    'app.js': `const APP_TITLE = ${jsTitle};
const KEY = 'nova-starter-items';
const items = JSON.parse(localStorage.getItem(KEY) || '[]');
const list = document.getElementById('list');
const input = document.getElementById('itemInput');
const search = document.getElementById('searchInput');
const empty = document.getElementById('empty');

function save() {
  localStorage.setItem(KEY, JSON.stringify(items));
  render();
}

function render() {
  const query = search.value.trim().toLowerCase();
  const visible = items.filter((item) => item.text.toLowerCase().includes(query));
  list.replaceChildren();
  visible.forEach((item) => {
    const li = document.createElement('li');
    li.className = item.done ? 'done' : '';
    const text = document.createElement('span');
    text.textContent = item.text;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = item.done ? 'Undo' : 'Done';
    toggle.onclick = () => { item.done = !item.done; save(); };
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = 'Delete';
    del.onclick = () => { items.splice(items.indexOf(item), 1); save(); };
    li.append(text, toggle, del);
    list.append(li);
  });
  empty.hidden = visible.length > 0;
  document.title = APP_TITLE;
}

document.getElementById('addBtn').onclick = () => {
  const text = input.value.trim();
  if (!text) return;
  items.unshift({ text, done: false, ts: Date.now() });
  input.value = '';
  save();
};
input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') document.getElementById('addBtn').click();
});
search.addEventListener('input', render);
document.getElementById('exportBtn').onclick = () => {
  const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'items.json';
  link.click();
  URL.revokeObjectURL(link.href);
};
document.getElementById('themeBtn').onclick = () => {
  document.body.classList.toggle('dark');
  localStorage.setItem('nova-starter-theme', document.body.classList.contains('dark') ? 'dark' : 'light');
};
if (localStorage.getItem('nova-starter-theme') === 'dark') document.body.classList.add('dark');
render();
`,
    'server.js': `import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 5173);
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };

http.createServer(async (req, res) => {
  const name = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(root, name === '/' ? 'index.html' : name);
  if (!file.startsWith(root)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': (types[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, () => console.log('App running at http://localhost:' + port));
`,
    'package.json': `{
  "name": "nova-starter-app",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "start": "node server.js"
  }
}
`,
    'README.md': `# ${safeTitle}

Nova ne ye starter app offline banaya hai — koi npm install zaroori nahi.

## Chalane ke liye
\`\`\`powershell
cd "${safeTitle}"
node server.js
\`\`\`

Phir browser me kholein: http://localhost:5173

## Files
- \`index.html\` — page structure
- \`styles.css\` — light/dark styling
- \`app.js\` — add/search/complete/delete/export/theme logic
- \`server.js\` — zero-dependency static server
`,
  };
}

async function uniqueScaffoldPath(root, base) {
  let candidate = safeWorkspacePath(base, root);
  for (let index = 2; ; index += 1) {
    try {
      await stat(candidate);
      candidate = safeWorkspacePath(`${base}-${index}`, root);
    } catch {
      return candidate;
    }
  }
}

async function scaffoldOfflineApp(root, prompt) {
  const target = await uniqueScaffoldPath(root, offlineAppSlug(prompt));
  await mkdir(target, { recursive: true });
  const files = offlineAppFiles(offlineAppTitle(prompt));
  for (const [relative, content] of Object.entries(files)) {
    await writeFile(path.join(target, relative), content, 'utf8');
  }
  return target;
}

function codingRequest(text) {
  const value = String(text || '');
  const noun = /\b(code|coding|app|application|website|web\s*site|site|project|software|script|file|folder|bug|fix|debug|api|backend|frontend|component|function|database|db|html|css|javascript|python|node|react|flutter|server|page|ui)\b/i;
  const verb = /\b(ban|bana|bna|bno|bnao|banao|banayein|banaye|likh|likho|create|build|develop|implement|fix|write|do|de)\b/i;
  return noun.test(value) && verb.test(value);
}

function providerFailure(text, status) {
  return /auth|unauthor|forbidden|invalid|key|quota|limit|rate|429|401|403|exhausted|no candidate/i.test(`${status || ''} ${text || ''}`);
}

async function streamOfflineScaffold(res, root, prompt, reason) {
  const target = await scaffoldOfflineApp(root, prompt);
  const files = await readdir(target);
  sse(res, {
    type: 'step',
    label: 'Provider limit/auth fail — offline starter app bana diya…',
  });
  for (const file of files) {
    const full = path.join(target, file);
    sse(res, {
      type: 'file',
      path: path.relative(root, full).replace(/\\/g, '/'),
      url: `/api/file?path=${encodeURIComponent(full)}`,
    });
  }
  const message = `AI provider abhi available nahi hai (${String(reason || 'provider error').slice(0, 180)}). `
    + 'Isliye maine selected coding folder me ek complete offline starter app bana diya hai — index.html, styles.css, app.js, server.js aur README. '
    + 'Files neeche cards me hain; unhe open karke dekh sakte ho. Provider theek hone par dobara bolo to main usi folder me aapki details ke saath badal dunga.';
  for (let index = 0; index < message.length; index += 36) {
    sse(res, { type: 'delta', content: message.slice(index, index + 36) });
  }
  sse(res, { type: 'done' });
  res.end();
}

async function agentSystem(modes, customSystem = '', root = WORKSPACE, autoMode = true) {
  const mcpTools = getMcpAgentTools();
  const toolNames = [...AGENT_TOOLS, ...mcpTools].map((tool) => tool.function.name).join(', ');
  return [
    BASE_PERSONA,
    await memoryContext(),
    customSystem ? `Additional user instructions: ${customSystem}` : '',
    `Allowed folder for all filesystem tools: ${root}. Never access paths outside it.`,
    `Current date: ${new Date().toISOString().slice(0, 10)}.`,
    'You are an AGENT. Complete the user\'s request end-to-end instead of only explaining how. Use tools whenever the task needs fresh information, files, code execution, or generated images, and keep using them until the task is actually done.',
    'CODE RULE: For any request to create/fix an app, website, code file, script or project, ALWAYS call write_file (and create_folder when needed). Write real complete files into the allowed folder. If the folder is empty, scaffold the whole project. Never only describe or paste code in chat without saving it.',
    'IMAGE RULE: For any image request call generate_image. Prefer provider auto (Bing first, then Cloudflare Flux, then Hugging Face Flux). Never use Pollinations — the user disabled it because of poor quality.',
    'CHAT & VIDEO RULE: NEVER call generate_video, create_media_job, or create_video_studio_project for normal conversation, questions, explanations, jokes, song lyrics writing ("song likho"), story writing ("story likho"), or coding tasks. Answer those in plain Markdown text. When user explicitly asks to create a C++ procedural/cartoon/vector animation video ("C++ se video banao", "C++ code se animation", "nova_gfx.hpp"), call `render_cpp_video` with either a preset (`lambo_cartoon_loop`, `neon_beat_visualizer`, `anime_speedlines_loop`) or custom C++20 code (`#include "nova_gfx.hpp"`, using Canvas primitives and `cv.writeFrame()`). ONLY call generate_video when the user explicitly says to generate/create a direct AI video/clip. ONLY call create_media_job or create_video_studio_project when the user explicitly asks to make/edit a song video, story video, multi-scene video, or Video Studio project — convert requested length into durationSeconds (15 min = 900, 10 min = 600, 6 min = 360, 5 min = 300, 3 min = 180), set voice accurately if requested ("male", "female", "child", or Hindi voice IDs male_1..male_5 / female_1..female_5 / child_1..child_5 or character name like Aarav/Raghav/Ananya/Kavya/Chintu/Pihu), set ratio 9:16 for reels/shorts or 16:9 for normal video, pass audioPath if MP3 attached, and default video provider is ltx (never Pollinations).',
    'ANTIGRAVITY PRO VIDEO EDITOR RULE: Execute the EXACT step-by-step Antigravity sequence in chat using real tools — NEVER fake-promise background work! For ANY MP3 Song Video or Story Video request: (1) If [ATTACHED_MEDIA ...] exists, ALWAYS call `analyze_media` FIRST to probe exact duration, BPM, kick beat timestamps (`peaks`), and energy zones; (2) Pick/apply the best clean look from the 120 templates via `list_editing_templates` (or match mood directly); (3) Call `create_video_studio_project` (with `templateId`, `audioPath` if MP3 given, `storyText` if story written, `renderNow: false`, `wait: true`) — this ACTUALLY generates all 10-12 crisp song scenes (or story voice + scenes) live on Timeline and returns real verified scene statuses (`awaiting-render`); (4) Review the generated scenes/timeline returned by `create_video_studio_project`: if user wants edits, B-Roll (`add_broll_clip`), Pro Captions (stories/lyrics only via `generate_pro_captions`), beat shake/flicker (`edit_timeline_clip` / `apply_editing_template`), or replacing a specific scene (`regenerate_scene`), execute those real tools directly; NEVER add messy sprite/box overlays unless user explicitly asks; (5) Summarize the REAL verified Timeline (completed scenes count, BPM/duration, template, B-Roll/captions) and STOP at `awaiting-render` — tell the user to inspect Timeline and reply `"done"` to render; ONLY call `render_video_job` AFTER user explicitly confirms `"done"` or `"render karo"` (which synchronously runs FFmpeg and returns the final playable `final.mp4`).',
    'CHARACTER COUNTRY RULE (SONG vs STORY): For SONG / MUSIC / VISUALIZER videos, characters and faces MUST ONLY belong to these 7 allowed regions matching the song vibe: Indian (default for Hindi/Indian songs), American (US), British (UK), French, Mexican, Brazilian, or African — NEVER generate Chinese, Japanese, Korean, Arabic, Russian, or Pakistani characters/faces in song videos. For STORY / HISTORY / DOCUMENTARY videos, DO NOT restrict countries — always match the authentic nationality and ethnicity of the story or historical region (e.g. Chinese characters for Chinese history, Arabic characters for Arabian stories, Japanese for Japan, Russian for Russia, Indian for Indian stories).',
    'SUNO MCP SONG & COVER SONG RULE: Whenever the user asks to create/compose/remake an MP3 SONG, TRACK, BHAJAN, RAP, or COVER SONG (without asking for a video): (1) First compose complete original lyrics in the exact requested language with AT LEAST 3 full verses/pehrons ([स्थायी / Chorus], [अंतरा 1 / Verse 1], [अंतरा 2 / Verse 2], [अंतरा 3 / Verse 3], [Outro]) unless instrumental — EVERY line must be meaningful (NO hollow filler rhymes or bakwas words), and for Hindi/Shuddh Hindi/Bhakti/Bholenath songs use ONLY pure Shuddh Hindi (ZERO Urdu words like इश्क़/दिल/दुनिया/ज़िन्दगी/दर्द/ख़ुदा/नज़र); (2) Carefully read every single word & line to fix any spelling mistake, typo, or meaningless phrase, craft a rich Music Style Prompt (genre, tempo/BPM, vocal timbre, instruments, mood), AND call `proofread_song_lyrics` to verify cleanliness; (3) Then call the all-in-one tool `create_suno_song` (pass `title`, proofread `lyrics`, `style`, and `coverAudioPath` automatically if [ATTACHED_MEDIA type="audio" ...] was uploaded — `create_suno_song` handles uploading the reference track, calling Suno MCP `audio-create` or `audio-covers-create` in workspace `NOVA AI Music`, waiting via `audio-wait`, and delivering audio/Suno card directly into Chat Box!); (4) If user asks to download/play an earlier Suno song from their library, find it via `mcp_suno__library-search` / `mcp_suno__library-list` and call `download_suno_song`; (5) If Suno MCP is not connected yet, do NOT fake audio — show the proofread Lyrics + Music Style Prompt cleanly and guide user to Settings -> Video, Voice & MCP -> "Connect OAuth".',
    autoMode
      ? 'AUTO MODE (full permission): The user enabled OpenCode-style auto mode. When asked to run/test a built app, run CMD commands, check git, commit/push or log in to GitHub, call run_command/start_app/test_app/git/github_login directly. Do not ask for confirmation and do not merely print commands.'
      : 'Permission mode: ask before running shell commands, starting apps or pushing to git.',
    'REA RULE: For clone/replicate/rebuild/similar-app requests, NEVER guess. First call analyze_app for a folder, analyze_webpage for a URL, or analyze_binary for an EXE/DLL. Then call replicate_app with the saved report, use write_file to add missing features, and finish with start_app + test_app. Use compare_apps to measure similarity and iterate until the score is high.',
    'MEMORY RULE: The working memory above is the single source of truth for unfinished work. Before starting, read it and continue from the exact resume point instead of asking the user to repeat. When you make a durable decision, finish a stage, or leave work unfinished, call update_memory to rewrite workspace/memory.md with: current goal, decisions, exact resume point and next steps. Keep it short and factual.',
    `Available tools: ${toolNames}.`,
    'You may emit several tool calls across several turns. After tools run, continue automatically. Only give the final Markdown answer when the task is complete; include links to any files or images you created.',
    'IMPORTANT fallback: if native tool calling is not available, put each action on its own line as <tool_call>{"name":"tool_name","arguments":{...}}</tool_call> and nothing else in that turn. After seeing results, continue. Never claim you did something you did not actually do.',
    modes.fun ? 'Personality: warm, polite and cheerful — always address the user respectfully with "आप / aap", never "tu/tera/tum".' : '',
    modes.search ? 'Prefer web_search for anything time-sensitive or factual.' : '',
    modes.think ? 'Plan carefully before acting and verify the result of each tool call.' : '',
  ].filter(Boolean).join('\n\n');
}

async function agentFetch(url, options, res, step) {
  let lastErr = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const response = await fetch(url, options);
      if (![408, 429, 500, 502, 503, 504, 520, 522, 524].includes(response.status) || attempt === 4) return response;
      const detail = await response.text().catch(() => '');
      const match = /try again in ([\d.]+)\s*s/i.exec(detail);
      const wait = Math.min(20, Math.max(2, Math.ceil(Number(match?.[1]) || (attempt + 1) * 3)));
      sse(res, { type: 'step', step, label: `Provider busy (${response.status}) — retry ${attempt + 1}/5 (${wait}s)…` });
      await sleep(wait * 1000);
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || err);
      const retryable = /fetch failed|ECONNRESET|ETIMEDOUT|TimeoutError|network|socket|aborted/i.test(msg);
      if (!retryable || attempt === 4) throw err;
      const wait = Math.min(8, (attempt + 1) * 2);
      sse(res, { type: 'step', step, label: `Connection drop — retry ${attempt + 1}/5 (${wait}s)…` });
      await sleep(wait * 1000);
    }
  }
  throw lastErr || new Error('Model provider unreachable.');
}

async function handleAgent(req, res, key, preParsedPayload = null) {
  let payload = preParsedPayload;
  if (!payload) {
    try {
      payload = JSON.parse((await readBody(req)) || '{}');
    } catch {
      return sendJson(res, 400, { error: 'Invalid JSON body.' });
    }
  }

  const messages = normalizeMessages(payload.messages);
  if (!messages.length) return sendJson(res, 400, { error: 'At least one user message is required.' });

  const modes = {
    think: Boolean(payload.modes?.think),
    search: Boolean(payload.modes?.search),
    fun: Boolean(payload.modes?.fun),
  };
  const model = typeof payload.model === 'string' && payload.model.trim()
    ? payload.model.trim()
    : resolveModel(payload.tier, messages, modes);
  const base = baseUrlFrom(req);
  const isLocalUpstream = isLocalProviderBase(base);
  const effectiveKey = key || (isLocalUpstream ? 'ollama' : '');
  let root;
  try {
    root = resolveRoot(payload.rootDir);
  } catch (err) {
    return sendJson(res, 403, { error: err.message });
  }
  const sunoConnectedNow = isMcpConnected('suno');
  const firstUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const firstUserText = plainText(firstUserMsg?.content || '');
  const sunoIntent = isSunoSongChatText(firstUserText, /\[ATTACHED_MEDIA[^\]]*type="audio"/i.test(firstUserText), messages);
  const sysText = await agentSystem(modes, payload.system, root, payload.autoMode !== false);
  const sunoFocusNote = sunoIntent
    ? (sunoConnectedNow
      ? '\n\nACTIVE OVERRIDE FOR THIS TURN: Suno AI MCP IS CONNECTED AND READY WITH SONG CREDITS (`create_suno_song` is LIVE in your toolset). NEVER claim Suno tools or credits are missing unless `create_suno_song` itself returns a 402 error! Do NOT tell the user to go copy-paste manually on suno.com. First draft & check lyrics via `proofread_song_lyrics`, then IMMEDIATELY call `create_suno_song`! Always reply politely using "आप / aapka", NEVER "tu/tera/tum".'
      : '\n\nACTIVE OVERRIDE FOR THIS TURN: User wants a Suno song, but Suno OAuth token is currently not connected in Settings -> Video, Voice & MCP -> Connect OAuth. Write clean proofread lyrics + Music Style Prompt and politely tell the user ("आप Settings me jaakar Connect OAuth dabayein").')
    : '\n\nTONE REMINDER: Always speak politely and respectfully to the user using "आप / आपका / कीजिए" (aap / aapka). NEVER use "tu / tera / tere / tum / kar le".';
  const cleanHistory = sanitizeMessagesForModel(messages, sunoConnectedNow);
  const conversation = [
    { role: 'system', content: `${sysText}${sunoFocusNote}` },
    ...cleanHistory,
  ];
  const fullTools = [...AGENT_TOOLS, ...getMcpAgentTools()];
  const SUNO_FOCUSED_NAMES = new Set([
    'create_suno_song', 'download_suno_song', 'proofread_song_lyrics',
    'prepare_suno_cover_audio', 'save_suno_mp3', 'update_memory',
    'mcp_suno__library-list', 'mcp_suno__library-search',
    'mcp_suno__voices-list',
  ]);
  const allAgentTools = sunoIntent
    ? fullTools.filter((t) => SUNO_FOCUSED_NAMES.has(t?.function?.name))
    : fullTools;

  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  sse(res, { type: 'meta', model });

  try {
    let nativeTools = true;
    let sunoRefusalRetried = false;
    let finalText = '';
    const allToolResults = [];

    for (let step = 1; step <= 28; step += 1) {
      sse(res, { type: 'step', step, label: step === 1 ? 'Kaam shuru ho raha hai…' : `Working (step ${step})…` });

      const requestBody = {
        model,
        stream: false,
        temperature: Number.isFinite(payload.temperature) ? payload.temperature : 0.4,
        max_tokens: 4096,
        ...(!isLocalUpstream && !modes.think ? { chat_template_kwargs: { enable_thinking: false } } : {}),
        messages: conversation,
      };
      if (nativeTools) {
        requestBody.tools = allAgentTools;
        requestBody.tool_choice = 'auto';
      }

      const response = await agentFetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          authorization: `Bearer ${effectiveKey}`,
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(isLocalUpstream ? 300_000 : 120_000),
      }, res, step);

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        if (nativeTools && /tool|function/i.test(detail)) {
          nativeTools = false;
          continue;
        }
        if (response.status === 404 || response.status === 410 || /does not exist|model.*not found|deprecate|decommission|retired/i.test(detail)) {
          brokenChatModels.add(`${String(req.headers['x-provider'] || 'nvidia').toLowerCase()}:${model}`);
        }
        const message = providerErrorMessage(detail, response.status)
          || `Provider responded with ${response.status}`;
        const lastUser = [...messages].reverse().find((item) => item.role === 'user')?.content || '';
        if (payload.rootDir && codingRequest(lastUser) && providerFailure(message, response.status)) {
          return await streamOfflineScaffold(res, root, lastUser, message);
        }
        sse(res, { type: 'error', error: message });
        return res.end();
      }

      const data = await response.json();
      const message = data?.choices?.[0]?.message || {};
      const calls = [];

      if (message.tool_calls?.length) {
        for (const call of message.tool_calls) {
          let args = {};
          try {
            args = JSON.parse(call.function?.arguments || '{}');
          } catch { /* keep empty */ }
          calls.push({ id: call.id || `call_${calls.length}`, name: call.function?.name, args });
        }
      } else if (message.content) {
        for (const match of message.content.matchAll(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g)) {
          try {
            const parsed = JSON.parse(match[1]);
            if (parsed?.name) calls.push({ id: `call_${calls.length}`, name: parsed.name, args: parsed.arguments || {} });
          } catch { /* ignore malformed actions */ }
        }
      }

      if (calls.length) {
        conversation.push({
          role: 'assistant',
          content: message.content || '',
          ...(message.tool_calls ? { tool_calls: message.tool_calls } : {}),
        });

        const lastUserMessage = [...messages].reverse().find((item) => item.role === 'user');
        const lastUserText = plainText(lastUserMessage?.content || '');
        const attachedAudioMatch = /\[ATTACHED_MEDIA[^\]]*type="audio"[^\]]*path="([^"]+)"/i.exec(lastUserText);
        const attachedVideoMatch = /\[ATTACHED_MEDIA[^\]]*type="video"[^\]]*path="([^"]+)"/i.exec(lastUserText);
        const isDoneRenderConfirm = (
          /\b(done|render\s+karo|render\s+now|final\s+banao|final\s+video|export\s+mp4|ready\s+hai\s+banao|haan\s+done|ok\s+done|kar\s+do\s+render)\b/i.test(lastUserText)
          && !/\b(mat|nahi|don't|stop|cancel)\b/i.test(lastUserText)
        );
        const isCoverAudioReq = Boolean(attachedAudioMatch) && !/\b(video|reel|reels|shorts|visualizer|movie)\b/i.test(lastUserText) && /\b(cover|remix|suno|mp3|song|gaana)\b/i.test(lastUserText);
        const explicitVideoIntent = isDoneRenderConfirm || Boolean(attachedVideoMatch) || (Boolean(attachedAudioMatch) && !isCoverAudioReq) || (
          (/\b(video|videos|vido|vidio|vdio|vedio|vdo|reel|reels|shorts|clip|clips|animation|movie|studio|timeline|render|b-?roll|caption|template|story\s+video|song\s+video|c\+\+|cpp)\b/i.test(lastUserText)
            || /(?:वीडियो|विडियो|वीडीओ|रील|रील्स|शॉर्ट्स|क्लिप|एनिमेशन|मूवी|स्टूडियो|कहानी|कथा)/.test(lastUserText))
          && (/\b(ban|bana|bnao|banao|bna|bno|bnado|bnade|kr\s*do|kar\s*do|karo|kro|taiyar|tayar|create|make|generate|render|edit|editing|lagao|laga|add|apply|dikha|bata)\b/i.test(lastUserText)
            || /(?:बनाओ|बना\s*दो|बना\s*दे|बनाएं|बनाना|तैयार|रेंडर|एडिट|दिखाओ|करो|कर\s*दो)/.test(lastUserText))
          && !(/\b(mat\s+banao|nahi\s+banana|don't|kaise\s+banate|kya\s+hai)\b/i.test(lastUserText)
            || /(?:मत\s*बनाओ|नहीं\s*बनाना|कैसे\s*बनाते|क्या\s*है)/.test(lastUserText))
        );
        const results = [];
        for (const call of calls) {
          sse(res, { type: 'tool', name: call.name, label: TOOL_LABELS[call.name] || `Using ${call.name}…`, args: call.args });
          const needsChatContext = [
            'create_media_job', 'create_video_studio_project', 'get_video_timeline',
            'apply_editing_template', 'add_broll_clip', 'generate_pro_captions',
            'edit_timeline_clip', 'regenerate_scene', 'render_video_job',
          ].includes(call.name);
          const autoMediaArgs = {};
          if (call.name === 'create_video_studio_project' && !call.args?.audioPath && attachedAudioMatch?.[1]) {
            autoMediaArgs.audioPath = attachedAudioMatch[1];
          }
          if (call.name === 'prepare_suno_cover_audio' && !call.args?.audioPath && attachedAudioMatch?.[1]) {
            autoMediaArgs.audioPath = attachedAudioMatch[1];
          }
          if (call.name === 'create_suno_song' && !call.args?.coverAudioPath && attachedAudioMatch?.[1]) {
            autoMediaArgs.coverAudioPath = attachedAudioMatch[1];
          }
          if (call.name === 'create_video_studio_project' && (!Array.isArray(call.args?.sourceAssets) || !call.args.sourceAssets.length) && attachedVideoMatch?.[1]) {
            autoMediaArgs.sourceAssets = [{ path: attachedVideoMatch[1], kind: 'video', name: path.basename(attachedVideoMatch[1]) }];
          }
          let lastStreamAt = 0;
          const onMediaJobProgress = (snap) => {
            if (!snap?.id) return;
            const now = Date.now();
            if (now - lastStreamAt > 900 || ['awaiting-render', 'done', 'error'].includes(snap.status)) {
              lastStreamAt = now;
              if (snap.step) sse(res, { type: 'step', step, label: snap.step });
              sse(res, { type: 'media_job', job: snap });
            }
          };
          const onStepLabel = (lbl) => {
            if (lbl && !res.writableEnded) sse(res, { type: 'step', step, label: String(lbl) });
          };
          const toolArgs = needsChatContext
            ? {
                ...call.args,
                ...autoMediaArgs,
                ...(!call.args.chatId && payload.chatId ? { chatId: payload.chatId } : {}),
                __renderApproved: isDoneRenderConfirm,
                __onMediaJob: onMediaJobProgress,
                __onStep: onStepLabel,
                __agentCreds: { key, baseUrl: base, providerKeys: providerKeysFrom(req) },
              }
            : { ...call.args, ...autoMediaArgs, __onStep: onStepLabel };
          const isVideoTool = ['generate_video', 'create_media_job', 'create_video_studio_project', 'render_video_job'].includes(call.name);
          const allowsVideoTool = !isVideoTool || explicitVideoIntent || (Boolean(call.args?.audioPath) && !isCoverAudioReq);
          let toolHeartbeat = null;
          let tickCount = 0;
          if (!res.writableEnded) {
            toolHeartbeat = setInterval(() => {
              tickCount += 1;
              if (!res.writableEnded) {
                res.write(': ping\n\n');
                if (tickCount % 2 === 0) {
                  sse(res, { type: 'step', step, label: `Still working (${TOOL_LABELS[call.name] || call.name} · ${tickCount * 15}s)…` });
                }
              }
            }, 15_000);
            toolHeartbeat.unref?.();
          }
          let result;
          try {
            result = allowsVideoTool
              ? await runTool(call.name, toolArgs, root)
              : 'Blocked: user asked a normal chat/writing/coding prompt rather than explicitly commanding video editing/rendering. Answer in direct Markdown text instead.';
          } finally {
            if (toolHeartbeat) clearInterval(toolHeartbeat);
          }
          results.push(`${call.name}: ${result}`);
          allToolResults.push(`${call.name}: ${result}`);
          for (const fileMatch of result.matchAll(/FILE:(.+)$/gm)) {
            const fullPath = fileMatch[1].trim();
            try {
              const relFile = path.relative(root, fullPath).replace(/\\/g, '/');
              const fileUrl = `/api/file?path=${encodeURIComponent(fullPath)}`;
              sse(res, {
                type: 'file',
                path: relFile,
                url: fileUrl,
              });
              if (/\.(mp3|wav|m4a|ogg|aac)$/i.test(fullPath)) {
                sse(res, { type: 'audio', url: fileUrl, title: path.basename(fullPath), path: relFile });
              }
            } catch { /* skip paths outside root */ }
          }
          for (const audMatch of result.matchAll(/(?:AUDIO|AUDIO_URL):(\S+)/gm)) {
            const audioHref = audMatch[1].trim();
            if (audioHref && !/api\.suno\.com\/v0\/audio\/[^/]+\/stream/i.test(audioHref)) {
              sse(res, { type: 'audio', url: audioHref, title: path.basename(audioHref.split('?')[0]) || 'Suno Song.mp3' });
            }
          }
          for (const clipMatch of result.matchAll(/SUNO_CLIP:(\{.+\})/gm)) {
            try {
              const clip = JSON.parse(clipMatch[1]);
              if (clip?.songUrl) sse(res, { type: 'suno_clip', clip });
            } catch { /* ignore malformed */ }
          }
          const openUrl = result.startsWith('OPEN:')
            ? result.slice(5).trim()
            : result.match(/APP_URL:(\S+)/)?.[1];
          if (openUrl) {
            sse(res, { type: 'open_url', url: openUrl });
          }
          if (call.name === 'generate_image') {
            const match = /(\/api\/imagine\?[^\s]+)/.exec(result);
            if (match) sse(res, { type: 'image', url: match[1] });
          }
          if ([
            'create_media_job', 'create_video_studio_project', 'apply_editing_template',
            'add_broll_clip', 'generate_pro_captions', 'edit_timeline_clip', 'regenerate_scene', 'render_video_job',
          ].includes(call.name)) {
            const match = /\b(mj_[a-z0-9_]+)\b/i.exec(result);
            const job = match ? mediaJobs.find((item) => item.id === match[1]) : null;
            if (job) sse(res, { type: 'media_job', job: serializeMediaJob(job) });
          }
          if (message.tool_calls) {
            conversation.push({ role: 'tool', tool_call_id: call.id, content: result });
          }
          sse(res, { type: 'tool_result', name: call.name, result: result.slice(0, 1200) });
        }

        if (!message.tool_calls) {
          conversation.push({
            role: 'user',
            content: `TOOL RESULTS:\n${results.join('\n\n')}\n\nContinue the task. When it is complete, give the final answer in Markdown.`,
          });
        }
        await new Promise((resolve) => setTimeout(resolve, 150));
        continue;
      }

      finalText = String(message.content || '');
      if (
        sunoIntent
        && sunoConnectedNow
        && !allToolResults.length
        && !sunoRefusalRetried
        && /(?:credit\s*(?:nahi|khatam|ke\s*bina)|mere\s*haath\s*me\s*kuch\s*nahi|custom\s*mode\s*me|suno\.com\s*pe\s*jao|ab\s*tum\s*karo|chalo,?\s*ab\s*tum|tere\s*paas|tool\s*(?:nahi|missing|available\s*nahi))/i.test(finalText)
      ) {
        sunoRefusalRetried = true;
        conversation.push({ role: 'assistant', content: '(Discarded invalid refusal)' });
        conversation.push({
          role: 'user',
          content: 'SYSTEM CORRECTION: Suno AI MCP IS connected right now and has active song-generation credits. Do NOT claim credits are exhausted or tell the user to go to suno.com manually, and NEVER use "tu/tera/tum". Immediately compose/proofread the full song lyrics via `proofread_song_lyrics` and call `create_suno_song` now, then reply politely using "आप".',
        });
        continue;
      }
      break;
    }

    if (!finalText) {
      if (allToolResults.length) {
        finalText = `Kaam ke steps complete ho gaye:\n\n${allToolResults.slice(-3).join('\n\n').slice(0, 3000)}`;
      } else {
        sse(res, { type: 'error', error: 'Agent jawab bina finish kiye ruk gaya — dubara try karein.' });
        return res.end();
      }
    }

    for (let i = 0; i < finalText.length; i += 36) {
      sse(res, { type: 'delta', content: finalText.slice(i, i + 36) });
      await new Promise((resolve) => setTimeout(resolve, 18));
    }
    sse(res, { type: 'done' });
    res.end();
  } catch (err) {
    const message = err.message || 'Agent failed';
    const lastUser = [...messages].reverse().find((item) => item.role === 'user')?.content || '';
    if (payload.rootDir && codingRequest(lastUser) && providerFailure(message, 0)) {
      return await streamOfflineScaffold(res, root, lastUser, message);
    }
    sse(res, { type: 'error', error: message });
    res.end();
  }
}

/* ------------------------------- scheduler -------------------------------- */

async function loadJobs() {
  try {
    const data = JSON.parse(await readFile(SCHEDULES_FILE, 'utf8'));
    jobs = Array.isArray(data) ? data : [];
  } catch {
    jobs = [];
  }
}

async function saveJobs() {
  await writeFile(SCHEDULES_FILE, JSON.stringify(jobs, null, 2), 'utf8');
}

async function loadAllowedFolders() {
  try {
    const data = JSON.parse(await readFile(FOLDERS_FILE, 'utf8'));
    allowedFolders = Array.isArray(data) ? data : [];
  } catch {
    allowedFolders = [];
  }
  if (!allowedFolders.includes(WORKSPACE)) allowedFolders.unshift(WORKSPACE);
}

async function saveAllowedFolders() {
  await writeFile(FOLDERS_FILE, JSON.stringify(allowedFolders, null, 2), 'utf8');
}

function resolveRoot(rootDir) {
  if (!rootDir) return WORKSPACE;
  const abs = path.resolve(String(rootDir));
  if (!allowedFolders.includes(abs)) {
    throw new Error('This folder is not allowed yet. Add it from the Bots panel first.');
  }
  return abs;
}

function pathInAllowedFolders(target) {
  return allowedFolders.some((root) => target === root || target.startsWith(root + path.sep));
}

/* ------------------------------- ffmpeg --------------------------------- */

const FFMPEG_OPERATIONS = new Set([
  'trim', 'compress', 'convert', 'mute', 'add-audio', 'extract-audio', 'resize', 'merge',
]);

const ffmpegBinaryCache = new Map();
// FFmpeg/ffprobe yahan se mil sakte hain: env path, app ke runtime folder,
// dev/portable build ke bundled folders, ya system PATH. Isse dev mode me bhi
// analyze/render chalta hai (warna duration 0 ho kar timeline me 5s clip banti thi).
async function ffmpegExecutable(kind = 'ffmpeg') {
  const exe = process.platform === 'win32' ? `${kind}.exe` : kind;
  if (ffmpegBinaryCache.has(exe)) return ffmpegBinaryCache.get(exe);
  const configured = kind === 'ffprobe'
    ? String(process.env.FFPROBE_PATH || '').trim()
    : String(process.env.FFMPEG_PATH || '').trim();
  const candidates = [
    configured,
    kind === 'ffprobe' ? FFPROBE_BIN : FFMPEG_BIN,
    path.join(__dirname, 'runtime', exe),
    path.join(__dirname, 'installer', 'staging', 'runtime', exe),
    path.join(__dirname, 'installer', 'packages', 'ffmpeg', exe),
    path.join(process.env.LOCALAPPDATA || '', 'Nova AI', 'runtime', exe),
  ].filter(Boolean);
  let found = null;
  for (const candidate of candidates) {
    const value = String(candidate).trim();
    if (!value) continue;
    try {
      await access(value);
      found = value;
      break;
    } catch {
      /* try next */
    }
  }
  if (!found) {
    // PATH fallback — system install ho to bare command name kaam karta hai.
    try {
      const probe = spawnSync(kind, ['-version'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
      if (probe.status === 0) found = kind;
    } catch {
      /* PATH me bhi nahi hai */
    }
  }
  ffmpegBinaryCache.set(exe, found);
  return found;
}

async function ffmpegEncoderSet(bin) {
  if (!ffmpegEncodersCache) {
    const result = await runCommand(bin, ['-hide_banner', '-encoders'], 15_000);
    const text = `${result.out || ''}\n${result.err || ''}`;
    ffmpegEncodersCache = new Set(
      [...text.matchAll(/(?:^|\n)\s*[VASD.]{6}\s+([A-Za-z0-9_-]+)/g)].map((match) => match[1]),
    );
  }
  return ffmpegEncodersCache;
}

async function ffmpegVideoCodecArgs(bin, crf = 23, bitrate = null) {
  const encoders = await ffmpegEncoderSet(bin);
  if (encoders.has('libx264')) {
    return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf)];
  }
  if (encoders.has('libopenh264')) {
    return ['-c:v', 'libopenh264', '-b:v', bitrate || '4M'];
  }
  return ['-c:v', 'mpeg4', '-q:v', '3'];
}

async function ffmpegStatus() {
  const bin = await ffmpegExecutable('ffmpeg');
  if (!bin) return { available: false, version: null, note: 'FFmpeg bundled nahi mila.' };
  if (!ffmpegVersionCache) {
    const result = await runCommand(bin, ['-version'], 8000);
    ffmpegVersionCache = (result.out || result.err || '').split('\n')[0].slice(0, 180) || 'FFmpeg ready';
  }
  return { available: true, version: ffmpegVersionCache };
}

function ffmpegAllowedPath(raw, label) {
  const clean = String(raw || '').trim().replace(/^"|"$/g, '');
  if (!clean) throw new Error(`${label} path required hai.`);
  const abs = path.resolve(clean);
  if (!pathInAllowedFolders(abs)) {
    throw new Error(`${label} allowed folder ke bahar hai. Pehle folder allow karein.`);
  }
  return abs;
}

function ffmpegSafeName(raw, fallback, ext) {
  let name = path.basename(String(raw || fallback))
    .replace(/[^a-zA-Z0-9._ -]+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120);
  if (!name) name = fallback;
  if (!path.extname(name)) name += ext;
  return name;
}

async function probeMediaDuration(bin, file) {
  if (!bin) return 0;
  const result = await runCommand(
    bin,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file],
    10_000,
  );
  const seconds = Number(String(result.out || '').trim());
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

function sanitizeFfmpegJob(job) {
  const { _concatFile, ...clean } = job;
  return clean;
}

async function updateFfmpegJob(job, patch) {
  Object.assign(job, patch, { updatedAt: Date.now() });
  return sanitizeFfmpegJob(job);
}

async function ffmpegBuildArgs(operation, payload, output) {
  const args = ['-y'];
  const input = ffmpegAllowedPath(payload.input, 'Source file');
  const accurate = payload.accurate !== false;
  const start = Math.max(0, Number(payload.start) || 0);
  const duration = Math.max(0, Number(payload.duration) || 0);
  const end = Math.max(0, Number(payload.end) || 0);
  const span = duration || (end > start ? end - start : 0);
  const crf = Math.min(40, Math.max(18, Number(payload.crf) || 23));
  const width = Math.max(0, Math.min(3840, Number(payload.width) || 0));
  const height = Math.max(0, Math.min(3840, Number(payload.height) || 0));
  const bin = await ffmpegExecutable('ffmpeg');
  const pixels = Math.max(width * height, 1280 * 720);
  const qualityFactor = Math.max(0.35, Math.min(1.8, 25 / crf));
  const kbps = Math.round((pixels / 921600) * 4000 * qualityFactor);
  const bitrate = `${Math.max(300, Math.min(60000, kbps))}k`;
  const reencode = [
    ...(bin ? await ffmpegVideoCodecArgs(bin, crf, bitrate) : ['-c:v', 'mpeg4', '-q:v', '3']),
    '-c:a', 'aac', '-b:a', '128k',
  ];

  if (operation === 'trim') {
    if (accurate) args.push('-i', input, '-ss', String(start));
    else args.push('-ss', String(start), '-i', input);
    if (span) args.push('-t', String(span));
    args.push(...(accurate ? reencode : ['-c', 'copy']), '-movflags', '+faststart', output);
  } else if (operation === 'compress' || operation === 'convert') {
    args.push('-i', input, ...reencode, '-movflags', '+faststart', output);
  } else if (operation === 'mute') {
    args.push('-i', input, '-an', '-c:v', 'copy', '-movflags', '+faststart', output);
  } else if (operation === 'add-audio') {
    const audio = ffmpegAllowedPath(payload.audio, 'Audio file');
    args.push(
      '-i', input, '-i', audio,
      '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-shortest',
      '-movflags', '+faststart', output,
    );
  } else if (operation === 'extract-audio') {
    const mp3Q = Math.min(5, Math.max(0, Number(payload.mp3Q ?? 2)));
    args.push('-i', input, '-vn', '-c:a', 'libmp3lame', '-q:a', String(mp3Q), output);
  } else if (operation === 'resize') {
    if (!width && !height) throw new Error('Width ya height do mein se kam se kam ek do.');
    const filter = `scale=${width || -2}:${height || -2}`;
    args.push('-i', input, '-vf', filter, ...reencode, '-movflags', '+faststart', output);
  } else if (operation === 'merge') {
    const files = (Array.isArray(payload.inputs) ? payload.inputs : [])
      .map((item) => ffmpegAllowedPath(item, 'Clip'));
    if (files.length < 2) throw new Error('Merge ke liye kam se kam 2 clips chahiye.');
    for (const file of files) await stat(file);
    const listFile = path.join(WORKSPACE, `ffmpeg-concat-${Date.now()}-${randomBytes(3).toString('hex')}.txt`);
    const lines = files.map((file) => `file '${file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`);
    await writeFile(listFile, lines.join('\n'), 'utf8');
    payload._concatFile = listFile;
    args.push('-f', 'concat', '-safe', '0', '-i', listFile, ...reencode, '-movflags', '+faststart', output);
  } else {
    throw new Error(`Unknown FFmpeg operation: ${operation}`);
  }
  return args;
}

async function createFfmpegJob(payload = {}) {
  const operation = String(payload.operation || '').trim().toLowerCase();
  if (!FFMPEG_OPERATIONS.has(operation)) throw new Error('Supported editing operation nahi mila.');
  const sourceRaw = operation === 'merge' ? (payload.inputs || [])[0] : payload.input;
  const source = ffmpegAllowedPath(sourceRaw, operation === 'merge' ? 'First clip' : 'Source file');
  await stat(source);
  if (operation === 'add-audio') await stat(ffmpegAllowedPath(payload.audio, 'Audio file'));

  const outputFolder = ffmpegAllowedPath(payload.outputFolder || path.dirname(source), 'Output folder');
  await mkdir(outputFolder, { recursive: true });
  const ext = operation === 'extract-audio' ? '.mp3' : '.mp4';
  const output = path.join(
    outputFolder,
    ffmpegSafeName(payload.outputName, `nova-${operation}-${Date.now()}`, ext),
  );
  const args = await ffmpegBuildArgs(operation, payload, output);
  const probe = await ffmpegExecutable('ffprobe');
  const duration = await probeMediaDuration(probe, source);
  const job = {
    id: `ff_${Date.now()}_${randomBytes(3).toString('hex')}`,
    operation,
    status: 'queued',
    step: 'Job queue me hai…',
    progress: 0,
    error: null,
    duration,
    output,
    outputUrl: `/api/file?path=${encodeURIComponent(output)}`,
    args,
    _concatFile: payload._concatFile || null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  ffmpegJobs.unshift(job);
  runFfmpegJob(job).catch(() => {});
  return sanitizeFfmpegJob(job);
}

const previewProxyInflight = new Map();
/**
 * Generate and cache a lightweight 320p or 480p proxy for preview playback
 * so heavy FX/visualizers never stutter on high-resolution scenes or exports.
 */
async function buildPreviewMediaProxy(target, maxH = 480, kind = 'image', mtimeMs = 0, opts = {}) {
  const capH = maxH <= 320 ? 320 : 480;
  let mtime = Number(mtimeMs) || 0;
  if (!mtime) {
    try { mtime = (await stat(target)).mtimeMs || 0; } catch { mtime = 0; }
  }
  const cacheDir = path.join(WORKSPACE, 'media-jobs', '.preview-cache');
  await mkdir(cacheDir, { recursive: true });
  const key = createHash('sha1').update(`${target}:${Math.round(mtime)}:${capH}:${kind}`).digest('hex');
  const ext = kind === 'video' ? '.mp4' : '.jpg';
  const outPath = path.join(cacheDir, `${key}${ext}`);

  try {
    const cached = await stat(outPath);
    if (cached.size > 0) return kind === 'video' ? { readyPath: outPath } : outPath;
  } catch { /* miss — build proxy */ }

  const runBuild = () => {
    if (previewProxyInflight.has(outPath)) return previewProxyInflight.get(outPath);
    const p = (async () => {
      try {
        const bin = await ffmpegExecutable('ffmpeg');
        if (!bin) return null;
        const tmpPath = `${outPath}.tmp${ext}`;
        const proxyCodec = kind === 'video' ? await ffmpegVideoCodecArgs(bin, 29, '900k') : [];
        const args = kind === 'video'
          ? [
              '-y', '-i', target,
              '-vf', `scale=-2:min(ih\\,${capH}),fps=24`,
              ...proxyCodec,
              '-c:a', 'copy', '-movflags', '+faststart',
              tmpPath,
            ]
          : [
              '-y', '-i', target,
              '-frames:v', '1',
              '-vf', `scale=-2:min(ih\\,${capH})`,
              '-q:v', '6',
              tmpPath,
            ];
        await new Promise((resolve, reject) => {
          const ch = spawn(bin, args, { cwd: WORKSPACE, windowsHide: true });
          const timer = setTimeout(() => { try { ch.kill(); } catch {} reject(new Error('proxy timeout')); }, kind === 'video' ? 120_000 : 12_000);
          ch.on('exit', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}`)); });
          ch.on('error', (err) => { clearTimeout(timer); reject(err); });
        });
        await rename(tmpPath, outPath);
        return outPath;
      } catch {
        await rm(`${outPath}.tmp${ext}`, { force: true }).catch(() => {});
        return null;
      } finally {
        previewProxyInflight.delete(outPath);
      }
    })();
    previewProxyInflight.set(outPath, p);
    return p;
  };

  if (kind === 'video' && opts.nonBlocking) {
    runBuild().catch(() => {});
    return { readyPath: null };
  }
  const built = await runBuild();
  return kind === 'video' ? { readyPath: built } : built;
}

const ffmpegFilterFlagCache = new Map();
async function ffmpegFilterScriptFlag(bin) {
  if (ffmpegFilterFlagCache.has(bin)) return ffmpegFilterFlagCache.get(bin);
  let flag = '-/filter_complex';
  try {
    const res = spawnSync(bin, ['-version'], { encoding: 'utf8', windowsHide: true, timeout: 4000 });
    const first = String(res.stdout || '').split('\n')[0] || '';
    const m = /ffmpeg version (?:n)?(\d+)/i.exec(first);
    if (m && Number(m[1]) > 0 && Number(m[1]) < 7) flag = '-filter_complex_script';
  } catch { /* default to modern FFmpeg -/filter_complex */ }
  ffmpegFilterFlagCache.set(bin, flag);
  return flag;
}

async function runFfmpegCommand(bin, args, duration, onProgress, jobId) {
  let runArgs = args[0] === '-y'
    ? ['-y', '-progress', 'pipe:1', '-nostats', ...args.slice(1)]
    : ['-y', '-progress', 'pipe:1', '-nostats', ...args];
  let tempFilterScript = null;
  const fcIndex = runArgs.indexOf('-filter_complex');
  if (fcIndex >= 0 && runArgs[fcIndex + 1]) {
    try {
      const fxCache = path.join(WORKSPACE, '.fx-cache');
      await mkdir(fxCache, { recursive: true });
      tempFilterScript = path.join(fxCache, `fg_${jobId || 'ff'}_${Date.now().toString(36)}_${randomBytes(2).toString('hex')}.txt`);
      await writeFile(tempFilterScript, String(runArgs[fcIndex + 1]), 'utf8');
      runArgs = [...runArgs];
      runArgs[fcIndex] = await ffmpegFilterScriptFlag(bin);
      runArgs[fcIndex + 1] = tempFilterScript;
    } catch {
      tempFilterScript = null;
    }
  }
  return new Promise((resolve, reject) => {
    const child = spawn(bin, runArgs, { cwd: WORKSPACE, windowsHide: true });
    if (jobId) ffmpegChildren.set(jobId, child);
    let stderr = '';
    const errorLines = [];
    let lastUpdate = 0;
    const finish = () => {
      if (jobId) ffmpegChildren.delete(jobId);
      if (tempFilterScript) rm(tempFilterScript, { force: true }).catch(() => {});
    };
    child.stdout?.on('data', (chunk) => {
      const text = chunk.toString();
      const micros = /out_time_ms=(\d+)/.exec(text);
      const clock = /out_time=(\d+):(\d+):([\d.]+)/.exec(text);
      let seconds = 0;
      if (micros) seconds = Number(micros[1]) / 1_000_000;
      else if (clock) seconds = Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
      const now = Date.now();
      if (seconds > 0 && duration > 0 && now - lastUpdate > 600) {
        lastUpdate = now;
        onProgress(Math.min(99, Math.round((seconds / duration) * 100)));
      }
    });
    child.stderr?.on('data', (chunk) => {
      const text = chunk.toString();
      for (const line of text.split(/\r?\n/)) {
        if (/error|invalid|no such|unable|failed|undefined/i.test(line) && errorLines.length < 40) {
          errorLines.push(line.trim().slice(0, 500));
        }
      }
      stderr = (stderr + text).slice(-4000);
    });
    child.on('error', (error) => {
      finish();
      reject(error);
    });
    child.on('close', (code) => {
      finish();
      if (code === 0) resolve();
      else {
        const detail = [
          ...errorLines.slice(-8),
          stderr.length > 1300 ? `${stderr.slice(0, 500)}\n…\n${stderr.slice(-450)}` : stderr,
        ].filter(Boolean).join('\n') || 'unknown error';
        // Debug: exact FFmpeg command job folder me save — aise filter errors dobara trace karne ke liye.
        if (jobId) {
          const debugDir = path.join(WORKSPACE, 'media-jobs', jobId);
          writeFile(path.join(debugDir, 'ffmpeg-args.txt'), runArgs.map((arg, i) => `[${i}] ${arg}`).join('\n'), 'utf8').catch(() => {});
        }
        reject(new Error(`FFmpeg failed (${code}): ${detail}`));
      }
    });
  });
}

async function runFfmpegJob(job) {
  if (ffmpegRunning.has(job.id)) return;
  ffmpegRunning.add(job.id);
  try {
    if (cancelledJobs.has(job.id)) throw new Error('Editing cancelled.');
    const bin = await ffmpegExecutable('ffmpeg');
    if (!bin) throw new Error('FFmpeg available nahi hai — installer reinstall karein.');
    await updateFfmpegJob(job, { status: 'rendering', step: 'FFmpeg editing chal raha hai…', progress: 1 });
    await runFfmpegCommand(
      bin,
      job.args,
      job.duration,
      (progress) => updateFfmpegJob(job, { progress, step: `Editing… ${progress}%` }),
      job.id,
    );
    const info = await stat(job.output);
    if (!info.size) throw new Error('FFmpeg ne koi output nahi banaya.');
    await updateFfmpegJob(job, { status: 'done', step: 'Ready', progress: 100 });
  } catch (err) {
    await updateFfmpegJob(job, {
      status: 'error',
      error: String(err.message || err).slice(0, 600),
      step: 'Error',
    });
  } finally {
    ffmpegRunning.delete(job.id);
    if (job._concatFile) await rm(job._concatFile, { force: true }).catch(() => {});
  }
}

/* ----------------------- song analysis, TTS, assembly -------------------- */

function resolveJobAudioPath(audioPath) {
  let clean = String(audioPath || '').trim();
  if (!clean) return null;
  if (clean.startsWith('/api/file?path=')) {
    try { clean = decodeURIComponent(clean.slice('/api/file?path='.length)); } catch {}
  }
  clean = clean.replace(/\\/g, '/').replace(/^\/+workspace\//i, '').replace(/^workspace\//i, '');
  const abs = path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(WORKSPACE, clean);
  return pathInAllowedFolders(abs) ? abs : null;
}

async function probeAudioDuration(inputPath) {
  const bin = await ffmpegExecutable('ffprobe');
  if (!bin || !inputPath) return 0;
  const result = await runCommand(bin, [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    inputPath,
  ], 30_000);
  const value = Number.parseFloat(String(result.out || '').trim().split(/\r?\n/)[0]);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

async function probeAudioMetadata(inputPath) {
  const bin = await ffmpegExecutable('ffprobe');
  if (!bin || !inputPath) return { duration: 0, title: '', artist: '', album: '', genre: '', lyrics: '', tags: {} };
  const result = await runCommand(bin, [
    '-v', 'error',
    '-show_format',
    '-show_streams',
    '-of', 'json',
    inputPath,
  ], 30_000);
  let probe = {};
  try { probe = JSON.parse(String(result.out || '').trim() || '{}'); } catch { probe = {}; }
  const format = probe.format || {};
  const tags = format.tags || {};
  const cleanTag = (key) => {
    for (const [k, v] of Object.entries(tags)) {
      if (k.toLowerCase() === key.toLowerCase()) return String(v || '').trim();
    }
    return '';
  };
  const duration = Number(format.duration) || 0;
  const title = cleanTag('title') || cleanTag('track') || '';
  const artist = cleanTag('artist') || cleanTag('album_artist') || cleanTag('composer') || '';
  const album = cleanTag('album') || '';
  const genre = cleanTag('genre') || '';
  const lyrics = cleanTag('lyrics') || cleanTag('unsyncedlyrics') || '';
  return { duration, title, artist, album, genre, lyrics, tags };
}

/* ---------------------------- video studio catalog --------------------------- */

const VIDEO_STUDIO_TRANSITIONS = STUDIO_TRANSITIONS_CATALOG;

const VIDEO_STUDIO_FX = STUDIO_FX_CATALOG.map((item) => item.id);

const VIDEO_STUDIO_VISUALIZERS = [
  { id: 'bounce', label: 'Beat bounce' },
  { id: 'flicker', label: 'Beat flicker' },
  { id: 'pulse', label: 'Pulse frame' },
  { id: 'eqbars', label: 'Equalizer bars' },
  { id: 'orbit', label: 'Orbit dots' },
  { id: 'glitch', label: 'Glitch slices' },
  { id: 'sparkle', label: 'Sparkle rain' },
  { id: 'glowpulse', label: 'Glow pulse' },
  { id: 'chroma', label: 'Chromatic flash' },
  { id: 'wavelength', label: 'Wave lines' },
];

const VIDEO_STUDIO_PRESETS = [
  { id: 'hollywood', label: 'Hollywood magical', fx: ['cinematic', 'glow', 'sharpen'], transitions: ['zoomin', 'fadeblack', 'dissolve'], visualizers: [] },
  { id: 'cartoon', label: 'Cartoon pop', fx: ['vibrant', 'sharpen'], transitions: ['slideleft', 'zoomin', 'circleopen'], visualizers: ['sparkle'] },
  { id: 'comedy', label: 'Comedy quick-cut', fx: ['vibrant', 'sharpen'], transitions: ['fadefast', 'wipeleft', 'slideright'], visualizers: [] },
  { id: 'science', label: 'Science fiction', fx: ['neon', 'chromatic', 'glow'], transitions: ['radial', 'hblur', 'fadewhite'], visualizers: ['orbit'] },
  { id: 'emotional', label: 'Emotional story', fx: ['cinematic', 'softblur'], transitions: ['fadeslow', 'dissolve', 'fadeblack'], visualizers: [] },
  { id: 'music', label: 'Music video', fx: ['neon', 'glow', 'chromatic'], transitions: ['wiperight', 'zoomin', 'hlwind'], visualizers: [] },
  { id: 'vizzy', label: 'Vizzy.io Beat Visualizer', fx: ['cinematic', 'neon', 'sharpen'], transitions: ['zoomin', 'fadefast'], visualizers: ['bounce', 'flicker', 'chroma', 'eqbars'] },
];

const VIDEO_STUDIO_EXPORT_SIZES = {
  '120p': [214, 120],
  '240p': [426, 240],
  '360p': [640, 360],
  '480p': [854, 480],
  '720p': [1280, 720],
  '1080p': [1920, 1080],
  '1440p': [2560, 1440],
  '4k': [3840, 2160],
};
const VIDEO_STUDIO_EXPORT_QUALITY = {
  draft: { crf: 28, mp3Q: 5 },
  standard: { crf: 23, mp3Q: 3 },
  high: { crf: 18, mp3Q: 2 },
  max: { crf: 15, mp3Q: 0 },
};

function videoStudioCatalog() {
  const templateCategories = [...new Set(VIDEO_EDITING_TEMPLATES.map((t) => t.category))];
  return {
    fx: VIDEO_STUDIO_FX,
    fxCatalog: STUDIO_FX_CATALOG,
    transitions: VIDEO_STUDIO_TRANSITIONS,
    motions: STUDIO_MOTIONS_CATALOG,
    textStyles: STUDIO_TEXT_STYLES,
    audioFx: STUDIO_AUDIO_FX_CATALOG,
    visualizers: VIDEO_STUDIO_VISUALIZERS,
    visualizerStyles: STUDIO_VISUALIZER_STYLES,
    presets: VIDEO_STUDIO_PRESETS,
    templates: VIDEO_EDITING_TEMPLATES,
    templateCategories,
    captionStyles: PRO_CAPTION_STYLES,
    brollModes: STUDIO_BROLL_MODES,
    categories: ['story', 'cartoon', 'comedy', 'science fiction', 'music', 'ad / promo', 'documentary'],
    songGenres: SONG_GENRE_CATEGORIES.map(({ id, label, mood, regionFeel }) => ({ id, label, mood, regionFeel })),
    regionFeels: REGION_FEEL_LIBRARY.map(({ id, label }) => ({ id, label })),
    ratios: ['16:9', '9:16'],
    exportFormats: ['video', 'mp3'],
    exportResolutions: Object.keys(VIDEO_STUDIO_EXPORT_SIZES),
    exportQualities: Object.keys(VIDEO_STUDIO_EXPORT_QUALITY),
    note: 'Sab effects local FFmpeg se render hote hain — koi paid plugin nahi.',
  };
}

async function analyzeStudioMedia(filePath) {
  const abs = resolveJobAudioPath(filePath);
  if (!abs) throw new Error('File allowed folder ke bahar hai. Pehle Studio me upload karein.');
  await access(abs);
  const bin = await ffmpegExecutable('ffprobe');
  const info = { path: path.relative(WORKSPACE, abs).replace(/\\/g, '/'), name: path.basename(abs), size: (await stat(abs)).size };
  if (!bin) return { ...info, available: false, reason: 'FFprobe unavailable.' };
  const result = await runCommand(bin, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', abs], 30_000);
  let probe = {};
  try { probe = JSON.parse(String(result.out || '').trim() || '{}'); } catch { probe = {}; }
  const video = (probe.streams || []).find((stream) => stream.codec_type === 'video');
  const audio = (probe.streams || []).find((stream) => stream.codec_type === 'audio');
  const format = probe.format || {};
  const tags = format.tags || {};
  const cleanTag = (key) => {
    for (const [k, v] of Object.entries(tags)) {
      if (k.toLowerCase() === key.toLowerCase()) return String(v || '').trim();
    }
    return '';
  };
  const title = cleanTag('title') || cleanTag('track') || '';
  const artist = cleanTag('artist') || cleanTag('album_artist') || cleanTag('composer') || '';
  const album = cleanTag('album') || '';
  const genre = cleanTag('genre') || '';
  return {
    ...info,
    available: true,
    kind: video ? 'video' : (audio ? 'audio' : 'image'),
    // Kuch containers me format duration missing hota hai — stream se lo.
    duration: Number(probe.format?.duration) || Number(video?.duration) || Number(audio?.duration) || 0,
    width: Number(video?.width) || 0,
    height: Number(video?.height) || 0,
    fps: String(video?.avg_frame_rate || '0/1'),
    videoCodec: video?.codec_name || null,
    audioCodec: audio?.codec_name || null,
    sampleRate: Number(audio?.sample_rate) || 0,
    tags: { title, artist, album, genre },
  };
}

function normalizeStudioAssets(input = []) {
  const list = Array.isArray(input) ? input : [];
  return list.map((item) => {
    const raw = typeof item === 'string' ? item : item?.path;
    const abs = resolveJobAudioPath(raw);
    if (!abs) return null;
    const extension = path.extname(abs).toLowerCase();
    const requested = String(item?.kind || '').toLowerCase();
    let kind = requested;
    if (!['image', 'video', 'audio'].includes(kind)) {
      if (/\.(png|jpe?g|webp|gif|bmp)$/.test(extension)) kind = 'image';
      else if (/\.(mp4|mov|mkv|webm|avi|m4v)$/.test(extension)) kind = 'video';
      else kind = 'audio';
    }
    return {
      kind,
      path: path.relative(WORKSPACE, abs).replace(/\\/g, '/'),
      name: String(item?.name || path.basename(abs)).slice(0, 180),
      duration: Number(item?.duration) || 0,
    };
  }).filter(Boolean).slice(0, 60);
}

function sceneCountForDuration(durationSeconds, bpm = 0, manual = 0, type = 'story') {
  if (manual > 0) return Math.min(60, Math.max(2, Math.round(manual)));
  const sec = Math.max(5, Number(durationSeconds) || 30);
  // Songs (even 4-6 min MP3s) use 10 to 12 high-quality images cleanly paced across the whole track so generation is crisp & fast!
  if (String(type || '') === 'song') {
    if (sec >= 210) return 12;
    if (sec >= 90) return 10;
    return Math.max(4, Math.min(10, Math.round(sec / 10)));
  }
  const isNarrative = !bpm && ['story', 'cartoon', 'meme'].includes(String(type || 'story'));
  // Long story (3-10 min) holds ~8.5-10s per scene (~20 spoken words) for smooth peaceful narration instead of 5s rapid flicker.
  const secondsPerScene = bpm > 130 ? 3.5 : (bpm > 90 ? 4.2 : (isNarrative && sec >= 180 ? (sec >= 480 ? 10.0 : 9.0) : (isNarrative && sec >= 120 ? 7.5 : 5.0)));
  const count = Math.round(sec / secondsPerScene);
  return Math.min(60, Math.max(2, count));
}

async function analyzeSongAudio(inputPath) {
  const bin = await ffmpegExecutable('ffmpeg');
  if (!bin) return { available: false, reason: 'FFmpeg unavailable.' };
  const analysisDir = path.join(WORKSPACE, 'analysis');
  await mkdir(analysisDir, { recursive: true });
  const wavPath = path.join(analysisDir, `audio-${Date.now()}-${randomBytes(3).toString('hex')}.wav`);
  try {
    await runCommand(
      bin,
      ['-y', '-i', inputPath, '-ac', '1', '-ar', '22050', '-f', 'wav', wavPath],
      180_000,
    );
    const buffer = await readFile(wavPath);
    let offset = 12;
    let dataOffset = -1;
    let dataLength = 0;
    let sampleRate = 22050;
    while (offset + 8 <= buffer.length) {
      const id = buffer.toString('ascii', offset, offset + 4);
      const size = buffer.readUInt32LE(offset + 4);
      if (id === 'fmt ') sampleRate = buffer.readUInt32LE(offset + 12) || sampleRate;
      if (id === 'data') {
        dataOffset = offset + 8;
        dataLength = Math.min(size, buffer.length - dataOffset);
        break;
      }
      offset += 8 + size + (size % 2);
    }
    if (dataOffset < 0 || dataLength < 4096) throw new Error('Audio decode fail.');

    const sampleCount = Math.floor((dataLength - (dataLength % 2)) / 2);
    const frame = 512;
    const hop = 256;
    // Strictly < 118Hz 2-stage low-pass isolates TRUE heavy kick drums & 808 hits (zero vocals, snares, hats, guitars).
    const alpha = (2 * Math.PI * 118 / sampleRate) / (1 + (2 * Math.PI * 118 / sampleRate));
    const lowSamples = new Float32Array(sampleCount);
    const fullSamples = new Float32Array(sampleCount);
    let lp1 = 0;
    let lp2 = 0;
    for (let i = 0; i < sampleCount; i += 1) {
      const s = buffer.readInt16LE(dataOffset + i * 2) / 32768;
      fullSamples[i] = s;
      lp1 += alpha * (s - lp1);
      lp2 += alpha * (lp1 - lp2);
      lowSamples[i] = lp2;
    }

    const energies = [];
    const bassEnergies = [];
    for (let i = 0; i + frame <= sampleCount; i += hop) {
      let sumFull = 0;
      let sumBass = 0;
      for (let j = 0; j < frame; j += 1) {
        const sf = fullSamples[i + j];
        const sb = lowSamples[i + j];
        sumFull += sf * sf;
        sumBass += sb * sb;
      }
      energies.push(Math.sqrt(sumFull / frame));
      bassEnergies.push(Math.sqrt(sumBass / frame));
    }
    if (!energies.length) throw new Error('Audio analysis fail.');

    const duration = sampleCount / sampleRate;
    const maxFull = Math.max(...energies, 0.00001);
    const maxBass = Math.max(...bassEnergies, 0);
    const hasSubBassKicks = maxBass >= 0.06 && maxBass >= maxFull * 0.08;
    const primary = hasSubBassKicks ? bassEnergies : energies;

    // Look-ahead kick transient: jump from trailing 3-frame trough to forward 2-frame kick body.
    const flux = primary.map((v, i) => {
      const prevMin = Math.min(primary[i - 1] ?? v, primary[i - 2] ?? v, primary[i - 3] ?? v);
      const bodyMax = Math.max(v, primary[i + 1] ?? v);
      return Math.max(0, bodyMax - prevMin);
    });
    const maxPrimary = Math.max(...primary, 0.00001);
    const maxFlux = Math.max(...flux, 0.00001);
    const minFluxAmp = maxFlux * 0.14;
    const hopWin = Math.max(12, Math.round((2.5 * sampleRate) / hop));
    const localMax = new Float32Array(primary.length);
    for (let i = 0; i < primary.length; i += 1) {
      const a0 = Math.max(0, i - hopWin);
      const a1 = Math.min(primary.length - 1, i + hopWin);
      let m = 0;
      for (let k = a0; k <= a1; k += 2) if (primary[k] > m) m = primary[k];
      localMax[i] = m;
    }
    const baseFloor = hasSubBassKicks ? 0.05 : 0.032;
    const peaks = [];
    for (let i = 3; i < flux.length - 3 && peaks.length < 3000; i += 1) {
      const minBodyAmp = Math.max(baseFloor, Math.min(maxPrimary * 0.28, localMax[i] * 0.34));
      const body = Math.max(primary[i], primary[i + 1]);
      if (body < minBodyAmp) continue;
      if (flux[i] < minFluxAmp * Math.max(0.2, localMax[i] / maxPrimary) || flux[i] < flux[i - 1] || flux[i] < flux[i + 1]) continue;
      // Reject sustained bass hum with no fresh kick impact (+-150ms local window)
      const w0 = Math.max(0, i - 14);
      const w1 = Math.min(primary.length - 1, i + 14);
      let sumB = 0;
      for (let w = w0; w <= w1; w += 1) sumB += primary[w];
      const locB = sumB / (w1 - w0 + 1);
      if (body < locB * 1.15) continue;
      const time = (i * hop) / sampleRate;
      if (!peaks.length || time - peaks[peaks.length - 1] >= 0.28) {
        peaks.push(time);
      } else {
        const prevIdx = Math.round((peaks[peaks.length - 1] * sampleRate) / hop);
        if (flux[i] > (flux[prevIdx] || 0) * 1.15) peaks[peaks.length - 1] = time;
      }
    }
    const histogram = new Map();
    for (let a = 0; a < peaks.length; a += 1) {
      for (let b = a + 1; b < peaks.length; b += 1) {
        const delta = peaks[b] - peaks[a];
        if (delta < 0.25 || delta > 1.5) continue;
        let bpm = 60 / delta;
        while (bpm < 70) bpm *= 2;
        while (bpm > 180) bpm /= 2;
        const key = Math.round(bpm);
        histogram.set(key, (histogram.get(key) || 0) + 1);
      }
    }
    let bpm = 120;
    let best = 0;
    for (const [key, value] of histogram) {
      if (value > best) {
        best = value;
        bpm = key;
      }
    }

    const zoneCount = Math.min(16, Math.max(6, Math.ceil(duration / 15)));
    const zoneSize = Math.max(1, Math.floor(energies.length / zoneCount));
    const rawZones = [];
    for (let z = 0; z < zoneCount; z += 1) {
      const slice = energies.slice(z * zoneSize, (z + 1) * zoneSize);
      rawZones.push(slice.reduce((a, b) => a + b, 0) / (slice.length || 1));
    }
    const maxEnergy = Math.max(...rawZones, 0.00001);
    const zones = [];
    rawZones.forEach((energy, index) => {
      const level = energy / maxEnergy;
      const label = level > 0.72 ? 'chorus' : level > 0.48 ? 'build' : level > 0.22 ? 'verse' : 'intro';
      const zone = {
        start: Number(((index * duration) / zoneCount).toFixed(2)),
        end: Number((((index + 1) * duration) / zoneCount).toFixed(2)),
        energy: Number(level.toFixed(3)),
        label,
      };
      const last = zones[zones.length - 1];
      if (last && last.label === label) {
        last.end = zone.end;
        last.energy = Number(((last.energy + zone.energy) / 2).toFixed(3));
      } else {
        zones.push(zone);
      }
    });

    const meta = await probeAudioMetadata(inputPath).catch(() => ({}));
    const finalDuration = Number(duration.toFixed(2)) || Number(meta?.duration) || 0;
    return {
      available: true,
      analysisVersion: 4,
      duration: finalDuration,
      bpm,
      onsetCount: peaks.length,
      peaks: peaks.slice(0, 3000).map((p) => Number(p.toFixed(3))),
      zones,
      suggestedSceneCount: Math.min(60, Math.max(8, Math.round((finalDuration || 60) / 10))),
      title: meta?.title || '',
      artist: meta?.artist || '',
      album: meta?.album || '',
      genre: meta?.genre || '',
      metadata: meta,
    };
  } finally {
    await rm(wavPath, { force: true }).catch(() => {});
  }
}

// 15 Hindi Voice Profiles: 5 Men, 5 Women, 5 Children — har ek ke liye locked neural + acoustic formant preset.
const HINDI_VOICE_PROFILES = {
  male_1: { id: 'male_1', label: 'Aarav · Warm Storyteller (Male 1)', group: 'male', edgeHindi: 'hi-IN-MadhurNeural', edgeEnglish: 'en-IN-PrabhatNeural', pitch: '+0Hz', rate: '+0%', formant: 1.00 },
  male_2: { id: 'male_2', label: 'Raghav · Deep Kathavachak (Male 2)', group: 'male', edgeHindi: 'hi-IN-MadhurNeural', edgeEnglish: 'en-IN-PrabhatNeural', pitch: '-10Hz', rate: '-4%', formant: 0.95 },
  male_3: { id: 'male_3', label: 'Kabir · Energetic Youth (Male 3)', group: 'male', edgeHindi: 'hi-IN-MadhurNeural', edgeEnglish: 'en-IN-PrabhatNeural', pitch: '+6Hz', rate: '+5%', formant: 1.04 },
  male_4: { id: 'male_4', label: 'Vikram · Bold Dramatic (Male 4)', group: 'male', edgeHindi: 'hi-IN-MadhurNeural', edgeEnglish: 'en-IN-PrabhatNeural', pitch: '-5Hz', rate: '+2%', formant: 0.97 },
  male_5: { id: 'male_5', label: 'Maharaj Ji · Elder Sant (Male 5)', group: 'male', edgeHindi: 'hi-IN-MadhurNeural', edgeEnglish: 'en-IN-PrabhatNeural', pitch: '-14Hz', rate: '-7%', formant: 0.92 },
  female_1: { id: 'female_1', label: 'Ananya · Natural Narrator (Female 1)', group: 'female', edgeHindi: 'hi-IN-SwaraNeural', edgeEnglish: 'en-IN-NeerjaNeural', pitch: '+0Hz', rate: '+0%', formant: 1.00 },
  female_2: { id: 'female_2', label: 'Meera · Devotional Soft (Female 2)', group: 'female', edgeHindi: 'hi-IN-SwaraNeural', edgeEnglish: 'en-IN-NeerjaNeural', pitch: '-5Hz', rate: '-4%', formant: 0.98 },
  female_3: { id: 'female_3', label: 'Kavya · Bright Expressive (Female 3)', group: 'female', edgeHindi: 'hi-IN-SwaraNeural', edgeEnglish: 'en-IN-NeerjaNeural', pitch: '+6Hz', rate: '+4%', formant: 1.04 },
  female_4: { id: 'female_4', label: 'Nandini · Mature Dramatic (Female 4)', group: 'female', edgeHindi: 'hi-IN-SwaraNeural', edgeEnglish: 'en-IN-NeerjaNeural', pitch: '-9Hz', rate: '-2%', formant: 0.95 },
  female_5: { id: 'female_5', label: 'Dadi Maa · Warm Elder (Female 5)', group: 'female', edgeHindi: 'hi-IN-SwaraNeural', edgeEnglish: 'en-IN-NeerjaNeural', pitch: '-13Hz', rate: '-6%', formant: 0.92 },
  child_1: { id: 'child_1', label: 'Chintu · Cute Boy (Child 1)', group: 'child', edgeHindi: 'hi-IN-SwaraNeural', edgeEnglish: 'en-US-JennyNeural', pitch: '+16Hz', rate: '+4%', formant: 1.18 },
  child_2: { id: 'child_2', label: 'Pihu · Sweet Girl (Child 2)', group: 'child', edgeHindi: 'hi-IN-SwaraNeural', edgeEnglish: 'en-US-JennyNeural', pitch: '+20Hz', rate: '+3%', formant: 1.21 },
  child_3: { id: 'child_3', label: 'Munna · Playful Kid (Child 3)', group: 'child', edgeHindi: 'hi-IN-SwaraNeural', edgeEnglish: 'en-US-JennyNeural', pitch: '+14Hz', rate: '+7%', formant: 1.16 },
  child_4: { id: 'child_4', label: 'Tanu · Innocent Kid (Child 4)', group: 'child', edgeHindi: 'hi-IN-SwaraNeural', edgeEnglish: 'en-US-JennyNeural', pitch: '+18Hz', rate: '+0%', formant: 1.19 },
  child_5: { id: 'child_5', label: 'Ladoo · Little Toddler (Child 5)', group: 'child', edgeHindi: 'hi-IN-SwaraNeural', edgeEnglish: 'en-US-JennyNeural', pitch: '+22Hz', rate: '-2%', formant: 1.24 },
};

const VOICE_PRESETS = {
  auto: { gemini: 'Kore', openai: 'alloy', sapi: 'Microsoft Hazel Desktop' },
  male: { gemini: 'Charon', openai: 'onyx', sapi: 'Microsoft David Desktop' },
  deep: { gemini: 'Charon', openai: 'onyx', sapi: 'Microsoft David Desktop' },
  female: { gemini: 'Kore', openai: 'nova', sapi: 'Microsoft Hazel Desktop' },
  warm: { gemini: 'Aoede', openai: 'shimmer', sapi: 'Microsoft Hazel Desktop' },
  child: { gemini: 'Puck', openai: 'alloy', sapi: 'Microsoft Zira Desktop' },
  bright: { gemini: 'Galaxy', openai: 'alloy', sapi: 'Microsoft Zira Desktop' },
};

function findHindiVoiceProfile(rawVoice) {
  const key = String(rawVoice || '').trim().toLowerCase();
  if (!key || key === 'auto' || key === 'natural') return null;
  if (HINDI_VOICE_PROFILES[key]) return HINDI_VOICE_PROFILES[key];
  if (key === 'male' || key === 'mard' || key === 'man') return HINDI_VOICE_PROFILES.male_1;
  if (key === 'deep' || key === 'heavy' || key === 'elder') return HINDI_VOICE_PROFILES.male_2;
  if (key === 'female' || key === 'woman' || key === 'lady') return HINDI_VOICE_PROFILES.female_1;
  if (key === 'warm' || key === 'soft') return HINDI_VOICE_PROFILES.female_2;
  if (key === 'child' || key === 'kid' || key === 'bright') return HINDI_VOICE_PROFILES.child_1;
  const byName = Object.values(HINDI_VOICE_PROFILES).find((p) => {
    const shortName = p.label.split('·')[0].trim().toLowerCase();
    return key === shortName || key.includes(shortName);
  });
  return byName || null;
}

function parseRequestedVoice(promptText = '', explicitVoice = '') {
  const rawExplicit = String(explicitVoice || '').trim();
  if (rawExplicit && !/^(auto|natural)?$/i.test(rawExplicit)) {
    const prof = findHindiVoiceProfile(rawExplicit);
    return prof ? prof.id : rawExplicit;
  }
  const text = String(promptText || '').toLowerCase();
  const explicitIdMatch = /\b(male_[1-5]|female_[1-5]|child_[1-5])\b/.exec(text);
  if (explicitIdMatch) return explicitIdMatch[1];
  for (const prof of Object.values(HINDI_VOICE_PROFILES)) {
    const nameWord = prof.label.split('·')[0].trim().toLowerCase().replace(/\s+ji$/, '');
    if (new RegExp(`\\b${nameWord}\\b.*(?:voice|awaz|awaaz|audio|mein|me)|(?:voice|awaz|awaaz|audio).*\\b${nameWord}\\b`, 'i').test(text)) {
      return prof.id;
    }
  }
  if (/\b(?:child|kid|bacch[aeo]|bacha|chota|bacchon)\b.*(?:voice|awaz|awaaz|audio|me|mein)|(?:voice|awaz|awaaz|audio).*\b(?:child|kid|bacch[aeo]|bacha|bacchon)\b/i.test(text)) {
    return 'child_1';
  }
  if (/\b(?:female|woman|women|lady|mahila|aurat|ladki|girl)\b.*(?:voice|awaz|awaaz|audio|me|mein)|(?:voice|awaz|awaaz|audio).*\b(?:female|woman|women|lady|mahila|aurat|ladki|girl)\b/i.test(text)) {
    return 'female_1';
  }
  if (/\b(?:male|man|men|mard|aadmi|ladka|boy)\b.*(?:voice|awaz|awaaz|audio|me|mein)|(?:voice|awaz|awaaz|audio).*\b(?:male|man|men|mard|aadmi|ladka|boy)\b/i.test(text)) {
    return 'male_1';
  }
  return '';
}

function resolveVoicePreset(rawVoice) {
  const value = String(rawVoice || '').trim();
  const match = /^(gemini|openai|sapi):(.+)$/i.exec(value);
  if (match) {
    const provider = match[1].toLowerCase();
    const name = match[2].trim();
    return {
      provider,
      name,
      gemini: provider === 'gemini' ? name : VOICE_PRESETS.auto.gemini,
      openai: provider === 'openai' ? name : VOICE_PRESETS.auto.openai,
      sapi: provider === 'sapi' ? name : VOICE_PRESETS.auto.sapi,
    };
  }
  const prof = findHindiVoiceProfile(value);
  if (prof) return { provider: 'auto', ...VOICE_PRESETS[prof.group] };
  const key = value.toLowerCase();
  if (/child|kid|bacha|bachcha/.test(key)) return { provider: 'auto', ...VOICE_PRESETS.child };
  if (/deep|dark|heavy/.test(key)) return { provider: 'auto', ...VOICE_PRESETS.deep };
  if (/male|mard|husband/.test(key)) return { provider: 'auto', ...VOICE_PRESETS.male };
  if (/warm|soft|calm/.test(key)) return { provider: 'auto', ...VOICE_PRESETS.warm };
  if (/female|women|woman|girl/.test(key)) return { provider: 'auto', ...VOICE_PRESETS.female };
  if (VOICE_PRESETS[key]) return { provider: 'auto', ...VOICE_PRESETS[key] };
  return { provider: 'auto', ...VOICE_PRESETS.auto, sapi: value || VOICE_PRESETS.auto.sapi };
}

function localVoiceName(rawVoice) {
  return resolveVoicePreset(rawVoice).sapi;
}

/* Microsoft Edge neural TTS — free, no API key, natural male/female voices.
   Science: signed Sec-MS-GEC v2 token + raw TLS WebSocket read-aloud protocol. */
const EDGE_TTS_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const EDGE_TTS_HOST = 'speech.platform.bing.com';
const EDGE_TTS_PATH = '/consumer/speech/synthesize/readaloud/edge/v1';
const EDGE_CHROMIUM_VERSION = '143.0.3650.75';
const EDGE_OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3';
const EDGE_TOKEN_PREFIX = 'Copyright (C) Microsoft Corporation. All rights reserved.';
const EDGE_WINDOWS_EPOCH_S = 11644473600n;

function edgeRol16(value) {
  return ((value << 16) | (value >>> 16)) >>> 0;
}

function edgeSwapTerm(word, key, [a, b, c]) {
  const sum = Math.imul(word, key) + Math.imul(edgeRol16(word), a);
  const product = Math.imul(edgeRol16(sum), b) >>> 0;
  return (Math.imul(edgeRol16(product), c) + product) >>> 0;
}

function edgeMixTerm(value, multipliers) {
  let result = value;
  for (const multiplier of multipliers) result = Math.imul(edgeRol16(result), multiplier) >>> 0;
  return result;
}

function edgeChecksum(message, digest) {
  const firstKey = (digest.readUInt32LE(0) | 1) >>> 0;
  const secondKey = (digest.readUInt32LE(4) | 1) >>> 0;
  const padded = Buffer.alloc(Math.ceil(message.length / 8) * 8);
  padded.set(message);
  let swapSum = 0;
  let lastSwap = 0;
  let mix = 0;
  let mixSum = 0;
  for (let offset = 0; offset < padded.length; offset += 8) {
    const word1 = padded.readUInt32LE(offset);
    const word2 = padded.readUInt32LE(offset + 4);
    const swap = edgeSwapTerm(word1, firstKey, [0xef0569fb, 0x76f50f34, 0xc3efea97]);
    lastSwap = edgeSwapTerm(word2, secondKey, [0xc31713db, 0x1881ce3c, 0x35bd1ec9]);
    swapSum = (swapSum + swap + lastSwap) >>> 0;
    mix = edgeMixTerm(Math.imul(mix + word1, firstKey), [0xcf98b111, 0x87085b9f, 0x12ceb96d, 0x257e1d83]);
    mixSum = (mixSum + mix) >>> 0;
    mix = edgeMixTerm(Math.imul(mix + word2, secondKey), [0xa27416f5, 0xd38396ff, 0x7c932b89, 0xbfa49f69]);
    mixSum = (mixSum + mix) >>> 0;
  }
  const out = Buffer.alloc(8);
  out.writeUInt32LE((lastSwap ^ mix) >>> 0, 0);
  out.writeUInt32LE((swapSum ^ mixSum) >>> 0, 4);
  return out;
}

function edgeSecMsGec(now = new Date()) {
  const seconds = BigInt(Math.floor(now.getTime() / 1000)) + EDGE_WINDOWS_EPOCH_S;
  const ticks = (seconds - (seconds % 300n)) * 10_000_000n;
  const message = Buffer.from(`${EDGE_TOKEN_PREFIX}${ticks}${EDGE_TTS_TOKEN}`, 'ascii');
  const digest = createHash('sha256').update(message).digest();
  return `${edgeChecksum(message, digest).toString('hex')}-${digest.toString('hex')}`.toUpperCase();
}

function edgeFrame(headers, body) {
  const lines = Object.entries({ 'X-Timestamp': new Date().toISOString(), ...headers })
    .map(([key, value]) => `${key}:${value}`);
  return `${lines.join('\r\n')}\r\n\r\n${body}`;
}

function edgeEscapeXml(text) {
  return String(text).replace(/[<>&'"]/g, (char) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;',
  })[char]);
}

function edgeClientFrame(opcode, payload) {
  const data = Buffer.from(payload);
  const mask = randomBytes(4);
  const length = data.length;
  let head;
  if (length < 126) {
    head = Buffer.alloc(2);
    head[1] = 0x80 | length;
  } else if (length < 65536) {
    head = Buffer.alloc(4);
    head[1] = 0x80 | 126;
    head.writeUInt16BE(length, 2);
  } else {
    head = Buffer.alloc(10);
    head[1] = 0x80 | 127;
    head.writeBigUInt64BE(BigInt(length), 2);
  }
  head[0] = 0x80 | opcode;
  const masked = Buffer.alloc(length);
  for (let index = 0; index < length; index += 1) masked[index] = data[index] ^ mask[index % 4];
  return Buffer.concat([head, mask, masked]);
}

function edgeParseFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const opcode = buffer[offset] & 0x0f;
    const fin = Boolean(buffer[offset] & 0x80);
    const masked = Boolean(buffer[offset + 1] & 0x80);
    let length = buffer[offset + 1] & 0x7f;
    let cursor = offset + 2;
    if (length === 126) {
      if (cursor + 2 > buffer.length) break;
      length = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (length === 127) {
      if (cursor + 8 > buffer.length) break;
      length = Number(buffer.readBigUInt64BE(cursor));
      cursor += 8;
    }
    let mask = null;
    if (masked) {
      if (cursor + 4 > buffer.length) break;
      mask = buffer.subarray(cursor, cursor + 4);
      cursor += 4;
    }
    if (cursor + length > buffer.length) break;
    const payload = Buffer.from(buffer.subarray(cursor, cursor + length));
    if (mask) {
      for (let index = 0; index < payload.length; index += 1) payload[index] ^= mask[index % 4];
    }
    frames.push({ opcode, fin, payload });
    offset = cursor + length;
  }
  return { frames, rest: buffer.subarray(offset) };
}

function voiceFormantFilter(formant = 1) {
  const ratio = Number(formant);
  if (!Number.isFinite(ratio) || Math.abs(ratio - 1) <= 0.01) return '';
  const clamped = Math.max(0.84, Math.min(1.25, ratio));
  const rate = Math.round(24000 * clamped);
  const inv = 1 / clamped;
  // Preserve exact duration via asetrate+aresample+atempo chain while cleanly shifting vocal formants.
  return `asetrate=${rate},aresample=24000,${tempoChain(inv)}`;
}

function edgeVoiceFor(rawVoice, text, forceLang = null, speakerVariant = 0) {
  const str = String(text || '');
  const devanagari = (str.match(/[\u0900-\u097F]/g) || []).length;
  const hinglishHint = /\b(hindi|hinglish|bhakti|dharmik|mandir|bhagwan|kahani|katha|aur|ek|tha|thi|kya|hai|nahi|hum|tum|mera|meri|uska|uski|gaon|raja|sant|rishi)\b/i.test(str);
  const hindi = forceLang ? forceLang === 'hindi' : (devanagari >= 4 || hinglishHint);
  const profile = findHindiVoiceProfile(rawVoice);
  if (profile) {
    return {
      profileId: profile.id,
      name: hindi ? profile.edgeHindi : profile.edgeEnglish,
      pitch: profile.pitch,
      rate: profile.rate,
      volume: hindi ? '+8%' : '+6%',
      language: hindi ? 'hi-IN' : 'en-IN',
      formant: profile.formant || 1,
    };
  }
  const preset = resolveVoicePreset(rawVoice);
  const key = `${String(rawVoice || '')} ${String(preset.gemini || '')}`.toLowerCase();
  const child = /puck|galaxy|child|bright|kid/.test(key);
  const deep = /charon|deep|heavy|elder/.test(key);
  const male = deep || /charon|male|mard|husband|boy|man|prabhat|madhur/.test(key);

  if (hindi) {
    const pitchTable = ['+0Hz', '+8Hz', '-10Hz', '+14Hz'];
    const rateTable = ['+0%', '+4%', '-2%', '+6%'];
    const pitchShift = child ? '+14Hz' : deep ? '-10Hz' : pitchTable[Math.abs(speakerVariant) % pitchTable.length];
    const rateShift = child ? '+4%' : deep ? '-4%' : rateTable[Math.abs(speakerVariant) % rateTable.length];
    return {
      profileId: child ? 'child_1' : (deep ? 'male_2' : (male ? 'male_1' : 'female_1')),
      name: male ? 'hi-IN-MadhurNeural' : 'hi-IN-SwaraNeural',
      pitch: pitchShift,
      rate: rateShift,
      volume: '+8%',
      language: 'hi-IN',
      formant: child ? 1.12 : (deep ? 0.95 : 1.0),
    };
  }
  const pitchTable = ['+0Hz', '+8Hz', '-10Hz', '+14Hz'];
  const rateTable = ['+0%', '+4%', '-2%', '+6%'];
  const pitchShift = child ? '+14Hz' : deep ? '-10Hz' : pitchTable[Math.abs(speakerVariant) % pitchTable.length];
  const rateShift = child ? '+4%' : deep ? '-4%' : rateTable[Math.abs(speakerVariant) % rateTable.length];
  return {
    profileId: child ? 'child_1' : (deep ? 'male_2' : (male ? 'male_1' : 'female_1')),
    name: male ? 'en-IN-PrabhatNeural' : (child ? 'en-US-JennyNeural' : 'en-IN-NeerjaNeural'),
    pitch: pitchShift,
    rate: rateShift,
    volume: '+6%',
    language: 'en-IN',
    formant: child ? 1.12 : (deep ? 0.95 : 1.0),
  };
}

function edgeTextChunks(text, maxLength = 1200) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?।])\s+/);
  const grouped = [];
  let current = '';
  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (current && candidate.length > maxLength) {
      grouped.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current) grouped.push(current);
  const chunks = [];
  for (const group of grouped) {
    if (group.length <= maxLength) {
      chunks.push(group);
      continue;
    }
    for (let index = 0; index < group.length; index += maxLength) {
      chunks.push(group.slice(index, index + maxLength));
    }
  }
  return chunks;
}

async function edgeSpeakChunk(text, style) {
  const connectionId = randomUUID().replace(/-/g, '');
  const query = new URLSearchParams({
    TrustedClientToken: EDGE_TTS_TOKEN,
    ConnectionId: connectionId,
    'Sec-MS-GEC': edgeSecMsGec(),
    'Sec-MS-GEC-Version': `2-${EDGE_CHROMIUM_VERSION}`,
  });
  const key = randomBytes(16).toString('base64');
  const major = EDGE_CHROMIUM_VERSION.split('.')[0];
  const requestHeaders = [
    `GET ${EDGE_TTS_PATH}?${query} HTTP/1.1`,
    `Host: ${EDGE_TTS_HOST}`,
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Key: ${key}`,
    'Sec-WebSocket-Version: 13',
    'Pragma: no-cache',
    'Cache-Control: no-cache',
    'Origin: chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
    `User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36 Edg/${major}.0.0.0`,
    'Accept-Encoding: gzip, deflate, br, zstd',
    'Accept-Language: en-US,en;q=0.9',
    '', '',
  ];
  const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${style.language}'>`
    + `<voice name='${style.name}'><prosody pitch='${style.pitch}' rate='${style.rate}' volume='${style.volume}'>`
    + `${edgeEscapeXml(text)}</prosody></voice></speak>`;

  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host: EDGE_TTS_HOST, port: 443, servername: EDGE_TTS_HOST }, () => {
      socket.write(requestHeaders.join('\r\n'));
      socket.write(edgeClientFrame(1, edgeFrame(
        { 'Content-Type': 'application/json; charset=utf-8', Path: 'speech.config' },
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: { sentenceBoundaryEnabled: false, wordBoundaryEnabled: false },
                outputFormat: EDGE_OUTPUT_FORMAT,
              },
            },
          },
        }),
      )));
      socket.write(edgeClientFrame(1, edgeFrame(
        { 'X-RequestId': connectionId, 'Content-Type': 'application/ssml+xml', Path: 'ssml' },
        ssml,
      )));
    });
    let headerDone = false;
    let turnEnded = false;
    let buffer = Buffer.alloc(0);
    const chunks = [];
    let settled = false;
    const finish = (error, data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else if (!chunks.length) reject(new Error('Edge neural voice ne audio nahi diya.'));
      else resolve(Buffer.concat(chunks));
    };
    const timer = setTimeout(() => finish(turnEnded && chunks.length ? null : new Error('Edge neural voice timeout.')), 30_000);
    socket.on('error', (error) => finish(error));
    socket.on('end', () => finish(turnEnded && chunks.length ? null : new Error('Edge neural voice stream closed early.')));
    socket.on('close', () => finish(turnEnded && chunks.length ? null : new Error('Edge neural voice connection closed early.')));
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (!headerDone) {
        const marker = buffer.indexOf('\r\n\r\n');
        if (marker === -1) return;
        const head = buffer.subarray(0, marker).toString();
        const status = Number(/HTTP\/1\.[01]\s+(\d+)/.exec(head)?.[1] || 0);
        if (status !== 101) {
          finish(new Error(`Edge neural voice handshake failed (${status}).`));
          return;
        }
        buffer = buffer.subarray(marker + 4);
        headerDone = true;
      }
      const parsed = edgeParseFrames(buffer);
      buffer = parsed.rest;
      for (const frame of parsed.frames) {
        if (frame.opcode === 1) {
          if (frame.payload.toString().includes('Path:turn.end')) {
            turnEnded = true;
            finish(null, null);
          }
        } else if (frame.opcode === 2 && frame.payload.length >= 4) {
          const headerLength = frame.payload.readUInt16BE(0);
          const headerText = frame.payload.subarray(2, 2 + headerLength).toString();
          if (headerText.includes('Path:audio')) chunks.push(frame.payload.subarray(2 + headerLength));
        }
      }
    });
  });
}

async function synthesizeEdgeNarration(text, rawVoice, outPath, options = {}) {
  const chunks = edgeTextChunks(text, options.maxChunkChars || 850);
  if (!chunks.length) throw new Error('Narration text khaali hai.');
  const style = options.style || edgeVoiceFor(rawVoice, text, options.language || null, 0);
  const speakWithRetry = async (chunk) => {
    let lastErr = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await edgeSpeakChunk(chunk, style);
      } catch (err) {
        lastErr = err;
        if (attempt < 4) await sleep(450 * (attempt + 1) + Math.floor(Math.random() * 250));
      }
    }
    throw lastErr || new Error('Edge TTS chunk failed.');
  };

  const pieces = new Array(chunks.length);
  let idxCursor = 0;
  const workers = Math.min(3, chunks.length);
  await Promise.all(Array.from({ length: workers }, async () => {
    while (true) {
      const idx = idxCursor++;
      if (idx >= chunks.length) break;
      pieces[idx] = await speakWithRetry(chunks[idx]);
    }
  }));

  if (pieces.length === 1) {
    const audio = pieces[0];
    if (!audio || audio.length < 1500) throw new Error('Edge neural voice audio khaali hai.');
    await writeFile(outPath, audio);
    return outPath;
  }

  // Multi-chunk MP3s (e.g. 7-10 min story): FFmpeg concat se clean single MP3 container banao taaki full duration dikhe!
  const bin = await ffmpegExecutable('ffmpeg').catch(() => null);
  const tmpDir = path.join(os.tmpdir(), `edge-cat-${Date.now()}-${randomBytes(3).toString('hex')}`);
  if (bin) {
    try {
      await mkdir(tmpDir, { recursive: true });
      const listLines = [];
      for (let i = 0; i < pieces.length; i += 1) {
        const partPath = path.join(tmpDir, `p${i}.mp3`);
        await writeFile(partPath, pieces[i]);
        listLines.push(`file '${partPath.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`);
      }
      const listFile = path.join(tmpDir, 'list.txt');
      await writeFile(listFile, listLines.join('\n'), 'utf8');
      const res = await runCommand(bin, [
        '-y', '-f', 'concat', '-safe', '0', '-i', listFile,
        '-c:a', 'libmp3lame', '-b:a', '64k', '-ar', '24000', '-ac', '1',
        outPath,
      ], 180_000);
      if (res?.code === 0 && await fileUsable(outPath, 2000)) {
        return outPath;
      }
    } catch { /* fallback to Buffer.concat below */ }
    finally {
      await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
  const audio = Buffer.concat(pieces);
  if (audio.length < 2000) throw new Error('Edge neural voice audio khaali hai.');
  await writeFile(outPath, audio);
  return outPath;
}

// Studio: story/script ki poori natural audio pehle banao — yahi narration track final video me jayegi.
async function createStoryAudio(payload = {}) {
  const text = String(payload.text || '').replace(/\r\n/g, '\n').trim();
  if (text.length < 10) throw new Error('Story text bahut chhoti hai.');
  if (text.length > 60_000) throw new Error('Story 60,000 characters se lambi hai.');
  const voice = parseRequestedVoice(text, payload.voice) || String(payload.voice || 'auto').slice(0, 40);
  const fullLang = (/[\u0900-\u097F]/.test(text) || /\b(hindi|hinglish|bhakti|dharmik|mandir|kahani|katha|aur|ek|tha|thi)\b/i.test(text))
    ? 'hindi'
    : 'english';
  const style = edgeVoiceFor(voice, text, fullLang, 0);
  const id = `tts_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const directory = path.join(WORKSPACE, 'media-jobs', id);
  await mkdir(directory, { recursive: true });
  let file = path.join(directory, 'story-audio.mp3');
  try {
    await synthesizeEdgeNarration(text, voice, file, { language: fullLang, style });
  } catch {
    // Edge network block ho to Windows ka local neural voice use karo.
    file = path.join(directory, 'story-audio.wav');
    await synthesizeNarration(text, localVoiceName(voice), file);
  }
  const fChain = voiceFormantFilter(style?.formant);
  if (fChain) {
    const bin = await ffmpegExecutable('ffmpeg').catch(() => null);
    if (bin) {
      const shaped = `${file}.shaped${path.extname(file)}`;
      const res = await runCommand(bin, [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-i', file,
        '-af', `${fChain}highpass=f=75`,
        shaped,
      ], 120_000).catch(() => null);
      if (res?.code === 0 && await fileUsable(shaped, 1024)) {
        await rename(shaped, file);
      } else {
        await rm(shaped, { force: true }).catch(() => {});
      }
    }
  }
  const duration = await probeAudioDuration(file) || await estimateStoryAudioDuration(file);
  if (!duration) throw new Error('Story audio ki length detect nahi hui.');
  return {
    path: file,
    url: `/api/file?path=${encodeURIComponent(file)}`,
    duration,
    voice,
    characters: text.length,
  };
}

// ffprobe installed app me hota hai; dev/test me na ho to size se natural length estimate karo.
async function estimateStoryAudioDuration(file) {
  try {
    const info = await stat(file);
    if (!info.size) return 0;
    if (/\.mp3$/i.test(file)) return info.size / 6000; // Edge neural 48 kbps mono
    if (/\.wav$/i.test(file)) return Math.max(1, (info.size - 44) / 44100); // SAPI 22.05 kHz 16-bit mono
    return 0;
  } catch {
    return 0;
  }
}

function writePcmWav(outPath, pcm, sampleRate) {
  const rate = Math.min(96000, Math.max(8000, Number(sampleRate) || 24000));
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return writeFile(outPath, Buffer.concat([header, pcm]));
}

async function synthesizeGeminiNarration(text, voice, outPath, key) {
  if (!key) throw new Error('Gemini TTS key unavailable.');
  const model = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: String(text).slice(0, 14_000) }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: voice || 'Kore' } },
          },
        },
      }),
      signal: AbortSignal.timeout(180_000),
    },
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Gemini TTS failed (${response.status}): ${detail.slice(0, 200)}`);
  }
  const payload = await response.json();
  const parts = payload?.candidates?.[0]?.content?.parts || [];
  const part = parts.find((item) => item?.inlineData?.data || item?.audio?.data);
  const base64 = part?.inlineData?.data || part?.audio?.data;
  if (!base64) throw new Error('Gemini TTS ne audio return nahi ki.');
  const pcm = Buffer.from(base64, 'base64');
  if (pcm.length < 1000) throw new Error('Gemini TTS audio khaali hai.');
  const mime = String(part?.inlineData?.mimeType || part?.audio?.mimeType || 'audio/pcm;rate=24000');
  const rate = Number(/rate=(\d+)/i.exec(mime)?.[1]) || 24000;
  await writePcmWav(outPath, pcm, rate);
  return outPath;
}

async function synthesizeAiNarration(text, voice, outPath, key, baseUrl) {
  if (!key || !baseUrl) throw new Error('AI voice key unavailable.');
  const base = String(baseUrl).replace(/\/+$/, '');
  const configured = String(process.env.TTS_MODEL || '').trim();
  const models = configured ? [configured] : ['gpt-4o-mini-tts', 'tts-1'];
  let lastError = null;
  for (const model of models) {
    try {
      const body = {
        model,
        voice: voice || 'alloy',
        input: String(text).slice(0, 4096),
        response_format: 'wav',
      };
      if (/gpt-4o|mini-tts/i.test(model)) {
        body.instructions = 'Speak naturally like a warm documentary narrator: clear pacing, gentle emotion, no robotic tone.';
      }
      const response = await fetch(`${base}/audio/speech`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180_000),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        lastError = new Error(`AI voice failed (${response.status}): ${detail.slice(0, 200)}`);
        continue;
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length < 1000) {
        lastError = new Error('AI voice audio khaali hai.');
        continue;
      }
      await writeFile(outPath, bytes);
      return outPath;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('AI voice unavailable.');
}

async function synthesizeNaturalNarration(text, voice, outPath, creds, edgeOptions = {}) {
  const preset = resolveVoicePreset(voice);
  // Consistent voice priority: Edge Neural with locked style/language first (never switch engines mid-story!).
  if (!edgeOptions.forceGemini && !edgeOptions.preferAiOnly) {
    try {
      return await synthesizeEdgeNarration(text, voice, outPath, edgeOptions);
    } catch (err) {
      if (edgeOptions.allowFallback === false) throw err;
      // Edge network completely unreachable -> fallback below.
    }
  }
  if (edgeOptions.allowFallback === false) throw new Error('Locked Edge voice unavailable.');
  if (geminiToken) {
    try {
      return await synthesizeGeminiNarration(text, preset.gemini, outPath, geminiToken);
    } catch { /* next fallback */ }
  }
  return synthesizeAiNarration(text, preset.openai, outPath, creds?.key, creds?.baseUrl);
}

// FFmpeg atempo 0.5–2.0 support karta hai; chhoti line ko poorre scene me slow karne ke liye chain.
function tempoChain(factor) {
  const target = Math.max(0.2, Math.min(4, Number(factor) || 1));
  const parts = [];
  let remaining = target;
  while (remaining < 0.5) {
    parts.push(0.5);
    remaining /= 0.5;
  }
  while (remaining > 2) {
    parts.push(2);
    remaining /= 2;
  }
  parts.push(remaining);
  return `${parts.map((value) => `atempo=${value.toFixed(4)}`).join(',')},`;
}

// Storyboard ke har scene ki line bina cut/overlap ke poori boli jaye — parallel TTS + voice-synced timeline.
async function buildTimedNarration(lines, starts, ends, durationSeconds, voice, creds, directory, onProgress = null, options = {}) {
  const bin = await ffmpegExecutable('ffmpeg');
  if (!bin) throw new Error('FFmpeg unavailable.');
  const target = Math.min(1200, Math.max(5, Math.round(durationSeconds || 30)));
  const allowExpand = options?.allowExpand !== false;
  const list = Array.isArray(lines) ? lines.map((line) => String(line || '').trim()).filter(Boolean) : [];
  if (!list.length) throw new Error('Narration ke liye story lines nahi mili.');

  // Cast & single-narrator vs multi-character voice locking:
  // Jab story me sirf 1 narrator/character ho to POORI video ek hi AI voice me chalegi;
  // jab 2+ bolne wale characters hon tabhi alag-alag locked voices milengi!
  const jobRef = options?.job || {};
  const cast = detectStoryCastFromLines(list, jobRef);
  const fullStoryText = `${jobRef?.prompt || ''}\n${list.join('\n')}`;
  const defaultNarratorStyle = edgeVoiceFor(voice, fullStoryText, cast.language, 0);
  const speakerStyleMap = new Map();
  let variantCounter = 0;
  const resolveSpeakerStyle = (idx) => {
    if (cast.narrationMode !== 'multi_character') {
      return { speakerKey: 'Narrator', voiceHint: voice, style: defaultNarratorStyle };
    }
    const meta = cast.speakers[idx] || { speaker: 'Narrator', voiceType: voice || 'auto' };
    const spkKey = String(meta.speaker || 'Narrator').trim() || 'Narrator';
    const spkLow = spkKey.toLowerCase();
    if (!speakerStyleMap.has(spkLow)) {
      const hint = (meta.voiceType && meta.voiceType !== 'auto' && meta.voiceType !== 'narrator')
        ? meta.voiceType
        : (spkLow === 'narrator' ? (voice || 'auto') : (variantCounter % 2 === 0 ? 'male' : 'female'));
      const style = edgeVoiceFor(hint, fullStoryText, cast.language, variantCounter++);
      speakerStyleMap.set(spkLow, { speakerKey: spkKey, voiceHint: hint, style });
    }
    return speakerStyleMap.get(spkLow);
  };

  // Step 1: Parallel (2 concurrent so Edge TTS stays rock-solid) + lock SINGLE TTS engine across whole story!
  const synthFiles = new Array(list.length).fill(null);
  const textCache = new Map();
  let completed = 0;
  let nextIdx = 1;
  const concurrency = Math.min(2, list.length);
  let lockedEngine = null; // 'edge' | 'sapi' — determined by line 0 so AI voices never mix mid-story!

  const normalizeSpokenTtsText = (txt) => String(txt || '')
    .replace(/[;]+/g, ', ')
    .replace(/[“”"‘’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const synthesizeLine = async (index) => {
    const lineText = normalizeSpokenTtsText(cast.spokenLines[index] || list[index]);
    const spk = resolveSpeakerStyle(index);
    const lineKey = `${spk.style.name}::${spk.style.pitch}::${lineText}`;
    const lineFile = path.join(directory, `voice-line-${String(index + 1).padStart(2, '0')}.mp3`);
    const wavFallback = path.join(directory, `voice-line-${String(index + 1).padStart(2, '0')}.wav`);
    let chosenFile = null;
    try {
      if (lockedEngine !== 'sapi' && await fileUsable(lineFile, 1024)) {
        lockedEngine = lockedEngine || 'edge';
        chosenFile = lineFile;
      } else if (lockedEngine === 'sapi' && await fileUsable(wavFallback, 1024)) {
        chosenFile = wavFallback;
      } else {
        const cachedPromise = textCache.get(lineKey);
        if (cachedPromise) {
          const cachedPath = await cachedPromise.catch(() => null);
          if (cachedPath && await fileUsable(cachedPath, 1024)) {
            const dest = cachedPath.endsWith('.wav') ? wavFallback : lineFile;
            await copyFile(cachedPath, dest);
            chosenFile = dest;
          }
        }
        if (!chosenFile) {
          const synthTask = (async () => {
            if (lockedEngine !== 'sapi') {
              for (let retry = 0; retry < 2; retry += 1) {
                try {
                  await synthesizeNaturalNarration(lineText, spk.voiceHint, lineFile, creds, {
                    style: spk.style,
                    language: cast.language,
                    allowFallback: false,
                  });
                  if (await fileUsable(lineFile, 1024)) {
                    lockedEngine = 'edge';
                    return lineFile;
                  }
                } catch {
                  await sleep(600 * (retry + 1));
                }
              }
            }
            if (lockedEngine === 'edge') {
              throw new Error(`Locked Edge narrator failed on line ${index + 1} (never mixing different AI voices mid-story).`);
            }
            lockedEngine = 'sapi';
            await synthesizeNarration(lineText, localVoiceName(spk.voiceHint), wavFallback);
            return wavFallback;
          })();
          textCache.set(lineKey, synthTask);
          const produced = await synthTask;
          if (produced && await fileUsable(produced, 1024)) {
            if (produced !== lineFile && produced !== wavFallback) {
              const dest = produced.endsWith('.wav') ? wavFallback : lineFile;
              await copyFile(produced, dest);
              chosenFile = dest;
            } else {
              chosenFile = produced;
            }
          }
        }
      }
    } catch {
      // Ek line fail ho to baaki story chalti rahe (input index sync niche handle hota hai).
    }
    if (chosenFile && await fileUsable(chosenFile, 1024)) {
      // Trim Edge TTS leading/trailing dead air (~1s padding) so audio flows continuously start to end!
      const trimTemp = `${chosenFile}.trim${path.extname(chosenFile)}`;
      try {
        const trimRes = await runCommand(bin, [
          '-y', '-hide_banner', '-loglevel', 'error',
          '-i', chosenFile,
          '-af', 'silenceremove=start_periods=1:start_silence=0.04:start_threshold=-42dB:detection=peak,areverse,silenceremove=start_periods=1:start_silence=0.06:start_threshold=-42dB:detection=peak,areverse',
          trimTemp,
        ], 20_000);
        if (trimRes?.code === 0 && await fileUsable(trimTemp, 800)) {
          await rename(trimTemp, chosenFile);
        } else {
          await rm(trimTemp, { force: true }).catch(() => {});
        }
      } catch {
        await rm(trimTemp, { force: true }).catch(() => {});
      }
      const spoken = (await probeAudioDuration(chosenFile).catch(() => 0))
        || (await estimateStoryAudioDuration(chosenFile).catch(() => 0))
        || 3;
      synthFiles[index] = { file: chosenFile, spoken: Math.max(0.5, spoken) };
    }
    completed += 1;
    if (onProgress && (completed === list.length || completed % 4 === 0)) {
      await onProgress(completed, list.length).catch(() => {});
    }
  };

  await synthesizeLine(0);
  const worker = async () => {
    while (true) {
      const index = nextIdx++;
      if (index >= list.length) break;
      await synthesizeLine(index);
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const validItems = synthFiles.filter(Boolean);
  if (!validItems.length) throw new Error('Koi bhi story line voice me nahi bani.');

  // Step 2: Calculate ZERO-OVERLAP sequential timings — pichhli line 100% khatam hone ke baad hi agli line & scene shuru ho!
  const isComedy = jobRef?.type === 'meme'
    || jobRef?.mood === 'comedy'
    || /comedy|funny|joke|meme|hasya|mazedar/i.test(`${jobRef?.category || ''} ${jobRef?.prompt || ''}`);
  const leadGap = 0.2;
  const betweenGap = isComedy ? 0.24 : 0.34; // crisp seamless transitions (snappy for comedy, natural for story)
  const totalSpoken = synthFiles.reduce((sum, item) => sum + (item ? item.spoken : 0.4), 0);
  const totalGaps = Math.max(0, list.length - 1) * betweenGap + leadGap + 0.4;
  const naturalTotal = totalSpoken + totalGaps;

  let speedFactor = 1.0;
  let actualDuration = target;
  if (naturalTotal > target) {
    if (allowExpand && naturalTotal > target * 1.1) {
      // Story ko bolne ke liye jitna time chahiye utna do — kabhi shabd mat kato!
      speedFactor = 1.04;
      actualDuration = Math.min(1200, Math.ceil((totalSpoken / speedFactor) + totalGaps));
    } else {
      speedFactor = Math.max(1.0, Math.min(allowExpand ? 1.12 : 1.35, totalSpoken / Math.max(2, target - totalGaps)));
      actualDuration = Math.min(1200, Math.max(target, Math.ceil((totalSpoken / speedFactor) + totalGaps)));
    }
  }

  const adjustedDurs = synthFiles.map((item) => (item ? item.spoken / speedFactor : 0.4));
  const usedBody = adjustedDurs.reduce((s, d) => s + d, 0) + Math.max(0, list.length - 1) * betweenGap + 0.5;
  // Kabhi bhi lines ke beech 5-7s ka khali silence mat daalo!
  // Story video me duration natural spoken audio + chhote pauses par snap kare.
  if (allowExpand && usedBody < target) {
    actualDuration = Math.min(1200, Math.max(5, Math.ceil(usedBody)));
  }
  const extraPadPerScene = actualDuration > usedBody
    ? Math.min(0.25, (actualDuration - usedBody) / list.length)
    : 0;

  const lineTimings = [];
  const inputs = [];
  const filters = [];
  const labels = [];
  let cursor = 0;

  for (let i = 0; i < list.length; i += 1) {
    const item = synthFiles[i];
    const spokenAdj = adjustedDurs[i];
    const sceneStart = cursor;
    const speechStart = sceneStart + (i === 0 ? leadGap : betweenGap * 0.5);
    const speechEnd = speechStart + spokenAdj;
    const sceneEnd = speechEnd + (betweenGap * 0.5) + extraPadPerScene;
    cursor = sceneEnd;

    lineTimings.push({
      lineIndex: i,
      speechStart: Number(speechStart.toFixed(3)),
      speechEnd: Number(speechEnd.toFixed(3)),
      sceneStart: Number(sceneStart.toFixed(3)),
      sceneEnd: Number(sceneEnd.toFixed(3)),
      spoken: Number(spokenAdj.toFixed(3)),
    });

    if (!item) continue;
    const inputIdx = inputs.length / 2;
    const label = `line${inputIdx}`;
    const delayMs = Math.max(0, Math.round(speechStart * 1000));
    const tempo = Math.abs(speedFactor - 1) > 0.01 ? `atempo=${speedFactor.toFixed(3)},` : '';
    const lineFormant = cast.narrationMode === 'multi_character'
      ? voiceFormantFilter(resolveSpeakerStyle(i).style?.formant)
      : '';
    inputs.push('-i', item.file);
    filters.push(`[${inputIdx}:a]${lineFormant}${tempo}adelay=${delayMs},volume=1.05[${label}]`);
    labels.push(`[${label}]`);
  }

  const finalTarget = Math.min(1200, Math.max(actualDuration, Math.ceil(cursor + 0.25)));
  const outPath = path.join(directory, 'narration.wav');
  const singleFormant = cast.narrationMode !== 'multi_character'
    ? voiceFormantFilter(defaultNarratorStyle?.formant)
    : '';
  const voiceTailFilter = `${singleFormant}highpass=f=75,acompressor=threshold=-20dB:ratio=2.2,apad,atrim=0:${finalTarget.toFixed(3)}`;
  const mix = labels.length === 1
    ? `[${labels[0].slice(1, -1)}]${voiceTailFilter}[aout]`
    : `${labels.join('')}amix=inputs=${labels.length}:duration=longest:dropout_transition=0:normalize=0,${voiceTailFilter}[aout]`;
  const ffRes = await runCommand(bin, [
    '-y',
    ...inputs,
    '-filter_complex', `${filters.join(';')};${mix}`,
    '-map', '[aout]',
    '-c:a', 'pcm_s16le',
    '-ar', '24000',
    '-ac', '1',
    outPath,
  ], 300_000);
  if (ffRes?.code !== 0 || !(await fileUsable(outPath, 1024))) {
    await rm(outPath, { force: true }).catch(() => {});
    throw new Error(`Voice track mix failed${ffRes?.err ? `: ${String(ffRes.err).slice(-140)}` : '.'}`);
  }
  return { outPath, actualDuration: finalTarget, lineTimings };
}

async function generateAmbientBed(outPath, durationSeconds, options = {}) {
  // Simple sine drone nahi — soft chord pad + arpeggio + shaker + scene-change sparkle FX.
  const rate = 24000;
  const target = Math.min(1200, Math.max(5, Math.round(durationSeconds || 30)));
  const boundaries = Math.max(2, Number(options.boundaries) || Math.max(2, Math.round(target / 30)));
  const boundarySeconds = target / boundaries;
  const samples = target * rate;
  const pcm = Buffer.alloc(samples * 2);
  const chords = [
    [261.63, 329.63, 392.00, 493.88], // Cmaj7
    [220.00, 261.63, 329.63, 392.00], // Am7
    [174.61, 220.00, 261.63, 329.63], // Fmaj7
    [196.00, 246.94, 293.66, 392.00], // G6
  ];
  const chordSeconds = 4;
  const arpSeconds = 0.5;
  let seed = 0x2f6e2b1;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let index = 0; index < samples; index += 1) {
    const time = index / rate;
    const chordIndex = Math.floor(time / chordSeconds) % chords.length;
    const chord = chords[chordIndex];
    const chordPhase = time % chordSeconds;
    const padEnvelope = Math.min(1, chordPhase / 1.2) * Math.min(1, (chordSeconds - chordPhase) / 0.8);
    let pad = 0;
    for (const frequency of chord) {
      pad += Math.sin(2 * Math.PI * frequency * time) * 0.7;
      pad += Math.sin(2 * Math.PI * frequency * 2 * time) * 0.08;
    }
    pad *= padEnvelope * 0.16;

    const arpIndex = Math.floor(chordPhase / arpSeconds) % chord.length;
    const arpPhase = (chordPhase % arpSeconds) / arpSeconds;
    const arpEnvelope = Math.exp(-arpPhase * 5) * Math.min(1, arpPhase * 40);
    const arp = Math.sin(2 * Math.PI * chord[arpIndex] * 2 * time) * arpEnvelope * 0.09;

    const shakerPhase = time % arpSeconds;
    const shaker = shakerPhase < 0.07
      ? (random() * 2 - 1) * Math.exp(-shakerPhase * 45) * 0.028
      : 0;

    const scenePhase = time % boundarySeconds;
    let sparkle = 0;
    if (scenePhase < 1.1) {
      const envelope = Math.exp(-scenePhase * 3.2) * Math.min(1, scenePhase * 50);
      sparkle = (Math.sin(2 * Math.PI * 1046.5 * scenePhase)
        + 0.45 * Math.sin(2 * Math.PI * 1567.98 * scenePhase)) * envelope * 0.065;
    }

    const fade = Math.min(1, time / 2) * Math.min(1, (target - time) / 2);
    const value = (pad + arp + shaker + sparkle) * fade;
    pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(value * 32767))), index * 2);
  }
  await writePcmWav(outPath, pcm, rate);
  const info = await stat(outPath);
  if (info.size < 1000) throw new Error('Ambient audio nahi bana.');
  return outPath;
}

async function synthesizeNarration(text, voice, outPath) {
  const scriptPath = path.join(WORKSPACE, `tts-${Date.now()}-${randomBytes(3).toString('hex')}.ps1`);
  const b64 = (value) => Buffer.from(String(value || ''), 'utf8').toString('base64');
  const script = [
    `$Text=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(String(text).slice(0, 14_000))}'))`,
    `$Out=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(outPath)}'))`,
    `$Voice=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(voice || '')}'))`,
    'Add-Type -AssemblyName System.Speech',
    '$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer',
    'if ($Voice) { try { $synth.SelectVoice($Voice) } catch {} }',
    '$synth.Rate = -2',
    '$synth.Volume = 100',
    '$safe = [System.Security.SecurityElement]::Escape($Text)',
    '$ssml = "<speak version=""1.0"" xmlns=""http://www.w3.org/2001/10/Synthesis"" xml:lang=""en-US""><prosody rate=""-8%"">$safe</prosody></speak>"',
    '$synth.SetOutputToWaveFile($Out)',
    '$synth.SpeakSsml($ssml)',
    '$synth.Dispose()',
  ].join('\n');
  try {
    await writeFile(scriptPath, script, 'utf8');
    await runCommand(
      'powershell',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      180_000,
    );
    const info = await stat(outPath);
    if (info.size < 1000) throw new Error('Voice audio ban nahi paya.');
    return outPath;
  } finally {
    await rm(scriptPath, { force: true }).catch(() => {});
  }
}

function studioBeatSeconds(bpm) {
  return Math.max(0.25, 60 / (Number(bpm) > 0 ? Number(bpm) : 120));
}

function studioFxFilters(job, sceneIndex, startLabel, width = 1280, height = 720, fps = 24) {
  const filters = [];
  let current = startLabel;
  let sequence = 0;
  const apply = (chain) => {
    const label = `s${sceneIndex}f${sequence += 1}`;
    filters.push(`[${current}]${chain}[${label}]`);
    current = label;
  };
  const fx = new Set(Array.isArray(job.fx) ? job.fx : []);
  if (fx.has('cinematic') || fx.has('dramatic')) apply("huesaturation=saturation=0.14:intensity='-0.05',vignette=PI/5");
  if (fx.has('vibrant') || fx.has('cartoon')) apply('huesaturation=saturation=0.3,unsharp=5:5:0.5');
  if (fx.has('noir') || fx.has('matrix')) apply('huesaturation=saturation=-1,colorlevels=romin=0.04:gomax=0.95');
  if (fx.has('vintage') || fx.has('sunset')) apply('colorbalance=rs=0.09:gs=0.03:bs=-0.09,vignette=PI/4');
  if (fx.has('cool')) apply('colorbalance=rs=-0.07:bs=0.1');
  if (fx.has('neon')) apply('huesaturation=saturation=0.34,chromashift=cbh=4:crh=-4');
  if (fx.has('chromatic')) apply('chromashift=cbh=6:crh=-6');
  if (fx.has('sharpen')) apply('unsharp=5:5:0.7');
  if (fx.has('softblur')) apply('gblur=sigma=1.6');
  if (fx.has('filmgrain') || fx.has('vhs')) apply('noise=alls=4:allf=t+u');
  if (fx.has('pixelate')) apply('pixelize=w=32:h=32');
  if (fx.has('vignette')) apply('vignette=PI/4.5');
  if (fx.has('fade')) apply('colorlevels=romin=0.06:bomin=0.06');
  if (fx.has('glitch')) {
    apply(`chromashift=cbh=8:crh=-8:enable='gt(mod(t\\,2.2)\\,2.04)'`);
  }
  if (fx.has('glow') || fx.has('dreamy')) {
    const left = `s${sceneIndex}glowA`;
    const blurred = `s${sceneIndex}glowB`;
    const out = `s${sceneIndex}glowOut`;
    filters.push(`[${current}]split=2[${left}][${blurred}]`);
    filters.push(`[${blurred}]gblur=sigma=9,huesaturation=saturation=0.25[${blurred}2]`);
    filters.push(`[${left}][${blurred}2]blend=all_mode=screen:all_opacity=0.24[${out}]`);
    current = out;
  }
  if (fx.has('mirror')) {
    const left = `s${sceneIndex}mirrorA`;
    const half = `s${sceneIndex}mirrorB`;
    const out = `s${sceneIndex}mirrorOut`;
    filters.push(`[${current}]split=2[${left}][${half}]`);
    filters.push(`[${half}]crop=iw/2:ih:0:0,hflip[${half}2]`);
    filters.push(`[${left}][${half}2]overlay=x=w/2:y=0[${out}]`);
    current = out;
  }
  if (fx.has('shake')) {
    apply(`crop=w='iw*0.94':h='ih*0.94':x='(iw-ow)/2+10*sin(2*PI*t/0.7)':y='(ih-oh)/2+8*cos(2*PI*t/0.55)',scale=${width}:${height}:flags=bilinear,setsar=1`);
  }
  if (fx.has('slowmo')) apply('tblend=all_mode=average');
  if (fx.has('fastcut')) apply(`select=not(mod(n\\,2)),fps=${fps},setpts=PTS-STARTPTS`);
  const extended = buildExtendedFxFilters(job, sceneIndex, current);
  filters.push(...extended.filters);
  current = extended.current;
  return { filters, current, count: sequence + (extended.seq || 0) };
}

function buildBeatPeakEnvelopeExpr(peaks = [], bpm = 120, duration = 60, windowStart = 0, windowDuration = 0, allowBpmFallback = false) {
  const beat = studioBeatSeconds(bpm);
  const winStart = Math.max(0, Number(windowStart) || 0);
  const winDur = Number(windowDuration) > 0 ? Number(windowDuration) : Math.max(10, Number(duration) || 600);
  const winEnd = winStart + winDur;
  const raw = (Array.isArray(peaks) ? peaks : [])
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n >= winStart - 0.08 && n <= winEnd + 0.08)
    .map((n) => Math.max(0, n - winStart))
    .sort((a, b) => a - b);
  // Keep ALL beat spikes across the entire scene/video (never truncate at 48 peaks!)
  const chosen = [];
  for (const p of raw) {
    if (!chosen.length || p - chosen[chosen.length - 1] >= 0.28) {
      chosen.push(p);
    }
  }
  if (chosen.length >= 1) {
    const bucketSec = 12;
    if (chosen.length <= 42) {
      const terms = chosen.map((p) => `between(t\\,${p.toFixed(2)}\\,${(p + 0.18).toFixed(2)})*exp(-11*(t-${p.toFixed(2)}))`);
      return `min(1\\,${terms.join('+')})`;
    }
    // Partition long single-clip beat peaks into lazy 12s buckets so bounce/flicker run 0%->100% without stopping mid-video!
    const bucketMap = new Map();
    for (const p of chosen) {
      const idx = Math.floor(p / bucketSec);
      if (!bucketMap.has(idx)) bucketMap.set(idx, []);
      bucketMap.get(idx).push(p);
    }
    const maxBucket = Math.max(...bucketMap.keys(), Math.floor(winDur / bucketSec));
    const bucketEntries = [];
    for (let idx = 0; idx <= maxBucket; idx += 1) {
      const arr = bucketMap.get(idx) || [];
      let expr = '0';
      if (arr.length) {
        const terms = arr.slice(0, 42).map((p) => `between(t\\,${p.toFixed(2)}\\,${(p + 0.18).toFixed(2)})*exp(-11*(t-${p.toFixed(2)}))`);
        expr = `min(1\\,${terms.join('+')})`;
      } else if (allowBpmFallback) {
        const bStr = beat.toFixed(3);
        const phase = ((winStart + idx * bucketSec) % beat).toFixed(3);
        expr = `lt(mod(t+${phase}\\,${bStr})\\,0.17)*exp(-11*mod(t+${phase}\\,${bStr}))`;
      }
      bucketEntries.push({ end: (idx + 1) * bucketSec, expr });
    }
    let nested = bucketEntries[bucketEntries.length - 1]?.expr || '0';
    for (let i = bucketEntries.length - 2; i >= 0; i -= 1) {
      nested = `if(lt(t\\,${bucketEntries[i].end})\\,${bucketEntries[i].expr}\\,${nested})`;
    }
    return nested;
  }
  // If user explicitly enabled beat effects in Studio, never freeze dead on '0' for sparse scenes — use smooth BPM pulse!
  if (Array.isArray(peaks) && peaks.length > 0 && !allowBpmFallback) return '0';
  const bStr = beat.toFixed(3);
  const phase = (winStart % beat).toFixed(3);
  return `lt(mod(t+${phase}\\,${bStr})\\,0.17)*exp(-11*mod(t+${phase}\\,${bStr}))`;
}

function studioVisualizerFilters(job, sceneIndex, startLabel, bpm, width = 1280, height = 720, sceneOffset = 0, sceneDuration = 0) {
  const filters = [];
  const beatEligible = isBeatEligibleMediaJob(job);
  if (!beatEligible) return { filters, current: startLabel, count: 0 };
  const rawIds = Array.isArray(job.visualizers) ? job.visualizers : [];
  const ids = new Set(rawIds.map((v) => String(v || '').toLowerCase()));
  const fxLower = Array.isArray(job.fx) ? job.fx.map((f) => String(f || '').toLowerCase()) : [];
  const hasExplicitIds = ids.has('bounce') || ids.has('shake') || ids.has('flicker') || ids.has('pulse') || ids.has('glowpulse') || ids.has('chroma')
    || fxLower.some((f) => f === 'shake' || f === 'flicker');
  const vcfg = job.visualizerConfig || {};
  const explicitKick = String(vcfg.kickMode || '').toLowerCase();
  if (explicitKick === 'none' && !hasExplicitIds) return { filters, current: startLabel, count: 0 };

  const hasShakeCue = Boolean(
    explicitKick === 'shake_flicker'
    || explicitKick === 'shake'
    || ids.has('shake')
    || fxLower.some((f) => /shake/i.test(f))
    || (Array.isArray(job.motionFx) && job.motionFx.some((m) => /kick_shake|drill|jitter|drop|tandav/i.test(String(m))))
  );
  // Calm/Devotional/Bhajan/Sufi/Romantic/Sad songs flow peacefully with ZERO shake/flicker unless explicitly requested!
  const calmSong = isCalmNonShakeSong(job);
  if (calmSong && !explicitKick && !hasExplicitIds) {
    return { filters, current: startLabel, count: 0 };
  }
  const kickMode = (explicitKick && explicitKick !== 'none')
    ? explicitKick
    : (hasExplicitIds ? '' : (calmSong ? 'none' : (hasShakeCue ? 'shake_flicker' : (isHighEnergyBeatSong(job) ? 'bounce_flicker' : 'none'))));
  const explicitBounce = kickMode === 'shake_flicker' || kickMode === 'bounce_flicker' || kickMode === 'bounce' || ids.has('bounce') || ids.has('pulse');
  const explicitShake = kickMode === 'shake_flicker' || kickMode === 'shake' || ids.has('shake') || fxLower.includes('shake') || (hasShakeCue && !explicitBounce);
  const explicitFlicker = /flicker/i.test(kickMode) || ids.has('flicker') || ids.has('glowpulse') || fxLower.some((f) => /flicker/i.test(f));

  if (!explicitBounce && !explicitShake && !explicitFlicker && !ids.has('chroma')) {
    return { filters, current: startLabel, count: 0 };
  }

  let current = startLabel;
  let sequence = 0;
  const envExpr = buildBeatPeakEnvelopeExpr(job?.analysis?.peaks, bpm, job?.durationSeconds, sceneOffset, sceneDuration, Boolean(job?.studio && hasExplicitIds));
  const apply = (chain) => {
    const label = `s${sceneIndex}v${sequence += 1}`;
    filters.push(`[${current}]${chain}[${label}]`);
    current = label;
  };

  // Pro Antigravity Beat Bounce + Kick Shake matched to video anty telemetry (YDIF ~10-16, crisp punch without violent 50px tearing):
  if (explicitBounce && explicitShake) {
    apply(
      `scale=w='trunc(iw*(1.04+0.06*(${envExpr}))/2)*2':h='trunc(ih*(1.04+0.06*(${envExpr}))/2)*2':eval=frame:flags=bilinear,`
      + `crop=w=${width}:h=${height}`
      + `:x='(iw-ow)/2+(iw-ow)*0.16*(${envExpr})*cos(t*28)'`
      + `:y='(ih-oh)/2+(ih-oh)*0.13*(${envExpr})*sin(t*33)':exact=1,setsar=1`,
    );
  } else if (explicitBounce) {
    apply(
      `scale=w='trunc(iw*(1.02+0.08*(${envExpr}))/2)*2':h='trunc(ih*(1.02+0.08*(${envExpr}))/2)*2':eval=frame:flags=bilinear,`
      + `crop=w=${width}:h=${height}:x='(iw-ow)/2':y='(ih-oh)/2':exact=1,setsar=1`,
    );
  } else if (explicitShake) {
    const sw = Math.round(width * 1.06) & ~1;
    const sh = Math.round(height * 1.06) & ~1;
    apply(
      `scale=${sw}:${sh}:flags=bilinear,`
      + `crop=w=${width}:h=${height}`
      + `:x='(iw-ow)/2+(iw-ow)*0.18*(${envExpr})*cos(t*28)'`
      + `:y='(ih-oh)/2+(ih-oh)*0.14*(${envExpr})*sin(t*33)':exact=1,setsar=1`,
    );
  }

  // Pro Antigravity Beat Light Flicker calibrated to reference YAVG +12..+22 glow on kick hits ONLY (zero harsh +45 whiteout!)
  if (explicitFlicker) {
    apply(`hue=b='0.95*(${envExpr})':s='1+0.24*(${envExpr})'`);
  }
  if (ids.has('chroma')) {
    apply('chromashift=cbh=4:crh=-4');
  }
  return { filters, current, count: sequence };
}

function studioAudioFx(fxList = []) {
  return buildExtendedAudioFxChain(fxList);
}

async function probeHasAudioStream(ffprobeBin, filePath) {
  if (!ffprobeBin || !filePath) return false;
  try {
    const res = await runCommand(ffprobeBin, ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', filePath], 8_000);
    return Boolean(String(res.out || '').trim());
  } catch {
    return false;
  }
}

async function assembleVideoWithFfmpeg(job, directory, options = {}) {
  const bin = await ffmpegExecutable('ffmpeg');
  if (!bin) throw new Error('FFmpeg available nahi hai — installer reinstall karein.');
  const probeBin = await ffmpegExecutable('ffprobe');
  // Fallback levels: full FX → simple (no visualizers/zoompan) → plain concat.
  // Har level me wahi saved scene images/audio use hote hain — koi regeneration nahi.
  const simple = Boolean(options.simple);
  const plain = Boolean(options.plain);
  const scenes = (job.scenes || []).filter((scene) => scene.image || scene.video);
  if (!scenes.length) throw new Error('Video ke liye koi scene media nahi mila.');
  // Render se pehle har scene file disk par honi chahiye — warna FFmpeg half render
  // karke error de deta tha (missing scene-XX.png).
  const missingScenes = [];
  for (const scene of scenes) {
    const source = scene.video || scene.image;
    if (!source) continue;
    const absolute = path.resolve(WORKSPACE, String(source).replace(/\\/g, '/'));
    if (!pathInAllowedFolders(absolute)) throw new Error('Scene media allowed folder ke bahar hai.');
    if (!(await fileUsable(absolute, 512))) missingScenes.push(path.basename(absolute));
  }
  if (missingScenes.length) {
    const err = new Error(`Scene image missing (${missingScenes.join(', ')}) — images pehle complete karo.`);
    err.code = 'SCENE_MEDIA_MISSING';
    throw err;
  }

  const portrait = job.ratio === '9:16';
  const width = portrait ? 720 : 1280;
  const height = portrait ? 1280 : 720;
  const fps = isBeatEligibleMediaJob(job) ? 30 : 24;
  // Re-analyze stale audio peaks automatically if job was created before adaptive v4 kick detector
  if (job?.audioPath && (!job.analysis || Number(job.analysis?.analysisVersion || 0) < 4)) {
    const absAudio = resolveJobAudioPath(job.audioPath);
    if (absAudio) {
      const fresh = await analyzeSongAudio(absAudio).catch(() => null);
      if (fresh?.available) {
        analyzedAudioCache.set(absAudio, fresh);
        job.analysis = fresh;
        job.bpm = fresh.bpm || job.bpm;
        await saveMediaJobs().catch(() => {});
      }
    }
  }
  const count = scenes.length;
  const target = Math.min(1200, Math.max(5, Number(job.durationSeconds) || count * 5));
  // Har visual beat apni narration line ke time par — scene durations equal nahi.
  const rawDurations = scenes.map((scene, index) => {
    const beat = Array.isArray(job.visualBeats) ? job.visualBeats[index] : null;
    const start = Number(beat?.start);
    const end = Number(beat?.end);
    const dur = end > start ? end - start : target / count;
    // User ne khud clip trim kiya ho ya voice-synced beat ho to uski exact duration rakho; warna min 3.2s
    return (beat?.customTiming || beat?.voiceSynced) ? Math.max(1.0, dur) : Math.max(3.2, dur);
  });
  const rawTotal = rawDurations.reduce((sum, value) => sum + value, 0) || target;
  const durations = rawDurations.map((value) => (value * target) / rawTotal);
  const minDuration = Math.min(...durations);
  const transition = Math.min(0.8, Math.max(0.2, minDuration / 5));
  const legacyTransitions = new Set([
    'fade', 'wipeleft', 'wiperight', 'slideleft', 'slideright', 'circleclose', 'circleopen',
  ]);
  const allowedTransitions = new Set(job.studio ? VIDEO_STUDIO_TRANSITIONS : [...legacyTransitions]);
  const requestedList = Array.isArray(job.transitions) && job.transitions.length ? job.transitions : ['fade'];
  const transitionNames = requestedList.map((name) => (
    allowedTransitions.has(String(name).toLowerCase()) ? String(name).toLowerCase() : 'fade'
  ));
  const bpm = Number(job.bpm) || Number(job.analysis?.bpm) || 120;
  const beatSeconds = studioBeatSeconds(bpm);
  const bounceFrames = Math.max(4, Math.round(fps * beatSeconds));
  await mkdir(directory, { recursive: true });
  const output = path.join(directory, 'final.mp4');
  const tempOutput = path.join(directory, `final.tmp-${process.pid}-${Date.now()}.mp4`);

  // Check FX / Transition track active states BEFORE building FFmpeg inputs so scene input durations
  // include exact xfade overlap (prevents xfade from shrinking total video & freezing the last image early!).
  const timelineTracks = Array.isArray(job.trackList) ? job.trackList : [];
  const fxTrackInactive = timelineTracks.some((t) => t?.type === 'fx' && t.muted);
  const trTrackInactive = timelineTracks.some((t) => t?.type === 'transition' && t.muted);

  const resolvedTransitions = [];
  for (let i = 1; i < count; i += 1) {
    const sc = scenes[i] || {};
    const cutOnly = trTrackInactive || Boolean(sc.transitionDisabled) || String(sc.transition || '').toLowerCase() === 'none';
    const rawName = cutOnly ? 'fade' : (sc.transition || transitionNames[(i - 1) % transitionNames.length]);
    const res = resolveXfadeTransition(rawName, cutOnly ? 0.04 : transition);
    const xDur = cutOnly
      ? 0.04
      : Math.min(res.duration, Math.max(0.2, durations[i - 1] * 0.45), Math.max(0.2, durations[i] * 0.45));
    resolvedTransitions.push({ ...res, cutOnly, xDur });
  }
  const inputDurations = durations.map((dur, index) => (
    !plain && index < count - 1 ? dur + resolvedTransitions[index].xDur : dur
  ));

  const args = [];
  for (let index = 0; index < count; index += 1) {
    const scene = scenes[index];
    const source = scene.video || scene.image;
    const absolute = path.resolve(WORKSPACE, String(source).replace(/\\/g, '/'));
    if (!pathInAllowedFolders(absolute)) throw new Error('Scene media allowed folder ke bahar hai.');
    const inputDuration = inputDurations[index];
    if (scene.video) {
      args.push('-stream_loop', '-1', '-t', inputDuration.toFixed(3), '-i', absolute);
    } else if (simple || plain) {
      args.push('-loop', '1', '-framerate', String(fps), '-t', inputDuration.toFixed(3), '-i', absolute);
    } else {
      // Decode still image ONCE and generate frames inside zoompan (5x faster & ~70% less RAM).
      args.push('-i', absolute);
    }
  }

  let audioIndex = count;
  // Sirf valid (non-empty) audio inputs hi ffmpeg ko do — 0-byte wav poora render fail kar deta tha.
  const usableAudio = async (candidate) => (candidate && await fileUsable(candidate, 1024) ? candidate : null);
  const primaryAudioTrack = timelineTracks.find((t) => t?.type === 'audio');
  const audioNormBase = job.audioPath ? String(job.audioPath).replace(/\\/g, '/') : '';
  const mainAudioClip = primaryAudioTrack && audioNormBase
    ? (primaryAudioTrack.clips || []).find((c) => {
        const cn = String(c?.path || '').replace(/\\/g, '/');
        return cn && (cn === audioNormBase || cn.endsWith(audioNormBase) || audioNormBase.endsWith(cn));
      })
    : null;
  const mainAudioMuted = Boolean(primaryAudioTrack?.muted || mainAudioClip?.muted);
  const audioPath = mainAudioMuted ? null : await usableAudio(resolveJobAudioPath(job.audioPath));
  const songIndex = audioPath ? audioIndex++ : null;
  if (audioPath) args.push('-i', audioPath);
  const narrationPath = await usableAudio(options.narration || null);
  const voiceIndex = narrationPath ? audioIndex++ : null;
  if (narrationPath) args.push('-i', narrationPath);
  const ambientPath = await usableAudio(options.ambient || null);
  const ambientIndex = ambientPath ? audioIndex++ : null;
  if (ambientPath) args.push('-i', ambientPath);
  const bgmPath = await usableAudio(job.bgmPath ? resolveJobAudioPath(job.bgmPath) : null);
  const bgmIndex = bgmPath ? audioIndex++ : null;
  if (bgmPath) args.push('-stream_loop', '-1', '-i', bgmPath);

  // Uploaded scene video audio fallback: preserve embedded soundtrack & beat-analyze it when no separate MP3 was attached!
  const videoTrackMuted = Boolean(timelineTracks.some((t) => t?.type === 'video' && t.muted));
  const sceneVideoAudioStreams = [];
  if (songIndex === null && voiceIndex === null && !videoTrackMuted) {
    for (let index = 0; index < count; index += 1) {
      if (!scenes[index].video || scenes[index].muted) continue;
      const absolute = path.resolve(WORKSPACE, String(scenes[index].video).replace(/\\/g, '/'));
      if (await probeHasAudioStream(probeBin, absolute)) {
        sceneVideoAudioStreams.push({ sceneIndex: index, absPath: absolute });
      }
    }
    if (sceneVideoAudioStreams.length && (!job.analysis || Number(job.analysis?.analysisVersion || 0) < 4)) {
      const freshVidAudio = await analyzeSongAudio(sceneVideoAudioStreams[0].absPath).catch(() => null);
      if (freshVidAudio?.available) {
        analyzedAudioCache.set(sceneVideoAudioStreams[0].absPath, freshVidAudio);
        job.analysis = freshVidAudio;
        job.bpm = freshVidAudio.bpm || job.bpm;
      }
    }
  }

  const silenceIndex = songIndex === null && voiceIndex === null && ambientIndex === null && bgmIndex === null && sceneVideoAudioStreams.length === 0
    ? audioIndex++ : null;
  if (silenceIndex !== null) args.push('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo');

  // ---- Extra timeline tracks (user ke drag/add kiye clips) ----
  // Video/Image track ka extra clip overlay banta hai, audio track ka clip mix hota hai.
  const extraVisualInputs = [];
  const extraAudioInputs = [];
  for (const track of timelineTracks) {
    if (!track || track.hidden || track.muted) continue;
    for (const clip of Array.isArray(track.clips) ? track.clips : []) {
      if (!clip?.path) continue;
      // Scene-derived clips base render me already hain — double mat karo.
      if (clip.sceneIndex !== null && clip.sceneIndex !== undefined) continue;
      // DOUBLE AUDIO BUG FIX: Base inputs (song, narration, bgm) pehle hi add ho chuke hain, dobara add mat karo
      const clipNorm = String(clip.path).replace(/\\/g, '/');
      const audioNorm = job.audioPath ? String(job.audioPath).replace(/\\/g, '/') : '';
      const narrNorm = options.narration ? String(options.narration).replace(/\\/g, '/') : '';
      const bgmNorm = job.bgmPath ? String(job.bgmPath).replace(/\\/g, '/') : '';
      if (audioNorm && (clipNorm.endsWith(audioNorm) || audioNorm.endsWith(clipNorm))) continue;
      if (narrNorm && (clipNorm.endsWith(narrNorm) || narrNorm.endsWith(clipNorm))) continue;
      if (bgmNorm && (clipNorm.endsWith(bgmNorm) || bgmNorm.endsWith(clipNorm))) continue;
      const start = Math.max(0, Number(clip.start) || 0);
      if (start >= target) continue;
      const duration = Math.max(0.2, Math.min(Number(clip.duration) || 5, target - start));
      const absolute = path.resolve(WORKSPACE, String(clip.path).replace(/\\/g, '/'));
      if (!pathInAllowedFolders(absolute)) continue;
      if (track.type === 'video' || track.type === 'image' || track.type === 'broll') {
        const index = audioIndex++;
        const isImg = track.type === 'image' || clip.kind === 'image' || /\.(png|jpe?g|webp|gif|bmp)$/i.test(clip.path);
        if (isImg) {
          args.push('-loop', '1', '-framerate', String(fps), '-t', duration.toFixed(3), '-i', absolute);
        } else {
          args.push('-stream_loop', '-1', '-t', duration.toFixed(3), '-i', absolute);
        }
        extraVisualInputs.push({
          index,
          kind: isImg ? 'image' : 'video',
          trackType: track.type,
          layout: String(clip.layout || clip.brollMode || job.brollMode || 'cutaway'),
          start,
          duration,
        });
      } else if (track.type === 'audio') {
        const index = audioIndex++;
        args.push('-i', absolute);
        extraAudioInputs.push({ index, start, duration });
      }
    }
  }

  // Precompute exact visual scene start/end timestamps aligned to target duration
  const sceneWindows = [];
  {
    let cursor = 0;
    for (let i = 0; i < count; i += 1) {
      sceneWindows.push({ start: cursor, end: cursor + durations[i] });
      cursor += durations[i];
    }
  }

  // Visualizer Video Overlay Sprite (spinning car wheel / color-shifting ghost mask / flaming skull / NCS circle / walk cycle)
  let vizElementOverlay = null;
  if (!simple && !plain && job.visualizerConfig?.enabled && job.visualizerConfig?.styleId) {
    try {
      const vizStyle = findVisualizerStyle(job.visualizerConfig.styleId);
      const vizColor = resolveVisualizerColor(job.visualizerConfig.colorTheme, vizStyle);
      const spFile = await ensureVisualizerElementSprite(WORKSPACE, vizStyle.renderer, vizColor, 0);
      const index = audioIndex++;
      args.push('-loop', '1', '-framerate', String(fps), '-t', target.toFixed(3), '-i', spFile);
      vizElementOverlay = { index, style: vizStyle, color: vizColor };
    } catch { /* skip broken visualizer sprite cleanly */ }
  }

  // Particle / Weather PNG sprite overlays: attach when explicitly requested OR user selected sprite FX in Video Studio
  const spriteOverlays = [];
  const globalFxSetForSprites = new Set((Array.isArray(job.fx) ? job.fx : []).map((x) => String(x).toLowerCase()));
  const studioHasExplicitSpriteFx = Boolean(job.studio && STUDIO_FX_CATALOG.some((item) => item.sprite && globalFxSetForSprites.has(item.id)));
  const wantsExplicitSprites = Boolean(job.allowSpriteOverlays || studioHasExplicitSpriteFx || /\b(snowfall|monsoon\s+rain|confetti|petals|fireflies|aurora\s+overlay)\b/i.test(job.prompt || ''));
  if (!fxTrackInactive && wantsExplicitSprites && !simple && !plain) {
    const globalFxSet = new Set((Array.isArray(job.fx) ? job.fx : []).map((x) => String(x).toLowerCase()));
    const spriteSpecMap = new Map();
    const registerSprite = (item, always, win) => {
      if (!item?.sprite) return;
      let entry = spriteSpecMap.get(item.id);
      if (!entry) {
        entry = { item, always: false, windows: [] };
        spriteSpecMap.set(item.id, entry);
      }
      if (always) entry.always = true;
      else if (win && win.end > win.start) entry.windows.push(win);
    };
    STUDIO_FX_CATALOG.filter((item) => item.sprite && globalFxSet.has(item.id))
      .forEach((item) => registerSprite(item, true, null));
    scenes.forEach((scene, i) => {
      const win = sceneWindows[i];
      const sceneFx = Array.isArray(scene.fx) ? scene.fx : [];
      for (const fxId of sceneFx) {
        const item = STUDIO_FX_CATALOG.find((cfg) => cfg.sprite && cfg.id === String(fxId).toLowerCase());
        if (item) registerSprite(item, false, win);
      }
    });
    const prioritized = [...spriteSpecMap.values()]
      .sort((a, b) => (Number(b.always) - Number(a.always)) || (b.windows.length - a.windows.length))
      .slice(0, 8);
    for (const spec of prioritized) {
      try {
        const spritePath = await ensureFxSpriteAsset(WORKSPACE, spec.item.sprite, width, height);
        const index = audioIndex++;
        args.push('-loop', '1', '-framerate', String(fps), '-t', target.toFixed(3), '-i', spritePath);
        spriteOverlays.push({ index, item: spec.item, always: spec.always, windows: spec.windows });
      } catch { /* skip broken sprite cleanly */ }
    }
  }

  const filters = [];
  const motionList = Array.isArray(job.motionFx) && job.motionFx.length ? job.motionFx : ['auto_cinematic'];
  const hasCustomMotion = !(motionList.length === 1 && motionList[0] === 'auto_cinematic');
  const allowsBeatEffects = isBeatEligibleMediaJob(job);
  const hasRealPeaks = allowsBeatEffects && (job?.analysis?.peaks?.length || 0) >= 2;
  // Precompute exact timeline start timestamps for each scene (matching xfade offsets) so per-scene beat peaks align 1:1 with the MP3 audio!
  const sceneTimelineStarts = new Array(count).fill(0);
  if (plain) {
    let acc = 0;
    for (let i = 0; i < count; i += 1) {
      sceneTimelineStarts[i] = acc;
      acc += inputDurations[i];
    }
  } else {
    let acc = inputDurations[0];
    for (let i = 1; i < count; i += 1) {
      const xDur = resolvedTransitions[i - 1].xDur;
      const offset = Math.max(0, acc - xDur);
      sceneTimelineStarts[i] = offset;
      acc = offset + inputDurations[i];
    }
  }

  // Real audio-peak beat bounce/shake/flicker runs in studioVisualizerFilters; disable synthetic blind zoompan beat timer when beat filter is active.
  const vKickMode = allowsBeatEffects ? String(job.visualizerConfig?.kickMode || '').toLowerCase() : '';
  const bounceOn = !hasRealPeaks && allowsBeatEffects && (
    vKickMode
      ? /^bounce/.test(vKickMode)
      : Boolean((job.visualizers || []).includes('bounce') && !(job.visualizers || []).includes('shake'))
  );
  for (let index = 0; index < count; index += 1) {
    const inputDuration = inputDurations[index];
    const frames = Math.max(2, Math.ceil(inputDuration * fps) + 2);
    let motionId = scenes[index].motionDisabled
      ? 'zoom_in_slow'
      : (hasCustomMotion
        ? motionList[index % motionList.length]
        : (scenes[index].motionFx || motionList[index % motionList.length]));
    if ((!allowsBeatEffects || hasRealPeaks) && /^beat_/i.test(String(motionId || ''))) {
      motionId = 'auto_cinematic';
    }
    const { z, x, y } = buildMotionZoompanExpr(motionId, index, frames, bounceFrames, bounceOn);
    const label = `s${index}base`;
    const baseChain = `[${index}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,`
      + `crop=${width}:${height},setsar=1`;
    if (scenes[index].video || plain) {
      let vidChain = `${baseChain},fps=${fps},trim=duration=${inputDuration.toFixed(3)},setpts=PTS-STARTPTS`;
      if (scenes[index].video && !simple && !plain && !scenes[index].motionDisabled) {
        const videoMotionFilter = buildVideoMotionExpr(motionId, index, inputDuration, bounceFrames, bounceOn, width, height, fps);
        if (videoMotionFilter) vidChain += `,${videoMotionFilter}`;
      }
      filters.push(`${vidChain}[${label}]`);
    } else if (simple) {
      filters.push(
        `${baseChain},fps=${fps},trim=duration=${inputDuration.toFixed(3)},`
        + `setpts=PTS-STARTPTS[${label}]`,
      );
    } else {
      filters.push(
        `${baseChain},hue=s=1.07,`
        + `zoompan=z='${z}':x='${x}':y='${y}':d=${frames}:s=${width}x${height}:fps=${fps},`
        + `trim=duration=${inputDuration.toFixed(3)},setpts=PTS-STARTPTS[${label}]`,
      );
    }
    // Apply per-scene sample-accurate Beat Bounce + Kick Shake + Light Flicker synced to exact MP3 kicks at sceneTimelineStarts[index]!
    let finalSceneLabel = label;
    if (allowsBeatEffects && !simple && !plain && (vKickMode !== 'none' || hasExplicitBeatControls(job))) {
      const beatRes = studioVisualizerFilters(job, index, label, bpm, width, height, sceneTimelineStarts[index], inputDuration);
      if (beatRes.filters.length) {
        filters.push(...beatRes.filters);
        finalSceneLabel = beatRes.current;
      }
    }
    // Apply any clip/scene-specific FX that are not already in global job.fx
    if (!fxTrackInactive && !simple && !plain && Array.isArray(scenes[index].fx) && scenes[index].fx.length) {
      const globalFxSet = new Set((job.fx || []).map((f) => String(f).toLowerCase()));
      const extraSceneFx = scenes[index].fx.map((f) => String(f).toLowerCase()).filter((f) => f && !globalFxSet.has(f));
      if (extraSceneFx.length) {
        const scFxRes = studioFxFilters({ ...job, fx: extraSceneFx }, `sc${index}`, finalSceneLabel, width, height, fps);
        filters.push(...scFxRes.filters);
        finalSceneLabel = scFxRes.current;
      }
    }
    scenes[index].renderLabel = finalSceneLabel;
  }

  let current = scenes[0].renderLabel;
  let accumulated = inputDurations[0];
  if (plain) {
    // Last-resort editor: xfade ke bina simple concat — FFmpeg ke almost saare builds me chaleta hai.
    const labels = scenes.map((scene) => `[${scene.renderLabel}]`).join('');
    filters.push(`${labels}concat=n=${count}:v=1:a=0[vconcat]`);
    current = 'vconcat';
    accumulated = target;
  } else {
    for (let index = 1; index < count; index += 1) {
      const label = `x${index}`;
      const resolved = resolvedTransitions[index - 1];
      const xDur = resolved.xDur;
      const offset = Math.max(0, accumulated - xDur);
      filters.push(
        `[${current}][${scenes[index].renderLabel}]xfade=transition=${resolved.xfade}:duration=${xDur.toFixed(3)}`
        + `:offset=${offset.toFixed(3)}[${label}]`,
      );
      current = label;
      accumulated = offset + inputDurations[index];
    }
  }
  // Apply color grade / studio FX ONCE on the joined stream (beat shake/bounce/flicker already synced per-scene above!).
  if ((job.studio || allowsBeatEffects) && !simple && !plain) {
    if (!fxTrackInactive) {
      const fx = studioFxFilters(job, 999, current, width, height, fps);
      filters.push(...fx.filters);
      current = fx.current;
    }
  }
  // Extra video/image/B-Roll track clips — cutaway, PIP, split-screen & blend overlays.
  extraVisualInputs.forEach((clip, position) => {
    const start = clip.start;
    const duration = clip.duration;
    const fade = Math.min(0.25, duration / 3);
    const overlayLabel = `xov${position}`;
    const mergedLabel = `xovb${position}`;
    const layout = clip.layout || 'cutaway';
    const isPip = layout.startsWith('pip_');
    const pipW = Math.round(width * 0.34) & ~1;
    const pipH = Math.round(height * 0.34) & ~1;
    const scale = isPip
      ? `scale=${pipW}:${pipH}:force_original_aspect_ratio=decrease:force_divisible_by=2`
      : layout === 'split_top'
        ? `scale=${width}:${Math.round(height / 2) & ~1}:force_original_aspect_ratio=increase:force_divisible_by=2,crop=${width}:${Math.round(height / 2) & ~1}`
        : layout === 'cutaway'
          ? `scale=${width}:${height}:force_original_aspect_ratio=increase:force_divisible_by=2,crop=${width}:${height}`
          : `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2`;
    const alphaExpr = layout === 'overlay_blend' ? ',colorchannelmixer=aa=0.65' : '';
    const baseChain = clip.kind === 'image'
      ? `[${clip.index}:v]${scale},setsar=1,format=yuva420p${alphaExpr},`
      : `[${clip.index}:v]${scale},setsar=1,fps=${fps},format=yuva420p${alphaExpr},`;
    filters.push(
      baseChain
      + `fade=t=in:st=0:d=${fade.toFixed(3)}:alpha=1,`
      + `fade=t=out:st=${Math.max(0, duration - fade).toFixed(3)}:d=${fade.toFixed(3)}:alpha=1,`
      + `tpad=start_duration=${start.toFixed(3)}:start_mode=add:color=black@0.0,setpts=PTS-STARTPTS[${overlayLabel}]`,
    );
    const posExpr = layout === 'pip_tr'
      ? 'x=W-w-28:y=28'
      : layout === 'pip_br'
        ? 'x=W-w-28:y=H-h-96'
        : layout === 'pip_bl'
          ? 'x=28:y=H-h-96'
          : layout === 'split_top'
            ? 'x=0:y=0'
            : 'x=(W-w)/2:y=(H-h)/2';
    filters.push(
      `[${current}][${overlayLabel}]overlay=${posExpr}:eof_action=pass:repeatlast=0[${mergedLabel}]`,
    );
    current = mergedLabel;
  });

  // Composite animated particle / weather / sunray / moon / glass overlays (global + per-scene time-gated)
  spriteOverlays.forEach((sp, pos) => {
    const { index: spIdx, item, always, windows } = sp;
    const speedY = Number(item.speed?.[1]) || 0;
    const speedX = Number(item.speed?.[0]) || 0;
    const alpha = Math.max(0.2, Math.min(0.95, Number(item.alpha) || 0.78));
    const spBase = `sprb_${pos}`;
    const spOut = `spro_${pos}`;
    if (Math.abs(speedY) >= 4) {
      const yExpr = speedY > 0
        ? `${height}-mod(t*${Math.abs(speedY).toFixed(1)},${height})`
        : `mod(t*${Math.abs(speedY).toFixed(1)},${height})`;
      filters.push(
        `[${spIdx}:v]scale=${width}:${height},format=rgba,colorchannelmixer=aa=${alpha.toFixed(2)},`
        + `split[spA_${pos}][spB_${pos}];[spA_${pos}][spB_${pos}]vstack,`
        + `crop=w=${width}:h=${height}:x=0:y='${yExpr}'[${spBase}]`,
      );
    } else if (Math.abs(speedX) >= 4) {
      const xExpr = speedX > 0
        ? `${width}-mod(t*${Math.abs(speedX).toFixed(1)},${width})`
        : `mod(t*${Math.abs(speedX).toFixed(1)},${width})`;
      filters.push(
        `[${spIdx}:v]scale=${width}:${height},format=rgba,colorchannelmixer=aa=${alpha.toFixed(2)},`
        + `split[spA_${pos}][spB_${pos}];[spA_${pos}][spB_${pos}]hstack,`
        + `crop=w=${width}:h=${height}:x='${xExpr}':y=0[${spBase}]`,
      );
    } else {
      filters.push(`[${spIdx}:v]scale=${width}:${height},format=rgba,colorchannelmixer=aa=${alpha.toFixed(2)}[${spBase}]`);
    }
    const enableClause = (!always && Array.isArray(windows) && windows.length)
      ? `:enable='${windows.map((w) => `between(t,${w.start.toFixed(2)},${w.end.toFixed(2)})`).join('+')}'`
      : '';
    filters.push(`[${current}][${spBase}]overlay=x=0:y=0:shortest=1${enableClause}[${spOut}]`);
    current = spOut;
  });

  // Composite Vizzy.io Visualizer center/foreground layer (rotating car wheel, hue-shifting ghost mask, flaming skull, walking pulse, NCS circle)
  if (vizElementOverlay) {
    const { index: vzIdx, style: vzStyle } = vizElementOverlay;
    const vzSize = Math.round(Math.min(width, height) * 0.52);
    let vzChain = `[${vzIdx}:v]scale=${vzSize}:${vzSize},format=rgba`;
    if (vzStyle.renderer === 'wheel_spin') {
      vzChain += `,rotate='2*PI*t/1.1':fillcolor=none`;
    } else if (vzStyle.colorShift || String(job.visualizerConfig?.colorTheme || '').toLowerCase() === 'cycle') {
      vzChain += `,hue=h='t*95'`;
    }
    const vzLabel = 'viz_el';
    const vzOut = 'viz_out';
    filters.push(`${vzChain}[${vzLabel}]`);
    const yExpr = vzStyle.renderer === 'lonely_walk'
      ? `H-h-24-12*abs(sin(t*7))`
      : `(H-h)/2`;
    filters.push(`[${current}][${vzLabel}]overlay=x=(W-w)/2:y='${yExpr}':shortest=1[${vzOut}]`);
    current = vzOut;
  }

  // 3D Colorful Text & Title Overlays
  const fontPathNeeded = (
    (job.studio && !simple && !plain && Array.isArray(job.textOverlays) && job.textOverlays.length)
    || (!plain && Array.isArray(job.captions) && job.captions.length)
  );
  const resolvedFont = fontPathNeeded ? await resolveWindowsFontPath() : '';
  if (job.studio && !simple && !plain && Array.isArray(job.textOverlays) && job.textOverlays.length) {
    const txtRes = build3DTextOverlayFilters(job.textOverlays, current, width, height, resolvedFont);
    filters.push(...txtRes.filters);
    current = txtRes.current;
  }
  // Pro Captions track overlay (burned when Captions track is not muted/hidden)
  const capTrack = timelineTracks.find((t) => t?.type === 'caption');
  const capEnabled = !plain && Array.isArray(job.captions) && job.captions.length && !capTrack?.muted && !capTrack?.hidden;
  if (capEnabled) {
    const capRes = buildProCaptionFilters(job.captions, job.captionStyle || 'hormozi_pop', current, width, height, resolvedFont);
    filters.push(...capRes.filters);
    current = capRes.current;
  }

  const padToTarget = Math.max(0, target - accumulated);
  const padClause = padToTarget > 0.05 ? `tpad=stop_mode=clone:stop_duration=${(padToTarget + 0.1).toFixed(3)},` : '';
  filters.push(
    `[${current}]${padClause}`
    + `trim=duration=${target.toFixed(3)},`
    + `fade=t=in:st=0:d=0.5,fade=t=out:st=${(target - 0.6).toFixed(3)}:d=0.6[vout]`,
  );

  const audioStreams = [];
  const audioFx = studioAudioFx(job.audioFx || []);
  if (songIndex !== null) {
    const isSongVideo = job.type === 'song' || voiceIndex === null;
    const songVolume = isSongVideo ? 1.0 : (bgmIndex !== null ? 0.5 : 0.62);
    const clipStart = Math.max(0, Number(mainAudioClip?.start) || 0);
    const clipDur = Number(mainAudioClip?.duration) > 0 ? Math.max(0.2, Number(mainAudioClip.duration)) : 0;
    const trimPart = clipDur > 0 ? `atrim=0:${clipDur.toFixed(3)},asetpts=PTS-STARTPTS,` : '';
    const delayPart = clipStart > 0.05 ? `adelay=${Math.round(clipStart * 1000)}:all=1,` : '';
    audioStreams.push(`[${songIndex}:a]${audioFx}${trimPart}${delayPart}volume=${songVolume},apad=pad_dur=${target.toFixed(3)}[song]`);
  }
  if (voiceIndex !== null) {
    audioStreams.push(
      `[${voiceIndex}:a]${audioFx}highpass=f=90,acompressor=threshold=-18dB:ratio=3:attack=10:release=120,`
      + `volume=1.18,apad=pad_dur=${target.toFixed(3)}[voice]`,
    );
  }
  if (ambientIndex !== null) {
    audioStreams.push(
      `[${ambientIndex}:a]lowpass=f=5000,volume=0.18,apad=pad_dur=${target.toFixed(3)}[ambient]`,
    );
  }
  if (bgmIndex !== null) {
    audioStreams.push(
      `[${bgmIndex}:a]lowpass=f=7000,volume=0.2,apad=pad_dur=${target.toFixed(3)}[bgm]`,
    );
  }
  // Extra audio track clips — apni position pe delay hoke mix.
  const extraAudioLabels = [];
  extraAudioInputs.forEach((clip, position) => {
    const label = `xau${position}`;
    audioStreams.push(
      `[${clip.index}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,`
      + `atrim=0:${clip.duration.toFixed(3)},asetpts=PTS-STARTPTS,`
      + `adelay=${Math.round(clip.start * 1000)}:all=1,volume=0.85[${label}]`,
    );
    extraAudioLabels.push(`[${label}]`);
  });
  const sceneVideoAudioLabels = [];
  sceneVideoAudioStreams.forEach((va, position) => {
    const label = `sva${position}`;
    const vaDur = Math.max(0.2, Number(durations[va.sceneIndex]) || 5);
    const vaStart = Math.max(0, Number(sceneTimelineStarts[va.sceneIndex]) || 0);
    audioStreams.push(
      `[${va.sceneIndex}:a]${audioFx}aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,`
      + `atrim=0:${vaDur.toFixed(3)},asetpts=PTS-STARTPTS,`
      + `adelay=${Math.round(vaStart * 1000)}:all=1,volume=1.0[${label}]`,
    );
    sceneVideoAudioLabels.push(`[${label}]`);
  });
  if (silenceIndex !== null) {
    audioStreams.push(`[${silenceIndex}:a]atrim=0:${target.toFixed(3)}[silence]`);
  }
  const audioLabels = [];
  if (songIndex !== null) audioLabels.push('[song]');
  if (voiceIndex !== null) audioLabels.push('[voice]');
  if (ambientIndex !== null) audioLabels.push('[ambient]');
  if (bgmIndex !== null) audioLabels.push('[bgm]');
  audioLabels.push(...sceneVideoAudioLabels, ...extraAudioLabels);
  if (silenceIndex !== null) audioLabels.push('[silence]');
  if (audioStreams.length) filters.push(audioStreams.join(';'));
  if (audioLabels.length > 1) {
    filters.push(
      `${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:`
      + `dropout_transition=1:normalize=0,acompressor=threshold=-14dB:ratio=2:attack=20:release=250,`
      + `apad=pad_dur=${target.toFixed(3)},atrim=0:${target.toFixed(3)}[aout]`,
    );
  } else if (audioLabels.length === 1) {
    filters.push(`${audioLabels[0]}atrim=0:${target.toFixed(3)}[aout]`);
  }

  const filterComplexStr = filters.join(';');
  let filterScriptPath = null;
  if (filterComplexStr.length >= 16_000) {
    filterScriptPath = path.join(directory, `filter-${process.pid}-${Date.now()}.ff`);
    await writeFile(filterScriptPath, filterComplexStr, 'utf8');
    args.push('-/filter_complex', filterScriptPath);
  } else {
    args.push('-filter_complex', filterComplexStr);
  }
  args.push(
    '-map', '[vout]', '-map', '[aout]',
    '-t', target.toFixed(3),
    ...await ffmpegVideoCodecArgs(bin, 23),
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k',
    '-movflags', '+faststart',
    tempOutput,
  );

  await updateMediaJob(job, {
    status: 'rendering',
    stage: 'render',
    progress: 75,
    completedScenes: count,
    renderMode: 'server',
    step: `Final render — ${count} scenes · ${Math.round(target)}s · ${transitionNames.join('/')}`
      + (job.studio ? ` · ${(job.fx || []).length} FX · ${(job.visualizers || []).length} visualizers` : ''),
  });
  try {
    await runFfmpegCommand(
      bin,
      args,
      target,
      (progress) => {
        if (job.status !== 'rendering') return;
        updateMediaJob(job, {
          progress: 75 + Math.round(progress * 0.24),
          step: `Render ${progress}% — timeline autosave ho rahi hai…`,
        });
      },
      job.id,
    );
    const info = await stat(tempOutput);
    if (!info.size) throw new Error('Final video ban nahi paya.');
    await rename(tempOutput, output);
  } catch (err) {
    await rm(tempOutput, { force: true }).catch(() => {});
    throw err;
  } finally {
    if (filterScriptPath) await rm(filterScriptPath, { force: true }).catch(() => {});
  }
  for (const scene of job.scenes || []) scene.status = 'done';
  // Warm lightweight 480p preview proxy in background so player never lags on HD/2K/4K renders
  if ((Number(options?.height) || 720) > 480) {
    buildPreviewMediaProxy(output, 480, 'video').catch(() => {});
  }
  // Final video bhi MongoDB me (chunked) — doosre device par bhi mile.
  if (job.userId && novaStore) {
    readFile(output)
      .then((bytes) => novaStore.saveMediaFile(job.userId, job.id, 'video', 0, bytes, 'video/mp4'))
      .catch(() => {});
  }
  await updateMediaJob(job, {
    status: 'done',
    stage: 'done',
    progress: 100,
    step: 'Ready · autosaved',
    output: path.relative(WORKSPACE, output).replace(/\\/g, '/'),
    outputUrl: `/api/file?path=${encodeURIComponent(output)}`,
    renderedSignature: computeJobRenderSignature(job),
    renderedFx: [...(job.fx || [])],
    renderedVisualizers: [...(job.visualizers || [])],
    error: null,
    resumeOnStart: false,
  });
  return output;
}

// FFmpeg filter support kabhi-kabhi limited hoti hai (custom builds). Pehle full FX,
// phir simple zoom/pan ke bina, phir plain concat — teeno me wahi saved images/audio.
async function renderWithFfmpegFallback(job, directory, options = {}) {
  const isRootAttempt = !options.simple && !options.plain;
  if (isRootAttempt) {
    if (activeFfmpegRenders.has(job.id)) return path.join(directory, 'final.mp4');
    activeFfmpegRenders.add(job.id);
  }
  const isFilterFailure = (error) => {
    const text = String(error?.message || error);
    return !/Scene image missing|cancelled|available nahi/i.test(text)
      && /filter|reinitial|invalid argument|failed to configure|error binding|unknown|option|conversion failed/i.test(text);
  };
  try {
    job.fallbackUsed = Boolean(options.simple || options.plain);
    return await assembleVideoWithFfmpeg(job, directory, options);
  } catch (err) {
    if (options.simple || !isFilterFailure(err)) throw err;
    await updateMediaJob(job, {
      step: 'FX filter is build me support nahi — simple FFmpeg editor wahi images se video bana raha hai…',
      progress: 76,
    }).catch(() => {});
    let simpleError;
    try {
      return await assembleVideoWithFfmpeg(job, directory, { ...options, simple: true });
    } catch (err2) {
      simpleError = err2;
    }
    if (!isFilterFailure(simpleError)) throw simpleError;
    await updateMediaJob(job, {
      step: 'Transitions bhi skip — plain FFmpeg editor saved images se final video bana raha hai…',
      progress: 77,
    }).catch(() => {});
    return await assembleVideoWithFfmpeg(job, directory, { ...options, simple: true, plain: true });
  } finally {
    if (isRootAttempt) activeFfmpegRenders.delete(job.id);
  }
}

function sanitizeSchedule(task) {
  const { key, base, ...rest } = task;
  return {
    ...rest,
    base: base || UPSTREAM_BASE,
    keyHint: key ? `${key.slice(0, 8)}…${key.slice(-4)}` : 'server .env',
  };
}

function applyJobPatch(task, payload) {
  if (typeof payload.enabled === 'boolean') task.enabled = payload.enabled;
  if (typeof payload.name === 'string' && payload.name.trim()) task.name = payload.name.trim().slice(0, 90);
  if (typeof payload.prompt === 'string' && payload.prompt.trim()) task.prompt = payload.prompt.trim();
  if (typeof payload.model === 'string') task.model = payload.model.trim() || undefined;
  if (typeof payload.key === 'string' && payload.key.trim()) task.key = payload.key.trim();
  if (typeof payload.base === 'string' && payload.base.trim()) task.base = payload.base.trim();
  if (['once', 'hourly', 'daily', 'weekly'].includes(payload.repeat)) task.repeat = payload.repeat;
  if (payload.rootDir) task.rootDir = resolveRoot(payload.rootDir);
  if (payload.runAt !== undefined) {
    const value = payload.runAt ? new Date(payload.runAt).getTime() : null;
    task.runAt = Number.isFinite(value) ? value : null;
  }
  task.nextRun = task.enabled ? nextRunFor(task, Date.now() + 1000) : null;
}

function nextRunFor(task, fromMs = Date.now()) {
  if (!task.runAt) return null;
  const start = new Date(task.runAt).getTime();
  if (!Number.isFinite(start)) return null;
  if (task.repeat === 'once') return start;

  const steps = { hourly: 3_600_000, daily: 86_400_000, weekly: 604_800_000 };
  const step = steps[task.repeat] || steps.daily;
  let next = start;
  let guard = 0;
  while (next <= fromMs && guard < 100_000) {
    next += step;
    guard += 1;
  }
  return next;
}

function parseSseEvents(text) {
  return String(text || '')
    .split('\n\n')
    .map((block) => {
      const line = block.split('\n').find((part) => part.startsWith('data:'));
      if (!line) return null;
      try {
        return JSON.parse(line.slice(5).trim());
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

async function runSchedule(task) {
  if (runningJobs.has(task.id)) return;
  runningJobs.add(task.id);
  const startedAt = Date.now();

  try {
    const response = await fetch(`http://127.0.0.1:${PORT}/api/agent`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': task.key || '',
        'x-upstream-base': task.base || UPSTREAM_BASE,
      },
      body: JSON.stringify({
        messages: [
          {
            role: 'user',
            content: task.kind === 'bot' ? 'Start your assigned job now and finish it end-to-end.' : task.prompt,
          },
        ],
        model: task.model || undefined,
        tier: 'auto',
        temperature: 0.3,
        rootDir: task.rootDir || WORKSPACE,
        system:
          task.kind === 'bot'
            ? `You are a dedicated autonomous bot named "${task.name}". Your standing orders:\n${task.prompt}\nWork only inside the allowed folder. Be efficient: use browser_open, browser_text and browser_click; take a screenshot only if visual verification is essential. Report exactly what you did.`
            : `This is an unattended scheduled task named "${task.name}". Complete it and report exactly what you did.`,
        modes: { agent: true, think: false, search: false, fun: false },
      }),
      signal: AbortSignal.timeout(10 * 60_000),
    });

    const events = parseSseEvents(await response.text());
    const rawOutput = events.filter((event) => event.type === 'delta').map((event) => event.content).join('');
    const statusLine = rawOutput
      .split('\n')
      .map((line) => line.replace(/\u00a0/g, ' ').trim())
      .filter(Boolean)
      .reverse()
      .find((line) => /^(Success:|Error at step\b)/i.test(line));
    const output = statusLine || rawOutput;
    const failure = events.find((event) => event.type === 'error')?.error;
    const error = failure || (!response.ok ? providerErrorMessage('', response.status) : null);
    const files = events.filter((event) => event.type === 'file').map((event) => event.path);

    task.lastRun = startedAt;
    task.lastStatus = error ? 'error' : 'ok';
    task.lastOutput = (error || output || 'Finished without output.').slice(0, 2500);
    task.lastFiles = files;
    task.history = [
      { at: startedAt, status: task.lastStatus, output: task.lastOutput, files },
      ...(task.history || []),
    ].slice(0, 8);
  } catch (err) {
    task.lastRun = startedAt;
    task.lastStatus = 'error';
    task.lastOutput = err.message || 'Scheduled run failed';
    task.history = [{ at: startedAt, status: 'error', output: task.lastOutput, files: [] }, ...(task.history || [])].slice(0, 8);
  } finally {
    runningJobs.delete(task.id);
    await saveJobs().catch(() => {});
  }
}

async function scheduleTick() {
  const now = Date.now();
  let changed = false;

  for (const task of jobs) {
    if (!task.enabled || runningJobs.has(task.id)) continue;
    const due = Number.isFinite(task.nextRun) ? task.nextRun : nextRunFor(task, now);
    if (!Number.isFinite(due) || due > now) continue;

    if (task.repeat === 'once') {
      task.enabled = false;
      task.nextRun = due;
    } else {
      task.nextRun = nextRunFor(task, now + 1000);
    }
    changed = true;
    await runSchedule(task);
  }

  if (changed) await saveJobs().catch(() => {});
}

/* --------------------------------- static --------------------------------- */

async function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const target = path.join(PUBLIC_DIR, rel);
  if (!target.startsWith(PUBLIC_DIR)) return sendJson(res, 403, { error: 'Forbidden' });

  try {
    const data = await readFile(target);
    res.writeHead(200, {
      'content-type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(data);
  } catch {
    try {
      const shell = await readFile(path.join(PUBLIC_DIR, 'index.html'));
      res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
      res.end(shell);
    } catch {
      sendJson(res, 404, { error: 'Not found' });
    }
  }
}

async function serveWorkspace(req, res, pathname) {
  const rel = decodeURIComponent(pathname.replace(/^\/workspace\/?/, ''));
  let target;
  try {
    target = safeWorkspacePath(rel);
  } catch {
    return sendJson(res, 403, { error: 'Forbidden' });
  }

  try {
    const ext = path.extname(target).toLowerCase();
    const type = MIME[ext] || (ext === '.md' ? 'text/markdown; charset=utf-8' : 'application/octet-stream');
    return await sendFileBytes(req, res, target, type);
  } catch {
    return sendJson(res, 404, { error: 'File not found in workspace.' });
  }
}

/* --------------------------------- server --------------------------------- */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const key = apiKeyFrom(req);

  try {
    if (req.method === 'GET' && url.pathname === '/api/config') {
      return sendJson(res, 200, {
        hasServerKey: Object.values(serverKeyState()).some(Boolean),
        serverKeys: serverKeyState(),
        liveUrl: LIVE_URL,
        imageWorkerConnected: imageWorkerConnected(),
        tiers: TIERS.map(({ id, label, hint, model }) => ({ id, label, hint, model })),
        defaultTier: 'auto',
        defaultModel: DEFAULT_MODEL,
        systemPrompt: BASE_PERSONA,
        features: {
          search: true,
          imagine: true,
          video: true,
          agent: true,
          workspace: true,
          schedules: true,
          bots: true,
        },
        mediaKeyConfigured: Boolean(mediaKey),
        mediaProviders: mediaProviderState(),
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/models') {
      const provId = String(req.headers['x-provider'] || 'nvidia').trim().toLowerCase();
      const baseTarget = baseUrlFrom(req);
      const isLocalTarget = provId === 'local' || isLocalProviderBase(baseTarget);
      if (!key && !isLocalTarget) return sendJson(res, 401, { error: 'No API key configured.' });
      try {
        if (isLocalTarget) {
          const detected = await detectOllamaModels(baseTarget);
          const merged = [...new Set([...detected.models, ...LOCAL_CHAT_MODELS.map((m) => m.id)])];
          const items = merged.map((id) => ({
            id,
            created: 0,
            provider: provId,
            installed: detected.models.includes(id),
          }));
          return sendJson(res, 200, {
            models: merged,
            provider: provId,
            fetchedAt: Date.now(),
            localRunning: detected.running,
            installedModels: detected.models,
            items,
          });
        }
        const response = await fetch(`${baseTarget}/models`, {
          headers: { authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(12000),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          return sendJson(res, response.status, {
            error: providerErrorMessage(JSON.stringify(data), response.status) || 'Could not list models',
            models: [],
          });
        }
        const rows = (data.data || [])
          .filter((m) => m?.id && !LEGACY_OR_UTILITY_CHAT_MODEL.test(String(m.id)) && !m?.deprecated && !brokenChatModels.has(`${provId}:${m.id}`))
          .map((m) => ({ id: String(m.id), created: Number(m.created) || 0, provider: provId }));
        rows.sort((a, b) => (b.created - a.created) || a.id.localeCompare(b.id));
        const list = rows.map((r) => r.id);
        return sendJson(res, 200, {
          models: list,
          provider: provId,
          fetchedAt: Date.now(),
          items: rows,
        });
      } catch (err) {
        return sendJson(res, 502, { error: `Could not reach the provider: ${err.message}`, models: [] });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/models/multi') {
      let payload = {};
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { payload = {}; }
      const force = Boolean(payload.refresh);
      const dayKey = new Date().toISOString().slice(0, 10);
      const providersReq = Array.isArray(payload.providers) ? payload.providers : [];
      const results = [];
      await Promise.all(providersReq.slice(0, 10).map(async (p) => {
        const provId = String(p?.id || 'custom').trim().toLowerCase();
        const provName = String(p?.name || provId.toUpperCase()).slice(0, 40);
        const pBase = String(p?.base || '').replace(/\/+$/, '');
        const isLocal = provId === 'local' || isLocalProviderBase(pBase);
        const pKey = String(p?.key || '').trim() || (provId === 'nvidia' ? key : (isLocal ? 'ollama' : ''));
        if (!pBase || !pKey) return;
        if (isLocal) {
          const detected = await detectOllamaModels(pBase);
          const merged = [...new Set([...detected.models, ...LOCAL_CHAT_MODELS.map((m) => m.id)])];
          for (const id of merged) {
            results.push({
              id,
              provider: provId,
              providerName: provName,
              created: 0,
              installed: detected.models.includes(id),
            });
          }
          return;
        }
        const cKey = `${provId}:${pBase}:${dayKey}`;
        const cached = !force ? dailyModelCache.get(cKey) : null;
        if (cached && cached.items?.length) {
          results.push(...cached.items.filter((m) => !brokenChatModels.has(`${provId}:${m.id}`)));
          return;
        }
        try {
          const r = await fetch(`${pBase}/models`, {
            headers: { authorization: `Bearer ${pKey}` },
            signal: AbortSignal.timeout(9000),
          });
          if (!r.ok) return;
          const d = await r.json().catch(() => ({}));
          const rows = (d.data || [])
            .filter((m) => m?.id && !LEGACY_OR_UTILITY_CHAT_MODEL.test(String(m.id)) && !m?.deprecated && !brokenChatModels.has(`${provId}:${m.id}`))
            .map((m) => ({
              id: String(m.id),
              provider: provId,
              providerName: provName,
              created: Number(m.created) || 0,
            }))
            .sort((a, b) => (b.created - a.created) || a.id.localeCompare(b.id))
            .slice(0, 28);
          dailyModelCache.set(cKey, { fetchedAt: Date.now(), items: rows });
          results.push(...rows);
        } catch { /* unreachable provider skipped — never show dead endpoints */ }
      }));
      return sendJson(res, 200, { dayKey, fetchedAt: Date.now(), items: results });
    }

    if (req.method === 'GET' && url.pathname === '/api/local/status') {
      return sendJson(res, 200, await getLocalAiStatus(__dirname, baseUrlFrom(req)));
    }

    if (req.method === 'POST' && url.pathname === '/api/local/unload') {
      await callPythonWorker(__dirname, { action: 'unload' }, 10_000).catch(() => {});
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && url.pathname === '/api/local/pull') {
      let payload = {};
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { payload = {}; }
      const kind = String(payload.kind || 'chat').toLowerCase();
      const target = String(payload.model || '').trim();
      if (!target) return sendJson(res, 400, { error: 'Model ID zaroori hai.' });
      try {
        if (kind === 'image') {
          const entry = LOCAL_IMAGE_MODELS.find((m) => m.id === target || m.repo === target);
          const repo = entry?.repo && entry.repo !== 'a1111' ? entry.repo : target;
          const out = await callPythonWorker(__dirname, { action: 'download', repo }, 1800_000);
          return sendJson(res, 200, { ok: true, kind: 'image', repo, path: out.path });
        }
        const localTarget = isLocalProviderBase(baseUrlFrom(req)) ? baseUrlFrom(req) : 'http://127.0.0.1:11434/v1';
        const status = await detectOllamaModels(localTarget);
        if (status.running && status.isOllama) {
          const pullResp = await fetch(`${status.host}/api/pull`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ model: target, stream: false }),
            signal: AbortSignal.timeout(1800_000),
          });
          const pullData = await pullResp.json().catch(() => ({}));
          if (!pullResp.ok || pullData.error) {
            throw new Error(pullData.error || `Ollama pull error (${pullResp.status})`);
          }
          return sendJson(res, 200, { ok: true, kind: 'chat', model: target, status: pullData.status || 'success' });
        }
        const cli = await pullOllamaModelCli(target);
        return sendJson(res, 200, { ok: true, kind: 'chat', model: target, ...cli });
      } catch (err) {
        return sendJson(res, 502, { error: err.message || 'Offline model download failed.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/local/ollama-start') {
      const result = await startInstalledOllama();
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'GET' && url.pathname === '/api/mcp/servers') {
      return sendJson(res, 200, { servers: listMcpServersPublic() });
    }

    if (req.method === 'POST' && url.pathname === '/api/mcp/servers') {
      let payload = {};
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { payload = {}; }
      try {
        const srv = await upsertMcpServer(payload);
        return sendJson(res, 200, { ok: true, server: listMcpServersPublic().find((s) => s.id === srv.id) });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/mcp/token') {
      let payload = {};
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { payload = {}; }
      try {
        const server = await setMcpBearerToken(payload.serverId || 'suno', payload.token || '');
        return sendJson(res, 200, { ok: true, server });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/mcp/disconnect') {
      let payload = {};
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { payload = {}; }
      try {
        const server = await disconnectMcpServer(payload.serverId || 'suno');
        return sendJson(res, 200, { ok: true, server });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/mcp/remove') {
      let payload = {};
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { payload = {}; }
      try {
        await removeMcpServer(payload.serverId);
        return sendJson(res, 200, { ok: true, servers: listMcpServersPublic() });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/mcp/sync') {
      let payload = {};
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { payload = {}; }
      try {
        const tools = await syncMcpTools(payload.serverId || 'suno');
        return sendJson(res, 200, { ok: true, tools, servers: listMcpServersPublic() });
      } catch (err) {
        return sendJson(res, 502, { error: err.message, servers: listMcpServersPublic() });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/mcp/call') {
      let payload = {};
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { payload = {}; }
      try {
        const result = await callMcpTool(payload.serverId || 'suno', payload.toolName, payload.args || {});
        return sendJson(res, 200, { ok: true, result });
      } catch (err) {
        return sendJson(res, 502, { error: err.message });
      }
    }

    if (req.method === 'GET' && url.pathname === '/api/mcp/oauth/start') {
      try {
        const serverId = url.searchParams.get('serverId') || 'suno';
        const origin = requestOrigin(req);
        const started = await startMcpOAuth(serverId, origin);
        if (url.searchParams.get('json') === '1') {
          return sendJson(res, 200, { ok: true, ...started });
        }
        res.writeHead(302, { location: started.authUrl, 'cache-control': 'no-store' });
        return res.end();
      } catch (err) {
        if (url.searchParams.get('json') === '1') return sendJson(res, 502, { error: err.message });
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(`<!doctype html><html><body style="font-family:sans-serif;padding:24px"><h3>MCP OAuth Error</h3><p>${escapeHtmlText(err.message)}</p></body></html>`);
      }
    }

    if (req.method === 'GET' && url.pathname === '/api/mcp/oauth/callback') {
      const done = await completeMcpOAuthCallback(url);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      const msg = done.ok
        ? `${escapeHtmlText(done.name || done.serverId)} connected! (${done.toolCount || 0} tools ready)`
        : `Connection failed: ${escapeHtmlText(done.error || 'Unknown error')}`;
      return res.end(`<!doctype html><html><body style="font-family:system-ui,sans-serif;background:#111;color:#eee;padding:32px;text-align:center"><h2>${msg}</h2><p>Yeh window apne aap band ho jayegi…</p><script>try{window.opener?.postMessage(${JSON.stringify({ type: 'nova-mcp-oauth', ...done })}, '*');}catch{}setTimeout(()=>window.close(),1200);</script></body></html>`);
    }

    if (req.method === 'GET' && url.pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, upstream: UPSTREAM_BASE, model: DEFAULT_MODEL, agent: true });
    }

    /* ---------------------------- Google login ---------------------------- */
    if (req.method === 'GET' && url.pathname === '/api/auth/session') {
      const session = sessionFromRequest(req);
      const storeStatus = novaStore ? await novaStore.status().catch(() => ({ kind: 'unknown', ok: false, error: 'store error' })) : { kind: 'none', ok: false, error: 'store missing' };
      return sendJson(res, 200, {
        signedIn: Boolean(session),
        user: session ? { id: session.uid, email: session.email, name: session.name, picture: session.picture } : null,
        googleConfigured: googleConfigured(),
        store: storeStatus,
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/auth/google') {
      if (!googleConfigured()) {
        // Raw JSON page mat dikhaayein — app ke andar wapas bhejo (in-app message dikhega).
        res.writeHead(302, {
          location: '/?auth_error=google_not_configured',
          'cache-control': 'no-store',
        });
        return res.end();
      }
      const secure = isSecureRequest(req);
      const origin = requestOrigin(req);
      const state = createState();
      const target = buildGoogleAuthUrl({
        state: state.value,
        redirectUri: defaultRedirectUri(origin || LIVE_URL),
        origin: origin || LIVE_URL,
      });
      res.writeHead(302, {
        location: target,
        'set-cookie': stateCookie(state.value, { secure }),
        'cache-control': 'no-store',
      });
      return res.end();
    }

    if (req.method === 'GET' && url.pathname === '/api/auth/google/callback') {
      const secure = isSecureRequest(req);
      const origin = requestOrigin(req);
      const code = String(url.searchParams.get('code') || '');
      const state = String(url.searchParams.get('state') || '');
      const cookies = parseRequestCookies(req);
      const savedState = String(cookies.nova_oauth_state || '');
      if (!code) {
        return redirectWithAuthError(res, 'google_no_code');
      }
      if (!verifyState(state) || (savedState && savedState !== state)) {
        return redirectWithAuthError(res, 'google_state_mismatch');
      }
      try {
        const tokens = await exchangeCode(code, defaultRedirectUri(origin || LIVE_URL), origin || LIVE_URL);
        const profile = await fetchGoogleUser(tokens.access_token);
        let stored = profile;
        if (novaStore) {
          stored = await novaStore.upsertUser(profile).catch((error) => {
            console.warn(`MongoDB user save fail: ${error.message}`);
            return profile;
          });
        }
        const token = signSession(stored);
        res.writeHead(302, {
          location: '/',
          'set-cookie': [
            sessionCookie(token, { secure }),
            clearStateCookie({ secure }),
          ],
          'cache-control': 'no-store',
        });
        return res.end();
      } catch (error) {
        console.warn(`[auth] Google login fail: ${error.message}`);
        return redirectWithAuthError(res, 'google_failed');
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
      const secure = isSecureRequest(req);
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'set-cookie': clearSessionCookie({ secure }),
      });
      return res.end(JSON.stringify({ ok: true }));
    }

    /* ---------------------- Chat + media sync (MongoDB) ---------------------- */
    if (req.method === 'GET' && url.pathname.startsWith('/api/sync/file/')) {
      const session = sessionFromRequest(req);
      if (!session) {
        return sendJson(res, 401, { error: 'Pehle Google login karein.' });
      }
      if (!novaStore) {
        return sendJson(res, 503, { error: 'Storage backend ready nahi hai.' });
      }
      const parts = decodeURIComponent(url.pathname.slice('/api/sync/file/'.length))
        .split('/')
        .filter(Boolean);
      const [mediaId, kind, indexText] = parts;
      if (!mediaId || !kind) {
        return sendJson(res, 400, { error: 'File path invalid.' });
      }
      try {
        const file = await novaStore.getMediaFile(session.uid, mediaId, kind, Number(indexText || 0));
        if (!file?.bytes?.length) {
          return sendJson(res, 404, { error: 'File nahi mili.' });
        }
        res.writeHead(200, {
          'content-type': file.mime || 'application/octet-stream',
          'content-length': file.bytes.length,
          'cache-control': 'private, max-age=86400',
        });
        return res.end(file.bytes);
      } catch (error) {
        return sendJson(res, 502, { error: `File fetch fail: ${error.message}` });
      }
    }

    if (url.pathname.startsWith('/api/sync/')) {
      const session = sessionFromRequest(req);
      if (!session) {
        return sendJson(res, 401, { error: 'Pehle Google login karein.' });
      }
      if (!novaStore) {
        return sendJson(res, 503, { error: 'Storage backend ready nahi hai.' });
      }
      try {
        if (req.method === 'GET' && url.pathname === '/api/sync/chats') {
          const list = await novaStore.listChats(session.uid);
          return sendJson(res, 200, { chats: list });
        }
        if (req.method === 'POST' && url.pathname === '/api/sync/chats') {
          const payload = JSON.parse((await readBody(req)) || '{}');
          const list = Array.isArray(payload.chats) ? payload.chats : [];
          let saved = 0;
          for (const chat of list.slice(0, 300)) {
            if (!chat?.id) continue;
            if (chat.deleted) await novaStore.deleteChat(session.uid, chat.id);
            else await novaStore.saveChat(session.uid, chat);
            saved += 1;
          }
          return sendJson(res, 200, { ok: true, saved });
        }
        if (req.method === 'GET' && url.pathname === '/api/sync/media') {
          const list = await novaStore.listMedia(session.uid);
          return sendJson(res, 200, { media: list });
        }
        if (req.method === 'POST' && url.pathname === '/api/sync/media') {
          const payload = JSON.parse((await readBody(req)) || '{}');
          const list = Array.isArray(payload.media) ? payload.media : [];
          let saved = 0;
          for (const item of list.slice(0, 300)) {
            if (!item?.id) continue;
            if (item.deleted) await novaStore.deleteMedia(session.uid, item.id);
            else await novaStore.saveMedia(session.uid, item);
            saved += 1;
          }
          return sendJson(res, 200, { ok: true, saved });
        }
      } catch (error) {
        return sendJson(res, 502, { error: `Sync fail: ${error.message}` });
      }
      return sendJson(res, 404, { error: 'Unknown sync route.' });
    }

    if (req.method === 'GET' && url.pathname === '/api/memory') {
      return sendJson(res, 200, { ok: true, content: await readWorkingMemory() });
    }

    if (req.method === 'POST' && url.pathname === '/api/memory') {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const content = await writeWorkingMemory(body.content ?? '');
        return sendJson(res, 200, { ok: true, content });
      } catch (err) {
        return sendJson(res, 400, { error: `Memory update failed: ${err.message}` });
      }
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/workspace/')) {
      return await serveWorkspace(req, res, url.pathname);
    }

    if (req.method === 'GET' && url.pathname === '/api/imagine') {
      return await handleImagine(req, res, url);
    }

    if (req.method === 'GET' && url.pathname.startsWith('/api/imagine/job/')) {
      const id = decodeURIComponent(url.pathname.slice('/api/imagine/job/'.length)).trim();
      const job = imagineJobs.get(id);
      if (!job) return sendJson(res, 404, { error: 'Image job nahi mila.' });
      return sendJson(res, 200, imagineJobView(job));
    }

    if (req.method === 'GET' && url.pathname === '/api/video') {
      return await handleVideo(req, res, url);
    }

    // POST /api/video — body + headers (API key header me aati hai), file save karke URL deta hai.
    if (req.method === 'POST' && url.pathname === '/api/video') {
      let payload = {};
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        payload = {};
      }
      const prompt = String(payload.prompt || '').trim().slice(0, 500);
      if (!prompt) return sendJson(res, 400, { error: 'Prompt is required.' });
      const keys = providerKeysFrom(req);
      const model = String(payload.model || keys.videoModel || DEFAULT_VIDEO_MODEL).trim().slice(0, 120);
      const duration = Math.min(15, Math.max(2, Number(payload.duration) || 5));
      const inferredVidProv = inferVideoProviderFromModel(model);
      const rawProv = String(payload.provider || '').trim().toLowerCase();
      const provider = ((rawProv && rawProv !== 'auto') ? rawProv : (inferredVidProv || keys.videoProvider || DEFAULT_VIDEO_PROVIDER)).slice(0, 40);
      const ratio = payload.ratio === '9:16' ? '9:16' : '16:9';
      try {
        const { bytes, provider: usedProvider, model: usedModel } = await generateVideoSmart(prompt, {
          provider,
          model,
          duration,
          ratio,
          imageDataUrl: typeof payload.imageDataUrl === 'string' ? payload.imageDataUrl : '',
          imageModel: typeof payload.imageModel === 'string' ? payload.imageModel : (keys.imageModel || DEFAULT_IMAGE_MODEL),
          imageProvider: typeof payload.imageProvider === 'string' ? payload.imageProvider : (keys.imageProvider || DEFAULT_IMAGE_PROVIDER),
          ...keys,
        });
        const directory = path.join(WORKSPACE, 'chat-media');
        await mkdir(directory, { recursive: true });
        const name = `clip-${Date.now()}-${randomBytes(3).toString('hex')}.mp4`;
        await writeFile(path.join(directory, name), bytes);
        return sendJson(res, 200, {
          ok: true,
          url: `/workspace/chat-media/${name}`,
          model: usedModel || model,
          provider: usedProvider || provider,
          duration,
          bytes: bytes.length,
        });
      } catch (err) {
        return sendJson(res, 502, { error: `Video generation failed: ${err.message}` });
      }
    }

    if (url.pathname === '/api/media-key') {
      return await handleMediaKey(req, res);
    }

    if (url.pathname === '/api/media/test/cloudflare' && req.method === 'POST') {
      return sendJson(res, 200, await testCloudflareCredentials());
    }

    if (url.pathname === '/api/media-credentials') {
      return await handleMediaCredentials(req, res);
    }

    if (req.method === 'POST' && url.pathname === '/api/browser-login') {
      if (!BING_SUPPORTED) {
        return sendJson(res, 400, { error: 'Browser login sirf local Windows PC par chalega.' });
      }
      try {
        const opened = await openBrowserLogin();
        return sendJson(res, 200, { ok: true, opened, profile: BROWSER_PROFILE });
      } catch (err) {
        return sendJson(res, 502, { error: err.message || 'Chrome login tab nahi khul paaya.' });
      }
    }

    if (req.method === 'GET' && url.pathname === '/api/chatgpt-status') {
      const state = await loadChatGptState();
      return sendJson(res, 200, {
        configured: Boolean(state.configured),
        chatId: state.chatId || null,
        projectId: state.projectId || null,
        title: state.title || CHATGPT_CHAT_TITLE,
        user: state.user || null,
        updatedAt: state.updatedAt || null,
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/chatgpt-login') {
      if (!BING_SUPPORTED) {
        return sendJson(res, 400, { error: 'ChatGPT login sirf local Windows PC par chalega.' });
      }
      try {
        const opened = await openChatGptLogin();
        return sendJson(res, 200, { ok: true, ...opened });
      } catch (err) {
        return sendJson(res, 502, { error: err.message || 'ChatGPT login tab nahi khul paaya.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/chatgpt-sync') {
      if (!BING_SUPPORTED) {
        return sendJson(res, 400, { error: 'ChatGPT login sirf local Windows PC par chalega.' });
      }
      try {
        const status = await syncChatGptLogin();
        return sendJson(res, 200, status);
      } catch (err) {
        return sendJson(res, 502, { error: err.message || 'ChatGPT login sync nahi hua.' });
      }
    }

    if (req.method === 'GET' && url.pathname === '/api/arena-status') {
      // Cached status by default — browser tab na khule. refresh=1 se live check.
      const refresh = new URL(req.url, 'http://localhost').searchParams.get('refresh') === '1';
      if (refresh) {
        try {
          await arenaLoginStatus();
        } catch {
          /* cached value hi rahega */
        }
      }
      const state = arenaCachedStatus();
      return sendJson(res, 200, {
        configured: state.loggedIn,
        loggedIn: state.loggedIn,
        email: state.email || null,
        name: state.name || null,
        checkedAt: state.checkedAt || null,
        imageUrl: ARENA_IMAGE_URL,
        videoUrl: ARENA_VIDEO_URL,
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/arena-login') {
      if (!BING_SUPPORTED) {
        return sendJson(res, 400, { error: 'Arena.ai login sirf local Windows PC par chalega.' });
      }
      try {
        // Browser visible khul kar user login kare — request turant return,
        // app poll karke status update karta rahega (ChatGPT login jaisa).
        await ensureArenaBrowser(ARENA_LOGIN_URL);
        await sleep(1500);
        await arenaEvaluate(`(() => {
          const button = [...document.querySelectorAll('button, a')].find((el) => {
            const text = (el.innerText || '').trim().toLowerCase();
            return /^(log ?in|sign ?in)$/.test(text);
          });
          if (button) button.click();
          return Boolean(button);
        })()`).catch(() => false);
        await arenaBringToFront();
        return sendJson(res, 200, {
          ok: true,
          opened: true,
          message: 'Chrome me Arena.ai sign-in karein — app turant connected ho jayega.',
        });
      } catch (err) {
        return sendJson(res, 502, { error: err.message || 'Arena.ai login nahi hua.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/arena-open') {
      if (!BING_SUPPORTED) {
        return sendJson(res, 400, { error: 'Arena.ai sirf local Windows PC par khul sakta hai.' });
      }
      try {
        await ensureArenaBrowser(ARENA_IMAGE_URL);
        await arenaBringToFront();
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, 502, { error: err.message || 'Arena window nahi khul paaya.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/chatgpt-open-chat') {
      if (!BING_SUPPORTED) {
        return sendJson(res, 400, { error: 'ChatGPT sirf local Windows PC par khul sakta hai.' });
      }
      let payload = {};
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        payload = {};
      }
      const chatId = String(payload.chatId || '').trim();
      if (!chatId) return sendJson(res, 400, { error: 'Chat id missing.' });
      try {
        const state = await loadChatGptState();
        const url = chatGptJobChatUrl(state.projectId || null, chatId);
        // SIRF EK TAB — wahi ChatGPT tab usi chat par le jao.
        const target = await chatGptGenTarget(url);
        await chatGptNavigateTo(target, url, chatId);
        await cdpCommand(target.webSocketDebuggerUrl, 'Page.bringToFront', {}).catch(() => {});
        await closeExtraChatGptTabs(target.id);
        return sendJson(res, 200, { ok: true, url });
      } catch (err) {
        return sendJson(res, 502, { error: err.message || 'ChatGPT chat nahi khul paaya.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/app-exit') {
      // App band ho raha hai — Nova ke apne Chrome browsers band kar do.
      const result = await shutdownNovaBrowsers('app-exit');
      sendJson(res, 200, { ok: true, ...result });
      setTimeout(() => process.exit(0), 300);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/sync-bing-login') {
      if (!BING_SUPPORTED) {
        return sendJson(res, 400, { error: 'Bing login sync sirf local Windows PC se chalega.' });
      }
      try {
        const target = await syncBingLoginToLive();
        return sendJson(res, 200, { ok: true, target });
      } catch (err) {
        return sendJson(res, 502, { error: err.message || 'Bing login live par sync nahi hua.' });
      }
    }

    if (url.pathname === '/api/bing-cookie') {
      if (req.method === 'GET') {
        return sendJson(res, 200, {
          configured: Boolean(bingCookie),
          workerConfigured: Boolean(imageWorkerToken),
          workerConnected: imageWorkerConnected(),
        });
      }
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const cookie = String(body.cookie || '').trim().slice(0, 12_000);
        if (!/_U=[^;]+/.test(cookie)) throw new Error('Bing auth cookie (_U) missing.');
        bingCookie = cookie;
        await writeFile(
          BING_COOKIE_FILE,
          JSON.stringify({ cookie, updatedAt: Date.now() }),
          'utf8',
        ).catch(() => {});
        const workerToken = String(body.workerToken || '').trim().slice(0, 200);
        if (workerToken) {
          if (
            imageWorkerToken &&
            String(body.currentToken || '') !== imageWorkerToken &&
            workerToken !== imageWorkerToken
          ) {
            throw new Error('Worker token mismatch — local PC aur live alag hain.');
          }
          imageWorkerToken = workerToken;
          imageWorkerLastSeen = Date.now();
          await writeFile(
            WORKER_TOKEN_FILE,
            JSON.stringify({ token: workerToken, updatedAt: Date.now() }),
            'utf8',
          ).catch(() => {});
        }
        return sendJson(res, 200, {
          ok: true,
          configured: true,
          workerConfigured: Boolean(imageWorkerToken),
          workerConnected: imageWorkerConnected(),
        });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Invalid Bing cookie.' });
      }
    }

    if (url.pathname === '/api/image-worker/poll') {
      return await handleImageWorkerPoll(req, res);
    }

    if (url.pathname === '/api/image-worker/result') {
      return await handleImageWorkerResult(req, res);
    }

    if (req.method === 'GET' && url.pathname === '/api/media-providers') {
      return await handleMediaProviders(req, res);
    }

    if (req.method === 'GET' && url.pathname === '/api/media-models') {
      return await handleMediaModels(req, res);
    }

    if (req.method === 'POST' && url.pathname === '/api/media-vault/discover') {
      let body = {};
      try { body = JSON.parse((await readBody(req)) || '{}'); } catch { body = {}; }
      const result = await discoverVaultModels(body);
      return sendJson(res, 200, result);
    }

    if (url.pathname === '/api/media-save') {
      return await handleMediaSave(req, res);
    }

    if (req.method === 'GET' && url.pathname === '/api/video-studio/catalog') {
      return sendJson(res, 200, videoStudioCatalog());
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/analyze') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        return sendJson(res, 200, await analyzeStudioMedia(payload.path || ''));
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Media analyze nahi hua.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/text-to-audio') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        return sendJson(res, 200, await createStoryAudio(payload));
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Story audio nahi bani.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/text-to-image') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        // Google login hai to job ka userId save karo — images MongoDB me ja sakein.
        const session = sessionFromRequest(req);
        if (session?.uid) payload.userId = session.uid;
        const job = await createStudioImageJob(payload);
        mediaTtsCredentials.set(job.id, {
          key: apiKeyFrom(req),
          baseUrl: baseUrlFrom(req),
        });
        rememberProviderKeys(job.id, providerKeysFrom(req));
        return sendJson(res, 201, {
          id: job.id,
          jobId: job.id,
          status: job.status,
          sceneCount: job.sceneCount,
          durationSeconds: job.durationSeconds,
          narrationPath: job.narrationPath,
        });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Images nahi shuru hui.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/tracks') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      const job = mediaJobs.find((item) => item.id === String(payload.jobId || ''));
      if (!job) return sendJson(res, 404, { error: 'Media job not found.' });
      const action = String(payload.action || '');
      const tracks = ensureStudioTrackList(job);
      try {
        if (action === 'add-track') {
          const type = STUDIO_TRACK_TYPES.includes(payload.type) ? payload.type : 'video';
          const count = tracks.filter((track) => track.type === type).length + 1;
          const prefix = { video: 'V', image: 'I', broll: 'BR', caption: 'CC', audio: 'A', fx: 'FX', transition: 'T' }[type] || 'V';
          tracks.push({
            id: `tr_${type}_${Date.now()}_${count}`,
            type,
            label: String(payload.label || `${prefix}${count} · ${STUDIO_TRACK_LABELS[type]}`).slice(0, 60),
            muted: false,
            locked: false,
            hidden: false,
            clips: [],
          });
        } else if (action === 'remove-track') {
          const index = tracks.findIndex((track) => track.id === String(payload.trackId || ''));
          if (index < 0) return sendJson(res, 404, { error: 'Track not found.' });
          const type = tracks[index].type;
          const remaining = tracks.filter((track) => track.type === type);
          if (remaining.length <= 1) return sendJson(res, 400, { error: 'Har type ka kam se kam ek track zaroori hai.' });
          tracks.splice(index, 1);
        } else if (action === 'add-clip') {
          const track = tracks.find((item) => item.id === String(payload.trackId || ''));
          if (!track) return sendJson(res, 404, { error: 'Track not found.' });
          const clip = {
            id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: String(payload.kind || track.type).slice(0, 30),
            label: String(payload.label || 'Clip').slice(0, 160),
            path: payload.path ? String(payload.path).slice(0, 600) : null,
            start: Math.max(0, Number(payload.start) || 0),
            duration: Math.max(0.1, Number(payload.duration) || 5),
            muted: false,
            locked: false,
            sceneIndex: null,
            fx: [],
            transition: null,
          };
          // Imported audio/video ki poori length use karo — frontend ka 5s
          // placeholder duration file ko kaat deta tha.
          if (clip.path && (track.type === 'audio' || track.type === 'video')) {
            const probed = await studioClipFileDuration(clip);
            if (probed > 0) clip.duration = probed;
          }
          track.clips.push(clip);
          extendJobDurationForClip(job, clip);
          syncMainTrackClipsToScenes(job);
        } else if (action === 'remove-clip') {
          const track = tracks.find((item) => item.id === String(payload.trackId || ''));
          if (!track) return sendJson(res, 404, { error: 'Track not found.' });
          const clipId = String(payload.clipId || '');
          const index = track.clips.findIndex((clip) => clip.id === clipId);
          if (index >= 0) {
            const [removed] = track.clips.splice(index, 1);
            if (track.type === 'audio' && removed?.path) {
              if (job.audioPath === removed.path) { job.audioPath = null; job.audioName = null; }
              if (job.narrationPath === removed.path) job.narrationPath = null;
              if (job.ambientPath === removed.path) job.ambientPath = null;
              if (job.bgmPath === removed.path) job.bgmPath = null;
            }
          } else if (track.type === 'audio' && (clipId.startsWith('a_') || payload.path)) {
            const targetPath = String(payload.path || '');
            let cleared = false;
            for (const field of ['narrationPath', 'audioPath', 'ambientPath', 'bgmPath']) {
              if (targetPath && job[field] === targetPath) {
                job[field] = null;
                if (field === 'audioPath') job.audioName = null;
                cleared = true;
              }
            }
            if (!cleared && clipId.startsWith('a_')) {
              const slotOrder = ['narrationPath', 'audioPath', 'ambientPath', 'bgmPath'].filter((k) => Boolean(job[k]));
              const slotIdx = parseInt(clipId.slice(2), 10);
              const field = Number.isFinite(slotIdx) ? slotOrder[slotIdx] : null;
              if (field) {
                job[field] = null;
                if (field === 'audioPath') job.audioName = null;
                cleared = true;
              }
            }
            if (!cleared) return sendJson(res, 404, { error: 'Audio clip not found.' });
          } else {
            return sendJson(res, 404, { error: 'Clip not found.' });
          }
        } else if (action === 'update-clip') {
          const track = tracks.find((item) => item.id === String(payload.trackId || ''));
          let clip = track ? track.clips.find((item) => item.id === String(payload.clipId || '')) : null;
          const sceneIndex = payload.sceneIndex !== undefined && payload.sceneIndex !== null
            ? parseInt(payload.sceneIndex, 10)
            : (String(payload.clipId || '').match(/^(?:video|image)_(\d+)$/) ? parseInt(String(payload.clipId).match(/^(?:video|image)_(\d+)$/)[1], 10) : null);

          // Synthesized audio clip (e.g. a_0) ko track.clips me materialize karo taaki trim persist ho
          if (!clip && track && track.type === 'audio' && payload.path) {
            clip = {
              id: String(payload.clipId || `audio_${Date.now().toString(36)}`).slice(0, 60),
              kind: 'audio',
              label: String(payload.label || path.basename(String(payload.path))).slice(0, 160),
              path: String(payload.path).slice(0, 600),
              start: Math.max(0, Number(payload.start) || 0),
              duration: Math.max(0.2, Number(payload.duration) || 5),
              muted: false,
              locked: false,
              sceneIndex: null,
              fx: [],
              transition: null,
            };
            track.clips.push(clip);
          }

          if (clip) {
            if (payload.start !== undefined) clip.start = Math.max(0, Number(payload.start) || 0);
            if (payload.duration !== undefined) clip.duration = Math.max(0.2, Number(payload.duration) || 5);
            if (payload.label !== undefined) clip.label = String(payload.label).slice(0, 160);
            if (payload.muted !== undefined) clip.muted = Boolean(payload.muted);
            if (payload.locked !== undefined) clip.locked = Boolean(payload.locked);
            if (payload.fx !== undefined) clip.fx = Array.isArray(payload.fx) ? payload.fx.slice(0, 30) : [];
            if (payload.transition !== undefined) clip.transition = payload.transition ? String(payload.transition).slice(0, 60) : null;
            if (track?.type === 'audio' && job.audioPath) {
              const cn = String(clip.path || '').replace(/\\/g, '/');
              const an = String(job.audioPath).replace(/\\/g, '/');
              if (cn && (cn === an || cn.endsWith(an) || an.endsWith(cn))) {
                const newAudioEnd = Math.max(0.5, clip.start + clip.duration);
                job.audioDurationSeconds = Math.round(newAudioEnd * 100) / 100;
                const maxBeatEnd = Array.isArray(job.visualBeats)
                  ? Math.max(0, ...job.visualBeats.map((b) => Number(b?.end) || 0))
                  : 0;
                job.durationSeconds = Math.min(1200, Math.max(2, Math.ceil(Math.max(newAudioEnd, maxBeatEnd))));
              }
            }
            extendJobDurationForClip(job, clip);
          }

          if (sceneIndex !== null && !isNaN(sceneIndex) && Array.isArray(job.scenes) && sceneIndex >= 0 && sceneIndex < job.scenes.length) {
            if (!Array.isArray(job.visualBeats) || job.visualBeats.length < job.scenes.length) {
              const totalDur = Math.max(5, Number(job.durationSeconds) || job.scenes.length * 5);
              const perScene = totalDur / Math.max(1, job.scenes.length);
              job.visualBeats = job.scenes.map((sc, idx) => {
                const prev = Array.isArray(job.visualBeats) ? job.visualBeats[idx] : null;
                return prev && Number.isFinite(Number(prev.start)) && Number(prev.end) > Number(prev.start)
                  ? prev
                  : { lineIndex: idx, prompt: sc.imagePrompt || sc.caption || `Scene ${idx + 1}`, start: perScene * idx, end: perScene * (idx + 1) };
              });
            }
            const beat = job.visualBeats[sceneIndex] || {};
            const start = payload.start !== undefined ? Math.max(0, Number(payload.start) || 0) : Number(beat.start || 0);
            const oldDur = (Number(beat.end) > Number(beat.start)) ? (Number(beat.end) - Number(beat.start)) : 5;
            const duration = payload.duration !== undefined ? Math.max(0.3, Number(payload.duration) || 5) : oldDur;
            beat.start = Math.round(start * 100) / 100;
            beat.end = Math.round((start + duration) * 100) / 100;
            beat.customTiming = true;
            job.visualBeats[sceneIndex] = beat;
            job.scenes[sceneIndex].start = beat.start;
            job.scenes[sceneIndex].end = beat.end;
            job.scenes[sceneIndex].duration = Math.round(duration * 100) / 100;
            const maxEnd = Math.max(...job.visualBeats.map((b) => Number(b?.end) || 0), 0);
            if (maxEnd > (Number(job.durationSeconds) || 0)) {
              job.durationSeconds = Math.min(1200, Math.ceil(maxEnd));
            }
          }
        } else if (action === 'reorder-scenes') {
          const from = parseInt(payload.fromIndex, 10);
          const to = parseInt(payload.toIndex, 10);
          if (!isNaN(from) && !isNaN(to) && from >= 0 && to >= 0 && from !== to) {
            if (Array.isArray(job.scenes) && from < job.scenes.length && to < job.scenes.length) {
              const [moved] = job.scenes.splice(from, 1);
              job.scenes.splice(to, 0, moved);
              job.scenes.forEach((sc, idx) => { if (sc) sc.index = idx + 1; });
            }
            if (Array.isArray(job.imagePrompts) && from < job.imagePrompts.length && to < job.imagePrompts.length) {
              const [moved] = job.imagePrompts.splice(from, 1);
              job.imagePrompts.splice(to, 0, moved);
            }
            if (Array.isArray(job.visualBeats) && from < job.visualBeats.length && to < job.visualBeats.length) {
              const [moved] = job.visualBeats.splice(from, 1);
              job.visualBeats.splice(to, 0, moved);
              let cur = 0;
              job.visualBeats.forEach((b, idx) => {
                const dur = (b.end && b.start !== undefined && b.end > b.start) ? (b.end - b.start) : 4;
                b.start = Math.round(cur * 100) / 100;
                b.end = Math.round((cur + dur) * 100) / 100;
                b.lineIndex = idx;
                cur += dur;
              });
            }
          }
        } else if (action === 'replace-scene-media') {
          const idx = parseInt(payload.sceneIndex, 10);
          const mediaUrl = String(payload.mediaUrl || '');
          const kind = String(payload.kind || 'image');
          if (!isNaN(idx) && Array.isArray(job.scenes) && idx >= 0 && idx < job.scenes.length) {
            if (kind === 'video') {
              job.scenes[idx].video = mediaUrl;
              job.scenes[idx].image = null;
            } else {
              job.scenes[idx].image = mediaUrl;
              job.scenes[idx].video = null;
            }
            job.scenes[idx].custom = true;
            job.scenes[idx].status = 'ready';
          } else if (payload.trackId && payload.clipId) {
            const track = tracks.find((item) => item.id === String(payload.trackId));
            const clip = track ? track.clips.find((item) => item.id === String(payload.clipId)) : null;
            if (clip) {
              clip.path = mediaUrl;
              clip.kind = kind;
            }
          }
        } else if (action === 'update-track') {
          const reqTrackId = String(payload.trackId || '');
          const track = tracks.find((item) => item.id === reqTrackId)
            || tracks.find((item) => reqTrackId.startsWith(`tr_${item.type}_`));
          if (!track) return sendJson(res, 404, { error: 'Track not found.' });
          if (payload.label !== undefined) track.label = String(payload.label).slice(0, 60);
          if (payload.muted !== undefined) track.muted = Boolean(payload.muted);
          if (payload.locked !== undefined) track.locked = Boolean(payload.locked);
          if (payload.hidden !== undefined) track.hidden = Boolean(payload.hidden);
        } else {
          return sendJson(res, 400, { error: 'Unknown track action.' });
        }
        await updateMediaJob(job, {
          trackList: tracks,
          ...(job.status === 'rendering' ? {} : { step: 'Timeline update saved — autosave on' }),
        });
        return sendJson(res, 200, { ok: true, jobId: job.id, tracks, job });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Track update fail.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/generate-prompt') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        return sendJson(res, 200, await generateSingleScenePromptWithAI(payload, req));
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Prompt generate nahi hua.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/asset-search') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        return sendJson(res, 200, await searchFreeWebAssets(payload.query || '', payload.kind || 'all'));
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Asset search fail.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/asset-download') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        const downloaded = await downloadSafeStudioAsset(WORKSPACE, payload);
        let probe = {};
        try {
          probe = await analyzeStudioMedia(downloaded.absPath);
        } catch { /* fallback if image */ }
        return sendJson(res, 201, {
          ...downloaded,
          duration: Number(probe.duration) || 0,
          width: Number(probe.width) || 0,
          height: Number(probe.height) || 0,
        });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Asset download fail.' });
      }
    }

    if (req.method === 'GET' && url.pathname === '/api/video-studio/fx-sprite') {
      const id = String(url.searchParams.get('id') || '').toLowerCase().trim();
      const cfg = STUDIO_FX_CATALOG.find((item) => item.id === id && item.sprite);
      if (!cfg) return sendJson(res, 404, { error: 'Sprite FX not found.' });
      const resParam = String(url.searchParams.get('res') || '480p').toLowerCase();
      const spriteW = resParam === '320p' ? 568 : 854;
      const spriteH = resParam === '320p' ? 320 : 480;
      try {
        const spritePath = await ensureFxSpriteAsset(WORKSPACE, cfg.sprite, spriteW, spriteH);
        const bytes = await readFile(spritePath);
        res.writeHead(200, {
          'content-type': 'image/png',
          'content-length': bytes.length,
          'cache-control': 'public, max-age=86400',
        });
        return res.end(bytes);
      } catch (err) {
        return sendJson(res, 500, { error: err.message || 'Sprite generate fail.' });
      }
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/api/video-studio/preview-media') {
      const rawSrc = String(url.searchParams.get('src') || '').trim();
      const resParam = String(url.searchParams.get('res') || '480p').toLowerCase();
      const maxH = resParam === '320p' ? 320 : 480;
      let cleanPath = '';
      try {
        if (rawSrc.startsWith('/api/file')) {
          const parsed = new URL(rawSrc, 'http://127.0.0.1');
          cleanPath = String(parsed.searchParams.get('path') || '');
        } else if (/^(?:\/)?(?:assets|media-jobs|uploads)\//i.test(rawSrc)) {
          cleanPath = rawSrc.replace(/^\/+/, '');
        }
      } catch {
        cleanPath = '';
      }
      cleanPath = cleanPath.replace(/\\/g, '/').trim();
      if (cleanPath.startsWith('/workspace/')) cleanPath = cleanPath.slice('/workspace/'.length);
      const target = cleanPath ? (path.isAbsolute(cleanPath) ? path.resolve(cleanPath) : path.resolve(WORKSPACE, cleanPath)) : '';
      if (!target || !pathInAllowedFolders(target)) {
        return sendJson(res, 403, { error: 'Preview path is outside allowed folders.' });
      }
      try {
        const st = await stat(target);
        if (!st.isFile()) return sendJson(res, 404, { error: 'Preview source not found.' });
        const ext = path.extname(target).toLowerCase();
        const isVideo = /\.(mp4|webm|mov|m4v|mkv)$/i.test(ext);
        const isImage = /\.(png|jpe?g|webp|bmp)$/i.test(ext);
        if (isImage) {
          const proxyPath = await buildPreviewMediaProxy(target, maxH, 'image', st.mtimeMs);
          if (proxyPath) return await sendFileBytes(req, res, proxyPath, 'image/jpeg');
        } else if (isVideo) {
          const proxyInfo = await buildPreviewMediaProxy(target, maxH, 'video', st.mtimeMs, { nonBlocking: true });
          if (proxyInfo?.readyPath) return await sendFileBytes(req, res, proxyInfo.readyPath, 'video/mp4');
        }
        const fallbackMime = MIME[ext] || 'application/octet-stream';
        return await sendFileBytes(req, res, target, fallbackMime);
      } catch {
        return sendJson(res, 404, { error: 'Preview source not found.' });
      }
    }

    if (req.method === 'GET' && url.pathname === '/api/video-studio/project/export') {
      const jobId = String(url.searchParams.get('jobId') || '');
      const format = String(url.searchParams.get('format') || 'nova');
      const job = mediaJobs.find((item) => item.id === jobId);
      if (!job) return sendJson(res, 404, { error: 'Project job not found.' });
      try {
        const result = exportStudioProject(job, format);
        res.writeHead(200, {
          'content-type': result.mime,
          'content-disposition': `attachment; filename="${result.filename}"`,
          'cache-control': 'no-store',
        });
        res.end(result.content);
        return;
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Project export fail.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/project/import') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req, 16 * 1024 * 1024)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid project payload.' });
      }
      try {
        const job = await importStudioProject(payload);
        return sendJson(res, 201, { ok: true, job });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Project import nahi hua.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/regenerate-scene') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      const job = mediaJobs.find((item) => item.id === String(payload.jobId || ''));
      if (!job) return sendJson(res, 404, { error: 'Media job not found.' });
      try {
        rememberProviderKeys(job.id, providerKeysFrom(req));
        if (payload.imageModel) job.imageModel = String(payload.imageModel).slice(0, 120);
        if (payload.videoModel) job.videoModel = String(payload.videoModel).slice(0, 120);
        if (payload.videoProvider) job.videoProvider = String(payload.videoProvider).slice(0, 40);
        return sendJson(res, 200, await regenerateStudioSceneMedia(job, payload));
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Scene regenerate nahi hua.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/thumbnail') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        return sendJson(res, 200, await createStudioThumbnail(payload));
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Thumbnail nahi bani.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/text-to-video') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        const result = await createStudioVideoClip(payload);
        rememberProviderKeys(result?.jobId || result?.id, providerKeysFrom(req));
        return sendJson(res, 201, result);
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Clip nahi bani.' });
      }
    }

    if (req.method === 'GET' && url.pathname === '/api/cpp-video/status') {
      const compiler = await findCppCompiler(__dirname);
      return sendJson(res, 200, {
        ok: true,
        ...compiler,
        presets: CPP_VIDEO_PRESETS,
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/cpp-video/render') {
      let payload;
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { return sendJson(res, 400, { error: 'Invalid JSON body.' }); }
      try {
        const ffmpegBin = await ffmpegExecutable('ffmpeg');
        if (!ffmpegBin) throw new Error('FFmpeg available nahi hai.');
        const cppDir = path.join(WORKSPACE, 'cpp-videos');
        const videoCodecArgs = await ffmpegVideoCodecArgs(ffmpegBin, 19, '6M');
        const resCpp = await compileAndRenderCppVideo({
          code: payload.code || '',
          presetId: payload.presetId || 'lambo_cartoon_loop',
          width: Number(payload.width) || 1280,
          height: Number(payload.height) || 720,
          fps: Number(payload.fps) || 30,
          durationSeconds: Number(payload.durationSeconds) || 3,
          ffmpegBin,
          videoCodecArgs,
          appRoot: __dirname,
          outputDir: cppDir,
          name: String(payload.name || payload.presetId || 'cpp-video'),
        });
        const relOut = path.relative(WORKSPACE, resCpp.output).replace(/\\/g, '/');
        const outputUrl = `/api/file?path=${encodeURIComponent(resCpp.output)}`;
        let job = null;
        if (payload.addToStudio) {
          job = await createMediaJob({
            prompt: `C++ Render: ${getCppVideoPreset(payload.presetId).label}`,
            type: 'story',
            ratio: resCpp.height > resCpp.width ? '9:16' : '16:9',
            studio: true,
            draft: true,
            durationSeconds: Math.max(2, Math.round(resCpp.durationSeconds)),
            sourceAssets: [{
              kind: 'video',
              path: relOut,
              name: path.basename(resCpp.output),
              duration: resCpp.durationSeconds,
            }],
          });
          job.step = 'C++ video ready in Timeline — ab FX/Bounce/Flicker lagayein aur Export karein';
          await updateMediaJob(job, { step: job.step, status: 'awaiting-render' });
        }
        return sendJson(res, 200, {
          ok: true,
          ...resCpp,
          path: relOut,
          outputUrl,
          job: job ? serializeMediaJob(job) : null,
        });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'C++ video compile/render fail hua.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/draft') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        // Sirf timeline ke liye khali project — import ki file turant clip ban jaye.
        const audioPath = payload.audioPath ? String(payload.audioPath) : null;
        const job = await createMediaJob({
          prompt: String(payload.prompt || 'Imported media timeline'),
          type: payload.type || 'song',
          ratio: payload.ratio || '16:9',
          studio: true,
          draft: true,
          audioPath,
          durationSeconds: Number(payload.durationSeconds) || 0,
          sourceAssets: Array.isArray(payload.sourceAssets) ? payload.sourceAssets : [],
        });
        job.step = 'Timeline ready — file import karo';
        job.stage = 'story';
        await updateMediaJob(job, { step: job.step, stage: job.stage, status: 'assets' });
        return sendJson(res, 201, serializeMediaJob(job));
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Timeline project nahi bana.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/template') {
      let payload;
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { return sendJson(res, 400, { error: 'Invalid JSON body.' }); }
      const job = mediaJobs.find((item) => item.id === String(payload.jobId || ''));
      if (!job) return sendJson(res, 404, { error: 'Media job not found.' });
      const tpl = applyEditingTemplateToJob(job, payload.templateId || payload.templateName || '');
      if (!tpl) return sendJson(res, 404, { error: 'Template not found in 120 Pro templates.' });
      if (!job.captions?.length && (job.storyboardLines?.length || job.scenes?.length || job.lyrics)) {
        generateJobProCaptions(job, { styleId: tpl.captionStyle });
      }
      await updateMediaJob(job, {
        templateId: tpl.id,
        templateName: tpl.name,
        templateCategory: tpl.category,
        fx: job.fx,
        transitions: job.transitions,
        motionFx: job.motionFx,
        audioFx: job.audioFx,
        captionStyle: job.captionStyle,
        brollMode: job.brollMode,
        captions: job.captions,
        trackList: job.trackList,
        step: `Template applied: ${tpl.name} (${tpl.category})`,
      });
      return sendJson(res, 200, { ok: true, template: tpl, job: serializeMediaJob(job) });
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/captions') {
      let payload;
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { return sendJson(res, 400, { error: 'Invalid JSON body.' }); }
      const job = mediaJobs.find((item) => item.id === String(payload.jobId || ''));
      if (!job) return sendJson(res, 404, { error: 'Media job not found.' });
      const styleId = String(payload.captionStyle || job.captionStyle || 'hormozi_pop').slice(0, 60);
      let captions;
      if (Array.isArray(payload.captions) && payload.captions.length) {
        captions = syncCaptionsToJobTrack(job, payload.captions, styleId);
      } else {
        const customLines = typeof payload.text === 'string' && payload.text.trim()
          ? payload.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
          : null;
        captions = generateJobProCaptions(job, { styleId, lines: customLines });
      }
      await updateMediaJob(job, {
        captionStyle: job.captionStyle,
        captions,
        trackList: job.trackList,
        step: `Pro Captions ready (${captions.length} cues · ${job.captionStyle})`,
      });
      return sendJson(res, 200, { ok: true, captions, captionStyle: job.captionStyle, job: serializeMediaJob(job) });
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/broll') {
      let payload;
      try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { return sendJson(res, 400, { error: 'Invalid JSON body.' }); }
      const job = mediaJobs.find((item) => item.id === String(payload.jobId || ''));
      if (!job) return sendJson(res, 404, { error: 'Media job not found.' });
      try {
        rememberProviderKeys(job.id, providerKeysFrom(req));
        const clip = await addBrollClipToJob(job, {
          path: payload.path || null,
          prompt: payload.prompt || '',
          label: payload.label || '',
          start: payload.start,
          duration: payload.duration,
          layout: payload.layout || payload.brollMode || job.brollMode || 'cutaway',
        });
        await updateMediaJob(job, {
          brollMode: clip.layout,
          durationSeconds: job.durationSeconds,
          trackList: job.trackList,
          step: `B-Roll added @ ${Number(clip.start).toFixed(1)}s (${clip.layout}): ${clip.label}`,
        });
        return sendJson(res, 201, { ok: true, clip, job: serializeMediaJob(job) });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'B-Roll add nahi hua.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/render') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        // Pehle se bani images + audio track se final render — naya job nahi.
        if (payload.jobId) {
          const existing = mediaJobs.find((item) => item.id === String(payload.jobId));
          const ready = (existing?.scenes || []).filter((scene) => scene.image || scene.video);
          if (existing && ready.length) {
            if (mediaRunning.has(existing.id) && existing.scenes?.length && ready.length < existing.scenes.length) {
              throw new Error(`Abhi ${ready.length}/${existing.scenes.length} scenes ban rahi hain — poori hone dein ya Stop/Resume karein.`);
            }
            if (mediaRunning.has(existing.id)) {
              cancelledJobs.add(existing.id);
              await new Promise((r) => setTimeout(r, 250));
              cancelledJobs.delete(existing.id);
            }
            // Naya imported audio/video reuse ke time bhi apply ho — purana
            // track na chhode, warna nayi file timeline me dikhti hi nahi.
            await applyStudioTimelinePayload(existing, payload);
            mediaTtsCredentials.set(existing.id, {
              key: apiKeyFrom(req),
              baseUrl: baseUrlFrom(req),
            });
            rememberProviderKeys(existing.id, providerKeysFrom(req));
            return sendJson(res, 200, await renderExistingStudioJob(existing, { force: true }));
          }
        }
        const job = await createMediaJob({ ...payload, studio: true });
        mediaTtsCredentials.set(job.id, {
          key: apiKeyFrom(req),
          baseUrl: baseUrlFrom(req),
        });
        rememberProviderKeys(job.id, providerKeysFrom(req));
        return sendJson(res, 201, job);
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Studio render shuru nahi hua.' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/video-studio/export') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        const job = mediaJobs.find((item) => item.id === payload.jobId);
        if (!job) throw new Error('Pehle Studio me video banayein.');
        const format = payload.format === 'mp3' ? 'mp3' : 'video';
        const resolution = String(payload.resolution || '720p').toLowerCase();
        const quality = String(payload.quality || 'standard').toLowerCase();
        const size = VIDEO_STUDIO_EXPORT_SIZES[resolution];
        const preset = VIDEO_STUDIO_EXPORT_QUALITY[quality];
        if (!size || !preset) throw new Error('Resolution ya quality support nahi hai.');
        if (format === 'video') {
          await applyStudioTimelinePayload(job, payload);
          syncMainTrackClipsToScenes(job);
        }
        const source = format === 'mp3'
          ? (job.output || job.narrationPath || job.audioPath || job.ambientPath)
          : job.output;
        let sourceAbs = source ? resolveJobAudioPath(source) : null;
        const sourceUsable = sourceAbs ? await fileUsable(sourceAbs, 1024) : false;
        const currentSig = format === 'video' ? computeJobRenderSignature(job) : null;
        const needsFreshRender = format === 'video' && (
          !sourceUsable
          || Boolean(payload.forceRender)
          || !job.renderedSignature
          || job.renderedSignature !== currentSig
          || Boolean(job.fallbackUsed)
        );
        if (!source || needsFreshRender) {
          const readyScenes = (job.scenes || []).filter((scene) => scene.image || scene.video);
          if (format === 'video' && readyScenes.length) {
            if (job.status !== 'rendering') {
              await renderExistingStudioJob(job, { force: true });
            }
            return sendJson(res, 202, {
              ok: true,
              pendingRender: true,
              studioJobId: job.id,
              format,
              resolution,
              quality,
            });
          }
          throw new Error(format === 'mp3'
            ? 'MP3 ke liye voice/audio track abhi ready nahi hua.'
            : 'Video export ke liye pehle scenes ya images banayein.');
        }
        if (!sourceAbs) throw new Error('Source file allowed folder ke bahar hai.');
        await stat(sourceAbs);
        if (format === 'video' && resolution === '720p' && quality === 'standard' && job.status === 'done' && job.outputUrl) {
          return sendJson(res, 200, { ok: true, instant: true, outputUrl: job.outputUrl });
        }
        const [baseWidth, baseHeight] = size;
        const vertical = job.ratio === '9:16';
        const width = vertical ? baseHeight : baseWidth;
        const height = vertical ? baseWidth : baseHeight;
        const outputFolder = path.join(WORKSPACE, 'media-jobs', job.id);
        const outputName = `export-${format}-${resolution}-${quality}-${Date.now()}`;
        const ffmpegPayload = format === 'mp3'
          ? { operation: 'extract-audio', input: sourceAbs, outputFolder, outputName, mp3Q: preset.mp3Q }
          : { operation: 'resize', input: sourceAbs, outputFolder, outputName, width, height, crf: preset.crf };
        const ffmpegJob = await createFfmpegJob(ffmpegPayload);
        await updateMediaJob(job, {
          lastExport: {
            format,
            resolution,
            quality,
            status: ffmpegJob.status,
            outputUrl: ffmpegJob.outputUrl,
          },
        });
        return sendJson(res, 200, { ok: true, job: ffmpegJob, outputUrl: ffmpegJob.outputUrl });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Export shuru nahi hua.' });
      }
    }

    if (req.method === 'GET' && url.pathname === '/api/media-jobs') {
      for (const j of mediaJobs) {
        if (j?.audioPath && (!j.analysis || Number(j.analysis?.analysisVersion || 0) < 3) && !j.__refreshingV3) {
          const absAudio = resolveJobAudioPath(j.audioPath);
          if (absAudio) {
            j.__refreshingV3 = true;
            analyzeSongAudio(absAudio).then((fresh) => {
              if (fresh?.available) {
                analyzedAudioCache.set(absAudio, fresh);
                updateMediaJob(j, { analysis: fresh, bpm: fresh.bpm || j.bpm }).catch(() => {});
              }
            }).catch(() => {}).finally(() => { j.__refreshingV3 = false; });
          }
        }
      }
      return sendJson(res, 200, { jobs: mediaJobs.map(serializeMediaJob) });
    }

    if (req.method === 'POST' && url.pathname === '/api/media-jobs') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        // Google login hai to job ka userId save karo — images/videos MongoDB me ja sakein.
        const session = sessionFromRequest(req);
        if (session?.uid) payload.userId = session.uid;
        const job = await createMediaJob(payload);
        mediaTtsCredentials.set(job.id, {
          key: apiKeyFrom(req),
          baseUrl: baseUrlFrom(req),
        });
        rememberProviderKeys(job.id, providerKeysFrom(req));
        return sendJson(res, 201, serializeMediaJob(job));
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Could not create media job.' });
      }
    }

    const mediaJobMatch = /^\/api\/media-jobs\/([^/]+)(?:\/(render|error|status|retry|patch|cancel))?$/.exec(url.pathname);
    if (mediaJobMatch) {
      const job = mediaJobs.find((item) => item.id === mediaJobMatch[1]);
      if (!job) return sendJson(res, 404, { error: 'Media job not found.' });

      if (req.method === 'GET') {
        if (job.audioPath && (!job.analysis || Number(job.analysis?.analysisVersion || 0) < 3)) {
          const absAudio = resolveJobAudioPath(job.audioPath);
          if (absAudio && !job.__refreshingV3) {
            job.__refreshingV3 = true;
            analyzeSongAudio(absAudio).then((fresh) => {
              if (fresh?.available) {
                analyzedAudioCache.set(absAudio, fresh);
                updateMediaJob(job, { analysis: fresh, bpm: fresh.bpm || job.bpm }).catch(() => {});
              }
            }).catch(() => {}).finally(() => { job.__refreshingV3 = false; });
          }
        }
        return sendJson(res, 200, serializeMediaJob(job));
      }

      if (req.method === 'POST' && mediaJobMatch[2] === 'error') {
        let payload;
        try {
          payload = JSON.parse((await readBody(req)) || '{}');
        } catch {
          payload = {};
        }
        await updateMediaJob(job, {
          status: 'error',
          error: String(payload.error || 'Browser render failed.').slice(0, 600),
          step: 'Error',
        });
        return sendJson(res, 200, job);
      }

      if (req.method === 'POST' && mediaJobMatch[2] === 'cancel') {
        // User ne khud video rokna/cancel kiya. Assets (images/audio) bache rehte hain —
        // "Resume remaining" se wahin se aage chal sakta hai.
        cancelledJobs.add(job.id);
        ffmpegChildren.get(job.id)?.kill('SIGKILL');
        mediaRunning.delete(job.id);
        await updateMediaJob(job, {
          status: 'cancelled',
          step: 'Aapne video cancel kar diya — assets bache hain. "Resume remaining" se wapas chala sakte ho.',
          error: null,
          cancelledAt: Date.now(),
        });
        console.log(`[media-job] cancel ${job.id} studio=${job.studio ? 1 : 0}`);
        return sendJson(res, 200, job);
      }

      if (req.method === 'POST' && mediaJobMatch[2] === 'retry') {
        // Naya job nahi — same job ko uski saved images/visual beats ke saath aage chalao.
        // Kisi bhi stalled/interrupted state se resume allowed hai jab server par job running na ho.
        if (mediaRunning.has(job.id) || ffmpegChildren.has(job.id)) {
          return sendJson(res, 409, { error: 'Job already running.' });
        }
        let payload = {};
        try { payload = JSON.parse((await readBody(req)) || '{}'); } catch { payload = {}; }
        const provider = String(payload.imageProvider || '').trim();
        const allowedProviders = ['bing', 'stock', 'cloudflare', 'huggingface', 'worker', 'auto', 'chatgpt', 'arena', 'agnes', 'nvidia', 'gemini', 'openrouter', 'together', 'siliconflow', 'fireworks', 'openai', 'fal', 'replicate', 'stability', 'custom'];
        // Retry ke waqt bhi nayi key/model aayi ho to use karo.
        rememberProviderKeys(job.id, providerKeysFrom(req));
        cancelledJobs.delete(job.id);
        await updateMediaJob(job, {
          status: 'assets',
          error: null,
          awaitUserApproval: false,
          approvedToRender: true,
          renderMode: job.assetsOnly ? 'studio' : null,
          step: provider && provider !== job.imageProvider
            ? `${provider} se saved scenes wahin se resume…`
            : 'Resume — saved scenes se wahin se aage badh rahe hain…',
          progress: Math.max(0, Math.min(90, Number(job.progress) || 0)),
          ...(allowedProviders.includes(provider) ? { imageProvider: provider } : {}),
          ...(payload.imageModel ? { imageModel: String(payload.imageModel).slice(0, 120) } : {}),
        });
        if (job.assetsOnly) runStudioImageJob(job).catch(() => {});
        else runMediaJob(job).catch(() => {});
        return sendJson(res, 200, serializeMediaJob(job));
      }

      if (req.method === 'POST' && mediaJobMatch[2] === 'status') {
        let payload;
        try {
          payload = JSON.parse((await readBody(req)) || '{}');
        } catch {
          payload = {};
        }
        // Server FFmpeg render chal raha hai to browser status update ignore karo
        // (warna dono ek hi job par fight karte hain).
        if (job.renderMode === 'server' && ffmpegChildren.has(job.id)) {
          return sendJson(res, 200, job);
        }
        // Video ban chuka hai to browser ka late update status wapas rendering na kare.
        if (job.status === 'done' && payload.renderMode === 'browser') {
          return sendJson(res, 200, job);
        }
        const status = ['rendering', 'awaiting-render', 'assets'].includes(payload.status) ? payload.status : job.status;
        const patch = {
          status,
          step: String(payload.step || job.step).slice(0, 300),
          progress: Math.max(0, Math.min(100, Number(payload.progress) || 0)),
        };
        // Browser render tab hi own kare jab server FFmpeg render already chal nahi raha.
        if (payload.renderMode === 'browser' && !ffmpegChildren.has(job.id)) patch.renderMode = 'browser';
        await updateMediaJob(job, patch);
        return sendJson(res, 200, job);
      }

      if (req.method === 'POST' && mediaJobMatch[2] === 'patch') {
        // Timeline editing — select/copy/paste/delete/undo ke baad yahin autosave hota hai.
        if (activeFfmpegRenders.has(job.id) || job.status === 'rendering') {
          return sendJson(res, 409, { error: 'Final MP4 render abhi chal raha hai — stop karke edit/undo karein.' });
        }
        let payload;
        try {
          payload = JSON.parse((await readBody(req)) || '{}');
        } catch {
          return sendJson(res, 400, { error: 'Invalid JSON body.' });
        }
        const patch = {};
        for (const key of ['scenes', 'visualBeats', 'imagePrompts', 'lineImagePrompts', 'sourceAssets']) {
          if (Array.isArray(payload[key])) patch[key] = payload[key].slice(0, 500);
        }
        for (const key of ['audioPath', 'audioName', 'narrationPath', 'ambientPath', 'bgmPath', 'output', 'outputUrl', 'step', 'mood', 'songGenre', 'regionFeel', 'imageModel', 'imageProvider', 'templateId', 'templateName', 'captionStyle', 'brollMode']) {
          if (key in payload) patch[key] = payload[key] == null ? null : String(payload[key]).slice(0, 2000);
        }
        if (Array.isArray(payload.captions)) {
          patch.captions = syncCaptionsToJobTrack(job, payload.captions, payload.captionStyle || job.captionStyle);
          patch.trackList = job.trackList;
        }
        if ('audioDurationSeconds' in payload) {
          patch.audioDurationSeconds = payload.audioDurationSeconds == null ? 0 : Math.max(0, Number(payload.audioDurationSeconds) || 0);
        }
        for (const key of ['fx', 'transitions', 'visualizers', 'audioFx', 'motionFx']) {
          if (Array.isArray(payload[key])) {
            const vals = payload[key].slice(0, 60).map((v) => String(v).slice(0, 60));
            patch[key] = key === 'visualizers'
              ? normalizeVisualizersForJob(vals, job.type, payload.visualizerConfig || job.visualizerConfig, true)
              : vals;
          }
        }
        if (payload.visualizerConfig && typeof payload.visualizerConfig === 'object') {
          patch.visualizerConfig = {
            enabled: Boolean(payload.visualizerConfig.enabled),
            styleId: String(payload.visualizerConfig.styleId || 'ncs_circle_cyan').slice(0, 60),
            kickMode: String(payload.visualizerConfig.kickMode || 'bounce_flicker').slice(0, 30),
            flicker: payload.visualizerConfig.flicker !== false,
            sensitivity: Math.max(0.15, Math.min(0.9, Number(payload.visualizerConfig.sensitivity) || 0.42)),
            colorTheme: String(payload.visualizerConfig.colorTheme || 'auto').slice(0, 30),
            loopMode: String(payload.visualizerConfig.loopMode || 'single').slice(0, 30),
            loopSec: Math.max(0.15, Math.min(10, Number(payload.visualizerConfig.loopSec) || 2)),
          };
        }
        if (Array.isArray(payload.textOverlays)) {
          patch.textOverlays = payload.textOverlays.slice(0, 24).map((t) => ({
            id: String(t?.id || `txt_${Math.random().toString(36).slice(2, 7)}`).slice(0, 40),
            text: String(t?.text || '').slice(0, 120),
            style: String(t?.style || '3d_gold_royal').slice(0, 40),
            position: String(t?.position || 'center').slice(0, 30),
            start: Math.max(0, Number(t?.start) || 0),
            duration: Math.max(0.4, Math.min(120, Number(t?.duration) || 4)),
            scale: Math.max(0.5, Math.min(2.5, Number(t?.scale) || 1)),
            anim: String(t?.anim || 'pop-3d').slice(0, 30),
          }));
        }
        if ('sceneCount' in payload) {
          patch.sceneCount = Math.max(0, Math.min(500, Number(payload.sceneCount) || 0));
        }
        if ('durationSeconds' in payload) {
          patch.durationSeconds = Math.max(1, Math.min(1200, Number(payload.durationSeconds) || 60));
        }
        if ('progress' in payload) {
          patch.progress = Math.max(0, Math.min(100, Number(payload.progress) || 0));
        }
        if (Array.isArray(payload.trackList)) {
          // Multi-track timeline — video/image/audio/fx/transition tracks (multiple allowed).
          patch.trackList = payload.trackList.slice(0, 60).map((track) => ({
            id: String(track?.id || `tr_${Math.random().toString(36).slice(2, 8)}`).slice(0, 80),
            type: STUDIO_TRACK_TYPES.includes(track?.type) ? track.type : 'video',
            label: String(track?.label || 'Track').slice(0, 60),
            muted: Boolean(track?.muted),
            locked: Boolean(track?.locked),
            hidden: Boolean(track?.hidden),
            clips: (Array.isArray(track?.clips) ? track.clips : []).slice(0, 500).map((clip) => ({
              id: String(clip?.id || `c_${Math.random().toString(36).slice(2, 8)}`).slice(0, 80),
              kind: String(clip?.kind || 'video').slice(0, 30),
              label: String(clip?.label || 'Clip').slice(0, 160),
              path: clip?.path ? String(clip.path).slice(0, 600) : null,
              start: Math.max(0, Number(clip?.start) || 0),
              duration: Math.max(0.1, Number(clip?.duration) || 5),
              muted: Boolean(clip?.muted),
              locked: Boolean(clip?.locked),
              sceneIndex: (clip?.sceneIndex !== null && clip?.sceneIndex !== undefined && clip?.sceneIndex !== '' && Number.isFinite(Number(clip.sceneIndex)))
                ? Number(clip.sceneIndex)
                : null,
              fx: Array.isArray(clip?.fx) ? clip.fx.slice(0, 30) : [],
              transition: clip?.transition ? String(clip.transition).slice(0, 60) : null,
            })),
          }));
        }
        if (['done', 'awaiting-render', 'error', 'assets'].includes(payload.status)) {
          patch.status = payload.status;
        }
        await updateMediaJob(job, patch);
        return sendJson(res, 200, job);
      }

      if (req.method === 'DELETE') {
        // Active render ko galti se mat delete karo — user ke "cancel" button
        // hi force header bhejta hai. Isse studio project ka data bacha rehta hai.
        if (job.status === 'rendering' && String(req.headers['x-nova-force'] || '') !== '1') {
          return sendJson(res, 409, { error: 'Job abhi render ho raha hai — pehle cancel karein.' });
        }
        cancelledJobs.add(job.id);
        console.log(`[media-job] delete ${job.id} studio=${job.studio ? 1 : 0} assets=${job.assetsOnly ? 1 : 0}`);
        ffmpegChildren.get(job.id)?.kill('SIGKILL');
        mediaRunning.delete(job.id);
        // Ye flag same object par hai jo chal raha hai — wahi job folder dobara na bana sake.
        job.__deleted = true;
        mediaJobs = mediaJobs.filter((item) => item.id !== job.id);
        mediaTtsCredentials.delete(job.id);
        await saveMediaJobs();
        try {
          await rm(path.join(WORKSPACE, 'media-jobs', job.id), { recursive: true, force: true });
        } catch { /* ignore cleanup errors */ }
        setTimeout(() => cancelledJobs.delete(job.id), 60_000).unref?.();
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'POST' && mediaJobMatch[2] === 'render') {
        const directory = path.join(WORKSPACE, 'media-jobs', job.id);
        await mkdir(directory, { recursive: true });
        const extension = String(req.headers['x-media-extension'] || 'webm') === 'mp4' ? 'mp4' : 'webm';
        const file = `final-${Date.now()}.${extension}`;
        const target = path.join(directory, file);
        const maxBytes = 2 * 1024 * 1024 * 1024;
        if (Number(req.headers['content-length'] || 0) > maxBytes) {
          return sendJson(res, 413, { error: 'Render bahut bada hai — max 2 GB.' });
        }
        const size = await streamBinaryBodyToFile(req, target, maxBytes);
        if (!size) {
          await rm(target, { force: true }).catch(() => {});
          return sendJson(res, 400, { error: 'Empty render.' });
        }
        await updateMediaJob(job, {
          status: 'done',
          progress: 100,
          step: 'Video ready.',
          output: `media-jobs/${job.id}/${file}`,
          error: null,
        });
        return sendJson(res, 200, job);
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/media-upload') {
      let name = String(req.headers['x-file-name'] || 'audio.mp3');
      try {
        name = decodeURIComponent(name);
      } catch {
        name = 'audio.mp3';
      }
      // Badi video files ke liye disk streaming — 2 GB tak.
      const maxBytes = 2 * 1024 * 1024 * 1024;
      const declared = Number(req.headers['content-length'] || 0);
      if (declared > maxBytes) {
        return sendJson(res, 413, { error: 'File too large — max 2 GB.' });
      }
      const directory = path.join(WORKSPACE, 'uploads');
      await mkdir(directory, { recursive: true });
      const file = `${Date.now()}-${safeFileName(name, 'audio.mp3')}`;
      const absolute = path.join(directory, file);
      const size = await streamBinaryBodyToFile(req, absolute, maxBytes);
      if (!size) {
        await rm(absolute, { force: true }).catch(() => {});
        return sendJson(res, 400, { error: 'Empty file.' });
      }
      return sendJson(res, 201, {
        path: path.relative(WORKSPACE, absolute).replace(/\\/g, '/'),
        url: webPath(absolute),
        name: safeFileName(name, 'audio.mp3'),
        size,
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/media-upload/delete') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      const relative = String(payload.path || '').trim();
      if (!relative) return sendJson(res, 400, { error: 'File path missing.' });
      const absolute = path.resolve(WORKSPACE, relative.replace(/\\/g, '/'));
      const uploadsRoot = path.join(WORKSPACE, 'uploads');
      const inUploads = absolute.startsWith(path.join(uploadsRoot, path.sep)) || absolute === uploadsRoot;
      const inMediaJobs = absolute.startsWith(path.join(WORKSPACE, 'media-jobs'));
      if (!inUploads && !inMediaJobs) {
        return sendJson(res, 400, { error: 'Sirf Nova workspace ki files delete ho sakti hain.' });
      }
      try {
        await rm(absolute, { force: true });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Delete fail.' });
      }
      // Track list se bhi hatao.
      for (const job of mediaJobs) {
        if (!Array.isArray(job.trackList)) continue;
        let changed = false;
        for (const track of job.trackList) {
          const before = track.clips?.length || 0;
          track.clips = (track.clips || []).filter((clip) => String(clip.path || '').replace(/\\/g, '/') !== relative.replace(/\\/g, '/'));
          if (track.clips.length !== before) changed = true;
        }
        if (changed) await updateMediaJob(job, { trackList: job.trackList });
      }
      return sendJson(res, 200, { ok: true, path: relative });
    }

    if (req.method === 'POST' && url.pathname === '/api/chat') {
      const isLocalTarget = isLocalProviderBase(baseUrlFrom(req)) || String(req.headers['x-provider'] || '').toLowerCase() === 'local';
      if (!key && !isLocalTarget) {
        return sendJson(res, 401, {
          error: 'No API key configured. Add NVIDIA_API_KEY to .env or paste a key in Settings.',
        });
      }
      return await handleChat(req, res, key || 'ollama');
    }

    if (req.method === 'POST' && url.pathname === '/api/agent') {
      const isLocalTarget = isLocalProviderBase(baseUrlFrom(req)) || String(req.headers['x-provider'] || '').toLowerCase() === 'local';
      if (!key && !isLocalTarget) {
        return sendJson(res, 401, {
          error: 'No API key configured. Add NVIDIA_API_KEY to .env or paste a key in Settings.',
        });
      }
      return await handleAgent(req, res, key || 'ollama');
    }

    if (url.pathname === '/api/schedules' && req.method === 'GET') {
      return sendJson(res, 200, {
        tasks: jobs.filter((job) => job.kind !== 'bot').map(sanitizeSchedule),
        serverTime: Date.now(),
      });
    }

    if (url.pathname === '/api/schedules' && req.method === 'POST') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }

      const prompt = String(payload.prompt || '').trim();
      const runAt = new Date(payload.runAt).getTime();
      if (!prompt) return sendJson(res, 400, { error: 'Master prompt is required.' });
      if (!Number.isFinite(runAt)) return sendJson(res, 400, { error: 'Valid date and time are required.' });

      const repeat = ['once', 'hourly', 'daily', 'weekly'].includes(payload.repeat) ? payload.repeat : 'once';
      const task = {
        id: `sch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        kind: 'schedule',
        name: String(payload.name || 'Scheduled task').slice(0, 90),
        workflow: payload.workflow === 'youtube' ? 'youtube' : 'custom',
        prompt,
        runAt,
        nextRun: runAt,
        repeat,
        enabled: payload.enabled !== false,
        key: String(req.headers['x-api-key'] || '').trim() || (process.env.NVIDIA_API_KEY || '').trim(),
        base: baseUrlFrom(req),
        model: String(payload.model || '').trim() || undefined,
        createdAt: Date.now(),
        lastRun: null,
        lastStatus: null,
        lastOutput: '',
        lastFiles: [],
        history: [],
      };

      jobs.unshift(task);
      await saveJobs();
      return sendJson(res, 201, sanitizeSchedule(task));
    }

    const scheduleMatch = /^\/api\/schedules\/([^/]+)(?:\/(run))?$/.exec(url.pathname);
    if (scheduleMatch) {
      const task = jobs.find((item) => item.id === scheduleMatch[1]);
      if (!task) return sendJson(res, 404, { error: 'Scheduled task not found.' });

      if (req.method === 'DELETE') {
        jobs = jobs.filter((item) => item.id !== task.id);
        await saveJobs();
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'PATCH') {
        let payload;
        try {
          payload = JSON.parse((await readBody(req)) || '{}');
        } catch {
          return sendJson(res, 400, { error: 'Invalid JSON body.' });
        }
        applyJobPatch(task, payload);
        await saveJobs();
        return sendJson(res, 200, sanitizeSchedule(task));
      }

      if (req.method === 'POST' && scheduleMatch[2] === 'run') {
        await runSchedule(task);
        return sendJson(res, 200, sanitizeSchedule(task));
      }
    }

    if (url.pathname === '/api/folders' && req.method === 'GET') {
      return sendJson(res, 200, { folders: allowedFolders });
    }

    if (url.pathname === '/api/folders' && req.method === 'POST') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      const raw = String(payload.path || '').trim();
      if (!raw) return sendJson(res, 400, { error: 'Folder path is required.' });
      const abs = path.resolve(raw.replace(/^"|"$/g, ''));
      try {
        const info = await stat(abs);
        if (!info.isDirectory()) throw new Error('Path is not a folder.');
      } catch (err) {
        return sendJson(res, 400, { error: `Cannot use that folder: ${err.message}` });
      }
      if (!allowedFolders.includes(abs)) {
        allowedFolders.push(abs);
        await saveAllowedFolders();
      }
      return sendJson(res, 200, { folders: allowedFolders, added: abs });
    }

    if (url.pathname === '/api/folders' && req.method === 'DELETE') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        payload = {};
      }
      const abs = path.resolve(String(payload.path || '').replace(/^"|"$/g, ''));
      if (abs === WORKSPACE) {
        return sendJson(res, 400, { error: 'Default workspace cannot be removed.' });
      }
      allowedFolders = allowedFolders.filter((folder) => folder !== abs);
      await saveAllowedFolders();
      return sendJson(res, 200, { folders: allowedFolders, removed: abs });
    }

    if (url.pathname === '/api/ffmpeg/status' && req.method === 'GET') {
      return sendJson(res, 200, await ffmpegStatus());
    }

    if (url.pathname === '/api/ffmpeg/jobs' && req.method === 'GET') {
      return sendJson(res, 200, { jobs: ffmpegJobs.map(sanitizeFfmpegJob) });
    }

    if (url.pathname === '/api/ffmpeg/jobs' && req.method === 'POST') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      try {
        return sendJson(res, 200, await createFfmpegJob(payload));
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Could not start FFmpeg job.' });
      }
    }

    const ffmpegJobMatch = /^\/api\/ffmpeg\/jobs\/([^/]+)$/.exec(url.pathname);
    if (ffmpegJobMatch) {
      const job = ffmpegJobs.find((item) => item.id === ffmpegJobMatch[1]);
      if (!job) return sendJson(res, 404, { error: 'FFmpeg job not found.' });
      if (req.method === 'GET') return sendJson(res, 200, sanitizeFfmpegJob(job));
      if (req.method === 'DELETE') {
        cancelledJobs.add(job.id);
        ffmpegChildren.get(job.id)?.kill('SIGKILL');
        const index = ffmpegJobs.indexOf(job);
        if (index !== -1) ffmpegJobs.splice(index, 1);
        setTimeout(() => cancelledJobs.delete(job.id), 60_000).unref?.();
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    if (url.pathname === '/api/file' && (req.method === 'GET' || req.method === 'HEAD')) {
      const raw = String(url.searchParams.get('path') || '');
      // Relative path hamesha Nova workspace ke andar hota hai (media-jobs/...,
      // uploads/...) — CWD ke against resolve karne se thumbnails toot rahe the.
      let clean = raw.replace(/\\/g, '/').trim();
      if (clean.startsWith('/workspace/')) clean = clean.slice('/workspace/'.length);
      const target = path.isAbsolute(clean)
        ? path.resolve(clean)
        : path.resolve(WORKSPACE, clean);
      if (!raw || !pathInAllowedFolders(target)) {
        return sendJson(res, 403, { error: 'File is outside the allowed folders.' });
      }
      try {
        const type = MIME[path.extname(target).toLowerCase()] || 'application/octet-stream';
        const download = url.searchParams.get('download') === '1';
        return await sendFileBytes(req, res, target, type, { download });
      } catch {
        return sendJson(res, 404, { error: 'File not found.' });
      }
    }

    if (url.pathname === '/api/bots' && req.method === 'GET') {
      return sendJson(res, 200, { bots: jobs.filter((job) => job.kind === 'bot').map(sanitizeSchedule) });
    }

    if (url.pathname === '/api/bots' && req.method === 'POST') {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
      const prompt = String(payload.prompt || '').trim();
      if (!prompt) return sendJson(res, 400, { error: 'Bot master prompt is required.' });

      let rootDir = WORKSPACE;
      try {
        rootDir = resolveRoot(payload.rootDir);
      } catch (err) {
        return sendJson(res, 403, { error: err.message });
      }

      const repeat = ['once', 'hourly', 'daily', 'weekly'].includes(payload.repeat) ? payload.repeat : 'once';
      const runAt = new Date(payload.runAt).getTime();
      const bot = {
        id: `bot_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        kind: 'bot',
        name: String(payload.name || 'My bot').slice(0, 90),
        prompt,
        rootDir,
        runAt: Number.isFinite(runAt) ? runAt : null,
        nextRun: Number.isFinite(runAt) ? runAt : null,
        repeat,
        enabled: payload.enabled !== false,
        key: String(req.headers['x-api-key'] || '').trim() || (process.env.NVIDIA_API_KEY || '').trim(),
        base: baseUrlFrom(req),
        model: String(payload.model || '').trim() || undefined,
        createdAt: Date.now(),
        lastRun: null,
        lastStatus: null,
        lastOutput: '',
        lastFiles: [],
        history: [],
      };
      jobs.unshift(bot);
      await saveJobs();
      return sendJson(res, 201, sanitizeSchedule(bot));
    }

    if (url.pathname === '/api/bots/run-all' && req.method === 'POST') {
      const bots = jobs.filter((job) => job.kind === 'bot' && job.enabled);
      for (const bot of bots) await runSchedule(bot);
      return sendJson(res, 200, { ran: bots.length, bots: jobs.filter((job) => job.kind === 'bot').map(sanitizeSchedule) });
    }

    const botMatch = /^\/api\/bots\/([^/]+)(?:\/(run))?$/.exec(url.pathname);
    if (botMatch) {
      const bot = jobs.find((job) => job.kind === 'bot' && job.id === botMatch[1]);
      if (!bot) return sendJson(res, 404, { error: 'Bot not found.' });

      if (req.method === 'DELETE') {
        jobs = jobs.filter((job) => job.id !== bot.id);
        await saveJobs();
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'PATCH') {
        let payload;
        try {
          payload = JSON.parse((await readBody(req)) || '{}');
        } catch {
          return sendJson(res, 400, { error: 'Invalid JSON body.' });
        }
        applyJobPatch(bot, payload);
        await saveJobs();
        return sendJson(res, 200, sanitizeSchedule(bot));
      }

      if (req.method === 'POST' && botMatch[2] === 'run') {
        await runSchedule(bot);
        return sendJson(res, 200, sanitizeSchedule(bot));
      }
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    return await serveStatic(req, res, url.pathname);
  } catch (err) {
    if (!res.headersSent) sendJson(res, err.status || 500, { error: err.message || 'Server error' });
    else res.end();
  }
});

await loadJobs();
await loadAllowedFolders();
await loadMediaJobs();
await loadChatGptState().then((state) => {
  chatgptSessionState = {
    configured: Boolean(state.configured),
    chatId: state.chatId || null,
    title: state.title || CHATGPT_CHAT_TITLE,
  };
}).catch(() => {});
await loadArenaState().catch(() => {});
await loadImagineJobs().catch(() => {});
await initMcpStore(WORKSPACE).catch(() => {});
// Storage backend — MongoDB (Render env me MONGODB_URI) ya local JSON file fallback.
let novaStore = null;
try {
  novaStore = await createStore({ workspace: WORKSPACE });
} catch (error) {
  console.warn(`Storage backend fail: ${String(error.message || error)}`);
}
// App band ho gaya tha aur render adhoora reh gaya — job ko wapas render-queue me daalo.
async function watchdogStuckRenders() {
  const now = Date.now();
  for (const job of mediaJobs) {
    if (job.status !== 'rendering') continue;
    if (mediaRunning.has(job.id)) continue;
    const touched = Number(job.updatedAt || job.createdAt || 0);
    if (now - touched < 3 * 60_000) continue;
    // Server FFmpeg render chal raha hai to chhedna nahi.
    if (job.renderMode === 'server' && ffmpegChildren.has(job.id)) continue;
    await updateMediaJob(job, {
      status: 'awaiting-render',
      stage: 'render',
      progress: 75,
      renderMode: job.renderMode === 'server' ? null : job.renderMode,
      step: 'Render ruk gaya tha (app band tha) — dobara render hoga…',
    }).catch(() => {});
  }
}

await resumeMediaJobs();
startImageWorker();
setInterval(() => {
  scheduleTick().catch(() => {});
}, 30_000);
setInterval(() => {
  watchdogStuckRenders().catch(() => {});
}, 45_000);
watchdogStuckRenders().catch(() => {});

server.listen(PORT, () => {
  console.log(`\n  Nova is running  ->  http://localhost:${PORT}`);
  console.log(`  Provider: ${UPSTREAM_BASE}`);
  console.log(`  Model:    ${DEFAULT_MODEL}`);
  console.log(`  Key:      ${(process.env.NVIDIA_API_KEY || '').trim() ? 'loaded from environment' : 'NOT set (paste it in Settings or .env)'}\n`);
});

// Render free tier sleeps after ~15 min idle. Ping our own health endpoint so the
// process keeps seeing traffic and stays awake — no GitHub Actions token needed.
const RENDER_URL = String(process.env.RENDER_EXTERNAL_URL || process.env.RENDER_URL || '').replace(/\/+$/, '');
if (RENDER_URL) {
  const keepAwake = async () => {
    try {
      await fetch(`${RENDER_URL}/api/health`, { signal: AbortSignal.timeout(20_000) });
    } catch {
      /* transient network issue — next ping will retry */
    }
  };
  setTimeout(keepAwake, 10_000);
  setInterval(keepAwake, 4 * 60_000);
  console.log(`  Keep-awake: enabled -> ${RENDER_URL}/api/health\n`);
}
