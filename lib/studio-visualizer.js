/* -------------------- Studio Vizzy.io Audio-Reactive Visualizer Engine (108 Styles) --------------------
 * Modular catalog & pure-Node PNG sprite generator for Vizzy.io / NCS / Trance / Techno / EDM /
 * Mafia Ghost Mask / Multi-Color Flaming Skull / Spinning Car Wheels / Lonely Road Walk Loop.
 */
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const COLOR_MAP = {
  red: '#ff2a4b',
  blue: '#00d8ff',
  green: '#22ff88',
  gold: '#ffd166',
  violet: '#b554ff',
  pink: '#ff4fd8',
  white: '#f4f7ff',
  cyan: '#48cae4',
  orange: '#ff7b00',
};

function buildCatalog() {
  const list = [];
  const add = (id, label, cat, renderer, opts = {}) => {
    list.push({
      id,
      label,
      cat,
      renderer,
      color: opts.color || '#00d8ff',
      secondary: opts.secondary || '#ff4fd8',
      colorShift: Boolean(opts.colorShift),
      kickDefault: opts.kickDefault || 'bounce_flicker',
      bgStyle: opts.bgStyle || 'dark_vignette',
    });
  };

  // 1. NCS Rings & Halos (14)
  [
    ['ncs_circle_cyan', 'NCS Cyan Audio Ring', '#00e5ff', '#38bdf8'],
    ['ncs_circle_gold', 'NCS Gold Crown Ring', '#ffd166', '#ff9f1c'],
    ['ncs_circle_fire', 'NCS Crimson Inferno Ring', '#ff2a55', '#ff7b00'],
    ['ncs_circle_neon', 'NCS Neon Magenta Ring', '#ff2ee6', '#7b2cbf'],
    ['ncs_dual_halo', 'NCS Dual Orbit Halo', '#00f5d4', '#fee440'],
    ['ncs_pulse_disc', 'NCS Bass Core Disc', '#4cc9f0', '#4361ee'],
    ['ncs_trap_eclipse', 'Trap Nation Solar Eclipse', '#ff5400', '#ffbd00'],
    ['ncs_galaxy_orbit', 'Galaxy Spectrum Ring', '#a855f7', '#38bdf8'],
    ['ncs_bass_reactor', 'Sub-Bass Reactor Circle', '#06d6a0', '#118ab2'],
    ['ncs_cyber_ring', 'Cybernetic Radar Ring', '#00ff9d', '#00b4d8'],
    ['ncs_prism_wave', 'Prism RGB Shifting Ring', '#ff4d6d', '#00bbf9'],
    ['ncs_electric_arc', 'Electric Plasma Circle', '#72efdd', '#5e60ce'],
    ['ncs_emerald_core', 'Emerald Matrix Ring', '#2ec4b6', '#80ffdb'],
    ['ncs_crimson_drop', 'Hard Drop Shock Ring', '#ef233c', '#ffd166'],
  ].forEach(([id, label, c1, c2]) => add(id, label, 'NCS Rings', 'ncs_ring', {
    color: c1,
    secondary: c2,
    colorShift: id.includes('prism') || id.includes('galaxy'),
    kickDefault: 'bounce_flicker',
  }));

  // 2. Vehicles & Rotating Wheels (12)
  [
    ['car_drift_wheels', 'Car Drift Spinning Wheels', '#ff4d6d', '#ffd166', 'shake_flicker'],
    ['car_highway_night', 'Midnight Highway Wheel Spin', '#00d8ff', '#ff9f1c', 'bounce_flicker'],
    ['supercar_rim_spin', 'Supercar Alloy Rim Loop', '#ff2a4b', '#ffffff', 'shake_flicker'],
    ['thar_offroad_spin', 'Black SUV Mud & Tire Spin', '#ffd166', '#f97316', 'shake_flicker'],
    ['neon_wheel_burnout', 'Neon Underbody Tire Burnout', '#00f5d4', '#b554ff', 'shake_flicker'],
    ['police_chase_wheel', 'Highway Pursuit Red-Blue Spin', '#ef233c', '#3a86ff', 'shake_flicker'],
    ['turbo_tachometer', 'Turbo RPM Gauge & Wheels', '#ff7b00', '#00e5ff', 'bounce_flicker'],
    ['midnight_dash_drive', 'Cockpit Wheel & Road Flow', '#38bdf8', '#f43f5e', 'bounce_flicker'],
    ['cyber_bike_wheel', 'Cyberpunk Tron Wheel Loop', '#00f5d4', '#ff2ee6', 'shake_flicker'],
    ['speed_tunnel_wheel', 'Warp Tunnel & Spinning Tire', '#ffd166', '#7209b7', 'bounce_flicker'],
    ['rain_windshield_spin', 'Rainy Asphalt Tire Rotation', '#72efdd', '#38bdf8', 'bounce_flicker'],
    ['drift_smoke_rims', 'White Tire Smoke & Rim Spin', '#e2e8f0', '#ff5400', 'shake_flicker'],
  ].forEach(([id, label, c1, c2, k]) => add(id, label, 'Car & Wheels', 'wheel_spin', {
    color: c1,
    secondary: c2,
    kickDefault: k,
  }));

  // 3. Mafia, Phonk & Ghost Mask Color Shift (14)
  [
    ['mafia_ghost_shift', 'Mafia Ghost Mask (Color Shift)', '#00f5d4', '#ff2ee6', true],
    ['mafia_oni_neon', 'Neon Oni Mask Shift', '#ff2a55', '#00d8ff', true],
    ['mafia_hacker_glitch', 'Anonymous Mask RGB Shift', '#22ff88', '#b554ff', true],
    ['mafia_skull_smoke', 'Cartel Smoke Mask Loop', '#e2e8f0', '#ef233c', true],
    ['mafia_crown_shadow', 'Kingpin Gold Shadow Mask', '#ffd166', '#ff4d6d', false],
    ['mafia_laser_mask', 'Laser Eyes Ghost Mask', '#ff003c', '#00e5ff', true],
    ['mafia_crimson_mask', 'Blood Crimson Mafia Mask', '#ef233c', '#ff758f', false],
    ['mafia_ice_mask', 'Sub-Zero Frost Ghost Mask', '#90e0ef', '#0077b6', false],
    ['mafia_emerald_mask', 'Venom Green Ghost Mask', '#22ff88', '#059669', false],
    ['mafia_gold_mask', 'Luxury 24K Gold Mask', '#ffd166', '#b5864a', false],
    ['phonk_drift_mask', 'Phonk VHS Mask Color Shift', '#ff2ee6', '#00f5d4', true],
    ['drill_hood_aura', 'UK Drill Shadow Hood Aura', '#94a3b8', '#ef233c', true],
    ['gangster_noir_rain', 'Noir Godfather Rain Mask', '#e2e8f0', '#ffd166', false],
    ['shadow_emperor_hue', 'Prismatic Emperor Mask', '#a855f7', '#06d6a0', true],
  ].forEach(([id, label, c1, c2, shift]) => add(id, label, 'Mafia & Mask', 'ghost_mask', {
    color: c1,
    secondary: c2,
    colorShift: shift,
    kickDefault: 'shake_flicker',
  }));

  // 4. Burning Skulls & Multi-Color Fire (14)
  [
    ['skull_hellfire_red', 'Burning Skull (Hellfire Red)', '#ff2a2a', '#ff8800', false],
    ['skull_cyber_blue', 'Burning Skull (Cyber Blue Fire)', '#00d8ff', '#4361ee', false],
    ['skull_toxic_green', 'Burning Skull (Toxic Green Fire)', '#22ff66', '#aacc00', false],
    ['skull_royal_gold', 'Burning Skull (Golden Flame)', '#ffd166', '#ff7b00', false],
    ['skull_violet_inferno', 'Burning Skull (Violet Plasma)', '#b554ff', '#ff2ee6', false],
    ['skull_rainbow_cycle', 'Burning Skull (Color Shift Flame)', '#ff4d6d', '#00f5d4', true],
    ['skull_ice_frost', 'Burning Skull (Blue-White Frost)', '#caf0f8', '#00b4d8', false],
    ['skull_neon_pink', 'Burning Skull (Neon Pink Flame)', '#ff2ee6', '#ff9e00', false],
    ['skull_white_ghost', 'Burning Skull (Spectral White)', '#f8fafc', '#94a3b8', false],
    ['skull_lava_magma', 'Burning Skull (Molten Lava)', '#ff4500', '#ffbe0b', false],
    ['skull_obsidian_sparks', 'Obsidian Ember Skull', '#ff5400', '#38bdf8', true],
    ['skull_laser_eyes', 'Laser Skull Inferno', '#ff0040', '#ffbe0b', false],
    ['dragon_flame_core', 'Inferno Ring Core', '#ff3b30', '#ffd60a', false],
    ['phoenix_inferno_ring', 'Phoenix Fire Aura', '#ff6b00', '#ff007f', true],
  ].forEach(([id, label, c1, c2, shift]) => add(id, label, 'Flaming Skull', 'flaming_skull', {
    color: c1,
    secondary: c2,
    colorShift: shift,
    kickDefault: 'shake_flicker',
  }));

  // 5. Lonely Road Walk & Animated Loop (12)
  [
    ['lonely_road_walk', 'Lonely Midnight Road Walk', '#ffd166', '#38bdf8'],
    ['lonely_rain_walk', 'Rainy Highway Lonely Walk', '#72efdd', '#00b4d8'],
    ['lonely_fog_walk', 'Misty Empty Street Walk', '#cbd5e1', '#64748b'],
    ['lonely_moon_walk', 'Full Moon Desert Road Walk', '#e0f2fe', '#94a3b8'],
    ['lonely_snow_walk', 'Snowfall Winter Road Walk', '#f8fafc', '#7dd3fc'],
    ['lonely_neon_alley_walk', 'Neon Cyber Alley Walk', '#ff2ee6', '#00f5d4'],
    ['multi_frame_walk_loop', 'Custom Images Walk Loop', '#ffd166', '#ff7b00'],
    ['cyber_strider_loop', 'Futuristic Strider Highway Loop', '#00e5ff', '#b554ff'],
    ['shadow_runner_loop', 'Night Runner Street Loop', '#ff4d6d', '#ffd166'],
    ['hoodie_stroll_sunset', 'Golden Sunset Highway Walk', '#ff9e00', '#ff5400'],
    ['night_street_lamp_walk', 'Streetlamp Silhouette Walk', '#fbbf24', '#475569'],
    ['desert_horizon_walk', 'Endless Desert Road Stride', '#f59e0b', '#fcd34d'],
  ].forEach(([id, label, c1, c2]) => add(id, label, 'Walk Loop', 'lonely_walk', {
    color: c1,
    secondary: c2,
    kickDefault: 'bounce_flicker',
  }));

  // 6. Trance & Psychedelic Tunnels (14)
  [
    ['trance_sacred_mandala', 'Trance Sacred Mandala Tunnel', '#b554ff', '#00f5d4', true],
    ['trance_lotus_hypnosis', 'Psychedelic Lotus Spiral', '#ff2ee6', '#ffd166', true],
    ['trance_chakra_spiral', 'Cosmic Chakra Vortex', '#00d8ff', '#ff4d6d', true],
    ['trance_astral_portal', 'Astral Star Gate Tunnel', '#7209b7', '#4cc9f0', true],
    ['trance_kaleido_prism', 'Kaleidoscope Mirror Prism', '#ffbe0b', '#ff006e', true],
    ['psytrance_vortex', 'Psytrance Hyper Helix', '#22ff88', '#b554ff', true],
    ['acid_wave_distortion', 'Acid Euphoria Wave', '#aacc00', '#ff007f', true],
    ['synthwave_sun_grid', 'Synthwave Retro Sun Horizon', '#ff2ee6', '#ff9e00', false],
    ['retro_vhs_synth', '80s VHS Outrun Grid', '#ff006e', '#00f5d4', false],
    ['trance_aurora_veil', 'Aurora Dream Trance', '#06d6a0', '#8338ec', true],
    ['trance_sacred_geo', 'Metatron Geometry Pulse', '#48cae4', '#f72585', true],
    ['trance_infinite_zoom', 'Infinite Portal Rings', '#3a86ff', '#ffbe0b', true],
    ['trance_starfield_warp', 'Hyperdrive Starfield Trance', '#e0f2fe', '#00d8ff', false],
    ['trance_crystal_bloom', 'Crystal Prism Mandala', '#c77dff', '#72efdd', true],
  ].forEach(([id, label, c1, c2, shift]) => add(id, label, 'Trance', 'trance_tunnel', {
    color: c1,
    secondary: c2,
    colorShift: shift,
    kickDefault: 'bounce_flicker',
  }));

  // 7. Techno & Industrial Grids (14)
  [
    ['techno_laser_grid', 'Berlin Dark Techno Lasers', '#ff003c', '#ffffff', false],
    ['techno_berlin_strobe', 'Warehouse Strobe Grid', '#f8fafc', '#00e5ff', false],
    ['techno_industrial_pulse', 'Industrial Piston Pulse', '#ff5400', '#94a3b8', false],
    ['techno_matrix_bars', 'Techno Matrix Oscilloscope', '#22ff88', '#00b4d8', false],
    ['techno_scanner_beam', 'Laser Sweep Radar Grid', '#ff2a55', '#00d8ff', true],
    ['techno_hex_hive', 'Hexagonal Cyber Core', '#00f5d4', '#4361ee', false],
    ['rave_laser_cage', 'Acid Rave Laser Cage', '#22ff66', '#ff2ee6', true],
    ['techno_monochrome', 'Minimal Dark Monochrome Beat', '#f8fafc', '#64748b', false],
    ['techno_acid_303', 'TB-303 Acid Wave Horizon', '#80ed99', '#ff006e', true],
    ['techno_sub_radar', 'Deep Sub-Bass Radar', '#3a86ff', '#ffffff', false],
    ['techno_cyber_tunnel', 'Neon Conduit Tunnel', '#00d8ff', '#ff2a4b', false],
    ['techno_volt_spike', 'High-Voltage Arc Grid', '#ffbe0b', '#3a86ff', false],
    ['techno_steel_pulse', 'Steelyard Strobe Frame', '#e2e8f0', '#ef233c', false],
    ['techno_hyper_gate', 'Gatekeeper Laser Portal', '#ff007f', '#00f5d4', true],
  ].forEach(([id, label, c1, c2, shift]) => add(id, label, 'Techno', 'techno_grid', {
    color: c1,
    secondary: c2,
    colorShift: shift,
    kickDefault: 'shake_flicker',
  }));

  // 8. EDM, Dubstep, Bhakti & Chill (14 -> Total = 14+12+14+14+12+14+14+14 = 108!)
  [
    ['edm_festival_drop', 'EDM Mainstage Drop Horizon', '#00e5ff', '#ff2ee6', true],
    ['edm_eq_skyline', 'City Skyline EQ Bars', '#ffd166', '#00d8ff', false],
    ['edm_mirror_wave', 'Mirror Horizon Spectrum', '#4cc9f0', '#f72585', false],
    ['edm_laser_pyro', 'Pyro Stage Equalizer', '#ff5400', '#ffbd00', false],
    ['dubstep_shockwave', 'Dubstep Wobble Shockwave', '#b554ff', '#22ff88', true],
    ['trap_808_horizon', '808 Trap Heavy Bass Horizon', '#ff2a4b', '#ffd166', false],
    ['future_bass_bloom', 'Future Bass Pastel Waves', '#ff99c8', '#a9def9', true],
    ['hardstyle_kicks_strobe', 'Hardstyle Reverse-Bass Strobe', '#ff0054', '#00f5d4', false],
    ['house_sunset_grooves', 'Tropical House Sunset Bars', '#ff7b00', '#00bbf9', false],
    ['shiva_tandav_chakra', 'Shiva Tandav Cosmic Chakra', '#ff9f1c', '#00e5ff', false],
    ['desi_hiphop_boom', 'Desi Hip-Hop Boombox', '#ffd166', '#ef233c', false],
    ['punjabi_dhol_bounce', 'Punjabi Dhol Bass Pulse', '#ffbe0b', '#fb5607', false],
    ['lofi_rain_window', 'Lo-Fi Chill Waveform Mist', '#90e0ef', '#c77dff', false],
    ['lofi_vinyl_loop', 'Spinning Vinyl Record Loop', '#ffd166', '#f472b6', false],
  ].forEach(([id, label, c1, c2, shift]) => add(id, label, 'EDM & Vibes', 'edm_bars', {
    color: c1,
    secondary: c2,
    colorShift: shift,
    kickDefault: 'bounce_flicker',
  }));

  return list;
}

