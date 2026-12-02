/* -------------------- 60 FPS Canvas 2D Vizzy.io Audio Visualizer Renderer --------------------
 * Renders procedural audio-reactive visualizer layers:
 *   - ncs_ring      : Classic NCS glowing dual circular FFT spectrum + pulsing core
 *   - wheel_spin    : Car alloy wheels spinning continuously + night highway streaks
 *   - ghost_mask    : Neon Mafia / Ghost Mask with smooth color shift & kick-reactive eyes
 *   - flaming_skull : Burning Skull with customizable multi-color flickering flames & embers
 *   - lonely_walk   : Perspective lonely highway + articulated striding character loop
 *   - trance_tunnel : Rotating sacred mandala rings & astral vortex
 *   - techno_grid   : Perspective laser floor grid + scanner beams
 *   - edm_bars      : Festival 64-band horizon spectrum wave
 */

function hexToHslHue(hex) {
  const clean = String(hex || '#00d8ff').replace('#', '');
  const n = parseInt(clean.length === 6 ? clean : '00d8ff', 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  if (max !== min) {
    const d = max - min;
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return Math.round(h);
}

const COLOR_HEX = {
  red: '#ff2a4b',
  blue: '#00d8ff',
  green: '#22ff88',
  gold: '#ffd166',
  violet: '#b554ff',
  pink: '#ff4fd8',
  white: '#f4f7ff',
  orange: '#ff7b00',
};

function binEnergy(bins, idx, t, kick) {
  if (bins && bins.length) {
    const val = (bins[Math.min(bins.length - 1, idx)] || 0) / 255;
    if (val > 0.01) return val;
  }
  return Math.min(1, 0.14 + kick * 0.55 + Math.abs(Math.sin(t * 4.5 + idx * 0.42)) * 0.25);
}

function drawNcsRing(ctx, w, h, t, kick, bins, mainCol, secCol) {
  const cx = w / 2;
  const cy = h / 2;
  const baseR = Math.min(w, h) * 0.22 * (1 + kick * 0.12);
  ctx.save();
  ctx.strokeStyle = mainCol;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
  ctx.stroke();

  const bars = 64;
  for (let i = 0; i < bars; i += 1) {
    const a = (i / bars) * Math.PI * 2 + t * 0.35;
    const e = binEnergy(bins, i % 48, t, kick);
    const len = 8 + e * Math.min(w, h) * 0.16;
    ctx.strokeStyle = i % 2 === 0 ? mainCol : secCol;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (baseR + 4), cy + Math.sin(a) * (baseR + 4));
    ctx.lineTo(cx + Math.cos(a) * (baseR + 4 + len), cy + Math.sin(a) * (baseR + 4 + len));
    ctx.stroke();
  }
  ctx.restore();
}

function drawWheelSpin(ctx, w, h, t, kick, mainCol, secCol) {
  // Scrolling midnight highway lanes beneath rotating alloy car wheels
  ctx.save();
  const horizonY = h * 0.68;
  ctx.strokeStyle = mainCol;
  ctx.globalAlpha = 0.45 + kick * 0.4;
  ctx.lineWidth = 2;
  for (let l = -3; l <= 3; l += 1) {
    ctx.beginPath();
    ctx.moveTo(w / 2 + l * 18, horizonY);
    ctx.lineTo(w / 2 + l * 210, h);
    ctx.stroke();
  }
  const dashOff = (t * 9) % 1;
  ctx.strokeStyle = secCol;
  ctx.lineWidth = 3;
  for (let d = 0; d < 5; d += 1) {
    const p0 = ((d + dashOff) / 5);
    const p1 = Math.min(1, p0 + 0.08);
    ctx.beginPath();
    ctx.moveTo(w / 2, horizonY + p0 * p0 * (h - horizonY));
    ctx.lineTo(w / 2, horizonY + p1 * p1 * (h - horizonY));
    ctx.stroke();
  }

  // Dual rotating alloy wheels (continuous smooth wheel spin!)
  const wheelR = Math.min(w, h) * 0.145;
  const centers = [[w * 0.28, h * 0.72], [w * 0.72, h * 0.72]];
  const spinAngle = t * 8.5;
  for (const [wx, wy] of centers) {
    ctx.save();
    ctx.translate(wx, wy);
    // Rubber tire
    ctx.strokeStyle = '#11151d';
    ctx.lineWidth = wheelR * 0.28;
    ctx.beginPath();
    ctx.arc(0, 0, wheelR * 0.86, 0, Math.PI * 2);
    ctx.stroke();
    // Glowing rim lip
    ctx.strokeStyle = mainCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, wheelR * 0.7, 0, Math.PI * 2);
    ctx.stroke();
    // 10 spinning metallic spokes
    for (let s = 0; s < 10; s += 1) {
      const a = spinAngle + (s / 10) * Math.PI * 2;
      ctx.strokeStyle = s % 2 ? '#e2e8f0' : mainCol;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (wheelR * 0.16), Math.sin(a) * (wheelR * 0.16));
      ctx.lineTo(Math.cos(a) * (wheelR * 0.68), Math.sin(a) * (wheelR * 0.68));
      ctx.stroke();
    }
    ctx.fillStyle = secCol;
    ctx.beginPath();
    ctx.arc(0, 0, wheelR * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawGhostMask(ctx, w, h, t, kick, mainCol) {
  const cx = w / 2;
  const cy = h * 0.48;
  const s = Math.min(w, h) * 0.0024 * (1 + kick * 0.08);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.fillStyle = 'rgba(10, 12, 18, 0.72)';
  ctx.strokeStyle = mainCol;
  ctx.lineWidth = 4;

  // Angular Mafia / Oni Ghost Mask silhouette
  ctx.beginPath();
  ctx.moveTo(0, -110);
  ctx.lineTo(82, -74);
  ctx.lineTo(96, 8);
  ctx.lineTo(54, 96);
  ctx.lineTo(0, 118);
  ctx.lineTo(-54, 96);
  ctx.lineTo(-96, 8);
  ctx.lineTo(-82, -74);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing sharp eyes + kick laser flare
  ctx.fillStyle = mainCol;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * 18, -24);
    ctx.lineTo(dir * 66, -38);
    ctx.lineTo(dir * 52, -10);
    ctx.closePath();
    ctx.fill();
    if (kick > 0.2) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5 * kick;
      ctx.beginPath();
      ctx.moveTo(dir * 42, -24);
      ctx.lineTo(dir * (80 + kick * 90), -28);
      ctx.stroke();
    }
  }
  // Mask teeth vent lines
  ctx.strokeStyle = mainCol;
  ctx.lineWidth = 3;
  ctx.strokeRect(-42, 42, 84, 34);
  for (let x = -28; x <= 28; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, 42);
    ctx.lineTo(x, 76);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFlamingSkull(ctx, w, h, t, kick, mainCol, secCol) {
  const cx = w / 2;
  const cy = h * 0.5;
  const r = Math.min(w, h) * 0.16 * (1 + kick * 0.08);
  ctx.save();
  // Animated multi-color licking flames behind skull
  for (let i = 0; i < 18; i += 1) {
    const spread = ((i / 17) - 0.5) * Math.PI * 1.35;
    const wave = Math.sin(t * 7 + i * 1.3) * 14;
    const fLen = r * (1.55 + kick * 0.65 + (i % 3) * 0.22);
    const tipX = cx + Math.sin(spread) * fLen + wave;
    const tipY = cy - Math.cos(spread) * fLen - r * 0.35;
    ctx.fillStyle = i % 2 ? mainCol : secCol;
    ctx.globalAlpha = 0.55 + kick * 0.3;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.45, cy);
    ctx.quadraticCurveTo(cx + Math.sin(spread) * r * 0.85, cy - r * 0.8, tipX, tipY);
    ctx.quadraticCurveTo(cx + Math.sin(spread + 0.3) * r * 0.5, cy - r * 0.2, cx + r * 0.45, cy);
    ctx.fill();
  }
  ctx.globalAlpha = 0.95;
  ctx.fillStyle = '#e8edf5';
  ctx.strokeStyle = mainCol;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.12, r * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(cx - r * 0.36, cy + r * 0.25, r * 0.72, r * 0.5);
  // Burning eye sockets
  ctx.fillStyle = mainCol;
  ctx.beginPath();
  ctx.arc(cx - r * 0.24, cy - r * 0.12, r * 0.16, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.24, cy - r * 0.12, r * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#11151d';
  for (let k = -2; k <= 2; k += 1) {
    ctx.fillRect(cx + k * r * 0.14 - 2, cy + r * 0.48, 4, r * 0.24);
  }
  ctx.restore();
}

