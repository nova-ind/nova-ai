/* -------------------- Nova AI C++20 Procedural Video Engine --------------------
 * Compiles C++20 source with bundled w64devkit g++ (or system g++/clang++/zig/cl)
 * using assets/cpp/nova_gfx.hpp, pipes raw RGB24 frames directly to ffmpeg.exe,
 * and outputs fast, smooth, cartoon/vector/procedural MP4 videos.
 */
import { spawn, spawnSync } from 'node:child_process';
import { access, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const CPP_VIDEO_PRESETS = [
  {
    id: 'lambo_cartoon_loop',
    label: '🏎️ Cartoon Supercar Cruise Loop',
    desc: 'Yellow cartoon Lamborghini driving left-to-right on city highway with spinning spokes, parallax skyscrapers & exhaust smoke.',
    defaultFps: 30,
    defaultDuration: 3,
    code: `#include "nova_gfx.hpp"
using namespace nova;

static void drawCloud(Canvas& cv, double x, double y, double s) {
  Color white = Color::rgb(248, 252, 255, 240);
  cv.fillEllipse(x, y, 48 * s, 22 * s, white);
  cv.fillCircle(x - 24 * s, y - 8 * s, 22 * s, white);
  cv.fillCircle(x + 10 * s, y - 14 * s, 28 * s, white);
  cv.fillCircle(x + 34 * s, y - 4 * s, 19 * s, white);
}

static void drawWheel(Canvas& cv, double cx, double cy, double r, double angle, double sx) {
  Color ink = Color::hex(0x0F141C);
  Color tire = Color::hex(0x1E232B);
  Color rim = Color::hex(0x363D4A);
  Color goldCaliper = Color::hex(0xF6B000);
  cv.fillCircle(cx, cy, r * sx, ink);
  cv.fillCircle(cx, cy, r * 0.90 * sx, tire);
  cv.fillCircle(cx, cy, r * 0.62 * sx, ink);
  cv.fillCircle(cx, cy, r * 0.56 * sx, rim);
  cv.fillCircle(cx + r * 0.16 * sx, cy + r * 0.06 * sx, r * 0.22 * sx, goldCaliper);
  for (int i = 0; i < 5; ++i) {
    double a = angle + i * (2.0 * PI / 5.0);
    cv.drawLine(
      cx + std::cos(a) * (r * 0.12 * sx), cy + std::sin(a) * (r * 0.12 * sx),
      cx + std::cos(a) * (r * 0.53 * sx), cy + std::sin(a) * (r * 0.53 * sx),
      3.5 * sx, Color::hex(0x16191F)
    );
  }
  cv.fillCircle(cx, cy, r * 0.11 * sx, Color::hex(0xD8DEE9));
}

int main(int argc, char** argv) {
  initStdoutBinary();
  int W = argc > 1 ? std::atoi(argv[1]) : 1280;
  int H = argc > 2 ? std::atoi(argv[2]) : 720;
  int FPS = argc > 3 ? std::atoi(argv[3]) : 30;
  double DUR = argc > 4 ? std::atof(argv[4]) : 3.0;
  int TOTAL = std::max(1, static_cast<int>(std::lround(FPS * DUR)));
  double sx = W / 1280.0;
  double sy = H / 720.0;

  Canvas cv(W, H);
  for (int f = 0; f < TOTAL; ++f) {
    double prog = static_cast<double>(f) / TOTAL;
    double t = static_cast<double>(f) / FPS;

    // 1. Crisp sunlit cartoon sky
    cv.fillGradRectV(0, 0, W, static_cast<int>(H * 0.56), Color::hex(0x1A96E8), Color::hex(0x90DCFF));

    // Parallax drifting clouds
    double cloudShift = prog * 180.0 * sx;
    drawCloud(cv, std::fmod(240 * sx - cloudShift * 0.4 + W * 1.4, W * 1.4) - 120 * sx, 95 * sy, 1.15 * sx);
    drawCloud(cv, std::fmod(780 * sx - cloudShift * 0.6 + W * 1.4, W * 1.4) - 120 * sx, 72 * sy, 0.95 * sx);
    drawCloud(cv, std::fmod(1120 * sx - cloudShift * 0.5 + W * 1.4, W * 1.4) - 120 * sx, 118 * sy, 1.25 * sx);

    // 2. Parallax City Skyline
    int cityScroll = static_cast<int>(prog * 280.0 * sx);
    struct Bld { int x, w, h; uint32_t body, hi; bool spire; };
    std::vector<Bld> towers = {
      {40, 88, 220, 0x2C74B3, 0x56A5EC, true}, {150, 74, 175, 0x4E80B0, 0x7EB4E2, false},
      {250, 102, 265, 0x1D5D9B, 0x4895DB, true}, {380, 92, 195, 0x3A6F9E, 0x6CA7D9, false},
      {510, 115, 290, 0x1B6CA8, 0x4AA9ED, true}, {660, 80, 210, 0x4679A8, 0x79AEDB, false},
      {775, 110, 325, 0x175B94, 0x439BE0, true}, {915, 96, 240, 0x2C6FA8, 0x5DA4DF, false},
      {1050, 105, 270, 0x20609B, 0x539DE0, true}, {1185, 90, 200, 0x4174A3, 0x70A5D4, false}
    };
    int horizonY = static_cast<int>(395 * sy);
    for (int rep = 0; rep < 2; ++rep) {
      int wrapW = static_cast<int>(1300 * sx);
      for (const auto& b : towers) {
        int bx = static_cast<int>(b.x * sx) + rep * wrapW - (cityScroll % wrapW);
        int bw = static_cast<int>(b.w * sx);
        int bh = static_cast<int>(b.h * sy);
        if (bx + bw < -40 || bx > W + 40) continue;
        cv.fillRect(bx, horizonY - bh, bw, bh, Color::hex(b.body));
        cv.fillRect(bx + static_cast<int>(bw * 0.62), horizonY - bh, static_cast<int>(bw * 0.34), bh, Color::hex(b.hi));
        if (b.spire) {
          cv.fillRect(bx + bw / 2 - 2, horizonY - bh - static_cast<int>(36 * sy), 4, static_cast<int>(36 * sy), Color::hex(0x377CB5));
        }
        for (int wy = horizonY - bh + 16; wy < horizonY - 24; wy += static_cast<int>(16 * sy)) {
          cv.fillRect(bx + 8, wy, bw - 16, static_cast<int>(6 * sy), Color::rgba(195, 232, 255, 85));
        }
      }
    }

    // 3. Green Foliage & Highway Guardrail
    cv.fillRect(0, horizonY - static_cast<int>(36 * sy), W, static_cast<int>(54 * sy), Color::hex(0x2F8F2B));
    int treeScroll = static_cast<int>(prog * 520.0 * sx);
    for (int i = 0; i < 11; ++i) {
      double tx = std::fmod(i * 150.0 * sx - treeScroll + W * 1.3, W * 1.3) - 60 * sx;
      cv.fillCircle(tx, horizonY - 28 * sy, 36 * sx, Color::hex(0x3BA832));
      cv.fillCircle(tx - 16 * sx, horizonY - 40 * sy, 24 * sx, Color::hex(0x64C847));
    }
    int railY = static_cast<int>(412 * sy);
    cv.fillRect(0, railY, W, static_cast<int>(16 * sy), Color::hex(0xD8E0E8));
    cv.fillRect(0, railY + static_cast<int>(5 * sy), W, static_cast<int>(5 * sy), Color::hex(0x8E9AA6));

    // Yellow-black raceway curb
    int curbY = static_cast<int>(430 * sy);
    int curbH = static_cast<int>(22 * sy);
    int segW = static_cast<int>(56 * sx);
    int curbScroll = static_cast<int>(prog * 900.0 * sx);
    for (int cx = -segW * 2; cx < W + segW; cx += segW) {
      int drawX = cx - (curbScroll % (segW * 2));
      bool yellow = ((cx / segW) % 2) == 0;
      cv.fillRect(drawX, curbY, segW, curbH, Color::hex(yellow ? 0xFFB800 : 0x1E222A));
    }

    // 4. Asphalt Highway & Speed Stripes
    int roadY = curbY + curbH;
    cv.fillGradRectV(0, roadY, W, H - roadY, Color::hex(0x2F3540), Color::hex(0x1E222A));
    int laneY = static_cast<int>(585 * sy);
    int stripeScroll = static_cast<int>(prog * 1400.0 * sx);
    for (int lx = -240; lx < W + 240; lx += static_cast<int>(210 * sx)) {
      int sxPos = lx - (stripeScroll % static_cast<int>(210 * sx));
      cv.fillPolygon({
        {static_cast<double>(sxPos), static_cast<double>(laneY)},
        {static_cast<double>(sxPos + 105 * sx), static_cast<double>(laneY)},
        {static_cast<double>(sxPos + 125 * sx), static_cast<double>(laneY + 12 * sy)},
        {static_cast<double>(sxPos + 20 * sx), static_cast<double>(laneY + 12 * sy)},
      }, Color::rgba(244, 248, 255, 225));
    }

    // 5. Left-to-Right Looping Yellow Cartoon Supercar
    double carX = (-340.0 + prog * 1820.0) * sx;
    double carY = (448.0 + std::sin(t * 16.0) * 2.2) * sy;

    // Ground Shadow
    cv.fillEllipse(carX + 275 * sx, carY + 114 * sy, 285 * sx, 22 * sy, Color::rgba(10, 12, 16, 175));

    // Exhaust Smoke Puffs behind car
    for (int p = 0; p < 5; ++p) {
      double age = std::fmod(t * 2.6 + p * 0.21, 1.0);
      double px = carX - (18.0 + age * 145.0) * sx;
      double py = carY + (82.0 - age * 28.0 + std::sin(age * 9.0 + p) * 6.0) * sy;
      double pr = (14.0 + age * 26.0) * sx;
      uint8_t pa = static_cast<uint8_t>((1.0 - age) * 165);
      cv.fillCircle(px, py, pr, Color::rgb(235, 240, 245, pa));
    }

    // Black Rear Aero Spoiler Wing
    std::vector<Vec2> wing = {
      {carX + 8 * sx, carY + 18 * sy}, {carX + 92 * sx, carY + 10 * sy},
      {carX + 108 * sx, carY + 28 * sy}, {carX + 34 * sx, carY + 34 * sy}
    };
    cv.fillPolygon(wing, Color::hex(0x161920));
    cv.strokePolygon(wing, 2.5 * sx, Color::hex(0x0A0C10));

    // Main Angular Wedge Supercar Body (Golden Yellow)
    std::vector<Vec2> body = {
      {carX + 18 * sx, carY + 72 * sy},
      {carX + 35 * sx, carY + 34 * sy},
      {carX + 145 * sx, carY + 18 * sy},
      {carX + 245 * sx, carY + 4 * sy},
      {carX + 345 * sx, carY + 10 * sy},
      {carX + 495 * sx, carY + 44 * sy},
      {carX + 558 * sx, carY + 72 * sy},
      {carX + 552 * sx, carY + 95 * sy},
      {carX + 455 * sx, carY + 102 * sy},
      {carX + 125 * sx, carY + 102 * sy},
      {carX + 22 * sx, carY + 94 * sy}
    };
    cv.fillPolygon(body, Color::hex(0xFFC800));

    // Lower Shadow Skirt & Hood Gloss Highlight
    std::vector<Vec2> gloss = {
      {carX + 160 * sx, carY + 22 * sy}, {carX + 250 * sx, carY + 8 * sy},
      {carX + 340 * sx, carY + 13 * sy}, {carX + 478 * sx, carY + 46 * sy},
      {carX + 380 * sx, carY + 52 * sy}, {carX + 230 * sx, carY + 42 * sy}
    };
    cv.fillPolygon(gloss, Color::rgba(255, 240, 115, 195));

    std::vector<Vec2> skirt = {
      {carX + 125 * sx, carY + 90 * sy}, {carX + 455 * sx, carY + 90 * sy},
      {carX + 550 * sx, carY + 82 * sy}, {carX + 552 * sx, carY + 96 * sy},
      {carX + 455 * sx, carY + 103 * sy}, {carX + 125 * sx, carY + 103 * sy}
    };
    cv.fillPolygon(skirt, Color::hex(0x161920));
    cv.strokePolygon(body, 3.0 * sx, Color::hex(0x101319));

    // Tinted Cockpit Glass + Side Intake Scoop
    std::vector<Vec2> glass = {
      {carX + 236 * sx, carY + 10 * sy}, {carX + 340 * sx, carY + 12 * sy},
      {carX + 425 * sx, carY + 42 * sy}, {carX + 260 * sx, carY + 46 * sy}
    };
    cv.fillPolygon(glass, Color::hex(0x121926));
    cv.strokePolygon(glass, 2.5 * sx, Color::hex(0x0B0E14));

    std::vector<Vec2> scoop = {
      {carX + 148 * sx, carY + 48 * sy}, {carX + 218 * sx, carY + 42 * sy},
      {carX + 206 * sx, carY + 84 * sy}, {carX + 140 * sx, carY + 82 * sy}
    };
    cv.fillPolygon(scoop, Color::hex(0x14171E));
    cv.strokePolygon(scoop, 2.5 * sx, Color::hex(0x0A0C10));

    // Razor LED Headlight & Tail Accent
    std::vector<Vec2> headlight = {
      {carX + 485 * sx, carY + 52 * sy}, {carX + 542 * sx, carY + 66 * sy},
      {carX + 522 * sx, carY + 75 * sy}, {carX + 478 * sx, carY + 62 * sy}
    };
    cv.fillPolygon(headlight, Color::hex(0xFFF6D6));
    cv.drawRadialGlow(carX + 540 * sx, carY + 68 * sy, 28 * sx, Color::rgba(255, 245, 190, 95));

    // Spinning Wheels
    double wheelRot = prog * 6.0 * 2.0 * PI;
    drawWheel(cv, carX + 112 * sx, carY + 90 * sy, 39.0, wheelRot, sx);
    drawWheel(cv, carX + 448 * sx, carY + 92 * sy, 38.0, wheelRot, sx);

    if (!cv.writeFrame()) return 1;
  }
  return 0;
}
`,
  },
  {
    id: 'neon_beat_visualizer',
    label: '⚡ Neon Cyberpunk Grid & Pulse',
    desc: '3D perspective neon synthwave grid, glowing beat ring and orbiting plasma streaks.',
    defaultFps: 30,
    defaultDuration: 4,
    code: `#include "nova_gfx.hpp"
using namespace nova;

int main(int argc, char** argv) {
  initStdoutBinary();
  int W = argc > 1 ? std::atoi(argv[1]) : 1280;
  int H = argc > 2 ? std::atoi(argv[2]) : 720;
  int FPS = argc > 3 ? std::atoi(argv[3]) : 30;
  double DUR = argc > 4 ? std::atof(argv[4]) : 4.0;
  int TOTAL = std::max(1, static_cast<int>(std::lround(FPS * DUR)));

  Canvas cv(W, H);
  for (int f = 0; f < TOTAL; ++f) {
    double t = static_cast<double>(f) / FPS;
    double beat = std::fmod(t, 0.5);
    double kick = beat < 0.18 ? std::exp(-11.0 * beat) : 0.0;

    cv.fillGradRectV(0, 0, W, H, Color::hex(0x060814), Color::hex(0x16092B));
    double cy = H * 0.48;
    // Perspective grid floor
    int floorY = static_cast<int>(H * 0.56);
    for (int i = -10; i <= 10; ++i) {
      cv.drawLine(W * 0.5 + i * W * 0.03, floorY, W * 0.5 + i * W * 0.18, H, 2.0, Color::rgba(0, 229, 255, 110));
    }
    for (int r = 0; r < 10; ++r) {
      double z = std::fmod(r / 10.0 + t * 0.45, 1.0);
      double y = floorY + (z * z) * (H - floorY);
      cv.drawLine(0, y, W, y, 2.0, Color::rgba(255, 64, 180, static_cast<uint8_t>(60 + 160 * z)));
    }
    // Kick glowing ring & radial bars
    double rad = std::min(W, H) * (0.20 + 0.05 * kick);
    cv.drawRadialGlow(W * 0.5, cy, rad * 1.45, Color::rgba(0, 229, 255, static_cast<uint8_t>(75 + 110 * kick)));
    for (int i = 0; i < 48; ++i) {
      double a = (i / 48.0) * 2.0 * PI + t * 0.7;
      double amp = 24.0 + 48.0 * kick + 18.0 * std::sin(t * 5.0 + i * 0.7);
      double x1 = W * 0.5 + std::cos(a) * rad;
      double y1 = cy + std::sin(a) * rad;
      double x2 = W * 0.5 + std::cos(a) * (rad + amp);
      double y2 = cy + std::sin(a) * (rad + amp);
      cv.drawLine(x1, y1, x2, y2, 4.0, (i % 2 == 0) ? Color::hex(0x00E5FF) : Color::hex(0xFF4FD8));
    }
    if (!cv.writeFrame()) return 1;
  }
  return 0;
}
`,
  },
  {
    id: 'anime_speedlines_loop',
    label: '💥 Anime Action Speedlines',
    desc: 'High-contrast anime burst speedlines with glowing core aura and floating energy sparks.',
    defaultFps: 30,
    defaultDuration: 3,
    code: `#include "nova_gfx.hpp"
using namespace nova;

int main(int argc, char** argv) {
  initStdoutBinary();
  int W = argc > 1 ? std::atoi(argv[1]) : 1280;
  int H = argc > 2 ? std::atoi(argv[2]) : 720;
  int FPS = argc > 3 ? std::atoi(argv[3]) : 30;
  double DUR = argc > 4 ? std::atof(argv[4]) : 3.0;
  int TOTAL = std::max(1, static_cast<int>(std::lround(FPS * DUR)));

  Canvas cv(W, H);
  for (int f = 0; f < TOTAL; ++f) {
    double t = static_cast<double>(f) / FPS;
    double cx = W * 0.5 + std::cos(t * 32.0) * 4.0;
    double cy = H * 0.5 + std::sin(t * 27.0) * 4.0;
    cv.fillGradRectV(0, 0, W, H, Color::hex(0x13041D), Color::hex(0x36081F));
    cv.drawRadialGlow(cx, cy, H * 0.45, Color::rgba(255, 165, 30, 140));
    for (int i = 0; i < 64; ++i) {
      double a = (i / 64.0) * 2.0 * PI + std::sin(i * 1.3 + f * 0.4) * 0.04;
      double r0 = H * (0.18 + 0.14 * std::fmod(i * 0.37 + t * 2.8, 1.0));
      double r1 = W * 0.85;
      cv.drawLine(cx + std::cos(a) * r0, cy + std::sin(a) * r0, cx + std::cos(a) * r1, cy + std::sin(a) * r1, 3.0, Color::rgba(255, 225, 130, 210));
    }
    cv.fillCircle(cx, cy, H * 0.12, Color::hex(0xFFF3B0));
    if (!cv.writeFrame()) return 1;
  }
  return 0;
}
`,
  },
];

export function getCppVideoPreset(presetId) {
  return CPP_VIDEO_PRESETS.find((p) => p.id === presetId) || CPP_VIDEO_PRESETS[0];
}

export async function findCppCompiler(appRoot = process.cwd()) {
  const exe = process.platform === 'win32' ? '.exe' : '';
  const candidates = [
    path.join(appRoot, 'runtime', 'cpp', 'w64devkit', 'bin', `g++${exe}`),
    path.join(appRoot, 'runtime', 'cpp', 'bin', `g++${exe}`),
    path.join(process.env.LOCALAPPDATA || '', 'Nova AI', 'runtime', 'cpp', 'w64devkit', 'bin', `g++${exe}`),
    process.env.CPP_COMPILER || '',
  ].filter(Boolean);
  for (const cand of candidates) {
    try {
      await access(cand);
      return { available: true, compiler: cand, kind: 'g++' };
    } catch { /* next */ }
  }
  for (const cmd of ['g++', 'clang++', 'zig', 'cl']) {
    try {
      const checkArgs = cmd === 'zig' ? ['version'] : cmd === 'cl' ? [] : ['--version'];
      const res = spawnSync(cmd, checkArgs, { encoding: 'utf8', windowsHide: true, timeout: 4000 });
      if (res.status === 0 || (cmd === 'cl' && /Microsoft/i.test(res.stderr || ''))) {
        return { available: true, compiler: cmd, kind: cmd };
      }
    } catch { /* missing */ }
  }
  return { available: false, compiler: null, kind: null };
}

export async function compileAndRenderCppVideo({
  code,
  presetId = '',
  width = 1280,
  height = 720,
  fps = 30,
  durationSeconds = 3,
  ffmpegBin = 'ffmpeg',
  videoCodecArgs = null,
  appRoot = process.cwd(),
  outputDir,
  name = 'cpp-video',
}) {
  const w = Math.max(320, Math.min(1920, (Math.round(Number(width) || 1280) & ~1)));
  const h = Math.max(240, Math.min(1920, (Math.round(Number(height) || 720) & ~1)));
  const rate = Math.max(12, Math.min(60, Math.round(Number(fps) || 30)));
  const dur = Math.max(0.5, Math.min(30, Number(durationSeconds) || 3));

  const comp = await findCppCompiler(appRoot);
  if (!comp.available) {
    throw new Error('C++ compiler (g++ / clang++ / zig / cl) PC par nahi mila. Pehle Settings / C++ Engine me portable g++ setup karein.');
  }

  const preset = getCppVideoPreset(presetId);
  const srcCode = String(code || '').trim() || preset.code;
  const incDir = path.join(appRoot, 'assets', 'cpp');
  await mkdir(outputDir, { recursive: true });
  const buildId = `cpp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const workDir = path.join(outputDir, `.${buildId}`);
  await mkdir(workDir, { recursive: true });
  const cppPath = path.join(workDir, 'main.cpp');
  const binPath = path.join(workDir, process.platform === 'win32' ? 'render.exe' : 'render');
  const outMp4 = path.join(outputDir, `${name.replace(/[^a-zA-Z0-9._-]+/g, '_')}-${buildId}.mp4`);

  await writeFile(cppPath, srcCode, 'utf8');

  try {
    // 1. Compile C++20 -> native executable
    const compileArgs = comp.kind === 'zig'
      ? ['c++', '-O3', '-std=c++20', `-I${incDir}`, cppPath, '-o', binPath]
      : comp.kind === 'cl'
        ? ['/O2', '/std:c++20', '/EHsc', `/I${incDir}`, cppPath, `/Fe:${binPath}`]
        : ['-O3', '-std=c++20', `-I${incDir}`, cppPath, '-o', binPath];
    const compilerDir = path.isAbsolute(comp.compiler) ? path.dirname(comp.compiler) : '';
    const compileEnv = compilerDir
      ? { ...process.env, PATH: `${compilerDir}${path.delimiter}${process.env.PATH || ''}` }
      : process.env;

    await new Promise((resolve, reject) => {
      const ch = spawn(comp.compiler, compileArgs, { cwd: workDir, env: compileEnv, windowsHide: true });
      let errText = '';
      ch.stderr.on('data', (d) => { errText += d.toString(); });
      ch.stdout.on('data', (d) => { errText += d.toString(); });
      const timer = setTimeout(() => { try { ch.kill(); } catch {} reject(new Error('C++ compile timeout')); }, 45_000);
      ch.on('exit', (codeExit) => {
        clearTimeout(timer);
        if (codeExit === 0) resolve();
        else reject(new Error(`C++ compile error:\n${errText.slice(0, 1200)}`));
      });
      ch.on('error', (e) => { clearTimeout(timer); reject(e); });
    });

    // 2. Pipe native RGB24 stdout directly into ffmpeg -> H.264 MP4
    await new Promise((resolve, reject) => {
      const renderer = spawn(binPath, [String(w), String(h), String(rate), dur.toFixed(2)], {
        cwd: workDir,
        env: compileEnv,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let codecArgs = Array.isArray(videoCodecArgs) && videoCodecArgs.length ? videoCodecArgs : null;
      if (!codecArgs) {
        const enc = spawnSync(ffmpegBin, ['-hide_banner', '-encoders'], { encoding: 'utf8', windowsHide: true, timeout: 8000 });
        const encOut = `${enc.stdout || ''}\n${enc.stderr || ''}`;
        codecArgs = /\blibx264\b/.test(encOut)
          ? ['-c:v', 'libx264', '-preset', 'fast', '-crf', '19']
          : /\blibopenh264\b/.test(encOut)
            ? ['-c:v', 'libopenh264', '-b:v', '6M']
            : ['-c:v', 'mpeg4', '-q:v', '3'];
      }
      const ff = spawn(ffmpegBin, [
        '-y',
        '-f', 'rawvideo',
        '-pix_fmt', 'rgb24',
        '-s', `${w}x${h}`,
        '-r', String(rate),
        '-i', 'pipe:0',
        ...codecArgs,
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        outMp4,
      ], { cwd: workDir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });

      let ffErr = '';
      let cppErr = '';
      renderer.stderr.on('data', (d) => { cppErr += d.toString(); });
      ff.stderr.on('data', (d) => { ffErr += d.toString(); });
      ff.stdin.on('error', () => { /* handle EPIPE if ffmpeg exits early */ });
      renderer.stdout.pipe(ff.stdin);

      let settled = false;
      const done = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(renderTimer);
        if (err) reject(err);
        else resolve();
      };
      const renderTimer = setTimeout(() => {
        try { renderer.kill(); } catch {}
        try { ff.kill(); } catch {}
        done(new Error('C++ video render timeout'));
      }, 120_000);

      renderer.on('error', (e) => done(e));
      ff.on('error', (e) => done(e));
      ff.on('exit', (codeExit) => {
        if (codeExit === 0) done(null);
        else done(new Error(`FFmpeg pipe error (${codeExit}): ${ffErr.slice(-500) || cppErr.slice(-300)}`));
      });
    });

    const st = await stat(outMp4);
    if (!st.size) throw new Error('Output MP4 file empty.');
    return {
      ok: true,
      output: outMp4,
      size: st.size,
      width: w,
      height: h,
      fps: rate,
      durationSeconds: dur,
      compiler: comp.kind,
    };
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
