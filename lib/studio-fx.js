/* -------------------- Studio Pro FX, Transitions, Motion, 3D Text & Asset Search --------------------
 * Modular pure-Node (zero npm) effects engine for Nova AI Video Studio:
 *  - 100+ Particle, Weather, Dust, Sky, Fire, Smoke, Sunray, Water, Thunder & Color FX
 *  - 100+ Real FFmpeg xfade Transitions
 *  - 100 Real Motion FX (zoompan formulas + live preview metadata)
 *  - 24 Colorful 3D & Stylish Text Layout Templates
 *  - 32 Unlimited Free Audio FX
 *  - Pure-Node RGBA PNG particle/overlay generator (cached in workspace/.fx-cache)
 *  - Safe CC0 Web Asset Search & Fast Local Downloader
 */
import { createWriteStream } from 'node:fs';
import { access, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

/* -------------------------------- 1. 100+ VISUAL FX & PARTICLES -------------------------------- */
export const STUDIO_FX_CATALOG = [
  // Particles & Dust (22)
  { id: 'stardust', label: 'Stardust', cat: 'Particles', sprite: 'stardust', speed: [14, -18], alpha: 0.85, css: 'brightness(1.06) saturate(1.15)' },
  { id: 'gold_dust', label: 'Gold Dust', cat: 'Particles', sprite: 'gold_dust', speed: [10, -20], alpha: 0.88, css: 'sepia(0.18) saturate(1.25)' },
  { id: 'flower_petals', label: 'Flower Petals', cat: 'Particles', sprite: 'flower_petals', speed: [18, 36], alpha: 0.9, css: 'saturate(1.18)' },
  { id: 'rose_petals', label: 'Rose Petals', cat: 'Particles', sprite: 'rose_petals', speed: [-16, 38], alpha: 0.9, css: 'contrast(1.04) saturate(1.2)' },
  { id: 'marigold_petals', label: 'Marigold / Genda', cat: 'Particles', sprite: 'marigold_petals', speed: [12, 34], alpha: 0.92, css: 'sepia(0.15) saturate(1.3)' },
  { id: 'sakura_bloom', label: 'Sakura Petals', cat: 'Particles', sprite: 'sakura_bloom', speed: [22, 30], alpha: 0.88, css: 'brightness(1.06) saturate(1.12)' },
  { id: 'fairy_dust', label: 'Fairy Dust', cat: 'Particles', sprite: 'fairy_dust', speed: [-10, -22], alpha: 0.85, css: 'saturate(1.22) brightness(1.05)' },
  { id: 'diamond_sparkles', label: 'Diamond Sparkles', cat: 'Particles', sprite: 'diamond_sparkles', speed: [0, -14], alpha: 0.9, css: 'contrast(1.08) brightness(1.06)' },
  { id: 'silver_glitter', label: 'Silver Glitter', cat: 'Particles', sprite: 'silver_glitter', speed: [-8, 16], alpha: 0.82, css: 'contrast(1.06)' },
  { id: 'magic_orbs', label: 'Magic Bokeh Orbs', cat: 'Particles', sprite: 'magic_orbs', speed: [12, -16], alpha: 0.72, css: 'brightness(1.04) saturate(1.18)' },
  { id: 'fireflies', label: 'Fireflies Night', cat: 'Particles', sprite: 'fireflies', speed: [18, -14], alpha: 0.9, css: 'brightness(0.95) saturate(1.2)' },
  { id: 'golden_embers', label: 'Golden Embers', cat: 'Particles', sprite: 'golden_embers', speed: [16, -42], alpha: 0.92, css: 'contrast(1.1) saturate(1.25)' },
  { id: 'ash_drift', label: 'Cinematic Ash', cat: 'Particles', sprite: 'ash_drift', speed: [24, 18], alpha: 0.78, css: 'contrast(1.08) saturate(0.85)' },
  { id: 'confetti_pop', label: 'Party Confetti', cat: 'Particles', sprite: 'confetti_pop', speed: [14, 48], alpha: 0.92, css: 'saturate(1.35)' },
  { id: 'autumn_leaves', label: 'Autumn Leaves', cat: 'Particles', sprite: 'autumn_leaves', speed: [26, 36], alpha: 0.88, css: 'sepia(0.2) saturate(1.2)' },
  { id: 'pollen_float', label: 'Sunlight Pollen', cat: 'Particles', sprite: 'pollen_float', speed: [16, -8], alpha: 0.75, css: 'sepia(0.1) brightness(1.05)' },
  { id: 'neon_sparks', label: 'Neon Cyber Sparks', cat: 'Particles', sprite: 'neon_sparks', speed: [-22, -38], alpha: 0.9, css: 'saturate(1.4) contrast(1.1)' },
  { id: 'cosmic_dust', label: 'Cosmic Nebula Dust', cat: 'Particles', sprite: 'cosmic_dust', speed: [10, -10], alpha: 0.8, css: 'saturate(1.25) contrast(1.08)' },
  { id: 'holy_incense', label: 'Sacred Temple Sparks', cat: 'Particles', sprite: 'holy_incense', speed: [6, -26], alpha: 0.85, css: 'sepia(0.14) saturate(1.22)' },
  { id: 'temple_petals', label: 'Aarti Flower Shower', cat: 'Particles', sprite: 'temple_petals', speed: [-10, 40], alpha: 0.92, css: 'saturate(1.25) brightness(1.04)' },
  { id: 'bubble_float', label: 'Dreamy Bubbles', cat: 'Particles', sprite: 'bubble_float', speed: [12, -26], alpha: 0.78, css: 'brightness(1.05)' },
  { id: 'prism_flakes', label: 'Prism Crystal Flakes', cat: 'Particles', sprite: 'prism_flakes', speed: [-14, 24], alpha: 0.85, css: 'saturate(1.28)' },

  // Sky, Clouds, Sunrays, Stars (16)
  { id: 'clouds_drift', label: 'Soft Clouds Drift', cat: 'Sky & Sun', sprite: 'clouds_drift', speed: [18, 0], alpha: 0.62, css: 'brightness(1.03)' },
  { id: 'storm_clouds', label: 'Dark Storm Clouds', cat: 'Sky & Sun', sprite: 'storm_clouds', speed: [28, 3], alpha: 0.72, css: 'contrast(1.18) brightness(0.86) saturate(0.82)' },
  { id: 'sunrays', label: 'Sun Rays', cat: 'Sky & Sun', sprite: 'sunrays', speed: [4, 2], alpha: 0.68, css: 'brightness(1.08) sepia(0.12)' },
  { id: 'golden_hour_rays', label: 'Golden Hour Beams', cat: 'Sky & Sun', sprite: 'golden_hour_rays', speed: [5, 0], alpha: 0.74, css: 'sepia(0.22) saturate(1.3) brightness(1.06)' },
  { id: 'god_rays', label: 'Divine God Rays', cat: 'Sky & Sun', sprite: 'god_rays', speed: [3, 4], alpha: 0.75, css: 'contrast(1.08) brightness(1.08)' },
  { id: 'starry_night', label: 'Starry Sky', cat: 'Sky & Sun', sprite: 'starry_night', speed: [2, 1], alpha: 0.85, css: 'brightness(0.92) contrast(1.12)' },
  { id: 'twinkle_stars', label: 'Twinkling Stars', cat: 'Sky & Sun', sprite: 'twinkle_stars', speed: [0, -3], alpha: 0.9, css: 'contrast(1.1)' },
  { id: 'shooting_stars', label: 'Shooting Stars', cat: 'Sky & Sun', sprite: 'shooting_stars', speed: [75, 42], alpha: 0.92, css: 'contrast(1.12) brightness(0.96)' },
  { id: 'aurora_glow', label: 'Aurora Borealis', cat: 'Sky & Sun', sprite: 'aurora_glow', speed: [14, -4], alpha: 0.58, css: 'saturate(1.28) hue-rotate(-10deg)' },
  { id: 'lens_flare', label: 'Anamorphic Flare', cat: 'Sky & Sun', sprite: 'lens_flare', speed: [12, 0], alpha: 0.7, css: 'contrast(1.08) brightness(1.05)' },
  { id: 'prism_rainbow', label: 'Prism Rainbow', cat: 'Sky & Sun', sprite: 'prism_rainbow', speed: [8, 4], alpha: 0.56, css: 'saturate(1.25)' },
  { id: 'halo_light', label: 'Sacred Sun Halo', cat: 'Sky & Sun', sprite: 'halo_light', speed: [0, 0], alpha: 0.7, css: 'brightness(1.08) sepia(0.1)' },
  { id: 'warm_sunbeam', label: 'Morning Sunbeam', cat: 'Sky & Sun', sprite: 'warm_sunbeam', speed: [6, 2], alpha: 0.65, css: 'brightness(1.08) saturate(1.15)' },
  { id: 'moonlit_haze', label: 'Moonlit Mist', cat: 'Sky & Sun', sprite: 'moonlit_haze', speed: [10, 0], alpha: 0.65, css: 'hue-rotate(185deg) saturate(0.7) brightness(0.9)' },
  { id: 'sunset_horizon', label: 'Crimson Sunset Glow', cat: 'Sky & Sun', sprite: 'golden_hour_rays', speed: [6, 0], alpha: 0.65, css: 'sepia(0.32) saturate(1.4) hue-rotate(-12deg)' },
  { id: 'galaxy_sky', label: 'Milky Way Stars', cat: 'Sky & Sun', sprite: 'cosmic_dust', speed: [4, -4], alpha: 0.8, css: 'contrast(1.14) saturate(1.25)' },

  // Weather: Snow, Rain, Fire, Smoke, Dust, Water, Thunder (22)
  { id: 'snowfall', label: 'Snowfall', cat: 'Weather & Elements', sprite: 'snowfall', speed: [10, 48], alpha: 0.9, css: 'brightness(1.05) saturate(0.92)' },
  { id: 'blizzard_snow', label: 'Heavy Blizzard', cat: 'Weather & Elements', sprite: 'blizzard_snow', speed: [55, 75], alpha: 0.92, css: 'contrast(1.08) saturate(0.8)' },
  { id: 'soft_snow', label: 'Gentle Snow', cat: 'Weather & Elements', sprite: 'soft_snow', speed: [6, 26], alpha: 0.8, css: 'brightness(1.04)' },
  { id: 'rain_heavy', label: 'Heavy Rain', cat: 'Weather & Elements', sprite: 'rain_heavy', speed: [-24, 150], alpha: 0.85, css: 'contrast(1.1) saturate(0.85) brightness(0.92)' },
  { id: 'monsoon_rain', label: 'Monsoon Storm Rain', cat: 'Weather & Elements', sprite: 'monsoon_rain', speed: [-35, 165], alpha: 0.9, css: 'contrast(1.15) saturate(0.8) brightness(0.88)' },
  { id: 'drizzle_mist', label: 'Soft Drizzle', cat: 'Weather & Elements', sprite: 'drizzle_mist', speed: [-12, 95], alpha: 0.7, css: 'saturate(0.92)' },
  { id: 'water_ripples', label: 'Water Ripples', cat: 'Weather & Elements', sprite: 'water_ripples', speed: [0, 8], alpha: 0.62, css: 'hue-rotate(8deg) saturate(1.1)' },
  { id: 'ocean_shimmer', label: 'Water Shimmer', cat: 'Weather & Elements', sprite: 'ocean_shimmer', speed: [18, 6], alpha: 0.66, css: 'saturate(1.16) brightness(1.04)' },
  { id: 'underwater_caustics', label: 'Underwater Rays', cat: 'Weather & Elements', sprite: 'underwater_caustics', speed: [14, 12], alpha: 0.62, css: 'hue-rotate(155deg) saturate(1.2)' },
  { id: 'fire_flames', label: 'Fire Flames', cat: 'Weather & Elements', sprite: 'fire_flames', speed: [12, -85], alpha: 0.88, css: 'saturate(1.32) contrast(1.1)' },
  { id: 'bonfire_glow', label: 'Warm Fire Glow', cat: 'Weather & Elements', sprite: 'golden_embers', speed: [8, -50], alpha: 0.85, css: 'sepia(0.25) saturate(1.4) contrast(1.08)' },
  { id: 'inferno_sparks', label: 'Inferno Sparks', cat: 'Weather & Elements', sprite: 'fire_flames', speed: [-18, -95], alpha: 0.94, css: 'contrast(1.16) saturate(1.38)' },
  { id: 'smoke_riser', label: 'Cinematic Smoke', cat: 'Weather & Elements', sprite: 'smoke_riser', speed: [12, -26], alpha: 0.68, css: 'contrast(1.05)' },
  { id: 'fog_mist', label: 'Deep Fog Mist', cat: 'Weather & Elements', sprite: 'fog_mist', speed: [22, 0], alpha: 0.64, css: 'brightness(1.04) contrast(0.94)' },
  { id: 'low_ground_fog', label: 'Low Mystical Fog', cat: 'Weather & Elements', sprite: 'fog_mist', speed: [-18, 0], alpha: 0.62, css: 'brightness(0.98)' },
  { id: 'sandstorm_dust', label: 'Desert Dust', cat: 'Weather & Elements', sprite: 'sandstorm_dust', speed: [68, 8], alpha: 0.72, css: 'sepia(0.32) contrast(1.06)' },
  { id: 'floating_dust', label: 'Room Dust Motes', cat: 'Weather & Elements', sprite: 'pollen_float', speed: [10, -6], alpha: 0.74, css: 'contrast(1.03)' },
  { id: 'lightning_thunder', label: 'Lightning & Thunder', cat: 'Weather & Elements', sprite: 'lightning_thunder', speed: [0, 0], alpha: 0.92, css: 'contrast(1.22) brightness(1.05)' },
  { id: 'thunder_flash', label: 'Storm Thunder Flash', cat: 'Weather & Elements', sprite: 'storm_clouds', speed: [24, 0], alpha: 0.76, css: 'contrast(1.24) saturate(0.8)' },
  { id: 'electric_arcs', label: 'Electric Blue Arcs', cat: 'Weather & Elements', sprite: 'electric_arcs', speed: [0, 0], alpha: 0.9, css: 'saturate(1.3) contrast(1.14)' },
  { id: 'heat_shimmer', label: 'Heat Haze Glow', cat: 'Weather & Elements', sprite: 'golden_embers', speed: [6, -24], alpha: 0.7, css: 'sepia(0.18) saturate(1.28)' },
  { id: 'lava_glow', label: 'Volcanic Lava Glow', cat: 'Weather & Elements', sprite: 'fire_flames', speed: [6, -34], alpha: 0.85, css: 'contrast(1.18) sepia(0.28) saturate(1.45)' },

  // Color Grades, Cinema, Retro, Glitch & Styles (48) -> Total 108!
  { id: 'cinematic', label: 'Cinematic', cat: 'Cinema & Color', css: 'contrast(1.12) saturate(1.15)' },
  { id: 'vibrant', label: 'Vibrant', cat: 'Cinema & Color', css: 'saturate(1.45) contrast(1.06)' },
  { id: 'noir', label: 'Noir B&W', cat: 'Cinema & Color', css: 'grayscale(1) contrast(1.25)' },
  { id: 'vintage', label: 'Vintage Film', cat: 'Cinema & Color', css: 'sepia(0.45) contrast(1.05)' },
  { id: 'glow', label: 'Soft Glow', cat: 'Cinema & Color', css: 'brightness(1.08) contrast(1.05) saturate(1.18)' },
  { id: 'dreamy', label: 'Dreamy Haze', cat: 'Cinema & Color', css: 'brightness(1.1) saturate(1.2) blur(0.4px)' },
  { id: 'neon', label: 'Neon Pop', cat: 'Cinema & Color', css: 'saturate(1.65) contrast(1.18)' },
  { id: 'glitch', label: 'Digital Glitch', cat: 'Glitch & Tech', css: 'contrast(1.2) saturate(1.3)' },
  { id: 'filmgrain', label: '35mm Grain', cat: 'Retro & Film', css: 'contrast(1.06) sepia(0.08)' },
  { id: 'sharpen', label: 'Crisp HD', cat: 'Cinema & Color', css: 'contrast(1.12)' },
  { id: 'softblur', label: 'Soft Focus', cat: 'Cinema & Color', css: 'blur(1px)' },
  { id: 'mirror', label: 'Symmetry Mirror', cat: 'Creative', css: 'contrast(1.05)' },
  { id: 'chromatic', label: 'RGB Chromatic', cat: 'Glitch & Tech', css: 'saturate(1.3) contrast(1.1)' },
  { id: 'dramatic', label: 'Dramatic Dark', cat: 'Cinema & Color', css: 'contrast(1.25) brightness(0.92)' },
  { id: 'matrix', label: 'Matrix Green', cat: 'Glitch & Tech', css: 'hue-rotate(85deg) saturate(1.4) contrast(1.18)' },
  { id: 'sunset', label: 'Warm Sunset', cat: 'Cinema & Color', css: 'sepia(0.28) saturate(1.35)' },
  { id: 'cool', label: 'Arctic Cool', cat: 'Cinema & Color', css: 'hue-rotate(15deg) saturate(1.1) brightness(0.98)' },
  { id: 'vhs', label: 'Retro VHS Tape', cat: 'Retro & Film', css: 'contrast(1.12) saturate(1.2) sepia(0.12)' },
  { id: 'pixelate', label: '8-Bit Pixel', cat: 'Creative', css: 'contrast(1.15)' },
  { id: 'shake', label: 'Action Shake', cat: 'Creative', css: 'contrast(1.06)' },
  { id: 'vignette', label: 'Dark Vignette', cat: 'Cinema & Color', css: 'contrast(1.08)' },
  { id: 'fade', label: 'Matte Fade', cat: 'Cinema & Color', css: 'contrast(0.92) brightness(1.04)' },
  { id: 'fastcut', label: 'Strobe Cut', cat: 'Creative', css: 'contrast(1.1)' },
  { id: 'slowmo', label: 'Smooth Slow-Mo', cat: 'Creative', css: 'saturate(1.08)' },
  { id: 'teal_orange', label: 'Teal & Orange', cat: 'Cinema & Color', css: 'contrast(1.15) saturate(1.28)' },
  { id: 'anamorphic_flare', label: '2.39 Cinema Scope', cat: 'Cinema & Color', sprite: 'lens_flare', speed: [10, 0], alpha: 0.6, css: 'contrast(1.14)' },
  { id: 'sepia_gold', label: 'Royal Gold Tone', cat: 'Cinema & Color', css: 'sepia(0.55) contrast(1.1) saturate(1.2)' },
  { id: 'crimson_drama', label: 'Crimson Thrill', cat: 'Cinema & Color', css: 'sepia(0.2) hue-rotate(-25deg) saturate(1.4) contrast(1.15)' },
  { id: 'royal_purple', label: 'Royal Violet', cat: 'Cinema & Color', css: 'hue-rotate(255deg) saturate(1.3) contrast(1.1)' },
  { id: 'cyber_magenta', label: 'Cyberpunk Magenta', cat: 'Glitch & Tech', css: 'hue-rotate(290deg) saturate(1.55) contrast(1.18)' },
  { id: 'ice_crystal', label: 'Ice Blue Crisp', cat: 'Cinema & Color', css: 'hue-rotate(180deg) saturate(1.15) brightness(1.05)' },
  { id: 'warm_amber', label: 'Amber Candlelight', cat: 'Cinema & Color', css: 'sepia(0.38) brightness(1.02) saturate(1.3)' },
  { id: 'moody_slate', label: 'Moody UK Drill', cat: 'Cinema & Color', css: 'saturate(0.68) contrast(1.24) brightness(0.9)' },
  { id: 'hdr_pop', label: 'HDR Ultra Sharp', cat: 'Cinema & Color', css: 'contrast(1.22) saturate(1.32)' },
  { id: 'pastel_dream', label: 'Soft Pastel Look', cat: 'Cinema & Color', css: 'brightness(1.12) contrast(0.9) saturate(1.15)' },
  { id: 'rgb_split', label: 'Heavy RGB Split', cat: 'Glitch & Tech', css: 'saturate(1.38) contrast(1.15)' },
  { id: 'scanlines', label: 'TV Scanlines', cat: 'Retro & Film', css: 'contrast(1.15)' },
  { id: 'crt_monitor', label: '90s CRT Screen', cat: 'Retro & Film', css: 'contrast(1.18) saturate(1.15)' },
  { id: 'oil_paint', label: 'Rich Color Paint', cat: 'Creative', css: 'saturate(1.5) contrast(1.15)' },
  { id: 'comic_ink', label: 'Comic Ink Bold', cat: 'Creative', css: 'contrast(1.35) saturate(1.4)' },
  { id: 'sketch_pencil', label: 'Pencil Sketch', cat: 'Creative', css: 'grayscale(1) contrast(1.45) brightness(1.1)' },
  { id: 'thermal_cam', label: 'Thermal Vision', cat: 'Glitch & Tech', css: 'hue-rotate(140deg) saturate(1.9) contrast(1.25)' },
  { id: 'night_vision', label: 'Night Vision', cat: 'Glitch & Tech', css: 'hue-rotate(95deg) contrast(1.3) brightness(1.06)' },
  { id: 'duotone_gold', label: 'Dark & Gold Luxury', cat: 'Cinema & Color', css: 'sepia(0.65) contrast(1.22) saturate(1.35)' },
  { id: 'duotone_neon', label: 'Blue & Pink Neon', cat: 'Cinema & Color', css: 'hue-rotate(230deg) saturate(1.65) contrast(1.18)' },
  { id: 'bloom_soft', label: 'Halation Bloom', cat: 'Cinema & Color', css: 'brightness(1.09) saturate(1.2)' },
  { id: 'halation_35mm', label: 'Kodak 35mm Warm', cat: 'Retro & Film', css: 'sepia(0.18) contrast(1.12) saturate(1.18)' },
  { id: 'film_burn', label: 'Analog Film Burn', cat: 'Retro & Film', sprite: 'golden_embers', speed: [12, 0], alpha: 0.65, css: 'sepia(0.25) contrast(1.12)' },
  { id: 'glass_shatter', label: 'Glass Break Shatter', cat: 'Glitch & Sci-Fi', sprite: 'glass_shatter', speed: [0, 0], alpha: 0.88, css: 'contrast(1.12) brightness(1.04)' },
  { id: 'moon_glow', label: 'Moonlit Night Glow', cat: 'Sunrays & Glow', sprite: 'moon_glow', speed: [3, 0], alpha: 0.85, css: 'brightness(0.95) contrast(1.08) hue-rotate(-8deg)' },
  { id: 'rain_drops_lens', label: 'Rain Drops on Lens', cat: 'Rain & Snow', sprite: 'rain_drops_lens', speed: [0, 14], alpha: 0.78, css: 'contrast(1.05) saturate(0.95)' },
  { id: 'letterbox_235', label: 'Cinema Black Bars', cat: 'Cinema & Color', css: 'contrast(1.1)' },
  { id: 'blur_edges', label: 'Radial Focus Blur', cat: 'Cinema & Color', css: 'contrast(1.05)' },
];

/* -------------------------------- 2. 100+ REAL TRANSITIONS -------------------------------- */
export const STUDIO_TRANSITIONS_CATALOG = [
  // Base 52 native FFmpeg xfade transitions
  'fade', 'fadeblack', 'fadewhite', 'fadefast', 'fadeslow', 'fadegrays', 'dissolve',
  'wipeleft', 'wiperight', 'wipeup', 'wipedown', 'wipetl', 'wipetr', 'wipebl', 'wipebr',
  'slideleft', 'slideright', 'slideup', 'slidedown', 'smoothleft', 'smoothright',
  'smoothup', 'smoothdown', 'circleopen', 'circleclose', 'circlecrop', 'rectcrop',
  'horzopen', 'horzclose', 'vertopen', 'vertclose', 'diagtl', 'diagtr', 'diagbl', 'diagbr',
  'hlslice', 'hrslice', 'vuslice', 'vdslice', 'hlwind', 'hrwind', 'vuwind', 'vdwind',
  'hblur', 'pixelize', 'distance', 'radial', 'squeezeh', 'squeezev', 'zoomin',
  'coverleft', 'coverright', 'coverup', 'coverdown', 'revealleft', 'revealright',
  'revealup', 'revealdown',
  // Extended 48 Pro Curated Transition Presets -> Total 106!
  'whip_left', 'whip_right', 'whip_up', 'whip_down', 'whip_blur_left', 'whip_blur_right',
  'flash_white_snap', 'flash_black_beat', 'flash_gold_divine', 'film_burn_fade',
  'glitch_slice_h', 'glitch_slice_v', 'glitch_pixel_snap', 'dream_slow_dissolve',
  'dream_blur_fade', 'spin_clock_wipe', 'iris_diamond_open', 'iris_diamond_close',
  'curtain_theatre_open', 'curtain_theatre_close', 'shutter_camera_v', 'shutter_camera_h',
  'venetian_blinds_h', 'venetian_blinds_v', 'wind_gust_left', 'wind_gust_right',
  'wind_gust_up', 'wind_gust_down', 'prism_distance', 'ripple_dissolve',
  'thunder_lightning_cut', 'stardust_shimmer_cut', 'petal_sweep_cut', 'fire_glow_cut',
  'kinetic_push_left', 'kinetic_push_right', 'kinetic_drop_down', 'kinetic_rise_up',
  'zoom_punch_snap', 'zoom_smooth_cine', 'squeeze_snap_h', 'squeeze_snap_v',
  'cover_fast_left', 'cover_fast_right', 'reveal_smooth_left', 'reveal_smooth_right',
  'vhs_static_cut', 'retro_grayscale_dip',
];

const TRANSITION_XFADE_ALIAS = {
  whip_left: { base: 'smoothleft', scale: 0.45 },
  whip_right: { base: 'smoothright', scale: 0.45 },
  whip_up: { base: 'smoothup', scale: 0.45 },
  whip_down: { base: 'smoothdown', scale: 0.45 },
  whip_blur_left: { base: 'hblur', scale: 0.5 },
  whip_blur_right: { base: 'hblur', scale: 0.5 },
  flash_white_snap: { base: 'fadewhite', scale: 0.45 },
  flash_black_beat: { base: 'fadeblack', scale: 0.45 },
  flash_gold_divine: { base: 'fadewhite', scale: 0.8 },
  film_burn_fade: { base: 'fadewhite', scale: 1.15 },
  glitch_slice_h: { base: 'hlslice', scale: 0.5 },
  glitch_slice_v: { base: 'vuslice', scale: 0.5 },
  glitch_pixel_snap: { base: 'pixelize', scale: 0.55 },
  dream_slow_dissolve: { base: 'dissolve', scale: 1.45 },
  dream_blur_fade: { base: 'hblur', scale: 1.3 },
  spin_clock_wipe: { base: 'radial', scale: 0.9 },
  iris_diamond_open: { base: 'circleopen', scale: 0.85 },
  iris_diamond_close: { base: 'circleclose', scale: 0.85 },
  curtain_theatre_open: { base: 'horzopen', scale: 1.1 },
  curtain_theatre_close: { base: 'horzclose', scale: 1.1 },
  shutter_camera_v: { base: 'vertclose', scale: 0.4 },
  shutter_camera_h: { base: 'horzclose', scale: 0.4 },
  venetian_blinds_h: { base: 'hrslice', scale: 0.9 },
  venetian_blinds_v: { base: 'vdslice', scale: 0.9 },
  wind_gust_left: { base: 'hlwind', scale: 0.85 },
  wind_gust_right: { base: 'hrwind', scale: 0.85 },
  wind_gust_up: { base: 'vuwind', scale: 0.85 },
  wind_gust_down: { base: 'vdwind', scale: 0.85 },
  prism_distance: { base: 'distance', scale: 1.0 },
  ripple_dissolve: { base: 'dissolve', scale: 1.1 },
  thunder_lightning_cut: { base: 'fadewhite', scale: 0.35 },
  stardust_shimmer_cut: { base: 'dissolve', scale: 0.95 },
  petal_sweep_cut: { base: 'diagtr', scale: 1.0 },
  fire_glow_cut: { base: 'fadeblack', scale: 0.7 },
  kinetic_push_left: { base: 'slideleft', scale: 0.55 },
  kinetic_push_right: { base: 'slideright', scale: 0.55 },
  kinetic_drop_down: { base: 'slidedown', scale: 0.55 },
  kinetic_rise_up: { base: 'slideup', scale: 0.55 },
  zoom_punch_snap: { base: 'zoomin', scale: 0.5 },
  zoom_smooth_cine: { base: 'zoomin', scale: 1.25 },
  squeeze_snap_h: { base: 'squeezeh', scale: 0.55 },
  squeeze_snap_v: { base: 'squeezev', scale: 0.55 },
  cover_fast_left: { base: 'coverleft', scale: 0.5 },
  cover_fast_right: { base: 'coverright', scale: 0.5 },
  reveal_smooth_left: { base: 'revealleft', scale: 1.1 },
  reveal_smooth_right: { base: 'revealright', scale: 1.1 },
  vhs_static_cut: { base: 'pixelize', scale: 0.4 },
  retro_grayscale_dip: { base: 'fadegrays', scale: 1.1 },
};

export function resolveXfadeTransition(name, baseDuration = 0.5) {
  const key = String(name || 'fade').toLowerCase().trim();
  const alias = TRANSITION_XFADE_ALIAS[key];
  if (alias) {
    return {
      xfade: alias.base,
      duration: Math.max(0.18, Math.min(1.4, baseDuration * alias.scale)),
    };
  }
  const valid = STUDIO_TRANSITIONS_CATALOG.includes(key) && !TRANSITION_XFADE_ALIAS[key];
  return {
    xfade: valid ? key : 'fade',
    duration: Math.max(0.2, Math.min(1.2, baseDuration)),
  };
}

/* -------------------------------- 3. 100 REAL MOTION FX -------------------------------- */
// Generates 100 distinct camera motion presets cleanly from parametric archetypes
function buildStudioMotionsCatalog() {
  const items = [
    { id: 'auto_cinematic', label: 'Auto Mix (Smart Alternating)', cat: 'Auto', mode: 'auto', amp: 0.15, speed: 1 },
  ];
  const push = (id, label, cat, mode, amp = 0.16, speed = 1, axis = 'center') => {
    items.push({ id, label, cat, mode, amp, speed, axis });
  };
  // Zooms (18)
  const zoomDefs = [
    ['zoom_in_gentle', 'Slow Push In', 'zoom_in', 0.1, 1],
    ['zoom_in_cine', 'Cinema Push In', 'zoom_in', 0.18, 1],
    ['zoom_in_fast', 'Fast Zoom In', 'zoom_in', 0.28, 1.5],
    ['zoom_in_deep', 'Deep Focus Push', 'zoom_in', 0.35, 1],
    ['zoom_in_crash', 'Crash Punch Zoom', 'zoom_in', 0.42, 2.2],
    ['zoom_out_gentle', 'Slow Pull Out', 'zoom_out', 0.12, 1],
    ['zoom_out_reveal', 'Grand Reveal Out', 'zoom_out', 0.22, 1],
    ['zoom_out_fast', 'Fast Pull Back', 'zoom_out', 0.3, 1.6],
    ['zoom_out_hero', 'Hero Pull Back', 'zoom_out', 0.35, 1.2],
    ['zoom_top_push', 'Push Top Subject', 'zoom_in', 0.2, 1, 'top'],
    ['zoom_bottom_push', 'Push Bottom Ground', 'zoom_in', 0.2, 1, 'bottom'],
    ['zoom_left_push', 'Push Left Corner', 'zoom_in', 0.2, 1, 'left'],
    ['zoom_right_push', 'Push Right Corner', 'zoom_in', 0.2, 1, 'right'],
    ['zoom_face_center', 'Portrait Focus In', 'zoom_in', 0.16, 1, 'upper_center'],
    ['dolly_in_smooth', 'Dolly Track In', 'zoom_in', 0.24, 0.9],
    ['dolly_out_smooth', 'Dolly Track Out', 'zoom_out', 0.24, 0.9],
    ['ease_snap_in', 'Snap Punch In', 'snap_in', 0.28, 1],
    ['ease_snap_out', 'Snap Release Out', 'snap_out', 0.28, 1],
  ];
  zoomDefs.forEach(([id, label, mode, amp, speed, axis = 'center']) => push(id, label, 'Zooms', mode, amp, speed, axis));

  // Pans & Slides (24)
  const panDirs = [
    ['left', 'Pan Left'], ['right', 'Pan Right'], ['up', 'Tilt Up'], ['down', 'Tilt Down'],
    ['diag_tl_br', 'Diagonal Down-Right'], ['diag_tr_bl', 'Diagonal Down-Left'],
    ['diag_bl_tr', 'Diagonal Up-Right'], ['diag_br_tl', 'Diagonal Up-Left'],
  ];
  for (const [dir, title] of panDirs) {
    push(`pan_${dir}_slow`, `${title} (Slow)`, 'Pans & Slides', `pan_${dir}`, 0.14, 0.8, dir);
    push(`pan_${dir}_medium`, `${title} (Smooth)`, 'Pans & Slides', `pan_${dir}`, 0.22, 1.1, dir);
    push(`pan_${dir}_fast`, `${title} (Whip)`, 'Pans & Slides', `pan_${dir}`, 0.32, 1.8, dir);
  }

  // Beat & Music Sync Motions (18)
  const beatMods = [
    ['beat_thump_soft', 'Soft Beat Thump', 0.04, 1],
    ['beat_thump_hard', 'Heavy Beat Thump', 0.09, 1],
    ['beat_drill_808', 'Drill 808 Slam', 0.12, 1],
    ['beat_kick_shake', 'Every-Kick Shake & Bounce', 0.11, 1],
    ['beat_double_bounce', 'Double Time Bounce', 0.07, 2],
    ['beat_half_breath', 'Half-Time Breath', 0.06, 0.5],
    ['beat_bass_jitter', 'Bass Shake Hit', 0.06, 2],
    ['beat_pan_hop_lr', 'Beat Hop Left-Right', 0.08, 1],
    ['beat_pan_hop_ud', 'Beat Hop Up-Down', 0.08, 1],
    ['beat_zoom_pump', 'Club Pump Zoom', 0.1, 1],
    ['beat_heart_pulse', 'Emotional Heartbeat', 0.05, 0.8],
    ['beat_tandav_power', 'Tandav Power Surge', 0.11, 1.2],
    ['beat_bhangra_hop', 'Bhangra Dhol Bounce', 0.09, 1.5],
    ['beat_trap_drop', 'Trap Drop Slam', 0.13, 1],
    ['beat_lofi_sway', 'Lo-Fi Slow Sway', 0.04, 0.4],
    ['beat_edm_strobe', 'EDM Energy Jump', 0.1, 2],
    ['beat_rock_drive', 'Rock Headbang Pulse', 0.08, 1.5],
    ['beat_pop_groove', 'Pop Groove Glide', 0.06, 1],
    ['beat_acoustic_float', 'Acoustic Drift Pulse', 0.045, 0.7],
  ];
  beatMods.forEach(([id, label, amp, speed]) => push(id, label, 'Music & Beat', 'beat', amp, speed));

  // Orbit, Float, Handheld, Swirl & Action (39) -> 1 + 18 + 24 + 18 + 39 = 100 exact motions!
  const organicDefs = [
    ['orbit_cw_gentle', 'Gentle Clockwise Orbit', 'Orbit & Float', 'orbit', 0.12, 0.6],
    ['orbit_cw_wide', 'Wide Clockwise Orbit', 'Orbit & Float', 'orbit', 0.22, 1.0],
    ['orbit_ccw_gentle', 'Counter Orbit Gentle', 'Orbit & Float', 'orbit', 0.12, -0.6],
    ['orbit_ccw_wide', 'Counter Orbit Wide', 'Orbit & Float', 'orbit', 0.22, -1.0],
    ['figure_eight_drift', 'Figure-8 Cinema Glide', 'Orbit & Float', 'fig8', 0.16, 0.8],
    ['figure_eight_fast', 'Figure-8 Dynamic', 'Orbit & Float', 'fig8', 0.22, 1.4],
    ['float_weightless', 'Zero-Gravity Float', 'Orbit & Float', 'float', 0.1, 0.5],
    ['float_dreamy', 'Dreamy Cloud Float', 'Orbit & Float', 'float', 0.15, 0.7],
    ['float_underwater', 'Underwater Buoyancy', 'Orbit & Float', 'float', 0.14, 0.45],
    ['pendulum_slow', 'Slow Pendulum Swing', 'Orbit & Float', 'pendulum', 0.14, 0.6],
    ['pendulum_fast', 'Dynamic Pendulum', 'Orbit & Float', 'pendulum', 0.2, 1.3],
    ['handheld_doc_soft', 'Handheld Documentary', 'Handheld & Shake', 'handheld', 0.08, 0.9],
    ['handheld_street', 'Street Follow Cam', 'Handheld & Shake', 'handheld', 0.12, 1.2],
    ['handheld_action', 'Action Run Cam', 'Handheld & Shake', 'handheld', 0.18, 1.7],
    ['handheld_nervous', 'Tension Handheld', 'Handheld & Shake', 'handheld', 0.14, 2.2],
    ['shake_micro', 'Micro Camera Hum', 'Handheld & Shake', 'shake', 0.05, 1.8],
    ['shake_impact', 'Impact Heavy Shake', 'Handheld & Shake', 'shake', 0.14, 2.8],
    ['shake_thunder', 'Thunder Rumble Cam', 'Handheld & Shake', 'shake', 0.16, 3.2],
    ['shake_car_ride', 'Road Trip Vibration', 'Handheld & Shake', 'shake', 0.09, 2.0],
    ['wave_horizontal', 'Horizontal Ocean Wave', 'Swirl & Wave', 'wave_h', 0.14, 0.9],
    ['wave_vertical', 'Vertical Hover Bob', 'Swirl & Wave', 'wave_v', 0.14, 0.9],
    ['wave_sinusoid', 'Sinusoid Smooth Surf', 'Swirl & Wave', 'fig8', 0.12, 1.1],
    ['breath_meditation', 'Calm Meditation Breath', 'Orbit & Float', 'breath', 0.07, 0.4],
    ['breath_suspense', 'Suspense Creep In', 'Orbit & Float', 'breath', 0.16, 0.85],
    ['breath_romantic', 'Romantic Soft Breath', 'Orbit & Float', 'breath', 0.1, 0.6],
    ['drift_east_climb', 'Sunrise East Drift', 'Pans & Slides', 'pan_diag_bl_tr', 0.18, 0.65],
    ['drift_west_descend', 'Sunset West Glide', 'Pans & Slides', 'pan_diag_tr_bl', 0.18, 0.65],
    ['arc_rise_left', 'Arc Sweep Up-Left', 'Orbit & Float', 'orbit', 0.18, 0.9],
    ['arc_rise_right', 'Arc Sweep Up-Right', 'Orbit & Float', 'orbit', 0.18, -0.9],
    ['kinetic_glitch_hop', 'Glitch Frame Hop', 'Handheld & Shake', 'shake', 0.12, 3.6],
    ['elastic_rebound', 'Elastic Spring Motion', 'Swirl & Wave', 'wave_h', 0.18, 1.6],
    ['vertigo_crawl', 'Hitchcock Slow Creep', 'Zooms', 'zoom_in', 0.26, 0.6],
    ['hero_majestic_rise', 'Majestic Rise & Push', 'Zooms', 'zoom_in', 0.18, 1.0, 'top'],
    ['devotional_darshan', 'Sacred Darshan Slow Push', 'Zooms', 'zoom_in', 0.12, 0.7, 'upper_center'],
    ['comedy_boing_bounce', 'Playful Cartoon Bounce', 'Music & Beat', 'beat', 0.1, 1.8],
    ['scifi_warp_glide', 'Hyperdrive Center Surge', 'Zooms', 'zoom_in', 0.34, 1.5],
    ['horror_creep_tilt', 'Eerie Corridor Creep', 'Swirl & Wave', 'pendulum', 0.1, 0.4],
    ['vlog_selfie_float', 'Vlog Natural Float', 'Handheld & Shake', 'handheld', 0.09, 0.85],
    ['cinema_lock_subtle', 'Tripod Subtle Life', 'Orbit & Float', 'breath', 0.04, 0.35],
  ];
  organicDefs.forEach(([id, label, cat, mode, amp, speed, axis]) => push(id, label, cat, mode, amp, speed, axis || 'center'));
  return items;
}
export const STUDIO_MOTIONS_CATALOG = buildStudioMotionsCatalog();

export function buildMotionZoompanExpr(motionId, sceneIndex, frames, bounceFrames, bounceVisualizerOn) {
  const cfg = STUDIO_MOTIONS_CATALOG.find((m) => m.id === motionId)
    || STUDIO_MOTIONS_CATALOG[0];
  let mode = cfg.mode;
  let amp = cfg.amp || 0.16;
  let speed = cfg.speed || 1;
  let axis = cfg.axis || 'center';

  if (mode === 'auto') {
    const slot = sceneIndex % 4;
    mode = slot === 0 ? 'zoom_in' : slot === 1 ? 'zoom_out' : slot === 2 ? 'pan_right' : 'pan_left';
  }
  const f = Math.max(2, Number(frames) || 120);
  const bf = Math.max(4, Number(bounceFrames) || 12);
  const prog = `on/${f}`;

  let z = `1+${amp.toFixed(3)}*${prog}`;
  let x = 'iw/2-(iw/zoom/2)';
  let y = 'ih/2-(ih/zoom/2)';

  if (axis === 'top') y = '(ih-ih/zoom)*0.15';
  else if (axis === 'bottom') y = '(ih-ih/zoom)*0.85';
  else if (axis === 'upper_center') y = '(ih-ih/zoom)*0.28';
  else if (axis === 'left') x = '(iw-iw/zoom)*0.15';
  else if (axis === 'right') x = '(iw-iw/zoom)*0.85';

  if (mode === 'zoom_out') {
    z = `max(1.0,${(1 + amp).toFixed(3)}-${amp.toFixed(3)}*${prog})`;
  } else if (mode === 'snap_in') {
    z = `1+${amp.toFixed(3)}*pow(min(1,on/${Math.max(4, Math.round(f * 0.25))}),0.5)`;
  } else if (mode === 'snap_out') {
    z = `max(1.0,${(1 + amp).toFixed(3)}-${amp.toFixed(3)}*pow(min(1,on/${Math.max(4, Math.round(f * 0.25))}),0.5))`;
  } else if (mode === 'beat' || bounceVisualizerOn) {
    const step = (bf / Math.max(0.25, Math.abs(speed))).toFixed(2);
    const kickFrames = Math.max(2, Math.min(5, Math.round(Number(step) * 0.25)));
    const isShakeOnly = /kick_shake|drill|jitter|drop|tandav/i.test(String(motionId || ''));
    const kickGate = `lt(mod(on,${step}),${kickFrames})`;
    const kickEnv = `exp(-12*mod(on,${step})/${step})*${kickGate}`;
    // Beat Shake is handled globally in studioVisualizerFilters with real MP3 audio peaks; keep zoompan smoothly zoomed 1.04x-1.12x so zero edges leak!
    const kickAmp = Math.max(amp, 0.08);
    z = isShakeOnly && !bounceVisualizerOn
      ? `1.07+0.035*${kickEnv}`
      : `1.02+${kickAmp.toFixed(3)}*${kickEnv}`;
    if (isShakeOnly && !bounceVisualizerOn) {
      x = `iw/2-(iw/zoom/2)+(iw-iw/zoom)*0.18*sin(on*0.9)*${kickEnv}`;
      y = `ih/2-(ih/zoom/2)+(ih-ih/zoom)*0.14*cos(on*1.1)*${kickEnv}`;
    }
  } else if (mode === 'breath') {
    const period = Math.max(8, Math.round(f / Math.max(0.3, speed)));
    z = `${(1 + amp * 0.5).toFixed(3)}+${(amp * 0.5).toFixed(3)}*sin(2*PI*on/${period})`;
  } else if (mode.startsWith('pan_')) {
    const zBase = (1 + amp).toFixed(3);
    z = zBase;
    if (mode === 'pan_left') x = `(iw-iw/zoom)*(1-min(1,${speed}*${prog}))`;
    else if (mode === 'pan_right') x = `(iw-iw/zoom)*min(1,${speed}*${prog})`;
    else if (mode === 'pan_up') y = `(ih-ih/zoom)*(1-min(1,${speed}*${prog}))`;
    else if (mode === 'pan_down') y = `(ih-ih/zoom)*min(1,${speed}*${prog})`;
    else if (mode === 'pan_diag_tl_br') {
      x = `(iw-iw/zoom)*min(1,${speed}*${prog})`;
      y = `(ih-ih/zoom)*min(1,${speed}*${prog})`;
    } else if (mode === 'pan_diag_tr_bl') {
      x = `(iw-iw/zoom)*(1-min(1,${speed}*${prog}))`;
      y = `(ih-ih/zoom)*min(1,${speed}*${prog})`;
    } else if (mode === 'pan_diag_bl_tr') {
      x = `(iw-iw/zoom)*min(1,${speed}*${prog})`;
      y = `(ih-ih/zoom)*(1-min(1,${speed}*${prog}))`;
    } else if (mode === 'pan_diag_br_tl') {
      x = `(iw-iw/zoom)*(1-min(1,${speed}*${prog}))`;
      y = `(ih-ih/zoom)*(1-min(1,${speed}*${prog}))`;
    }
  } else if (mode === 'orbit' || mode === 'fig8') {
    z = (1 + amp).toFixed(3);
    const freq = (2 * Math.PI * speed).toFixed(3);
    const rx = `cos(${freq}*${prog})`;
    const ry = mode === 'fig8' ? `sin(2*${freq}*${prog})` : `sin(${freq}*${prog})`;
    x = `(iw-iw/zoom)*(0.5+0.42*${rx})`;
    y = `(ih-ih/zoom)*(0.5+0.42*${ry})`;
  } else if (mode === 'float' || mode === 'pendulum' || mode === 'wave_h' || mode === 'wave_v') {
    z = (1 + amp).toFixed(3);
    const freq = (2 * Math.PI * Math.abs(speed)).toFixed(3);
    if (mode === 'wave_h' || mode === 'pendulum') {
      x = `(iw-iw/zoom)*(0.5+0.44*sin(${freq}*${prog}))`;
    }
    if (mode === 'wave_v' || mode === 'float') {
      y = `(ih-ih/zoom)*(0.5+0.42*cos(${freq}*${prog}))`;
    }
    if (mode === 'float') x = `(iw-iw/zoom)*(0.5+0.35*sin(${(Number(freq) * 0.7).toFixed(3)}*${prog}))`;
  } else if (mode === 'handheld' || mode === 'shake') {
    z = (1 + Math.max(0.06, amp)).toFixed(3);
    const fx = (6 * Math.abs(speed)).toFixed(2);
    const fy = (4.5 * Math.abs(speed)).toFixed(2);
    x = `(iw-iw/zoom)*(0.5+0.45*sin(${fx}*${prog})*cos(1.7*${prog}))`;
    y = `(ih-ih/zoom)*(0.5+0.45*cos(${fy}*${prog}))`;
  }

  return { z, x, y, cfg };
}

/**
 * Compute time-based motion expression for video streams (`scale=eval=frame,crop`).
 * Unlike zoompan (which freezes moving MP4 clips), this preserves source frame cadence.
 */
export function buildVideoMotionExpr(motionId, sceneIndex, durationSeconds, bounceFrames, bounceVisualizerOn, width = 1280, height = 720, fps = 30) {
  const cfg = STUDIO_MOTIONS_CATALOG.find((m) => m.id === motionId);
  if (!cfg || cfg.mode === 'auto' && !bounceVisualizerOn) {
    return null;
  }
  let mode = cfg.mode;
  const amp = Math.max(0.04, Math.min(0.32, Number(cfg.amp) || 0.14));
  const speed = Number(cfg.speed) || 1;
  const axis = cfg.axis || 'center';
  const dur = Math.max(0.5, Number(durationSeconds) || 5);
  const bf = Math.max(4, Number(bounceFrames) || 15);
  const beatSec = Math.max(0.2, bf / Math.max(12, fps));
  const prog = `min(1\\,t/${dur.toFixed(3)})`;

  let z = `1+${amp.toFixed(3)}*${prog}`;
  let x = '(iw-ow)/2';
  let y = '(ih-oh)/2';

  if (axis === 'top') y = '(ih-oh)*0.15';
  else if (axis === 'bottom') y = '(ih-oh)*0.85';
  else if (axis === 'upper_center') y = '(ih-oh)*0.28';
  else if (axis === 'left') x = '(iw-ow)*0.15';
  else if (axis === 'right') x = '(iw-ow)*0.85';

  if (mode === 'zoom_out') {
    z = `max(1.0\\,${(1 + amp).toFixed(3)}-${amp.toFixed(3)}*${prog})`;
  } else if (mode === 'snap_in') {
    z = `1+${amp.toFixed(3)}*pow(min(1\\,t/${Math.max(0.25, dur * 0.25).toFixed(3)})\\,0.5)`;
  } else if (mode === 'snap_out') {
    z = `max(1.0\\,${(1 + amp).toFixed(3)}-${amp.toFixed(3)}*pow(min(1\\,t/${Math.max(0.25, dur * 0.25).toFixed(3)})\\,0.5))`;
  } else if (mode === 'beat') {
    const step = (beatSec / Math.max(0.25, Math.abs(speed))).toFixed(3);
    const kickEnv = `lt(mod(t\\,${step})\\,${Math.min(0.2, Number(step) * 0.35).toFixed(3)})*exp(-11*mod(t\\,${step}))`;
    z = `1.03+${Math.max(amp, 0.08).toFixed(3)}*${kickEnv}`;
    if (/kick_shake|drill|jitter|drop|tandav/i.test(String(motionId || ''))) {
      x = `(iw-ow)/2+(iw-ow)*0.18*sin(t*26)*${kickEnv}`;
      y = `(ih-oh)/2+(ih-oh)*0.14*cos(t*31)*${kickEnv}`;
    }
  } else if (mode === 'breath') {
    const period = Math.max(0.6, dur / Math.max(0.3, speed)).toFixed(3);
    z = `${(1 + amp * 0.5).toFixed(3)}+${(amp * 0.5).toFixed(3)}*sin(2*PI*t/${period})`;
  } else if (mode.startsWith('pan_')) {
    z = (1 + amp).toFixed(3);
    if (mode === 'pan_left') x = `(iw-ow)*(1-min(1\\,${speed}*${prog}))`;
    else if (mode === 'pan_right') x = `(iw-ow)*min(1\\,${speed}*${prog})`;
    else if (mode === 'pan_up') y = `(ih-oh)*(1-min(1\\,${speed}*${prog}))`;
    else if (mode === 'pan_down') y = `(ih-oh)*min(1\\,${speed}*${prog})`;
    else if (mode === 'pan_diag_tl_br') {
      x = `(iw-ow)*min(1\\,${speed}*${prog})`;
      y = `(ih-oh)*min(1\\,${speed}*${prog})`;
    } else if (mode === 'pan_diag_tr_bl') {
      x = `(iw-ow)*(1-min(1\\,${speed}*${prog}))`;
      y = `(ih-oh)*min(1\\,${speed}*${prog})`;
    } else if (mode === 'pan_diag_bl_tr') {
      x = `(iw-ow)*min(1\\,${speed}*${prog})`;
      y = `(ih-oh)*(1-min(1\\,${speed}*${prog}))`;
    } else if (mode === 'pan_diag_br_tl') {
      x = `(iw-ow)*(1-min(1\\,${speed}*${prog}))`;
      y = `(ih-oh)*(1-min(1\\,${speed}*${prog}))`;
    }
  } else if (mode === 'orbit' || mode === 'fig8') {
    z = (1 + amp).toFixed(3);
    const freq = (2 * Math.PI * speed / dur).toFixed(4);
    const rx = `cos(${freq}*t)`;
    const ry = mode === 'fig8' ? `sin(2*${freq}*t)` : `sin(${freq}*t)`;
    x = `(iw-ow)*(0.5+0.42*${rx})`;
    y = `(ih-oh)*(0.5+0.42*${ry})`;
  } else if (mode === 'float' || mode === 'pendulum' || mode === 'wave_h' || mode === 'wave_v') {
    z = (1 + amp).toFixed(3);
    const freq = (2 * Math.PI * Math.abs(speed) / dur).toFixed(4);
    if (mode === 'wave_h' || mode === 'pendulum') x = `(iw-ow)*(0.5+0.44*sin(${freq}*t))`;
    if (mode === 'wave_v' || mode === 'float') y = `(ih-oh)*(0.5+0.42*cos(${freq}*t))`;
    if (mode === 'float') x = `(iw-ow)*(0.5+0.35*sin(${(Number(freq) * 0.7).toFixed(4)}*t))`;
  } else if (mode === 'handheld' || mode === 'shake') {
    z = (1 + Math.max(0.06, amp)).toFixed(3);
    const fx = (6 * Math.abs(speed) / dur).toFixed(4);
    const fy = (4.5 * Math.abs(speed) / dur).toFixed(4);
    x = `(iw-ow)*(0.5+0.45*sin(${fx}*t)*cos(1.7*t/${dur.toFixed(2)}))`;
    y = `(ih-oh)*(0.5+0.45*cos(${fy}*t))`;
  }

  return `scale=w='trunc(iw*(${z})/2)*2':h='trunc(ih*(${z})/2)*2':eval=frame:flags=bilinear,crop=w=${width}:h=${height}:x='${x}':y='${y}':exact=1,setsar=1`;
}

/* -------------------------------- 4. 24 3D & COLORFUL TEXT STYLES -------------------------------- */
export const STUDIO_TEXT_STYLES = [
  { id: '3d_gold_royal', label: '👑 3D Royal Gold', color: '#ffd700', shadow: '#7c4d00', border: '#241400', bg: 'none', depth: 5, fontScale: 1.05 },
  { id: '3d_neon_cyan', label: '⚡ 3D Neon Cyan', color: '#64f7ff', shadow: '#0068ff', border: '#001c3d', bg: 'none', depth: 5, fontScale: 1.0 },
  { id: '3d_fire_flame', label: '🔥 3D Fire Flame', color: '#ff6a00', shadow: '#990000', border: '#ffd000', bg: 'none', depth: 5, fontScale: 1.05 },
  { id: '3d_rainbow_pop', label: '🌈 3D Colorful Pop', color: '#ff4fd8', shadow: '#00d9ff', border: '#ffdd00', bg: 'none', depth: 6, fontScale: 1.1 },
  { id: '3d_chrome_drill', label: '🗡️ 3D Chrome Drill', color: '#f3f4f6', shadow: '#1e293b', border: '#94a3b8', bg: 'rgba(0,0,0,0.45)', depth: 6, fontScale: 1.1 },
  { id: '3d_bhakti_saffron', label: '🕉️ 3D Sacred Saffron', color: '#ff9933', shadow: '#5c1a00', border: '#ffe082', bg: 'none', depth: 5, fontScale: 1.05 },
  { id: '3d_pink_velvet', label: '💖 3D Pink Velvet', color: '#ff85c0', shadow: '#9e1068', border: '#ffffff', bg: 'none', depth: 4, fontScale: 1.0 },
  { id: '3d_ice_crystal', label: '❄️ 3D Ice Crystal', color: '#d6f5ff', shadow: '#1d4ed8', border: '#ffffff', bg: 'none', depth: 5, fontScale: 1.0 },
  { id: '3d_comic_yellow', label: '💥 3D Comic Yellow', color: '#ffe600', shadow: '#e11d48', border: '#000000', bg: 'none', depth: 6, fontScale: 1.12 },
  { id: '3d_emerald_lux', label: '💎 3D Emerald Lux', color: '#5eead4', shadow: '#065f46', border: '#022c22', bg: 'none', depth: 5, fontScale: 1.0 },
  { id: '3d_cyber_glitch', label: '👾 3D Cyber Split', color: '#00ffcc', shadow: '#ff0066', border: '#111827', bg: 'none', depth: 6, fontScale: 1.05 },
  { id: '3d_silver_bevel', label: '🪙 3D Silver Bevel', color: '#e2e8f0', shadow: '#334155', border: '#0f172a', bg: 'none', depth: 5, fontScale: 1.0 },
  { id: 'glass_modern', label: '🪟 Glassmorphism Bar', color: '#ffffff', shadow: '#000000', border: '#94a3b8', bg: 'rgba(15,23,42,0.68)', depth: 2, fontScale: 0.92 },
  { id: 'karaoke_glow', label: '🎤 Karaoke Lyric Glow', color: '#fde047', shadow: '#ea580c', border: '#000000', bg: 'rgba(0,0,0,0.52)', depth: 3, fontScale: 0.9 },
  { id: 'cinema_serif_gold', label: '🎬 Cinema Title Gold', color: '#f5d08a', shadow: '#1c1406', border: '#422c04', bg: 'none', depth: 4, fontScale: 1.0 },
  { id: 'devotional_sanskrit', label: '🪷 Temple Divine Banner', color: '#fff3cd', shadow: '#7f1d1d', border: '#d97706', bg: 'rgba(69,10,10,0.6)', depth: 4, fontScale: 0.98 },
  { id: 'street_graffiti', label: '🎤 Street Hip-Hop Bold', color: '#a3e635', shadow: '#7e22ce', border: '#09090b', bg: 'none', depth: 6, fontScale: 1.12 },
  { id: 'retro_80s_synth', label: '📼 Retro 80s Sunset', color: '#fb7185', shadow: '#4c1d95', border: '#fde047', bg: 'none', depth: 5, fontScale: 1.06 },
  { id: 'subtitle_box', label: '💬 Clean Subtitle Box', color: '#ffffff', shadow: '#000000', border: '#000000', bg: 'rgba(0,0,0,0.72)', depth: 1, fontScale: 0.82 },
  { id: 'minimal_editorial', label: '✨ Minimal Clean White', color: '#f8fafc', shadow: '#0f172a', border: '#1e293b', bg: 'none', depth: 2, fontScale: 0.9 },
  { id: 'breaking_lower_third', label: '📺 News Lower Third', color: '#ffffff', shadow: '#000000', border: '#dc2626', bg: 'rgba(220,38,38,0.88)', depth: 2, fontScale: 0.85 },
  { id: 'floating_halo', label: '🌟 Halo Angelic Glow', color: '#fef9c3', shadow: '#f59e0b', border: '#78350f', bg: 'none', depth: 4, fontScale: 0.96 },
  { id: 'bold_white_stroke', label: '⬜ Bold Black Outline', color: '#ffffff', shadow: '#000000', border: '#000000', bg: 'none', depth: 5, fontScale: 1.08 },
  { id: 'rose_gold_elegant', label: '🌸 Rose Gold Aesthetic', color: '#fbcfe8', shadow: '#831843', border: '#be185d', bg: 'none', depth: 4, fontScale: 0.98 },
];

/* -------------------------------- 5. UNLIMITED FREE AUDIO FX (32+) -------------------------------- */
export const STUDIO_AUDIO_FX_CATALOG = [
  { id: 'compress', label: 'Punch Compress', chain: 'acompressor=threshold=-18dB:ratio=3:attack=10:release=120' },
  { id: 'denoise', label: 'AI Clean Denoise', chain: 'afftdn' },
  { id: 'crystalizer', label: 'HD Crystalizer', chain: 'crystalizer=2' },
  { id: 'echo', label: 'Studio Echo', chain: 'aecho=0.8:0.88:60:0.3' },
  { id: 'reverb', label: 'Room Reverb', chain: 'aecho=0.8:0.85:45|90:0.35|0.2' },
  { id: 'cathedral_hall', label: 'Cathedral / Temple Hall', chain: 'aecho=0.8:0.9:120|220|340:0.45|0.3|0.18' },
  { id: 'stadium_live', label: 'Live Stadium Concert', chain: 'aecho=0.85:0.88:160|320:0.4|0.22,volume=1.08' },
  { id: '8d_surround', label: '🎧 8D Surround Orbit', chain: 'apulsator=hz=0.14' },
  { id: 'bass_boost', label: 'Deep Bass Boost', chain: 'bass=g=7:f=90:w=0.6' },
  { id: 'sub_bass_808', label: '🔥 Drill 808 Sub-Bass', chain: 'bass=g=10:f=65:w=0.5,acompressor=threshold=-16dB:ratio=4' },
  { id: 'treble_sparkle', label: 'Treble Air Sparkle', chain: 'treble=g=5:f=6500:w=0.6' },
  { id: 'vocal_presence', label: 'Vocal Presence Pop', chain: 'equalizer=f=2800:t=q:w=1.2:g=5,highpass=f=85' },
  { id: 'lofi_vinyl', label: 'Lo-Fi Warm Vinyl', chain: 'highpass=f=220,lowpass=f=3800,acompressor=threshold=-20dB:ratio=2.5' },
  { id: 'phone_radio', label: 'Vintage Phone / Radio', chain: 'highpass=f=450,lowpass=f=3000' },
  { id: 'underwater_muffle', label: 'Underwater Dream', chain: 'lowpass=f=520,aecho=0.7:0.85:50:0.25' },
  { id: 'warm_tape', label: 'Analog Warm Tape', chain: 'lowpass=f=11000,bass=g=3:f=110' },
  { id: 'nightcore_up', label: '⚡ Nightcore Fast (+12%)', chain: 'asetrate=44100*1.12,aresample=44100,atempo=1.0' },
  { id: 'slowed_reverb', label: '🌙 Slowed + Reverb (-14%)', chain: 'asetrate=44100*0.86,aresample=44100,aecho=0.8:0.9:85|170:0.38|0.22' },
  { id: 'deep_cinematic', label: 'Deep Epic Voice', chain: 'asetrate=44100*0.88,aresample=44100,bass=g=4:f=120' },
  { id: 'stereo_wide', label: 'Ultra Stereo Wide', chain: 'extrastereo=m=1.9' },
  { id: 'mono_club', label: 'Centered Mono Club', chain: 'pan=mono|c0=0.5*c0+0.5*c1' },
  { id: 'crusher', label: '8-Bit Retro Crush', chain: 'acrusher=0.5:8:0.6' },
  { id: 'tremolo_pulse', label: 'Pulse Tremolo', chain: 'tremolo=f=4.5:d=0.45' },
  { id: 'vibrato_dream', label: 'Dreamy Vibrato', chain: 'vibrato=f=5:d=0.3' },
  { id: 'chorus_rich', label: 'Rich Chorus Harmonies', chain: 'chorus=0.5:0.9:50|60:0.4|0.32:0.25|0.4:2|2.3' },
  { id: 'flanger_space', label: 'Sci-Fi Flanger', chain: 'flanger=delay=4:depth=3:regen=20:width=70' },
  { id: 'phaser_synth', label: 'Synthwave Phaser', chain: 'aphaser=in_gain=0.6:out_gain=0.8:delay=3:decay=0.4:speed=0.6' },
  { id: 'podcast_clean', label: 'Crisp Podcast Master', chain: 'highpass=f=80,afftdn,acompressor=threshold=-18dB:ratio=3.5' },
  { id: 'soft_fade_io', label: 'Smooth Audio Fade', chain: 'afade=t=in:st=0:d=1.2' },
  { id: 'club_limiter', label: 'Max Loudness Master', chain: 'alimiter=limit=0.95' },
  { id: 'sufi_temple_bell', label: 'Ruhani Sufi Space', chain: 'treble=g=3:f=4000,aecho=0.82:0.9:90|180:0.35|0.2' },
  { id: 'karaoke_dip', label: 'Vocal Soft (Music Up)', chain: 'stereotools=mlev=0.55' },
];

export function buildExtendedAudioFxChain(fxList = []) {
  const active = new Set((Array.isArray(fxList) ? fxList : []).map((x) => String(x || '').toLowerCase().trim()));
  if (!active.size) return '';
  const chains = [];
  for (const item of STUDIO_AUDIO_FX_CATALOG) {
    if (active.has(item.id)) chains.push(item.chain);
  }
  return chains.length ? `${chains.join(',')},` : '';
}

/* -------------------------------- 6. PURE-NODE PNG PARTICLE OVERLAY GENERATOR -------------------------------- */
// Generates crisp RGBA PNG sprite sheets once per effect size & caches them under WORKSPACE/.fx-cache
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function encodeRgbaPng(width, height, rgba) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crcInput = Buffer.concat([t, data]);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(crcInput), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function seededRand(seed) {
  let s = seed >>> 0 || 1337;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function blendPixel(rgba, w, h, x, y, r, g, b, a) {
  // Tile seamlessly with modulo wrapping so scrolling overlays have zero seams!
  const px = ((Math.round(x) % w) + w) % w;
  const py = ((Math.round(y) % h) + h) % h;
  const idx = (py * w + px) * 4;
  const alpha = Math.max(0, Math.min(255, Math.round(a * 255)));
  if (alpha > rgba[idx + 3]) {
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = alpha;
  } else if (alpha > 8) {
    rgba[idx + 3] = Math.min(255, rgba[idx + 3] + Math.round(alpha * 0.45));
  }
}

function drawSoftDisc(rgba, w, h, cx, cy, rad, r, g, b, maxA) {
  const ir = Math.ceil(rad);
  for (let dy = -ir; dy <= ir; dy += 1) {
    for (let dx = -ir; dx <= ir; dx += 1) {
      const dist = Math.hypot(dx, dy);
      if (dist > rad) continue;
      const falloff = Math.pow(1 - dist / rad, 1.8);
      blendPixel(rgba, w, h, cx + dx, cy + dy, r, g, b, maxA * falloff);
    }
  }
}

function drawPetal(rgba, w, h, cx, cy, rx, ry, angle, r, g, b, maxA) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const bound = Math.ceil(Math.max(rx, ry) + 2);
  for (let dy = -bound; dy <= bound; dy += 1) {
    for (let dx = -bound; dx <= bound; dx += 1) {
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      const d = u * u + v * v;
      if (d <= 1) {
        const edge = 1 - Math.pow(d, 1.5);
        blendPixel(rgba, w, h, cx + dx, cy + dy, r, g, b, maxA * edge);
      }
    }
  }
}

function drawStarSpark(rgba, w, h, cx, cy, arm, r, g, b, maxA) {
  drawSoftDisc(rgba, w, h, cx, cy, Math.max(2, arm * 0.45), r, g, b, maxA);
  for (let d = -arm; d <= arm; d += 1) {
    const fade = 1 - Math.abs(d) / (arm + 1);
    blendPixel(rgba, w, h, cx + d, cy, r, g, b, maxA * fade);
    blendPixel(rgba, w, h, cx, cy + d, r, g, b, maxA * fade);
  }
}

function drawLineSegment(rgba, w, h, x0, y0, x1, y1, thickness, r, g, b, alpha) {
  const steps = Math.max(4, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    drawSoftDisc(rgba, w, h, x, y, thickness, r, g, b, alpha * (0.45 + 0.55 * (1 - Math.abs(t - 0.5) * 2)));
  }
}

function synthesizeSpriteBuffer(spriteName, w = 640, h = 360) {
  const rgba = Buffer.alloc(w * h * 4);
  const hash = [...String(spriteName)].reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) >>> 0, 7919);
  const rand = seededRand(hash);

  if (spriteName === 'glass_shatter') {
    const ox = w * 0.52;
    const oy = h * 0.48;
    const rays = 18;
    for (let i = 0; i < rays; i += 1) {
      const ang = (i / rays) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      let px = ox;
      let py = oy;
      const segs = 4 + Math.floor(rand() * 3);
      for (let s = 1; s <= segs; s += 1) {
        const dist = (s / segs) * Math.min(w, h) * (0.45 + rand() * 0.22);
        const nx = ox + Math.cos(ang + (rand() - 0.5) * 0.16) * dist;
        const ny = oy + Math.sin(ang + (rand() - 0.5) * 0.16) * dist;
        drawLineSegment(rgba, w, h, px, py, nx, ny, 1.35, 225, 245, 255, 0.85);
        if (s > 1 && rand() > 0.35) {
          drawLineSegment(rgba, w, h, nx, ny, nx + Math.cos(ang + 1.1) * 34, ny + Math.sin(ang + 1.1) * 34, 1.0, 200, 232, 255, 0.62);
        }
        px = nx; py = ny;
      }
    }
    for (let i = 0; i < 42; i += 1) {
      drawPetal(rgba, w, h, ox + (rand() - 0.5) * w * 0.85, oy + (rand() - 0.5) * h * 0.85, 5 + rand() * 11, 2 + rand() * 5, rand() * Math.PI * 2, 220, 244, 255, 0.42 + rand() * 0.38);
    }
  } else if (spriteName === 'moon_glow') {
    const mx = w * 0.78;
    const my = h * 0.22;
    drawSoftDisc(rgba, w, h, mx, my, Math.min(w, h) * 0.22, 185, 210, 255, 0.24);
    drawSoftDisc(rgba, w, h, mx, my, Math.min(w, h) * 0.11, 242, 247, 255, 0.78);
    drawSoftDisc(rgba, w, h, mx - 8, my - 5, Math.min(w, h) * 0.025, 195, 206, 224, 0.28);
    drawSoftDisc(rgba, w, h, mx + 10, my + 8, Math.min(w, h) * 0.018, 190, 200, 218, 0.24);
    for (let i = 0; i < 65; i += 1) {
      drawStarSpark(rgba, w, h, rand() * w, rand() * (h * 0.65), 2 + Math.floor(rand() * 5), 235, 245, 255, 0.45 + rand() * 0.5);
    }
  } else if (spriteName === 'rain_drops_lens') {
    for (let i = 0; i < 75; i += 1) {
      const rx = rand() * w;
      const ry = rand() * h;
      const rad = 3 + rand() * 8;
      drawSoftDisc(rgba, w, h, rx, ry, rad, 215, 238, 255, 0.28 + rand() * 0.32);
      drawSoftDisc(rgba, w, h, rx - rad * 0.25, ry - rad * 0.25, Math.max(1.2, rad * 0.35), 255, 255, 255, 0.55);
    }
  } else if (spriteName.includes('petal') || spriteName === 'sakura_bloom' || spriteName === 'autumn_leaves') {
    const palettes = {
      flower_petals: [[255, 110, 175], [255, 175, 210], [255, 220, 120], [244, 114, 182]],
      rose_petals: [[225, 29, 72], [244, 63, 94], [190, 18, 60], [251, 113, 133]],
      marigold_petals: [[255, 153, 0], [255, 204, 0], [249, 115, 22], [234, 88, 12]],
      temple_petals: [[255, 145, 0], [255, 70, 110], [255, 215, 64]],
      sakura_bloom: [[255, 188, 215], [255, 214, 232], [255, 240, 246]],
      autumn_leaves: [[217, 119, 6], [180, 83, 9], [234, 88, 12], [220, 38, 38]],
    };
    const pal = palettes[spriteName] || palettes.flower_petals;
    for (let i = 0; i < 95; i += 1) {
      const [r, g, b] = pal[i % pal.length];
      drawPetal(rgba, w, h, rand() * w, rand() * h, 4 + rand() * 7, 2.5 + rand() * 4.5, rand() * Math.PI * 2, r, g, b, 0.55 + rand() * 0.38);
    }
  } else if (spriteName.includes('rain') || spriteName === 'drizzle_mist') {
    const count = spriteName === 'drizzle_mist' ? 110 : 210;
    const len = spriteName === 'drizzle_mist' ? 18 : 34;
    for (let i = 0; i < count; i += 1) {
      const x = rand() * w;
      const y = rand() * h;
      drawLineSegment(rgba, w, h, x, y, x - 6, y + len, 1.3, 210, 235, 255, 0.35 + rand() * 0.45);
    }
  } else if (spriteName.includes('snow') || spriteName === 'blizzard_snow') {
    const count = spriteName === 'soft_snow' ? 85 : spriteName === 'blizzard_snow' ? 240 : 150;
    for (let i = 0; i < count; i += 1) {
      const rad = 1.5 + rand() * (spriteName === 'blizzard_snow' ? 4.8 : 3.8);
      drawSoftDisc(rgba, w, h, rand() * w, rand() * h, rad, 245, 250, 255, 0.45 + rand() * 0.5);
    }
  } else if (spriteName.includes('cloud') || spriteName.includes('smoke') || spriteName.includes('fog')) {
    const dark = spriteName.includes('storm');
    const c = dark ? [62, 70, 88] : [235, 242, 255];
    const puffs = spriteName.includes('fog') ? 50 : 42;
    for (let i = 0; i < puffs; i += 1) {
      const cx = rand() * w;
      const cy = spriteName.includes('cloud') ? rand() * (h * 0.48) : (h * 0.35 + rand() * h * 0.65);
      drawSoftDisc(rgba, w, h, cx, cy, 24 + rand() * 46, c[0], c[1], c[2], 0.16 + rand() * 0.22);
    }
  } else if (spriteName.includes('sun') || spriteName.includes('ray') || spriteName.includes('halo') || spriteName === 'lens_flare' || spriteName === 'prism_rainbow') {
    const isRainbow = spriteName === 'prism_rainbow';
    const rays = 14;
    for (let i = 0; i < rays; i += 1) {
      const x0 = w * (0.1 + 0.8 * (i / rays));
      const col = isRainbow
        ? [[255, 90, 90], [255, 200, 70], [90, 240, 140], [80, 190, 255], [210, 100, 255]][i % 5]
        : [255, 224, 150];
      drawLineSegment(rgba, w, h, w * 0.18, 0, x0, h, 16, col[0], col[1], col[2], 0.2);
    }
    if (spriteName === 'halo_light' || spriteName === 'lens_flare') {
      drawSoftDisc(rgba, w, h, w * 0.24, h * 0.22, 62, 255, 232, 168, 0.38);
      drawSoftDisc(rgba, w, h, w * 0.52, h * 0.48, 28, 180, 235, 255, 0.22);
    }
  } else if (spriteName === 'lightning_thunder' || spriteName === 'electric_arcs') {
    const col = spriteName === 'electric_arcs' ? [120, 225, 255] : [235, 245, 255];
    for (let b = 0; b < 4; b += 1) {
      let x = w * (0.18 + rand() * 0.65);
      let y = 0;
      for (let s = 0; s < 10; s += 1) {
        const nx = x + (rand() - 0.5) * 42;
        const ny = y + h * 0.08;
        drawLineSegment(rgba, w, h, x, y, nx, ny, 2.2, col[0], col[1], col[2], 0.85);
        x = nx; y = ny;
      }
    }
  } else if (spriteName.includes('water') || spriteName.includes('ocean') || spriteName === 'underwater_caustics') {
    for (let i = 0; i < 45; i += 1) {
      const cx = rand() * w;
      const cy = rand() * h;
      drawPetal(rgba, w, h, cx, cy, 18 + rand() * 24, 3 + rand() * 4, (rand() - 0.5) * 0.2, 150, 235, 255, 0.22 + rand() * 0.18);
    }
  } else if (spriteName === 'aurora_glow') {
    const cols = [[60, 255, 180], [80, 200, 255], [170, 90, 255]];
    for (let i = 0; i < 36; i += 1) {
      const [r, g, b] = cols[i % cols.length];
      drawPetal(rgba, w, h, rand() * w, h * (0.1 + rand() * 0.38), 16 + rand() * 24, 48 + rand() * 48, 0.2, r, g, b, 0.22);
    }
  } else {
    // Dust, Stardust, Gold Dust, Stars, Fireflies, Fire Flames, Confetti, Glitter, Orbs
    const colorMap = {
      stardust: [[255, 255, 255], [186, 230, 253], [253, 224, 71]],
      gold_dust: [[255, 215, 0], [255, 180, 50], [255, 240, 170]],
      holy_incense: [[255, 196, 61], [255, 130, 30], [255, 238, 170]],
      golden_embers: [[255, 120, 20], [255, 200, 50], [255, 65, 10]],
      fire_flames: [[255, 90, 15], [255, 180, 20], [239, 68, 68]],
      fireflies: [[190, 255, 100], [255, 235, 110]],
      neon_sparks: [[0, 245, 255], [255, 0, 170], [180, 90, 255]],
      confetti_pop: [[244, 63, 94], [59, 130, 246], [234, 179, 8], [34, 197, 94], [168, 85, 247]],
      cosmic_dust: [[192, 132, 252], [56, 189, 248], [244, 114, 182]],
      ash_drift: [[180, 180, 190], [120, 120, 130]],
      sandstorm_dust: [[230, 185, 120], [210, 155, 85]],
    };
    const pal = colorMap[spriteName] || [[255, 255, 255], [220, 240, 255], [255, 225, 150]];
    const isStar = spriteName.includes('star') || spriteName.includes('sparkle') || spriteName.includes('glitter');
    const isOrb = spriteName.includes('orb') || spriteName === 'bubble_float' || spriteName === 'fairy_dust';
    const count = isOrb ? 48 : 165;
    for (let i = 0; i < count; i += 1) {
      const [r, g, b] = pal[i % pal.length];
      const cx = rand() * w;
      const cy = spriteName === 'fire_flames' ? h * (0.55 + rand() * 0.45) : rand() * h;
      if (isStar) {
        drawStarSpark(rgba, w, h, cx, cy, 3 + Math.floor(rand() * 7), r, g, b, 0.55 + rand() * 0.45);
      } else if (isOrb) {
        drawSoftDisc(rgba, w, h, cx, cy, 5 + rand() * 14, r, g, b, 0.24 + rand() * 0.34);
      } else {
        drawSoftDisc(rgba, w, h, cx, cy, 1.5 + rand() * 3.8, r, g, b, 0.5 + rand() * 0.45);
      }
    }
  }
  return encodeRgbaPng(w, h, rgba);
}

