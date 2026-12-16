import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * Curated offline local models tuned for a 12 GB RAM Windows PC.
 * Supports coding, step-by-step reasoning, general Hindi/English chat,
 * uncensored open-weights chat via Ollama, and offline 16:9 image generation.
 */
export const LOCAL_CHAT_MODELS = [
  {
    id: 'qwen2.5-coder:7b',
    title: 'Qwen 2.5 Coder 7B · Offline Coding + Chat',
    role: 'coding',
    ramGb: '~4.7 GB Q4',
    note: '12GB RAM · fast offline coding, debugging & chat',
    uncensored: false,
  },
  {
    id: 'deepseek-r1:7b',
    title: 'DeepSeek-R1 7B · Offline Reasoning',
    role: 'reasoning',
    ramGb: '~4.7 GB Q4',
    note: '12GB RAM · step-by-step thinking, math, logic & scripts',
    uncensored: false,
  },
  {
    id: 'dolphin-mistral:7b',
    title: 'Dolphin Mistral 7B · Uncensored Offline',
    role: 'uncensored',
    ramGb: '~4.1 GB Q4',
    note: '12GB RAM · uncensored open-weights 7B chat & code',
    uncensored: true,
  },
  {
    id: 'dolphin-llama3:8b',
    title: 'Dolphin Llama 3 8B · Uncensored Fast',
    role: 'uncensored',
    ramGb: '~4.7 GB Q4',
    note: '12GB RAM · uncensored 8B instruction & storytelling',
    uncensored: true,
  },
  {
    id: 'qwen2.5:7b',
    title: 'Qwen 2.5 7B · Hindi + English Chat',
    role: 'chat',
    ramGb: '~4.7 GB Q4',
    note: '12GB RAM · strong Hindi/Hinglish & general assistant',
    uncensored: false,
  },
  {
    id: 'gemma3:4b',
    title: 'Google Gemma 3 4B · Offline Google AI',
    role: 'chat',
    ramGb: '~3.3 GB Q4',
    note: '12GB RAM · fast official Google Gemma 3 open-weight chat',
    uncensored: false,
  },
  {
    id: 'qwen2.5-coder:3b',
    title: 'Qwen 2.5 Coder 3B · Ultra-Fast CPU',
    role: 'fast',
    ramGb: '~1.9 GB Q4',
    note: 'Lightest 3B · fastest tokens/sec on dual-core CPU',
    uncensored: false,
  },
];

export const LOCAL_IMAGE_MODELS = [
  {
    id: 'local:sd-turbo-16x9',
    repo: 'stabilityai/sd-turbo',
    title: 'SD-Turbo 16:9 (Offline 12GB RAM)',
    note: '100% offline · 16:9 HD · 2-step fast · no API key',
    kind: 'diffusers',
  },
  {
    id: 'local:small-sd-16x9',
    repo: 'segmind/small-sd',
    title: 'Small-SD 16:9 (Offline Low-RAM)',
    note: '100% offline · 16:9 HD · lightest (~2.8GB RAM)',
    kind: 'diffusers',
  },
  {
    id: 'local:a1111-16x9',
    repo: 'a1111',
    title: 'Local WebUI SD (127.0.0.1:7860)',
    note: 'Offline Automatic1111 / Forge API · 16:9',
    kind: 'a1111',
  },
];

export const DEFAULT_LOCAL_CHAT_MODEL = 'qwen2.5-coder:7b';
export const DEFAULT_LOCAL_REASONING_MODEL = 'deepseek-r1:7b';
export const DEFAULT_LOCAL_UNCENSORED_MODEL = 'dolphin-mistral:7b';
export const DEFAULT_LOCAL_IMAGE_MODEL = 'local:small-sd-16x9';

export function isLocalProviderBase(baseUrl = '') {
  const raw = String(baseUrl || '').trim();
  if (!raw) return false;
  return /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/|$)/i.test(raw);
}

