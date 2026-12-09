// Pro Video Editing Templates (120 Styles), Pro Caption Engine (12 Styles) & B-Roll Helpers

export const STUDIO_BROLL_MODES = [
  { id: 'cutaway', label: 'Full Cutaway (B-Roll)', desc: 'Full-screen B-Roll cutaway smoothly faded over timeline' },
  { id: 'pip_tr', label: 'PIP · Top Right', desc: 'Crisp rounded Picture-in-Picture top-right corner' },
  { id: 'pip_br', label: 'PIP · Bottom Right', desc: 'Picture-in-Picture bottom-right (safe above captions)' },
  { id: 'pip_bl', label: 'PIP · Bottom Left', desc: 'Picture-in-Picture bottom-left explainer overlay' },
  { id: 'split_top', label: 'Split Screen · Top Half', desc: 'Dual vertical split screen — B-Roll on top half' },
  { id: 'overlay_blend', label: 'Atmospheric Blend (65%)', desc: 'Cinematic translucent B-Roll atmosphere overlay' },
];

export const PRO_CAPTION_STYLES = [
  {
    id: 'hormozi_pop',
    label: '🔥 Hormozi Bold Pop',
    desc: 'High-retention viral bold yellow/white uppercase center-bottom punch',
    fontScale: 0.92,
    position: 'bottom',
    color: '#FFE600',
    activeColor: '#39FF14',
    borderColor: '#000000',
    borderW: 5,
    shadowColor: '#000000',
    shadowXY: 4,
    bgColor: 'none',
    uppercase: true,
    maxWordsPerCue: 4,
  },
  {
    id: 'mrbeast_bold',
    label: '⚡ MrBeast Heavy Impact',
    desc: 'Huge punchy white text with thick black stroke & drop shadow',
    fontScale: 1.0,
    position: 'center-bottom',
    color: '#FFFFFF',
    activeColor: '#FFDF00',
    borderColor: '#000000',
    borderW: 6,
    shadowColor: '#111111',
    shadowXY: 5,
    bgColor: 'none',
    uppercase: true,
    maxWordsPerCue: 3,
  },
  {
    id: 'karaoke_gold',
    label: '🎤 Karaoke Lyric Gold',
    desc: 'Warm gold singing captions inside subtle dark backdrop pill',
    fontScale: 0.84,
    position: 'bottom',
    color: '#FDE047',
    activeColor: '#FFFFFF',
    borderColor: '#451A03',
    borderW: 3,
    shadowColor: '#000000',
    shadowXY: 2,
    bgColor: 'black@0.58',
    uppercase: false,
    maxWordsPerCue: 6,
  },
  {
    id: 'netflix_minimal',
    label: '🎬 Netflix Clean Cinema',
    desc: 'Razor-sharp cinematic white subtitle with gentle shadow',
    fontScale: 0.72,
    position: 'bottom',
    color: '#F8FAFC',
    activeColor: '#F8FAFC',
    borderColor: '#0F172A',
    borderW: 2,
    shadowColor: '#000000',
    shadowXY: 3,
    bgColor: 'none',
    uppercase: false,
    maxWordsPerCue: 8,
  },
  {
    id: 'neon_cyber',
    label: '💎 Neon Cyber Glow',
    desc: 'Electric cyan text with deep purple glow border',
    fontScale: 0.86,
    position: 'bottom',
    color: '#67E8F9',
    activeColor: '#F472B6',
    borderColor: '#4C1D95',
    borderW: 4,
    shadowColor: '#06B6D4',
    shadowXY: 3,
    bgColor: 'rgba(15,23,42,0.62)',
    uppercase: true,
    maxWordsPerCue: 5,
  },
  {
    id: 'hindi_royal_gold',
    label: '🕉️ Bhakti Royal Saffron',
    desc: 'Sacred golden-saffron subtitle banner for Hindi stories & bhajans',
    fontScale: 0.82,
    position: 'bottom',
    color: '#FFFBEB',
    activeColor: '#FDBA74',
    borderColor: '#7C2D12',
    borderW: 3,
    shadowColor: '#431407',
    shadowXY: 3,
    bgColor: 'black@0.65',
    uppercase: false,
    maxWordsPerCue: 7,
  },
  {
    id: 'news_ticker',
    label: '📺 Breaking News Bar',
    desc: 'Crisp documentary/explainer lower-third boxed red-black ticker',
    fontScale: 0.76,
    position: 'lower-third',
    color: '#FFFFFF',
    activeColor: '#FEF08A',
    borderColor: '#7F1D1D',
    borderW: 2,
    shadowColor: '#000000',
    shadowXY: 2,
    bgColor: 'red@0.82',
    uppercase: false,
    maxWordsPerCue: 7,
  },
  {
    id: 'cinema_boxed',
    label: '🎞️ Documentary Black Box',
    desc: 'Classic film/documentary dark translucent box with crisp grey-white',
    fontScale: 0.74,
    position: 'bottom',
    color: '#F1F5F9',
    activeColor: '#38BDF8',
    borderColor: '#000000',
    borderW: 1,
    shadowColor: '#000000',
    shadowXY: 1,
    bgColor: 'black@0.78',
    uppercase: false,
    maxWordsPerCue: 8,
  },
  {
    id: 'typewriter_mono',
    label: '⌨️ Codex Hacker Terminal',
    desc: 'Emerald green terminal captions inside dark slate plate',
    fontScale: 0.76,
    position: 'bottom',
    color: '#4ADE80',
    activeColor: '#A7F3D0',
    borderColor: '#052E16',
    borderW: 2,
    shadowColor: '#000000',
    shadowXY: 2,
    bgColor: 'black@0.74',
    uppercase: false,
    maxWordsPerCue: 6,
  },
  {
    id: 'pill_badge',
    label: '🏷️ Modern Glass Pill',
    desc: 'Clean dark-slate card badge for podcasts & talking head reels',
    fontScale: 0.80,
    position: 'bottom',
    color: '#FFFFFF',
    activeColor: '#FACC15',
    borderColor: '#1E293B',
    borderW: 2,
    shadowColor: '#0F172A',
    shadowXY: 2,
    bgColor: 'black@0.68',
    uppercase: false,
    maxWordsPerCue: 5,
  },
  {
    id: 'comic_shake',
    label: '💥 Meme Comic Punch',
    desc: 'Bright amber/pink meme captions with bold comic contrast',
    fontScale: 0.94,
    position: 'center-bottom',
    color: '#FACC15',
    activeColor: '#FB7185',
    borderColor: '#881337',
    borderW: 5,
    shadowColor: '#000000',
    shadowXY: 4,
    bgColor: 'none',
    uppercase: true,
    maxWordsPerCue: 4,
  },
  {
    id: 'soft_whisper',
    label: '🌙 Soft Aesthetic Cream',
    desc: 'Delicate warm ivory captions for romantic, lo-fi & wedding edits',
    fontScale: 0.72,
    position: 'bottom',
    color: '#FEF3C7',
    activeColor: '#FBCFE8',
    borderColor: '#292524',
    borderW: 2,
    shadowColor: '#1C1917',
    shadowXY: 2,
    bgColor: 'none',
    uppercase: false,
    maxWordsPerCue: 7,
  },
];