export async function ensureFxSpriteAsset(workspaceDir, spriteName, width = 1280, height = 720) {
  const safeName = String(spriteName || 'stardust').replace(/[^a-z0-9_-]+/gi, '_');
  const cacheDir = path.join(workspaceDir, '.fx-cache');
  await mkdir(cacheDir, { recursive: true });
  // Sprite renders at 640x360 (or 360x640 vertical) & scales cleanly -> 4x faster generation & tiny footprint
  const portrait = height > width;
  const sw = portrait ? 360 : 640;
  const sh = portrait ? 640 : 360;
  const filePath = path.join(cacheDir, `${safeName}_${sw}x${sh}.png`);
  try {
    const info = await stat(filePath);
    if (info.size > 512) return filePath;
  } catch { /* generate fresh */ }
  const png = synthesizeSpriteBuffer(safeName, sw, sh);
  await writeFile(filePath, png);
  return filePath;
}

export function buildExtendedFxFilters(job, sceneIndex, startLabel, extraSpriteInputs = []) {
  const filters = [];
  let current = startLabel;
  let seq = 0;
  const apply = (chain) => {
    const label = `s${sceneIndex}x${seq += 1}`;
    filters.push(`[${current}]${chain}[${label}]`);
    current = label;
  };
  const fx = new Set((Array.isArray(job.fx) ? job.fx : []).map((x) => String(x).toLowerCase()));

  // Extended Color Grades & Cinematography FX
  if (fx.has('teal_orange')) apply('colorbalance=rs=-0.06:gs=-0.01:bs=0.09:rh=0.1:gh=0.02:bh=-0.08,huesaturation=saturation=0.22');
  if (fx.has('sepia_gold') || fx.has('duotone_gold')) apply('colorbalance=rs=0.14:gs=0.07:bs=-0.16,vignette=PI/4.2');
  if (fx.has('crimson_drama')) apply('colorbalance=rs=0.18:gs=-0.08:bs=-0.08,vignette=PI/4');
  if (fx.has('royal_purple') || fx.has('duotone_neon')) apply('colorbalance=rs=0.08:gs=-0.1:bs=0.18,huesaturation=saturation=0.28');
  if (fx.has('cyber_magenta')) apply('huesaturation=saturation=0.4:hue=15,chromashift=cbh=6:crh=-6');
  if (fx.has('ice_crystal')) apply('colorbalance=rs=-0.12:gs=0.02:bs=0.16,unsharp=5:5:0.6');
  if (fx.has('warm_amber') || fx.has('bonfire_glow')) apply('colorbalance=rs=0.14:gs=0.05:bs=-0.12');
  if (fx.has('moody_slate')) apply('huesaturation=saturation=-0.35,colorlevels=romin=0.05:gomax=0.92,vignette=PI/4');
  if (fx.has('hdr_pop')) apply('unsharp=5:5:0.85,huesaturation=saturation=0.28');
  if (fx.has('pastel_dream')) apply('huesaturation=saturation=0.12:intensity=0.08,colorlevels=romin=0.04:bomin=0.06');
  if (fx.has('rgb_split')) apply('chromashift=cbh=10:crh=-10:cbv=3:crv=-3');
  if (fx.has('scanlines') || fx.has('crt_monitor')) apply('drawbox=x=0:y=0:w=iw:h=2:color=black@0.28:t=fill:enable=\'not(mod(n\\,2))\'');
  if (fx.has('thermal_cam')) apply('negate,huesaturation=saturation=0.55');
  if (fx.has('night_vision')) apply('huesaturation=saturation=-0.6,colorbalance=rs=-0.18:gs=0.22:bs=-0.18,noise=alls=6:allf=t+u');
  if (fx.has('halation_35mm') || fx.has('bloom_soft')) apply('colorbalance=rs=0.06:gs=0.02:bs=-0.04,unsharp=3:3:-0.3');
  if (fx.has('comic_ink')) apply('unsharp=5:5:1.1,huesaturation=saturation=0.32');
  if (fx.has('sketch_pencil')) apply('huesaturation=saturation=-1,edgedetect=low=0.08:high=0.25,negate');
  if (fx.has('letterbox_235')) {
    apply('drawbox=x=0:y=0:w=iw:h=\'ih*0.105\':color=black:t=fill');
    apply('drawbox=x=0:y=\'ih*0.895\':w=iw:h=\'ih*0.105\':color=black:t=fill');
  }
  if (fx.has('lightning_thunder') || fx.has('thunder_flash')) {
    apply(`drawbox=x=0:y=0:w=iw:h=ih:color=white@0.42:t=fill:enable='gt(mod(t+${sceneIndex},3.6),3.45)'`);
  }

  return { filters, current, seq };
}