export function ollamaRootFromBase(baseUrl = 'http://localhost:11434/v1') {
  const clean = String(baseUrl || 'http://localhost:11434/v1').trim().replace(/\/+$/, '');
  return clean.replace(/\/v1$/i, '') || 'http://127.0.0.1:11434';
}

export function hfCacheDir() {
  return process.env.HF_HOME
    ? path.join(process.env.HF_HOME, 'hub')
    : path.join(os.homedir(), '.cache', 'huggingface', 'hub');
}

export async function isHfRepoCached(repoId) {
  try {
    const folderName = `models--${String(repoId || '').replace(/\//g, '--')}`;
    const snapDir = path.join(hfCacheDir(), folderName, 'snapshots');
    if (!existsSync(snapDir)) return false;
    const entries = await readdir(snapDir);
    for (const rev of entries) {
      const unetDir = path.join(snapDir, rev, 'unet');
      if (!existsSync(unetDir)) continue;
      const unetFiles = await readdir(unetDir);
      if (unetFiles.some((f) => /\.(?:safetensors|bin)$/i.test(f))) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function resolveOllamaBinary() {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe'),
    'C:\\Program Files\\Ollama\\ollama.exe',
    'C:\\Program Files (x86)\\Ollama\\ollama.exe',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return '';
}

export async function detectOllamaModels(baseUrl = 'http://127.0.0.1:11434/v1') {
  const safeBase = isLocalProviderBase(baseUrl) ? baseUrl : 'http://127.0.0.1:11434/v1';
  const root = ollamaRootFromBase(safeBase);
  const endpoints = root.includes('localhost')
    ? [root, root.replace('localhost', '127.0.0.1')]
    : [root];

  for (const host of endpoints) {
    try {
      const resp = await fetch(`${host}/api/tags`, { signal: AbortSignal.timeout(1500) });
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        const models = Array.isArray(data.models)
          ? data.models.map((m) => String(m.name || m.model || '').trim()).filter(Boolean)
          : [];
        return { running: true, isOllama: true, host, models };
      }
    } catch {
      /* try v1/models */
    }
    try {
      const resp = await fetch(`${host}/v1/models`, { signal: AbortSignal.timeout(1500) });
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        const models = Array.isArray(data.data)
          ? data.data.map((m) => String(m.id || '').trim()).filter(Boolean)
          : [];
        return { running: true, isOllama: false, host, models };
      }
    } catch {
      /* unreachable */
    }
  }
  return { running: false, isOllama: false, host: endpoints[0], models: [] };
}

export async function detectA1111Running(host = 'http://127.0.0.1:7860') {
  try {
    const resp = await fetch(`${host}/sdapi/v1/sd-models`, { signal: AbortSignal.timeout(1200) });
    return resp.ok;
  } catch {
    return false;
  }
}

function resolveWorkerScript(rootDir) {
  const candidates = [
    path.join(rootDir, 'scripts', 'local_image.py'),
    path.join(process.cwd(), 'scripts', 'local_image.py'),
  ];
  return candidates.find((p) => existsSync(p)) || candidates[0];
}

let pythonWorker = null;
let pythonWorkerBuffer = '';
let pythonReqSeq = 1;
const pythonPending = new Map();
let pythonIdleTimer = null;
const PYTHON_IDLE_UNLOAD_MS = 2 * 60 * 1000;

function resetPythonIdleTimer() {
  if (pythonIdleTimer) clearTimeout(pythonIdleTimer);
  pythonIdleTimer = setTimeout(() => {
    if (pythonWorker && !pythonPending.size) {
      try {
        pythonWorker.stdin.write(`${JSON.stringify({ id: 0, action: 'unload' })}\n`);
      } catch {
        /* ignore */
      }
    }
  }, PYTHON_IDLE_UNLOAD_MS);
  pythonIdleTimer.unref?.();
}

function ensurePythonWorker(rootDir) {
  if (pythonWorker && !pythonWorker.killed && pythonWorker.exitCode === null) {
    return pythonWorker;
  }
  const scriptPath = resolveWorkerScript(rootDir);
  if (!existsSync(scriptPath)) {
    throw new Error(`Offline worker script missing: ${scriptPath}`);
  }
  const pyBin = process.env.NOVA_PYTHON || 'python';
  const child = spawn(pyBin, [scriptPath, '--serve'], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  pythonWorkerBuffer = '';
  child.stderr?.resume?.();
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    pythonWorkerBuffer += chunk;
    let idx;
    while ((idx = pythonWorkerBuffer.indexOf('\n')) !== -1) {
      const line = pythonWorkerBuffer.slice(0, idx).trim();
      pythonWorkerBuffer = pythonWorkerBuffer.slice(idx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      const pending = pythonPending.get(msg.id);
      if (!pending) continue;
      pythonPending.delete(msg.id);
      clearTimeout(pending.timer);
      if (msg.ok) pending.resolve(msg);
      else pending.reject(new Error(msg.error || 'Offline image generation failed.'));
    }
  });
  child.on('exit', (code) => {
    pythonWorker = null;
    for (const [id, pending] of pythonPending.entries()) {
      pythonPending.delete(id);
      clearTimeout(pending.timer);
      pending.reject(new Error(`Offline image worker exited (${code ?? 'closed'}).`));
    }
  });
  child.on('error', (err) => {
    pythonWorker = null;
    for (const [id, pending] of pythonPending.entries()) {
      pythonPending.delete(id);
      clearTimeout(pending.timer);
      pending.reject(new Error(`Python offline worker start nahi hua: ${err.message}`));
    }
  });
  pythonWorker = child;
  return child;
}

export function callPythonWorker(rootDir, payload, timeoutMs = 240_000) {
  const child = ensurePythonWorker(rootDir);
  const id = pythonReqSeq++;
  resetPythonIdleTimer();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pythonPending.delete(id);
      if (pythonWorker && pythonWorker === child) {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
        pythonWorker = null;
      }
      reject(new Error('Offline image worker timeout (model loading ya generation me zyada time laga).'));
    }, timeoutMs);
    pythonPending.set(id, { resolve, reject, timer });
    child.stdin.write(`${JSON.stringify({ id, ...payload })}\n`, (err) => {
      if (err) {
        pythonPending.delete(id);
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

export async function generateA1111Image(prompt, ratio = '16:9', host = 'http://127.0.0.1:7860') {
  const [width, height] = ratio === '9:16' ? [576, 1024] : ratio === '1:1' ? [768, 768] : [1024, 576];
  const resp = await fetch(`${host}/sdapi/v1/txt2img`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      prompt: String(prompt || '').slice(0, 1800),
      negative_prompt: 'blurry, deformed, bad anatomy, extra limbs, low quality, text, watermark',
      width,
      height,
      steps: 20,
      cfg_scale: 6.5,
      sampler_name: 'Euler a',
    }),
    signal: AbortSignal.timeout(180_000),
  });
  const data = await resp.json().catch(() => ({}));
  const first = Array.isArray(data.images) ? data.images[0] : '';
  if (!resp.ok || !first) {
    throw new Error(data.error || `Local WebUI SD responded ${resp.status}`);
  }
  const cleanB64 = first.includes(',') ? first.split(',').pop() : first;
  return Buffer.from(cleanB64, 'base64');
}