const TEMPLATE_GROUPS = [
  {
    category: 'YouTube Storytelling',
    prefix: 'yt_story',
    defaultCaption: 'netflix_minimal',
    defaultBroll: 'cutaway',
    items: [
      ['Docu Narrative Pro', 'Warm cinematic pacing with clean B-Roll cutaways & film grain', ['warm', 'vignette', 'filmgrain'], ['fade', 'dissolve'], ['kenburns'], ['vocal_presence']],
      ['Mystery Suspense Noir', 'Dark moody shadows, slow zoom-in & tense whip cuts', ['noir', 'vignette', 'tealorange'], ['fadeblack', 'wipeleft'], ['zoom_in_slow'], ['deep_cinematic']],
      ['True Crime Casefile', 'Cool desaturated tension with documentary box captions', ['cool', 'contrast', 'filmgrain'], ['dissolve', 'pixelize'], ['drift_left'], ['compress']],
      ['History Chronology', 'Vintage sepia tone with slow map pans & gold accents', ['vintage', 'warm', 'golden_dust'], ['dissolve', 'slideright'], ['kenburns'], ['warm_tape']],
      ['Moral Kahani Hindi', 'Rich storytelling contrast with gentle warm glow', ['warm', 'golden_dust', 'bloom'], ['fade', 'smoothleft'], ['zoom_in_slow'], ['vocal_presence']],
      ['Biography Spotlight', 'Crisp studio contrast & elegant crossfades for life stories', ['vibrant', 'vignette'], ['dissolve', 'fade'], ['zoom_out_slow'], ['crystalizer']],
      ['Horror Night Tales', 'Chilly blue night tint, mist & sudden glitch cuts', ['cool', 'moonlight', 'vignette'], ['fadeblack', 'horzopen'], ['shake'], ['reverb']],
      ['Travel Vlog Diary', 'Sunlit vivid greens/blues with breezy wipe transitions', ['vibrant', 'sunrays', 'warm'], ['wipeleft', 'circleopen'], ['drift_right'], ['compress']],
      ['Motivational Climb', 'High-contrast amber grade & punchy kinetic push-ins', ['golden', 'contrast', 'sparkles'], ['smoothup', 'fade'], ['zoom_in_fast'], ['vocal_presence']],
      ['Educational Deep Dive', 'Balanced clean look tailored for explainer B-Roll & PIP', ['sharpen', 'vibrant'], ['slideleft', 'dissolve'], ['kenburns'], ['denoise']],
    ],
  },
  {
    category: 'Reels & Shorts',
    prefix: 'reels',
    defaultCaption: 'hormozi_pop',
    defaultBroll: 'cutaway',
    items: [
      ['Hormozi Viral Hook', 'Fast cuts, punchy zoom & bold popping yellow captions', ['vibrant', 'contrast', 'sharpen'], ['zoomin', 'wiperight'], ['zoom_in_fast'], ['compress']],
      ['MrBeast Hyper Cut', 'High saturation, whip pans & rapid retention pacing', ['vibrant', 'bloom', 'sharpen'], ['slideleft', 'radial'], ['beat_punch'], ['vocal_presence']],
      ['60s Fact Blast', 'Crisp cool grade with slick horizontal wipes & B-Roll cues', ['cool', 'sharpen'], ['wipeleft', 'smoothleft'], ['drift_right'], ['crystalizer']],
      ['Aesthetic Reel Glow', 'Dreamy pastel bloom with soft mist & gentle drift', ['bloom', 'soft_pink', 'bokeh_lights'], ['dissolve', 'fadewhite'], ['kenburns'], ['warm_tape']],
      ['Finance Wealth Brief', 'Dark emerald-gold luxury aesthetic with crisp B-Roll', ['luxury_gold', 'contrast'], ['smoothup', 'dissolve'], ['zoom_in_slow'], ['vocal_presence']],
      ['Life Hack Quickie', 'Bright daylight tone & snappy slide transitions', ['vibrant', 'warm'], ['slidedown', 'wipeup'], ['beat_bounce'], ['compress']],
      ['Quote Whisper Vertical', 'Minimalist dark vignette with poetic floating gold dust', ['vignette', 'golden_dust', 'filmgrain'], ['fade', 'dissolve'], ['drift_left'], ['lofi_vinyl']],
      ['Street Interview Clip', 'High clarity urban grade for fast vertical dialogue cuts', ['contrast', 'sharpen'], ['slideleft', 'fade'], ['kenburns'], ['denoise']],
      ['Mini Glow-Up Transform', 'Flash transitions & sparkle climax on beat drops', ['sparkles', 'bloom', 'vibrant'], ['fadewhite', 'circleopen'], ['zoom_in_fast'], ['treble_sparkle']],
      ['Top 5 Countdown', 'Dynamic radial cuts & crisp lower-third callout style', ['vibrant', 'vignette'], ['radial', 'wiperight'], ['beat_punch'], ['vocal_presence']],
    ],
  },
  {
    category: 'Bhakti & Devotional',
    prefix: 'bhakti',
    defaultCaption: 'hindi_royal_gold',
    defaultBroll: 'cutaway',
    items: [
      ['Kailash Shiva Tandav', 'Sacred cool blue mist, glowing embers & deep temple reverb', ['moonlight', 'fire_embers', 'vignette'], ['fadeblack', 'dissolve'], ['zoom_in_slow'], ['cathedral_hall']],
      ['Vrindavan Krishna Ras', 'Golden sunlight rays, floating petals & serene flutes', ['sunrays', 'golden_dust', 'flower_petals'], ['dissolve', 'fade'], ['kenburns'], ['reverb']],
      ['Hanuman Chalisa Power', 'Blazing saffron embers, high contrast & epic voice punch', ['warm', 'fire_embers', 'contrast'], ['fade', 'smoothup'], ['zoom_in_fast'], ['cathedral_hall']],
      ['Aarti Morning Glow', 'Warm sunrise amber with soft bloom & temple bells vibe', ['warm', 'bloom', 'sparkles'], ['fadewhite', 'dissolve'], ['drift_right'], ['crystalizer']],
      ['Navratri Maa Shakti', 'Rich crimson-gold aura & radiant mandala energy', ['warm', 'luxury_gold', 'sparkles'], ['circleopen', 'fade'], ['zoom_in_slow'], ['stadium_live']],
      ['Ganga Aarti Evening', 'Warm diya reflections, floating golden bokeh & calm pans', ['warm', 'bokeh_lights', 'golden_dust'], ['dissolve', 'fade'], ['kenburns'], ['reverb']],
      ['Pauranik Katha Scroll', 'Ancient parchment warm grade & slow devotional storytelling', ['vintage', 'warm', 'vignette'], ['dissolve', 'wipeleft'], ['kenburns'], ['vocal_presence']],
      ['Ramayan Sacred Epic', 'Royal gold tint with luminous rays & dignified transitions', ['luxury_gold', 'sunrays', 'bloom'], ['fade', 'dissolve'], ['zoom_out_slow'], ['cathedral_hall']],
      ['Meditation Om Peace', 'Soft ethereal mist, ultra-slow breathing pan & binaural air', ['cool', 'bloom', 'fog_mist'], ['dissolve', 'fade'], ['drift_left'], ['reverb']],
      ['Satsang Pravachan Clean', 'Crystal clear speaker voice & gentle B-Roll temple cutaways', ['warm', 'sharpen'], ['fade', 'dissolve'], ['kenburns'], ['denoise']],
    ],
  },
  {
    category: 'Cinematic & Film',
    prefix: 'cinema',
    defaultCaption: 'netflix_minimal',
    defaultBroll: 'cutaway',
    items: [
      ['Hollywood Teal & Orange', 'Signature blockbuster color contrast with anamorphic vibe', ['tealorange', 'vignette', 'filmgrain'], ['dissolve', 'fadeblack'], ['zoom_in_slow'], ['deep_cinematic']],
      ['A24 Indie Film Look', 'Muted organic palette, fine 35mm grain & long holds', ['filmgrain', 'vintage', 'vignette'], ['fade', 'dissolve'], ['drift_left'], ['warm_tape']],
      ['Cyberpunk Neon Rain', 'Electric cyan/magenta rain reflections & glitch flashes', ['cyber_neon', 'rain', 'vignette'], ['pixelize', 'wipeleft'], ['zoom_in_fast'], ['bass_boost']],
      ['Christopher Nolan IMAX', 'Cold steel blue contrast with booming monumental motion', ['cool', 'contrast', 'sharpen'], ['fadeblack', 'dissolve'], ['zoom_in_slow'], ['sub_bass_808']],
      ['Wes Anderson Pastel', 'Warm symmetric pastel brightness & playful crisp wipes', ['warm', 'vibrant'], ['slideleft', 'slideright'], ['drift_right'], ['crystalizer']],
      ['Blade Runner Haze', 'Amber fog, atmospheric haze & slow brooding push-in', ['warm', 'fog_mist', 'vignette'], ['dissolve', 'fadeblack'], ['zoom_in_slow'], ['cathedral_hall']],
      ['Bollywood Grandeur', 'Rich jewel colors, golden bloom & sweeping sweeps', ['vibrant', 'bloom', 'golden_dust'], ['circleopen', 'dissolve'], ['kenburns'], ['stadium_live']],
      ['Black & White Silver', 'High-contrast monochrome film noir with crisp highlights', ['noir', 'contrast', 'filmgrain'], ['fadeblack', 'dissolve'], ['drift_right'], ['warm_tape']],
      ['Golden Hour Anamorphic', 'Warm sunset flares, drifting dust & romantic depth', ['warm', 'sunrays', 'golden_dust'], ['dissolve', 'fadewhite'], ['kenburns'], ['reverb']],
      ['Sci-Fi Dystopia Cold', 'Desaturated slate cyan & clinical optical transitions', ['cool', 'vignette', 'sharpen'], ['horzopen', 'wipeleft'], ['zoom_out_slow'], ['echo']],
    ],
  },
  {
    category: 'Music Video & Beat Sync',
    prefix: 'music',
    defaultCaption: 'karaoke_gold',
    defaultBroll: 'overlay_blend',
    items: [
      ['Drill & Trap 808 Edit', 'Hard kick-reactive scale bounce, dark vignette & 808 sub', ['contrast', 'vignette', 'sharpen'], ['zoomin', 'pixelize'], ['beat_shake'], ['sub_bass_808']],
      ['Lo-Fi Chillhop Tape', 'Warm VHS tape haze, falling rain & gentle head-nod drift', ['vintage', 'rain', 'filmgrain'], ['dissolve', 'fade'], ['drift_left'], ['lofi_vinyl']],
      ['EDM Festival Drop', 'Neon strobe colors, radiant particles & explosive transitions', ['cyber_neon', 'sparkles', 'bloom'], ['radial', 'fadewhite'], ['beat_punch'], ['stadium_live']],
      ['Punjabi Bhangra Pop', 'High vibrancy gold/red punch & rhythmic beat zoom', ['vibrant', 'luxury_gold', 'contrast'], ['wiperight', 'smoothup'], ['beat_bounce'], ['bass_boost']],
      ['Slowed + Reverb Night', 'Moody moonlight blue, drifting smoke & slowed echo bed', ['moonlight', 'fog_mist', 'vignette'], ['dissolve', 'fadeblack'], ['zoom_out_slow'], ['slowed_reverb']],
      ['Synthwave 80s Retro', 'Magenta-cyan glow, nostalgic VHS bloom & grid motion', ['cyber_neon', 'bloom', 'filmgrain'], ['wipeleft', 'smoothleft'], ['drift_right'], ['reverb']],
      ['Acoustic Unplugged', 'Warm amber studio lights with clean acoustic crystalizer', ['warm', 'bokeh_lights'], ['fade', 'dissolve'], ['kenburns'], ['crystalizer']],
      ['Hip-Hop Cypher Raw', 'Gritty contrast, strobe cuts & tight vocal punch', ['contrast', 'filmgrain', 'noir'], ['slideleft', 'zoomin'], ['beat_shake'], ['vocal_presence']],
      ['Sufi Qawwali Soul', 'Warm candlelight, rising golden sparks & hall echo', ['warm', 'golden_dust', 'sparkles'], ['dissolve', 'fade'], ['zoom_in_slow'], ['cathedral_hall']],
      ['Nightcore Anime AMV', 'Hyper-saturated neon flashes & rapid optical whip cuts', ['vibrant', 'cyber_neon', 'sparkles'], ['fadewhite', 'pixelize'], ['beat_punch'], ['nightcore_up']],
    ],
  },
  {
    category: 'Documentary & Explainer',
    prefix: 'docu',
    defaultCaption: 'cinema_boxed',
    defaultBroll: 'pip_tr',
    items: [
      ['Vox Explainer Pro', 'Clean paper-crisp look, PIP overlays & smart lower-thirds', ['sharpen', 'warm'], ['slideleft', 'dissolve'], ['kenburns'], ['vocal_presence']],
      ['NatGeo Wild Planet', 'Ultra-vivid nature greens/blues & majestic slow pans', ['vibrant', 'sunrays', 'sharpen'], ['dissolve', 'fade'], ['drift_right'], ['crystalizer']],
      ['Netflix Docuseries', 'Cool dramatic shadows, crisp contrast & editorial subtitles', ['cool', 'vignette', 'contrast'], ['fadeblack', 'dissolve'], ['zoom_in_slow'], ['compress']],
      ['Investigative Journalism', 'Desaturated slate look & breaking news ticker styling', ['cool', 'filmgrain'], ['wipeleft', 'fade'], ['kenburns'], ['denoise']],
      ['Economic Crisis Brief', 'Dark high-contrast boardroom palette & PIP chart space', ['contrast', 'vignette'], ['smoothup', 'dissolve'], ['zoom_in_slow'], ['vocal_presence']],
      ['Science Space Odyssey', 'Deep cosmos darks, starlight sparkles & vast push-outs', ['moonlight', 'sparkles', 'vignette'], ['dissolve', 'circleopen'], ['zoom_out_slow'], ['reverb']],
      ['Street Food Culture', 'Appetizing warm saturation & energetic cross-dissolves', ['warm', 'vibrant', 'sharpen'], ['wipeleft', 'smoothleft'], ['kenburns'], ['compress']],
      ['Architecture Minimal', 'Clean architectural white balance & geometric wipes', ['sharpen', 'cool'], ['horzopen', 'dissolve'], ['drift_left'], ['denoise']],
      ['Sports Legend Rise', 'Gritty stadium contrast & inspiring slow-motion build', ['contrast', 'filmgrain', 'sparkles'], ['fadeblack', 'smoothup'], ['zoom_in_fast'], ['deep_cinematic']],
      ['Medical Health Guide', 'Bright clean clinical look with reassuring caption box', ['vibrant', 'bloom'], ['fade', 'dissolve'], ['kenburns'], ['denoise']],
    ],
  },
  {
    category: 'Comedy & Memes',
    prefix: 'comedy',
    defaultCaption: 'comic_shake',
    defaultBroll: 'cutaway',
    items: [
      ['Roast & Reaction Punch', 'Snappy zoom slams, vibrant pop & comic shake captions', ['vibrant', 'sharpen'], ['zoomin', 'slideleft'], ['beat_punch'], ['compress']],
      ['Desi Sketch Comedy', 'Bright warm daylight tone with quick punchline cuts', ['warm', 'vibrant'], ['wiperight', 'circleopen'], ['beat_bounce'], ['vocal_presence']],
      ['Meme Compilation Remix', 'High energy strobe wipes & multi-B-Roll reaction cutouts', ['vibrant', 'contrast'], ['pixelize', 'radial'], ['beat_shake'], ['bass_boost']],
      ['Sarcastic Video Essay', 'Clean sharp look with dry whip cuts & meme cutaways', ['sharpen', 'cool'], ['slideleft', 'fade'], ['zoom_in_fast'], ['denoise']],
      ['Prank Cam Handheld', 'Natural punchy color with lively micro-motion feel', ['vibrant', 'contrast'], ['wipeleft', 'slideright'], ['drift_right'], ['compress']],
      ['Fails & Bloopers Slam', 'Fast flash transitions & high-contrast comedy highlights', ['contrast', 'vibrant'], ['fadewhite', 'zoomin'], ['beat_shake'], ['treble_sparkle']],
      ['Sitcom Warm Livingroom', 'Cozy bright indoor grade & friendly cross-dissolves', ['warm', 'bloom'], ['dissolve', 'fade'], ['kenburns'], ['crystalizer']],
      ['Parody Movie Trailer', 'Over-the-top dark teal drama for comedic contrast', ['tealorange', 'vignette', 'fire_embers'], ['fadeblack', 'radial'], ['zoom_in_slow'], ['deep_cinematic']],
      ['Cartoon Chaos Edit', 'Super bright candy colors & bouncy whip transitions', ['vibrant', 'sparkles'], ['circleopen', 'smoothup'], ['beat_bounce'], ['nightcore_up']],
      ['Dry Deadpan Deadcut', 'Flat clean framing with instant jarring cuts', ['contrast'], ['fade', 'slideleft'], ['drift_left'], ['denoise']],
    ],
  },
  {
    category: 'Tech & Product',
    prefix: 'tech',
    defaultCaption: 'typewriter_mono',
    defaultBroll: 'pip_br',
    items: [
      ['MKBHD Matte Crisp', 'Ultra-sharp studio matte contrast & slick red/cyan accents', ['sharpen', 'contrast', 'vignette'], ['smoothleft', 'dissolve'], ['zoom_in_slow'], ['vocal_presence']],
      ['Apple Keynote Clean', 'Pure minimalist whites, silky bloom & effortless slides', ['bloom', 'sharpen'], ['smoothup', 'dissolve'], ['drift_right'], ['crystalizer']],
      ['AI & Coding Terminal', 'Cyber-emerald code overlay vibe with typewriter captions', ['cool', 'cyber_neon', 'sharpen'], ['pixelize', 'wipeleft'], ['kenburns'], ['denoise']],
      ['Smartphone Unboxing', 'Crisp macro detail sharpness & lively daylight color', ['vibrant', 'sharpen'], ['wiperight', 'smoothright'], ['zoom_in_fast'], ['compress']],
      ['SaaS Product Demo', 'Clean UI showcase space with bottom-right presenter PIP', ['vibrant', 'cool'], ['slideleft', 'dissolve'], ['kenburns'], ['vocal_presence']],
      ['Hardware Benchmark Lab', 'Cool technical lighting with crisp comparison wipes', ['cool', 'contrast', 'sharpen'], ['horzopen', 'wipeleft'], ['drift_left'], ['denoise']],
      ['Futuristic Concept Reveal', 'Dark obsidian backdrop, neon rim glow & dramatic zoom', ['cyber_neon', 'vignette', 'sparkles'], ['fadeblack', 'radial'], ['zoom_in_slow'], ['sub_bass_808']],
      ['Setup Desk Tour RGB', 'Rich purple-blue ambient glow & smooth pan gliding', ['cyber_neon', 'bloom', 'bokeh_lights'], ['dissolve', 'smoothleft'], ['drift_right'], ['warm_tape']],
      ['App Tutorial Walkthrough', 'Bright readable screen look & gentle PIP presenter bubble', ['sharpen', 'vibrant'], ['fade', 'slideleft'], ['kenburns'], ['denoise']],
      ['Crypto & Web3 Pulse', 'Neon cyan grid energy & fast data-pulse transitions', ['cyber_neon', 'contrast'], ['pixelize', 'zoomin'], ['beat_punch'], ['bass_boost']],
    ],
  },
  {
    category: 'Podcast & Talking Head',
    prefix: 'podcast',
    defaultCaption: 'pill_badge',
    defaultBroll: 'pip_tr',
    items: [
      ['Joe Rogan Warm Studio', 'Cozy warm amber key light, denoised intimate voice & PIP B-Roll', ['warm', 'vignette'], ['dissolve', 'fade'], ['kenburns'], ['denoise']],
      ['Diary of a CEO Moody', 'Dramatic dark shadows, crisp face sharpness & glass captions', ['noir', 'contrast', 'vignette'], ['fadeblack', 'dissolve'], ['zoom_in_slow'], ['vocal_presence']],
      ['Creator Fireside Chat', 'Soft golden bokeh background & crystal clear dialogue', ['warm', 'bokeh_lights', 'bloom'], ['fade', 'dissolve'], ['drift_left'], ['compress']],
      ['Hindi Samvad Crisp', 'Balanced natural skin tones with bold readable subtitles', ['warm', 'sharpen'], ['dissolve', 'wipeleft'], ['kenburns'], ['vocal_presence']],
      ['Founder Masterclass', 'Sleek corporate emerald/slate grade with slide transitions', ['cool', 'sharpen'], ['smoothup', 'dissolve'], ['zoom_in_slow'], ['denoise']],
      ['Late Night Unfiltered', 'Moody low-key lighting & warm analog tape richness', ['vignette', 'filmgrain', 'warm'], ['fadeblack', 'dissolve'], ['drift_right'], ['warm_tape']],
      ['Two-Cam Banter Cut', 'Snappy straight-cut pacing between B-Roll & speaker quotes', ['vibrant', 'sharpen'], ['slideleft', 'slideright'], ['beat_bounce'], ['compress']],
      ['Therapist Calm Space', 'Soft pastel airiness & ultra-clean comforting voice bed', ['bloom', 'cool'], ['dissolve', 'fade'], ['kenburns'], ['denoise']],
      ['News Panel Debate', 'Sharp broadcast clarity with breaking news lower-third bars', ['contrast', 'sharpen'], ['wipeleft', 'fade'], ['kenburns'], ['vocal_presence']],
      ['Solo Cam Coach', 'Focused punch-ins on key sentences + crisp pill captions', ['vibrant', 'contrast'], ['zoomin', 'fade'], ['zoom_in_fast'], ['vocal_presence']],
    ],
  },
  {
    category: 'Sports & Fitness',
    prefix: 'sports',
    defaultCaption: 'mrbeast_bold',
    defaultBroll: 'cutaway',
    items: [
      ['Gym Beast Mode', 'Gritty high contrast, heavy beat shakes & hard bass', ['contrast', 'vignette', 'sharpen'], ['zoomin', 'wipeleft'], ['beat_shake'], ['sub_bass_808']],
      ['Cricket Stadium Roar', 'Crisp sunlight greens, dynamic action whips & crowd energy', ['vibrant', 'sunrays', 'sharpen'], ['wiperight', 'radial'], ['beat_punch'], ['stadium_live']],
      ['Football Highlight Reel', 'Teal turf contrast, kinetic speed push & neon highlights', ['tealorange', 'sharpen', 'sparkles'], ['slideleft', 'zoomin'], ['zoom_in_fast'], ['bass_boost']],
      ['Boxing Ring Grit', 'Monochrome sweat contrast & heavy impact flash cuts', ['noir', 'contrast', 'filmgrain'], ['fadewhite', 'fadeblack'], ['beat_shake'], ['deep_cinematic']],
      ['Morning Runner Horizon', 'Golden dawn sunlight & uplifting breathing pan motion', ['warm', 'sunrays', 'golden_dust'], ['dissolve', 'fade'], ['drift_right'], ['crystalizer']],
      ['Yoga Zen Sunrise', 'Soft peaceful bloom & flowing slow-motion transitions', ['bloom', 'warm', 'bokeh_lights'], ['dissolve', 'fadewhite'], ['kenburns'], ['reverb']],
      ['Motorsport Turbo Blur', 'Cool metallic sheen, rapid horizontal wipes & roar bass', ['cool', 'contrast', 'sharpen'], ['wipeleft', 'smoothleft'], ['zoom_in_fast'], ['sub_bass_808']],
      ['Bodybuilding Aesthetic', 'Bronze warm highlights with sharp muscle contrast', ['luxury_gold', 'contrast', 'sharpen'], ['fadeblack', 'smoothup'], ['zoom_in_slow'], ['bass_boost']],
      ['Street Workout Calisthenics', 'Urban raw grit & rhythmic beat-locked transitions', ['contrast', 'filmgrain'], ['pixelize', 'wiperight'], ['beat_bounce'], ['compress']],
      ['Championship Victory', 'Confetti sparkles, warm stadium glow & triumphant chords', ['sparkles', 'bloom', 'vibrant'], ['circleopen', 'fadewhite'], ['zoom_out_slow'], ['stadium_live']],
    ],
  },
  {
    category: 'Gaming & Esports',
    prefix: 'gaming',
    defaultCaption: 'neon_cyber',
    defaultBroll: 'pip_bl',
    items: [
      ['Valorant Montage Pro', 'Electric cyber neon, beat-synced zoom slams & crisp HUD', ['cyber_neon', 'sharpen', 'contrast'], ['zoomin', 'pixelize'], ['beat_punch'], ['bass_boost']],
      ['BGMI / PUBG Clutch', 'Tactical teal-amber contrast & intense action wipes', ['tealorange', 'contrast', 'sharpen'], ['wipeleft', 'fadewhite'], ['beat_shake'], ['sub_bass_808']],
      ['GTA 5 Cinematic Roleplay', 'Sunset Los Santos bloom & slick film-grain cruising', ['warm', 'bloom', 'filmgrain'], ['dissolve', 'smoothright'], ['drift_right'], ['warm_tape']],
      ['Minecraft Cozy World', 'Vibrant sunlit blocky warmth & cheerful bounces', ['vibrant', 'sunrays', 'sparkles'], ['circleopen', 'fade'], ['kenburns'], ['crystalizer']],
      ['Esports Arena Finals', 'High-contrast neon blue/red & hyped stadium reverb', ['cyber_neon', 'sparkles', 'contrast'], ['radial', 'fadewhite'], ['beat_punch'], ['stadium_live']],
      ['Horror Let’s Play', 'Dark eerie vignette, subtle glitch & facecam corner PIP', ['moonlight', 'vignette', 'noir'], ['fadeblack', 'horzopen'], ['shake'], ['reverb']],
      ['Retro Pixel Arcade', 'Nostalgic scanline vibe, punchy colors & fast cuts', ['vibrant', 'filmgrain'], ['pixelize', 'slideleft'], ['beat_bounce'], ['nightcore_up']],
      ['Speedrun World Record', 'Hyper-sharp clarity, rapid timer energy & energetic audio', ['sharpen', 'vibrant'], ['wiperight', 'zoomin'], ['zoom_in_fast'], ['compress']],
      ['Lore & Boss Explained', 'Moody fantasy gold/teal grade tailored for B-Roll lore', ['tealorange', 'golden_dust', 'vignette'], ['dissolve', 'fadeblack'], ['zoom_in_slow'], ['deep_cinematic']],
      ['Cozy Indie Stream VOD', 'Warm pastel glow & friendly bottom-left streamer PIP', ['warm', 'bloom', 'soft_pink'], ['fade', 'dissolve'], ['kenburns'], ['denoise']],
    ],
  },
  {
    category: 'Wedding & Romantic',
    prefix: 'wedding',
    defaultCaption: 'soft_whisper',
    defaultBroll: 'cutaway',
    items: [
      ['Royal Udaipur Wedding', 'Opulent gold shimmer, floating petals & dreamy dissolves', ['luxury_gold', 'flower_petals', 'bloom'], ['dissolve', 'fadewhite'], ['kenburns'], ['reverb']],
      ['Pastel Fairy Tale', 'Airy soft pink glow, sparkles & delicate slow drifts', ['soft_pink', 'sparkles', 'bloom'], ['dissolve', 'fade'], ['drift_right'], ['crystalizer']],
      ['Haldi Yellow Joy', 'Radiant warm sunshine yellow, upbeat cuts & festive pop', ['warm', 'vibrant', 'sunrays'], ['circleopen', 'smoothup'], ['beat_bounce'], ['compress']],
      ['Sangeet Dance Night', 'Jewel-tone stage sparkles, bokeh & lively rhythm cuts', ['bokeh_lights', 'sparkles', 'vibrant'], ['fadewhite', 'wipeleft'], ['beat_punch'], ['stadium_live']],
      ['Pre-Wedding Golden Hour', 'Romantic amber backlight, soft skin bloom & slow zoom', ['warm', 'sunrays', 'golden_dust'], ['dissolve', 'fade'], ['zoom_in_slow'], ['warm_tape']],
      ['Mehndi Botanical', 'Fresh emerald greens, soft floral drift & gentle light', ['vibrant', 'flower_petals', 'bloom'], ['dissolve', 'smoothleft'], ['drift_left'], ['crystalizer']],
      ['Couple Promise Film', 'Intimate black-mist cinema look & crystal dialogue mix', ['filmgrain', 'bloom', 'vignette'], ['fade', 'dissolve'], ['kenburns'], ['vocal_presence']],
      ['Anniversary Memory Lane', 'Nostalgic warm vintage album look & heartfelt crossfades', ['vintage', 'warm', 'golden_dust'], ['dissolve', 'fade'], ['zoom_out_slow'], ['lofi_vinyl']],
      ['Candlelight Proposal', 'Warm bokeh orbs, hushed atmosphere & tender glow', ['warm', 'bokeh_lights', 'vignette'], ['fadeblack', 'dissolve'], ['zoom_in_slow'], ['reverb']],
      ['Nikkah / Anand Karaj Grace', 'Serene ivory pastel tone with sacred delicate highlights', ['bloom', 'soft_pink', 'sunrays'], ['fadewhite', 'dissolve'], ['kenburns'], ['reverb']],
    ],
  },
];