/* -------------------------------- 7. 3D COLORFUL TEXT FFmpeg DRAWTEXT -------------------------------- */
export async function resolveWindowsFontPath() {
  const candidates = [
    'C:/Windows/Fonts/arialbd.ttf',
    'C:/Windows/Fonts/segoeuib.ttf',
    'C:/Windows/Fonts/impact.ttf',
    'C:/Windows/Fonts/arial.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  ];
  for (const p of candidates) {
    try { await access(p); return p; } catch { /* next */ }
  }
  return '';
}

function escapeDrawtext(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/[\r\n]+/g, ' ');
}

export function build3DTextOverlayFilters(overlays = [], startLabel, width, height, fontPath = '') {
  const list = (Array.isArray(overlays) ? overlays : []).filter((o) => o && String(o.text || '').trim());
  if (!list.length) return { filters: [], current: startLabel };
  const filters = [];
  let current = startLabel;
  let seq = 0;
  const escapedFont = fontPath ? escapeDrawtext(fontPath) : '';
  const fontArg = escapedFont ? `fontfile='${escapedFont}':` : '';

  list.slice(0, 12).forEach((item) => {
    const preset = STUDIO_TEXT_STYLES.find((s) => s.id === item.style) || STUDIO_TEXT_STYLES[0];
    const cleanText = escapeDrawtext(String(item.text).trim().slice(0, 90));
    const start = Math.max(0, Number(item.start) || 0);
    const dur = Math.max(0.4, Number(item.duration) || 4);
    const end = start + dur;
    const size = Math.max(18, Math.round((Math.min(width, height) * 0.068) * (preset.fontScale || 1) * (Number(item.scale) || 1)));
    const depth = Math.min(6, Math.max(1, Number(preset.depth) || 4));
    const pos = String(item.position || 'center').toLowerCase();
    const xExpr = pos === 'corner-badge' ? 'w*0.05' : '(w-text_w)/2';
    const yExpr = pos === 'top' ? 'h*0.10'
      : pos === 'bottom' ? 'h*0.80'
        : pos === 'lower-third' ? 'h*0.74'
          : pos === 'corner-badge' ? 'h*0.07'
            : '(h-text_h)/2';
    const enable = `between(t\\,${start.toFixed(2)}\\,${end.toFixed(2)})`;

    // 3D Extrusion Layers (shifted back & down for rich 3D depth)
    for (let layer = depth; layer >= 1; layer -= 1) {
      const lbl = `txt3d_${seq += 1}`;
      const col = layer === 1 && preset.border !== 'none' ? preset.border : preset.shadow;
      filters.push(
        `[${current}]drawtext=${fontArg}text='${cleanText}':fontsize=${size}:`
        + `fontcolor=${col}@0.88:x=${xExpr}+${layer * 2}:y=${yExpr}+${layer * 2}:enable='${enable}'[${lbl}]`,
      );
      current = lbl;
    }
    // Crisp Foreground Colorful Text (+ optional box background)
    const fgLabel = `txtfg_${seq += 1}`;
    const boxPart = preset.bg && preset.bg !== 'none'
      ? `:box=1:boxcolor=${preset.bg.startsWith('rgba') ? 'black@0.65' : preset.bg}:boxborderw=14`
      : '';
    filters.push(
      `[${current}]drawtext=${fontArg}text='${cleanText}':fontsize=${size}:`
      + `fontcolor=${preset.color}:borderw=2:bordercolor=${preset.border === 'none' ? 'black' : preset.border}`
      + `${boxPart}:x=${xExpr}:y=${yExpr}:enable='${enable}'[${fgLabel}]`,
    );
    current = fgLabel;
  });

  return { filters, current };
}