export async function generateLocalOfflineImages(prompt, modelId, ratio = '16:9', options = {}) {
  const rootDir = options.rootDir || process.cwd();
  const entry = LOCAL_IMAGE_MODELS.find((m) => m.id === modelId) || LOCAL_IMAGE_MODELS[0];

  if (entry.kind === 'a1111' || (modelId === 'auto' && await detectA1111Running())) {
    const bytes = await generateA1111Image(prompt, ratio);
    return [bytes];
  }

  let repo = entry.repo && entry.repo !== 'a1111' ? entry.repo : 'segmind/small-sd';
  if (repo === 'stabilityai/sd-turbo' && os.totalmem() <= 14 * (1024 ** 3) && os.freemem() < 5.5 * (1024 ** 3)) {
    if (await isHfRepoCached('segmind/small-sd')) {
      repo = 'segmind/small-sd';
    }
  }
  let result;
  try {
    result = await callPythonWorker(rootDir, {
      action: 'generate',
      prompt: String(prompt || '').slice(0, 1200),
      repo,
      ratio,
      seed: Number(options.seed || 0),
      allowDownload: Boolean(options.allowDownload),
    }, 600_000);
  } catch (err) {
    if (repo !== 'segmind/small-sd' && /exited|memory|alloc|timeout/i.test(String(err?.message || '')) && await isHfRepoCached('segmind/small-sd')) {
      result = await callPythonWorker(rootDir, {
        action: 'generate',
        prompt: String(prompt || '').slice(0, 1200),
        repo: 'segmind/small-sd',
        ratio,
        seed: Number(options.seed || 0),
        allowDownload: false,
      }, 600_000);
    } else {
      throw err;
    }
  }
  if (!result?.b64) throw new Error('Offline image worker ne image return nahi ki.');
  return [Buffer.from(result.b64, 'base64')];
}