// Replace heavy particle PNG sprites with clean cinema color-grade FX unless user enables sprites manually in Studio
const CLEAN_TEMPLATE_FX_MAP = {
  golden_dust: 'cinematic',
  gold_dust: 'cinematic',
  flower_petals: 'glow',
  fire_embers: 'contrast',
  golden_embers: 'contrast',
  bokeh_lights: 'glow',
  fog_mist: 'vignette',
  rain: 'cool',
  sunrays: 'cinematic',
  moonlight: 'cool',
  sparkles: 'vibrant',
  golden: 'vibrant',
  bloom: 'glow',
  soft_pink: 'glow',
  luxury_gold: 'cinematic',
  tealorange: 'teal_orange',
  warm: 'cinematic',
};

export const VIDEO_EDITING_TEMPLATES = TEMPLATE_GROUPS.flatMap((group) =>
  group.items.map(([name, desc, fx, transitions, motionFx, audioFx], index) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const cleanFx = [...new Set((Array.isArray(fx) ? fx : []).map((f) => CLEAN_TEMPLATE_FX_MAP[f] || f))];
    return {
      id: `${group.prefix}_${slug}`,
      name,
      category: group.category,
      badge: `${group.category.split(' ')[0]} · #${index + 1}`,
      desc,
      fx: cleanFx,
      transitions,
      motionFx,
      audioFx,
      captionStyle: group.defaultCaption,
      brollMode: group.defaultBroll,
    };
  }),
);