export const STUDIO_VISUALIZER_STYLES = buildCatalog();

export function findVisualizerStyle(id) {
  const key = String(id || '').toLowerCase();
  return STUDIO_VISUALIZER_STYLES.find((s) => s.id === key) || STUDIO_VISUALIZER_STYLES[0];
}

export function resolveVisualizerColor(colorChoice, style) {
  const c = String(colorChoice || '').trim().toLowerCase();
  if (COLOR_MAP[c]) return COLOR_MAP[c];
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  return style?.color || '#00d8ff';
}

/* --------------- Minimal Pure-Node PNG Encoder for Server FFmpeg Visualizer Sprites --------------- */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y += 1) {
    const src = y * w * 4;
    const dst = y * (w * 4 + 1);
    raw[dst] = 0;
    rgba.copy(raw, dst + 1, src, src + w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

function hexRgb(hex) {
  const clean = String(hex || '#00d8ff').replace('#', '');
  const n = parseInt(clean.length === 6 ? clean : '00d8ff', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function drawDisc(rgba, w, h, cx, cy, r, col, alpha = 1) {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(h - 1, Math.ceil(cy + r));
  const r2 = r * r;
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      const a = Math.min(1, Math.max(0, alpha * (1 - Math.sqrt(d2) / Math.max(1, r) * 0.2)));
      const idx = (y * w + x) * 4;
      const inv = 1 - a;
      rgba[idx] = Math.round(rgba[idx] * inv + col[0] * a);
      rgba[idx + 1] = Math.round(rgba[idx + 1] * inv + col[1] * a);
      rgba[idx + 2] = Math.round(rgba[idx + 2] * inv + col[2] * a);
      rgba[idx + 3] = Math.min(255, Math.round(rgba[idx + 3] + (255 - rgba[idx + 3]) * a));
    }
  }
}

function drawRing(rgba, w, h, cx, cy, rInner, rOuter, col, alpha = 0.9) {
  const x0 = Math.max(0, Math.floor(cx - rOuter));
  const x1 = Math.min(w - 1, Math.ceil(cx + rOuter));
  const y0 = Math.max(0, Math.floor(cy - rOuter));
  const y1 = Math.min(h - 1, Math.ceil(cy + rOuter));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < rInner || d > rOuter) continue;
      const idx = (y * w + x) * 4;
      const inv = 1 - alpha;
      rgba[idx] = Math.round(rgba[idx] * inv + col[0] * alpha);
      rgba[idx + 1] = Math.round(rgba[idx + 1] * inv + col[1] * alpha);
      rgba[idx + 2] = Math.round(rgba[idx + 2] * inv + col[2] * alpha);
      rgba[idx + 3] = Math.min(255, Math.round(rgba[idx + 3] + (255 - rgba[idx + 3]) * alpha));
    }
  }
}