function drawLonelyWalk(ctx, w, h, t, kick, mainCol, secCol) {
  ctx.save();
  const hy = h * 0.56;
  // Perspective receding lonely highway + moving road dashes
  ctx.strokeStyle = secCol;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.46, hy);
  ctx.lineTo(w * 0.06, h);
  ctx.moveTo(w * 0.54, hy);
  ctx.lineTo(w * 0.94, h);
  ctx.stroke();

  const dashShift = (t * 2.2) % 1;
  ctx.strokeStyle = mainCol;
  ctx.lineWidth = 4;
  for (let i = 0; i < 6; i += 1) {
    const p = (i + dashShift) / 6;
    const pEnd = Math.min(1, p + 0.07);
    ctx.beginPath();
    ctx.moveTo(w / 2, hy + p * p * (h - hy));
    ctx.lineTo(w / 2, hy + pEnd * pEnd * (h - hy));
    ctx.stroke();
  }

  // Passing glowing streetlamps along both sides
  for (let side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const p = (i / 4 + (t * 0.55) % 0.25);
      const lx = w / 2 + side * (30 + p * p * w * 0.45);
      const ly = hy - 14 + p * p * (h - hy) * 0.72;
      ctx.fillStyle = mainCol;
      ctx.globalAlpha = 0.35 + kick * 0.35;
      ctx.beginPath();
      ctx.arc(lx, ly, 3 + p * 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Articulated walking character centered on road with continuous striding legs & arms
  const phase = t * 5.2;
  const stride = Math.sin(phase);
  const bob = Math.abs(Math.cos(phase)) * 6;
  const px = w / 2;
  const py = h * 0.62 - bob;
  const scale = Math.min(w, h) * 0.0021;
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(scale, scale);
  ctx.globalAlpha = 0.96;
  ctx.strokeStyle = '#090b10';
  ctx.lineCap = 'round';
  // Head
  ctx.fillStyle = '#090b10';
  ctx.beginPath();
  ctx.arc(0, -68, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = mainCol;
  ctx.stroke();
  // Torso
  ctx.strokeStyle = '#090b10';
  ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.lineTo(0, 18);
  ctx.stroke();
  // Swinging arms
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(-6, -40);
  ctx.lineTo(-18 - stride * 26, 10);
  ctx.moveTo(6, -40);
  ctx.lineTo(18 + stride * 26, 10);
  ctx.stroke();
  // Striding legs (real alternating step!)
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(-5, 18);
  ctx.lineTo(stride * 38, 92);
  ctx.moveTo(5, 18);
  ctx.lineTo(-stride * 38, 92);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawAbstractSpectrum(ctx, w, h, t, kick, bins, renderer, mainCol, secCol) {
  ctx.save();
  if (renderer === 'trance_tunnel') {
    const cx = w / 2;
    const cy = h / 2;
    for (let r = 1; r <= 7; r += 1) {
      const p = ((r / 7 + t * 0.25) % 1);
      const rad = p * Math.min(w, h) * 0.56 * (1 + kick * 0.09);
      ctx.strokeStyle = r % 2 ? mainCol : secCol;
      ctx.globalAlpha = (1 - p) * (0.45 + kick * 0.45);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const sides = 6 + (r % 3) * 2;
      for (let s = 0; s <= sides; s += 1) {
        const a = (s / sides) * Math.PI * 2 + t * (r % 2 ? 0.5 : -0.4);
        const x = cx + Math.cos(a) * rad;
        const y = cy + Math.sin(a) * rad;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (renderer === 'techno_grid') {
    ctx.strokeStyle = mainCol;
    ctx.globalAlpha = 0.4 + kick * 0.45;
    ctx.lineWidth = 1.8;
    const hy = h * 0.55;
    for (let x = -8; x <= 8; x += 1) {
      ctx.beginPath();
      ctx.moveTo(w / 2 + x * 22, hy);
      ctx.lineTo(w / 2 + x * 140, h);
      ctx.stroke();
    }
    const yOff = (t * 2.4) % 1;
    for (let r = 0; r < 7; r += 1) {
      const p = (r + yOff) / 7;
      const y = hy + p * p * (h - hy);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  } else {
    // EDM / Vibes Horizon Spectrum Bars
    const count = 48;
    const barW = (w * 0.86) / count;
    const startX = w * 0.07;
    for (let i = 0; i < count; i += 1) {
      const e = binEnergy(bins, i, t, kick);
      const bh = 8 + e * h * 0.34;
      ctx.fillStyle = i % 2 ? mainCol : secCol;
      ctx.globalAlpha = 0.72 + kick * 0.25;
      ctx.fillRect(startX + i * barW, h - 22 - bh, barW * 0.72, bh);
    }
  }
  ctx.restore();
}

export function drawStudioVisualizerCanvas(canvas, config, bins, kick, t) {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const rw = Math.max(160, Math.round(rect.width || 640));
  const rh = Math.max(90, Math.round(rect.height || 360));
  // Lock internal canvas buffer strictly to 320p or 480p proxy height so heavy FX run with zero lag
  const capH = Math.max(180, Math.min(480, Number(config?.previewHeight) || 480));
  const ch = Math.min(rh, capH);
  const cw = Math.max(180, Math.round((rw / rh) * ch));
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, cw, ch);
  if (!config?.enabled) return;

  const style = config.styleObj || {};
  const colorChoice = String(config.colorTheme || 'auto').toLowerCase();
  let mainCol = COLOR_HEX[colorChoice] || style.color || '#00d8ff';
  const secCol = style.secondary || '#ff4fd8';
  if (colorChoice === 'cycle' || style.colorShift) {
    const baseHue = hexToHslHue(mainCol);
    mainCol = `hsl(${(baseHue + Math.round(t * 95)) % 360}, 95%, 60%)`;
  }

  const renderer = style.renderer || 'ncs_ring';
  if (renderer === 'ncs_ring') drawNcsRing(ctx, cw, ch, t, kick, bins, mainCol, secCol);
  else if (renderer === 'wheel_spin') drawWheelSpin(ctx, cw, ch, t, kick, mainCol, secCol);
  else if (renderer === 'ghost_mask') drawGhostMask(ctx, cw, ch, t, kick, mainCol);
  else if (renderer === 'flaming_skull') drawFlamingSkull(ctx, cw, ch, t, kick, mainCol, secCol);
  else if (renderer === 'lonely_walk') drawLonelyWalk(ctx, cw, ch, t, kick, mainCol, secCol);
  else drawAbstractSpectrum(ctx, cw, ch, t, kick, bins, renderer, mainCol, secCol);
}