export function findEditingTemplate(idOrQuery = '') {
  const q = String(idOrQuery || '').trim().toLowerCase();
  if (!q) return null;
  return VIDEO_EDITING_TEMPLATES.find((t) => t.id === q || t.name.toLowerCase() === q)
    || VIDEO_EDITING_TEMPLATES.find((t) => t.id.includes(q) || t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q))
    || null;
}

export function listEditingTemplates({ category = '', query = '', limit = 120 } = {}) {
  const catQ = String(category || '').trim().toLowerCase();
  const q = String(query || '').trim().toLowerCase();
  let rows = VIDEO_EDITING_TEMPLATES;
  if (catQ && catQ !== 'all') {
    rows = rows.filter((t) => t.category.toLowerCase().includes(catQ));
  }
  if (q) {
    rows = rows.filter((t) =>
      t.id.includes(q)
      || t.name.toLowerCase().includes(q)
      || t.desc.toLowerCase().includes(q)
      || t.category.toLowerCase().includes(q)
      || t.fx.some((f) => f.includes(q)),
    );
  }
  return rows.slice(0, Math.max(1, Math.min(200, Number(limit) || 120)));
}

/**
 * Split long scene/story lines into crisp Pro Caption cues synced to timestamps.
 */
export function buildProCaptionCues({ lines = [], starts = [], ends = [], durationSeconds = 60, styleId = 'hormozi_pop' } = {}) {
  const style = PRO_CAPTION_STYLES.find((s) => s.id === styleId) || PRO_CAPTION_STYLES[0];
  const maxWords = Math.max(2, Number(style.maxWordsPerCue) || 5);
  const cleanLines = (Array.isArray(lines) ? lines : [])
    .map((l) => String(l || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (!cleanLines.length) return [];

  const totalDur = Math.max(2, Number(durationSeconds) || 60);
  const cues = [];
  cleanLines.forEach((lineText, idx) => {
    const rawStart = Number.isFinite(Number(starts[idx])) ? Number(starts[idx]) : (totalDur * idx) / cleanLines.length;
    const rawEnd = Number.isFinite(Number(ends[idx])) ? Number(ends[idx]) : (totalDur * (idx + 1)) / cleanLines.length;
    const span = Math.max(0.6, rawEnd - rawStart);
    const words = lineText.split(' ').filter(Boolean);
    const chunks = [];
    for (let i = 0; i < words.length; i += maxWords) {
      chunks.push(words.slice(i, i + maxWords).join(' '));
    }
    const perChunk = span / Math.max(1, chunks.length);
    chunks.forEach((chunk, ci) => {
      const text = style.uppercase ? chunk.toUpperCase() : chunk;
      const st = Number((rawStart + ci * perChunk).toFixed(3));
      const ed = Number(Math.min(totalDur, rawStart + (ci + 1) * perChunk).toFixed(3));
      if (ed > st + 0.15) {
        cues.push({
          id: `cap_${idx}_${ci}`,
          text,
          start: st,
          end: ed,
          duration: Number((ed - st).toFixed(3)),
          style: style.id,
        });
      }
    });
  });
  return cues;
}

function escapeDrawtextCap(text = '') {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/,/g, '\\,')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/%/g, '\\%')
    .replace(/[\r\n]+/g, ' ');
}