function drawSeg(rgba, w, h, x0, y0, x1, y1, rad, col, alpha = 0.9) {
  const steps = Math.max(4, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    drawDisc(rgba, w, h, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, rad, col, alpha);
  }
}

/**
 * Generates transparent PNG overlay elements for server FFmpeg visualizer video rendering
 * (spinning wheel, neon mask, burning skull, NCS halo, walking silhouette phase).
 */
export async function ensureVisualizerElementSprite(workspaceDir, rendererKind, colorHex = '#00d8ff', frameIdx = 0) {
  const safeKind = String(rendererKind || 'ncs_ring').replace(/[^a-z0-9_-]/gi, '_');
  const safeColor = String(colorHex || '00d8ff').replace(/[^a-f0-9]/gi, '');
  const dir = path.join(workspaceDir, '.fx-cache');
  await mkdir(dir, { recursive: true });
  const filePath = path.join(dir, `viz_${safeKind}_${safeColor}_f${frameIdx}.png`);
  try {
    const info = await stat(filePath);
    if (info.size > 400) return filePath;
  } catch { /* render fresh */ }

  const size = 360;
  const rgba = Buffer.alloc(size * size * 4);
  const col = hexRgb(colorHex);
  const white = [245, 250, 255];
  const dark = [18, 20, 26];
  const cx = size / 2;
  const cy = size / 2;

  if (safeKind === 'wheel_spin') {
    drawRing(rgba, size, size, cx, cy, 112, 152, [28, 30, 36], 0.96);
    drawRing(rgba, size, size, cx, cy, 108, 114, col, 0.9);
    drawRing(rgba, size, size, cx, cy, 34, 42, [195, 205, 220], 0.95);
    for (let s = 0; s < 10; s += 1) {
      const a = (s / 10) * Math.PI * 2;
      drawSeg(rgba, size, size, cx + Math.cos(a) * 38, cy + Math.sin(a) * 38, cx + Math.cos(a) * 108, cy + Math.sin(a) * 108, 5, s % 2 ? col : [215, 225, 240], 0.92);
    }
    drawDisc(rgba, size, size, cx, cy, 24, col, 0.95);
  } else if (safeKind === 'ghost_mask') {
    // Sleek neon mafia ghost mask silhouette + glowing eyes & fangs
    for (let y = 52; y < 305; y += 1) {
      const t = (y - 52) / 253;
      const halfW = t < 0.48 ? 96 * Math.sin(t * Math.PI * 1.05) + 28 : 112 * (1 - (t - 0.45) * 1.08);
      if (halfW > 8) {
        drawSeg(rgba, size, size, cx - halfW, y, cx + halfW, y, 1.5, dark, 0.88);
        drawDisc(rgba, size, size, cx - halfW, y, 3, col, 0.95);
        drawDisc(rgba, size, size, cx + halfW, y, 3, col, 0.95);
      }
    }
    drawSeg(rgba, size, size, cx - 58, 138, cx - 22, 148, 8, col, 0.98);
    drawSeg(rgba, size, size, cx + 58, 138, cx + 22, 148, 8, col, 0.98);
    drawSeg(rgba, size, size, cx - 44, 228, cx + 44, 228, 4, col, 0.9);
    for (let k = -36; k <= 36; k += 18) drawSeg(rgba, size, size, cx + k, 214, cx + k, 242, 2.5, white, 0.9);
  } else if (safeKind === 'flaming_skull') {
    // Blazing multi-tongue flame halo behind crisp glowing skull
    for (let i = 0; i < 14; i += 1) {
      const ang = -Math.PI * 0.92 + (i / 13) * Math.PI * 0.84;
      const fx = cx + Math.cos(ang) * (120 + (i % 3) * 26);
      const fy = cy + Math.sin(ang) * (135 + (i % 2) * 30) - 24;
      drawSeg(rgba, size, size, cx + Math.cos(ang) * 70, cy + Math.sin(ang) * 70, fx, fy, 14, col, 0.68);
      drawSeg(rgba, size, size, cx + Math.cos(ang) * 55, cy + Math.sin(ang) * 55, fx * 0.96, fy * 0.96, 6, white, 0.42);
    }
    drawDisc(rgba, size, size, cx, cy - 12, 76, white, 0.95);
    drawDisc(rgba, size, size, cx, cy + 54, 48, white, 0.92);
    drawDisc(rgba, size, size, cx - 28, cy - 12, 19, col, 0.98);
    drawDisc(rgba, size, size, cx + 28, cy - 12, 19, col, 0.98);
    drawSeg(rgba, size, size, cx - 6, cy + 18, cx + 6, cy + 18, 6, dark, 0.95);
    for (let t = -28; t <= 28; t += 14) drawSeg(rgba, size, size, cx + t, cy + 54, cx + t, cy + 84, 3, dark, 0.95);
  } else if (safeKind === 'lonely_walk') {
    // Articulated walking person silhouette driven by stride phase frameIdx (0..5)
    const swing = Math.sin((frameIdx / 6) * Math.PI * 2);
    drawDisc(rgba, size, size, cx, 72, 22, dark, 0.95);
    drawRing(rgba, size, size, cx, 72, 21, 24, col, 0.75);
    drawSeg(rgba, size, size, cx, 94, cx, 196, 18, dark, 0.95);
    // Swinging arms
    drawSeg(rgba, size, size, cx - 10, 114, cx - 28 - swing * 24, 182, 7, dark, 0.92);
    drawSeg(rgba, size, size, cx + 10, 114, cx + 28 + swing * 24, 182, 7, dark, 0.92);
    // Striding legs (real stepping stride!)
    drawSeg(rgba, size, size, cx - 8, 196, cx + swing * 48, 316, 10, dark, 0.96);
    drawSeg(rgba, size, size, cx + 8, 196, cx - swing * 48, 316, 10, dark, 0.96);
    drawRing(rgba, size, size, cx, 196, 80, 174, col, 0.14);
  } else {
    // NCS Audio Circle & Outer Spectrum Halo
    drawRing(rgba, size, size, cx, cy, 112, 122, col, 0.94);
    drawRing(rgba, size, size, cx, cy, 98, 102, white, 0.75);
    for (let b = 0; b < 36; b += 1) {
      const a = (b / 36) * Math.PI * 2;
      const len = 18 + (b % 4) * 9;
      drawSeg(rgba, size, size, cx + Math.cos(a) * 124, cy + Math.sin(a) * 124, cx + Math.cos(a) * (124 + len), cy + Math.sin(a) * (124 + len), 3.2, col, 0.86);
    }
  }

  await writeFile(filePath, encodePng(size, size, rgba));
  return filePath;
}