/* -------------------------------- 8. SAFE AI FREE WEB ASSET SEARCH & FAST DOWNLOAD -------------------------------- */
const SAFE_DOWNLOAD_HOSTS = new Set([
  'upload.wikimedia.org',
  'commons.wikimedia.org',
  'api.openverse.org',
  'archive.org',
  'images.unsplash.com',
  'images.pexels.com',
  'cdn.pixabay.com',
]);

function isAllowedDownloadHost(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const h = parsed.hostname.toLowerCase();
    if (SAFE_DOWNLOAD_HOSTS.has(h) || h.endsWith('.archive.org') || h.endsWith('.wikimedia.org')) return true;
    return false;
  } catch {
    return false;
  }
}

export async function searchFreeWebAssets(query = '', kind = 'all') {
  const q = String(query || '').trim();
  if (!q) return { ok: true, results: [] };
  const results = [];
  const tasks = [];

  // 1. Openverse CC0 Images & Audio (free, zero key required)
  if (kind === 'all' || kind === 'image' || kind === 'overlay') {
    tasks.push((async () => {
      try {
        const res = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=8&mature=false`, {
          headers: { 'user-agent': 'NovaStudio/1.0' },
          signal: AbortSignal.timeout(5500),
        });
        if (!res.ok) return;
        const data = await res.json();
        for (const item of data.results || []) {
          if (!item?.url || !/^https?:\/\//i.test(item.url)) continue;
          results.push({
            id: `ov_img_${item.id || results.length}`,
            kind: 'image',
            title: String(item.title || q).slice(0, 60),
            previewUrl: item.thumbnail || item.url,
            downloadUrl: item.url,
            source: 'Openverse CC0',
            ext: path.extname(new URL(item.url).pathname) || '.jpg',
          });
        }
      } catch { /* ignore timeout */ }
    })());
  }

  // 2. Wikimedia Commons Free Images, Sounds, & Overlays (zero key)
  tasks.push((async () => {
    try {
      const api = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=360&format=json`;
      const res = await fetch(api, {
        headers: { 'user-agent': 'NovaStudio/1.0 (https://github.com/nova-ind/nova-ai)' },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return;
      const data = await res.json();
      const pages = Object.values(data?.query?.pages || {});
      for (const page of pages) {
        const info = page.imageinfo?.[0];
        if (!info?.url) continue;
        const mime = String(info.mime || '');
        const itemKind = mime.startsWith('audio/') ? 'audio'
          : mime.startsWith('video/') ? 'video'
            : mime.startsWith('image/') ? 'image' : '';
        if (!itemKind) continue;
        if (kind !== 'all' && kind !== 'overlay' && kind !== itemKind) continue;
        results.push({
          id: `wm_${page.pageid}`,
          kind: itemKind,
          title: String(page.title || q).replace(/^File:/i, '').replace(/\.[^.]+$/, '').slice(0, 60),
          previewUrl: info.thumburl || info.url,
          downloadUrl: info.url,
          source: 'Wikimedia Commons',
          ext: path.extname(new URL(info.url).pathname) || (itemKind === 'audio' ? '.ogg' : itemKind === 'video' ? '.webm' : '.jpg'),
        });
      }
    } catch { /* ignore timeout */ }
  })());

  // 3. Internet Archive Public Audio/Video Search (for sound FX, rain, thunder, nature loops)
  if (kind === 'all' || kind === 'audio' || kind === 'video') {
    tasks.push((async () => {
      try {
        const mediaFilter = kind === 'audio' ? 'mediatype:audio' : kind === 'video' ? 'mediatype:movies' : '(mediatype:audio OR mediatype:movies)';
        const api = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(`${q} AND ${mediaFilter}`)}&fl[]=identifier,title,mediatype&rows=5&output=json`;
        const res = await fetch(api, { signal: AbortSignal.timeout(5500) });
        if (!res.ok) return;
        const data = await res.json();
        for (const doc of data?.response?.docs || []) {
          if (!doc?.identifier) continue;
          const isAudio = doc.mediatype === 'audio';
          // Resolve first playable mp3/mp4 from metadata quickly
          const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}/files`, { signal: AbortSignal.timeout(3500) }).catch(() => null);
          const meta = metaRes?.ok ? await metaRes.json().catch(() => null) : null;
          const fileEntry = (meta?.result || []).find((f) => isAudio ? /\.(mp3|wav|ogg)$/i.test(f.name) : /\.(mp4|webm)$/i.test(f.name));
          if (!fileEntry?.name) continue;
          results.push({
            id: `ia_${doc.identifier}`,
            kind: isAudio ? 'audio' : 'video',
            title: String(doc.title || doc.identifier).slice(0, 60),
            previewUrl: '',
            downloadUrl: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(fileEntry.name)}`,
            source: 'Archive.org CC0',
            ext: path.extname(fileEntry.name) || (isAudio ? '.mp3' : '.mp4'),
          });
        }
      } catch { /* ignore timeout */ }
    })());
  }

  await Promise.all(tasks);

  // Instant built-in sprite / FX matches if query resembles particles/weather
  const matchedLocalFx = STUDIO_FX_CATALOG.filter((f) => {
    const low = q.toLowerCase();
    return f.label.toLowerCase().includes(low) || f.id.includes(low.replace(/\s+/g, '_')) || f.cat.toLowerCase().includes(low);
  }).slice(0, 8);

  return {
    ok: true,
    query: q,
    localFxMatches: matchedLocalFx,
    results: results.slice(0, 18),
  };
}

export async function downloadSafeStudioAsset(workspaceDir, payload = {}) {
  const url = String(payload.downloadUrl || payload.url || '').trim();
  const title = String(payload.title || 'studio-asset').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'asset';
  if (!isAllowedDownloadHost(url)) {
    throw new Error('Asset URL allowed public media hosts se bahar hai.');
  }
  const dir = path.join(workspaceDir, 'assets', 'library');
  await mkdir(dir, { recursive: true });
  const extRaw = String(payload.ext || path.extname(new URL(url).pathname) || '').toLowerCase();
  const ext = /^\.[a-z0-9]{2,5}$/.test(extRaw) ? extRaw : '.bin';
  const filePath = path.join(dir, `${title}-${Date.now().toString(36)}${ext}`);

  const response = await fetch(url, {
    headers: { 'user-agent': 'NovaStudio/1.0' },
    redirect: 'follow',
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok || !response.body) {
    throw new Error(`Asset download fail (${response.status})`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 256 || bytes.length > 60 * 1024 * 1024) {
    throw new Error('Downloaded file size invalid or too large (>60MB).');
  }
  await writeFile(filePath, bytes);
  const rel = path.relative(workspaceDir, filePath).replace(/\\/g, '/');
  return {
    ok: true,
    path: rel,
    absPath: filePath,
    name: `${title}${ext}`,
    size: bytes.length,
    kind: payload.kind || (/\.(mp3|wav|ogg|m4a)$/i.test(ext) ? 'audio' : /\.(mp4|webm|mov)$/i.test(ext) ? 'video' : 'image'),
  };
}

const SCENE_FX_KEYWORD_RULES = [
  { re: /\b(glass|shatter|broken glass|mirror|crack|crash|smashed)\b/i, fx: ['glass_shatter'] },
  { re: /\b(thunder|lightning|stormy|tempest)\b/i, fx: ['rain_heavy', 'thunder_flash'] },
  { re: /\b(rain|rainy|monsoon|umbrella|downpour|wet street|puddle|barish|baarish)\b/i, fx: ['rain_heavy'] },
  { re: /\b(snow|snowfall|winter|blizzard|frozen|glacier|icy|ice)\b/i, fx: ['snowfall'] },
  { re: /\b(moon|moonlight|moonlit|chand|full moon|crescent)\b/i, fx: ['moon_glow'] },
  { re: /\b(star|stars|starry|galaxy|constellation|night sky|midnight)\b/i, fx: ['starry_night'] },
  { re: /\b(sunray|sunlight|sunrise|sunset|golden hour|sunbeam|dhoop|sunlit|morning sun)\b/i, fx: ['sunrays', 'gold_dust'] },
  { re: /\b(cloud|cloudy|overcast|skyline|fog|mist|badal|mountain mist|hilltop|hills)\b/i, fx: ['clouds_drift'] },
  { re: /\b(drift|drifting|tire smoke|burnout|smoke|haze|bonfire|flame|fire|ember|sparks)\b/i, fx: ['smoke_riser'] },
  { re: /\b(fire|flame|torch|bonfire|sparks|blaze)\b/i, fx: ['golden_embers'] },
  { re: /\b(garden|flower|petals|rose|blossom|meadow|park|spring)\b/i, fx: ['flower_petals'] },
  { re: /\b(club|neon|stage|strobe|concert|dj|dance floor|disco|rave)\b/i, fx: ['neon_sparks'] },
  { re: /\b(hospital|school|classroom|college|store|supermarket|office|bus|train|auto-rickshaw|auto rickshaw)\b/i, fx: ['cinema_sharp'] },
  { re: /\b(palace|temple|festival|celebration|luxury|trophy|gold)\b/i, fx: ['gold_dust'] },
];

/**
 * Infers Hollywood weather/particle FX overlays and beat-synced motion for an individual scene prompt.
 */
export function inferSceneFxFromPrompt(prompt = '', zone = 'verse', songType = '', energy = 0.5, allowBeat = true, includeSprites = false) {
  const text = String(prompt || '');
  const zoneLow = String(zone || '').toLowerCase();
  const typeLow = String(songType || '').toLowerCase();
  const fxSet = new Set();

  // Keep song/story frames clean & sharp by default — only attach PNG sprite overlays if explicitly enabled!
  if (includeSprites) {
    for (const rule of SCENE_FX_KEYWORD_RULES) {
      if (rule.re.test(text)) {
        rule.fx.forEach((id) => fxSet.add(id));
      }
    }
  }

  const combined = `${text} ${typeLow}`;
  const isCalmMood = /\b(bhakti|bhajan|aarti|kirtan|chalisa|mantra|devotional|shiva|mahadev|krishna|radha|ram|hanuman|sufi|qawwali|classical|raag|lofi|sad|emotional|romantic|meditation|peaceful|nature|story|kahani)\b/i.test(combined)
    && !/\b(drill|trap|rap|hiphop|hip-hop|phonk|bhangra|edm|club|party|shake|808|tandav)\b/i.test(combined);
  const highEnergyBeat = allowBeat && !isCalmMood && (
    /drill|rap|trap|hiphop|hip-hop|phonk|bhangra|edm|rock|club|party|race|drift|dance/i.test(combined)
    || zoneLow.includes('chorus')
    || zoneLow.includes('drop')
    || Number(energy) >= 0.62
  );

  const smoothMotions = ['zoom_in_slow', 'pan_right_slow', 'orbit_cw_gentle', 'zoom_out_slow', 'pan_left_slow', 'float_dreamy', 'breath_soft'];
  let motionFx = smoothMotions[Math.abs(text.length) % smoothMotions.length];
  if (allowBeat && !isCalmMood && /glass|shatter|crash/i.test(text)) {
    motionFx = 'beat_kick_shake';
  } else if (highEnergyBeat) {
    if (/drill|trap|phonk/i.test(typeLow)) motionFx = 'beat_drill_808';
    else if (zoneLow.includes('chorus') || zoneLow.includes('drop')) motionFx = 'beat_kick_shake';
    else motionFx = 'beat_thump_hard';
  } else if (/drift|race|car|bus|auto|train|chase|highway|driving/i.test(text)) {
    motionFx = 'pan_right_medium';
  } else if (/garden|mountain|clouds|snow|lake|ocean|meadow/i.test(text)) {
    motionFx = 'float_dreamy';
  } else if (/instrument|guitar|piano|violin|sitar|flute|tabla|microphone|recording/i.test(text)) {
    motionFx = 'orbit_cw_gentle';
  } else if (/hospital|school|store|rain/i.test(text)) {
    motionFx = 'zoom_in_medium';
  } else if (allowBeat && !isCalmMood && Number(energy) >= 0.55) {
    motionFx = 'beat_thump_soft';
  }

  return {
    fx: [...fxSet].slice(0, 2),
    motionFx,
  };
}