function wrapCaptionTwoLines(text = '', maxChars = 34) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= 3 || String(text).length <= maxChars) return String(text || '').trim();
  const lines = [''];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (!last || (last.length + 1 + w.length) <= maxChars) {
      lines[lines.length - 1] = last ? `${last} ${w}` : w;
    } else if (lines.length < 2) {
      lines.push(w);
    } else {
      lines[1] = `${lines[1]} ${w}`;
    }
  }
  return lines.join('\n');
}

/**
 * Generate FFmpeg drawtext filter chain for burned Pro Captions.
 */
export function buildProCaptionFilters(cues = [], styleId = 'hormozi_pop', startLabel = 'vcap0', width = 1280, height = 720, fontPath = '') {
  const list = (Array.isArray(cues) ? cues : []).filter((c) => c && String(c.text || '').trim());
  if (!list.length) return { filters: [], current: startLabel };
  const style = PRO_CAPTION_STYLES.find((s) => s.id === styleId) || PRO_CAPTION_STYLES[0];
  const escapedFont = fontPath ? escapeDrawtextCap(fontPath) : '';
  const fontArg = escapedFont ? `fontfile='${escapedFont}':` : '';
  const baseFontSize = Math.max(20, Math.round(Math.min(width, height) * 0.056 * (style.fontScale || 0.85)));
  const yExpr = style.position === 'center-bottom'
    ? 'h*0.72-text_h/2'
    : style.position === 'lower-third'
      ? 'h*0.76-text_h/2'
      : 'h*0.84-text_h/2';
  const maxChars = width < height ? 22 : 38;
  const filters = [];
  let current = startLabel;
  list.slice(0, 120).forEach((cue, idx) => {
    const st = Math.max(0, Number(cue.start) || 0);
    const ed = Math.max(st + 0.2, Number(cue.end) || (st + (Number(cue.duration) || 2)));
    const enable = `between(t\\,${st.toFixed(2)}\\,${ed.toFixed(2)})`;
    const wrapped = wrapCaptionTwoLines(style.uppercase ? String(cue.text).toUpperCase() : String(cue.text), maxChars);
    const lines = wrapped.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2);
    const bgClause = style.bgColor && style.bgColor !== 'none'
      ? `:box=1:boxcolor=${style.bgColor.startsWith('rgba') ? 'black@0.68' : style.bgColor}:boxborderw=14`
      : '';
    const color = idx % 2 === 1 && style.activeColor ? style.activeColor : style.color;
    lines.forEach((lineText, li) => {
      const cleanText = escapeDrawtextCap(lineText.slice(0, 70));
      const lbl = `cap_${idx + 1}_${li}`;
      const lineOffset = lines.length > 1 ? Math.round((li === 0 ? -0.6 : 0.6) * baseFontSize * 1.18) : 0;
      const lineY = lineOffset === 0 ? yExpr : `(${yExpr})${lineOffset >= 0 ? `+${lineOffset}` : lineOffset}`;
      filters.push(
        `[${current}]drawtext=${fontArg}text='${cleanText}':fontsize=${baseFontSize}:`
        + `fontcolor=${color}:borderw=${style.borderW || 3}:bordercolor=${style.borderColor || '#000000'}:`
        + `shadowcolor=${style.shadowColor || '#000000'}@0.85:shadowx=${style.shadowXY || 2}:shadowy=${style.shadowXY || 2}`
        + `${bgClause}:x=(w-text_w)/2:y=${lineY}:enable='${enable}'[${lbl}]`,
      );
      current = lbl;
    });
  });
  return { filters, current };
}