export async function getLocalAiStatus(rootDir = process.cwd(), baseUrl = 'http://127.0.0.1:11434/v1') {
  const [ollama, a1111, sdTurboCached, smallSdCached] = await Promise.all([
    detectOllamaModels(baseUrl),
    detectA1111Running(),
    isHfRepoCached('stabilityai/sd-turbo'),
    isHfRepoCached('segmind/small-sd'),
  ]);
  const totalRamGb = Math.round((os.totalmem() / (1024 ** 3)) * 10) / 10;
  return {
    totalRamGb,
    ollamaInstalled: Boolean(resolveOllamaBinary()),
    ollamaRunning: ollama.running,
    ollamaHost: ollama.host,
    installedChatModels: ollama.models,
    recommendedChatModels: LOCAL_CHAT_MODELS,
    a1111Running: a1111,
    workerScriptExists: existsSync(resolveWorkerScript(rootDir)),
    imageModels: [
      { ...LOCAL_IMAGE_MODELS[0], cached: sdTurboCached },
      { ...LOCAL_IMAGE_MODELS[1], cached: smallSdCached },
      { ...LOCAL_IMAGE_MODELS[2], cached: a1111 },
    ],
  };
}

export function pullOllamaModelCli(modelName) {
  const bin = resolveOllamaBinary() || 'ollama';
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ['pull', modelName], { windowsHide: true });
    let out = '';
    child.stdout?.on('data', (d) => { out += d.toString(); });
    child.stderr?.on('data', (d) => { out += d.toString(); });
    child.on('error', () => reject(new Error('Ollama PC par install nahi hai. "Get Ollama" par click karke Ollama install karein (ya ollama.com/download se install karein), phir Pull dabayein.')));
    child.on('exit', (code) => {
      if (code === 0) resolve({ ok: true, output: out.slice(-500) });
      else reject(new Error(`Ollama pull failed (${code}): ${out.slice(-300)}`));
    });
  });
}

export async function startInstalledOllama() {
  const bin = resolveOllamaBinary();
  if (!bin) {
    return {
      ok: false,
      installed: false,
      downloadUrl: 'https://ollama.com/download/windows',
      error: 'Ollama PC par install nahi hai. Official Windows installer page kholkar install karein.',
    };
  }
  try {
    const child = spawn(bin, ['serve'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: {
        ...process.env,
        OLLAMA_CONTEXT_LENGTH: '4096',
        OLLAMA_KEEP_ALIVE: '15m',
        OLLAMA_MAX_LOADED_MODELS: '1',
        OLLAMA_NUM_PARALLEL: '1',
      },
    });
    child.unref?.();
    for (let i = 0; i < 8; i += 1) {
      await new Promise((r) => setTimeout(r, 800));
      const st = await detectOllamaModels('http://127.0.0.1:11434/v1');
      if (st.running) return { ok: true, installed: true, running: true };
    }
    const st = await detectOllamaModels('http://127.0.0.1:11434/v1');
    return { ok: st.running, installed: true, running: st.running };
  } catch (err) {
    return { ok: false, installed: true, error: err.message };
  }
}
