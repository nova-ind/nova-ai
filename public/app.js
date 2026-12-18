import { drawStudioVisualizerCanvas } from './studio-visualizer-canvas.js';

const CHATS_KEY = 'nova.chats.v2';
const SETTINGS_KEY = 'nova.settings.v2';
const DELETED_JOBS_KEY = 'nova.deletedJobs.v1';
const DELETED_CHATS_KEY = 'nova.deletedChats.v1';
const deletedChatIds = new Set(readJson(DELETED_CHATS_KEY, []).map(String));

const studioState = {
  assets: [],
  catalog: null,
  preset: 'hollywood',
  fx: new Set(['cinematic', 'glow']),
  transitions: new Set(['zoomin', 'fadeblack']),
  visualizers: new Set(),
  audioFx: new Set(),
  jobId: null,
  timer: null,
  layout: null,
  timelineReady: false,
  audio: null,
  audioPath: '',
  audioBar: null,
  storyAudio: null,
  selection: new Set(),
  clipboard: readJson('nova.studio.clipboard.v1', []),
  lastSelected: null,
  // Timeline scale + playback state (ruler, clips aur playhead ek hi scale par).
  timelineScroll: 0,
  timelinePps: 1,
  playing: false,
  playClock: 0,
  playRaf: 0,
  playStartedAt: 0,
  playStartOffset: 0,
  songGenre: 'auto',
  regionFeel: 'auto',
  motionFx: new Set(['auto_cinematic']),
  textOverlays: [],
  activeTextStyle: '3d_gold_royal',
  templateId: '',
  templateName: '',
  templateCategory: 'All',
  templateSearch: '',
  captionStyle: 'hormozi_pop',
  captions: [],
  brollMode: 'cutaway',
  fxCategory: 'All',
  transitionCategory: 'All',
  motionCategory: 'All',
  vizCategory: 'All',
  vizSearch: '',
  // Fast zero-lag preview player runs strictly at 320p or 480p proxy (720p/2K/4K stays in Export/Render)
  previewRes: readJson('nova.studio.previewRes.v1', '480p') === '320p' ? '320p' : '480p',
  playerSpeed: 1,
  playerMuted: false,
  timelineHistory: readJson('nova.studio.undo.v1', { past: [], future: [] }) || { past: [], future: [] },
  vizConfig: {
    enabled: false,
    styleId: 'ncs_circle_cyan',
    kickMode: 'shake_flicker',
    flicker: true,
    sensitivity: 0.42,
    colorTheme: 'auto',
    loopMode: 'single',
    loopSec: 2,
  },
};

// Purana face-reference feature hata diya gaya — stale saved value kabhi apply na ho.
try { localStorage.removeItem('nova.studio.faceReference.v1'); } catch { /* storage unavailable */ }

const $ = (id) => document.getElementById(id);

const els = {
  app: $('app'),
  scrim: $('scrim'),
  chatList: $('chatList'),
  chatSearch: $('chatSearch'),
  topSearchBtn: $('topSearchBtn'),
  chat: $('chat'),
  stream: $('stream'),
  welcome: $('welcome'),
  suggestions: $('suggestions'),
  messages: $('messages'),
  composer: $('composer'),
  input: $('input'),
  sendBtn: $('sendBtn'),
  stopBtn: $('stopBtn'),
  modes: $('modes'),
  tierSelect: $('tierSelect'),
  composerImageModel: $('composerImageModel'),
  composerImageBtn: $('composerImageBtn'),
  composerImageMenu: $('composerImageMenu'),
  composerVideoModel: $('composerVideoModel'),
  composerVideoBtn: $('composerVideoBtn'),
  composerVideoMenu: $('composerVideoMenu'),
  composerChatBtn: $('composerChatBtn'),
  composerChatMenu: $('composerChatMenu'),
  attachBtn: $('attachBtn'),
  attachments: $('attachments'),
  micBtn: $('micBtn'),
  scheduleBtn: $('scheduleBtn'),
  botsBtn: $('botsBtn'),
  scheduleModal: $('scheduleModal'),
  closeSchedule: $('closeSchedule'),
  cancelSchedule: $('cancelSchedule'),
  scheduleWorkflow: $('scheduleWorkflow'),
  scheduleName: $('scheduleName'),
  scheduleDate: $('scheduleDate'),
  scheduleTime: $('scheduleTime'),
  scheduleDateLabel: $('scheduleDateLabel'),
  youtubeFields: $('youtubeFields'),
  videoFile: $('videoFile'),
  videoTopic: $('videoTopic'),
  leadMinutes: $('leadMinutes'),
  schedulePrompt: $('schedulePrompt'),
  scheduleRepeat: $('scheduleRepeat'),
  saveSchedule: $('saveSchedule'),
  scheduledList: $('scheduledList'),
  botsModal: $('botsModal'),
  closeBots: $('closeBots'),
  botFolderPath: $('botFolderPath'),
  chooseFolderBtn: $('chooseFolderBtn'),
  allowFolderBtn: $('allowFolderBtn'),
  folderList: $('folderList'),
  folderBtn: $('folderBtn'),
  folderBtnText: $('folderBtnText'),
  studioBtn: $('studioBtn'),
  topStudioBtn: $('topStudioBtn'),
  googleLoginBtn: $('googleLoginBtn'),
  googleLoginLabel: $('googleLoginLabel'),
  studio: $('studio'),
  studioClose: $('studioClose'),
  studioSteps: $('studioSteps'),
  studioUpload: $('studioUpload'),
  studioDrop: $('studioDrop'),
  studioFiles: $('studioFiles'),
  studioAudioVideoBtn: $('studioAudioVideoBtn'),
  studioAudioVideoInput: $('studioAudioVideoInput'),
  studioAudioVideoNote: $('studioAudioVideoNote'),
  studioMediaList: $('studioMediaList'),
  studioPrompt: $('studioPrompt'),
  studioTtsText: $('studioTtsText'),
  studioTtsVoice: $('studioTtsVoice'),
  studioTtsBtn: $('studioTtsBtn'),
  studioTtsAudio: $('studioTtsAudio'),
  studioTtsNote: $('studioTtsNote'),
  studioTtsState: $('studioTtsState'),
  studioImageText: $('studioImageText'),
  studioScenePromptBar: $('studioScenePromptBar'),
  studioScenePromptLabel: $('studioScenePromptLabel'),
  studioScenePromptClear: $('studioScenePromptClear'),
  studioRegenMode: $('studioRegenMode'),
  studioRegenSceneBtn: $('studioRegenSceneBtn'),
  studioImageCount: $('studioImageCount'),
  studioImageBtn: $('studioImageBtn'),
  studioImageNote: $('studioImageNote'),
  studioImageState: $('studioImageState'),
  studioImageProgress: $('studioImageProgress'),
  studioImageProgressText: $('studioImageProgressText'),
  studioImageProgressBar: $('studioImageProgressBar'),
  studioPanelTabs: $('studioPanelTabs'),
  studioRail: $('studioRail'),
  studioRailChatGpt: $('studioRailChatGpt'),
  studioMusicImport: $('studioMusicImport'),
  studioMusicFiles: $('studioMusicFiles'),
  studioMusicList: $('studioMusicList'),
  studioMusicState: $('studioMusicState'),
  studioThumbText: $('studioThumbText'),
  studioThumbBtn: $('studioThumbBtn'),
  studioThumbState: $('studioThumbState'),
  studioThumbNote: $('studioThumbNote'),
  studioThumbPreview: $('studioThumbPreview'),
  studioThumbImage: $('studioThumbImage'),
  studioChatGptBtn: $('studioChatGptBtn'),
  studioChatGptLoginBtn: $('studioChatGptLoginBtn'),
  studioArenaLoginBtn: $('studioArenaLoginBtn'),
  studioArenaLoginBtnVideo: $('studioArenaLoginBtnVideo'),
  studioArenaOpenBtn: $('studioArenaOpenBtn'),
  studioArenaOpenBtnVideo: $('studioArenaOpenBtnVideo'),
  studioArenaLabel: $('studioArenaLabel'),
  studioArenaLabelVideo: $('studioArenaLabelVideo'),
  studioArenaNote: $('studioArenaNote'),
  studioArenaNoteVideo: $('studioArenaNoteVideo'),
  studioImageProvider: $('studioImageProvider'),
  studioImageModel: $('studioImageModel'),
  studioImportImageProvider: $('studioImportImageProvider'),
  studioImportImageModel: $('studioImportImageModel'),
  studioScriptImageProvider: $('studioScriptImageProvider'),
  studioScriptImageModel: $('studioScriptImageModel'),
  studioVizImageProvider: $('studioVizImageProvider'),
  studioVizImageModel: $('studioVizImageModel'),
  studioVideoProvider: $('studioVideoProvider'),
  studioVideoMode: $('studioVideoMode'),
  studioVideoModeProvider: $('studioVideoModeProvider'),
  studioChatGptLabel: $('studioChatGptLabel'),
  studioChatGptNote: $('studioChatGptNote'),
  studioChatGptBadge: $('studioChatGptBadge'),
  studioChatGptInfo: $('studioChatGptInfo'),
  studioChatGptOpenBtn: $('studioChatGptOpenBtn'),
  studioVideoText: $('studioVideoText'),
  studioVideoDuration: $('studioVideoDuration'),
  studioVideoBtn: $('studioVideoBtn'),
  studioVideoState: $('studioVideoState'),
  studioVideoList: $('studioVideoList'),
  studioVideoNote: $('studioVideoNote'),
  chatGptLoginBtn: $('chatGptLoginBtn'),
  chatGptStatusText: $('chatGptStatusText'),
  studioVideoNote: $('studioVideoNote'),
  studioCategory: $('studioCategory'),
  studioDuration: $('studioDuration'),
  studioSongGenre: $('studioSongGenre'),
  studioRegionFeel: $('studioRegionFeel'),
  studioImportSongGenre: $('studioImportSongGenre'),
  studioImportRegionFeel: $('studioImportRegionFeel'),
  studioImageRegionFeel: $('studioImageRegionFeel'),
  studioGenPromptBtn: $('studioGenPromptBtn'),
  studioBatchGenerateRow: $('studioBatchGenerateRow'),
  studioProjectSelect: $('studioProjectSelect'),
  studioSaveProjectBtn: $('studioSaveProjectBtn'),
  studioProjectExportFormat: $('studioProjectExportFormat'),
  studioOpenProjectBtn: $('studioOpenProjectBtn'),
  studioOpenProjectInput: $('studioOpenProjectInput'),
  studioMood: $('studioMood'),
  studioRatio: $('studioRatio'),
  studioVoice: $('studioVoice'),
  studioNarration: $('studioNarration'),
  studioAgentBtn: $('studioAgentBtn'),
  studioPreview: $('studioPreview'),
  studioPreviewPrevImg: $('studioPreviewPrevImg'),
  studioPreviewImg: $('studioPreviewImg'),
  studioBeatFlash: $('studioBeatFlash'),
  studioVizCanvas: $('studioVizCanvas'),
  studioPlayerRail: $('studioPlayerRail'),
  studioDraftPlayBtn: $('studioDraftPlayBtn'),
  studioPlayerBackBtn: $('studioPlayerBackBtn'),
  studioPlayerFwdBtn: $('studioPlayerFwdBtn'),
  studioPlayerResBtn: $('studioPlayerResBtn'),
  studioPlayerSpeedBtn: $('studioPlayerSpeedBtn'),
  studioPlayerMuteBtn: $('studioPlayerMuteBtn'),
  studioPlayerOpenBtn: $('studioPlayerOpenBtn'),
  studioDraftLabel: $('studioDraftLabel'),
  studioDraftRatioBtn: $('studioDraftRatioBtn'),
  studioDraftFullBtn: $('studioDraftFullBtn'),
  studioPreviewWrap: $('studioPreviewWrap'),
  studioPreviewEmpty: $('studioPreviewEmpty'),
  studioSave: $('studioSave'),
  studioStage: $('studioStage'),
  studioStepText: $('studioStepText'),
  studioProgress: $('studioProgress'),
  studioProgressPct: $('studioProgressPct'),
  studioCountsDock: $('studioCountsDock'),
  studioEtaDock: $('studioEtaDock'),
  studioCounts: $('studioCounts'),
  studioEta: $('studioEta'),
  studioTimeline: $('studioTimeline'),
  studioImageTimeline: $('studioImageTimeline'),
  studioAudioTrack: $('studioAudioTrack'),
  studioTracks: $('studioTracks'),
  studioTimelineScrollbar: $('studioTimelineScrollbar'),
  studioTimelineScrollInner: $('studioTimelineScrollInner'),
  studioTrackAddMenu: $('studioTrackAddMenu'),
  studioTrackAddBtn: $('studioAddTrack'),
  studioTrackAddPopover: $('studioTrackAddPopover'),
  studioRuler: $('studioRuler'),
  studioPlayhead: $('studioPlayhead'),
  studioTimecode: $('studioTimecode'),
  studioTimelinePlay: $('studioTimelinePlay'),
  studioTimelineHome: $('studioTimelineHome'),
  studioPrevFrame: $('studioPrevFrame'),
  studioNextFrame: $('studioNextFrame'),
  studioSplit: $('studioSplit'),
  studioSnap: $('studioSnap'),
  studioSelectAll: $('studioSelectAll'),
  studioCopyClip: $('studioCopyClip'),
  studioPasteClip: $('studioPasteClip'),
  studioDeleteClip: $('studioDeleteClip'),
  studioZoomOut: $('studioZoomOut'),
  studioZoomFit: $('studioZoomFit'),
  studioZoomIn: $('studioZoomIn'),
  studioUndo: $('studioUndo'),
  studioRedo: $('studioRedo'),
  studioMuteVideo: $('studioMuteVideo'),
  studioMuteImage: $('studioMuteImage'),
  studioMuteAudio: $('studioMuteAudio'),
  studioExportBtn: $('studioExportBtn'),
  studioExportFormat: $('studioExportFormat'),
  studioExportResolution: $('studioExportResolution'),
  studioExportQuality: $('studioExportQuality'),
  studioExportState: $('studioExportState'),
  studioExportMenuBtn: $('studioExportMenuBtn'),
  studioExportMenu: $('studioExportMenu'),
  studioProjectMenuBtn: $('studioProjectMenuBtn'),
  studioProjectMenu: $('studioProjectMenu'),
  studioUniversalSearch: $('studioUniversalSearch'),
  studioAiSearchBtn: $('studioAiSearchBtn'),
  studioSearchClearBtn: $('studioSearchClearBtn'),
  studioSearchResults: $('studioSearchResults'),
  studioFxCats: $('studioFxCats'),
  studioTransitionCats: $('studioTransitionCats'),
  studioMotionCats: $('studioMotionCats'),
  studioMotionFx: $('studioMotionFx'),
  studioMotionCount: $('studioMotionCount'),
  studioAudioFxCount: $('studioAudioFxCount'),
  studioTextInput: $('studioTextInput'),
  studioTextPosition: $('studioTextPosition'),
  studioTextScale: $('studioTextScale'),
  studioTextStart: $('studioTextStart'),
  studioTextDuration: $('studioTextDuration'),
  studioTextStylesGrid: $('studioTextStylesGrid'),
  studioAddTextBtn: $('studioAddTextBtn'),
  studioImportTemplate: $('studioImportTemplate'),
  studioScriptTemplate: $('studioScriptTemplate'),
  studioTemplateActiveBadge: $('studioTemplateActiveBadge'),
  studioTemplateSearch: $('studioTemplateSearch'),
  studioTemplateCats: $('studioTemplateCats'),
  studioTemplateGrid: $('studioTemplateGrid'),
  studioCaptionCount: $('studioCaptionCount'),
  studioCaptionStyle: $('studioCaptionStyle'),
  studioCaptionText: $('studioCaptionText'),
  studioGenCaptionsBtn: $('studioGenCaptionsBtn'),
  studioBrollStart: $('studioBrollStart'),
  studioBrollDuration: $('studioBrollDuration'),
  studioBrollLayout: $('studioBrollLayout'),
  studioBrollPrompt: $('studioBrollPrompt'),
  studioAddBrollAiBtn: $('studioAddBrollAiBtn'),
  studioUploadBrollBtn: $('studioUploadBrollBtn'),
  studioBrollFileInput: $('studioBrollFileInput'),
  studioEditFirst: $('studioEditFirst'),
  studioDoneRenderBtn: $('studioDoneRenderBtn'),
  studioTextList: $('studioTextList'),
  studioTextCount: $('studioTextCount'),
  studioFxOverlayLayer: $('studioFxOverlayLayer'),
  studioTextOverlayLayer: $('studioTextOverlayLayer'),
  studioVizEnable: $('studioVizEnable'),
  studioVizKickMode: $('studioVizKickMode'),
  studioVizColor: $('studioVizColor'),
  studioVizLoopMode: $('studioVizLoopMode'),
  studioVizLoopSec: $('studioVizLoopSec'),
  studioVizSensitivity: $('studioVizSensitivity'),
  studioVizSensVal: $('studioVizSensVal'),
  studioVizUploadBtn: $('studioVizUploadBtn'),
  studioVizImgFiles: $('studioVizImgFiles'),
  studioVizPreviewBtn: $('studioVizPreviewBtn'),
  studioVizSearch: $('studioVizSearch'),
  studioVizCats: $('studioVizCats'),
  studioVizGrid: $('studioVizGrid'),
  studioVizRenderBtn: $('studioVizRenderBtn'),
  studioVizState: $('studioVizState'),
  studioCppState: $('studioCppState'),
  studioCppPreset: $('studioCppPreset'),
  studioCppRes: $('studioCppRes'),
  studioCppFps: $('studioCppFps'),
  studioCppDuration: $('studioCppDuration'),
  studioCppCode: $('studioCppCode'),
  studioCppRenderBtn: $('studioCppRenderBtn'),
  studioCppTimelineBtn: $('studioCppTimelineBtn'),
  studioCppNote: $('studioCppNote'),
  studioCppResultBox: $('studioCppResultBox'),
  studioCppPreview: $('studioCppPreview'),
  studioLayoutBtn: $('studioLayoutBtn'),
  studioLayoutMenu: $('studioLayoutMenu'),
  studioTogglePanel: $('studioTogglePanel'),
  studioResetLayout: $('studioResetLayout'),
  studioLockBtn: $('studioLockBtn'),
  studioExitBtn: $('studioExitBtn'),
  studioPanelResizer: $('studioPanelResizer'),
  studioTimelineResizer: $('studioTimelineResizer'),
  studioSceneCount: $('studioSceneCount'),
  studioResumeBtn: $('studioResumeBtn'),
  studioStopBtn: $('studioStopBtn'),
  studioDeleteJobBtn: $('studioDeleteJobBtn'),
  studioDone: $('studioDone'),
  studioRemaining: $('studioRemaining'),
  studioPreset: $('studioPreset'),
  studioPresetGrid: $('studioPresetGrid'),
  studioPresetName: $('studioPresetName'),
  studioTransition: $('studioTransition'),
  studioBpm: $('studioBpm'),
  studioFx: $('studioFx'),
  studioFxCount: $('studioFxCount'),
  studioTransitions: $('studioTransitions'),
  studioTransitionCount: $('studioTransitionCount'),
  studioVisualizers: $('studioVisualizers'),
  studioAudioFx: $('studioAudioFx'),
  studioRender: $('studioRender'),
  studioRenderNote: $('studioRenderNote'),
  ffmpegBtn: $('ffmpegBtn'),
  ffmpegModal: $('ffmpegModal'),
  closeFfmpeg: $('closeFfmpeg'),
  ffmpegStatusText: $('ffmpegStatusText'),
  ffmpegOperation: $('ffmpegOperation'),
  ffmpegOutputName: $('ffmpegOutputName'),
  ffmpegInput: $('ffmpegInput'),
  ffmpegMergeFields: $('ffmpegMergeFields'),
  ffmpegMergeInputs: $('ffmpegMergeInputs'),
  ffmpegAudioFields: $('ffmpegAudioFields'),
  ffmpegAudioInput: $('ffmpegAudioInput'),
  ffmpegStart: $('ffmpegStart'),
  ffmpegDuration: $('ffmpegDuration'),
  ffmpegWidth: $('ffmpegWidth'),
  ffmpegHeight: $('ffmpegHeight'),
  ffmpegOutputFolder: $('ffmpegOutputFolder'),
  ffmpegJobs: $('ffmpegJobs'),
  chooseVideoBtn: $('chooseVideoBtn'),
  chooseClipsBtn: $('chooseClipsBtn'),
  chooseAudioBtn: $('chooseAudioBtn'),
  chooseOutputFolderBtn: $('chooseOutputFolderBtn'),
  runFfmpeg: $('runFfmpeg'),
  botName: $('botName'),
  botRoot: $('botRoot'),
  botPrompt: $('botPrompt'),
  botDate: $('botDate'),
  botTime: $('botTime'),
  botRepeat: $('botRepeat'),
  addBot: $('addBot'),
  runAllBots: $('runAllBots'),
  botList: $('botList'),
  newChatBtn: $('newChatBtn'),
  brand: $('brand'),
  menuBtn: $('menuBtn'),
  collapseBtn: $('collapseBtn'),
  settingsBtn: $('settingsBtn'),
  topSettingsBtn: $('topSettingsBtn'),
  bannerBtn: $('bannerBtn'),
  keyBanner: $('keyBanner'),
  statusDot: $('statusDot'),
  keyLabel: $('keyLabel'),
  topbarTitle: $('topbarTitle'),
  exportBtn: $('exportBtn'),
  modal: $('settingsModal'),
  closeSettings: $('closeSettings'),
  apiKeyInput: $('apiKeyInput'),
  apiKeyProvider: $('apiKeyProvider'),
  imageProviderSelect: $('imageProviderSelect'),
  imageRatioSelect: $('imageRatioSelect'),
  videoProviderSelect: $('videoProviderSelect'),
  videoModeSelect: $('videoModeSelect'),
  cfAccountInput: $('cfAccountInput'),
  cfTokenInput: $('cfTokenInput'),
  testCloudflareBtn: $('testCloudflareBtn'),
  cloudflareTestResult: $('cloudflareTestResult'),
  hfTokenInput: $('hfTokenInput'),
  geminiTokenInput: $('geminiTokenInput'),
  grokKeyInput: $('grokKeyInput'),
  agnesKeyInput: $('agnesKeyInput'),
  nvidiaTokenInput: $('nvidiaTokenInput'),
  mediaVaultProvider: $('mediaVaultProvider'),
  mediaVaultLabel: $('mediaVaultLabel'),
  mediaVaultKey: $('mediaVaultKey'),
  mediaVaultBaseUrl: $('mediaVaultBaseUrl'),
  mediaVaultModels: $('mediaVaultModels'),
  mediaVaultKind: $('mediaVaultKind'),
  mediaVaultAddBtn: $('mediaVaultAddBtn'),
  mediaVaultScanBtn: $('mediaVaultScanBtn'),
  mediaVaultList: $('mediaVaultList'),
  mediaVaultCount: $('mediaVaultCount'),
  imageModelSelect: $('imageModelSelect'),
  videoModelSelect: $('videoModelSelect'),
  videoRatioSelect: $('videoRatioSelect'),
  videoDurationSelect: $('videoDurationSelect'),
  videoLengthSelect: $('videoLengthSelect'),
  sceneCountSelect: $('sceneCountSelect'),
  songPath: $('songPath'),
  chooseSongBtn: $('chooseSongBtn'),
  lyricsInput: $('lyricsInput'),
  voiceInput: $('voiceInput'),
  voicePreset: $('voicePreset'),
  narrationToggle: $('narrationToggle'),
  autoModeToggle: $('autoModeToggle'),
  soundToggle: $('soundToggle'),
  modelInput: $('modelInput'),
  modelOptions: $('modelOptions'),
  modelFilter: $('modelFilter'),
  modelList: $('modelList'),
  modelCount: $('modelCount'),
  providerSelect: $('providerSelect'),
  baseUrlInput: $('baseUrlInput'),
  tempInput: $('tempInput'),
  tempValue: $('tempValue'),
  systemInput: $('systemInput'),
  saveSettings: $('saveSettings'),
  clearAllBtn: $('clearAllBtn'),
  browserLoginBtn: $('browserLoginBtn'),
  bingSyncBtn: $('bingSyncBtn'),
  bingSyncField: $('bingSyncField'),
  puterLoginBtn: $('puterLoginBtn'),
  toast: $('toast'),
};

const TOP_MODELS = [
  'minimaxai/minimax-m3.1-flash',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'google/gemma-4-31b-it',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  'z-ai/glm-5.3-flash',
  'stepfun-ai/step-5-preview',
  'moonshotai/kimi-k3.1-pro',
  'mistralai/mistral-large-4-1t-a52b',
  'google/gemma-3-12b-it',
];

const TIER_FALLBACK = [
  { id: 'auto', label: 'Auto', hint: 'Picks the best model' },
  { id: 'fast', label: 'Fast', hint: 'Quick everyday answers' },
  { id: 'expert', label: 'Expert', hint: 'Deeper reasoning' },
  { id: 'heavy', label: 'Heavy', hint: 'Hardest problems' },
];

const PROVIDERS = {
  nvidia: { base: 'https://integrate.api.nvidia.com/v1', model: 'minimaxai/minimax-m3.1-flash' },
  minimax: { base: 'https://api.minimax.io/v1', model: 'MiniMax-M2.1' },
  openrouter: { base: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct' },
  groq: { base: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b' },
  local: { base: 'http://localhost:11434/v1', model: 'qwen2.5-coder:7b' },
  custom: { base: 'http://localhost:11434/v1', model: '' },
};

// Sirf FREE model ids — paid wale (Kling/Seedance/Veo) catalog me nahi hain.
const MEDIA_FALLBACK = {
  image: [
    { id: 'auto', title: 'Provider default', note: 'Auto · best free provider', provider: 'auto', status: 'works' },
    { id: 'gemini-2.5-flash-image', title: 'Gemini 2.5 Flash Image', note: 'Google AI Studio · free API · fast', provider: 'gemini', status: 'works' },
    { id: 'imagen-3.0-generate-002', title: 'Gemini Imagen 3', note: 'Google AI Studio · high quality', provider: 'gemini', status: 'works' },
    { id: 'agnes-image-2.5-flash', title: 'Agnes image 2.5 flash', note: 'Agnes.ai · free API · 1K–4K', provider: 'agnes', status: 'works' },
    { id: 'black-forest-labs/flux.1-schnell', title: 'FLUX.1 Schnell', note: 'NVIDIA NIM · free · fastest (~4s)', provider: 'nvidia', status: 'works' },
    { id: 'black-forest-labs/flux-3-image-klein', title: 'FLUX 3 Image Klein', note: 'NVIDIA NIM · free · ~5s', provider: 'nvidia', status: 'works' },
    { id: 'black-forest-labs/flux.2-klein-4b', title: 'FLUX.2 Klein 4B', note: 'NVIDIA NIM · free · ~4s', provider: 'nvidia', status: 'works' },
    { id: 'qwen/qwen-image', title: 'Qwen-Image', note: 'NVIDIA NIM · free · 🔒 key me enable karo', provider: 'nvidia', status: 'locked' },
    { id: 'qwen/qwen-image-edit', title: 'Qwen-Image-Edit', note: 'NVIDIA NIM · free · 🔒 key me enable karo', provider: 'nvidia', status: 'locked' },
    { id: 'nvidia/qwen-image-edit-nvpcb-ovsl2sl', title: 'Qwen Image Edit NVPCB', note: 'NVIDIA NIM · free · 🔒 key me enable karo', provider: 'nvidia', status: 'locked' },
    { id: 'stabilityai/stable-diffusion-3.5-large', title: 'SD 3.5 Large', note: 'NVIDIA NIM · free · 🔒 key me enable karo', provider: 'nvidia', status: 'locked' },
    { id: 'nvidia/cosmos3-nano', title: 'Cosmos 3 Nano (image)', note: 'NVIDIA NIM · free · 🔒 key me enable karo', provider: 'nvidia', status: 'locked' },
    { id: 'local:sd-turbo-16x9', title: 'SD-Turbo 16:9 (Offline 12GB RAM)', note: '100% offline · 16:9 HD · 2-step fast · no API key', provider: 'local_sd', status: 'works' },
    { id: 'local:small-sd-16x9', title: 'Small-SD 16:9 (Offline Low-RAM)', note: '100% offline · 16:9 HD · lightest (~2.8GB RAM)', provider: 'local_sd', status: 'works' },
    { id: 'local:a1111-16x9', title: 'Local WebUI SD (127.0.0.1:7860)', note: 'Offline Automatic1111 / Forge API · 16:9', provider: 'local_sd', status: 'works' },
  ],
  video: [
    { id: 'ltx', title: 'LTX-Video', note: 'GitHub/HF space · free · no key · text→video', provider: 'ltx', status: 'works' },
    { id: 'ltx-image', title: 'LTX-Video Image Motion', note: 'free · no key · har scene ki image ko AI motion', provider: 'ltx', status: 'works' },
    { id: 'grok-imagine-video-1.5', title: 'Grok Imagine Video', note: 'xAI · aapki key · 1080p clips', provider: 'grok', status: 'locked' },
    { id: 'veo-3.1-generate-preview', title: 'Gemini Veo 3.1', note: 'Google AI Studio · aapki key · 720p', provider: 'gemini', status: 'locked' },
    { id: 'agnes-video-v2.5', title: 'Agnes video v2.5', note: 'Agnes.ai · free API · async task', provider: 'agnes', status: 'works' },
    { id: 'nvidia/cosmos3-nano', title: 'Cosmos 3 Nano', note: 'NVIDIA NIM · text→video · 🔒 key me enable karo', provider: 'nvidia', status: 'locked' },
    { id: 'wan-ai/wan2.2-animate-2-14b', title: 'Wan 2.2 Animate', note: 'NVIDIA · self-hosted only · hosted API nahi', provider: 'nvidia', status: 'locked' },
    { id: 'arena', title: 'Arena.ai Max', note: 'free credits · login once', provider: 'arena', status: 'works' },
  ],
};

// Purane saved paid model ids (Kling/Seedance/Veo) hatao — sirf FREE.
const PAID_MEDIA_MODELS = new Set([
  'kwaivgi/kling-v4.0-flash', 'bytedance/seedance-2.5-flash',
  'lightricks/ltx-2.5-pro', 'google/veo-3.1-fast',
]);

const DEFAULT_SETTINGS = {
  apiKey: '',
  apiKeys: {},
  providerModels: {},
  mediaModels: { image: 'black-forest-labs/flux.2-klein-4b', video: 'ltx' },
  mediaCredentials: {
    cloudflareAccount: '', cloudflareToken: '', hfToken: '', geminiToken: '', grokKey: '',
    agnesKey: '', nvidiaToken: '',
  },
  mediaKeyVault: {
    nvidia: [], gemini: [], agnes: [], openrouter: [], together: [], siliconflow: [],
    fireworks: [], openai: [], fal: [], replicate: [], stability: [], huggingface: [],
    grok: [], cloudflare: [], custom: [],
  },
  // Chat se video banate waqt kaunsa mode chalega: images | ai | edit.
  videoCreationMode: 'images',
  imageProvider: 'nvidia',
  imageProviderManual: true,
  imageRatio: '16:9',
  videoProvider: 'auto',
  provider: 'nvidia',
  baseUrl: PROVIDERS.nvidia.base,
  customModel: '',
  temperature: 0.7,
  system: '',
  tier: 'auto',
  videoRatio: '16:9',
  videoDuration: 5,
  videoLengthSeconds: 360,
  videoSceneCount: 'auto',
  songPath: '',
  lyrics: '',
  voice: 'auto',
  narration: true,
  autoMode: true,
  soundEnabled: true,
  codingFolder: '',
  // Unified Antigravity chat: Coding toggle default OFF; code tabhi likhe jab user Coding ON kare.
  modes: { agent: false, think: false, search: false, imagine: false, video: false, fun: false },
};

let chats = readJson(CHATS_KEY, []).filter((chat) => !deletedChatIds.has(String(chat?.id)));
const storedSettings = readJson(SETTINGS_KEY, {});
let settings = { ...DEFAULT_SETTINGS, ...storedSettings };
settings.modes = { ...DEFAULT_SETTINGS.modes, ...(storedSettings.modes || {}) };
if (!localStorage.getItem('nova.unifiedChat.v1')) {
  settings.modes.agent = false;
  settings.modes.imagine = false;
  settings.modes.video = false;
  localStorage.setItem('nova.unifiedChat.v1', '1');
}
// Purana "6 scenes" wala saved option ab 3/5 min videos ke liye auto ho jata hai.
const legacySceneCount = Number(settings.videoSceneCount) || 0;
if (legacySceneCount > 0 && legacySceneCount < 20) settings.videoSceneCount = 'auto';
settings.apiKeys = { ...DEFAULT_SETTINGS.apiKeys, ...(storedSettings.apiKeys || {}) };
settings.providerModels = { ...DEFAULT_SETTINGS.providerModels, ...(storedSettings.providerModels || {}) };
settings.mediaModels = { ...DEFAULT_SETTINGS.mediaModels, ...(storedSettings.mediaModels || {}) };
// Purane paid model ids (Kling/Seedance/Veo) hatao — sirf FREE models.
if (PAID_MEDIA_MODELS.has(String(settings.mediaModels.video || ''))) settings.mediaModels.video = 'ltx';
if (PAID_MEDIA_MODELS.has(String(settings.mediaModels.image || ''))) settings.mediaModels.image = 'auto';
// Purane generic 'flux' ya 'auto' default ko verified fast FLUX.2 Klein 4B par shift (user khud badal sakta hai).
if (String(settings.mediaModels.image || '') === 'flux' || !String(settings.mediaModels.image || '').trim()) {
  settings.mediaModels.image = 'black-forest-labs/flux.2-klein-4b';
}
if (!localStorage.getItem('nova.defaultFlux2Klein.v1')) {
  if (!settings.mediaModels.image || settings.mediaModels.image === 'auto' || /pollinations/i.test(settings.mediaModels.image)) {
    settings.mediaModels.image = 'black-forest-labs/flux.2-klein-4b';
    settings.imageProvider = 'nvidia';
    settings.imageProviderManual = true;
  }
  localStorage.setItem('nova.defaultFlux2Klein.v1', '1');
}
if (settings.provider === 'pollinations') settings.provider = 'nvidia';
if (settings.imageProvider === 'pollinations') settings.imageProvider = 'nvidia';
if (!String(settings.mediaModels.video || '').trim()) settings.mediaModels.video = 'ltx';
settings.mediaCredentials = { ...DEFAULT_SETTINGS.mediaCredentials, ...(storedSettings.mediaCredentials || {}) };
settings.mediaKeyVault = { ...DEFAULT_SETTINGS.mediaKeyVault, ...(storedSettings.mediaKeyVault || {}) };
for (const p of Object.keys(DEFAULT_SETTINGS.mediaKeyVault)) {
  if (!Array.isArray(settings.mediaKeyVault[p])) settings.mediaKeyVault[p] = [];
}
// Purana default SAPI voice tha — naya default natural AI narration hai.
if (!settings.voice || settings.voice === 'Microsoft Hazel Desktop') settings.voice = 'auto';

// Migrate older/incorrect model IDs and stale toggles from previous versions.
let needsSettingsSave = false;
// Purana 1-minute default ab kabhi 6-min story ko chhota nahi karega.
if (!storedSettings.videoLengthSeconds || Number(settings.videoLengthSeconds) === 60) {
  settings.videoLengthSeconds = 360;
  needsSettingsSave = true;
}
// Purane saved settings me ye field nahi tha — default Image mode.
if (!['images', 'ai', 'edit'].includes(String(settings.videoCreationMode || ''))) {
  settings.videoCreationMode = 'images';
  needsSettingsSave = true;
}
if (!settings.apiKeys[settings.provider] && settings.apiKey) {
  settings.apiKeys[settings.provider] = settings.apiKey;
  needsSettingsSave = true;
}
if (storedSettings.mediaKey) {
  delete settings.mediaKey;
  needsSettingsSave = true;
}
if (settings.apiKeys?.pollinations) {
  delete settings.apiKeys.pollinations;
  needsSettingsSave = true;
}
if (!settings.providerModels[settings.provider] && settings.customModel) {
  settings.providerModels[settings.provider] = settings.customModel;
  needsSettingsSave = true;
}
if (settings.customModel === 'MiniMax-M3.1-Flash') {
  settings.customModel = PROVIDERS.nvidia.model;
  settings.modes.imagine = false;
  needsSettingsSave = true;
}
if (storedSettings.modes?.imagine && storedSettings.modes?.agent === undefined) {
  settings.modes.imagine = false;
  settings.modes.agent = true;
  needsSettingsSave = true;
}
if (!settings.baseUrl) {
  settings.baseUrl = PROVIDERS[settings.provider]?.base || PROVIDERS.nvidia.base;
  needsSettingsSave = true;
}
syncActiveKey();
if (needsSettingsSave) localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

let activeId = null;
let availableModels = [];
let modelLoadError = '';
let allowedFolders = [];
let serverConfig = { tiers: TIER_FALLBACK, hasServerKey: false, features: {} };
let mediaCatalog = { image: MEDIA_FALLBACK.image, video: MEDIA_FALLBACK.video };
let mediaModelListenersReady = false;
let mediaJobs = [];
let ffmpegJobs = [];
let ffmpegAvailable = false;
const nativeRequests = new Map();
let nativeRequestSeq = 0;
const mediaRendering = new Set();
const notifiedJobs = new Set();
const cancelledJobs = new Set();
const renderQueue = [];
let renderingQueue = false;
let stream = null;
let audioContext = null;
let notifiedFfmpegJobs = new Set();
let ffmpegNotifyReady = false;
let attachments = [];
let paintQueued = false;
let modelLoadTimer = null;
let mediaCredentialsTimer = null;
let recognition = null;

/* --------------------------------- utils --------------------------------- */

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // Storage full — purani chats/attachments hatao aur dubara try karo.
    if (key === CHATS_KEY && shrinkChatsForStorage(value)) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        toast('Storage full tha — purani attachments hata di gayin');
        return true;
      } catch {
        /* ab bhi nahi hua */
      }
    }
    toast('Storage is full — oldest attachments were not saved');
    return false;
  }
}

// localStorage quota cross hone se pehle: sabse purani chats ke bhaari data URLs hatao,
// phir zaroorat padne par sabse purani chats delete karo (naya data bachana hai).
function shrinkChatsForStorage(list) {
  const chatsToTrim = Array.isArray(list) ? list : chats;
  // 1) Purani chats me se base64 image data hatao (file URLs safe rehte hain).
  for (let index = 0; index < chatsToTrim.length - 2; index += 1) {
    const chat = chatsToTrim[index];
    for (const message of chat?.messages || []) {
      if (message.kind === 'image' && Array.isArray(message.images)) {
        message.images = message.images.filter((item) => !String(item).startsWith('data:'));
        if (!message.images.length) message.images = [];
        if (String(message.url || '').startsWith('data:')) message.url = message.images[0] || '';
      }
    }
  }
  // 2) Fir bhi na bane to sabse purani chat hatao.
  let guard = 0;
  while (chatsToTrim.length > 1 && guard < 200) {
    try {
      localStorage.setItem(CHATS_KEY, JSON.stringify(chatsToTrim));
      return true;
    } catch {
      chatsToTrim.shift();
      guard += 1;
    }
  }
  return false;
}

for (const id of readJson(DELETED_JOBS_KEY, [])) cancelledJobs.add(String(id));

function rememberDeletedJob(jobId) {
  if (!jobId) return;
  cancelledJobs.add(String(jobId));
  writeJson(DELETED_JOBS_KEY, [...cancelledJobs].slice(-500));
}

function rememberDeletedChat(chatId) {
  if (!chatId) return;
  deletedChatIds.add(String(chatId));
  writeJson(DELETED_CHATS_KEY, [...deletedChatIds].slice(-500));
}

// Purani chats me base64 (data:) images thi → unhe server me file bana kar URL se replace karo.
// Isse localStorage halka hota hai aur "Storage is full" error dobara nahi aata.
async function migrateStoredMedia() {
  const pending = [];
  for (const chat of chats) {
    for (const message of chat?.messages || []) {
      if (message.kind !== 'image') continue;
      const images = Array.isArray(message.images) ? message.images : [];
      for (const item of images) {
        if (String(item || '').startsWith('data:')) pending.push({ message, item });
      }
      if (String(message.url || '').startsWith('data:')) pending.push({ message, urlOnly: true });
    }
  }
  if (!pending.length) return;
  let migrated = 0;
  for (const entry of pending.slice(0, 30)) {
    try {
      const response = await fetch('/api/media-save', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dataUrl: entry.urlOnly ? entry.message.url : entry.item, kind: 'image' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.url) continue;
      if (entry.urlOnly) {
        entry.message.url = data.url;
      } else {
        entry.message.images = (entry.message.images || []).map((item) => (item === entry.item ? data.url : item));
        if (entry.message.url === entry.item) entry.message.url = data.url;
      }
      migrated += 1;
    } catch {
      /* server offline — agli baar try hoga */
    }
  }
  if (migrated) {
    saveChats();
    renderMessages();
    toast(`${migrated} image server me save ho gayi — storage halka`);
  }
}

const saveChats = () => {
  writeJson(CHATS_KEY, chats);
  scheduleCloudPush();
};
const saveSettings = () => writeJson(SETTINGS_KEY, settings);
function syncActiveKey() {
  settings.apiKey = settings.apiKeys?.[settings.provider] || '';
}
function syncActiveModel() {
  if (settings.customModel) settings.providerModels[settings.provider] = settings.customModel;
}
const uid = () => `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
const appIsLocal = /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
const activeChat = () => chats.find((c) => c.id === activeId) || null;
const busy = () => Boolean(stream);

function unlockAudio() {
  if (settings.soundEnabled === false) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioContext) audioContext = new AudioCtx();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  } catch {
    /* audio optional */
  }
}

function playCompletionSound(kind = 'done') {
  if (settings.soundEnabled === false) return;
  try {
    unlockAudio();
    if (!audioContext) return;
    const now = audioContext.currentTime;
    const notes = kind === 'error' ? [392, 311] : [523.25, 659.25, 783.99];
    notes.forEach((frequency, index) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const start = now + index * 0.13;
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(kind === 'error' ? 0.12 : 0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.32);
    });
  } catch {
    /* notifications are optional */
  }
}

function shortModel(id = '') {
  const name = id.split('/').pop() || id;
  return name.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\s+/g, ' ').trim();
}

/* -------------------------------- markdown -------------------------------- */

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[ch];
  });
}

function inlineMd(escaped) {
  return escaped
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

function codeBlock(code, lang) {
  return (
    '<div class="code-block">' +
    `<div class="code-head"><span>${escapeHtml(lang || 'code')}</span>` +
    '<button class="copy-code" type="button">Copy</button></div>' +
    `<pre><code>${escapeHtml(code)}</code></pre></div>`
  );
}

const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/;

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function renderMarkdown(source) {
  const lines = String(source).replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let paragraph = [];
  let listTag = null;
  let i = 0;

  const flushParagraph = () => {
    if (paragraph.length) {
      html += `<p>${inlineMd(escapeHtml(paragraph.join(' ')))}</p>`;
      paragraph = [];
    }
  };
  const closeList = () => {
    if (listTag) {
      html += `</${listTag}>`;
      listTag = null;
    }
  };

  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*```/.test(line)) {
      flushParagraph();
      closeList();
      const lang = line.replace(/^\s*```/, '').trim();
      let code = '';
      i += 1;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        code += `${lines[i]}\n`;
        i += 1;
      }
      i += 1;
      html += codeBlock(code.replace(/\n$/, ''), lang);
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      flushParagraph();
      closeList();
      const head = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      html += '<table><thead><tr>';
      html += head.map((cell) => `<th>${inlineMd(escapeHtml(cell))}</th>`).join('');
      html += '</tr></thead><tbody>';
      for (const row of rows) {
        html += `<tr>${head.map((_, index) => `<td>${inlineMd(escapeHtml(row[index] || ''))}</td>`).join('')}</tr>`;
      }
      html += '</tbody></table>';
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      closeList();
      i += 1;
      continue;
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      closeList();
      const level = heading[1].length;
      html += `<h${level}>${inlineMd(escapeHtml(heading[2]))}</h${level}>`;
      i += 1;
      continue;
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      flushParagraph();
      closeList();
      html += '<hr>';
      i += 1;
      continue;
    }

    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || ordered) {
      flushParagraph();
      const tag = bullet ? 'ul' : 'ol';
      if (listTag !== tag) {
        closeList();
        html += `<${tag}>`;
        listTag = tag;
      }
      html += `<li>${inlineMd(escapeHtml((bullet || ordered)[1]))}</li>`;
      i += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      flushParagraph();
      closeList();
      const quote = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      html += `<blockquote>${renderMarkdown(quote.join('\n'))}</blockquote>`;
      continue;
    }

    paragraph.push(line);
    i += 1;
  }

  flushParagraph();
  closeList();
  return html;
}

/* -------------------------------- sidebar -------------------------------- */

function groupLabel(ts) {
  const day = 86_400_000;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ts >= startOfToday) return 'Today';
  if (ts >= startOfToday - day) return 'Yesterday';
  if (ts >= startOfToday - 7 * day) return 'Previous 7 days';
  return 'Older';
}

function matchesSearch(chat, query) {
  if (!query) return true;
  const needle = query.toLowerCase();
  if ((chat.title || '').toLowerCase().includes(needle)) return true;
  return chat.messages.some((m) =>
    [m.content, m.prompt, m.job?.prompt, m.job?.step, m.error].some((value) =>
      String(value || '').toLowerCase().includes(needle),
    ),
  );
}

function renderSidebar() {
  const query = els.chatSearch.value.trim();
  els.chatList.replaceChildren();

  const visible = chats.filter((chat) => matchesSearch(chat, query));
  if (!visible.length) {
    const empty = document.createElement('p');
    empty.className = 'list-empty';
    empty.textContent = query ? 'No matching chats.' : 'No chats yet.';
    els.chatList.append(empty);
    return;
  }

  let currentGroup = '';
  for (const chat of visible) {
    const group = groupLabel(chat.updatedAt || chat.createdAt || 0);
    if (group !== currentGroup) {
      currentGroup = group;
      const label = document.createElement('div');
      label.className = 'group-label';
      label.textContent = group;
      els.chatList.append(label);
    }

    const item = document.createElement('div');
    item.className = `chat-item${chat.id === activeId ? ' active' : ''}`;
    item.tabIndex = 0;
    item.setAttribute('role', 'button');

    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = chat.title || 'New chat';
    item.append(title);

    const del = document.createElement('button');
    del.className = 'del';
    del.type = 'button';
    del.title = 'Delete chat';
    del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    del.addEventListener('click', (event) => {
      event.stopPropagation();
      deleteChat(chat.id);
    });
    item.append(del);

    const open = () => selectChat(chat.id);
    item.addEventListener('click', open);
    item.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    });
    els.chatList.append(item);
  }
}

/* -------------------------------- messages -------------------------------- */

function metaRow(message, isLast) {
  const meta = document.createElement('div');
  meta.className = 'msg-meta';
  meta.innerHTML =
    '<span class="nova-mark" aria-label="Nova" title="Nova">' +
    '<svg viewBox="0 0 32 32" aria-hidden="true">' +
    '<rect width="32" height="32" rx="9" fill="currentColor" />' +
    '<path d="M10 23V9l12 14V9" stroke="#0b0b0c" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round" />' +
    '</svg></span><strong class="brand-name">Nova</strong>';

  if (message.model) {
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = shortModel(message.model);
    meta.append(badge);
  }
  if (message.modes?.agent) {
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = 'Agent';
    meta.append(badge);
  }
  if (message.modes?.search) {
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = 'Web';
    meta.append(badge);
  }
  if (message.modes?.think) {
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = 'Think';
    meta.append(badge);
  }
  if (message.modes?.fun) {
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = 'Fun';
    meta.append(badge);
  }
  const isWorking = Boolean(message.pending || message.streaming);
  const elapsedSec = message.ts
    ? Math.max(0, Math.round(((message.finishedTs || Date.now()) - message.ts) / 1000))
    : 0;
  if (isWorking) {
    const pill = document.createElement('span');
    pill.className = 'nova-work-pill working';
    const dot = document.createElement('span');
    dot.className = 'nova-work-dot';
    const txt = document.createElement('span');
    txt.textContent = `Working… · ${elapsedSec}s`;
    pill.append(dot, txt);
    meta.append(pill);
  } else if (message.error) {
    const pill = document.createElement('span');
    pill.className = 'nova-work-pill stopped';
    pill.textContent = '✕ Stopped / Error';
    meta.append(pill);
  } else if (message.modes?.agent || message.tools?.length || message.steps?.length || message.sunoClips?.length || message.agentAudios?.length) {
    const pill = document.createElement('span');
    pill.className = 'nova-work-pill done';
    pill.textContent = elapsedSec ? `✓ Done (${elapsedSec}s)` : '✓ Done';
    meta.append(pill);
  }
  return meta;
}

function workStatusBannerEl(message) {
  if (!message.pending && !message.streaming) return null;
  const runningTool = [...(message.tools || [])].reverse().find((t) => t.status === 'running');
  const lastStep = message.steps?.length ? message.steps[message.steps.length - 1] : '';
  const statusText = runningTool?.label || runningTool?.name || lastStep || (message.pending ? 'Soch raha hai & shuru kar raha hai…' : 'Jawab likh raha hai…');
  const elapsedSec = message.ts ? Math.max(0, Math.round((Date.now() - message.ts) / 1000)) : 0;

  const box = document.createElement('div');
  box.className = 'nova-work-banner';
  const dot = document.createElement('span');
  dot.className = 'nova-work-dot';
  const label = document.createElement('span');
  label.className = 'nova-work-banner-text';
  label.textContent = statusText;
  const tm = document.createElement('span');
  tm.className = 'nova-work-banner-time';
  tm.textContent = `${elapsedSec}s`;
  box.append(dot, label, tm);
  return box;
}

function sourcesEl(sources) {
  const details = document.createElement('details');
  details.className = 'sources';
  const summary = document.createElement('summary');
  summary.textContent = `Sources · ${sources.length}`;
  details.append(summary);

  const list = document.createElement('ol');
  for (const source of sources) {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = source.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = source.title || source.url;
    link.title = source.url;
    li.append(link);
    const snippet = document.createElement('span');
    snippet.className = 'src-url';
    snippet.textContent = source.snippet
      ? `${source.snippet.slice(0, 140)}${source.snippet.length > 140 ? '…' : ''}`
      : source.url;
    li.append(snippet);
    list.append(li);
  }
  details.append(list);
  return details;
}

function reasoningEl(text, open) {
  const details = document.createElement('details');
  details.className = 'reasoning';
  if (open) details.open = true;
  const summary = document.createElement('summary');
  summary.textContent = 'Thinking';
  const body = document.createElement('div');
  body.className = 'reasoning-body';
  body.textContent = text;
  details.append(summary, body);
  return details;
}

function agentTraceEl(message, open = Boolean(message.streaming)) {
  const steps = message.steps || [];
  const tools = message.tools || [];
  const files = message.agentFiles || [];
  const images = message.agentImages || [];
  if (!steps.length && !tools.length && !files.length && !images.length) return null;

  const details = document.createElement('details');
  details.className = 'agent-trace';
  details.open = open;

  const summary = document.createElement('summary');
  summary.textContent = `Agent · ${tools.length} ${tools.length === 1 ? 'action' : 'actions'}`;
  details.append(summary);

  const list = document.createElement('div');
  list.className = 'agent-trace-list';

  for (const step of steps) {
    const row = document.createElement('div');
    row.className = 'agent-step';
    row.textContent = step;
    list.append(row);
  }

  for (const tool of tools) {
    const row = document.createElement('div');
    row.className = `agent-tool${tool.status === 'running' ? ' running' : ''}`;

    const label = document.createElement('span');
    label.className = 'tool-label';
    label.textContent = `${tool.status === 'running' ? '◌' : '✓'} ${tool.label || tool.name}`;
    row.append(label);

    const detail = document.createElement('span');
    detail.className = 'tool-detail';
    detail.textContent = tool.result
      ? tool.result.slice(0, 220)
      : JSON.stringify(tool.args || {}).slice(0, 180);
    row.append(detail);
    list.append(row);
  }

  for (const file of files) {
    const link = document.createElement('a');
    link.className = 'agent-artifact';
    link.href = file.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = `📄 ${file.path}`;
    list.append(link);
  }

  for (const url of images) {
    const link = document.createElement('a');
    link.className = 'agent-artifact';
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = '🖼 View generated image';
    list.append(link);
  }

  details.append(list);
  return details;
}

function playerControls(video, jobId = '') {
  const row = document.createElement('div');
  row.className = 'video-controls';
  const icons = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M11 7V3L4 9l7 6v-4a6 6 0 1 1-6 6" /></svg>',
    forward: '<svg viewBox="0 0 24 24"><path d="M13 7V3l7 6-7 6v-4a6 6 0 1 0 6 6" /></svg>',
    volume: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zM17 9l4 6M21 9l-4 6" /></svg>',
    muted: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zM17 10l4 4M21 10l-4 4" /></svg>',
    full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>',
    open: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>',
  };
  const iconButton = (key, title, handler) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'video-control-btn';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.innerHTML = icons[key];
    button.addEventListener('click', handler);
    return button;
  };

  const play = iconButton('play', 'Play / Pause', async () => {
    if (video.paused || video.ended) {
      try { await video.play(); } catch (err) { toast(err?.message || 'Video play nahi hua.'); }
    } else {
      video.pause();
    }
  });
  const back = iconButton('back', 'Reverse 5 seconds', () => {
    try { video.currentTime = Math.max(0, (video.currentTime || 0) - 5); } catch { /* ignore */ }
  });
  const forward = iconButton('forward', 'Forward 5 seconds', () => {
    try { video.currentTime = Math.min(video.duration || Infinity, (video.currentTime || 0) + 5); } catch { /* ignore */ }
  });
  const mute = iconButton('volume', 'Mute / Unmute', () => {
    video.muted = !video.muted;
    mute.innerHTML = video.muted ? icons.muted : icons.volume;
  });
  const full = iconButton('full', 'Full screen', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (video.requestFullscreen) await video.requestFullscreen();
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
      else window.open(video.currentSrc || video.src, '_blank');
    } catch (err) {
      toast(err?.message || 'Full screen unavailable — Open button se dekhein.');
    }
  });
  const open = iconButton('open', 'Open in system player', () => window.open(video.currentSrc || video.src, '_blank'));

  const ratio = document.createElement('select');
  ratio.className = 'video-ratio';
  ratio.title = 'Video ratio';
  ratio.setAttribute('aria-label', 'Video ratio');
  ratio.innerHTML = '<option value="fit">Fit</option><option value="16:9">16:9</option><option value="9:16">9:16</option><option value="fill">Fill</option>';
  ratio.addEventListener('change', () => {
    const value = ratio.value;
    video.style.objectFit = value === 'fill' ? 'fill' : 'contain';
    if (value === '16:9') {
      video.style.aspectRatio = '16 / 9';
      video.style.width = '100%';
      video.style.height = 'auto';
      video.style.maxHeight = '100%';
      video.style.maxWidth = '100%';
    } else if (value === '9:16') {
      video.style.aspectRatio = '9 / 16';
      video.style.width = 'auto';
      video.style.height = '100%';
      video.style.maxWidth = '100%';
    } else {
      video.style.aspectRatio = 'auto';
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.maxHeight = '';
      video.style.maxWidth = '';
    }
  });

  video.addEventListener('play', () => { play.innerHTML = icons.pause; });
  video.addEventListener('pause', () => { play.innerHTML = icons.play; });
  video.addEventListener('ended', () => { play.innerHTML = icons.play; });
  video.addEventListener('error', () => {
    const fallback = document.createElement('div');
    fallback.className = 'video-error';
    fallback.textContent = 'Is browser me video decode nahi hua — Open button se system player me chalayein.';
    if (!row.parentElement?.querySelector('.video-error')) row.before(fallback);
  });

  row.append(back, play, forward, ratio, mute, full, open);
  if (jobId) row.dataset.jobId = jobId;
  return row;
}

function jobCard(message) {
  const job = message.job || {};
  const card = document.createElement('div');
  card.className = 'job-card';

  const head = document.createElement('div');
  head.className = 'job-head';
  const title = document.createElement('strong');
  const typeLabel = { story: 'Story video', song: 'Song video', meme: 'Meme video', cartoon: 'Cartoon video' }[job.type] || 'Video';
  title.textContent = `${typeLabel} · ${job.ratio || '16:9'}`;
  const badge = document.createElement('span');
  badge.className = `job-badge ${job.status || 'queued'}`;
  badge.textContent = {
    queued: 'Queued',
    assets: 'Working',
    'awaiting-render': 'Render pending',
    rendering: 'Rendering',
    done: 'Ready',
    error: 'Error',
  }[job.status] || job.status || 'Queued';
  head.append(title, badge);
  card.append(head);

  const prompt = document.createElement('div');
  prompt.className = 'job-prompt';
  prompt.textContent = job.prompt || '';
  card.append(prompt);

  const bar = document.createElement('div');
  bar.className = 'job-progress';
  const fill = document.createElement('i');
  fill.style.width = `${Math.max(0, Math.min(100, Number(job.progress) || 0))}%`;
  bar.append(fill);
  card.append(bar);

  const status = document.createElement('div');
  status.className = 'job-status';
  status.textContent = job.error || job.step || 'Waiting…';
  card.append(status);

  // Arena CAPTCHA ("I am not a robot") — user ko seedha window kholne ka button do.
  if (/not a robot|captcha/i.test(String(job.error || job.step || ''))) {
    const captcha = document.createElement('div');
    captcha.className = 'job-status';
    const label = document.createElement('span');
    label.textContent = 'Arena.ai ka "I am not a robot" check solve karna hai — Chrome window me verify karke wapas aao.';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'ghost-btn';
    open.textContent = 'Open Arena window';
    open.addEventListener('click', () => arenaOpenWindow());
    captcha.append(label, open);
    card.append(captcha);
  }

  if (['queued', 'assets', 'awaiting-render', 'rendering'].includes(job.status)) {
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'ghost-btn';
    cancel.textContent = 'Cancel video';
    cancel.addEventListener('click', () => cancelMediaJob(job.id));
    card.append(cancel);
  }

  if (job.status === 'done' && job.output) {
    const url = `/workspace/${String(job.output).replace(/\\/g, '/')}`;
    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.dataset.jobId = job.id || '';
    video.src = url;
    card.append(video, playerControls(video, job.id));

    const actions = document.createElement('div');
    actions.className = 'image-caption';
    const open = document.createElement('a');
    open.href = url;
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    open.textContent = 'Open';
    const download = document.createElement('a');
    download.href = url;
    download.download = `nova-${job.id || Date.now()}.webm`;
    download.textContent = 'Download';
    actions.append(open, download);
    card.append(actions);
  }

  if (job.status === 'error' || job.status === 'awaiting-render') {
    const resume = async (imageProvider) => {
      try {
        const response = await fetch(`/api/media-jobs/${encodeURIComponent(job.id)}/retry`, {
          method: 'POST',
          headers: apiHeaders(),
          body: JSON.stringify(imageProvider ? { imageProvider } : {}),
        });
        const updated = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(updated.error || 'Resume nahi hua');
        applyJobUpdate(updated);
        toast(job.status === 'awaiting-render'
          ? 'Done! Final MP4 render start ho gaya hai.'
          : 'Video wahin se resume ho raha hai — purani images dobara nahi bani gi.');
      } catch (err) {
        toast(err.message || 'Resume nahi hua');
      }
    };
    const doneRow = document.createElement('div');
    doneRow.className = 'job-done-actions';
    if (job.status === 'awaiting-render') {
      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'job-done-btn';
      doneBtn.textContent = '✓ Done · Render MP4';
      doneBtn.addEventListener('click', () => resume());
      doneRow.append(doneBtn);
    } else {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'ghost-btn';
      retry.textContent = 'Resume from saved images';
      retry.addEventListener('click', () => resume());
      const stock = document.createElement('button');
      stock.type = 'button';
      stock.className = 'ghost-btn';
      stock.textContent = 'Resume with free stock';
      stock.addEventListener('click', () => resume('stock'));
      doneRow.append(retry, stock);
    }
    const studioBtn = document.createElement('button');
    studioBtn.type = 'button';
    studioBtn.className = 'ghost-btn';
    studioBtn.textContent = '🎬 Open in Timeline';
    studioBtn.addEventListener('click', () => {
      studioState.jobId = job.id;
      openStudio();
    });
    doneRow.append(studioBtn);
    card.append(doneRow);
  }

  return card;
}

function formatVideoModelLabel(modelId, providerId = '') {
  const cleanId = String(modelId || '').trim();
  const entry = cleanId ? mediaModelEntry('video', cleanId) : null;
  const title = entry?.title || (cleanId ? cleanId.split('/').pop() : 'LTX-Video');
  const prov = String(providerId || entry?.provider || '').trim();
  return prov && prov !== 'auto' ? `${title} · ${prov}` : title;
}

function videoCard(message) {
  const card = document.createElement('div');
  card.className = 'image-card video-card';
  const modelText = formatVideoModelLabel(
    message.model || settings.mediaModels?.video || 'ltx',
    message.provider || '',
  );

  if (message.status === 'error') {
    const fallback = document.createElement('div');
    fallback.className = 'image-fallback';
    fallback.textContent = message.error || 'Video generation failed. Check the Media key in Settings.';
    card.append(fallback);
  } else if (message.status === 'loading' || !message.url) {
    const loading = document.createElement('div');
    loading.className = 'video-loading';
    const spin = document.createElement('div');
    spin.textContent = '⏳ Mini AI video clip ban rahi hai…';
    const badge = document.createElement('span');
    badge.className = 'video-model-pill';
    badge.textContent = `🎬 ${modelText}`;
    loading.append(spin, badge);
    card.append(loading);
  } else {
    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = message.url;
    video.addEventListener('error', () => {
      const fallback = document.createElement('div');
      fallback.className = 'video-error';
      fallback.textContent = 'Video load nahi hua — Open button se system player me chalayein.';
      if (!card.querySelector('.video-error')) card.append(fallback);
    });
    card.append(video, playerControls(video));
  }

  const caption = document.createElement('div');
  caption.className = 'image-caption';
  const text = document.createElement('span');
  text.textContent = message.prompt || 'Generated video';
  caption.append(text);
  const pill = document.createElement('span');
  pill.className = 'video-model-pill';
  pill.title = `Generated with ${modelText}`;
  pill.textContent = `🎬 ${modelText}`;
  caption.append(pill);
  if (message.status !== 'error' && message.url) {
    const open = document.createElement('a');
    open.href = message.url;
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    open.textContent = 'Open';
    const download = document.createElement('a');
    download.href = message.url;
    download.download = `nova-video-${Date.now()}.mp4`;
    download.textContent = 'Download';
    caption.append(open, download);
  }
  card.append(caption);
  return card;
}

function imageCard(message, isLast) {
  const urls = Array.isArray(message.images) && message.images.length
    ? message.images
    : message.url
      ? [message.url]
      : [];
  const card = document.createElement('div');
  card.className = `image-card${urls.length > 1 ? ' multi' : ''}`;

  if (message.status === 'error') {
    const fallback = document.createElement('div');
    fallback.className = 'image-fallback';
    fallback.textContent = message.error || 'Image generation failed. Try again.';
    card.append(fallback);
  } else if (!urls.length) {
    const loading = document.createElement('div');
    loading.className = 'image-loading';
    loading.innerHTML =
      '<span class="image-spinner"></span>' +
      '<span class="image-loading-text">Processing your images…</span>' +
      '<span class="image-progress"><i></i></span>';
    card.append(loading);
  } else {
    const grid = document.createElement('div');
    grid.className = 'image-grid';
    urls.forEach((url, index) => {
      const item = document.createElement('div');
      item.className = 'image-item';

      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const img = document.createElement('img');
      img.alt = `${message.prompt || 'Generated image'} · ${index + 1}`;
      img.loading = 'lazy';
      img.src = url;
      if (message.status === 'loading') img.style.opacity = '0.35';
      img.addEventListener('load', () => {
        img.style.opacity = '1';
        if (message.status === 'loading') {
          message.status = 'done';
          saveChats();
        }
      });
      img.addEventListener('error', () => {
        img.style.opacity = '1';
        img.classList.add('image-broken');
        img.alt = 'Image load nahi hui';
      });
      link.append(img);
      item.append(link);

      const itemCaption = document.createElement('div');
      itemCaption.className = 'image-item-caption';
      if (urls.length > 1) {
        const num = document.createElement('span');
        num.textContent = `#${index + 1}`;
        itemCaption.append(num);
      }
      const open = document.createElement('a');
      open.href = url;
      open.target = '_blank';
      open.rel = 'noopener noreferrer';
      open.textContent = 'Open';
      itemCaption.append(open);
      const download = document.createElement('a');
      download.href = url;
      download.download = `nova-${message.seed || Date.now()}-${index + 1}.jpg`;
      download.textContent = 'Download';
      itemCaption.append(download);
      item.append(itemCaption);
      grid.append(item);
    });
    card.append(grid);
  }

  const caption = document.createElement('div');
  caption.className = 'image-caption';
  const text = document.createElement('span');
  text.textContent = message.prompt || 'Generated image';
  caption.append(text);

  if (message.status !== 'error' && urls.length) {
    const open = document.createElement('a');
    open.href = urls[0];
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    open.textContent = 'Open';
    caption.append(open);

    const download = document.createElement('a');
    download.href = urls[0];
    download.download = `nova-${message.seed || Date.now()}-1.jpg`;
    download.textContent = 'Download';
    caption.append(download);
  }

  card.append(caption);
  return card;
}

function messageCopyText(message) {
  const parts = [];
  if (message.content) parts.push(message.content);
  if (message.files?.length) parts.push(message.files.map((f) => `📎 ${f.name}`).join('  ·  '));
  const images = Array.isArray(message.images) && message.images.length
    ? message.images
    : message.url
      ? [message.url]
      : [];
  if (images.length) parts.push(images.join('\n'));
  return parts.join('\n').trim();
}

function messageActions(message, index, isLast, isUser = false) {
  const foot = document.createElement('div');
  foot.className = 'msg-foot';

  const text = messageCopyText(message);
  if (text) {
    const copy = document.createElement('button');
    copy.className = 'tool-btn';
    copy.type = 'button';
    copy.title = 'Copy full message';
    copy.innerHTML =
      '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>Copy';
    copy.addEventListener('click', async () => {
      await copyText(text);
      toast('Copied');
    });
    foot.append(copy);
  }

  if (!isUser && isLast && !busy() && !['image', 'video', 'job'].includes(message.kind)) {
    const regen = document.createElement('button');
    regen.className = 'tool-btn';
    regen.type = 'button';
    regen.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/></svg>Regenerate';
    regen.addEventListener('click', regenerate);
    foot.append(regen);
  }

  if (!isUser && !['image', 'video', 'job'].includes(message.kind)) {
    for (const [value, label, icon] of [
      ['up', 'Good response', '<path d="M7 21V9l4-6 2 1v6h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.6 21H7z"/><path d="M7 9H4v12h3"/>'],
      ['down', 'Bad response', '<path d="M17 3v12l-4 6-2-1v-6H5a2 2 0 0 1-2-2.3l1.4-7A2 2 0 0 1 6.4 3H17z"/><path d="M17 15h3V3h-3"/>'],
    ]) {
      const btn = document.createElement('button');
      btn.className = `tool-btn${message.rating === value ? ' on' : ''}`;
      btn.type = 'button';
      btn.title = label;
      btn.innerHTML = `<svg viewBox="0 0 24 24">${icon}</svg>`;
      btn.addEventListener('click', () => {
        message.rating = message.rating === value ? undefined : value;
        saveChats();
        renderMessages();
        if (message.rating) toast(value === 'up' ? 'Glad it helped' : 'Thanks for the feedback');
      });
      foot.append(btn);
    }
  }

  const del = document.createElement('button');
  del.className = 'tool-btn danger';
  del.type = 'button';
  del.title = 'Delete this message';
  del.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>Delete';
  del.addEventListener('click', () => {
    deleteMessageAt(index);
    toast('Message deleted');
  });
  foot.append(del);

  return foot;
}

function buildMessage(message, index, isLast) {
  const wrap = document.createElement('div');
  wrap.dataset.index = String(index);
  wrap.className = `msg ${message.role === 'user' ? 'user' : 'ai'}`;

  // Har message ek hi card me — copy/delete dono isi box me milte hain.
  const card = document.createElement('div');
  card.className = 'msg-card';
  if (['image', 'video', 'job'].includes(message.kind)) card.classList.add('flat');
  wrap.append(card);

  if (message.role === 'user') {
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.textContent = message.content || '';
    if (message.queued) {
      const badge = document.createElement('span');
      badge.className = 'queued-badge';
      badge.textContent = 'Queued';
      bubble.append(badge);
    }
    for (const src of message.images || []) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = 'Attachment';
      bubble.append(img);
    }
    if (message.files?.length) {
      const names = document.createElement('div');
      names.className = 'msg-meta';
      names.style.marginTop = '6px';
      names.textContent = message.files.map((f) => `📎 ${f.name}`).join('  ·  ');
      bubble.append(names);
    }
    if (message.mediaFiles?.length) {
      for (const m of message.mediaFiles) {
        if (m.kind === 'audio' && m.path) {
          const cardWrap = document.createElement('div');
          cardWrap.className = 'chat-audio-card';
          cardWrap.style.marginTop = '8px';
          const hdr = document.createElement('div');
          hdr.className = 'chat-audio-head';
          hdr.textContent = `🎵 Uploaded Track · ${m.name || m.path}`;
          const aud = document.createElement('audio');
          aud.controls = true;
          aud.preload = 'metadata';
          aud.src = `/api/file?path=${encodeURIComponent(m.path)}`;
          cardWrap.append(hdr, aud);
          bubble.append(cardWrap);
        } else {
          const names = document.createElement('div');
          names.className = 'msg-meta';
          names.style.marginTop = '6px';
          names.textContent = `📎 ${m.name || m.path}`;
          bubble.append(names);
        }
      }
    }
    card.append(bubble);
    if (!message.pending) card.append(messageActions(message, index, isLast, true));
    return wrap;
  }

  card.append(metaRow(message, isLast));

  const workBanner = workStatusBannerEl(message);
  if (workBanner) card.append(workBanner);

  if (message.sources?.length) card.append(sourcesEl(message.sources));
  if (message.reasoning) card.append(reasoningEl(message.reasoning, Boolean(message.streaming)));
  const trace = agentTraceEl(message);
  if (trace) card.append(trace);

  if (message.kind === 'job') {
    card.append(jobCard(message));
  } else if (message.kind === 'video') {
    card.append(videoCard(message));
  } else if (message.kind === 'image') {
    card.append(imageCard(message, isLast));
  } else {
    const body = document.createElement('div');
    body.className = 'body';
    if (message.error) {
      body.classList.add('msg-error');
      body.textContent = message.error;
    } else if (message.pending) {
      body.innerHTML = '<span class="typing-dots"><i></i><i></i><i></i></span>';
    } else if (message.streaming) {
      body.classList.add('streaming');
      body.innerHTML = `${escapeHtml(message.content)}<span class="cursor"></span>`;
    } else {
      body.innerHTML = renderMarkdown(message.content || '');
    }
    card.append(body);
    const playAudios = [];
    const seenAudioUrl = new Set();
    const pushAudioItem = (url, title, pathVal = '') => {
      const cleanUrl = String(url || '').trim();
      if (!cleanUrl) return;
      const dedupKey = cleanUrl.toLowerCase();
      if (seenAudioUrl.has(dedupKey)) return;
      seenAudioUrl.add(dedupKey);
      playAudios.push({ url: cleanUrl, title: title || 'Suno Song.mp3', path: pathVal });
    };
    for (const f of message.agentFiles || []) {
      if (/\.(mp3|wav|m4a|ogg|aac)$/i.test(String(f?.path || ''))) {
        pushAudioItem(f.url, String(f.path).split('/').pop(), f.path);
      }
    }
    for (const a of message.agentAudios || []) {
      pushAudioItem(a?.url, a?.title, a?.path);
    }
    if (playAudios.length) {
      const list = document.createElement('div');
      list.className = 'chat-audio-list';
      for (const item of playAudios) {
        const aCard = document.createElement('div');
        aCard.className = 'chat-audio-card';
        const head = document.createElement('div');
        head.className = 'chat-audio-head';
        head.textContent = `🎵 ${item.title}`;
        const aud = document.createElement('audio');
        aud.controls = true;
        aud.preload = 'metadata';
        aud.src = item.url;
        const actions = document.createElement('div');
        actions.className = 'chat-audio-actions';
        const dl = document.createElement('a');
        dl.className = 'ghost-btn';
        dl.href = `${item.url}${item.url.includes('?') ? '&' : '?'}download=1`;
        dl.download = item.title || 'suno-song.mp3';
        dl.textContent = '⬇ Download MP3';
        actions.append(dl);
        const studioShortcut = document.createElement('button');
        studioShortcut.type = 'button';
        studioShortcut.className = 'ghost-btn';
        studioShortcut.textContent = '🎬 Video Studio me kholo';
        studioShortcut.addEventListener('click', () => {
          const songPath = item.path || item.url;
          settings.songPath = songPath;
          if (els.songPath) els.songPath.value = songPath;
          saveSettings();
          openStudio();
          toast('Song Video Studio me load ho gaya!');
        });
        actions.append(studioShortcut);
        aCard.append(head, aud, actions);
        list.append(aCard);
      }
      card.append(list);
    }
    const playVideos = [];
    for (const f of message.agentFiles || []) {
      if (/\.(mp4|webm|mov)$/i.test(String(f?.path || '')) && f?.url) {
        playVideos.push({ url: f.url, title: String(f.path).split('/').pop(), path: f.path });
      }
    }
    if (playVideos.length) {
      const vList = document.createElement('div');
      vList.className = 'chat-audio-list';
      for (const item of playVideos) {
        const vCard = document.createElement('div');
        vCard.className = 'chat-audio-card';
        const head = document.createElement('div');
        head.className = 'chat-audio-head';
        head.textContent = `🎬 ${item.title}`;
        const vid = document.createElement('video');
        vid.controls = true;
        vid.preload = 'metadata';
        vid.src = item.url;
        vid.style.cssText = 'width:100%;max-height:300px;border-radius:10px;background:#000;margin-top:6px;';
        const actions = document.createElement('div');
        actions.className = 'chat-audio-actions';
        const dl = document.createElement('a');
        dl.className = 'ghost-btn';
        dl.href = `${item.url}${item.url.includes('?') ? '&' : '?'}download=1`;
        dl.download = item.title || 'nova-video.mp4';
        dl.textContent = '⬇ Download MP4';
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'ghost-btn';
        editBtn.textContent = '✨ Studio me Edit / FX lagayein';
        editBtn.addEventListener('click', async () => {
          try {
            const resp = await fetch('/api/video-studio/draft', {
              method: 'POST',
              headers: apiHeaders(),
              body: JSON.stringify({
                prompt: `Edit: ${item.title}`,
                type: 'story',
                studio: true,
                sourceAssets: [{ kind: 'video', path: item.path, name: item.title }],
              }),
            });
            const created = await resp.json().catch(() => ({}));
            if (!resp.ok || !created.id) throw new Error(created.error || 'Studio project nahi bana');
            studioState.jobId = created.id;
            await loadMediaJobs();
            openStudio();
            renderStudioDashboard();
            toast('Video Timeline me load ho gaya — Bounce/Flicker/FX lagakar Export karein!');
          } catch (err) {
            toast(err?.message || 'Studio load fail');
          }
        });
        actions.append(dl, editBtn);
        vCard.append(head, vid, actions);
        vList.append(vCard);
      }
      card.append(vList);
    }
    const sunoClips = Array.isArray(message.sunoClips) ? message.sunoClips : [];
    if (sunoClips.length) {
      const sList = document.createElement('div');
      sList.className = 'chat-audio-list';
      for (const clip of sunoClips) {
        if (!clip?.songUrl) continue;
        const sCard = document.createElement('div');
        sCard.className = 'chat-audio-card';
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.alignItems = 'center';
        row.style.gap = '10px';
        if (clip.coverUrl) {
          const thumb = document.createElement('img');
          thumb.src = clip.coverUrl;
          thumb.alt = clip.title || 'Suno Song';
          thumb.style.width = '52px';
          thumb.style.height = '52px';
          thumb.style.borderRadius = '8px';
          thumb.style.objectFit = 'cover';
          row.append(thumb);
        }
        const metaCol = document.createElement('div');
        metaCol.style.flex = '1';
        const head = document.createElement('div');
        head.className = 'chat-audio-head';
        const durTxt = clip.duration ? ` · ${Math.round(Number(clip.duration))}s` : '';
        head.textContent = `🎵 ${clip.title || 'Suno Song'}${durTxt} · NOVA AI Music`;
        const sub = document.createElement('div');
        sub.className = 'help';
        sub.style.marginTop = '4px';
        sub.textContent = clip.creditsRemaining === 0
          ? 'Suno par generate ho gaya! Raw MP3 download credits = 0 hain aur Suno OAuth app raw stream allow nahi karta — neeche button se Suno.com par play/manage karein.'
          : 'Suno par generate ho gaya — neeche Suno.com player me open karke sunein.';
        metaCol.append(head, sub);
        row.append(metaCol);
        const actions = document.createElement('div');
        actions.className = 'chat-audio-actions';
        const openBtn = document.createElement('a');
        openBtn.className = 'primary-btn';
        openBtn.style.padding = '6px 12px';
        openBtn.style.fontSize = '12px';
        openBtn.style.textDecoration = 'none';
        openBtn.href = clip.songUrl;
        openBtn.target = '_blank';
        openBtn.rel = 'noopener noreferrer';
        openBtn.textContent = '▶ Open & Play on Suno.com';
        actions.append(openBtn);
        sCard.append(row, actions);
        sList.append(sCard);
      }
      card.append(sList);
    }
  }

  if (!message.pending && !message.streaming) card.append(messageActions(message, index, isLast));
  return wrap;
}

// Chat re-render ke baad bhi video wahin se play kare — seek position/pause state bachta hai.
function captureChatVideos() {
  const states = new Map();
  for (const video of els.messages.querySelectorAll('video[data-job-id]')) {
    const id = String(video.dataset.jobId || '');
    if (!id || states.has(id)) continue;
    states.set(id, {
      src: video.currentSrc || video.src || '',
      time: Number(video.currentTime) || 0,
      paused: video.paused,
      muted: video.muted,
      volume: Number.isFinite(video.volume) ? video.volume : 1,
    });
  }
  return states;
}

function restoreChatVideos(states) {
  if (!states || !states.size) return;
  for (const video of els.messages.querySelectorAll('video[data-job-id]')) {
    const state = states.get(String(video.dataset.jobId || ''));
    if (!state) continue;
    try {
      video.muted = state.muted;
      video.volume = state.volume;
      const seek = () => {
        const duration = Number(video.duration) || 0;
        if (state.time > 0) video.currentTime = duration > 0 ? Math.min(state.time, Math.max(0, duration - 0.1)) : state.time;
        if (!state.paused && video.paused) video.play().catch(() => {});
      };
      if (video.readyState >= 1) seek();
      else video.addEventListener('loadedmetadata', seek, { once: true });
    } catch {
      /* ignore unsupported playback state */
    }
  }
}

function renderMessages() {
  const stick = els.chat.scrollHeight - els.chat.scrollTop - els.chat.clientHeight < 200;
  const videoStates = captureChatVideos();
  const chat = activeChat();
  const messages = chat ? chat.messages : [];
  els.welcome.hidden = messages.length > 0;
  els.messages.replaceChildren();
  messages.forEach((message, index) => {
    els.messages.append(buildMessage(message, index, index === messages.length - 1));
  });
  restoreChatVideos(videoStates);
  if (stick) els.chat.scrollTop = els.chat.scrollHeight;
}

/* ------------------------------- composer ui ------------------------------- */

function composerTopModels() {
  if (settings.provider === 'nvidia') return TOP_MODELS;
  return availableModels
    .filter((id) => !/embed|rerank|clip|guard|safety|detector|calibration/i.test(id))
    .slice(0, 8);
}

function renderTiers() {
  const tiers = serverConfig.tiers?.length ? serverConfig.tiers : TIER_FALLBACK;
  const topModels = composerTopModels();
  els.tierSelect.replaceChildren();

  for (const tier of tiers) {
    const option = document.createElement('option');
    option.value = tier.id;
    option.textContent = tier.label;
    option.title = tier.hint || '';
    els.tierSelect.append(option);
  }

  if (topModels.length) {
    const separator = document.createElement('option');
    separator.disabled = true;
    separator.textContent = '── Top free models ──';
    els.tierSelect.append(separator);

    for (const id of topModels) {
      const option = document.createElement('option');
      option.value = `model:${id}`;
      option.textContent = `✦ ${shortModel(id)}`;
      option.title = id;
      els.tierSelect.append(option);
    }
  }

  if (settings.customModel && !topModels.includes(settings.customModel)) {
    const option = document.createElement('option');
    option.value = '__custom';
    option.textContent = `Custom · ${shortModel(settings.customModel)}`;
    els.tierSelect.append(option);
  }

  if (settings.tier === 'custom' && settings.customModel) {
    els.tierSelect.value = topModels.includes(settings.customModel)
      ? `model:${settings.customModel}`
      : '__custom';
  } else {
    els.tierSelect.value = settings.tier;
  }
  if (!els.tierSelect.value) els.tierSelect.value = 'auto';
  renderComposerChatMenu();
}

function closeComposerMenus() {
  if (els.composerImageMenu) els.composerImageMenu.hidden = true;
  if (els.composerVideoMenu) els.composerVideoMenu.hidden = true;
  if (els.composerChatMenu) els.composerChatMenu.hidden = true;
  els.composerImageBtn?.classList.remove('on');
  els.composerVideoBtn?.classList.remove('on');
  els.composerChatBtn?.classList.remove('on');
}

function renderComposerChatMenu() {
  const activeLabel = settings.tier === 'custom' && settings.customModel
    ? shortModel(settings.customModel)
    : (serverConfig.tiers || TIER_FALLBACK).find((t) => t.id === settings.tier)?.label || 'Auto';
  if (els.composerChatBtn) els.composerChatBtn.title = `Chat model: ${activeLabel}`;
  const menu = els.composerChatMenu;
  if (!menu) return;
  menu.replaceChildren();

  const tiersHead = document.createElement('div');
  tiersHead.className = 'composer-model-head';
  tiersHead.textContent = 'Chat Tiers';
  menu.append(tiersHead);
  for (const tier of (serverConfig.tiers?.length ? serverConfig.tiers : TIER_FALLBACK)) {
    const active = settings.tier === tier.id && !settings.customModel;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `composer-model-item${active ? ' on' : ''}`;
    btn.innerHTML = `<span class="composer-model-meta"><span class="composer-model-title">${tier.label}</span><span class="composer-model-sub">${tier.hint || ''}</span></span><span class="composer-model-tick">${active ? '✓' : ''}</span>`;
    btn.addEventListener('click', () => {
      settings.tier = tier.id;
      settings.customModel = '';
      if (els.modelInput) els.modelInput.value = '';
      syncActiveModel();
      saveSettings();
      renderTiers();
      syncComposer();
      closeComposerMenus();
      toast(`Chat model: ${tier.label}`);
    });
    menu.append(btn);
  }

  const PROVIDER_DISPLAY = {
    nvidia: 'NVIDIA NIM',
    groq: 'Groq',
    openrouter: 'OpenRouter',
    minimax: 'MiniMax',
    local: 'Offline 12GB (Local)',
    custom: 'Custom / Ollama',
  };
  const OLD_CHAT_RE = /embed|rerank|guard|safety|shield|detector|calibration|reward|parse|ocr|clip|whisper|tts|moderation|image-edit|flux|stable-diffusion|cosmos|llama-2|llama2|gemma-2-|gemma2|gpt-3\.5|davinci|curie|babbage|ada|mistral-7b|mixtral-8x7b|phi-2|phi-3-mini|tinyllama|deprecate|legacy/i;
  const activeProv = settings.provider || 'nvidia';
  const keepLocal = (prov, id) => prov === 'local' || prov === 'custom' || !OLD_CHAT_RE.test(id);
  const primaryModels = (availableModels.length ? availableModels : TOP_MODELS)
    .filter((id) => keepLocal(activeProv, id))
    .map((id) => ({ id, provider: activeProv, providerName: PROVIDER_DISPLAY[activeProv] || activeProv.toUpperCase() }));
  const extraItems = (Array.isArray(window.__multiProviderChatModels) ? window.__multiProviderChatModels : [])
    .filter((m) => m?.id && keepLocal(m.provider, m.id) && m.provider !== activeProv);
  const allItems = [];
  const seenKey = new Set();
  for (const item of [...primaryModels, ...extraItems]) {
    const k = `${item.provider}:${item.id}`;
    if (seenKey.has(k)) continue;
    seenKey.add(k);
    allItems.push(item);
  }

  if (allItems.length) {
    const byProvider = new Map();
    for (const item of allItems) {
      const pName = item.providerName || PROVIDER_DISPLAY[item.provider] || item.provider;
      if (!byProvider.has(item.provider)) byProvider.set(item.provider, { name: pName, items: [] });
      byProvider.get(item.provider).items.push(item);
    }
    for (const [provKey, group] of byProvider.entries()) {
      const modelsHead = document.createElement('div');
      modelsHead.className = 'composer-model-head';
      modelsHead.textContent = `${group.name} · Latest Working (${group.items.length})`;
      menu.append(modelsHead);
      for (const item of group.items) {
        const id = item.id;
        const active = settings.tier === 'custom' && settings.customModel === id && (settings.provider || 'nvidia') === provKey;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `composer-model-item${active ? ' on' : ''}`;
        const meta = document.createElement('span');
        meta.className = 'composer-model-meta';
        const title = document.createElement('span');
        title.className = 'composer-model-title';
        title.textContent = shortModel(id);
        const badge = document.createElement('span');
        badge.className = 'composer-provider-badge';
        badge.textContent = group.name;
        title.append(badge);
        const sub = document.createElement('span');
        sub.className = 'composer-model-sub';
        sub.textContent = id;
        const tick = document.createElement('span');
        tick.className = 'composer-model-tick';
        tick.textContent = active ? '✓' : '';
        meta.append(title, sub);
        btn.append(meta, tick);
        btn.addEventListener('click', () => {
          if (provKey && provKey !== settings.provider && PROVIDERS[provKey]) {
            settings.provider = provKey;
            settings.baseUrl = PROVIDERS[provKey].base || settings.baseUrl;
            settings.apiKey = settings.apiKeys?.[provKey] || settings.apiKey;
          }
          settings.customModel = id;
          settings.tier = 'custom';
          if (els.modelInput) els.modelInput.value = id;
          syncActiveModel();
          saveSettings();
          renderTiers();
          renderModelList();
          syncComposer();
          closeComposerMenus();
          toast(`Chat model (${group.name}): ${shortModel(id)}`);
        });
        menu.append(btn);
      }
    }
  }
}

function renderComposerImageMenu() {
  const list = (Array.isArray(mediaCatalog?.image) && mediaCatalog.image.length ? mediaCatalog.image : MEDIA_FALLBACK.image)
    .filter((item) => !/pollinations|pelistin/i.test(`${item?.id || ''} ${item?.title || ''} ${item?.provider || ''} ${item?.note || ''}`));
  const current = settings.mediaModels?.image || 'black-forest-labs/flux.2-klein-4b';
  const curItem = list.find((i) => i.id === current);
  if (els.composerImageBtn) {
    els.composerImageBtn.title = `Image model: ${curItem?.title || current}`;
  }
  const menu = els.composerImageMenu;
  if (!menu) return;
  menu.replaceChildren();
  const head = document.createElement('div');
  head.className = 'composer-model-head';
  head.textContent = `Image Models (${list.length})`;
  menu.append(head);
  for (const item of list) {
    const active = item.id === current;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `composer-model-item${active ? ' on' : ''}`;
    const meta = document.createElement('span');
    meta.className = 'composer-model-meta';
    const title = document.createElement('span');
    title.className = 'composer-model-title';
    title.textContent = item.title || item.id;
    const sub = document.createElement('span');
    sub.className = 'composer-model-sub';
    sub.textContent = item.note || item.provider || item.id;
    const tick = document.createElement('span');
    tick.className = 'composer-model-tick';
    tick.textContent = active ? '✓' : '';
    meta.append(title, sub);
    btn.append(meta, tick);
    btn.addEventListener('click', () => {
      if (els.composerImageModel) {
        els.composerImageModel.value = item.id;
        els.composerImageModel.dispatchEvent(new Event('change'));
      }
      renderComposerImageMenu();
      closeComposerMenus();
    });
    menu.append(btn);
  }
}

function renderComposerVideoMenu() {
  const list = (Array.isArray(mediaCatalog?.video) && mediaCatalog.video.length ? mediaCatalog.video : MEDIA_FALLBACK.video)
    .filter((item) => !/pollinations|pelistin/i.test(`${item?.id || ''} ${item?.title || ''} ${item?.provider || ''} ${item?.note || ''}`));
  const current = settings.mediaModels?.video || 'ltx';
  const curItem = list.find((i) => i.id === current);
  if (els.composerVideoBtn) {
    els.composerVideoBtn.title = `Mini AI Video: ${curItem?.title || current}`;
  }
  const menu = els.composerVideoMenu;
  if (!menu) return;
  menu.replaceChildren();
  const head = document.createElement('div');
  head.className = 'composer-model-head';
  head.textContent = `Mini AI Video Models (${list.length})`;
  menu.append(head);
  for (const item of list) {
    const active = item.id === current;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `composer-model-item${active ? ' on' : ''}`;
    const meta = document.createElement('span');
    meta.className = 'composer-model-meta';
    const title = document.createElement('span');
    title.className = 'composer-model-title';
    title.textContent = item.title || item.id;
    const sub = document.createElement('span');
    sub.className = 'composer-model-sub';
    sub.textContent = item.note || item.provider || item.id;
    const tick = document.createElement('span');
    tick.className = 'composer-model-tick';
    tick.textContent = active ? '✓' : '';
    meta.append(title, sub);
    btn.append(meta, tick);
    btn.addEventListener('click', () => {
      if (els.composerVideoModel) {
        els.composerVideoModel.value = item.id;
        els.composerVideoModel.dispatchEvent(new Event('change'));
      }
      renderComposerVideoMenu();
      closeComposerMenus();
    });
    menu.append(btn);
  }
}

function renderModes() {
  for (const button of els.modes.querySelectorAll('.mode')) {
    button.classList.toggle('on', Boolean(settings.modes[button.dataset.mode]));
  }
  els.input.placeholder = settings.modes.agent
    ? 'Coding ON — code, project file, bug fix ya app task likhein'
    : settings.modes.search
      ? 'Ask anything — web search on'
      : 'Ask anything — chat, image banao, ai video banao, ya song/story video bnao';
}

function renderAttachments() {
  els.attachments.replaceChildren();
  els.attachments.hidden = attachments.length === 0;

  for (const item of attachments) {
    const chip = document.createElement('div');
    chip.className = 'attach-chip';

    if (item.kind === 'image') {
      const img = document.createElement('img');
      img.src = item.dataUrl;
      img.alt = item.name;
      chip.append(img);
    } else {
      const icon = document.createElement('div');
      icon.className = 'file-icon';
      icon.innerHTML = '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z"/><path d="M14 3v5h5"/></svg>';
      chip.append(icon);
    }

    const name = document.createElement('span');
    name.textContent = item.name;
    chip.append(name);

    const remove = document.createElement('button');
    remove.className = 'x';
    remove.type = 'button';
    remove.title = 'Remove';
    remove.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    remove.addEventListener('click', () => {
      attachments = attachments.filter((a) => a.id !== item.id);
      renderAttachments();
      syncComposer();
    });
    chip.append(remove);
    els.attachments.append(chip);
  }
}

function syncComposer() {
  const isBusy = busy();
  els.stopBtn.hidden = !isBusy;
  els.sendBtn.hidden = isBusy;
  els.sendBtn.disabled = isBusy || (!els.input.value.trim() && attachments.length === 0);
  els.input.disabled = false;
  els.topbarTitle.textContent = activeChat()?.title || 'Nova';
  els.micBtn.classList.toggle('listening', Boolean(recognition?.listening));
}

function renderAll() {
  renderSidebar();
  renderMessages();
  renderTiers();
  renderModes();
  renderAttachments();
  syncComposer();
}

// Page reload ke baad bhi chal rahe image job wapas pickup karo.
async function resumeImagineJobs() {
  for (const chat of chats) {
    for (const message of chat.messages || []) {
      if (message.kind !== 'image' || message.status !== 'loading' || !message.imagineJobId) continue;
      pollImagineJob(message.imagineJobId, message, chat)
        .then((images) => {
          message.images = images;
          message.url = images[0];
          message.status = 'done';
          message.imagineJobId = null;
          touch(chat);
          renderMessages();
        })
        .catch((error) => {
          message.status = 'error';
          message.error = error.message || 'Image generation fail hui.';
          touch(chat);
          renderMessages();
        });
    }
  }
}

/* -------------------- Google login + MongoDB cloud sync -------------------- */
// Chat history, images aur videos MongoDB me save hote hain — Google login ke baad
// har device par wahi history milti hai.
const authState = { signedIn: false, user: null, googleConfigured: false, store: null };
let cloudSyncTimer = null;
let cloudPulled = false;

function renderAuthState() {
  const button = els.googleLoginBtn;
  if (!button) return;
  const label = els.googleLoginLabel;
  if (authState.signedIn) {
    button.classList.add('on');
    if (label) label.textContent = authState.user?.name || authState.user?.email || 'Signed in';
    button.title = `Signed in as ${authState.user?.email || 'Google'} — MongoDB sync on. Click to sign out.`;
  } else {
    button.classList.remove('on');
    if (label) label.textContent = authState.googleConfigured ? 'Sign in' : 'Google setup';
    button.title = authState.googleConfigured
      ? 'Google se sign in karein — chats aur media MongoDB me save honge'
      : 'Google login ke liye GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET chahiye — click karke setup guide dekhein.';
  }
}

// Google configure nahi hai to app page chhod ke raw JSON screen mat dikhaayein.
// User ko app ke andar hi setup guide dikhao.
function googleSetupGuide() {
  const key = authState.googleConfigured ? '' : `
    <div class="auth-setup">
      <strong>Google login setup karna hai</strong>
      <p>Ye app ki <code>.env</code> file me ye 2 lines daalo (phir app restart):</p>
      <pre>GOOGLE_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=xxxxxxxx</pre>
      <p class="muted">File: <code>C:\\Users\\MyPc\\AppData\\Local\\Nova AI\\.env</code><br>
      Google Console → <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Credentials</a> → “Web application” client banao (Desktop type ka secret khaali rehta hai).<br>
      Redirect URI: <code>http://127.0.0.1:4173/api/auth/google/callback</code></p>
    </div>`;
  return `<div class="auth-banner">
    <div class="auth-banner-title">Google login abhi configure nahi hai</div>
    <div class="auth-banner-text">Bina GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET ke Google sign in nahi ho sakta. Chats tab bhi local me save hoti hain — bas cloud sync nahi hoga.</div>
    ${key}
  </div>`;
}

function showAuthBanner(message, detail = '') {
  const host = els.messages || document.getElementById('messages');
  if (!host) return;
  const banner = document.createElement('div');
  banner.className = 'auth-banner auth-banner--error';
  banner.innerHTML = `<div class="auth-banner-title">${escapeHtml(message)}</div>${detail ? `<div class="auth-banner-text">${escapeHtml(detail)}</div>` : ''}`;
  host.prepend(banner);
  toast(message);
}

// Google click: pehle check karo configured hai ya nahi — warna app page chhod jata tha.
function googleLogin() {
  if (authState.signedIn) {
    fetch('/api/auth/logout', { method: 'POST' })
      .catch(() => {})
      .finally(() => location.reload());
    return;
  }
  if (!authState.googleConfigured) {
    const host = els.messages || document.getElementById('messages');
    if (host) {
      const existing = host.querySelector('.auth-banner--setup');
      if (existing) existing.remove();
      const banner = document.createElement('div');
      banner.className = 'auth-banner auth-banner--setup';
      banner.innerHTML = googleSetupGuide();
      host.prepend(banner);
      banner.scrollIntoView({ block: 'center' });
    }
    toast('Google login configure nahi hai — setup guide upar dikha diya');
    return;
  }
  window.location.href = '/api/auth/google';
}

async function loadAuthSession() {
  try {
    const response = await fetch('/api/auth/session');
    const data = await response.json().catch(() => ({}));
    authState.signedIn = Boolean(data.signedIn);
    authState.user = data.user || null;
    authState.googleConfigured = Boolean(data.googleConfigured);
    authState.store = data.store || null;
    renderAuthState();
    if (authState.signedIn && !cloudPulled) {
      cloudPulled = true;
      await pullFromCloud();
      scheduleCloudPush(1200);
    }
  } catch {
    /* offline — local storage hi chalega */
  }
  return authState;
}

function scheduleCloudPush(delay = 4000) {
  if (!authState.signedIn) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => { pushToCloud().catch(() => {}); }, delay);
}

async function pushToCloud() {
  if (!authState.signedIn) return;
  const chatPayload = chats.map((chat) => ({
    id: chat.id,
    title: chat.title || '',
    createdAt: chat.createdAt || Date.now(),
    updatedAt: chat.updatedAt || Date.now(),
    deleted: Boolean(chat.deleted),
    messages: (chat.messages || []).map((message) => ({
      role: message.role,
      text: message.text || '',
      ts: message.ts || Date.now(),
      jobId: message.jobId || null,
      job: message.job ? { id: message.job.id, url: message.job.url, kind: message.job.kind } : null,
    })),
  }));
  await fetch('/api/sync/chats', {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({ chats: chatPayload }),
  }).catch(() => {});
  const mediaPayload = mediaJobs.map((job) => ({
    id: job.id,
    prompt: job.prompt || '',
    type: job.type || 'story',
    provider: job.imageProvider || '',
    imageProvider: job.imageProvider || '',
    videoProvider: job.videoProvider || '',
    status: job.status || '',
    step: job.step || '',
    output: job.output || null,
    outputUrl: job.outputUrl || null,
    duration: Number(job.durationSeconds || 0),
    createdAt: job.createdAt || Date.now(),
    updatedAt: job.updatedAt || Date.now(),
    scenes: (job.scenes || []).map((scene) => ({
      index: scene.index,
      image: scene.image || null,
      video: scene.video || null,
      caption: scene.caption || '',
      status: scene.status || '',
    })),
  }));
  await fetch('/api/sync/media', {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({ media: mediaPayload }),
  }).catch(() => {});
}

async function pullFromCloud() {
  try {
    const chatResponse = await fetch('/api/sync/chats');
    if (chatResponse.ok) {
      const data = await chatResponse.json().catch(() => ({}));
      const remote = Array.isArray(data.chats) ? data.chats : [];
      const localIds = new Set(chats.map((chat) => chat.id));
      let changed = false;
      for (const item of remote) {
        if (!item?.id || localIds.has(item.id)) continue;
        chats.push({
          id: item.id,
          title: item.title || '',
          createdAt: item.createdAt || Date.now(),
          updatedAt: item.updatedAt || Date.now(),
          messages: Array.isArray(item.messages) ? item.messages : [],
        });
        changed = true;
      }
      if (changed) {
        chats.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
        saveChats();
        renderSidebar();
      }
    }
  } catch {
    /* cloud unavailable */
  }
  try {
    const mediaResponse = await fetch('/api/sync/media');
    if (mediaResponse.ok) {
      const data = await mediaResponse.json().catch(() => ({}));
      const remote = Array.isArray(data.media) ? data.media : [];
      const localIds = new Set(mediaJobs.map((job) => job.id));
      let changed = false;
      for (const item of remote) {
        if (!item?.id || localIds.has(item.id)) continue;
        const cloudFile = (kind, index) => `/api/sync/file/${encodeURIComponent(item.id)}/${kind}/${Number(index) || 0}`;
        mediaJobs.push({
          ...item,
          cloud: true,
          step: item.step || 'Cloud me saved',
          scenes: (item.scenes || []).map((scene) => ({
            ...scene,
            // Cloud me bani image/video seedha MongoDB se serve hoti hai.
            image: scene.image ? cloudFile('image', scene.index) : null,
            video: scene.video ? cloudFile('video', scene.index) : null,
          })),
          outputUrl: item.output ? cloudFile('video', 0) : item.outputUrl || null,
        });
        changed = true;
      }
      if (changed) {
        renderAll();
        scheduleCloudPush(1500);
      }
    }
  } catch {
    /* cloud unavailable */
  }
}

/* -------------------------------- chat flow -------------------------------- */

function ensureChat() {
  let chat = activeChat();
  if (chat) return chat;
  chat = { id: uid(), title: '', createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
  chats.unshift(chat);
  activeId = chat.id;
  saveChats();
  renderSidebar();
  return chat;
}

function touch(chat) {
  chat.updatedAt = Date.now();
  saveChats();
}

function selectChat(id) {
  if (busy()) stopStream();
  activeId = id;
  renderAll();
  scrollToBottom(true);
  closeMobileSidebar();
}

async function removeMediaJobsForChat(chat) {
  if (!chat) return;
  const ids = new Set();
  for (const message of chat.messages || []) {
    const id = message.job?.id || message.jobId;
    if (id) ids.add(id);
  }
  for (const job of mediaJobs) {
    if (job.chatId === chat.id && !job.studio) ids.add(job.id);
  }
  // Server me maujud lekin chat se hataaye gaye jobs bhi pakdein — warna poll se wapas aa jate hain.
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch('/api/media-jobs', { signal: controller.signal });
      const data = await response.json();
      for (const job of data.jobs || []) {
        // Studio project alag hai — chat delete hone se uske images/audio delete nahi hone chahiye.
        if (job.chatId === chat.id && !job.studio) ids.add(job.id);
      }
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    /* local cleanup still continues */
  }
  for (const id of ids) {
    rememberDeletedJob(id);
    mediaJobs = mediaJobs.filter((job) => job.id !== id);
    mediaRendering.delete(id);
    notifiedJobs.delete(id);
    for (let queueIndex = renderQueue.length - 1; queueIndex >= 0; queueIndex -= 1) {
      if (renderQueue[queueIndex].id === id) renderQueue.splice(queueIndex, 1);
    }
    fetch(`/api/media-jobs/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  }
  chats = chats.filter((item) => !deletedChatIds.has(String(item.id)));
  saveChats();
  renderAll();
}

function deleteChat(id) {
  const index = chats.findIndex((c) => c.id === id);
  if (index === -1) return;
  const chat = chats[index];
  if (stream?.chatId === id) stopStream();
  rememberDeletedChat(id);
  void removeMediaJobsForChat(chat);
  chats.splice(index, 1);
  if (activeId === id) activeId = null;
  saveChats();
  renderAll();
}

function deleteMessageAt(index) {
  const chat = activeChat();
  if (!chat || !Number.isInteger(index) || !chat.messages[index]) return;
  // Stream chal raha ho to pehle rokein, warna aborted likhna dobara aa jata hai.
  if (busy() && index >= chat.messages.length - 2) stopStream();
  const targetId = chat.messages[index].job?.id || chat.messages[index].jobId || '';
  const doomed = chat.messages.filter((message, messageIndex) =>
    messageIndex === index || (targetId && (message.job?.id || message.jobId) === targetId));
  for (const message of doomed) {
    const jobId = message.job?.id || message.jobId;
    if (!jobId) continue;
    mediaJobs = mediaJobs.filter((job) => job.id !== jobId);
    mediaRendering.delete(jobId);
    notifiedJobs.delete(jobId);
    rememberDeletedJob(jobId);
    for (let queueIndex = renderQueue.length - 1; queueIndex >= 0; queueIndex -= 1) {
      if (renderQueue[queueIndex].id === jobId) renderQueue.splice(queueIndex, 1);
    }
    fetch(`/api/media-jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' }).catch(() => {});
  }
  chat.messages = chat.messages.filter((message) => !doomed.includes(message));
  touch(chat);
  saveChats();
  renderAll();
}

function newChat() {
  if (busy()) stopStream();
  cancelActiveMediaJobs();
  if (settings.modes.video) {
    settings.modes.video = false;
    saveSettings();
    renderModes();
  }
  activeId = null;
  renderAll();
  els.input.focus();
  closeMobileSidebar();
}

function apiMessages(chat) {
  const output = [];
  for (const message of chat.messages.slice(-40)) {
    if (message.kind === 'image' || message.error) continue;
    if (message.role === 'user') {
      let text = message.content || '';
      if (message.files?.length) {
        text += `\n\n${message.files
          .map((file) => `Attached file: ${file.name}\n\`\`\`\n${file.text}\n\`\`\``)
          .join('\n\n')}`;
      }
      if (message.mediaFiles?.length) {
        text += `\n\n${message.mediaFiles
          .map((m) => `[ATTACHED_MEDIA type="${m.kind}" path="${m.path}" name="${m.name}"]`)
          .join('\n')}`;
      }
      if (message.images?.length) {
        output.push({
          role: 'user',
          content: [
            { type: 'text', text: text || 'What is in this image?' },
            ...message.images.map((url) => ({ type: 'image_url', image_url: { url } })),
          ],
        });
      } else if (text.trim()) {
        output.push({ role: 'user', content: text });
      }
    } else if (message.content?.trim()) {
      output.push({ role: 'assistant', content: message.content });
    }
  }
  return output;
}

const queuedTurns = [];

async function send(rawText) {
  const text = String(rawText || '').trim();
  if (!text && !attachments.length) return;
  unlockAudio();

  const chat = ensureChat();
  const images = attachments.filter((a) => a.kind === 'image').map((a) => a.dataUrl);
  const files = attachments
    .filter((a) => a.kind === 'text')
    .map(({ name, text: body }) => ({ name, text: body }));
  const audio = attachments.find((a) => a.kind === 'audio');
  const videoAttachments = attachments.filter((a) => a.kind === 'video');
  const uploadedMediaFiles = [];
  for (const mediaItem of [audio, ...videoAttachments].filter(Boolean)) {
    if (mediaItem?.blob) {
      toast(`${mediaItem.name} upload ho raha hai…`);
      try {
        const uploadedPath = await uploadAudioBlob(mediaItem.blob, mediaItem.name);
        if (uploadedPath) {
          uploadedMediaFiles.push({ kind: mediaItem.kind, name: mediaItem.name, path: uploadedPath });
        }
      } catch (err) {
        toast(err?.message || `${mediaItem.name} upload fail`);
      }
    }
  }
  const userMessage = {
    role: 'user',
    content: text || (uploadedMediaFiles.length ? `Uploaded ${uploadedMediaFiles.map((m) => m.name).join(', ')} — make a pro edited video.` : (files.length ? 'Please review the attached file.' : '')),
    images,
    files,
    mediaFiles: uploadedMediaFiles,
    ts: Date.now(),
  };

  // OpenCode-style: agent chal raha ho tab bhi naya message likh sakte hain — queue me chalega.
  if (busy()) {
    chat.messages.push({ ...userMessage, queued: true });
    queuedTurns.push({ chatId: chat.id, text, audio, uploadedMediaFiles, ts: userMessage.ts });
  } else {
    chat.messages.push(userMessage);
  }

  if (!chat.title) {
    chat.title = (text || audio?.name || videoAttachments[0]?.name || files[0]?.name || 'New request').replace(/\s+/g, ' ').slice(0, 46);
  }
  attachments = [];
  renderAttachments();

  els.input.value = '';
  autoGrow();
  touch(chat);
  renderSidebar();
  renderMessages();
  syncComposer();
  scrollToBottom(true);

  if (busy()) {
    toast('Message queue me hai — current task khatam hone par chalega');
    return;
  }
  await handleUserTurn(chat, text || userMessage.content, audio, uploadedMediaFiles);
}

// Sirf namaste/hello wale messages — inhe kabhi agent/coding/video mode me mat bhejo.
function isSimpleGreeting(text) {
  const value = String(text || '').toLowerCase().replace(/[\s!?।.]+/g, ' ').trim();
  return /^(hi|hii|hlo|hello|hey|yo|sup|namaste|namaskar|salaam|good (morning|afternoon|evening)|kaise ho|kya hal|sab theek)( (bhai|bro|ji))?$/.test(value);
}

async function sendSimpleGreeting(chat, text) {
  const value = String(text || '').toLowerCase();
  const reply = /namaste|namaskar/.test(value)
    ? 'Namaste! Bataiye, aaj kya banana hai?'
    : /kaise ho|kya hal|sab theek/.test(value)
      ? 'Main theek hoon, batao tum kaise ho? Kya banega aaj?'
      : 'Namaste! Main yahan hoon — story, song ya video, kya banana hai?';
  chat.messages.push({ role: 'assistant', content: reply, modes: {}, pending: false, ts: Date.now() });
  touch(chat);
  renderMessages();
  scrollToBottom(true);
}

async function handleUserTurn(chat, text, audio, uploadedMediaFiles = []) {
  // Ek hi Antigravity-style chat box: text intent se automatically chat, image, AI video ya song/story video route hota hai.
  // Workspace coding/files sirf tab chalega jab "Coding" option select (ON) ho.
  const codingEnabled = Boolean(settings.modes.agent);

  // Studio layout voice commands — local me apply hote hain, API call nahi.
  if (await handleStudioVoiceCommand(chat, text)) return;

  // "hlo" jaise chhote messages ka jawab seedha, short aur bina tools ke.
  const lastUser = [...chat.messages].reverse().find((item) => item.role === 'user');
  const hasMedia = Boolean(audio || uploadedMediaFiles?.length || lastUser?.images?.length || lastUser?.files?.length || lastUser?.mediaFiles?.length);
  if (isSimpleGreeting(text) && !hasMedia) {
    await sendSimpleGreeting(chat, text);
    return;
  }

  const hasAudio = Boolean(audio || uploadedMediaFiles?.some((m) => m.kind === 'audio' || m.kind === 'video') || lastUser?.mediaFiles?.some((m) => m.kind === 'audio' || m.kind === 'video'));
  const wantsImage = wantsImageRequest(text);
  const wantsAiClip = wantsAiVideoClipRequest(text);
  const wantsSunoSong = wantsSunoSongRequest(text, hasAudio, chat?.messages);
  const wantsVideoEdit = !wantsSunoSong && wantsVideoRequest(text, hasAudio);
  const hasActiveStudioJob = Boolean(mediaJobs.find((j) => j.chatId === chat.id || j.id === studioState.jobId));
  const wantsDoneRender = hasActiveStudioJob && /\b(done|render\s+karo|render\s+now|final\s+banao|final\s+video|export\s+mp4)\b/i.test(String(text || ''));
  const wantsEditorAction = /\b(b-?roll|caption|captions|template|templates|timeline|video\s+studio)\b/i.test(String(text || ''))
    && !/\b(kya\s+hai|explain)\b/i.test(String(text || ''));
  const wantsCoding = wantsCodingRequest(text) || wantsAgentOpsRequest(text);

  const wantsCppVideo = /\b(c\+\+|cpp|nova_gfx)\b/i.test(text) && (wantsAiClip || wantsVideoEdit || /\b(video|vido|vidio|animation|cartoon|loop|render|bana|bna|create|make)\b/i.test(text));
  // Image prompt ("photo banao", "image banao") — directly generate image in the same chat.
  if (wantsImage && !wantsAiClip && !wantsVideoEdit && !wantsSunoSong && !wantsCppVideo) {
    await generateImage(chat, text);
    return;
  }

  // "ai video banao" -> seedha AI video generate kare (story/song video editing start NA kare).
  if (wantsAiClip && !wantsVideoEdit && !wantsSunoSong && !wantsCppVideo) {
    await generateVideo(chat, text, lastUser?.images?.[0] || '');
    return;
  }

  // Suno MCP MP3 Song / Cover Song OR Antigravity Pro Video Editing OR C++ Video -> always route to runAgent (even when Coding is OFF).
  if (wantsSunoSong || wantsVideoEdit || wantsDoneRender || wantsEditorAction || wantsCppVideo) {
    await runAgent(chat);
    return;
  }

  // Jab Coding toggle ON ho tabhi coding agent / workspace tools chalenge (off ho to sirf chat).
  // Local Ollama 12GB PC par normal chat ko heavy 45-tool Agent loop me mat bhejo.
  const isLocalChat = isLocalUpstreamSelected();
  if (codingEnabled && !isPureCreativeWritingPrompt(text) && (wantsCoding || Boolean(lastUser?.files?.length) || (!isLocalChat && !isConversationalQuestionOrChat(text)))) {
    await runAgent(chat);
  } else {
    await runChat(chat);
  }
}

async function drainQueuedTurns() {
  if (busy() || !queuedTurns.length) return;
  const next = queuedTurns.shift();
  const chat = chats.find((item) => item.id === next.chatId);
  if (!chat) return;
  const queued = [...chat.messages].reverse().find((item) => item.role === 'user' && item.ts === next.ts);
  if (queued) delete queued.queued;
  touch(chat);
  renderMessages();
  await handleUserTurn(chat, next.text, next.audio, next.uploadedMediaFiles);
}

// Chat text se mode: "ai video" = real clip per scene, "image mode" = images se video.
function detectVideoMode(text) {
  const value = String(text || '').toLowerCase();
  // "NVIDIA ke free video model se AI video", "Gemini jaisa video", "Grok se clip" — sab AI Video mode.
  if (/ai video|ai clip|ai se video|ai se banao|gemini|veo|grok|xai|nvidia|cosmos|free video model|real ai|ai generated|ai motion|ltx movie|gemini jaisa|gemini ki tarah|jaise gemini/i.test(value)) return 'ai';
  if (/\b(video editing|video edit|edit.*video|timeline|trim karo|cut karo)\b/.test(value)) return 'edit';
  if (/\b(image mode|images se|image se|photos se|photo se|img se|images se video)\b/.test(value)) return 'images';
  return '';
}

function resolveVideoProviderForMode(text, mode) {
  const value = String(text || '').toLowerCase();
  if (mode !== 'ai') return String(settings.videoProvider || 'auto');
  // Text me jis provider ka naam hai, usi ko use karo — "nvidia se ai video" ab NVIDIA Cosmos chalega.
  if (/\b(grok|xai)\b/.test(value)) return 'grok';
  if (/gemini|veo|google ai/.test(value)) return 'gemini';
  if (/nvidia|cosmos/.test(value)) return 'nvidia';
  if (/\bltx\b/.test(value)) return 'ltx';
  const picked = String(settings.videoProvider || 'auto');
  return picked === 'auto' ? 'ltx' : picked;
}

function resolveVideoModelForMode(mode, provider) {
  if (mode !== 'ai') return settings.mediaModels.video;
  if (provider === 'gemini') return 'veo-3.1-generate-preview';
  if (provider === 'grok') return 'grok-imagine-video-1.5';
  // NVIDIA Cosmos 3 Nano = free video model. Scene image2video se character same rehta hai.
  if (provider === 'nvidia') return 'nvidia/cosmos3-nano';
  // AI Video mode me scene ki image se motion — character same rehta hai.
  if (provider === 'ltx') return settings.mediaModels.video === 'ltx' ? 'ltx-image' : (settings.mediaModels.video || 'ltx-image');
  return settings.mediaModels.video;
}

function isPureCreativeWritingPrompt(text) {
  const value = String(text || '').trim();
  if (!value) return false;
  if (/\b(video|vido|vidio|vedio|vdo|reel|reels|shorts|image|imge|imeg|photo|foto|picture|pic|pics|tasveer|tasvir|code|coding|app|website|script\s*file|bug|cmd|terminal)\b/i.test(value)
    || /(?:वीडियो|विडियो|रील|इमेज|फ़ोटो|फोटो|तस्वीर|चित्र|पिक्चर|कोड|ऐप|वेबसाइट)/.test(value)) {
    return false;
  }
  const hasTopic = /\b(song|gaana|geet|lyrics|story|kahani|poem|shayari|essay|caption|captions|joke|dialogue|letter|email|blog|post)\b/i.test(value)
    || /(?:गाना|गीत|भजन|कहानी|कथा|कविता|शायरी|निबंध|चुटकुला|लिरिक्स|डायलॉग)/.test(value);
  const hasWriteVerb = /\b(likh|likho|likhiye|suna|sunao|batao|write|compose|suggest|give|do|de)\b/i.test(value)
    || /(?:लिखो|लिखिए|लिख\s*कर|लिखकर|सुनाओ|बताओ|दो)/.test(value);
  return hasTopic && hasWriteVerb;
}

function isConversationalQuestionOrChat(text) {
  const value = String(text || '').trim();
  if (!value) return true;
  if (/\b(mat\s+banao|nahi\s+banana|mat\s+bana|don't\s+make|don't\s+create|sirf\s+jawab|only\s+reply|only\s+chat)\b/i.test(value)
    || /(?:मत\s*बनाओ|नहीं\s*बनाना|मत\s*बना|सिर्फ\s*जवाब)/.test(value)) return true;
  if (isPureCreativeWritingPrompt(value)) return true;
  if (/[?？]\s*$/.test(value)) return true;
  if (/\b(kya|kaise|kyun|kyu|kahan|kab|kaun|kitna|kitne|kaunsa|what|how\s+(?:to|do|can|does|is|are)|do\s+you\s+know|can\s+you\s+tell|why|which|who|where|when|explain|samjhao|batao|bataiye|batana|review|suggest|advice|recommend|summary|meaning)\b/i.test(value)
    || /(?:^|[\s,।])(?:क्या|कैसे|क्यों|कहाँ|कब|कौन|कितना|कितने|बताओ|बताइए|समझाओ|मतलब)(?=$|[\s,।?!])/.test(value)) {
    return true;
  }
  const explicitRenderVerb = /\b(render\s+karo|export\s+karo|(?:video|vido|vidio|ai\s*video|image|imge|imeg|photo|tasveer)\s+(?:bana\s*do|bna\s*do|bana\s*de|bna\s*de|banao|bnao|bna)|create\s+(?:an?\s+|this\s+)?(?:ai\s+)?(?:video|image)|generate\s+(?:an?\s+|this\s+)?(?:ai\s+)?(?:video|image)|make\s+(?:an?\s+|this\s+)?(?:ai\s+)?(?:video|image))\b/i
    .test(value) || /(?:वीडियो|विडियो|इमेज|फोटो|तस्वीर|चित्र).{0,40}(?:बनाओ|बना\s*दो|बना\s*दे|दिखाओ)/.test(value);
  if (/\b(prompt|prompts|idea|ideas|caption|captions|script|lyrics|likh|likho|sunao)\b/i.test(value) || /(?:प्रॉम्प्ट|लिरिक्स|लिखो|सुनाओ)/.test(value)) {
    return explicitRenderVerb ? false : true;
  }
  return false;
}

// "ai video banao", "ai se clip banao", "शेर का वीडियो बनाओ" -> seedha AI Video generate ho.
function wantsAiVideoClipRequest(text) {
  const value = String(text || '').trim();
  if (!value || isConversationalQuestionOrChat(value)) return false;
  if (/\b(song|gaana|geet|music\s*video|story|kahani|katha|cartoon|documentary|comedy|meme|poem|shayari|visualizer|video\s*edit|editing|timeline|studio)\b/i.test(value)
    || /(?:गाना|गीत|भजन|कहानी|कथा|कार्टून|शायरी|कविता|स्टोरी)/.test(value)) {
    return false;
  }
  const hasVideoNoun = /\b(ai\s*video|ai\s*se\b.*\b(?:video|vido|vidio)|ai\s*clip|video\s*clip|short\s*clip|ai\s*animation|ltx|agnes|video|videos|vido|vidio|vdio|vedio|vdo|clip|clips|animation)\b/i.test(value)
    || /(?:वीडियो|विडियो|वीडीओ|क्लिप|एनिमेशन|एनीमेशन)/.test(value);
  const createVerb = /\b(bana\s*do|bana\s*de|bana\s*dein|bna\s*do|bna\s*de|bna\s*dein|bnado|bnade|bna\s*ke\s*do|bana\s*ke\s*do|banao|bnao|bno|bna|banayein|banaye|tayar\s*kro|taiyar\s*karo|karo|kro|kr\s*do|kar\s*do|create|make|generate|render)\b/i.test(value)
    || /(?:बनाओ|बना\s*दो|बना\s*दे|बनाएं|बनाना|बना\s*के\s*दो|बनाकर\s*दो|तैयार\s*करो|दिखाओ|करो|कर\s*दो)/.test(value);
  return hasVideoNoun && createVerb;
}

// Suno MCP MP3 Song / Track / Cover Song intent (bina "video/reel" maange song banana).
function wantsSunoSongRequest(text, hasAudio = false, chatMessages = []) {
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
  if (hasAudio && (/\b(cover|remix|remake|song|gaana|mp3|track|suno)\b/i.test(value) || /(?:कवर|रीमिक्स|गाना|सुनो)/.test(value)) && createVerb) {
    return true;
  }
  if (songNoun && createVerb) return true;
  if (isConversationalQuestionOrChat(value)) return false;
  if (Array.isArray(chatMessages) && chatMessages.length > 1) {
    const priorText = chatMessages
      .slice(0, -1)
      .map((m) => String(m?.content || ''))
      .join('\n');
    const priorIsSuno = /\b(suno|create_suno_song|nova ai music|cover\s*song|bhajan|lyrics)\b/i.test(priorText)
      || /\[(?:verse|chorus|स्थायी|अंतरा)/i.test(priorText);
    const followUpAction = /\b(bnao|bna|bana|bno|kr|karo|kro|generate|try|dubara|phir\s*se|fir\s*se|chalo|credit|abhi\s*bhi|song|gaana|suno)\b/i.test(value)
      || /(?:बनाओ|बना\s*दो|करो|फिर\s*से)/.test(value);
    if (priorIsSuno && followUpAction) return true;
  }
  return false;
}

// Multi-scene video editing tabhi jab user song video, story video ya video editing bole (ya MP3 attached ho).
function wantsVideoRequest(text, hasAudio = false) {
  const value = String(text || '').trim();
  if (!value && !hasAudio) return false;
  if (isConversationalQuestionOrChat(value)) return false;
  if (wantsAiVideoClipRequest(value)) return false;
  if (wantsSunoSongRequest(value, hasAudio)) return false;
  const createVerb = /\b(bana\s*do|bana\s*de|bana\s*dein|bna\s*do|bna\s*de|bna\s*dein|bnado|bnade|bna\s*ke\s*do|bana\s*ke\s*do|banao|bnao|bno|bna|banayein|banaye|tayar\s*kro|taiyar\s*karo|karo|kro|kr\s*do|kar\s*do|create|make|generate|render|edit|editing)\b/i.test(value)
    || /(?:बनाओ|बना\s*दो|बना\s*दे|बनाएं|बनाना|बना\s*के\s*दो|बनाकर\s*दो|तैयार\s*करो|एडिट|रेंडर|करो|कर\s*दो)/.test(value);
  const hasVideoWord = /\b(video|videos|vido|vidio|vdio|vedio|vdo|reel|reels|shorts|movie|visualizer)\b/i.test(value)
    || /(?:वीडियो|विडियो|वीडीओ|रील|शॉर्ट्स|मूवी|फिल्म)/.test(value);
  if (hasAudio) {
    return (hasVideoWord || /\b(song|gaana|geet|edit)\b/i.test(value)) && createVerb;
  }
  const hasStoryOrSongCue = /\b(song|gaana|gana|geet|music|mp3|story|kahani|katha|bhakti|bhajan|dharmik|devotional|cartoon|documentary|comedy|meme|poem|shayari|visualizer|timeline|studio)\b/i.test(value)
    || /(?:गाना|गीत|भजन|कहानी|कथा|भक्ति|धार्मिक|कार्टून|शायरी|कविता|स्टोरी)/.test(value);
  const explicitStudioPhrase = /\b(music\s*video|story\s*video|visualizer\s*video|video\s*(?:edit|editing)|edit\s+(?:this\s+|my\s+)?video)\b/i.test(value)
    || /(?:वीडियो\s*एडिट|एडिट\s*वीडियो|स्टोरी\s*वीडियो|कहानी\s*(?:का\s*)?वीडियो)/.test(value);
  return ((hasVideoWord && hasStoryOrSongCue) || explicitStudioPhrase) && createVerb;
}

// "ek photo banao", "तस्वीर बनाओ", "bholenath ki imeg bna do" — seedha image (simple chat par nahi).
function wantsImageRequest(text) {
  const value = String(text || '').trim();
  if (!value || isConversationalQuestionOrChat(value)) return false;
  const hasImageNoun = /\b(image|images|imge|imeg|imej|imaj|img|photo|photos|foto|photograph|picture|pictures|pic|pics|wallpaper|poster|logo|drawing|painting|portrait|thumbnail|banner|avatar|illustration|artwork|tasveer|tasvir|tasweer|chitra|chitr)\b/i.test(value)
    || /(?:इमेज|फ़ोटो|फोटो|तस्वीर|तसवीर|चित्र|पिक्चर|पिक|वॉलपेपर|पोस्टर|लोगो|पेंटिंग|ड्राइंग|स्केच)/.test(value);
  const hasImageVerb = /\b(bana\s*do|bana\s*de|bana\s*dein|bna\s*do|bna\s*de|bna\s*dein|bnado|bnade|bna\s*ke\s*do|bana\s*ke\s*do|banao|bnao|bno|bna|banayein|banaye|tayar\s*kro|taiyar\s*karo|karo|kro|kr\s*do|kar\s*do|create|make|generate|draw|paint|dikhao|dikha|nikalo|nkl)\b/i.test(value)
    || /(?:बनाओ|बना\s*दो|बना\s*दे|बनाएं|बनाना|बना\s*के\s*दो|बनाकर\s*दो|दिखाओ|दिखा\s*दो|निकालो|तैयार\s*करो|करो|कर\s*दो)/.test(value);
  return hasImageNoun && hasImageVerb;
}

// Chhota direct clip (seconds / clip / animation) — full story pipeline nahi, seedha API.
function wantsDirectClip(text) {
  const value = String(text || '').toLowerCase();
  if (/\b(second|seconds|sec|s)\b/.test(value) && /\d/.test(value)) return true;
  return /\b(clip|animation|animate|loop|gif|motion)\b/.test(value);
}

function wantsCodingRequest(text) {
  const value = String(text || '');
  const noun = /\b(code|coding|app|application|website|web\s*site|site|project|software|script|file|folder|bug|fix|debug|api|backend|frontend|component|function|database|db|html|css|javascript|python|node|react|flutter|server|page|ui|cmd|command|terminal|shell|git|github|test|run|build|npm|exe)\b/i;
  const verb = /\b(ban|bana|bna|bno|bnao|banayein|banaye|banao|likh|likho|create|build|develop|implement|fix|write|do|de|chal|chala|chalao|chalayein|run|test|push|pull|commit|login|start|check|debug|install)\b/i;
  return noun.test(value) && verb.test(value);
}

function wantsAgentOpsRequest(text) {
  const value = String(text || '').toLowerCase();
  if (wantsVideoRequest(value)) return false;
  return /\b(cmd|command|terminal|shell|git|github|push|commit|pull|login|gh-cli|npm|node|python|test|run|chalao|chalayein|chala|check|start|deploy|localhost|build karo|test karo|run karo)\b/i.test(value);
}

async function runChat(chat) {
  const history = apiMessages(chat);
  if (!history.length) return;

  const modes = { think: settings.modes.think, search: settings.modes.search, fun: settings.modes.fun };
  const assistant = { role: 'assistant', content: '', reasoning: '', sources: [], modes, pending: true, ts: Date.now() };
  chat.messages.push(assistant);
  renderMessages();
  scrollToBottom();

  const controller = new AbortController();
  stream = { controller, chatId: chat.id, assistant };
  syncComposer();

  const token = settings.apiKey || '';
  const body = {
    messages: history,
    tier: settings.tier === 'custom' ? 'auto' : settings.tier,
    temperature: settings.temperature,
    system: settings.system,
    modes,
    rootDir: settings.codingFolder || '',
  };
  if (settings.customModel) body.model = settings.customModel;
  else if (settings.provider !== 'nvidia' && PROVIDERS[settings.provider]?.model) {
    body.model = PROVIDERS[settings.provider].model;
  }

  let workTicker = null;
  const startWorkTicker = () => {
    if (workTicker) return;
    workTicker = setInterval(() => {
      if (!assistant.pending && !assistant.streaming) return;
      patchAssistant(chat, assistant);
    }, 1000);
  };
  startWorkTicker();
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        ...apiHeaders(),
        'content-type': 'application/json',
        'x-api-key': token,
        'x-provider': settings.provider || 'nvidia',
        'x-upstream-base': settings.baseUrl || PROVIDERS.nvidia.base,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Request failed (${response.status})`);
    }

    assistant.pending = false;
    assistant.streaming = true;
    patchAssistant(chat, assistant);

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let done = false;

    while (!done) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });

      let split;
      while ((split = buffer.indexOf('\n\n')) !== -1) {
        const raw = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);
        const line = raw.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;

        let event;
        try {
          event = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }

        if (event.type === 'meta') {
          assistant.model = event.model;
          if (event.sources?.length) {
            assistant.sources = event.sources;
            schedulePaint(chat, assistant);
          }
        } else if (event.type === 'delta') {
          if (event.reasoning) assistant.reasoning += event.reasoning;
          if (event.content) assistant.content += event.content;
          schedulePaint(chat, assistant);
        } else if (event.type === 'file') {
          assistant.agentFiles = assistant.agentFiles || [];
          assistant.agentFiles.push({ path: event.path, url: event.url });
          schedulePaint(chat, assistant);
        } else if (event.type === 'audio') {
          assistant.agentAudios = assistant.agentAudios || [];
          if (event.url && !assistant.agentAudios.some((a) => a.url === event.url)) {
            assistant.agentAudios.push({ url: event.url, title: event.title || 'Suno Song.mp3', path: event.path || '' });
          }
          schedulePaint(chat, assistant);
        } else if (event.type === 'suno_clip') {
          assistant.sunoClips = assistant.sunoClips || [];
          if (event.clip?.songUrl && !assistant.sunoClips.some((c) => c.songUrl === event.clip.songUrl)) {
            assistant.sunoClips.push(event.clip);
          }
          schedulePaint(chat, assistant);
        } else if (event.type === 'error') {
          assistant.error = event.error || 'The model stopped unexpectedly.';
        } else if (event.type === 'done') {
          done = true;
        }
      }
    }

    if (!assistant.content && !assistant.error) {
      assistant.error = 'The model returned an empty response. Try again or switch the model tier.';
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      if (!assistant.content && !assistant.reasoning) assistant.error = 'Stopped before any output.';
    } else {
      assistant.error = err.message || 'Something went wrong.';
      if (/api key|401|unauthor/i.test(assistant.error)) refreshKeyStatus();
    }
  } finally {
    if (workTicker) clearInterval(workTicker);
    assistant.finishedTs = Date.now();
    assistant.pending = false;
    assistant.streaming = false;
    stream = null;
    touch(chat);
    renderMessages();
    syncComposer();
    scrollToBottom(true);
    els.input.focus();
    queueMicrotask(() => drainQueuedTurns());
  }
}

async function runAgent(chat) {
  const history = apiMessages(chat);
  if (!history.length) return;

  const modes = {
    agent: true,
    think: settings.modes.think,
    search: settings.modes.search,
    fun: settings.modes.fun,
  };
  const assistant = {
    role: 'assistant',
    content: '',
    reasoning: '',
    sources: [],
    steps: [],
    tools: [],
    agentFiles: [],
    agentAudios: [],
    agentImages: [],
    modes,
    pending: true,
    ts: Date.now(),
  };
  chat.messages.push(assistant);
  renderMessages();
  scrollToBottom();

  const controller = new AbortController();
  stream = { controller, chatId: chat.id, assistant };
  syncComposer();

  const body = {
    messages: history,
    tier: settings.tier === 'custom' ? 'auto' : settings.tier,
    temperature: settings.temperature,
    system: settings.system,
    modes,
    chatId: chat.id,
    rootDir: settings.codingFolder || '',
    autoMode: settings.autoMode !== false,
  };
  if (settings.customModel) body.model = settings.customModel;
  else if (settings.provider !== 'nvidia' && PROVIDERS[settings.provider]?.model) {
    body.model = PROVIDERS[settings.provider].model;
  }

  let aborted = false;
  let workTicker = null;
  workTicker = setInterval(() => {
    if (!assistant.pending && !assistant.streaming) return;
    patchAssistant(chat, assistant);
  }, 1000);
  try {
    const response = await fetch('/api/agent', {
      method: 'POST',
      headers: {
        ...apiHeaders(),
        'content-type': 'application/json',
        'x-api-key': settings.apiKey || '',
        'x-provider': settings.provider || 'nvidia',
        'x-upstream-base': settings.baseUrl || PROVIDERS.nvidia.base,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Request failed (${response.status})`);
    }

    assistant.pending = false;
    assistant.streaming = true;
    patchAssistant(chat, assistant);

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let done = false;

    while (!done) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });

      let split;
      while ((split = buffer.indexOf('\n\n')) !== -1) {
        const raw = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);
        const line = raw.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;

        let event;
        try {
          event = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }

        switch (event.type) {
          case 'meta':
            assistant.model = event.model;
            break;
          case 'step':
            assistant.steps.push(event.label || 'Working…');
            schedulePaint(chat, assistant);
            break;
          case 'tool':
            assistant.tools.push({
              name: event.name,
              label: event.label || event.name,
              args: event.args || {},
              status: 'running',
            });
            schedulePaint(chat, assistant);
            break;
          case 'tool_result': {
            const tool = [...assistant.tools]
              .reverse()
              .find((item) => item.name === event.name && item.status === 'running');
            if (tool) {
              tool.status = 'done';
              tool.result = event.result || '';
            } else {
              assistant.tools.push({
                name: event.name,
                label: event.name,
                status: 'done',
                result: event.result || '',
              });
            }
            schedulePaint(chat, assistant);
            break;
          }
          case 'file':
            assistant.agentFiles.push({ path: event.path, url: event.url });
            schedulePaint(chat, assistant);
            break;
          case 'audio':
            assistant.agentAudios = assistant.agentAudios || [];
            if (event.url && !assistant.agentAudios.some((a) => a.url === event.url)) {
              assistant.agentAudios.push({ url: event.url, title: event.title || 'Suno Song.mp3', path: event.path || '' });
            }
            schedulePaint(chat, assistant);
            break;
          case 'suno_clip':
            assistant.sunoClips = assistant.sunoClips || [];
            if (event.clip?.songUrl && !assistant.sunoClips.some((c) => c.songUrl === event.clip.songUrl)) {
              assistant.sunoClips.push(event.clip);
            }
            schedulePaint(chat, assistant);
            break;
          case 'image':
            assistant.agentImages.push(event.url);
            schedulePaint(chat, assistant);
            break;
          case 'media_job':
            if (event.job?.id) {
              studioState.jobId = event.job.id;
              upsertJobMessage(chat, event.job);
              applyJobUpdate(event.job);
              syncStudioEffectsFromJob(event.job);
              renderStudioDashboard();
            }
            break;
          case 'open_url':
            assistant.content += `\n\n🌐 [Open ${event.url}](${event.url})\n`;
            schedulePaint(chat, assistant);
            try {
              window.open(event.url, '_blank', 'noopener,noreferrer');
            } catch {
              /* link is still shown in the reply */
            }
            break;
          case 'delta':
            if (event.reasoning) assistant.reasoning += event.reasoning;
            if (event.content) assistant.content += event.content;
            schedulePaint(chat, assistant);
            break;
          case 'error':
            assistant.error = event.error || 'The agent stopped unexpectedly.';
            break;
          case 'done':
            done = true;
            break;
          default:
            break;
        }
      }
    }

    if (!assistant.content && !assistant.error && !assistant.agentFiles.length && !assistant.agentImages.length && !(assistant.sunoClips?.length) && !(assistant.agentAudios?.length)) {
      assistant.error = 'The agent finished without a reply. Try again or switch models.';
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      aborted = true;
      if (!assistant.content && !assistant.reasoning && !assistant.tools.length) {
        assistant.error = 'Stopped before any output.';
      }
    } else {
      assistant.error = err.message || 'Something went wrong.';
      if (/api key|401|unauthor/i.test(assistant.error)) refreshKeyStatus();
    }
  } finally {
    if (workTicker) clearInterval(workTicker);
    assistant.finishedTs = Date.now();
    if (!aborted) playCompletionSound(assistant.error ? 'error' : 'done');
    assistant.pending = false;
    assistant.streaming = false;
    stream = null;
    touch(chat);
    renderMessages();
    syncComposer();
    scrollToBottom(true);
    els.input.focus();
    queueMicrotask(() => drainQueuedTurns());
  }
}

let puterLoadPromise = null;
function loadPuter() {
  if (window.puter?.ai?.txt2img) return Promise.resolve(window.puter);
  if (!puterLoadPromise) {
    puterLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://js.puter.com/v2/';
      script.async = true;
      script.onload = () =>
        window.puter ? resolve(window.puter) : reject(new Error('Puter script load nahi hua.'));
      script.onerror = () => reject(new Error('Puter script load nahi hua.'));
      document.head.appendChild(script);
    });
  }
  return puterLoadPromise;
}

function puterIsSignedIn() {
  try {
    return Boolean(window.puter?.auth?.isSignedIn?.());
  } catch {
    return false;
  }
}

async function generatePuterBrowserImage(prompt, ratio = '16:9') {
  const puter = await loadPuter();
  if (!puterIsSignedIn()) {
    throw new Error('Puter AI ke liye pehle Settings → “Enable free images” dabayein (one-click free account).');
  }
  const result = await puter.ai.txt2img(String(prompt || '').slice(0, 2048), {
    model: 'openai/gpt-image-2.6-flare',
    quality: 'low',
    aspect_ratio: ratio === '1:1' || ratio === '9:16' ? ratio : '16:9',
  });
  const src = String(result?.src || result || '');
  if (!/^(blob:|data:|https?:\/\/)/i.test(src)) throw new Error('Puter ne image URL nahi diya.');
  return src;
}

const HF_BROWSER_SPACES = [
  'https://black-forest-labs-flux-1-schnell.hf.space',
  'https://evalstate-flux1-schnell.hf.space',
];

async function fetchHfBrowserFile(ref, space, token) {
  let target = '';
  if (typeof ref === 'string') {
    target = /^https?:\/\//i.test(ref) ? ref : ref.startsWith('/') ? `${space}${ref}` : `${space}/gradio_api/file=${ref}`;
  } else if (ref?.url) {
    target = String(ref.url);
  } else if (ref?.path) {
    target = String(ref.path).startsWith('/') ? `${space}${ref.path}` : `${space}/gradio_api/file=${ref.path}`;
  } else {
    throw new Error('HF Flux ne image return nahi ki.');
  }
  const useToken = token && /(^|\.)huggingface\.co$|(^|\.)hf\.space$/i.test(new URL(target).hostname);
  const headers = useToken ? { authorization: `Bearer ${token}` } : {};
  let response = await fetch(target, { headers });
  if (!response.ok && useToken) response = await fetch(target);
  if (!response.ok) throw new Error(`HF image download failed (${response.status}).`);
  return URL.createObjectURL(await response.blob());
}

async function callHfBrowserSpace(space, prompt, width, height, token) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const submitted = await fetch(`${space}/gradio_api/call/infer`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ data: [String(prompt || '').slice(0, 2048), 0, true, width, height, 4] }),
  });
  const submittedText = await submitted.text().catch(() => '');
  if (!submitted.ok) throw new Error(`HF Flux Space unavailable (${submitted.status}).`);
  let eventId = '';
  try {
    eventId = JSON.parse(submittedText).event_id || '';
  } catch {
    /* ignore */
  }
  if (!eventId) throw new Error('HF Flux ne job id nahi diya.');
  const stream = await fetch(`${space}/gradio_api/call/infer/${eventId}`, { headers });
  const raw = await stream.text();
  let imageRef = null;
  let errorDetail = '';
  for (const block of raw.split('\n\n')) {
    const event = /^event:\s*(\S+)/m.exec(block);
    const payload = /^data:\s*(.+)$/m.exec(block);
    if (!event || !payload) continue;
    if (event[1] === 'complete') {
      try {
        const parsed = JSON.parse(payload[1]);
        if (parsed && parsed[0]) imageRef = parsed[0];
      } catch {
        /* ignore */
      }
    }
    if (event[1] === 'error') errorDetail = payload[1] === 'null' ? '' : payload[1].slice(0, 120);
  }
  if (imageRef) return fetchHfBrowserFile(imageRef, space, token);
  throw new Error(`HF Flux queue busy${errorDetail ? ` (${errorDetail})` : ' (null)'}.`);
}

function hfQuotaError(data) {
  const runs = data?.runs || {};
  const remaining = Number(runs.remaining);
  const seconds = Number(data?.current);
  if (remaining !== 0 && !(seconds < 60)) return null;
  const reset = remaining === 0 ? runs.resetsAt : data?.resetsAt;
  const when = reset ? new Date(reset).toLocaleString() : 'thodi der baad';
  return new Error(
    `HF free GPU quota khatam hai (${runs.used || 0}/${runs.limit || 0} runs, ${Math.max(0, Math.floor(seconds))}s left). Reset: ${when}. Tab ${when === 'thodi der baad' ? 'thodi der baad' : 'uske baad'} try karein.`,
  );
}

async function checkHfBrowserQuota(token) {
  if (!token) return;
  let data = null;
  try {
    const response = await fetch('https://huggingface.co/api/spaces/zero-gpu/quota', {
      headers: { authorization: `Bearer ${token}` },
    });
    if (response.ok) data = await response.json().catch(() => null);
  } catch {
    return;
  }
  const error = hfQuotaError(data);
  if (error) {
    error.isHfQuota = true;
    throw error;
  }
}

async function generateHuggingFaceImageBrowser(prompt, ratio = '16:9') {
  const size = ratio === '9:16' ? [768, 1344] : ratio === '1:1' ? [1024, 1024] : [1344, 768];
  const [width, height] = size;
  const token = String(settings.mediaCredentials?.hfToken || '').trim();
  await checkHfBrowserQuota(token);
  let lastError = null;
  for (const space of HF_BROWSER_SPACES) {
    try {
      return await callHfBrowserSpace(space, prompt, width, height, token);
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(`Hugging Face Flux abhi image nahi bana pa raha. ${lastError?.message || ''}`.trim());
}

async function pollImagineJob(jobId, assistant, chat) {
  const deadline = Date.now() + 15 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    let state = null;
    try {
      const response = await fetch(`/api/imagine/job/${encodeURIComponent(jobId)}`);
      state = await response.json().catch(() => null);
    } catch {
      continue;
    }
    if (!state) continue;
    if (state.status === 'done' && state.images?.length) return state.images;
    if (state.status === 'error') throw new Error(state.error || 'Image generation fail hui.');
    if (state.step && assistant.step !== state.step) {
      assistant.step = state.step;
      renderMessages();
    }
  }
  throw new Error('Image generation time out ho gaya — dobara try karein.');
}

async function loadServerImages(chat, assistant, provider, imagineUrl) {
  const response = await fetch(`${imagineUrl(provider)}&multi=1`, { headers: apiHeaders() });
  const data = await response.json().catch(() => null);
  // 202 = slow provider (Arena / ChatGPT) → job id mila, polling karo.
  if (response.status === 202 && data?.jobId) {
    assistant.imagineJobId = data.jobId;
    assistant.status = 'loading';
    touch(chat);
    renderMessages();
    const images = await pollImagineJob(data.jobId, assistant, chat);
    assistant.images = images;
    assistant.url = images[0];
    assistant.provider = data.provider || provider;
    assistant.status = 'done';
    assistant.imagineJobId = null;
    touch(chat);
    renderMessages();
    return;
  }
  if (!response.ok || !data?.images?.length) {
    throw new Error(data?.error || `Image generation failed (${response.status}).`);
  }
  // Server ne file URL diya hai to wahi use karo (localStorage me base64 bhaari padti hai).
  const urls = Array.isArray(data.urls) ? data.urls.filter(Boolean) : [];
  assistant.images = urls.length ? urls : data.images;
  assistant.url = assistant.images[0];
  assistant.provider = data.provider || provider;
  assistant.status = 'done';
  touch(chat);
  renderMessages();
}

async function generateImage(chat, prompt) {
  const seed = Math.floor(Math.random() * 1_000_000);
  const provider = settings.imageProvider || DEFAULT_SETTINGS.imageProvider;
  const assistant = {
    role: 'assistant',
    kind: 'image',
    prompt,
    url: '',
    images: [],
    seed,
    status: 'loading',
    ts: Date.now(),
  };
  chat.messages.push(assistant);
  touch(chat);
  renderMessages();
  scrollToBottom();
  syncComposer();

  const isLocal = appIsLocal;
  // Image-edit models (NVIDIA FLUX.1 Kontext) ke liye chat ka last image source banega.
  const lastImageUrl = (() => {
    for (let index = chat.messages.length - 1; index >= 0; index -= 1) {
      const message = chat.messages[index];
      const candidates = [
        ...(Array.isArray(message.images) ? message.images.slice().reverse() : []),
        message.url,
      ].filter(Boolean);
      for (const url of candidates) {
        if (String(url).startsWith('/workspace/')) return String(url);
      }
    }
    return '';
  })();
  const imagineUrl = (p) =>
    `/api/imagine?prompt=${encodeURIComponent(prompt)}&seed=${seed}` +
    `&ratio=${encodeURIComponent(settings.imageRatio || '16:9')}` +
    `&model=${encodeURIComponent(settings.mediaModels.image || 'auto')}` +
    `&provider=${encodeURIComponent(p)}` +
    (lastImageUrl ? `&source=${encodeURIComponent(lastImageUrl)}` : '');

  if (provider === 'puter') {
    try {
      assistant.url = await generatePuterBrowserImage(prompt, settings.imageRatio || '16:9');
      assistant.images = [assistant.url];
      assistant.provider = 'puter';
      assistant.status = 'done';
      touch(chat);
      renderMessages();
      return;
    } catch (err) {
      assistant.status = 'error';
      assistant.error = err.message;
      touch(chat);
      renderMessages();
      return;
    }
  }

  // Live site par Puter signed-in ho to pehle wahi chalao — HF quota/Bing captcha se bachat.
  if (provider === 'auto' && !isLocal) {
    try {
      await loadPuter();
      if (puterIsSignedIn()) {
        assistant.url = await generatePuterBrowserImage(prompt, settings.imageRatio || '16:9');
        assistant.images = [assistant.url];
        assistant.provider = 'puter';
        assistant.status = 'done';
        touch(chat);
        renderMessages();
        return;
      }
    } catch {
      /* signed-out ya load fail — HF fallback */
    }
  }

  // Local PC image worker connected ho to seedha server par bhejo — wahan Bing UI se banega.
  const workerReady = Boolean(
    serverConfig.imageWorkerConnected || serverConfig.mediaProviders?.imageWorker,
  );
  if (provider === 'auto' && !isLocal && workerReady) {
    try {
      await loadServerImages(chat, assistant, 'auto', imagineUrl);
      return;
    } catch (err) {
      // Worker offline ho to neeche HF / direct fallback chalao.
      assistant.error = err.message;
    }
  }

  const tryBrowserHf = provider === 'huggingface' || (provider === 'auto' && !isLocal);
  if (tryBrowserHf) {
    try {
      assistant.url = await generateHuggingFaceImageBrowser(prompt, settings.imageRatio || '16:9');
      assistant.images = [assistant.url];
      assistant.provider = 'huggingface';
      assistant.status = 'done';
      touch(chat);
      renderMessages();
      return;
    } catch (err) {
      if (provider === 'huggingface') {
        assistant.status = 'error';
        assistant.error = err.message;
        touch(chat);
        renderMessages();
        return;
      }
    }
  }

  try {
    await loadServerImages(chat, assistant, provider, imagineUrl);
  } catch (err) {
    assistant.status = 'error';
    assistant.error = err.message || assistant.error || 'Image generation failed.';
    touch(chat);
    renderMessages();
  }
}

/* ------------------------------ video studio ------------------------------- */

function inferVideoType(prompt, hasAudio) {
  const text = String(prompt || '').toLowerCase();
  if (hasAudio || /\b(song|gaana|music\s*video|mp3|audio)\b/i.test(text)) return 'song';
  if (/meme|funny|comedy|joke|hassi|comedy/.test(text)) return 'meme';
  if (/cartoon|anime|comic|chibi/.test(text)) return 'cartoon';
  return 'story';
}

function inferVideoStyle(prompt, type) {
  const text = String(prompt || '').toLowerCase();
  if (/cartoon|anime|comic/.test(text)) return 'cartoon';
  if (/meme|funny|comedy/.test(text) || type === 'meme') return 'meme';
  if (/cinematic|movie|film|dramatic/.test(text) || type === 'song') return 'cinematic';
  return 'cinematic';
}

function inferVideoFx(prompt) {
  const text = String(prompt || '').toLowerCase();
  const fx = [];
  if (/glitch/.test(text)) fx.push('glitch');
  if (/shake|action/.test(text)) fx.push('shake');
  if (/sparkle|glow|magic/.test(text)) fx.push('sparkle');
  if (/zoom/.test(text)) fx.push('zoom');
  if (/pan|slide|travel/.test(text)) fx.push('pan');
  return fx.length ? fx : ['zoom', 'pan'];
}

function inferVideoTransitions(prompt) {
  const text = String(prompt || '').toLowerCase();
  const list = [];
  if (/wipe/.test(text)) list.push('wipe');
  if (/slide/.test(text)) list.push('slide');
  if (/fade|soft|emotional/.test(text)) list.push('fade');
  return list.length ? list : ['fade', 'zoom'];
}

/* ------------------------- CapCut-style video studio ----------------------- */

const STUDIO_LAYOUT_PRESETS = {
  focus: { panelWidth: 260, timelineRatio: 0.24, panelHidden: false },
  balanced: { panelWidth: 300, timelineRatio: 0.32, panelHidden: false },
  timeline: { panelWidth: 300, timelineRatio: 0.45, panelHidden: false },
};
const studioLayoutHistory = { past: [], future: [] };

function studioClamp(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || min));
}

function defaultStudioLayout() {
  const preset = STUDIO_LAYOUT_PRESETS.balanced;
  return {
    panelWidth: preset.panelWidth,
    timelineHeight: Math.round(window.innerHeight * preset.timelineRatio),
    panelHidden: false,
    locked: false,
    clipScale: 1,
    snap: true,
    splitMarks: [],
    muted: { video: false, image: false, audio: false },
  };
}

function loadStudioLayout() {
  const fallback = defaultStudioLayout();
  try {
    const saved = JSON.parse(localStorage.getItem('nova-studio-layout-v2') || '{}');
    const merged = {
      ...fallback,
      ...saved,
      muted: { ...fallback.muted, ...(saved.muted || {}) },
    };
    if (!Array.isArray(merged.splitMarks)) merged.splitMarks = [];
    return merged;
  } catch {
    return fallback;
  }
}

function saveStudioLayout() {
  try {
    localStorage.setItem('nova-studio-layout-v2', JSON.stringify(studioState.layout));
  } catch {
    /* storage unavailable — layout current session me rehta hai */
  }
}

function applyStudioLayout() {
  const layout = studioState.layout || defaultStudioLayout();
  studioState.layout = layout;
  els.studio.style.setProperty('--studio-panel-w', `${studioClamp(layout.panelWidth, 220, 520)}px`);
  els.studio.style.setProperty('--studio-timeline-h', `${studioClamp(layout.timelineHeight, 220, Math.round(window.innerHeight * 0.6))}px`);
  els.studio.style.setProperty('--studio-clip-scale', String(studioClamp(layout.clipScale ?? 1, 0.25, 100)));
  els.studio.classList.toggle('panel-hidden', Boolean(layout.panelHidden));
  els.studio.classList.toggle('layout-locked', Boolean(layout.locked));
  if (els.studioLockBtn) els.studioLockBtn.textContent = layout.locked ? 'Unlock UI' : 'Lock UI';
  if (els.studioTogglePanel) els.studioTogglePanel.textContent = layout.panelHidden ? 'Show panel' : 'Hide panel';
  if (els.studioLayoutBtn) els.studioLayoutBtn.hidden = Boolean(layout.locked);
  els.studioSnap?.classList.toggle('on', layout.snap !== false);
  syncStudioUndoButtons();
  renderStudioSplitMarks();
  applyStudioMute();
}

function syncStudioUndoButtons() {
  const canUndo = studioState.timelineHistory.past.length > 0 || studioLayoutHistory.past.length > 0;
  const canRedo = studioState.timelineHistory.future.length > 0 || studioLayoutHistory.future.length > 0;
  if (els.studioUndo) els.studioUndo.disabled = !canUndo;
  if (els.studioRedo) els.studioRedo.disabled = !canRedo;
}

function persistStudioTimelineHistory() {
  try {
    const trimmed = {
      past: (studioState.timelineHistory.past || []).slice(-20),
      future: (studioState.timelineHistory.future || []).slice(-20),
    };
    localStorage.setItem('nova.studio.undo.v1', JSON.stringify(trimmed));
  } catch { /* ignore quota */ }
}

function snapshotStudioJobTimeline(job) {
  if (!job?.id) return null;
  return {
    jobId: job.id,
    durationSeconds: Number(job.durationSeconds) || 60,
    scenes: JSON.parse(JSON.stringify(job.scenes || [])),
    visualBeats: JSON.parse(JSON.stringify(job.visualBeats || [])),
    imagePrompts: JSON.parse(JSON.stringify(job.imagePrompts || [])),
    trackList: JSON.parse(JSON.stringify(job.trackList || [])),
    sourceAssets: JSON.parse(JSON.stringify(job.sourceAssets || [])),
    audioPath: job.audioPath || null,
    audioName: job.audioName || null,
    audioDurationSeconds: Number(job.audioDurationSeconds) || 0,
    narrationPath: job.narrationPath || null,
    ambientPath: job.ambientPath || null,
    bgmPath: job.bgmPath || null,
    sceneCount: Number(job.sceneCount) || (job.scenes?.length || 0),
    status: job.status || 'awaiting-render',
    progress: Number(job.progress) || 0,
    step: job.step || '',
    outputUrl: job.outputUrl || null,
    output: job.output || null,
  };
}

function pushStudioTimelineSnapshot(job) {
  const snap = snapshotStudioJobTimeline(job);
  if (!snap) return;
  studioState.timelineHistory.past.push(snap);
  if (studioState.timelineHistory.past.length > 25) studioState.timelineHistory.past.shift();
  studioState.timelineHistory.future.length = 0;
  persistStudioTimelineHistory();
  syncStudioUndoButtons();
}

async function applyStudioTimelineSnapshot(snapshot) {
  if (!snapshot?.jobId) return false;
  const { jobId, ...patch } = snapshot;
  const updated = await patchStudioJob(jobId, patch);
  if (updated?.id) {
    const idx = mediaJobs.findIndex((item) => item.id === updated.id);
    if (idx >= 0) mediaJobs[idx] = updated;
    else mediaJobs.unshift(updated);
  } else {
    await loadMediaJobs();
  }
  studioState.jobId = jobId;
  studioState.selection.clear();
  studioState.lastSelected = null;
  renderStudioDashboard();
  syncStudioPreviewFrame(studioPlayheadTime());
  return true;
}

async function undoStudioAction() {
  if (studioState.timelineHistory.past.length) {
    const previous = studioState.timelineHistory.past.pop();
    const job = mediaJobs.find((item) => item.id === previous.jobId) || currentStudioJob();
    const currentSnap = snapshotStudioJobTimeline(job);
    try {
      await applyStudioTimelineSnapshot(previous);
      if (currentSnap) studioState.timelineHistory.future.push(currentSnap);
      persistStudioTimelineHistory();
      toast('↩ Timeline edit undo ho gaya — wapis aa gaya');
    } catch (err) {
      // Restore snapshot back on stack so Undo never gets lost!
      studioState.timelineHistory.past.push(previous);
      toast(err?.message || 'Timeline undo fail hua');
    }
    syncStudioUndoButtons();
    return;
  }
  undoStudioLayout();
  syncStudioUndoButtons();
}

async function redoStudioAction() {
  if (studioState.timelineHistory.future.length) {
    const next = studioState.timelineHistory.future.pop();
    const job = mediaJobs.find((item) => item.id === next.jobId) || currentStudioJob();
    const currentSnap = snapshotStudioJobTimeline(job);
    try {
      await applyStudioTimelineSnapshot(next);
      if (currentSnap) studioState.timelineHistory.past.push(currentSnap);
      persistStudioTimelineHistory();
      toast('↪ Timeline edit redo ho gaya');
    } catch (err) {
      studioState.timelineHistory.future.push(next);
      toast(err?.message || 'Timeline redo fail hua');
    }
    syncStudioUndoButtons();
    return;
  }
  redoStudioLayout();
  syncStudioUndoButtons();
}

function snapshotStudioLayout() {
  return JSON.parse(JSON.stringify(studioState.layout || defaultStudioLayout()));
}

function setStudioLayout(patch, persist = true) {
  const before = snapshotStudioLayout();
  studioState.layout = { ...before, ...patch };
  applyStudioLayout();
  if (persist) {
    studioLayoutHistory.past.push(before);
    if (studioLayoutHistory.past.length > 30) studioLayoutHistory.past.shift();
    studioLayoutHistory.future.length = 0;
    saveStudioLayout();
    syncStudioUndoButtons();
  }
}

function undoStudioLayout() {
  if (!studioLayoutHistory.past.length) return;
  const current = snapshotStudioLayout();
  const previous = studioLayoutHistory.past.pop();
  studioLayoutHistory.future.push(current);
  studioState.layout = previous;
  applyStudioLayout();
  saveStudioLayout();
}

function redoStudioLayout() {
  if (!studioLayoutHistory.future.length) return;
  const current = snapshotStudioLayout();
  const next = studioLayoutHistory.future.pop();
  studioLayoutHistory.past.push(current);
  studioState.layout = next;
  applyStudioLayout();
  saveStudioLayout();
}

function applyStudioMute() {
  const muted = studioState.layout?.muted || {};
  els.studioMuteVideo?.classList.toggle('off', Boolean(muted.video));
  els.studioMuteImage?.classList.toggle('off', Boolean(muted.image));
  els.studioMuteAudio?.classList.toggle('off', Boolean(muted.audio));
  els.studioTimeline?.closest('.timeline-track')?.classList.toggle('track-muted', Boolean(muted.video));
  els.studioImageTimeline?.closest('.timeline-track')?.classList.toggle('track-muted', Boolean(muted.image));
  document.querySelector('.timeline-track--audio')?.classList.toggle('track-muted', Boolean(muted.audio));
  document.querySelectorAll('#studioTracks .multi-track--video').forEach((row) => row.classList.toggle('muted', Boolean(muted.video)));
  document.querySelectorAll('#studioTracks .multi-track--image').forEach((row) => row.classList.toggle('muted', Boolean(muted.image)));
  document.querySelectorAll('#studioTracks .multi-track--audio').forEach((row) => row.classList.toggle('muted', Boolean(muted.audio)));
  if (els.studioPreview) els.studioPreview.muted = Boolean(muted.video || muted.audio);
  if (studioState.audio) studioState.audio.muted = Boolean(muted.audio);
}

function toggleStudioTrack(track) {
  if (!studioState.layout) studioState.layout = loadStudioLayout();
  const muted = { ...(studioState.layout.muted || {}) };
  muted[track] = !muted[track];
  setStudioLayout({ muted });
  const label = { video: 'Video', image: 'Images', audio: 'Audio' }[track] || track;
  toast(`${label} track ${muted[track] ? 'muted' : 'unmuted'}`);
}

function renderStudioSplitMarks() {
  document.querySelectorAll('.studio-split-mark').forEach((node) => node.remove());
  const dock = document.querySelector('.timeline-dock');
  if (!dock) return;
  const marks = Array.isArray(studioState.layout?.splitMarks) ? studioState.layout.splitMarks : [];
  const duration = studioTimelineDuration();
  const pps = studioState.timelinePps || studioTimelinePixelsPerSecond(duration);
  const scroll = Number(studioState.timelineScroll) || 0;
  for (const seconds of marks) {
    const left = STUDIO_TIMELINE_HEAD_W + seconds * pps - scroll;
    if (left < STUDIO_TIMELINE_HEAD_W) continue;
    const mark = document.createElement('span');
    mark.className = 'studio-split-mark';
    mark.style.left = `${Math.round(left)}px`;
    mark.title = `Split ${formatStudioClock(seconds)}`;
    dock.append(mark);
  }
}

function splitStudioAtPlayhead() {
  const seconds = Math.round(studioPlayheadTime() * 100) / 100;
  const marks = Array.isArray(studioState.layout?.splitMarks) ? [...studioState.layout.splitMarks] : [];
  marks.push(seconds);
  setStudioLayout({ splitMarks: marks.slice(-24) });
  toast(`Split mark ${formatStudioClock(seconds)} par lag gaya`);
}

function toggleStudioSnap() {
  const snap = studioState.layout?.snap === false;
  setStudioLayout({ snap });
  toast(snap ? 'Snap on — clips se jud jayenge' : 'Snap off');
}

function zoomStudioClips(direction) {
  const current = Number(studioState.layout?.clipScale) || 1;
  // Multiplicative step — 1x se 100x tak pahunche (audio detail dekhne ke liye).
  const factor = direction === 0 ? 0 : (direction > 0 ? 1.6 : 1 / 1.6);
  const next = direction === 0 ? 1 : studioClamp(current * factor, 0.25, 100);
  setStudioLayout({ clipScale: Number(next.toFixed(2)), fitTimeline: direction === 0 });
  // Naye scale par ruler, clips aur playhead dobara align ho.
  refreshStudioTimelineScale();
  toast(direction === 0 ? 'Timeline Fit to Screen' : `Timeline zoom ${next >= 10 ? Math.round(next) : next.toFixed(1)}×`);
}

// Scale badalne ke baad ruler + clips + playhead ko ek hi pps par laao.
function refreshStudioTimelineScale() {
  const duration = studioTimelineDuration();
  studioState.timelineScroll = 0;
  renderStudioRuler(duration);
  renderStudioTracks(currentStudioJob());
  // Zoom ke baad playhead jo tha wahi dikhna chahiye — scroll ko wahi par rakho.
  const pps = studioState.timelinePps || studioTimelinePixelsPerSecond(duration);
  const lane = document.querySelector('.multi-track-lane');
  const current = studioPlayheadTime();
  if (lane && lane.scrollWidth > lane.clientWidth) {
    const scroll = Math.max(0, Math.min(lane.scrollWidth - lane.clientWidth, current * pps - lane.clientWidth * 0.35));
    studioState.timelineScroll = scroll;
    lane.scrollLeft = scroll;
  }
  syncStudioTimelineScroll();
  updateStudioPlayhead();
}

function startStudioResize(event, type) {
  if (studioState.layout?.locked) return;
  event.preventDefault();
  const handle = event.currentTarget;
  const startX = event.clientX;
  const startY = event.clientY;
  const startPanel = Number(studioState.layout?.panelWidth) || 300;
  const startTimeline = Number(studioState.layout?.timelineHeight) || 250;
  handle.classList.add('dragging');
  try { handle.setPointerCapture(event.pointerId); } catch { /* no capture */ }

  const move = (pointer) => {
    if (type === 'panel') {
      setStudioLayout({
        panelWidth: studioClamp(startPanel + pointer.clientX - startX, 220, Math.min(520, window.innerWidth - 420)),
      }, false);
    } else {
      setStudioLayout({
        timelineHeight: studioClamp(startTimeline + startY - pointer.clientY, 220, Math.round(window.innerHeight * 0.6)),
      }, false);
    }
  };
  const stop = () => {
    handle.classList.remove('dragging');
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', stop);
    handle.removeEventListener('pointercancel', stop);
    saveStudioLayout();
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);
}

function setupStudioLayoutControls() {
  studioState.layout = loadStudioLayout();
  applyStudioLayout();
  els.studioPanelResizer?.addEventListener('pointerdown', (event) => startStudioResize(event, 'panel'));
  els.studioTimelineResizer?.addEventListener('pointerdown', (event) => startStudioResize(event, 'timeline'));
  els.studioLayoutBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    els.studioLayoutMenu.hidden = !els.studioLayoutMenu.hidden;
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest?.('.timeline-tools') && els.studioLayoutMenu) els.studioLayoutMenu.hidden = true;
  });
  els.studioLayoutMenu?.addEventListener('click', (event) => {
    const preset = event.target.closest('[data-layout]')?.dataset.layout;
    if (preset && STUDIO_LAYOUT_PRESETS[preset]) {
      const chosen = STUDIO_LAYOUT_PRESETS[preset];
      setStudioLayout({
        panelWidth: chosen.panelWidth,
        timelineHeight: Math.round(window.innerHeight * chosen.timelineRatio),
        panelHidden: chosen.panelHidden,
      });
      els.studioLayoutMenu.hidden = true;
      toast(`Layout: ${preset === 'focus' ? 'Focus player' : preset === 'timeline' ? 'Long timeline' : 'Balanced'}`);
    }
  });
  els.studioTogglePanel?.addEventListener('click', () => {
    const hidden = !studioState.layout.panelHidden;
    setStudioLayout({ panelHidden: hidden });
    els.studioLayoutMenu.hidden = true;
    toast(hidden ? 'Left panel hidden' : 'Left panel shown');
  });
  els.studioResetLayout?.addEventListener('click', () => {
    setStudioLayout(defaultStudioLayout());
    els.studioLayoutMenu.hidden = true;
    toast('Layout reset');
  });
  els.studioLockBtn?.addEventListener('click', () => {
    const locked = !studioState.layout.locked;
    setStudioLayout({ locked });
    if (locked) els.studioLayoutMenu.hidden = true;
    toast(locked ? 'UI locked — ab layout fix hai' : 'UI unlocked — resize again');
  });
  els.studioUndo?.addEventListener('click', undoStudioAction);
  els.studioRedo?.addEventListener('click', redoStudioAction);
  els.studioExitBtn?.addEventListener('click', closeStudio);
}

function formatStudioClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  return `${String(minutes).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function studioVideoDuration() {
  const live = Number(els.studioPreview?.duration);
  if (Number.isFinite(live) && live > 0) return live;
  const job = mediaJobs.find((item) => item.id === studioState.jobId) || mediaJobs.find((item) => item.studio);
  return Number(job?.durationSeconds) || 60;
}

// Timeline ka ek scale: ruler, clips aur playhead sab isi par baithte hain.
const STUDIO_TIMELINE_HEAD_W = 92;

function studioTimelineDuration() {
  const job = mediaJobs.find((item) => item.id === studioState.jobId) || mediaJobs.find((item) => item.studio);
  const jobDuration = Number(job?.durationSeconds) || 0;
  const audioDuration = Number(job?.audioDurationSeconds) || 0;
  // Preview sirf tabhi count ho jab wahi project ho — warna purane video ki
  // length se ruler/clip galat ho jaata tha.
  const previewJob = String(els.studioPreview?.dataset?.job || '');
  const live = Number(els.studioPreview?.duration);
  const liveDuration = previewJob && previewJob === String(job?.id || '') && Number.isFinite(live) && live > 0
    ? live
    : 0;
  // Project ki length hi asli hai — audio 4:16 hai to ruler bhi 4:16 ka.
  return Math.max(1, jobDuration, audioDuration, liveDuration);
}

function studioTimelinePixelsPerSecond(duration = studioTimelineDuration()) {
  const zoom = studioClamp(studioState.layout?.clipScale ?? 1, 0.25, 100);
  const lane = document.querySelector('.multi-track-lane') || els.studioTimelineScrollbar;
  let width = lane?.clientWidth || 0;
  if (!width && els.studioTracks) width = Math.max(240, els.studioTracks.clientWidth - STUDIO_TIMELINE_HEAD_W);
  if (!width) width = 640;
  const job = currentStudioJob();
  const sceneCount = Math.max(1, (job?.scenes || []).length);
  const fitOnly = Boolean(studioState.layout?.fitTimeline);
  // Long multi-scene timelines default to readable ~84px/clip width so horizontal slide bar works right away!
  const baseTotalPx = fitOnly ? width : Math.max(width, sceneCount > 6 ? sceneCount * 84 : width);
  const pps = Math.max(0.4, (baseTotalPx / Math.max(1, duration)) * zoom);
  studioState.timelinePps = pps;
  return pps;
}

// Grid step (1/2/5/10/15/30/60s) jo screen par 40-140px bana de.
function studioTimelineGridStep(pps) {
  const candidates = [1, 2, 5, 10, 15, 30, 60, 120, 300];
  return candidates.find((step) => step * pps >= 42) || candidates[candidates.length - 1];
}

function renderStudioRuler(durationSeconds) {
  if (!els.studioRuler) return;
  const total = Math.max(1, Number(durationSeconds) || 60);
  const pps = studioTimelinePixelsPerSecond(total);
  let gridStep = studioTimelineGridStep(pps);
  // Zoom ke saath ruler bhi granular ho — 1x par 30s ke tick, 100x par 1s ke.
  while (total / gridStep > 24) gridStep *= 2;
  els.studioRuler.replaceChildren();
  const gridPx = `${Math.round(gridStep * pps)}px`;
  els.studioRuler.style.setProperty('--timeline-grid', gridPx);
  // Grid var ruler + track canvas dono par same rahe — lines align ho.
  els.studio?.style.setProperty('--timeline-grid', gridPx);
  const inner = document.createElement('div');
  inner.className = 'timeline-ruler-inner';
  // Inner poori time axis jitna wide ho — grid bhi usi par scroll ho.
  inner.style.width = `${STUDIO_TIMELINE_HEAD_W + total * pps}px`;
  const last = Math.floor(total / gridStep) * gridStep;
  for (let time = 0; time <= last + 0.001; time += gridStep) {
    const tick = document.createElement('span');
    tick.textContent = formatStudioClock(time);
    tick.style.left = `${STUDIO_TIMELINE_HEAD_W + time * pps}px`;
    tick.dataset.time = String(time);
    if (time <= 0) tick.style.transform = 'translateX(0)';
    else if (time >= last - 0.001) tick.style.transform = 'translateX(-100%)';
    else tick.style.transform = 'translateX(-50%)';
    inner.append(tick);
  }
  els.studioRuler.append(inner);
  syncStudioTimelineScroll();
}

function studioPlayheadTime() {
  const isFinalMode = els.studioPreview?.dataset?.mode === 'final';
  const preview = Number(els.studioPreview?.currentTime);
  if (isFinalMode && els.studioPreview?.src && Number.isFinite(preview) && preview > 0) return preview;
  const audio = Number(studioState.audio?.currentTime);
  if (studioState.audio && !studioState.audio.paused && Number.isFinite(audio)) return audio;
  if (studioState.playing) return Number(studioState.playClock) || 0;
  if (studioState.audio && Number.isFinite(audio) && audio > 0 && !Number(studioState.playClock)) return audio;
  return Number(studioState.playClock) || 0;
}

function studioPreviewProxyUrl(rawUrl) {
  const src = String(rawUrl || '').trim();
  if (!src) return '';
  if (src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('/api/video-studio/')) return src;
  const res = studioState.previewRes === '320p' ? '320p' : '480p';
  if (src.startsWith('/api/file') || /^(?:\/)?(?:assets|media-jobs|uploads)\//i.test(src)) {
    return `/api/video-studio/preview-media?src=${encodeURIComponent(src)}&res=${encodeURIComponent(res)}`;
  }
  return src;
}

function syncStudioDraftOverlay(sceneLabel = '') {
  const job = currentStudioJob();
  const hasFinalVideo = Boolean(job?.outputUrl && els.studioPreview?.dataset?.mode === 'final');
  const playing = Boolean(
    studioState.playing
    || (hasFinalVideo && els.studioPreview && !els.studioPreview.paused)
    || (studioState.audio && !studioState.audio.paused),
  );
  if (els.studioDraftPlayBtn) {
    els.studioDraftPlayBtn.innerHTML = playing
      ? '<svg viewBox="0 0 24 24" width="15" height="15"><path fill="currentColor" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'
      : '<svg viewBox="0 0 24 24" width="15" height="15"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>';
  }
  if (els.studioPlayerResBtn) {
    const res = studioState.previewRes === '320p' ? '320p' : '480p';
    els.studioPlayerResBtn.textContent = res;
    els.studioPlayerResBtn.classList.toggle('is-on', res === '320p');
  }
  if (els.studioPlayerSpeedBtn) {
    const spd = Number(studioState.playerSpeed) || 1;
    els.studioPlayerSpeedBtn.textContent = `${spd}x`;
    els.studioPlayerSpeedBtn.classList.toggle('is-on', spd !== 1);
  }
  if (els.studioPlayerMuteBtn) {
    els.studioPlayerMuteBtn.textContent = studioState.playerMuted ? '🔇' : '🔊';
    els.studioPlayerMuteBtn.classList.toggle('is-on', Boolean(studioState.playerMuted));
  }
  if (els.studioPlayerOpenBtn) {
    els.studioPlayerOpenBtn.hidden = !job?.outputUrl;
  }
  if (els.studioDraftLabel) {
    els.studioDraftLabel.textContent = hasFinalVideo ? 'MP4' : 'LIVE';
    els.studioDraftLabel.title = `${sceneLabel || (hasFinalVideo ? 'Rendered MP4' : 'Live Preview')} · ${studioState.previewRes}`;
  }
  if (els.studioDraftRatioBtn) {
    const ratio = (job?.ratio || els.studioRatio?.value || '16:9') === '9:16' ? '9:16' : '16:9';
    els.studioDraftRatioBtn.textContent = ratio;
    els.studioPreviewWrap?.classList.toggle('is-portrait', ratio === '9:16');
  }
}

function syncStudioPreviewFrame(currentTime) {
  const job = currentStudioJob();
  const hasFinalVideo = Boolean(job?.outputUrl && els.studioPreview?.dataset?.mode === 'final');
  if (hasFinalVideo) {
    if (els.studioPreviewImg) els.studioPreviewImg.style.display = 'none';
    if (els.studioPreviewPrevImg) els.studioPreviewPrevImg.style.display = 'none';
    if (els.studioPreview) els.studioPreview.style.display = 'block';
    if (els.studioPreviewEmpty) els.studioPreviewEmpty.hidden = true;
    syncStudioDraftOverlay('Rendered MP4');
    syncStudioLiveEffectsPreview(Number(els.studioPreview?.currentTime) || currentTime || 0, null, { onlyUnbaked: true });
    return;
  }

  const scenes = Array.isArray(job?.scenes) ? job.scenes : [];
  const duration = studioTimelineDuration();
  const clampedTime = Math.max(0, Math.min(duration, Number(currentTime) || 0));

  let activeMedia = null;
  let activeKind = 'image';
  let clipStart = 0;
  let activeLabel = '';

  const globalMuted = studioState.layout?.muted || {};
  const tracks = job && typeof studioTrackList === 'function' ? studioTrackList(job) : [];

  // 1. Check overlay tracks first (topmost custom visual track clips win at clampedTime)
  const typeSeen = {};
  const primaryTracks = [];
  const overlayTracks = [];
  for (const t of tracks) {
    const isPrimary = !typeSeen[t.type];
    typeSeen[t.type] = true;
    if (t.hidden || t.muted) continue;
    if (t.type === 'video' && globalMuted.video) continue;
    if (t.type === 'image' && globalMuted.image) continue;
    if (t.type === 'video' || t.type === 'image') {
      if (isPrimary) primaryTracks.push({ track: t, isPrimary: true });
      else overlayTracks.push({ track: t, isPrimary: false });
    }
  }

  let matchedScene = null;
  for (const { track, isPrimary } of [...overlayTracks, ...primaryTracks]) {
    if (activeMedia) break;
    const clips = studioTrackClips(job, track, isPrimary);
    for (const c of clips) {
      const start = Number(c.start) || 0;
      const dur = Number(c.duration) || 0;
      if (clampedTime >= start && clampedTime < (start + dur) && c.path) {
        activeMedia = c.path;
        activeKind = c.kind || (track.type === 'video' ? 'video' : 'image');
        clipStart = start;
        activeLabel = c.label || '';
        if (Number.isInteger(c.sceneIndex) && scenes[c.sceneIndex]) {
          matchedScene = scenes[c.sceneIndex];
        } else {
          const idxMatch = String(c.id || '').match(/_(\d+)$/);
          if (idxMatch && scenes.length) matchedScene = scenes[Math.min(scenes.length - 1, Math.max(0, Number(idxMatch[1])))] || null;
        }
        break;
      }
    }
  }

  // 2. Fallback: match directly from job.scenes / visualBeats
  if (!activeMedia && scenes.length > 0 && !globalMuted.video && !globalMuted.image) {
    let matchedIdx = 0;
    if (Array.isArray(job?.visualBeats) && job.visualBeats.length === scenes.length) {
      for (let i = 0; i < scenes.length; i++) {
        const beat = job.visualBeats[i];
        if (beat && clampedTime >= Number(beat.start || 0) && clampedTime < Number(beat.end || 0)) {
          matchedScene = scenes[i];
          matchedIdx = i;
          clipStart = Number(beat.start || 0);
          break;
        }
      }
    }
    if (!matchedScene) {
      matchedIdx = Math.min(scenes.length - 1, Math.floor((clampedTime / Math.max(1, duration)) * scenes.length));
      matchedScene = scenes[matchedIdx];
      clipStart = (duration / Math.max(1, scenes.length)) * matchedIdx;
    }
    if (matchedScene) {
      activeMedia = matchedScene.video || matchedScene.image;
      activeKind = matchedScene.video ? 'video' : 'image';
      activeLabel = `Scene ${matchedIdx + 1}`;
    }
  }

  // 3. Fallback: if user imported images/videos before creating a job, preview imported assets!
  if (!activeMedia && !job) {
    const importedVisuals = (studioState.assets || []).filter((a) => a.kind === 'image' || a.kind === 'video');
    if (importedVisuals.length) {
      const loopMode = String(studioState.vizConfig?.loopMode || 'single');
      const loopSec = Math.max(0.2, Number(studioState.vizConfig?.loopSec) || 2);
      const idx = (studioState.vizConfig?.enabled && loopMode !== 'single' && importedVisuals.length > 1)
        ? Math.floor(clampedTime / loopSec) % importedVisuals.length
        : Math.min(importedVisuals.length - 1, Math.floor((clampedTime / Math.max(1, duration)) * importedVisuals.length));
      const asset = importedVisuals[idx];
      activeMedia = asset.path;
      activeKind = asset.kind;
      clipStart = (studioState.vizConfig?.enabled && loopMode !== 'single') ? Math.floor(clampedTime / loopSec) * loopSec : (duration / importedVisuals.length) * idx;
      activeLabel = asset.name || `Clip ${idx + 1}`;
      matchedScene = { index: idx + 1, image: asset.path, transition: [...studioState.transitions][0] || 'fade' };
    }
  }

  // Resolve previous scene for real-time pre-render transition preview in Draft mode
  let prevMediaUrl = '';
  let transitionProgress = 1;
  let activeTransitionName = 'fade';
  if (job && scenes.length > 1 && matchedScene) {
    const scIdx = scenes.indexOf(matchedScene);
    const beatStart = Number.isFinite(Number(job.visualBeats?.[scIdx]?.start)) ? Number(job.visualBeats[scIdx].start) : clipStart;
    const elapsedInScene = Math.max(0, clampedTime - beatStart);
    const prevSc = scIdx > 0 ? scenes[scIdx - 1] : null;
    const rawTr = matchedScene.transitionDisabled ? 'none' : (matchedScene.transition || [...studioState.transitions][0] || job.transitions?.[Math.max(0, scIdx - 1)] || 'fade');
    if (prevSc && (prevSc.image || prevSc.video) && rawTr !== 'none' && elapsedInScene < 0.65) {
      const pSrc = prevSc.image || prevSc.video;
      const rawPrevUrl = pSrc.startsWith('http') || pSrc.startsWith('data:') ? pSrc : `/api/file?path=${encodeURIComponent(pSrc)}`;
      prevMediaUrl = studioPreviewProxyUrl(rawPrevUrl);
      transitionProgress = Math.min(1, Math.max(0.02, elapsedInScene / 0.65));
      activeTransitionName = String(rawTr).toLowerCase();
    }
  }

  if (activeMedia) {
    if (els.studioPreviewEmpty) els.studioPreviewEmpty.hidden = true;
    const rawMediaUrl = activeMedia.startsWith('http') || activeMedia.startsWith('data:')
      ? activeMedia
      : `/api/file?path=${encodeURIComponent(activeMedia)}`;
    const mediaUrl = studioPreviewProxyUrl(rawMediaUrl);

    if (activeKind === 'video') {
      if (els.studioPreviewPrevImg) els.studioPreviewPrevImg.style.display = 'none';
      if (els.studioPreviewImg) els.studioPreviewImg.style.display = 'none';
      if (els.studioPreview) {
        els.studioPreview.style.display = 'block';
        els.studioPreview.dataset.mode = 'clip';
        els.studioPreview.loop = true;
        els.studioPreview.muted = true; // Master audio plays via studioState.audio in draft mode
        if (els.studioPreview.dataset.proxySrc !== mediaUrl) {
          els.studioPreview.dataset.proxySrc = mediaUrl;
          els.studioPreview.src = mediaUrl;
        }
        const vidDur = Number(els.studioPreview.duration);
        const rawOffset = Math.max(0, clampedTime - clipStart);
        const offset = (Number.isFinite(vidDur) && vidDur > 0.2) ? (rawOffset % vidDur) : rawOffset;
        if (Math.abs((els.studioPreview.currentTime || 0) - offset) > 0.35) {
          try { els.studioPreview.currentTime = offset; } catch {}
        }
        if (studioState.playing && els.studioPreview.paused) {
          els.studioPreview.play().catch(() => {});
        } else if (!studioState.playing && !els.studioPreview.paused) {
          els.studioPreview.pause();
        }
      }
    } else {
      if (els.studioPreview) {
        if (!els.studioPreview.paused) els.studioPreview.pause();
        els.studioPreview.style.display = 'none';
      }
      if (els.studioPreviewPrevImg) {
        if (prevMediaUrl && transitionProgress < 1) {
          els.studioPreviewPrevImg.style.display = 'block';
          if (els.studioPreviewPrevImg.dataset.proxySrc !== prevMediaUrl) {
            els.studioPreviewPrevImg.dataset.proxySrc = prevMediaUrl;
            els.studioPreviewPrevImg.src = prevMediaUrl;
          }
        } else {
          els.studioPreviewPrevImg.style.display = 'none';
        }
      }
      if (els.studioPreviewImg) {
        els.studioPreviewImg.style.display = 'block';
        if (els.studioPreviewImg.dataset.proxySrc !== mediaUrl) {
          els.studioPreviewImg.dataset.proxySrc = mediaUrl;
          els.studioPreviewImg.src = mediaUrl;
        }
        applyStudioDraftTransitionCss(els.studioPreviewImg, activeTransitionName, transitionProgress);
      }
    }
    syncStudioDraftOverlay(activeLabel);
    syncStudioLiveEffectsPreview(clampedTime, matchedScene);
  } else if (studioState.vizConfig?.enabled) {
    // Allow Visualizer-only playback/preview cleanly even without uploaded image assets!
    if (els.studioPreviewEmpty) els.studioPreviewEmpty.hidden = true;
    if (els.studioPreviewPrevImg) els.studioPreviewPrevImg.style.display = 'none';
    if (els.studioPreviewImg) els.studioPreviewImg.style.display = 'none';
    if (els.studioPreview) els.studioPreview.style.display = 'none';
    syncStudioDraftOverlay('Vizzy.io Visualizer');
    syncStudioLiveEffectsPreview(clampedTime, null);
  } else {
    if (els.studioPreviewPrevImg) els.studioPreviewPrevImg.style.display = 'none';
    if (els.studioPreviewEmpty) els.studioPreviewEmpty.hidden = false;
    if (els.studioPreviewImg) els.studioPreviewImg.style.display = 'none';
    if (els.studioPreview) els.studioPreview.style.display = 'none';
    syncStudioDraftOverlay('');
    syncStudioLiveEffectsPreview(clampedTime, null);
  }
}

function applyStudioDraftTransitionCss(imgEl, name, p) {
  if (!imgEl || p >= 1) {
    if (imgEl) {
      imgEl.style.opacity = '1';
      imgEl.style.clipPath = '';
      imgEl.dataset.trTransform = '';
    }
    return;
  }
  imgEl.style.opacity = '1';
  imgEl.style.clipPath = '';
  imgEl.dataset.trTransform = '';
  if (/wipeleft|slideleft|smoothleft/.test(name)) {
    imgEl.dataset.trTransform = `translateX(${((1 - p) * 100).toFixed(1)}%)`;
  } else if (/wiperight|slideright|smoothright/.test(name)) {
    imgEl.dataset.trTransform = `translateX(-${((1 - p) * 100).toFixed(1)}%)`;
  } else if (/circle|iris|radial/.test(name)) {
    imgEl.style.clipPath = `circle(${Math.round(p * 78)}% at 50% 50%)`;
  } else if (/zoom/.test(name)) {
    imgEl.style.opacity = p.toFixed(2);
    imgEl.dataset.trTransform = `scale(${(0.84 + 0.16 * p).toFixed(3)})`;
  } else {
    imgEl.style.opacity = p.toFixed(2);
  }
}

function build3DCssTextShadow(preset) {
  const depth = Math.min(6, Math.max(1, Number(preset?.depth) || 4));
  const shadowCol = preset?.shadow || '#000000';
  const borderCol = preset?.border && preset.border !== 'none' ? preset.border : '#000000';
  const parts = [];
  for (let i = 1; i <= depth; i += 1) {
    parts.push(`${i * 1.4}px ${i * 1.4}px 0 ${shadowCol}`);
  }
  parts.push(`0 0 12px ${shadowCol}`, `-1px -1px 0 ${borderCol}`, `1px -1px 0 ${borderCol}`, `-1px 1px 0 ${borderCol}`, `1px 1px 0 ${borderCol}`);
  return parts.join(', ');
}

function resolveActiveStudioScene(job, currentTime) {
  const scenes = Array.isArray(job?.scenes) ? job.scenes : [];
  if (!scenes.length) return null;
  if (Array.isArray(job?.visualBeats) && job.visualBeats.length === scenes.length) {
    const idx = job.visualBeats.findIndex((b) => b && currentTime >= Number(b.start || 0) && currentTime < Number(b.end || 0));
    if (idx >= 0) return scenes[idx];
  }
  const dur = Math.max(1, Number(job?.durationSeconds) || scenes.length * 5);
  return scenes[Math.min(scenes.length - 1, Math.max(0, Math.floor((currentTime / dur) * scenes.length)))] || null;
}

// Real-time Web Audio sub-bass kick onset gate (Vizzy.io strict kick-only bounce OR shake + flicker)
const studioAudioAnalyserMap = new WeakMap();
let studioAudioCtx = null;
const studioBeatEnvelope = { avgBass: 0.14, prevBass: 0, punch: 0, lastKickAt: 0, lastSampleAt: 0, lastTime: -1, lastBins: null };

function ensureMediaAnalyser(mediaEl) {
  if (!mediaEl) return null;
  if (studioAudioAnalyserMap.has(mediaEl)) {
    const cached = studioAudioAnalyserMap.get(mediaEl);
    if (studioAudioCtx?.state === 'suspended') studioAudioCtx.resume().catch(() => {});
    return cached;
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!studioAudioCtx) studioAudioCtx = new AudioCtx();
    if (studioAudioCtx.state === 'suspended') studioAudioCtx.resume().catch(() => {});
    const src = studioAudioCtx.createMediaElementSource(mediaEl);
    const analyser = studioAudioCtx.createAnalyser();
    // 2048-point FFT gives ~21.5Hz/bin: bins 1..5 strictly isolate 21-118Hz kick drum & 808 sub-bass only!
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.14;
    src.connect(analyser);
    analyser.connect(studioAudioCtx.destination);
    const entry = { analyser, bins: new Uint8Array(analyser.frequencyBinCount) };
    studioAudioAnalyserMap.set(mediaEl, entry);
    return entry;
  } catch {
    studioAudioAnalyserMap.set(mediaEl, null);
    return null;
  }
}

function sampleStudioBeatPunch(currentTime, job) {
  const now = performance.now();
  const sensitivity = Math.max(0.15, Math.min(0.9, Number(job?.visualizerConfig?.sensitivity ?? studioState.vizConfig?.sensitivity ?? 0.42)));
  if (studioBeatEnvelope.lastTime >= 0 && (currentTime < studioBeatEnvelope.lastTime - 0.3 || currentTime - studioBeatEnvelope.lastTime > 1.5)) {
    studioBeatEnvelope.avgBass = 0.14;
    studioBeatEnvelope.prevBass = 0;
    studioBeatEnvelope.lastKickAt = 0;
  }
  studioBeatEnvelope.lastTime = currentTime;

  // 1. Live Web Audio strict sub-bass kick detector (21-118Hz bins 1..5): fires ONLY on real heavy kicks!
  const activeMedia = (studioState.audio && !studioState.audio.paused)
    ? studioState.audio
    : (els.studioPreview && !els.studioPreview.paused && !els.studioPreview.muted ? els.studioPreview : null);
  let livePunch = -1;
  if (activeMedia) {
    const node = ensureMediaAnalyser(activeMedia);
    if (node) {
      node.analyser.getByteFrequencyData(node.bins);
      studioBeatEnvelope.lastBins = node.bins;
      let bassSum = 0;
      for (let i = 1; i <= 5; i += 1) bassSum += node.bins[i] || 0;
      const bass = bassSum / (5 * 255);
      const dtSec = Math.max(0.004, Math.min(0.2, (now - (studioBeatEnvelope.lastSampleAt || now)) / 1000));
      studioBeatEnvelope.lastSampleAt = now;
      if (bass > 0.01) {
        studioBeatEnvelope.avgBass = studioBeatEnvelope.avgBass * 0.88 + bass * 0.12;
        const gateFloor = 0.14 + sensitivity * 0.28;
        const transient = bass - studioBeatEnvelope.prevBass;
        const isKickOnset = bass > Math.max(gateFloor, studioBeatEnvelope.avgBass * (1.22 + sensitivity * 0.25))
          && transient > 0.022
          && (now - studioBeatEnvelope.lastKickAt) > 220;
        studioBeatEnvelope.prevBass = bass;
        if (isKickOnset) {
          studioBeatEnvelope.lastKickAt = now;
          studioBeatEnvelope.punch = 1.0;
        } else {
          studioBeatEnvelope.punch *= Math.exp(-dtSec * 11.0);
          if (studioBeatEnvelope.punch < 0.05) studioBeatEnvelope.punch = 0;
        }
        livePunch = studioBeatEnvelope.punch;
      }
    }
  }

  // 2. Precomputed kick-only peaks (+16ms display lookahead so flash lands crisp on kick attack, 0 between kicks!)
  const peaks = Array.isArray(job?.analysis?.peaks) ? job.analysis.peaks : null;
  if (peaks && peaks.length) {
    const syncTime = currentTime + 0.016;
    let lo = 0;
    let hi = peaks.length - 1;
    let nearestPast = -99;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (peaks[mid] <= syncTime) {
        nearestPast = peaks[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const peakPunch = nearestPast >= 0
      ? ((syncTime - nearestPast) < 0.18 ? Math.exp(-(syncTime - nearestPast) * 11.0) : 0)
      : 0;
    const nearPeakExists = peaks.some((p) => Math.abs(p - syncTime) <= 5.0);
    if (nearPeakExists || livePunch > 0) return Math.max(livePunch > 0 ? livePunch : 0, peakPunch);
  }
  if (livePunch > 0) return livePunch;

  // 3. BPM kick-gate fallback ONLY if song has not been analyzed yet
  const bpm = Math.max(60, Math.min(200, Number(job?.bpm) || Number(job?.analysis?.bpm) || 120));
  const beatSec = 60 / bpm;
  const elapsed = Math.max(0, currentTime) % beatSec;
  return elapsed < 0.17 ? Math.exp(-elapsed * 11.0) : 0;
}

function syncStudioLiveEffectsPreview(currentTime = 0, activeScene = null, options = {}) {
  const catalog = studioState.catalog || studioFallbackCatalog();
  const job = currentStudioJob();
  const scene = activeScene || resolveActiveStudioScene(job, currentTime);
  const hasFinalMode = Boolean(job?.outputUrl && els.studioPreview?.dataset?.mode === 'final');
  const onlyUnbaked = options?.onlyUnbaked !== undefined ? Boolean(options.onlyUnbaked) : hasFinalMode;
  const fxTrackInactive = Boolean(job && typeof studioTrackList === 'function' && studioTrackList(job).some((t) => t.type === 'fx' && t.muted));
  const bakedFx = new Set(Array.isArray(job?.renderedFx) ? job.renderedFx.map((x) => String(x).toLowerCase()) : []);
  const renderedFx = new Set(Array.isArray(job?.fx) ? job.fx.map((x) => String(x).toLowerCase()) : []);
  const fxIds = new Set();
  if (!fxTrackInactive) {
    const sourceGlobal = onlyUnbaked
      ? [...studioState.fx].map((x) => String(x).toLowerCase()).filter((x) => !bakedFx.has(x))
      : (studioState.fx.size ? [...studioState.fx] : [...renderedFx]);
    for (const gid of sourceGlobal) {
      if (gid) fxIds.add(String(gid).toLowerCase());
    }
    if (!onlyUnbaked && Array.isArray(scene?.fx)) {
      for (const sfx of scene.fx) {
        if (sfx) fxIds.add(String(sfx).toLowerCase());
      }
    }
  }
  const fxList = Array.isArray(catalog.fxCatalog) ? catalog.fxCatalog : [];

  // 1. Live CSS filter grades + Vizzy.io STRICT KICK-ONLY mutually exclusive Bounce OR Shake + Flicker
  const cssParts = [];
  for (const id of fxIds) {
    const cfg = fxList.find((item) => item.id === id);
    if (cfg?.css) cssParts.push(cfg.css);
  }
  const visSet = studioState.visualizers?.size
    ? studioState.visualizers
    : new Set(Array.isArray(job?.visualizers) ? job.visualizers : []);
  const motionId = scene?.motionDisabled
    ? ''
    : String(scene?.motionFx || [...(studioState.motionFx || [])][0] || (Array.isArray(job?.motionFx) ? job.motionFx[0] : '') || '');

  const activeVizCfg = job?.visualizerConfig?.enabled ? job.visualizerConfig : studioState.vizConfig;
  const vizEnabled = Boolean(activeVizCfg?.enabled);
  const hasMusicAudio = Boolean(studioAudioSelection().mainAudio?.path || job?.audioPath);
  const jobIsStoryLike = ['story', 'cartoon', 'meme'].includes(String(job?.type || ''));
  const hasExplicitBeatSel = Boolean(
    visSet.has('bounce') || visSet.has('shake') || visSet.has('flicker')
    || visSet.has('pulse') || visSet.has('glowpulse') || visSet.has('chroma')
    || fxIds.has('shake') || fxIds.has('flicker') || /beat_/i.test(motionId)
  );
  const allowsBeatViz = vizEnabled || hasExplicitBeatSel || (job ? (['song', 'visualizer'].includes(String(job.type || '')) || (Boolean(job.audioPath) && !jobIsStoryLike)) : hasMusicAudio);

  const moodSrc = [job?.songGenre, job?.mood, job?.songProfile?.visualStyle, job?.prompt, job?.audioName].filter(Boolean).join(' ').toLowerCase();
  const isCalmSong = /\b(bhakti|bhajan|aarti|kirtan|chalisa|mantra|devotional|shiva|mahadev|krishna|radha|ram|hanuman|sufi|qawwali|classical|raag|lofi|sad|emotional|romantic|meditation|peaceful|nature|story)\b/i.test(moodSrc)
    && !/\b(drill|trap|rap|hip[- ]?hop|phonk|bhangra|edm|club|party|shake|808|flicker)\b/i.test(moodSrc);

  let kickMode = vizEnabled
    ? String(activeVizCfg?.kickMode || (isCalmSong && !hasExplicitBeatSel ? 'none' : 'bounce_flicker'))
    : !allowsBeatViz
      ? 'none'
      : String(
        (fxIds.has('shake') || visSet.has('shake') || /kick_shake|drill|jitter|drop|tandav/i.test(motionId))
          ? 'shake_flicker'
          : (visSet.has('bounce') || visSet.has('pulse')
            ? ((visSet.has('flicker') || visSet.has('glowpulse') || fxIds.has('flicker')) ? 'bounce_flicker' : 'bounce')
            : (visSet.has('flicker') || visSet.has('glowpulse') || fxIds.has('flicker')
              ? 'flicker'
              : (job?.visualizerConfig?.kickMode || (isCalmSong ? 'none' : (/drill|trap|rap|phonk|edm|club|bhangra/i.test(moodSrc) ? 'shake_flicker' : 'none')))))
      );

  const wantsShake = allowsBeatViz && (kickMode === 'shake_flicker' || kickMode === 'shake' || fxIds.has('shake') || visSet.has('shake'));
  const wantsBounce = allowsBeatViz && (kickMode === 'shake_flicker' || kickMode === 'bounce_flicker' || kickMode === 'bounce' || visSet.has('bounce') || visSet.has('pulse'));
  const wantsFlicker = allowsBeatViz && (/flicker/i.test(kickMode) || visSet.has('flicker') || fxIds.has('flicker') || visSet.has('glowpulse'));
  const chromaOn = allowsBeatViz && (visSet.has('chroma') || visSet.has('glitch'));

  let punch = 0;
  let beatTransform = '';
  let beatGlow = '';
  if (studioState.playing && (wantsBounce || wantsShake || wantsFlicker || chromaOn || vizEnabled)) {
    punch = sampleStudioBeatPunch(currentTime, job);
    if (wantsShake && punch > 0.05) {
      // Pro Antigravity Beat Zoom-Bounce + Kick Shake calibrated to reference telemetry: tight smooth 1.04x->1.10x punch!
      const tPhase = currentTime * 28;
      const scaleVal = (wantsBounce ? (1.04 + punch * 0.06) : 1.04).toFixed(3);
      const dx = (Math.cos(tPhase) * (3 + punch * 6)).toFixed(1);
      const dy = (Math.sin(tPhase * 1.18) * (2.5 + punch * 5)).toFixed(1);
      const rot = (Math.sin(tPhase * 0.85) * (punch * 0.65)).toFixed(2);
      beatTransform = `scale(${scaleVal}) translate3d(${dx}px, ${dy}px, 0) rotate(${rot}deg)`;
    } else if (wantsBounce && punch > 0.05) {
      beatTransform = `scale(${(1.01 + punch * 0.08).toFixed(3)})`;
    }
    if (wantsFlicker && punch > 0.05) {
      // Crisp Antigravity kick-only cinema glow (+12..+22% brightness, zero overexposed flashbang)
      cssParts.push(`brightness(${(1 + punch * 0.22).toFixed(2)}) contrast(${(1 + punch * 0.12).toFixed(2)}) saturate(${(1 + punch * 0.22).toFixed(2)})`);
      beatGlow = 'none';
    }
    if (chromaOn && punch > 0.25) {
      cssParts.push(`saturate(${(1 + punch * 0.65).toFixed(2)}) hue-rotate(${Math.round(punch * 18)}deg)`);
    }
  }
  if (els.studioBeatFlash) {
    const flashOpacity = (studioState.playing && wantsFlicker && punch > 0.05) ? (0.18 * punch).toFixed(3) : '0';
    if (els.studioBeatFlash.dataset.lastOp !== flashOpacity) {
      els.studioBeatFlash.dataset.lastOp = flashOpacity;
      els.studioBeatFlash.style.opacity = flashOpacity;
    }
  }
  const trPart = els.studioPreviewImg?.dataset?.trTransform || '';
  const combinedTransform = [beatTransform, trPart].filter(Boolean).join(' ');
  const cssFilter = cssParts.slice(0, 6).join(' ');
  if (els.studioPreviewImg) {
    if (els.studioPreviewImg.dataset.lastFilter !== cssFilter) {
      els.studioPreviewImg.dataset.lastFilter = cssFilter;
      els.studioPreviewImg.style.filter = cssFilter;
    }
    if (els.studioPreviewImg.dataset.lastTransform !== combinedTransform) {
      els.studioPreviewImg.dataset.lastTransform = combinedTransform;
      els.studioPreviewImg.style.transform = combinedTransform;
    }
  }
  if (els.studioPreview) {
    if (els.studioPreview.dataset.lastFilter !== cssFilter) {
      els.studioPreview.dataset.lastFilter = cssFilter;
      els.studioPreview.style.filter = cssFilter;
    }
    if (els.studioPreview.dataset.lastTransform !== beatTransform) {
      els.studioPreview.dataset.lastTransform = beatTransform;
      els.studioPreview.style.transform = beatTransform;
    }
  }
  if (els.studioPreviewWrap && els.studioPreviewWrap.dataset.lastShadow !== beatGlow) {
    els.studioPreviewWrap.dataset.lastShadow = beatGlow;
    els.studioPreviewWrap.style.boxShadow = beatGlow;
  }

  // 1a. Live 320p/480p Vizzy.io Canvas Visualizer Overlay (fast proxy buffer prevents lag on heavy FX)
  if (els.studioVizCanvas) {
    const stylesList = Array.isArray(catalog.visualizerStyles) ? catalog.visualizerStyles : [];
    const styleObj = stylesList.find((s) => s.id === activeVizCfg?.styleId) || stylesList[0] || { renderer: 'ncs_ring', color: '#00e5ff' };
    const previewHeight = studioState.previewRes === '320p' ? 320 : 480;
    drawStudioVisualizerCanvas(
      els.studioVizCanvas,
      vizEnabled ? { ...activeVizCfg, styleObj, previewHeight } : { enabled: false, previewHeight },
      studioBeatEnvelope.lastBins,
      punch,
      currentTime,
    );
  }

  // 1b. Reactive Vizzy.io Spectrum / EQ Bars at bottom of preview when eqbars / wavelength is active
  if (els.studioFxOverlayLayer) {
    const showBars = studioState.playing && (visSet.has('eqbars') || visSet.has('wavelength'));
    let barWrap = els.studioFxOverlayLayer.querySelector('.studio-vizzy-bars');
    if (showBars) {
      if (!barWrap) {
        barWrap = document.createElement('div');
        barWrap.className = 'studio-vizzy-bars';
        for (let i = 0; i < 28; i += 1) {
          const bar = document.createElement('span');
          bar.className = 'studio-vizzy-bar';
          barWrap.append(bar);
        }
        els.studioFxOverlayLayer.append(barWrap);
      }
      const bins = studioBeatEnvelope.lastBins;
      const punchNow = sampleStudioBeatPunch(currentTime, job);
      const bars = barWrap.children;
      const tNow = performance.now() * 0.009;
      for (let i = 0; i < bars.length; i += 1) {
        const binVal = bins && bins.length ? (bins[Math.min(bins.length - 1, i * 2)] || 0) / 255 : 0;
        const synthVal = (0.25 + 0.75 * punchNow) * (0.45 + 0.55 * Math.abs(Math.sin(tNow + i * 0.42)));
        const hPct = Math.max(8, Math.min(100, Math.round((binVal > 0.02 ? binVal : synthVal) * 100)));
        bars[i].style.height = `${hPct}%`;
      }
    } else if (barWrap) {
      barWrap.remove();
    }
  }

  // 2. Live animated PNG sprite overlays: ONLY show when job allows explicit sprite overlays (keeps song/story videos razor-sharp!)
  if (els.studioFxOverlayLayer) {
    const showSprites = Boolean(job?.allowSpriteOverlays || (job?.id ? false : [...studioState.fx].some((id) => fxList.find((x) => x.id === id)?.sprite)));
    const spriteItems = showSprites ? fxList.filter((item) => item.sprite && fxIds.has(item.id)).slice(0, 4) : [];
    const resTag = studioState.previewRes === '320p' ? '320p' : '480p';
    const key = `${resTag}:${spriteItems.map((i) => i.id).join(',')}`;
    if (els.studioFxOverlayLayer.dataset.key !== key) {
      els.studioFxOverlayLayer.dataset.key = key;
      els.studioFxOverlayLayer.querySelectorAll('.studio-fx-sprite-tile').forEach((node) => node.remove());
      for (const item of spriteItems) {
        const tile = document.createElement('div');
        tile.className = 'studio-fx-sprite-tile';
        tile.dataset.fx = item.id;
        tile.style.backgroundImage = `url(/api/video-studio/fx-sprite?id=${encodeURIComponent(item.id)}&res=${encodeURIComponent(resTag)})`;
        tile.style.opacity = String(Math.max(0.28, Math.min(0.95, Number(item.alpha) || 0.78)));
        const vx = Number(item.speed?.[0]) || 0;
        const vy = Number(item.speed?.[1]) || 0;
        const mag = Math.hypot(vx, vy);
        if (mag < 2) {
          tile.style.animation = 'none';
          tile.style.width = '100%';
          tile.style.height = '100%';
          tile.style.backgroundSize = '100% 100%';
        } else {
          // Seamless [-50%, 0%] coordinate span keeps 200%x200% tiled layer covering viewport continuously
          const x0 = vx > 2 ? '-50%' : '0%';
          const x1 = vx < -2 ? '-50%' : '0%';
          const y0 = vy > 2 ? '-50%' : '0%';
          const y1 = vy < -2 ? '-50%' : '0%';
          const durSec = Math.max(1.6, Math.min(18, 220 / mag));
          tile.style.setProperty('--fx-x0', x0);
          tile.style.setProperty('--fx-x1', x1);
          tile.style.setProperty('--fx-y0', y0);
          tile.style.setProperty('--fx-y1', y1);
          tile.style.animation = `studioSpriteFlow ${durSec.toFixed(2)}s linear infinite`;
        }
        els.studioFxOverlayLayer.append(tile);
      }
    }
  }

  // 3. Live 3D Colorful Text overlays active at currentTime
  if (els.studioTextOverlayLayer) {
    const overlays = studioState.textOverlays.length
      ? studioState.textOverlays
      : (Array.isArray(job?.textOverlays) ? job.textOverlays : []);
    const active = overlays.filter((o) => {
      if (!o?.text) return false;
      const st = Math.max(0, Number(o.start) || 0);
      const end = st + Math.max(0.4, Number(o.duration) || 4);
      return currentTime >= st && currentTime <= end;
    });
    const textKey = active.map((o) => `${o.id}:${o.text}:${o.style}:${o.position}:${o.scale}`).join('|');
    if (els.studioTextOverlayLayer.dataset.key !== textKey) {
      els.studioTextOverlayLayer.dataset.key = textKey;
      els.studioTextOverlayLayer.replaceChildren();
      const styles = catalog.textStyles || studioFallbackCatalog().textStyles || [];
      for (const item of active) {
        const preset = styles.find((s) => s.id === item.style) || styles[0];
        const node = document.createElement('div');
        node.className = 'studio-live-3d-text';
        node.textContent = item.text;
        const pos = String(item.position || 'center').toLowerCase();
        if (pos === 'top') node.style.top = '10%';
        else if (pos === 'bottom') node.style.bottom = '14%';
        else if (pos === 'lower-third') { node.style.bottom = '16%'; node.style.left = '6%'; node.style.transform = 'none'; node.style.textAlign = 'left'; }
        else if (pos === 'corner-badge') { node.style.top = '7%'; node.style.left = '5%'; node.style.transform = 'none'; }
        else { node.style.top = '50%'; node.style.transform = 'translate(-50%, -50%)'; }
        const fontSize = Math.round(28 * (Number(preset?.fontScale) || 1) * (Number(item.scale) || 1));
        node.style.fontSize = `${fontSize}px`;
        node.style.color = preset?.color || '#ffd700';
        node.style.textShadow = build3DCssTextShadow(preset);
        if (preset?.bg && preset.bg !== 'none') node.style.background = preset.bg;
        els.studioTextOverlayLayer.append(node);
      }
    }
    // 3b. Live Pro Captions & B-Roll Preview Overlay synced at currentTime
    const capTrackMuted = Boolean(job && studioTrackList(job).some((t) => t.type === 'caption' && t.muted));
    const capCues = capTrackMuted ? [] : (studioState.captions?.length ? studioState.captions : (Array.isArray(job?.captions) ? job.captions : []));
    const activeCue = capCues.find((c) => {
      const st = Math.max(0, Number(c?.start) || 0);
      const ed = Number(c?.end) > st ? Number(c.end) : st + (Number(c?.duration) || 2);
      return currentTime >= st && currentTime <= ed;
    });
    const capStyleList = catalog.captionStyles || studioFallbackCatalog().captionStyles || [];
    const capStyleObj = capStyleList.find((s) => s.id === (job?.captionStyle || studioState.captionStyle)) || capStyleList[0] || { color: '#FFE600', bgColor: 'rgba(0,0,0,0.68)' };
    let capEl = els.studioTextOverlayLayer.querySelector('.studio-live-caption');
    if (activeCue?.text) {
      if (!capEl) {
        capEl = document.createElement('div');
        capEl.className = 'studio-live-caption';
        els.studioTextOverlayLayer.append(capEl);
      }
      capEl.textContent = capStyleObj.uppercase ? String(activeCue.text).toUpperCase() : activeCue.text;
      capEl.style.color = capStyleObj.color || '#FFE600';
      capEl.style.background = capStyleObj.bgColor && capStyleObj.bgColor !== 'none'
        ? (capStyleObj.bgColor.startsWith('black') ? 'rgba(0,0,0,0.72)' : capStyleObj.bgColor.startsWith('red') ? 'rgba(200,24,24,0.84)' : capStyleObj.bgColor)
        : 'transparent';
      capEl.style.textShadow = `0 2px 6px ${capStyleObj.borderColor || '#000'}`;
    } else if (capEl) {
      capEl.remove();
    }
    const activeBroll = (job ? studioTrackList(job) : [])
      .filter((t) => t.type === 'broll' && !t.muted)
      .flatMap((t) => t.clips || [])
      .find((c) => currentTime >= (Number(c.start) || 0) && currentTime <= (Number(c.start) || 0) + (Number(c.duration) || 4));
    let brBadge = els.studioTextOverlayLayer.querySelector('.studio-live-broll-badge');
    if (activeBroll) {
      if (!brBadge) {
        brBadge = document.createElement('div');
        brBadge.className = 'studio-live-broll-badge';
        els.studioTextOverlayLayer.append(brBadge);
      }
      brBadge.textContent = `🎞️ B-Roll (${activeBroll.layout || job?.brollMode || 'cutaway'}): ${activeBroll.label || 'Clip'}`;
    } else if (brBadge) {
      brBadge.remove();
    }
  }
}

function updateStudioPlayhead() {
  const duration = studioTimelineDuration();
  const current = Math.max(0, Math.min(duration, studioPlayheadTime()));
  studioState.playClock = current;
  const pps = studioState.timelinePps || studioTimelinePixelsPerSecond(duration);
  if (studioState.playing) {
    const viewW = els.studioTimelineScrollbar?.clientWidth || document.querySelector('.multi-track-lane')?.clientWidth || 0;
    const playX = current * pps;
    const curScroll = studioState.timelineScroll || 0;
    if (viewW > 80 && (playX > curScroll + viewW - 40 || playX < curScroll)) {
      const nextScroll = Math.max(0, playX - viewW * 0.25);
      studioState.timelineScroll = nextScroll;
      syncStudioTimelineScroll(true);
    }
  }
  const left = STUDIO_TIMELINE_HEAD_W + current * pps - (studioState.timelineScroll || 0);
  if (els.studioPlayhead) els.studioPlayhead.style.left = `${Math.max(STUDIO_TIMELINE_HEAD_W - 4, left)}px`;
  if (els.studioTimecode) els.studioTimecode.textContent = `${formatStudioClock(current)} / ${formatStudioClock(duration)}`;
  syncStudioPreviewFrame(current);
}

// Lane scroll ho to ruler, bottom slide bar aur playhead bhi same offset par chale.
function syncStudioTimelineScroll(skipPlayheadUpdate = false) {
  const scroll = Math.max(0, Number(studioState.timelineScroll) || 0);
  const inner = els.studioRuler?.querySelector('.timeline-ruler-inner');
  if (inner) inner.style.transform = `translateX(${-scroll}px)`;
  if (els.studioTimelineScrollbar && Math.abs((els.studioTimelineScrollbar.scrollLeft || 0) - scroll) > 1) {
    els.studioTimelineScrollbar.scrollLeft = scroll;
  }
  document.querySelectorAll('.multi-track-lane').forEach((lane) => {
    if (Math.abs((lane.scrollLeft || 0) - scroll) > 1) lane.scrollLeft = scroll;
  });
  if (!skipPlayheadUpdate) updateStudioPlayhead();
  renderStudioSplitMarks();
}

function syncStudioPlayButton() {
  if (!els.studioTimelinePlay) return;
  const isFinalVideo = els.studioPreview?.dataset?.mode === 'final' && Boolean(els.studioPreview?.getAttribute('src'));
  const playing = studioState.playing
    || (isFinalVideo && els.studioPreview && !els.studioPreview.paused)
    || Boolean(studioState.audio && !studioState.audio.paused);
  els.studioTimelinePlay.innerHTML = playing
    ? '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>';
  els.studioTimelinePlay.title = playing ? 'Pause' : 'Play';
  syncStudioDraftOverlay();
}

function studioSeekTo(seconds) {
  const duration = studioTimelineDuration();
  const target = studioClamp(seconds, 0, duration);
  studioState.playClock = target;
  studioState.playStartOffset = target;
  studioState.playStartedAt = performance.now();
  if (els.studioPreview?.dataset?.mode === 'final' && els.studioPreview?.src) {
    try { els.studioPreview.currentTime = target; } catch { /* not seekable yet */ }
  }
  if (studioState.audio) {
    try { studioState.audio.currentTime = Math.min(target, studioState.audio.duration || target); } catch { /* not seekable yet */ }
  }
  updateStudioPlayhead();
  if (studioState.audioBar && duration) studioState.audioBar.style.width = `${Math.round((target / duration) * 100)}%`;
}

// Playhead har frame chalta rahe — ruler/clips ke saath perfectly aligned + 320p/480p light pacing.
function studioPlaybackLoop() {
  cancelAnimationFrame(studioState.playRaf);
  if (!studioState.playing) return;
  const duration = studioTimelineDuration();
  let lastPaintAt = 0;
  const tick = (now = performance.now()) => {
    if (!studioState.playing) return;
    const minIntervalMs = studioState.previewRes === '320p' ? 16 : 0;
    if (minIntervalMs > 0 && now - lastPaintAt < minIntervalMs) {
      studioState.playRaf = requestAnimationFrame(tick);
      return;
    }
    lastPaintAt = now;
    const preview = els.studioPreview;
    const isFinalMode = preview?.dataset?.mode === 'final';
    const audio = studioState.audio;
    const speed = Math.max(0.25, Math.min(2, Number(studioState.playerSpeed) || 1));
    let current = studioState.playClock;
    if (isFinalMode && preview?.src && !preview.paused) {
      if (Math.abs((preview.playbackRate || 1) - speed) > 0.01) preview.playbackRate = speed;
      current = Number(preview.currentTime) || current;
    } else if (audio && !audio.paused) {
      if (Math.abs((audio.playbackRate || 1) - speed) > 0.01) audio.playbackRate = speed;
      current = Number(audio.currentTime) || current;
    } else {
      const elapsed = ((now - studioState.playStartedAt) / 1000) * speed;
      current = studioState.playStartOffset + elapsed;
    }
    if (current >= duration) {
      studioState.playClock = duration;
      studioState.playing = false;
      if (audio && !audio.paused) audio.pause();
      if (!isFinalMode && preview && !preview.paused) preview.pause();
      updateStudioPlayhead();
      syncStudioPlayButton();
      return;
    }
    studioState.playClock = current;
    updateStudioPlayhead();
    studioState.playRaf = requestAnimationFrame(tick);
  };
  studioState.playRaf = requestAnimationFrame(tick);
}

function startStudioPlayback() {
  studioState.playing = true;
  studioState.playStartOffset = studioPlayheadTime();
  studioState.playStartedAt = performance.now();
  studioPlaybackLoop();
  syncStudioPlayButton();
}

function stopStudioPlayback() {
  studioState.playing = false;
  cancelAnimationFrame(studioState.playRaf);
  studioState.playRaf = 0;
  syncStudioPlayButton();
}

// Media na bhi chale to playhead poori timeline chalna chahiye.
function startVirtualStudioPlayback() {
  if (studioState.playClock >= studioTimelineDuration() - 0.05) studioState.playClock = 0;
  startStudioPlayback();
}

async function toggleStudioPlayback() {
  const job = currentStudioJob();
  const hasRenderedVideo = Boolean(job?.outputUrl && els.studioPreview?.dataset?.mode === 'final');
  const hasAudio = Boolean(studioState.audio);

  if (studioState.playing) {
    els.studioPreview?.pause();
    studioState.audio?.pause();
    stopStudioPlayback();
    return;
  }

  try {
    if (hasRenderedVideo) {
      if (els.studioPreview.paused) {
        studioState.audio?.pause();
        if (els.studioPreview.currentTime >= studioTimelineDuration() - 0.05) els.studioPreview.currentTime = 0;
        await els.studioPreview.play();
        studioState.playClock = Number(els.studioPreview.currentTime) || 0;
        startStudioPlayback();
      } else {
        els.studioPreview.pause();
        stopStudioPlayback();
      }
    } else if (hasAudio) {
      // Draft mode before rendering: play audio synchronized with visual scenes!
      if (studioState.audio.paused) {
        if (studioState.playClock >= studioTimelineDuration() - 0.05) studioState.playClock = 0;
        studioState.audio.currentTime = Math.min(studioState.playClock, studioState.audio.duration || studioState.playClock);
        await studioState.audio.play();
        startStudioPlayback();
      } else {
        studioState.audio.pause();
        stopStudioPlayback();
      }
    } else {
      // No audio loaded: run virtual timeline player showing scenes
      startVirtualStudioPlayback();
    }
  } catch (error) {
    toast(error?.message || 'Playback start nahi hua');
    startVirtualStudioPlayback();
  }
  syncStudioPlayButton();
}

function triggerStudioFileDownload(outputUrl, fallbackName = 'nova-export.mp4') {
  if (!outputUrl) return;
  const sep = outputUrl.includes('?') ? '&' : '?';
  const dlUrl = `${outputUrl}${sep}download=1`;
  const a = document.createElement('a');
  a.href = dlUrl;
  a.download = fallbackName;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
}

function resetStudioExportButton() {
  if (els.studioExportBtn) {
    els.studioExportBtn.disabled = false;
    els.studioExportBtn.textContent = '⬇ Export';
  }
}

async function exportStudioMedia() {
  const job = mediaJobs.find((item) => item.id === studioState.jobId) || mediaJobs.find((item) => item.studio);
  if (!job) {
    toast('Pehle Studio me video ya scenes banayein');
    return;
  }
  const { mainAudio, extraBgm } = studioAudioSelection();
  const payload = {
    jobId: job.id,
    format: els.studioExportFormat?.value || 'video',
    resolution: els.studioExportResolution?.value || '720p',
    quality: els.studioExportQuality?.value || 'standard',
    audioPath: mainAudio?.path || undefined,
    bgmPath: extraBgm?.path || undefined,
    fx: [...studioState.fx],
    transitions: [...studioState.transitions],
    visualizers: [...studioState.visualizers],
    visualizerConfig: studioState.vizConfig ? { ...studioState.vizConfig } : undefined,
    audioFx: [...studioState.audioFx],
    motionFx: [...studioState.motionFx],
    textOverlays: [...studioState.textOverlays],
  };
  const label = `${payload.format.toUpperCase()} · ${payload.resolution} · ${payload.quality}`;
  if (els.studioExportBtn) {
    els.studioExportBtn.disabled = true;
    els.studioExportBtn.textContent = '⏳ Exporting…';
  }
  try {
    const response = await fetch('/api/video-studio/export', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Export shuru nahi hua');
    if (data.instant && data.outputUrl) {
      if (els.studioExportState) els.studioExportState.textContent = `${label} · ready`;
      triggerStudioFileDownload(data.outputUrl, `${job.id}-${payload.resolution}.mp4`);
      toast(`✓ ${label} download shuru ho gaya!`);
      resetStudioExportButton();
      return;
    }
    if (data.pendingRender && data.studioJobId) {
      if (els.studioExportState) els.studioExportState.textContent = `Rendering before export…`;
      toast(`Video pehle render ho raha hai — render hote hi ${label} download hoga`);
      watchStudioPendingRenderForExport(data.studioJobId, payload, label);
      return;
    }
    if (els.studioExportState) els.studioExportState.textContent = `${label} · queued`;
    toast(`${label} export shuru — FFmpeg background me chal raha hai`);
    watchStudioExport(data.job?.id, data.outputUrl, label, payload.format);
  } catch (error) {
    resetStudioExportButton();
    if (els.studioExportState) els.studioExportState.textContent = 'Export error';
    toast(error?.message || 'Export fail ho gaya');
  }
}

function watchStudioPendingRenderForExport(studioJobId, exportPayload, label) {
  const timer = setInterval(async () => {
    try {
      const response = await fetch(`/api/media-jobs/${encodeURIComponent(studioJobId)}`);
      if (!response.ok) return;
      const job = await response.json();
      const pct = Math.round(Number(job.progress) || 0);
      if (els.studioExportBtn) els.studioExportBtn.textContent = `⏳ Render ${pct}%`;
      if (els.studioExportState) els.studioExportState.textContent = `Render ${pct}%…`;
      if (job.status === 'done' && job.outputUrl) {
        clearInterval(timer);
        if (exportPayload.resolution === '720p' && exportPayload.quality === 'standard') {
          if (els.studioExportState) els.studioExportState.textContent = `${label} · ready`;
          triggerStudioFileDownload(job.outputUrl, `${studioJobId}.mp4`);
          toast(`✓ ${label} render + download ready!`);
          resetStudioExportButton();
        } else {
          const res = await fetch('/api/video-studio/export', {
            method: 'POST',
            headers: apiHeaders(),
            body: JSON.stringify(exportPayload),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            resetStudioExportButton();
            toast(data.error || 'Export fail ho gaya');
            return;
          }
          watchStudioExport(data.job?.id, data.outputUrl, label, exportPayload.format);
        }
      } else if (job.status === 'error' || job.status === 'cancelled') {
        clearInterval(timer);
        resetStudioExportButton();
        toast(job.error || 'Video render fail ho gaya');
      }
    } catch {
      clearInterval(timer);
      resetStudioExportButton();
    }
  }, 1400);
}

function watchStudioExport(jobId, outputUrl, label, format = 'video') {
  if (!jobId) {
    resetStudioExportButton();
    return;
  }
  const timer = setInterval(async () => {
    try {
      const response = await fetch(`/api/ffmpeg/jobs/${encodeURIComponent(jobId)}`);
      if (!response.ok) return;
      const job = await response.json();
      const pct = Math.round(Number(job.progress) || 0);
      if (els.studioExportBtn) els.studioExportBtn.textContent = `⏳ ${pct}%`;
      if (els.studioExportState) {
        els.studioExportState.textContent = `${label} · ${job.status || 'working'} ${pct}%`;
      }
      if (job.status === 'done' || job.status === 'error') {
        clearInterval(timer);
        resetStudioExportButton();
        if (job.status === 'done' && outputUrl) {
          triggerStudioFileDownload(outputUrl, `nova-export.${format === 'mp3' ? 'mp3' : 'mp4'}`);
        }
        toast(job.status === 'done' ? `✓ ${label} download ready!` : (job.error || `${label} export fail`));
      }
    } catch {
      clearInterval(timer);
      resetStudioExportButton();
    }
  }, 1400);
}

const STUDIO_CLIPBOARD_KEY = 'nova.studio.clipboard.v1';

function currentStudioJob() {
  return mediaJobs.find((item) => item.id === studioState.jobId)
    || mediaJobs.find((item) => item.studio)
    || null;
}

function studioClipKey(track, index) {
  return `${track}:${index}`;
}

function applyStudioSelection() {
  document.querySelectorAll('#studio .timeline-dock [data-track][data-index]').forEach((node) => {
    node.classList.toggle('selected', studioState.selection.has(studioClipKey(node.dataset.track, node.dataset.index)));
  });
  const count = studioState.selection.size;
  if (els.studioCopyClip) els.studioCopyClip.disabled = count === 0;
  if (els.studioDeleteClip) els.studioDeleteClip.disabled = count === 0;
  if (els.studioPasteClip) els.studioPasteClip.disabled = !(studioState.clipboard || []).length;
}

function selectStudioClip(track, index, event = {}) {
  const key = studioClipKey(track, index);
  const selection = studioState.selection;
  if (event.shiftKey && studioState.lastSelected) {
    const [lastTrack, lastIndexRaw] = String(studioState.lastSelected).split(':');
    const lastIndex = Number(lastIndexRaw);
    if (lastTrack === track && Number.isFinite(lastIndex)) {
      for (let i = Math.min(lastIndex, index); i <= Math.max(lastIndex, index); i += 1) {
        selection.add(studioClipKey(track, i));
      }
    } else {
      selection.add(key);
    }
  } else if (event.ctrlKey || event.metaKey) {
    if (selection.has(key)) selection.delete(key);
    else selection.add(key);
  } else {
    selection.clear();
    selection.add(key);
  }
  studioState.lastSelected = key;
  applyStudioSelection();
}

function handleStudioTrackClick(event, track) {
  const clip = event.target.closest(`[data-track="${track}"][data-index]`);
  if (!clip) {
    studioState.selection.clear();
    applyStudioSelection();
    return;
  }
  selectStudioClip(track, Number(clip.dataset.index), event);
  if (!(event.ctrlKey || event.metaKey || event.shiftKey)) {
    studioSeekTo(Number(clip.dataset.start) || 0);
  }
}

function selectAllStudioClips() {
  const job = currentStudioJob();
  if (!job) {
    toast('Pehle Studio me video banayein');
    return;
  }
  studioState.selection.clear();
  for (const [index, scene] of (job.scenes || []).entries()) {
    studioState.selection.add(studioClipKey('video', index));
    if (scene.image || scene.video) studioState.selection.add(studioClipKey('image', index));
  }
  if (job.narrationPath || job.audioPath || job.ambientPath) studioState.selection.add('audio:0');
  applyStudioSelection();
  toast(`${studioState.selection.size} clips select`);
}

function copyStudioSelection() {
  const job = currentStudioJob();
  if (!job || !studioState.selection.size) {
    toast('Pehle clip select karein');
    return;
  }
  const items = [];
  for (const key of studioState.selection) {
    const [track, indexRaw] = String(key).split(':');
    const index = Number(indexRaw);
    if (track === 'audio') {
      const source = job.narrationPath || job.audioPath || job.ambientPath || '';
      if (!source) continue;
      items.push({
        track: 'audio',
        source,
        kind: job.narrationPath ? 'narration' : (job.audioPath ? 'audio' : 'ambient'),
      });
      continue;
    }
    const scene = job.scenes?.[index];
    if (!scene) continue;
    const beat = JSON.parse(JSON.stringify(job.visualBeats?.[index] || {}));
    if (track === 'video') {
      items.push({ track: 'video', scene: JSON.parse(JSON.stringify(scene)), beat });
    } else if (scene.image || scene.video) {
      items.push({
        track: 'image',
        scene: {
          image: scene.image || null,
          video: track === 'image' && scene.image ? null : (scene.video || null),
          imagePrompt: scene.imagePrompt || '',
          caption: scene.caption || '',
          status: 'image-ready',
        },
        beat,
      });
    }
  }
  if (!items.length) {
    toast('Selected clips copy nahi hue');
    return;
  }
  studioState.clipboard = items;
  try { localStorage.setItem(STUDIO_CLIPBOARD_KEY, JSON.stringify(items)); } catch { /* storage full */ }
  applyStudioSelection();
  toast(`${items.length} clip copy`);
}

async function patchStudioJob(jobId, patch) {
  const response = await fetch(`/api/media-jobs/${encodeURIComponent(jobId)}/patch`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Timeline edit save nahi hua');
  return data;
}

function evenStudioBeats(beats, durationSeconds) {
  const total = Math.max(1, beats.length);
  const duration = Number(durationSeconds) || 60;
  return beats.map((beat, index) => ({
    ...beat,
    lineIndex: Number.isFinite(Number(beat?.lineIndex)) ? Number(beat.lineIndex) : index,
    start: (duration * index) / total,
    end: (duration * (index + 1)) / total,
  }));
}

async function pasteStudioClips() {
  const job = currentStudioJob();
  const items = studioState.clipboard || [];
  if (!job) {
    toast('Pehle Studio me video banayein');
    return;
  }
  if (!items.length) {
    toast('Clipboard khaali hai — pehle copy karein');
    return;
  }
  pushStudioTimelineSnapshot(job);
  const scenes = JSON.parse(JSON.stringify(job.scenes || []));
  const beats = JSON.parse(JSON.stringify(job.visualBeats || []));
  const prompts = JSON.parse(JSON.stringify(job.imagePrompts || []));
  const duration = Number(job.durationSeconds) || 60;
  const current = Number(els.studioPreview?.currentTime) || Number(studioState.audio?.currentTime) || 0;
  let at = Math.max(0, Math.min(scenes.length, Math.round((current / duration) * scenes.length)));
  const patch = {};
  for (const item of items) {
    if (item.track === 'audio') {
      if (!item.source) continue;
      if (item.kind === 'narration') patch.narrationPath = item.source;
      else if (item.kind === 'audio') patch.audioPath = item.source;
      else patch.ambientPath = item.source;
      continue;
    }
    const scene = JSON.parse(JSON.stringify(item.scene || {}));
    scene.index = at + 1;
    scene.status = item.track === 'image' ? 'image-ready' : (scene.status || 'ready');
    if (item.track === 'image') scene.video = null;
    scenes.splice(at, 0, scene);
    beats.splice(at, 0, JSON.parse(JSON.stringify(item.beat || { prompt: scene.imagePrompt || '' })));
    prompts.splice(at, 0, scene.imagePrompt || '');
    at += 1;
  }
  patch.scenes = scenes;
  patch.visualBeats = evenStudioBeats(beats, duration);
  patch.imagePrompts = prompts;
  patch.sceneCount = scenes.length;
  patch.status = 'awaiting-render';
  patch.progress = 75;
  patch.outputUrl = null;
  patch.output = null;
  patch.step = `${items.length} clip paste ho gaye — final render dobara karein`;
  try {
    const updated = await patchStudioJob(job.id, patch);
    if (updated?.id) {
      const idx = mediaJobs.findIndex((item) => item.id === updated.id);
      if (idx >= 0) mediaJobs[idx] = updated;
      else mediaJobs.unshift(updated);
    } else {
      await loadMediaJobs();
    }
    studioState.selection.clear();
    studioState.lastSelected = null;
    renderStudioDashboard();
    toast(`${items.length} clip paste ho gaye`);
  } catch (error) {
    toast(error?.message || 'Paste fail ho gaya');
  }
}

async function deleteStudioSelection() {
  const job = currentStudioJob();
  if (!job || !studioState.selection.size) {
    toast('Pehle delete ke liye clip select karein');
    return;
  }
  pushStudioTimelineSnapshot(job);
  const scenes = JSON.parse(JSON.stringify(job.scenes || []));
  const beats = JSON.parse(JSON.stringify(job.visualBeats || []));
  const prompts = JSON.parse(JSON.stringify(job.imagePrompts || []));
  const videoIndices = new Set();
  const imageIndices = new Set();
  const patch = {};
  for (const key of studioState.selection) {
    const [track, indexRaw] = String(key).split(':');
    const index = Number(indexRaw);
    if (track === 'video' && Number.isInteger(index)) videoIndices.add(index);
    else if (track === 'image' && Number.isInteger(index)) imageIndices.add(index);
    else if (track === 'audio') {
      patch.narrationPath = null;
      patch.audioPath = null;
      patch.ambientPath = null;
    }
  }
  for (const index of imageIndices) {
    if (videoIndices.has(index) || !scenes[index]) continue;
    scenes[index].image = null;
    if (!scenes[index].video) videoIndices.add(index);
  }
  for (const index of [...videoIndices].sort((a, b) => b - a)) {
    scenes.splice(index, 1);
    beats.splice(index, 1);
    prompts.splice(index, 1);
  }
  patch.scenes = scenes;
  patch.visualBeats = evenStudioBeats(beats, job.durationSeconds);
  patch.imagePrompts = prompts;
  patch.sceneCount = scenes.length;
  patch.status = 'awaiting-render';
  patch.progress = 75;
  patch.outputUrl = null;
  patch.output = null;
  patch.step = 'Timeline edit hua — final render dobara karein';
  try {
    const updated = await patchStudioJob(job.id, patch);
    if (updated?.id) {
      const idx = mediaJobs.findIndex((item) => item.id === updated.id);
      if (idx >= 0) mediaJobs[idx] = updated;
      else mediaJobs.unshift(updated);
    } else {
      await loadMediaJobs();
    }
    studioState.selection.clear();
    studioState.lastSelected = null;
    renderStudioDashboard();
    toast('Selected clips delete ho gaye');
  } catch (error) {
    toast(error?.message || 'Delete fail ho gaya');
  }
}

function handleStudioKey(event) {
  if (!els.studio || els.studio.hidden) return;
  const tag = String(event.target?.tagName || '');
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
  if (event.target?.isContentEditable || event.target?.closest?.('.studio-panel, .studio-scene-fx-popover')) {
    if (['Delete', 'Backspace', ' '].includes(event.key)) return;
  }
  const mod = event.ctrlKey || event.metaKey;
  const key = String(event.key || '').toLowerCase();
  if (mod && key === 'z' && !event.shiftKey) {
    event.preventDefault();
    undoStudioAction();
  } else if ((mod && key === 'y') || (mod && event.shiftKey && key === 'z')) {
    event.preventDefault();
    redoStudioAction();
  } else if (mod && key === 'a') {
    event.preventDefault();
    selectAllStudioClips();
  } else if (mod && key === 'c') {
    event.preventDefault();
    copyStudioSelection();
  } else if (mod && key === 'v') {
    event.preventDefault();
    pasteStudioClips();
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    deleteStudioSelection();
  } else if (event.key === 'Escape') {
    studioState.selection.clear();
    applyStudioSelection();
  } else if (event.code === 'Space' || event.key === ' ') {
    // Space = timeline play/pause (poori timeline preview).
    event.preventDefault();
    toggleStudioPlayback();
  }
}

function setupStudioTimeline() {
  if (studioState.timelineReady) return;
  studioState.timelineReady = true;
  els.studioPreview?.addEventListener('timeupdate', updateStudioPlayhead);
  els.studioPreview?.addEventListener('loadedmetadata', () => {
    renderStudioRuler(studioTimelineDuration());
    updateStudioPlayhead();
  });
  els.studioPreview?.addEventListener('play', syncStudioPlayButton);
  els.studioPreview?.addEventListener('pause', syncStudioPlayButton);
  els.studioTimelinePlay?.addEventListener('click', toggleStudioPlayback);
  els.studioDraftPlayBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleStudioPlayback();
  });
  els.studioDraftRatioBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    const cur = (currentStudioJob()?.ratio || els.studioRatio?.value || '16:9') === '9:16' ? '9:16' : '16:9';
    const next = cur === '16:9' ? '9:16' : '16:9';
    if (els.studioRatio) els.studioRatio.value = next;
    if (els.studioDraftRatioBtn) els.studioDraftRatioBtn.textContent = next;
    els.studioPreviewWrap?.classList.toggle('is-portrait', next === '9:16');
    const job = currentStudioJob();
    if (job) {
      job.ratio = next;
      patchStudioJob(job.id, { ratio: next }).catch(() => {});
    }
  });
  els.studioDraftFullBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    const wrap = $('studioStageShell') || els.studioPreviewWrap || els.studioPreview;
    if (!wrap) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else wrap.requestFullscreen?.().catch(() => {});
  });
  els.studioPlayerBackBtn?.addEventListener('click', () => studioSeekTo(studioPlayheadTime() - 5));
  els.studioPlayerFwdBtn?.addEventListener('click', () => studioSeekTo(studioPlayheadTime() + 5));
  els.studioPlayerResBtn?.addEventListener('click', () => {
    studioState.previewRes = studioState.previewRes === '480p' ? '320p' : '480p';
    writeJson('nova.studio.previewRes.v1', studioState.previewRes);
    const job = currentStudioJob();
    if (job?.outputUrl && els.studioPreview?.dataset?.mode === 'final') {
      const wasPlaying = !els.studioPreview.paused;
      const curTime = Number(els.studioPreview.currentTime) || 0;
      const nextSrc = studioPreviewProxyUrl(job.outputUrl);
      if (els.studioPreview.dataset.proxySrc !== nextSrc) {
        els.studioPreview.dataset.proxySrc = nextSrc;
        els.studioPreview.src = nextSrc;
        els.studioPreview.addEventListener('loadedmetadata', () => {
          try { els.studioPreview.currentTime = curTime; } catch {}
          if (wasPlaying) els.studioPreview.play().catch(() => {});
        }, { once: true });
      }
    }
    syncStudioPreviewFrame(studioPlayheadTime());
    syncStudioDraftOverlay();
  });
  els.studioPlayerSpeedBtn?.addEventListener('click', () => {
    const speeds = [1, 1.5, 2, 0.5];
    const idx = speeds.indexOf(Number(studioState.playerSpeed) || 1);
    const next = speeds[(idx + 1) % speeds.length];
    studioState.playerSpeed = next;
    studioState.playStartOffset = studioPlayheadTime();
    studioState.playStartedAt = performance.now();
    if (els.studioPreview) els.studioPreview.playbackRate = next;
    if (studioState.audio) studioState.audio.playbackRate = next;
    syncStudioDraftOverlay();
  });
  els.studioPlayerMuteBtn?.addEventListener('click', () => {
    studioState.playerMuted = !studioState.playerMuted;
    if (els.studioPreview) els.studioPreview.muted = studioState.playerMuted;
    if (studioState.audio) studioState.audio.muted = studioState.playerMuted;
    syncStudioDraftOverlay();
  });
  els.studioPlayerOpenBtn?.addEventListener('click', () => {
    const job = currentStudioJob();
    const raw = job?.outputUrl || els.studioPreview?.currentSrc || els.studioPreview?.src;
    if (raw) window.open(raw, '_blank');
  });
  syncStudioDraftOverlay();
  els.studioPreviewImg?.addEventListener('click', toggleStudioPlayback);
  els.studioTimelineHome?.addEventListener('click', () => studioSeekTo(0));
  els.studioPrevFrame?.addEventListener('click', () => studioSeekTo(studioPlayheadTime() - 1 / 30));
  els.studioNextFrame?.addEventListener('click', () => studioSeekTo(studioPlayheadTime() + 1 / 30));
  els.studioSplit?.addEventListener('click', splitStudioAtPlayhead);
  els.studioSnap?.addEventListener('click', toggleStudioSnap);
  els.studioZoomOut?.addEventListener('click', () => zoomStudioClips(-1));
  els.studioZoomFit?.addEventListener('click', () => zoomStudioClips(0));
  els.studioZoomIn?.addEventListener('click', () => zoomStudioClips(1));
  els.studioRuler?.addEventListener('click', (event) => {
    const duration = studioTimelineDuration();
    const rect = els.studioRuler.getBoundingClientRect();
    const pps = studioState.timelinePps || studioTimelinePixelsPerSecond(duration);
    const offset = event.clientX - rect.left - STUDIO_TIMELINE_HEAD_W + (studioState.timelineScroll || 0);
    studioSeekTo(offset / pps);
  });
  els.studioTimeline?.addEventListener('click', (event) => handleStudioTrackClick(event, 'video'));
  els.studioImageTimeline?.addEventListener('click', (event) => handleStudioTrackClick(event, 'image'));
  // Ctrl + wheel = timeline zoom, Shift + wheel / trackpad horizontal / scrollbar wheel = slide left/right!
  const slideTimelineBy = (dx) => {
    const bar = els.studioTimelineScrollbar;
    const lane = bar || document.querySelector('.multi-track-lane');
    if (!lane) return;
    const maxS = Math.max(0, lane.scrollWidth - lane.clientWidth);
    const next = studioClamp((studioState.timelineScroll || 0) + dx, 0, maxS);
    if (Math.abs(next - (studioState.timelineScroll || 0)) > 0.5) {
      studioState.timelineScroll = next;
      syncStudioTimelineScroll();
    }
  };
  els.studioTimelineScrollbar?.addEventListener('scroll', () => {
    const next = els.studioTimelineScrollbar.scrollLeft || 0;
    if (Math.abs((studioState.timelineScroll || 0) - next) > 1) {
      studioState.timelineScroll = next;
      syncStudioTimelineScroll();
    }
  });
  els.studioTimelineScrollbar?.addEventListener('wheel', (event) => {
    event.preventDefault();
    slideTimelineBy((event.deltaX || event.deltaY) * 1.2);
  }, { passive: false });
  els.studioRuler?.addEventListener('wheel', (event) => {
    event.preventDefault();
    slideTimelineBy((event.deltaX || event.deltaY) * 1.2);
  }, { passive: false });
  els.studioTracks?.addEventListener('wheel', (event) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      zoomStudioClips(event.deltaY < 0 ? 1 : -1);
    } else if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      event.preventDefault();
      slideTimelineBy((event.deltaX || event.deltaY) * 1.2);
    }
  }, { passive: false });
  els.studioAudioTrack?.addEventListener('click', (event) => {
    handleStudioTrackClick(event, 'audio');
    const rect = els.studioAudioTrack.getBoundingClientRect();
    const ratio = studioClamp((event.clientX - rect.left - 92) / Math.max(1, rect.width - 92), 0, 1);
    studioSeekTo(ratio * studioVideoDuration());
  });
  els.studioSelectAll?.addEventListener('click', selectAllStudioClips);
  els.studioCopyClip?.addEventListener('click', copyStudioSelection);
  els.studioPasteClip?.addEventListener('click', pasteStudioClips);
  els.studioDeleteClip?.addEventListener('click', deleteStudioSelection);
  document.addEventListener('keydown', handleStudioKey);
  els.studioExportBtn?.addEventListener('click', exportStudioMedia);
  els.studioMuteVideo?.addEventListener('click', () => toggleStudioTrack('video'));
  els.studioMuteImage?.addEventListener('click', () => toggleStudioTrack('image'));
  els.studioMuteAudio?.addEventListener('click', () => toggleStudioTrack('audio'));

  // Track add menu — video/image/audio/fx/transition tracks (multiple allowed).
  els.studioTrackAddBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    const popover = els.studioTrackAddPopover;
    if (!popover) return;
    popover.hidden = !popover.hidden;
    els.studioTrackAddBtn?.setAttribute('aria-expanded', String(!popover.hidden));
  });
  els.studioTrackAddPopover?.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-track-type]');
    if (!button) return;
    event.stopPropagation();
    const job = currentStudioJob();
    if (!job) {
      toast('Pehle Studio me video banayein — tab track add hoga');
      return;
    }
    const type = button.dataset.trackType;
    els.studioTrackAddPopover.hidden = true;
    els.studioTrackAddBtn?.setAttribute('aria-expanded', 'false');
    await studioTrackAction(job.id, 'add-track', { type });
  });
  document.addEventListener('click', (event) => {
    if (!els.studioTrackAddPopover || els.studioTrackAddPopover.hidden) return;
    if (event.target.closest('#studioTrackAddMenu')) return;
    els.studioTrackAddPopover.hidden = true;
    els.studioTrackAddBtn?.setAttribute('aria-expanded', 'false');
  });
  syncStudioPlayButton();
}

async function handleStudioVoiceCommand(chat, text) {
  const value = String(text || '').toLowerCase().trim();
  if (!value) return false;
  if (!/(studio|layout|panel|timeline|timlin|player|ui)\b/.test(value)) return false;

  const unlock = /\bunlock\b|(?:ui|layout|panel|studio|timeline)\s*(?:ko\s*)?unlock/.test(value);
  const lock = /\block\b|(?:ui|layout|panel|studio|timeline)\s*(?:ko\s*)?lock/.test(value);
  let reply = '';

  if (unlock) {
    setStudioLayout({ locked: false });
    reply = 'UI unlock ho gaya — ab panel aur timeline resize kar sakte ho.';
  } else if (lock) {
    setStudioLayout({ locked: true });
    reply = 'UI lock ho gaya — ab layout fixed rahega. Jab bolein "unlock UI" tabhi badlega.';
  } else if (/(?:hide|chhupa|chhupa do|band)\s*(?:the\s*)?(?:left\s*)?panel|\bpanel\s*(?:hide|chhupa)/.test(value)) {
    setStudioLayout({ panelHidden: true });
    reply = 'Left panel hide kar diya — player ko zyada jagah mil gayi.';
  } else if (/(?:show|dikha|open)\s*(?:the\s*)?(?:left\s*)?panel|\bpanel\s*(?:show|dikha)/.test(value)) {
    setStudioLayout({ panelHidden: false });
    reply = 'Left panel wapas dikha diya.';
  } else if (/(timeline|timlin).*(chota|chhota|compact|small|kam)|(player|video).*(bada|bara|large)/.test(value)) {
    const preset = STUDIO_LAYOUT_PRESETS.focus;
    setStudioLayout({
      panelWidth: preset.panelWidth,
      timelineHeight: Math.round(window.innerHeight * preset.timelineRatio),
      panelHidden: false,
    });
    reply = 'Timeline compact aur player bada kar diya.';
  } else if (/(timeline|timlin).*(bada|bara|long|large)/.test(value)) {
    const preset = STUDIO_LAYOUT_PRESETS.timeline;
    setStudioLayout({
      panelWidth: preset.panelWidth,
      timelineHeight: Math.round(window.innerHeight * preset.timelineRatio),
      panelHidden: false,
    });
    reply = 'Long timeline layout lag gaya.';
  } else if (/\bpanel\b.*(chota|chhota|small)|(player|video).*(bada|bara)/.test(value)) {
    setStudioLayout({ panelWidth: 240 });
    reply = 'Left panel chhota kar diya.';
  } else {
    return false;
  }

  chat.messages.push({ role: 'assistant', content: reply, ts: Date.now() });
  touch(chat);
  renderSidebar();
  renderMessages();
  scrollToBottom();
  return true;
}

function openStudio() {
  els.studio.hidden = false;
  els.studio.classList.add('is-editing');
  setupStudioLayoutControls();
  setupStudioPanelTabs();
  setupStudioTimeline();
  loadChatGptStatus();
  loadArenaStatus();
  studioState.jobId = studioState.jobId || (mediaJobs.find((job) => job.studio)?.id || null);
  loadStudioCatalog();
  renderStudioAssets();
  renderStudioMusicList();
  renderStudioDashboard();
  clearInterval(studioState.timer);
  studioState.timer = setInterval(() => {
    loadMediaJobs();
    renderStudioDashboard();
  }, 1500);
}

function closeStudio() {
  els.studio.hidden = true;
  clearInterval(studioState.timer);
  studioState.timer = null;
}

async function loadStudioCatalog() {
  if (studioState.catalog) {
    renderStudioControls();
    return;
  }
  try {
    const response = await fetch('/api/video-studio/catalog');
    if (!response.ok) return;
    studioState.catalog = await response.json();
    renderStudioControls();
  } catch {
    /* offline — built-in fallback below */
  }
}

function studioFallbackCatalog() {
  return {
    fx: ['cinematic', 'vibrant', 'noir', 'vintage', 'glow', 'dreamy', 'neon', 'glitch', 'filmgrain', 'sharpen', 'mirror', 'chromatic', 'pixelate', 'shake', 'vignette'],
    transitions: ['fade', 'fadeblack', 'dissolve', 'zoomin', 'wipeleft', 'wiperight', 'slideleft', 'slideright', 'circleopen', 'circleclose', 'radial', 'pixelize', 'hblur'],
    visualizers: [
      { id: 'bounce', label: 'Beat bounce' }, { id: 'flicker', label: 'Beat flicker' },
      { id: 'pulse', label: 'Pulse frame' }, { id: 'eqbars', label: 'Equalizer bars' },
      { id: 'orbit', label: 'Orbit dots' }, { id: 'glitch', label: 'Glitch slices' },
      { id: 'sparkle', label: 'Sparkle rain' }, { id: 'glowpulse', label: 'Glow pulse' },
      { id: 'chroma', label: 'Chromatic flash' }, { id: 'wavelength', label: 'Wave lines' },
    ],
    presets: [
      { id: 'hollywood', label: 'Hollywood magical', fx: ['cinematic', 'glow'], transitions: ['zoomin', 'fadeblack'], visualizers: [] },
      { id: 'cartoon', label: 'Cartoon pop', fx: ['vibrant', 'sharpen'], transitions: ['slideleft', 'zoomin'], visualizers: ['sparkle'] },
      { id: 'comedy', label: 'Comedy quick-cut', fx: ['vibrant', 'sharpen'], transitions: ['fadefast', 'wipeleft'], visualizers: [] },
      { id: 'science', label: 'Science fiction', fx: ['neon', 'chromatic'], transitions: ['radial', 'hblur'], visualizers: ['orbit'] },
      { id: 'music', label: 'Music video', fx: ['neon', 'glow'], transitions: ['wiperight', 'zoomin'], visualizers: [] },
      { id: 'vizzy', label: 'Vizzy.io Beat Visualizer', fx: ['cinematic', 'neon'], transitions: ['zoomin', 'fadefast'], visualizers: ['bounce', 'flicker', 'chroma', 'eqbars'] },
    ],
    categories: ['story', 'cartoon', 'comedy', 'science fiction', 'music', 'ad / promo', 'documentary'],
    regionFeels: [
      { id: 'auto', label: '🌐 Auto · Vibe se (Song: 7 Allowed, Story: Full History)' },
      { id: 'indian', label: '🇮🇳 Indian Vibe (People, Vehicles & Locations)' },
      { id: 'punjabi', label: '🦁 Punjabi / Pind & Swagger Feel' },
      { id: 'devotional', label: '🕉️ Sanatan / Indian Bhakti Feel' },
      { id: 'bollywood', label: '🎬 Bollywood / Royal Indian Cinema' },
      { id: 'desi_street', label: '🎤 Indian Street / Desi Hip-Hop' },
      { id: 'us', label: '🇺🇸 US / American Feel' },
      { id: 'uk', label: '🇬🇧 UK / British Street & Cinema Feel' },
      { id: 'french', label: '🇫🇷 French / Parisian Feel' },
      { id: 'mexican', label: '🇲🇽 Mexican / Latino Feel' },
      { id: 'brazilian', label: '🇧🇷 Brazilian / Rio Tropical Feel' },
      { id: 'african', label: '🌍 African / Afrobeats Feel' },
      { id: 'western', label: '🌐 Allowed Global Mix (US/UK/FR/MX/BR/AF)' },
      { id: 'anime_world', label: '✨ Stylized / Fantasy World' },
    ],
    songGenres: [
      { id: 'auto', label: 'Auto · Audio / Song naam se pehchano', mood: 'auto', regionFeel: 'auto' },
      { id: 'bhakti_shiva', label: '🕉️ Bhakti · Shiva / Bholenath / Mahadev', mood: 'bhakti', regionFeel: 'indian' },
      { id: 'bhakti_drill', label: '⚡🕉️ Bhakti Drill · Tandav / Devotional Beat', mood: 'bhakti', regionFeel: 'indian' },
      { id: 'bhakti_krishna', label: '🌸 Bhakti · Krishna / Radha / Vrindavan', mood: 'krishna', regionFeel: 'indian' },
      { id: 'bhakti_devi', label: '🔱 Bhakti · Devi / Hanuman / Aarti', mood: 'bhakti', regionFeel: 'indian' },
      { id: 'sufi_qawwali', label: '🕯️ Sufi / Qawwali / Ruhani', mood: 'romantic', regionFeel: 'indian' },
      { id: 'classical_raag', label: '🎶 Indian Classical / Raag / Bansuri', mood: 'cinematic', regionFeel: 'indian' },
      { id: 'punjabi_folk', label: '🥁 Punjabi Folk / Bhangra / Pind', mood: 'energy', regionFeel: 'punjabi' },
      { id: 'punjabi_drill', label: '🔥 Punjabi Drill / Heavy Swagger', mood: 'energy', regionFeel: 'punjabi' },
      { id: 'uk_drill', label: '🖤 UK Drill / Dark Urban Slide', mood: 'energy', regionFeel: 'uk' },
      { id: 'desi_hiphop', label: '🎤 Hindi Rap / Desi Gully Hip-Hop', mood: 'energy', regionFeel: 'desi_street' },
      { id: 'trap_club', label: '💎 Trap / Neon Party Club', mood: 'energy', regionFeel: 'auto' },
      { id: 'romantic_bollywood', label: '❤️ Romantic Bollywood / Ishq', mood: 'romantic', regionFeel: 'bollywood' },
      { id: 'sad_emotional', label: '💔 Sad / Emotional / Heartbreak', mood: 'sad', regionFeel: 'indian' },
      { id: 'lofi_chill', label: '🌙 Lo-Fi Chill / Late Night Rain', mood: 'sad', regionFeel: 'indian' },
      { id: 'pop_dance', label: '✨ Upbeat Pop / Festival Dance', mood: 'energy', regionFeel: 'auto' },
      { id: 'deshbhakti', label: '🇮🇳 Deshbhakti / Patriotic Anthem', mood: 'cinematic', regionFeel: 'indian' },
      { id: 'motivation_gym', label: '💪 Motivation / Gym Workout', mood: 'energy', regionFeel: 'indian' },
      { id: 'retro_90s', label: '📼 Retro 90s / Vintage Film', mood: 'romantic', regionFeel: 'bollywood' },
      { id: 'rock_metal', label: '🎸 Rock / Electric Epic', mood: 'energy', regionFeel: 'auto' },
      { id: 'edm_cyberpunk', label: '🤖 EDM / Futuristic Cyberpunk', mood: 'cinematic', regionFeel: 'auto' },
      { id: 'mystery_horror', label: '🌑 Mystery / Thriller / Haunting', mood: 'cinematic', regionFeel: 'auto' },
      { id: 'kids_cartoon', label: '🧸 Kids Song / Cartoon / Rhyme', mood: 'comedy', regionFeel: 'indian' },
      { id: 'nature_meditation', label: '🌿 Nature / Peaceful / Meditation', mood: 'nature', regionFeel: 'indian' },
    ],
  };
}

function syncStudioStyleValues({ songGenre, regionFeel } = {}) {
  if (songGenre !== undefined) studioState.songGenre = String(songGenre || 'auto');
  if (regionFeel !== undefined) studioState.regionFeel = String(regionFeel || 'auto');
  for (const el of [els.studioSongGenre, els.studioImportSongGenre]) {
    if (el && [...el.options].some((opt) => opt.value === studioState.songGenre)) {
      el.value = studioState.songGenre;
    }
  }
  for (const el of [els.studioRegionFeel, els.studioImportRegionFeel, els.studioImageRegionFeel]) {
    if (el && [...el.options].some((opt) => opt.value === studioState.regionFeel)) {
      el.value = studioState.regionFeel;
    }
  }
}

function fillStudioSelect(select, values, selected) {
  if (!select) return;
  select.replaceChildren();
  for (const value of values) {
    const option = document.createElement('option');
    option.value = typeof value === 'string' ? value : value.id;
    option.textContent = typeof value === 'string' ? value : value.label;
    select.append(option);
  }
  if (selected && values.some((value) => (typeof value === 'string' ? value : value.id) === selected)) {
    select.value = selected;
  }
}

function renderStudioCatPills(container, categories, activeCat, onPick) {
  if (!container) return;
  container.replaceChildren();
  for (const cat of categories) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `studio-cat-pill${cat === activeCat ? ' on' : ''}`;
    pill.textContent = cat;
    pill.addEventListener('click', () => onPick(cat));
    container.append(pill);
  }
}

async function syncActiveJobEffectsPatch(patch) {
  const job = currentStudioJob();
  if (!job?.id || job.status === 'rendering') return;
  try {
    await patchStudioJob(job.id, patch);
  } catch { /* ignore offline patch error */ }
}

function studioChips(container, values, selectedSet, group) {
  if (!container) return;
  container.replaceChildren();
  for (const entry of values) {
    const id = typeof entry === 'string' ? entry : entry.id;
    const label = typeof entry === 'string' ? entry : entry.label;
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `studio-chip${selectedSet.has(id) ? ' on' : ''}`;
    chip.dataset.id = id;
    chip.textContent = label;
    chip.title = `${group}: ${label}`;
    chip.addEventListener('click', () => {
      if (selectedSet.has(id)) selectedSet.delete(id);
      else selectedSet.add(id);
      chip.classList.toggle('on', selectedSet.has(id));
      if (group === 'fx') {
        if (els.studioFxCount) els.studioFxCount.textContent = `${selectedSet.size} selected`;
        syncStudioLiveEffectsPreview(studioPlayheadTime());
        syncActiveJobEffectsPatch({ fx: [...selectedSet] });
      } else if (group === 'transitions') {
        if (els.studioTransitionCount) els.studioTransitionCount.textContent = `${selectedSet.size} selected`;
        syncActiveJobEffectsPatch({ transitions: [...selectedSet] });
      } else if (group === 'motionFx') {
        if (els.studioMotionCount) els.studioMotionCount.textContent = `${selectedSet.size} selected`;
        syncActiveJobEffectsPatch({ motionFx: [...selectedSet] });
      } else if (group === 'audioFx') {
        if (els.studioAudioFxCount) els.studioAudioFxCount.textContent = `${selectedSet.size} active`;
        syncActiveJobEffectsPatch({ audioFx: [...selectedSet] });
      } else if (group === 'visualizers') {
        const kickSel = [];
        if (selectedSet.has('shake')) kickSel.push('shake');
        else if (selectedSet.has('bounce') || selectedSet.has('pulse')) kickSel.push('bounce');
        if (selectedSet.has('flicker') || selectedSet.has('glowpulse')) kickSel.push('flicker');
        if (studioState.vizConfig) {
          studioState.vizConfig.kickMode = kickSel.join('_') || (studioState.vizConfig.enabled ? 'bounce_flicker' : 'none');
          studioState.vizConfig.flicker = selectedSet.has('flicker') || selectedSet.has('glowpulse');
        }
        syncStudioLiveEffectsPreview(studioPlayheadTime());
        syncActiveJobEffectsPatch({ visualizers: [...selectedSet], visualizerConfig: studioState.vizConfig ? { ...studioState.vizConfig } : undefined });
      }
    });
    container.append(chip);
  }
}

function renderStudioPresets(presets) {
  const container = els.studioPresetGrid;
  if (!container) return;
  const notes = {
    hollywood: 'Cinematic glow',
    cartoon: 'Bright & playful',
    comedy: 'Fast cuts',
    science: 'Neon sci-fi',
    emotional: 'Soft & warm',
    music: 'Beat driven',
  };
  container.replaceChildren();
  for (const preset of presets || []) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `preset-card${preset.id === studioState.preset ? ' on' : ''}`;
    card.dataset.preset = preset.id;
    const title = document.createElement('strong');
    title.textContent = preset.label;
    const note = document.createElement('small');
    note.textContent = notes[preset.id] || 'Pro look';
    card.append(title, note);
    card.addEventListener('click', () => {
      applyStudioPreset(preset.id);
      if (els.studioPreset) els.studioPreset.value = preset.id;
    });
    container.append(card);
  }
}

function renderStudioFxGrid() {
  const catalog = studioState.catalog || studioFallbackCatalog();
  const list = Array.isArray(catalog.fxCatalog) && catalog.fxCatalog.length
    ? catalog.fxCatalog
    : (catalog.fx || []).map((id) => ({ id, label: id, cat: 'All' }));
  const cats = ['All', ...new Set(list.map((item) => item.cat).filter(Boolean))];
  if (!cats.includes(studioState.fxCategory)) studioState.fxCategory = 'All';
  renderStudioCatPills(els.studioFxCats, cats, studioState.fxCategory, (cat) => {
    studioState.fxCategory = cat;
    renderStudioFxGrid();
  });
  const filtered = studioState.fxCategory === 'All'
    ? list
    : list.filter((item) => item.cat === studioState.fxCategory);
  studioChips(els.studioFx, filtered, studioState.fx, 'fx');
  if (els.studioFxCount) els.studioFxCount.textContent = `${studioState.fx.size} selected`;
}

function transitionCategoryOf(name) {
  const s = String(name || '').toLowerCase();
  if (/fade|dissolve|flash|dream|burn|ripple/.test(s)) return 'Fade & Glow';
  if (/wipe|slide|smooth|push|kinetic|cover|reveal|petal/.test(s)) return 'Wipe & Slide';
  if (/zoom|spin|radial|distance|prism|squeeze|pulse/.test(s)) return 'Zoom & Spin';
  if (/glitch|slice|pixel|vhs|thunder|shutter/.test(s)) return 'Glitch & Snap';
  if (/circle|iris|curtain|horz|vert|diag|wind|blinds/.test(s)) return 'Iris & Wind';
  return 'Other';
}

function renderStudioTransitionsGrid() {
  const catalog = studioState.catalog || studioFallbackCatalog();
  const list = catalog.transitions || [];
  const cats = ['All', 'Fade & Glow', 'Wipe & Slide', 'Zoom & Spin', 'Glitch & Snap', 'Iris & Wind'];
  renderStudioCatPills(els.studioTransitionCats, cats, studioState.transitionCategory, (cat) => {
    studioState.transitionCategory = cat;
    renderStudioTransitionsGrid();
  });
  const filtered = studioState.transitionCategory === 'All'
    ? list
    : list.filter((name) => transitionCategoryOf(name) === studioState.transitionCategory);
  studioChips(els.studioTransitions, filtered, studioState.transitions, 'transitions');
  if (els.studioTransitionCount) els.studioTransitionCount.textContent = `${studioState.transitions.size} selected`;
}

function renderStudioMotionGrid() {
  const catalog = studioState.catalog || studioFallbackCatalog();
  const list = Array.isArray(catalog.motions) ? catalog.motions : [];
  const cats = ['All', ...new Set(list.map((m) => m.cat).filter(Boolean))];
  if (!cats.includes(studioState.motionCategory)) studioState.motionCategory = 'All';
  renderStudioCatPills(els.studioMotionCats, cats, studioState.motionCategory, (cat) => {
    studioState.motionCategory = cat;
    renderStudioMotionGrid();
  });
  const filtered = studioState.motionCategory === 'All'
    ? list
    : list.filter((item) => item.cat === studioState.motionCategory);
  studioChips(els.studioMotionFx, filtered, studioState.motionFx, 'motionFx');
  if (els.studioMotionCount) els.studioMotionCount.textContent = `${studioState.motionFx.size} selected`;
}

function renderStudioVisualizerGrid() {
  const catalog = studioState.catalog || studioFallbackCatalog();
  const list = Array.isArray(catalog.visualizerStyles) ? catalog.visualizerStyles : [];
  const cats = ['All', ...new Set(list.map((v) => v.cat).filter(Boolean))];
  if (!cats.includes(studioState.vizCategory)) studioState.vizCategory = 'All';
  renderStudioCatPills(els.studioVizCats, cats, studioState.vizCategory, (cat) => {
    studioState.vizCategory = cat;
    renderStudioVisualizerGrid();
  });
  const q = String(studioState.vizSearch || '').trim().toLowerCase();
  const filtered = list.filter((item) => {
    const catOk = studioState.vizCategory === 'All' || item.cat === studioState.vizCategory;
    const textOk = !q || item.label.toLowerCase().includes(q) || item.cat.toLowerCase().includes(q) || item.id.includes(q);
    return catOk && textOk;
  });
  if (els.studioVizState) els.studioVizState.textContent = `${list.length || 108} Styles`;
  const grid = els.studioVizGrid;
  if (!grid) return;
  grid.replaceChildren();
  for (const item of filtered) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `studio-viz-card${studioState.vizConfig?.styleId === item.id ? ' on' : ''}`;
    btn.dataset.vizStyle = item.id;
    const title = document.createElement('strong');
    title.textContent = item.label;
    const meta = document.createElement('small');
    meta.textContent = item.cat;
    btn.append(title, meta);
    btn.addEventListener('click', () => {
      studioState.vizConfig.styleId = item.id;
      studioState.vizConfig.enabled = true;
      if (item.kickDefault) {
        studioState.vizConfig.kickMode = item.kickDefault;
        if (els.studioVizKickMode) els.studioVizKickMode.value = item.kickDefault;
      }
      if (els.studioVizEnable) els.studioVizEnable.checked = true;
      renderStudioVisualizerGrid();
      syncActiveJobEffectsPatch({ visualizerConfig: { ...studioState.vizConfig } });
      syncStudioPreviewFrame(studioPlayheadTime());
      toast(`✨ Visualizer: ${item.label}`);
    });
    grid.append(btn);
  }
}

async function createVisualizerVideoJob() {
  const audioAsset = (studioState.assets || []).find((a) => a.kind === 'audio' || studioIsAudioFile(a));
  const audioPath = audioAsset?.path || studioState.audioPath || '';
  if (!audioPath) {
    toast('Pehle MP3 song upload karein (Import tab me ya yahan)!');
    return;
  }
  const visualAssets = (studioState.assets || []).filter((a) => a.kind === 'image' || a.kind === 'video');
  const kickMode = String(studioState.vizConfig?.kickMode || 'bounce_flicker');
  const visualizers = [];
  if (kickMode === 'bounce_flicker') visualizers.push('bounce', 'flicker');
  else if (kickMode === 'shake_flicker') visualizers.push('shake', 'flicker');
  else if (kickMode === 'bounce') visualizers.push('bounce');
  else if (kickMode === 'shake') visualizers.push('shake');

  const btn = els.studioVizRenderBtn;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Starting Visualizer Render…';
  }
  try {
    studioState.vizConfig.enabled = true;
    const response = await fetch('/api/video-studio/render', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({
        type: 'visualizer',
        studio: true,
        prompt: `Vizzy.io Visualizer (${studioState.vizConfig.styleId})`,
        audioPath,
        sourceAssets: visualAssets,
        ratio: els.studioRatio?.value || '16:9',
        fx: [...studioState.fx],
        transitions: [...studioState.transitions],
        visualizers,
        visualizerConfig: { ...studioState.vizConfig, enabled: true },
        bpm: Number(els.studioBpm?.value) || 0,
        imageProvider: studioImageProvider(),
        imageModel: settings.mediaModels.image,
      }),
    });
    const job = await response.json();
    if (!response.ok) throw new Error(job?.error || 'Visualizer render start nahi hua.');
    studioState.jobId = job.id;
    toast(`🎬 Visualizer MP4 render shuru (${job.scenes?.length || job.sceneCount} scenes)…`);
    await loadMediaJobs();
    renderStudioDashboard();
  } catch (err) {
    toast(err?.message || 'Visualizer render fail ho gaya');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🎬 Create Visualizer Video (MP4)';
    }
  }
}

function renderStudioTextStudio() {
  const catalog = studioState.catalog || studioFallbackCatalog();
  const styles = catalog.textStyles || [];
  if (els.studioTextStylesGrid) {
    els.studioTextStylesGrid.replaceChildren();
    for (const st of styles) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `studio-text-style-btn${studioState.activeTextStyle === st.id ? ' on' : ''}`;
      btn.textContent = st.label;
      btn.style.color = st.color;
      btn.style.textShadow = build3DCssTextShadow(st);
      btn.addEventListener('click', () => {
        studioState.activeTextStyle = st.id;
        renderStudioTextStudio();
      });
      els.studioTextStylesGrid.append(btn);
    }
  }
  const job = currentStudioJob();
  const list = studioState.textOverlays.length
    ? studioState.textOverlays
    : (Array.isArray(job?.textOverlays) ? job.textOverlays : []);
  if (els.studioTextCount) els.studioTextCount.textContent = `${list.length} layers`;
  if (els.studioTextList) {
    els.studioTextList.replaceChildren();
    list.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'studio-media-item';
      const badge = document.createElement('div');
      badge.className = 'studio-web-asset-thumb-audio';
      badge.textContent = '3D';
      const meta = document.createElement('div');
      meta.className = 'meta';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = item.text;
      const sub = document.createElement('span');
      sub.className = 'sub';
      sub.textContent = `${formatStudioClock(item.start)} · ${item.duration}s · ${item.position}`;
      meta.append(name, sub);
      meta.style.cursor = 'pointer';
      meta.addEventListener('click', () => studioSeekTo(item.start || 0));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'asset-del';
      del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19" /></svg>';
      del.addEventListener('click', () => {
        const next = list.filter((_, i) => i !== idx);
        studioState.textOverlays = next;
        syncActiveJobEffectsPatch({ textOverlays: next });
        renderStudioTextStudio();
        syncStudioLiveEffectsPreview(studioPlayheadTime());
      });
      row.append(badge, meta, del);
      els.studioTextList.append(row);
    });
  }
}

function addStudio3DTextLayer() {
  const text = String(els.studioTextInput?.value || '').trim();
  if (!text) {
    toast('3D Title / Lyrics text likho pehle');
    els.studioTextInput?.focus();
    return;
  }
  const start = Number(els.studioTextStart?.value);
  const startSec = Number.isFinite(start) && start >= 0 ? start : Math.round(studioPlayheadTime() * 10) / 10;
  const duration = Math.max(0.5, Number(els.studioTextDuration?.value) || 4);
  const position = String(els.studioTextPosition?.value || 'center');
  const scale = Number(els.studioTextScale?.value) || 1;
  const job = currentStudioJob();
  const baseList = studioState.textOverlays.length
    ? [...studioState.textOverlays]
    : [...(Array.isArray(job?.textOverlays) ? job.textOverlays : [])];
  baseList.push({
    id: `txt_${Date.now().toString(36)}`,
    text,
    style: studioState.activeTextStyle || '3d_gold_royal',
    position,
    start: startSec,
    duration,
    scale,
    anim: 'pop-3d',
  });
  studioState.textOverlays = baseList;
  syncActiveJobEffectsPatch({ textOverlays: baseList });
  renderStudioTextStudio();
  studioSeekTo(startSec);
  syncStudioLiveEffectsPreview(startSec);
  toast(`✓ 3D Text "${text.slice(0, 20)}" timeline par add!`);
}

function renderStudioControls() {
  const fallback = studioFallbackCatalog();
  const catalog = studioState.catalog || fallback;
  const genres = catalog.songGenres?.length ? catalog.songGenres : fallback.songGenres;
  const regions = catalog.regionFeels?.length ? catalog.regionFeels : fallback.regionFeels;
  fillStudioSelect(els.studioCategory, catalog.categories, els.studioCategory.value || 'cartoon');
  fillStudioSelect(els.studioSongGenre, genres, studioState.songGenre || 'auto');
  fillStudioSelect(els.studioImportSongGenre, genres, studioState.songGenre || 'auto');
  fillStudioSelect(els.studioRegionFeel, regions, studioState.regionFeel || 'auto');
  fillStudioSelect(els.studioImportRegionFeel, regions, studioState.regionFeel || 'auto');
  fillStudioSelect(els.studioImageRegionFeel, regions, studioState.regionFeel || 'auto');
  syncStudioStyleValues({ songGenre: studioState.songGenre, regionFeel: studioState.regionFeel });
  fillStudioSelect(els.studioPreset, catalog.presets || [], studioState.preset);
  renderStudioPresets(catalog.presets || []);
  fillStudioSelect(els.studioTransition, catalog.transitions, 'zoomin');
  renderStudioFxGrid();
  renderStudioTransitionsGrid();
  renderStudioMotionGrid();
  renderStudioVisualizerGrid();
  renderStudioTextStudio();
  renderStudioTemplatesPane();
  renderStudioCaptionsBrollPane();
  studioChips(els.studioAudioFx, catalog.audioFx || ['compress', 'echo', 'reverb', 'denoise', 'crusher', 'crystalizer'], studioState.audioFx, 'audioFx');
  if (els.studioAudioFxCount) els.studioAudioFxCount.textContent = `${studioState.audioFx.size} active`;
  if (els.studioTransition.value && !studioState.transitions.has(els.studioTransition.value)) {
    els.studioTransition.value = [...studioState.transitions][0] || catalog.transitions[0];
  }
  if (!studioState.syncedJobId && !studioState.templateId) applyStudioPreset(studioState.preset);
  else syncStudioLiveEffectsPreview(studioPlayheadTime());
}

function renderStudioTemplatesPane() {
  const catalog = studioState.catalog || studioFallbackCatalog();
  const templates = Array.isArray(catalog.templates) ? catalog.templates : [];
  const fillTplSelect = (sel) => {
    if (!sel) return;
    const prev = studioState.templateId || sel.value || '';
    sel.replaceChildren();
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = `Auto / Default (${templates.length || 120} Pro Styles available)`;
    sel.append(defOpt);
    const byCat = new Map();
    for (const t of templates) {
      if (!byCat.has(t.category)) byCat.set(t.category, []);
      byCat.get(t.category).push(t);
    }
    for (const [cat, list] of byCat.entries()) {
      const grp = document.createElement('optgroup');
      grp.label = `${cat} (${list.length})`;
      for (const t of list) {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = `${t.name} — ${t.captionStyle}`;
        grp.append(opt);
      }
      sel.append(grp);
    }
    if (prev && templates.some((t) => t.id === prev)) sel.value = prev;
  };
  fillTplSelect(els.studioImportTemplate);
  fillTplSelect(els.studioScriptTemplate);

  const cats = ['All', ...(catalog.templateCategories || [...new Set(templates.map((t) => t.category))])];
  if (els.studioTemplateCats) {
    els.studioTemplateCats.replaceChildren();
    for (const cat of cats) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `studio-cat-pill${studioState.templateCategory === cat ? ' on' : ''}`;
      btn.textContent = cat;
      btn.addEventListener('click', () => {
        studioState.templateCategory = cat;
        renderStudioTemplatesPane();
      });
      els.studioTemplateCats.append(btn);
    }
  }
  const q = String(studioState.templateSearch || '').trim().toLowerCase();
  const filtered = templates.filter((t) => {
    if (studioState.templateCategory && studioState.templateCategory !== 'All' && t.category !== studioState.templateCategory) return false;
    if (q && !`${t.name} ${t.category} ${t.desc} ${(t.fx || []).join(' ')} ${t.captionStyle}`.toLowerCase().includes(q)) return false;
    return true;
  });
  if (els.studioTemplateActiveBadge) {
    const cur = templates.find((t) => t.id === studioState.templateId);
    els.studioTemplateActiveBadge.textContent = cur ? cur.name : `${templates.length} Styles`;
  }
  if (els.studioTemplateGrid) {
    els.studioTemplateGrid.replaceChildren();
    for (const t of filtered) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `studio-template-card${studioState.templateId === t.id ? ' on' : ''}`;
      card.innerHTML = `<div class="studio-template-top"><strong>${escapeHtml(t.name)}</strong><span>${escapeHtml(t.category)}</span></div>`
        + `<small>${escapeHtml(t.desc)}</small>`
        + `<span class="studio-template-tags">FX: ${(t.fx || []).join(', ')} · Caption: ${escapeHtml(t.captionStyle)} · B-Roll: ${escapeHtml(t.brollMode)}</span>`;
      card.addEventListener('click', () => applyStudioEditingTemplate(t.id));
      els.studioTemplateGrid.append(card);
    }
  }
}

function renderStudioCaptionsBrollPane() {
  const catalog = studioState.catalog || studioFallbackCatalog();
  const capStyles = Array.isArray(catalog.captionStyles) ? catalog.captionStyles : [];
  if (els.studioCaptionStyle) {
    els.studioCaptionStyle.replaceChildren();
    for (const s of capStyles) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.label;
      els.studioCaptionStyle.append(opt);
    }
    if (studioState.captionStyle) els.studioCaptionStyle.value = studioState.captionStyle;
  }
  const brollModes = Array.isArray(catalog.brollModes) ? catalog.brollModes : [];
  if (els.studioBrollLayout) {
    els.studioBrollLayout.replaceChildren();
    for (const m of brollModes) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.label;
      els.studioBrollLayout.append(opt);
    }
    if (studioState.brollMode) els.studioBrollLayout.value = studioState.brollMode;
  }
  const job = currentStudioJob();
  const cueCount = (job?.captions?.length || studioState.captions?.length || 0);
  if (els.studioCaptionCount) els.studioCaptionCount.textContent = `${cueCount} cues`;
}

async function applyStudioEditingTemplate(templateId) {
  const catalog = studioState.catalog || studioFallbackCatalog();
  const tpl = (catalog.templates || []).find((t) => t.id === templateId);
  if (!tpl) {
    studioState.templateId = '';
    studioState.templateName = '';
    renderStudioTemplatesPane();
    return;
  }
  studioState.templateId = tpl.id;
  studioState.templateName = tpl.name;
  studioState.fx = new Set(tpl.fx || []);
  studioState.transitions = new Set(tpl.transitions || []);
  studioState.motionFx = new Set(tpl.motionFx || ['kenburns']);
  studioState.audioFx = new Set(tpl.audioFx || []);
  if (tpl.captionStyle) studioState.captionStyle = tpl.captionStyle;
  if (tpl.brollMode) studioState.brollMode = tpl.brollMode;
  renderStudioFxGrid();
  renderStudioTransitionsGrid();
  renderStudioMotionGrid();
  renderStudioTemplatesPane();
  renderStudioCaptionsBrollPane();
  syncStudioLiveEffectsPreview(studioPlayheadTime());
  const job = currentStudioJob();
  if (job?.id) {
    try {
      const resp = await fetch('/api/video-studio/template', {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({ jobId: job.id, templateId: tpl.id }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.job) {
        applyJobUpdate(data.job);
        renderStudioDashboard();
      }
    } catch { /* local state still applied */ }
  }
  toast(`Template applied: ${tpl.name}`);
}

async function generateStudioProCaptions() {
  const job = currentStudioJob();
  if (!job?.id) {
    toast('Pehle Studio Timeline prepare karein (ya MP3/Story import karein).');
    return;
  }
  const styleId = els.studioCaptionStyle?.value || studioState.captionStyle || 'hormozi_pop';
  studioState.captionStyle = styleId;
  const text = String(els.studioCaptionText?.value || '').trim();
  try {
    const resp = await fetch('/api/video-studio/captions', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ jobId: job.id, captionStyle: styleId, text }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || 'Captions generate nahi hue');
    studioState.captions = data.captions || [];
    if (data.job) applyJobUpdate(data.job);
    renderStudioCaptionsBrollPane();
    renderStudioDashboard();
    syncStudioLiveEffectsPreview(studioPlayheadTime());
    toast(`Pro Captions ready: ${studioState.captions.length} cues (${styleId})`);
  } catch (err) {
    toast(err.message || 'Captions failed');
  }
}

async function insertStudioBrollClip(filePath = null) {
  const job = currentStudioJob();
  if (!job?.id) {
    toast('Pehle Studio project/timeline start karein.');
    return;
  }
  const prompt = String(els.studioBrollPrompt?.value || '').trim();
  const start = Math.max(0, Number(els.studioBrollStart?.value) || studioPlayheadTime() || 0);
  const duration = Math.max(0.5, Number(els.studioBrollDuration?.value) || 4);
  const layout = els.studioBrollLayout?.value || studioState.brollMode || 'cutaway';
  if (!filePath && !prompt) {
    toast('B-Roll prompt likhein ya file upload karein.');
    return;
  }
  const btn = els.studioAddBrollAiBtn;
  if (btn && !filePath) {
    btn.disabled = true;
    btn.textContent = 'Generating B-Roll…';
  }
  try {
    const resp = await fetch('/api/video-studio/broll', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ jobId: job.id, path: filePath, prompt, start, duration, layout }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || 'B-Roll add nahi hua');
    if (data.job) applyJobUpdate(data.job);
    renderStudioDashboard();
    syncStudioLiveEffectsPreview(start);
    toast(`B-Roll added @ ${start.toFixed(1)}s (${layout})`);
  } catch (err) {
    toast(err.message || 'B-Roll insert fail');
  } finally {
    if (btn && !filePath) {
      btn.disabled = false;
      btn.textContent = '+ Add AI B-Roll';
    }
  }
}

async function doneRenderStudioJob() {
  const job = currentStudioJob();
  if (!job?.id) {
    toast('Pehle timeline prepare karein.');
    return;
  }
  try {
    const resp = await fetch(`/api/media-jobs/${encodeURIComponent(job.id)}/retry`, {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({}),
    });
    const updated = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(updated.error || 'Final render start nahi hua');
    applyJobUpdate(updated);
    renderStudioDashboard();
    toast('✓ Done! Final MP4 FFmpeg se render ho raha hai…');
  } catch (err) {
    toast(err.message || 'Render start failed');
  }
}

function applyStudioPreset(id) {
  const catalog = studioState.catalog || studioFallbackCatalog();
  const preset = (catalog.presets || []).find((item) => item.id === id);
  if (!preset) return;
  studioState.preset = id;
  studioState.fx = new Set(preset.fx || []);
  studioState.transitions = new Set(preset.transitions || []);
  studioState.visualizers = new Set(preset.visualizers || []);
  els.studioPresetName.textContent = preset.label;
  for (const card of els.studioPresetGrid?.querySelectorAll('.preset-card') || []) {
    card.classList.toggle('on', card.dataset.preset === id);
  }
  renderStudioFxGrid();
  renderStudioTransitionsGrid();
  studioChips(els.studioVisualizers, catalog.visualizers, studioState.visualizers, 'visualizers');
  syncStudioLiveEffectsPreview(studioPlayheadTime());
}

function runStudioLocalSearch(query) {
  const q = String(query || '').trim().toLowerCase();
  if (els.studioSearchClearBtn) els.studioSearchClearBtn.hidden = !q;
  if (!q) {
    if (els.studioSearchResults) {
      els.studioSearchResults.hidden = true;
      els.studioSearchResults.replaceChildren();
    }
    return;
  }
  const catalog = studioState.catalog || studioFallbackCatalog();
  const norm = q.replace(/\s+/g, '_');
  const fxHits = (catalog.fxCatalog || []).filter((f) => f.label.toLowerCase().includes(q) || f.id.includes(norm) || f.cat.toLowerCase().includes(q)).slice(0, 8);
  const trHits = (catalog.transitions || []).filter((t) => t.toLowerCase().includes(norm) || t.toLowerCase().includes(q)).slice(0, 6);
  const motHits = (catalog.motions || []).filter((m) => m.label.toLowerCase().includes(q) || m.id.includes(norm)).slice(0, 6);
  const audHits = (catalog.audioFx || []).filter((a) => (a.label || a).toLowerCase().includes(q) || (a.id || a).includes(norm)).slice(0, 5);
  const txtHits = (catalog.textStyles || []).filter((t) => t.label.toLowerCase().includes(q) || t.id.includes(norm)).slice(0, 4);

  const box = els.studioSearchResults;
  if (!box) return;
  box.replaceChildren();
  box.hidden = false;

  const appendChipGroup = (title, items, setRef, groupName, onAfter) => {
    if (!items.length) return;
    const hdr = document.createElement('div');
    hdr.className = 'studio-search-section';
    hdr.textContent = title;
    const wrap = document.createElement('div');
    wrap.className = 'studio-chips';
    studioChips(wrap, items, setRef, groupName);
    wrap.addEventListener('click', () => { if (onAfter) onAfter(); });
    box.append(hdr, wrap);
  };

  appendChipGroup('Particles, Weather & Visual FX', fxHits, studioState.fx, 'fx', renderStudioFxGrid);
  appendChipGroup('Transitions', trHits, studioState.transitions, 'transitions', renderStudioTransitionsGrid);
  appendChipGroup('Motion FX', motHits, studioState.motionFx, 'motionFx', renderStudioMotionGrid);
  appendChipGroup('Audio FX', audHits, studioState.audioFx, 'audioFx');
  if (txtHits.length) {
    const hdr = document.createElement('div');
    hdr.className = 'studio-search-section';
    hdr.textContent = '3D Colorful Text Styles';
    const wrap = document.createElement('div');
    wrap.className = 'studio-chips';
    txtHits.forEach((st) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'studio-chip';
      btn.textContent = st.label;
      btn.addEventListener('click', () => {
        studioState.activeTextStyle = st.id;
        selectStudioPane('text');
        renderStudioTextStudio();
        els.studioTextInput?.focus();
      });
      wrap.append(btn);
    });
    box.append(hdr, wrap);
  }
  if (!fxHits.length && !trHits.length && !motHits.length && !audHits.length && !txtHits.length) {
    const empty = document.createElement('p');
    empty.className = 'help';
    empty.textContent = `"${query}" local library me nahi mila — "AI Find" dabayein, internet se free download milega!`;
    box.append(empty);
  }
}

async function runStudioAiWebSearch() {
  const q = String(els.studioUniversalSearch?.value || '').trim();
  if (!q) {
    toast('Search bar me kuch likhein — jaise gold dust, rain sound, sunset');
    els.studioUniversalSearch?.focus();
    return;
  }
  runStudioLocalSearch(q);
  const box = els.studioSearchResults;
  if (!box) return;
  box.hidden = false;
  const loader = document.createElement('div');
  loader.className = 'studio-search-section';
  loader.textContent = `🔍 AI "${q}" free web library me dhoondh raha hai…`;
  box.append(loader);
  if (els.studioAiSearchBtn) {
    els.studioAiSearchBtn.disabled = true;
    els.studioAiSearchBtn.textContent = 'Finding…';
  }
  try {
    const res = await fetch('/api/video-studio/asset-search', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ query: q, kind: 'all' }),
    });
    const data = await res.json().catch(() => ({}));
    loader.remove();
    const webList = Array.isArray(data.results) ? data.results : [];
    const hdr = document.createElement('div');
    hdr.className = 'studio-search-section';
    hdr.textContent = `🌐 Free Cloud Assets (${webList.length} found) — Click Download & Use`;
    box.append(hdr);
    if (!webList.length) {
      const hint = document.createElement('p');
      hint.className = 'help';
      hint.textContent = 'Web par match nahi mila — alag English keyword try karein (e.g. gold dust, rain, fire).';
      box.append(hint);
      return;
    }
    for (const item of webList) {
      const card = document.createElement('div');
      card.className = 'studio-web-asset-card';
      if (item.kind === 'image' && item.previewUrl) {
        const img = document.createElement('img');
        img.src = item.previewUrl;
        img.alt = item.title;
        card.append(img);
      } else {
        const thumb = document.createElement('div');
        thumb.className = 'studio-web-asset-thumb-audio';
        thumb.textContent = item.kind === 'audio' ? '🎵' : item.kind === 'video' ? '🎬' : '🖼️';
        card.append(thumb);
      }
      const meta = document.createElement('div');
      meta.className = 'studio-web-asset-meta';
      const title = document.createElement('strong');
      title.textContent = item.title;
      const sub = document.createElement('small');
      sub.textContent = `${item.kind.toUpperCase()} · ${item.source}`;
      meta.append(title, sub);
      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'mini-tool mini-tool--accent';
      dlBtn.textContent = '⬇ Use';
      dlBtn.addEventListener('click', () => downloadAndUseWebAsset(item, dlBtn));
      card.append(meta, dlBtn);
      box.append(card);
    }
  } catch (err) {
    loader.textContent = err?.message || 'Web search fail';
  } finally {
    if (els.studioAiSearchBtn) {
      els.studioAiSearchBtn.disabled = false;
      els.studioAiSearchBtn.textContent = 'AI Find';
    }
  }
}

async function downloadAndUseWebAsset(item, btn) {
  if (!item?.downloadUrl) return;
  if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
  try {
    const res = await fetch('/api/video-studio/asset-download', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify(item),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.path) throw new Error(data.error || 'Download fail');
    const asset = {
      id: `web_${Date.now().toString(36)}`,
      path: data.path,
      name: data.name || item.title,
      kind: data.kind || item.kind || 'image',
      role: data.kind === 'audio' ? 'bgm' : 'scene',
      duration: Number(data.duration) || (data.kind === 'audio' ? 15 : 5),
      size: data.size || 0,
    };
    studioState.assets.push(asset);
    renderStudioAssets();
    renderStudioMusicList();
    const job = currentStudioJob();
    if (job?.id) {
      const tracks = studioTrackList(job);
      const targetTrack = tracks.find((t) => t.type === asset.kind) || tracks[0];
      if (targetTrack) {
        await studioTrackAction(job.id, 'add-clip', {
          trackId: targetTrack.id,
          kind: asset.kind,
          label: asset.name,
          path: asset.path,
          start: Math.max(0, Math.round(studioPlayheadTime() * 10) / 10),
          duration: Math.max(2, asset.duration || 5),
        });
      }
    }
    if (btn) btn.textContent = '✓ Added';
    toast(`✓ "${asset.name}" fast download hokar Studio me add ho gaya!`);
  } catch (err) {
    if (btn) { btn.disabled = false; btn.textContent = '⬇ Use'; }
    toast(err?.message || 'Download nahi hua');
  }
}

function studioAssetKind(file) {
  const type = String(file.type || '');
  const name = String(file.name || '').toLowerCase();
  if (type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/.test(name)) return 'image';
  if (type.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi|m4v)$/.test(name)) return 'video';
  return 'audio';
}

function renderStudioAssets() {
  const list = els.studioMediaList;
  list.replaceChildren();
  if (!studioState.assets.length) {
    const hint = document.createElement('p');
    hint.className = 'studio-hint';
    hint.textContent = 'Abhi koi file nahi.Import se image/video/audio daalein.';
    list.append(hint);
    return;
  }
  studioState.assets.forEach((asset, index) => {
    const row = document.createElement('div');
    row.className = 'studio-media-item';
    const thumb = document.createElement(asset.kind === 'video' ? 'video' : (asset.kind === 'image' ? 'img' : 'div'));
    if (asset.kind === 'image' || asset.kind === 'video') {
      thumb.src = `/api/file?path=${encodeURIComponent(asset.path)}`;
      if (asset.kind === 'video') { thumb.muted = true; thumb.preload = 'metadata'; }
    } else {
      thumb.textContent = '🎵';
      thumb.style.cssText = 'display:grid;place-items:center;font-size:20px';
    }
    const meta = document.createElement('div');
    meta.className = 'meta';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = asset.name || `asset-${index + 1}`;
    const sub = document.createElement('span');
    sub.className = 'sub';
    sub.textContent = `${asset.kind}${asset.duration ? ` · ${asset.duration.toFixed(1)}s` : ''}${analysisText(asset)}`;
    meta.append(name, sub);
    const role = document.createElement('select');
    for (const value of ['scene', 'voice', 'bgm']) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value === 'scene' ? 'Scene' : value === 'voice' ? 'Voice' : 'BGM';
      role.append(option);
    }
    role.value = asset.role || (asset.kind === 'audio' ? 'voice' : 'scene');
    role.addEventListener('change', () => { asset.role = role.value; });

    // Timeline me drag karke daal sakte ho.
    row.draggable = true;
    row.addEventListener('dragstart', (event) => {
      row.classList.add('dragging');
      event.dataTransfer?.setData('application/x-nova-asset', JSON.stringify({
        path: asset.path,
        name: asset.name,
        kind: asset.kind,
        duration: Number(asset.duration) || 0,
      }));
      event.dataTransfer?.setData('text/plain', asset.name || asset.path);
      event.dataTransfer.effectAllowed = 'copy';
    });
    row.addEventListener('dragend', () => row.classList.remove('dragging'));

    const actions = document.createElement('div');
    actions.className = 'inline-row';
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'asset-add';
    addBtn.title = 'Timeline me add karo';
    addBtn.setAttribute('aria-label', 'Timeline me add karo');
    addBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>';
    addBtn.addEventListener('click', () => addStudioAssetToTimeline(asset));
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'asset-del';
    delBtn.title = 'File delete karo';
    delBtn.setAttribute('aria-label', 'File delete karo');
    delBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13" /></svg>';
    delBtn.addEventListener('click', () => deleteStudioAsset(asset));
    actions.append(addBtn, delBtn);

    row.append(thumb, meta, role, actions);
    list.append(row);
  });
}

// Import panel se asset ko sahi track me daal do.
async function addStudioAssetToTimeline(asset) {
  let job = currentStudioJob();
  if (!job) {
    // Abhi koi project nahi — khali draft bana do taaki import turant
    // timeline me poori length ke saath clip ban jaye.
    try {
      const response = await fetch('/api/video-studio/draft', {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({
          prompt: 'Imported media timeline',
          type: asset.kind === 'audio' ? 'song' : 'story',
          ratio: '16:9',
          audioPath: asset.kind === 'audio' ? asset.path : null,
          durationSeconds: Math.round(Number(asset.duration) || 60),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.id) throw new Error(data.error || 'Timeline project nahi bana');
      studioState.jobId = data.id;
      await loadMediaJobs();
      job = mediaJobs.find((item) => item.id === data.id) || data;
      toast('Timeline project ban gaya — file add ho gayi');
    } catch (error) {
      toast(error?.message || 'Timeline project nahi bana');
      return;
    }
  }
  const tracks = studioTrackList(job);
  const wanted = asset.kind === 'audio' ? 'audio' : asset.kind;
  let target = tracks.find((track) => track.type === wanted);
  if (!target) target = tracks.find((track) => track.type === 'video');
  if (!target) {
    toast('Track nahi mila');
    return;
  }
  // Draft project me audio pehle se clip ban chuka hota hai — dobara mat dalo.
  if ((target.clips || []).some((clip) => clip?.path === asset.path)) {
    toast(`${asset.name || 'File'} already timeline me hai`);
    renderStudioDashboard();
    return;
  }
  await studioTrackAction(job.id, 'add-clip', {
    trackId: target.id,
    kind: asset.kind,
    label: asset.name || 'Imported clip',
    path: asset.path,
    start: 0,
    // 0 bhejo to server ffprobe se poori file ki length khud le lega.
    duration: Number(asset.duration) || 0,
  });
}

// File delete — disk se bhi hatao aur timeline se.
async function deleteStudioAsset(asset) {
  if (!asset?.path) return;
  const index = studioState.assets.findIndex((item) => item.path === asset.path);
  if (index >= 0) studioState.assets.splice(index, 1);
  renderStudioAssets();
  renderStudioMusicList();
  try {
    const response = await fetch('/api/media-upload/delete', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ path: asset.path }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Delete fail');
    toast(`${asset.name || 'File'} delete ho gayi`);
    await loadMediaJobs();
    renderStudioDashboard();
  } catch (error) {
    toast(error?.message || 'Delete fail');
  }
}

function analysisText(asset) {
  if (!asset.analysis) return '';
  const info = asset.analysis;
  if (info.width) return ` · ${info.width}x${info.height}`;
  if (info.audioCodec) return ` · ${info.audioCodec}`;
  return '';
}

async function uploadStudioAsset(file, role = null) {
  const response = await fetch('/api/media-upload', {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(file.name),
    },
    body: file,
  });
  const uploaded = await response.json().catch(() => ({}));
  if (!response.ok || !uploaded.path) throw new Error(uploaded.error || 'Upload failed');
  const kind = studioAssetKind(file);
  const asset = {
    path: uploaded.path,
    name: uploaded.name || file.name,
    kind,
    role: role || (kind === 'audio' ? 'voice' : 'scene'),
    size: uploaded.size,
  };
  // Server analysis (ffprobe) — ek retry, kyunki busy FFmpeg par kabhi fail hota tha.
  for (let attempt = 0; attempt < 2 && !asset.analysis?.duration; attempt += 1) {
    try {
      const analysisResponse = await fetch('/api/video-studio/analyze', {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({ path: uploaded.path }),
      });
      if (analysisResponse.ok) {
        const analysis = await analysisResponse.json();
        if (analysis?.duration || attempt === 0) asset.analysis = analysis;
        if (analysis?.duration) break;
      }
    } catch { /* analysis optional */ }
  }
  asset.duration = Number(asset.analysis?.duration) || 0;
  // Server probe fail ho to browser khud duration nikaal le — timeline me
  // 3-4 min ka song 5s ka nahi dikhega.
  if (!asset.duration && kind !== 'image') {
    const measured = await readStudioFileDuration(file, kind);
    if (measured > 0) {
      asset.duration = measured;
      asset.analysis = { ...(asset.analysis || {}), duration: measured };
    }
  }
  studioState.assets.push(asset);
  return asset;
}

// File ki real length browser media element se (server analysis fallback).
function readStudioFileDuration(file, kind) {
  return new Promise((resolve) => {
    let element;
    try {
      element = document.createElement(kind === 'video' ? 'video' : 'audio');
      element.preload = 'metadata';
      element.muted = true;
      const url = URL.createObjectURL(file);
      const finish = (value) => {
        try { URL.revokeObjectURL(url); } catch { /* already revoked */ }
        element.removeAttribute('src');
        resolve(Number.isFinite(value) && value > 0 ? value : 0);
      };
      const timer = setTimeout(() => finish(0), 10_000);
      element.addEventListener('loadedmetadata', () => {
        clearTimeout(timer);
        finish(Number(element.duration));
      }, { once: true });
      element.addEventListener('error', () => {
        clearTimeout(timer);
        finish(0);
      }, { once: true });
      element.src = url;
    } catch {
      resolve(0);
    }
  });
}

function detectStudioMoodFromText(text) {
  const value = String(text || '').toLowerCase();
  if (/krishna|radha|vrindavan|govinda|kanha|कृष्ण|राधा|वृंदावन|गोविंद/.test(value)) return 'krishna';
  if (/bhakti|bhakthi|bhajan|devotional|shiv|shiva|bholenath|bolenath|mahadev|shankar|trishul|ganga|kashi|kedarnath|somnath|hanuman|bajrangbali|भक्ति|भजन|शिव|भोलेनाथ|भोले|महादेव|त्रिशूल|गंगा|काशी/.test(value)) return 'bhakti';
  if (/classical|shastriya|raag|sitar|tabla|sarod|bansuri|शास्त्रीय|राग/.test(value)) return 'cinematic';
  if (/drill|trap|808|uk drill|rap|hip hop|hiphop|energetic|party|dance|energy|punjabi|bhangra|dhol|ड्रिल|रैप|ऊर्जा|ਪੰਜਾਬੀ|ਭੰਗੜਾ/.test(value)) return 'energy';
  if (/romantic|romance|love|couple|ishq|pyar|pyaar|mohabbat|प्रेम|रोमांटिक/.test(value)) return 'romantic';
  if (/sad|emotional|heartbreak|melancholy|dard|judaai|gham|गम|दर्द|उदास/.test(value)) return 'sad';
  if (/comedy|funny|meme|humour|humor|हास्य|कॉमेडी|मज़ा/.test(value)) return 'comedy';
  if (/instrumental|ambient|nature|peaceful|शान्त/.test(value)) return 'nature';
  return '';
}

// Audio → Video: upload, mood/prompt auto-set, aur turant render.
// Poori audio file same clip ke taur par timeline me dikhti hai (server ffprobe duration).
async function startAudioToVideo(file) {
  if (!file) return;
  if (studioAssetKind(file) !== 'audio') {
    toast('Audio → Video ke liye MP3/WAV audio file chuno.');
    return;
  }
  const existing = studioState.assets.find((asset) => asset.kind === 'audio'
    && asset.name === file.name && asset.size === file.size);
  const asset = existing || await uploadStudioAsset(file, 'voice');
  if (!existing) {
    renderStudioAssets();
    renderStudioMusicList();
  }
  const cleanName = String(asset.name || file.name)
    .replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  if (els.studioCategory) els.studioCategory.value = 'music';
  if (els.studioNarration) els.studioNarration.checked = false;
  if (els.studioPrompt && !els.studioPrompt.value.trim()) {
    els.studioPrompt.value = `Create a cinematic music video from the uploaded audio track "${cleanName || 'song'}". One unique visual beat per audio section.`;
  }
  // Story text khaali rakho — server ise song video samjhega aur uploaded audio hi use karega.
  if (els.studioTtsText) els.studioTtsText.value = '';
  if (els.studioMood && els.studioMood.value === 'auto') {
    const detected = detectStudioMoodFromText(cleanName);
    if (detected) els.studioMood.value = detected;
  }
  const seconds = Number(asset.duration) || 0;
  const lengthLabel = seconds ? `${seconds.toFixed(1)}s` : 'full length';
  if (els.studioAudioVideoNote) {
    els.studioAudioVideoNote.textContent = `${asset.name || file.name} · ${lengthLabel} — poori audio timeline me.`;
  }
  if (els.studioRenderNote) {
    els.studioRenderNote.textContent = `Audio → Video: ${lengthLabel} ki poori file audio track me hai, video usi length ka banega.`;
  }
  toast(`Audio → Video shuru: ${asset.name || file.name} (${lengthLabel})`);
  await renderStudioVideo();
}

async function importStudioFiles(files) {
  const items = [...(files || [])];
  if (!items.length) return;
  for (const file of items) {
    toast(`Studio me import ho raha hai: ${file.name}`);
    try {
      await uploadStudioAsset(file);
    } catch (err) {
      toast(err.message || `${file.name} import nahi hua`);
    }
  }
  renderStudioAssets();
  renderStudioMusicList();
  // File name me "Bhakti/Bholenath/Drill" ho to mood apne aap select — user badal bhi sakta hai.
  if (els.studioMood && els.studioMood.value === 'auto') {
    const detected = detectStudioMoodFromText(items.map((file) => file.name).join(' '));
    if (detected) {
      els.studioMood.value = detected;
      toast(`Mood auto-select: ${els.studioMood.selectedOptions[0]?.textContent || detected}`);
    }
  }
  const moodLabel = els.studioMood?.selectedOptions?.[0]?.textContent || '';
  if (items.some((file) => studioAssetKind(file) === 'audio')) {
    if (els.studioTtsNote) {
      els.studioTtsNote.textContent = 'MP3 ready — Create video dabayein, isi audio ki real length ka video banega.';
    }
    if (els.studioRenderNote) {
      els.studioRenderNote.textContent = `MP3 ready · ${moodLabel} — isi track ke saath ${moodLabel.includes('Bhakti') ? 'devotional' : 'cinematic'} visuals banenge.`;
    }
  }
  toast(`${items.length} file(s) studio me ready`);
}

async function importStudioMusic(files) {
  const items = [...(files || [])];
  if (!items.length) return;
  for (const file of items) {
    try {
      await uploadStudioAsset(file, 'bgm');
    } catch (err) {
      toast(err.message || `${file.name} import nahi hua`);
    }
  }
  renderStudioAssets();
  renderStudioMusicList();
  if (els.studioMusicState) els.studioMusicState.textContent = 'Ready';
  toast('Background music set ho gaya');
}

function renderStudioMusicList() {
  const list = els.studioMusicList;
  if (!list) return;
  list.replaceChildren();
  const tracks = studioState.assets.filter((asset) => asset.role === 'bgm');
  if (!tracks.length) {
    const hint = document.createElement('p');
    hint.className = 'studio-hint';
    hint.textContent = 'Abhi koi background music nahi.';
    list.append(hint);
    return;
  }
  tracks.forEach((asset) => {
    const row = document.createElement('div');
    row.className = 'studio-media-item';
    const thumb = document.createElement('div');
    thumb.textContent = '🎵';
    thumb.style.cssText = 'display:grid;place-items:center;font-size:20px';
    const meta = document.createElement('div');
    meta.className = 'meta';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = asset.name || 'bgm';
    const sub = document.createElement('span');
    sub.className = 'sub';
    sub.textContent = `Background music${asset.duration ? ` · ${asset.duration.toFixed(1)}s` : ''}`;
    meta.append(name, sub);
    row.append(thumb, meta);
    list.append(row);
  });
}

// Thumbnail: ek alag cinematic cover image banao.
async function generateStudioThumbnail() {
  const text = String(els.studioThumbText?.value || '').trim()
    || String(els.studioPrompt?.value || '').trim()
    || String(els.studioTtsText?.value || '').trim().slice(0, 200);
  if (text.length < 4) {
    toast('Thumbnail description likho');
    els.studioThumbText?.focus();
    return;
  }
  if (els.studioThumbBtn) {
    els.studioThumbBtn.disabled = true;
    els.studioThumbBtn.textContent = 'Creating…';
  }
  if (els.studioThumbState) els.studioThumbState.textContent = 'Creating…';
  try {
    const response = await fetch('/api/video-studio/thumbnail', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({
        text,
        ratio: els.studioRatio?.value || '16:9',
        imageProvider: settings.imageProvider || DEFAULT_SETTINGS.imageProvider,
        imageModel: settings.mediaModels.image,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.url) throw new Error(data.error || 'Thumbnail nahi bani');
    if (els.studioThumbImage) els.studioThumbImage.src = data.url;
    if (els.studioThumbPreview) els.studioThumbPreview.hidden = false;
    if (els.studioThumbState) els.studioThumbState.textContent = 'Ready';
    if (els.studioThumbNote) els.studioThumbNote.textContent = 'Thumbnail ready — export ke liye hai.';
    toast('Thumbnail ready');
  } catch (error) {
    if (els.studioThumbState) els.studioThumbState.textContent = 'Failed';
    if (els.studioThumbNote) els.studioThumbNote.textContent = error?.message || 'Thumbnail nahi bani — dobara try karein.';
    toast(error?.message || 'Thumbnail nahi bani');
  } finally {
    if (els.studioThumbBtn) {
      els.studioThumbBtn.disabled = false;
      els.studioThumbBtn.textContent = 'Generate thumbnail';
    }
  }
}

async function generateStudioAudio() {
  const text = String(els.studioTtsText?.value || '').trim();
  if (text.length < 10) {
    toast('Pehle story ya script likhein');
    els.studioTtsText?.focus();
    return;
  }
  if (text.length > 14_000) {
    toast('Story 14,000 characters se lambi hai — thoda chhota karein');
    return;
  }
  const voice = els.studioTtsVoice?.value || 'auto';
  if (els.studioTtsBtn) {
    els.studioTtsBtn.disabled = true;
    els.studioTtsBtn.textContent = 'Generating…';
  }
  if (els.studioTtsState) els.studioTtsState.textContent = 'Generating…';
  if (els.studioTtsNote) els.studioTtsNote.textContent = 'Neural voice story ki audio bana rahi hai…';
  try {
    const response = await fetch('/api/video-studio/text-to-audio', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ text, voice }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.path) throw new Error(data.error || 'Story audio nahi bani');
    const duration = Number(data.duration) || 0;
    studioState.storyAudio = {
      path: data.path,
      url: data.url || `/api/file?path=${encodeURIComponent(data.path)}`,
      duration,
      voice,
      text,
    };
    if (els.studioTtsAudio) {
      els.studioTtsAudio.src = studioState.storyAudio.url;
      els.studioTtsAudio.hidden = false;
      els.studioTtsAudio.load();
    }
    if (els.studioTtsState) els.studioTtsState.textContent = duration ? formatStudioClock(duration) : 'Audio ready';
    if (els.studioTtsNote) {
      els.studioTtsNote.textContent = `Audio ready${duration ? ` · ${formatStudioClock(duration)}` : ''} — Create video par ye voice track use hogi.`;
    }
    if (els.studioPrompt && !els.studioPrompt.value.trim()) els.studioPrompt.value = text;
    if (els.studioVoice) els.studioVoice.value = voice;
    if (els.studioNarration) els.studioNarration.checked = true;
    if (els.studioRenderNote) els.studioRenderNote.textContent = 'Story audio ready — ab Create video se images aur final video banayein.';
    toast(`Story audio ready${duration ? ` · ${formatStudioClock(duration)}` : ''}`);
  } catch (error) {
    if (els.studioTtsState) els.studioTtsState.textContent = 'Failed';
    if (els.studioTtsNote) els.studioTtsNote.textContent = error?.message || 'Story audio nahi bani — dobara try karein.';
    toast(error?.message || 'Story audio nahi bani');
  } finally {
    if (els.studioTtsBtn) {
      els.studioTtsBtn.disabled = false;
      els.studioTtsBtn.textContent = 'Generate audio';
    }
  }
}

// Text to video: ek short AI clip banao aur turant timeline me jod do.
async function generateStudioVideoClip() {
  const text = String(els.studioVideoText?.value || '').trim();
  if (text.length < 5) {
    toast('Clip description likho');
    els.studioVideoText?.focus();
    return;
  }
  const duration = Number(els.studioVideoDuration?.value) || 5;
  const videoProvider = studioVideoProvider();
  if (videoProvider === 'arena') {
    const arena = await loadArenaStatus();
    if (!arena?.loggedIn) {
      toast('Pehle Arena.ai login karein — button dabao, Chrome me sign-in karo');
      els.studioArenaLoginBtnVideo?.focus();
      return;
    }
  }
  if (els.studioVideoBtn) {
    els.studioVideoBtn.disabled = true;
    els.studioVideoBtn.textContent = 'Creating…';
  }
  if (els.studioVideoState) els.studioVideoState.textContent = 'Creating…';
  if (els.studioVideoNote) els.studioVideoNote.textContent = 'AI clip ban raha hai…';
  try {
    const response = await fetch('/api/video-studio/text-to-video', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({
        text,
        duration,
        jobId: studioState.jobId || null,
        storyAudioPath: studioState.storyAudio?.path || null,
        ratio: els.studioRatio?.value || '16:9',
        style: /cartoon|anime|comic/.test(els.studioCategory?.value || '') ? 'cartoon' : 'cinematic',
        videoModel: settings.mediaModels.video,
        imageProvider: settings.imageProvider || DEFAULT_SETTINGS.imageProvider,
        videoProvider,
        chatId: activeChat()?.id,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.jobId) throw new Error(data.error || 'Clip nahi bani');
    studioState.jobId = data.jobId;
    if (els.studioVideoState) els.studioVideoState.textContent = 'Ready';
    if (els.studioVideoNote) els.studioVideoNote.textContent = 'Clip ready — timeline me aa gayi.';
    if (els.studioVideoList) {
      const item = document.createElement('div');
      item.className = 'studio-media-item';
      const video = document.createElement('video');
      video.src = data.url || '';
      video.muted = true;
      video.preload = 'metadata';
      const meta = document.createElement('div');
      meta.className = 'meta';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = text.slice(0, 48);
      const sub = document.createElement('span');
      sub.className = 'sub';
      sub.textContent = `AI clip · ${duration}s`;
      meta.append(name, sub);
      item.append(video, meta);
      els.studioVideoList.prepend(item);
    }
    await loadMediaJobs();
    renderStudioDashboard();
    toast('Clip ban gayi — timeline me jud gayi');
  } catch (error) {
    if (els.studioVideoState) els.studioVideoState.textContent = 'Failed';
    if (els.studioVideoNote) els.studioVideoNote.textContent = error?.message || 'Clip nahi bani — dobara try karein.';
    toast(error?.message || 'Clip nahi bani');
  } finally {
    if (els.studioVideoBtn) {
      els.studioVideoBtn.disabled = false;
      els.studioVideoBtn.textContent = 'Generate clip';
    }
  }
}

// Compact icon tabs + left rail — sirf selected tool ka panel dikhe.
function selectStudioPane(name) {
  const tabs = els.studioPanelTabs;
  if (tabs) {
    for (const button of tabs.querySelectorAll('.studio-tab[data-pane]')) {
      button.classList.toggle('active', button.dataset.pane === name);
    }
  }
  const rail = els.studioRail;
  if (rail) {
    for (const button of rail.querySelectorAll('.studio-rail-item[data-pane]')) {
      button.classList.toggle('active', button.dataset.pane === name);
    }
  }
  for (const pane of document.querySelectorAll('.studio-pane')) {
    pane.classList.toggle('active', pane.dataset.pane === name);
  }
}

function setupStudioPanelTabs() {
  const tabs = els.studioPanelTabs;
  if (tabs && tabs.dataset.ready !== '1') {
    tabs.dataset.ready = '1';
    tabs.addEventListener('click', (event) => {
      const button = event.target.closest('.studio-tab[data-pane]');
      if (!button) return;
      selectStudioPane(button.dataset.pane);
    });
  }
  const rail = els.studioRail;
  if (rail && rail.dataset.ready !== '1') {
    rail.dataset.ready = '1';
    rail.addEventListener('click', (event) => {
      const button = event.target.closest('.studio-rail-item[data-pane]');
      if (!button) return;
      selectStudioPane(button.dataset.pane);
    });
  }
  const active = rail?.querySelector('.studio-rail-item.active') || tabs?.querySelector('.studio-tab.active');
  selectStudioPane(active?.dataset.pane || 'script');
}

async function loadChatGptStatus() {
  try {
    const response = await fetch('/api/chatgpt-status');
    const data = await response.json().catch(() => ({}));
    const connected = Boolean(data.configured);
    els.studioChatGptBadge?.classList.toggle('on', connected);
    els.studioRailChatGpt?.classList.toggle('on', connected);
    if (els.studioChatGptBtn) {
      els.studioChatGptBtn.classList.toggle('on', connected);
      els.studioChatGptBtn.title = connected
        ? `ChatGPT connected — ${data.user?.email || data.user?.name || 'account'}`
        : 'Login with ChatGPT';
    }
    if (els.studioChatGptLoginBtn) {
      els.studioChatGptLoginBtn.classList.toggle('on', connected);
      if (els.studioChatGptLabel) {
        els.studioChatGptLabel.textContent = connected
          ? `ChatGPT: ${data.user?.email || data.user?.name || 'connected'}`
          : 'Login with ChatGPT';
      }
    }
    if (els.studioChatGptNote) {
      els.studioChatGptNote.textContent = connected
        ? `Connected${data.chatId ? ' · Nova-AI project ready' : ''} — har story ka apna ChatGPT chat banta hai.`
        : 'ChatGPT account se images — har story ka apna alag chat, character same.';
    }
    if (els.chatGptStatusText) {
      els.chatGptStatusText.textContent = connected
        ? `Connected${data.user?.email ? ` · ${data.user.email}` : ''}${data.chatId ? ' · Nova-AI project ready' : ''}. Har story ka apna ChatGPT chat banta hai — restart ke baad wahin se resume.`
        : 'ChatGPT Go account se images — Nova ke apne Chrome profile me ek baar sign-in karein. Uske baad har story apne alag ChatGPT chat me images banati hai.';
    }
    // ChatGPT connected hai to images usi account se banein — default provider bhi wahi.
    // Arena.ai connected hai to wahi priority (free hai) — user ne khud chuna ho to chhed mat.
    if (connected && !settings.imageProviderManual
      && settings.imageProvider !== 'chatgpt' && settings.imageProvider !== 'arena'
      && !arenaState?.loggedIn) {
      settings.imageProvider = 'chatgpt';
      saveSettings();
      if (els.imageProviderSelect) els.imageProviderSelect.value = 'chatgpt';
    }
    return data;
  } catch {
    return null;
  }
}

async function chatGptLogin() {
  const button = els.studioChatGptLoginBtn || els.studioChatGptBtn || els.chatGptLoginBtn;
  if (button) button.disabled = true;
  const original = button?.textContent;
  try {
    const status = await loadChatGptStatus();
    if (status?.configured) {
      const response = await fetch('/api/chatgpt-sync', { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'ChatGPT sync nahi hua');
      await loadChatGptStatus();
      toast('ChatGPT connected — har story apne chat me images banayegi');
      return;
    }
    const response = await fetch('/api/chatgpt-login', { method: 'POST' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'ChatGPT login tab nahi khul paaya');
    toast('Chrome me ChatGPT login karein — Nova wait kar raha hai…');
    for (let attempt = 0; attempt < 45; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      const sync = await fetch('/api/chatgpt-sync', { method: 'POST' })
        .then((res) => res.json().catch(() => ({})))
        .catch(() => ({}));
      if (sync.configured) {
        await loadChatGptStatus();
        toast('ChatGPT login ho gaya — images isi account se bante hain');
        return;
      }
    }
    toast('Login complete karke button dobara dabao');
  } catch (error) {
    toast(error?.message || 'ChatGPT login nahi hua');
  } finally {
    if (button) {
      button.disabled = false;
      if (original && button === els.studioChatGptLoginBtn) button.textContent = original;
    }
  }
}

// Arena.ai — free image + video arena. Login ek baar, phir daily free credits.
const arenaState = { loggedIn: false, email: '', name: '', checkedAt: 0, stale: true };

async function loadArenaStatus(refresh = false) {
  try {
    const response = await fetch(`/api/arena-status${refresh ? '?refresh=1' : ''}`);
    const data = await response.json().catch(() => ({}));
    arenaState.loggedIn = Boolean(data.loggedIn || data.configured);
    arenaState.email = data.email || '';
    arenaState.name = data.name || '';
    arenaState.checkedAt = Number(data.checkedAt || 0);
    arenaState.stale = Boolean(data.stale);
    const connected = arenaState.loggedIn;
    const labelText = connected
      ? `Arena.ai: ${arenaState.email || arenaState.name || 'connected'}`
      : 'Login with Arena.ai';
    for (const button of [els.studioArenaLoginBtn, els.studioArenaLoginBtnVideo]) {
      button?.classList.toggle('on', connected);
    }
    if (els.studioArenaLabel) els.studioArenaLabel.textContent = labelText;
    if (els.studioArenaLabelVideo) els.studioArenaLabelVideo.textContent = labelText;
    if (els.studioArenaNote) {
      els.studioArenaNote.textContent = connected
        ? 'Arena.ai connected — har video ka apna chat, images ek ke baad ek. Restart ke baad wahin se resume.'
        : 'Arena.ai free hai — login ke baad image + video arena bina GPT ke chalega (daily free credits).';
    }
    if (els.studioArenaNoteVideo) {
      els.studioArenaNoteVideo.textContent = connected
        ? 'Arena.ai connected — video arena se free clip banegi (roz ~2 clips, generation slow).'
        : 'Arena.ai video arena free hai — roz ~2 clips, generation slow (10 min tak).';
    }
    // Arena connected hai aur user ne manually provider nahi chuna → default Arena.ai.
    if (connected && !settings.imageProviderManual && settings.imageProvider !== 'arena') {
      settings.imageProvider = 'arena';
      saveSettings();
      if (els.imageProviderSelect) els.imageProviderSelect.value = 'arena';
      if (els.studioImageProvider?.value === '') {
        els.studioImageProvider.value = '';
      }
    }
    return data;
  } catch {
    return null;
  }
}

async function arenaLogin() {
  const button = els.studioArenaLoginBtnVideo?.offsetParent ? els.studioArenaLoginBtnVideo : els.studioArenaLoginBtn;
  if (button) button.disabled = true;
  try {
    const response = await fetch('/api/arena-login', { method: 'POST' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Arena.ai login nahi hua');
    toast('Chrome me Arena.ai sign-in karein — Nova wait kar raha hai…');
    for (let attempt = 0; attempt < 45; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      const status = await loadArenaStatus(true);
      if (status?.loggedIn || status?.configured) {
        toast('Arena.ai connected — ab images + clips bina GPT ke ban sakte hain');
        return;
      }
    }
    toast('Login complete karke button dobara dabao');
  } catch (error) {
    toast(error?.message || 'Arena.ai login nahi hua');
  } finally {
    if (button) button.disabled = false;
  }
}

// CAPTCHA / manual check ke liye Arena Chrome window aage lao.
async function arenaOpenWindow() {
  try {
    const response = await fetch('/api/arena-open', { method: 'POST' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Arena window nahi khul paaya');
    toast('Arena Chrome window aage la diya — wahan check complete karke wapas aao');
  } catch (error) {
    toast(error?.message || 'Arena window nahi khul paaya');
  }
}

// Studio pane me provider select — blank ho to chune hue model ka provider ya global setting use karo.
function studioImageProvider() {
  const picked = String(
    els.studioScriptImageProvider?.value
    || els.studioImportImageProvider?.value
    || els.studioVizImageProvider?.value
    || els.studioImageProvider?.value
    || '',
  ).trim();
  if (picked) return picked;
  const modelId = String(
    els.studioScriptImageModel?.value
    || els.studioImportImageModel?.value
    || els.studioVizImageModel?.value
    || els.studioImageModel?.value
    || settings.mediaModels.image
    || '',
  ).trim();
  const entry = mediaModelEntry('image', modelId);
  const inferred = String(entry?.provider || '').trim();
  if (inferred && inferred !== 'auto') return inferred;
  return settings.imageProvider || DEFAULT_SETTINGS.imageProvider;
}

function studioVideoProvider() {
  const picked = String(els.studioVideoProvider?.value || '').trim();
  if (picked) return picked;
  const global = String(settings.videoProvider || '').trim();
  if (global && global !== 'auto') return global;
  // Arena connected hai to free Arena video, warna LTX.
  return arenaState.loggedIn ? 'arena' : 'ltx';
}

// Text to image: scene text se images banao — har image banate hi timeline me aa jayegi.
async function generateStudioImages() {
  if (studioState.editingClip) {
    return regenerateSelectedStudioClip();
  }
  const text = String(els.studioImageText?.value || '').trim()
    || String(els.studioTtsText?.value || '').trim()
    || String(els.studioPrompt?.value || '').trim();
  if (text.length < 8) {
    toast('Scene text likho ya story audio wala text use karo');
    els.studioImageText?.focus();
    return;
  }
  const countValue = String(els.studioImageCount?.value || 'auto');
  const count = countValue === 'auto' ? 0 : Number(countValue) || 0;
  const provider = studioImageProvider();
  if (provider === 'arena') {
    const arena = await loadArenaStatus();
    if (!arena?.loggedIn) {
      toast('Pehle Arena.ai login karein — button dabao, Chrome me sign-in karo');
      els.studioArenaLoginBtn?.focus();
      return;
    }
  }
  if (els.studioImageBtn) {
    els.studioImageBtn.disabled = true;
    els.studioImageBtn.textContent = 'Creating…';
  }
  if (els.studioImageState) els.studioImageState.textContent = 'Creating…';
  if (els.studioImageProgress) {
    els.studioImageProgress.hidden = false;
    const bar = els.studioImageProgressBar;
    if (bar) bar.style.width = '4%';
    if (els.studioImageProgressText) els.studioImageProgressText.textContent = '0 images ready';
  }
  if (els.studioImageNote) els.studioImageNote.textContent = 'Images ban rahi hain — ek ek karke timeline me aa jayengi…';
  try {
    const { mainAudio } = studioAudioSelection();
    const response = await fetch('/api/video-studio/text-to-image', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({
        text,
        count,
        audioPath: mainAudio?.path || null,
        storyAudioPath: studioState.storyAudio?.path || null,
        ratio: els.studioRatio?.value || '16:9',
        style: /cartoon|anime|comic/.test(els.studioCategory?.value || '') ? 'cartoon' : 'cinematic',
        mood: els.studioMood?.value || 'auto',
        songGenre: studioState.songGenre || els.studioSongGenre?.value || 'auto',
        regionFeel: studioState.regionFeel || els.studioImageRegionFeel?.value || els.studioRegionFeel?.value || 'auto',
        imageProvider: provider,
        imageModel: settings.mediaModels.image,
        voice: els.studioVoice?.value || 'auto',
        chatId: activeChat()?.id,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.jobId) throw new Error(data.error || 'Images shuru nahi hui');
    studioState.jobId = data.jobId;
    if (els.studioRenderNote) els.studioRenderNote.textContent = 'Images ban rahi hain — ban jane par Create video dabayein.';
    await loadMediaJobs();
    renderStudioDashboard();
    toast('Images ban rahe hain — timeline me ek ek karke aayenge');
  } catch (error) {
    if (els.studioImageState) els.studioImageState.textContent = 'Failed';
    if (els.studioImageNote) els.studioImageNote.textContent = error?.message || 'Images nahi bani — dobara try karein.';
    toast(error?.message || 'Images nahi bani');
  } finally {
    if (els.studioImageBtn) {
      els.studioImageBtn.disabled = false;
      els.studioImageBtn.textContent = 'Generate images';
    }
  }
}

function clearStudioEditingClip() {
  studioState.editingClip = null;
  if (els.studioScenePromptBar) els.studioScenePromptBar.hidden = true;
  if (els.studioRegenSceneBtn) els.studioRegenSceneBtn.hidden = true;
  if (els.studioBatchGenerateRow) els.studioBatchGenerateRow.hidden = false;
}

function selectStudioClipForPromptEdit(job, track, clip) {
  if (!job || !clip) return;
  if (clip.kind !== 'image' && clip.kind !== 'video') return;
  const hasScene = clip.sceneIndex !== null && clip.sceneIndex !== undefined && Number.isInteger(Number(clip.sceneIndex));
  const scene = hasScene ? job.scenes?.[Number(clip.sceneIndex)] : null;
  const promptText = clip.prompt
    || scene?.imagePrompt
    || (hasScene ? job.imagePrompts?.[Number(clip.sceneIndex)] : '')
    || scene?.caption
    || clip.label
    || '';
  studioState.editingClip = {
    jobId: job.id,
    sceneIndex: hasScene ? Number(clip.sceneIndex) : null,
    trackId: track?.id || null,
    clipId: clip.id || null,
    kind: clip.kind,
    label: clip.label || '',
    prompt: promptText,
  };
  if (els.studioImageText) els.studioImageText.value = promptText;
  if (els.studioBatchGenerateRow) els.studioBatchGenerateRow.hidden = true;
  if (els.studioScenePromptBar) els.studioScenePromptBar.hidden = false;
  if (els.studioScenePromptLabel) {
    els.studioScenePromptLabel.textContent = hasScene
      ? `Editing Scene #${Number(clip.sceneIndex) + 1}`
      : `Editing ${clip.label || 'Clip'}`;
  }
  if (els.studioRegenMode) {
    els.studioRegenMode.value = clip.kind === 'video' ? 'video' : 'image';
  }
  if (els.studioRegenSceneBtn) {
    els.studioRegenSceneBtn.hidden = false;
    els.studioRegenSceneBtn.textContent = hasScene
      ? `🔁 Regenerate Scene #${Number(clip.sceneIndex) + 1} (in place)`
      : '🔁 Regenerate Selected Clip (in place)';
  }
  if (els.studioImageNote) {
    const qaInfo = scene?.qa || clip?.qa;
    els.studioImageNote.textContent = qaInfo?.summary
      ? `QA: ${qaInfo.summary} — apni marzi ka prompt likh kar dubara generate kar sakte ho.`
      : 'Upar scene ka prompt hai — wahi ya apni marzi ka naya prompt likh kar Regenerate dabayein.';
  }
  selectStudioPane('images');
}

async function regenerateSelectedStudioClip(overrideTarget = null, overridePrompt = null, overrideMode = null) {
  const target = overrideTarget || studioState.editingClip;
  const job = mediaJobs.find((item) => item.id === (target?.jobId || studioState.jobId)) || currentStudioJob();
  if (!job || !target) {
    toast('Pehle timeline par kisi image ya AI video clip par click karein');
    return null;
  }
  const prompt = String(overridePrompt ?? els.studioImageText?.value ?? target.prompt ?? '').trim();
  const mode = String(overrideMode || els.studioRegenMode?.value || (target.kind === 'video' ? 'video' : 'image')).toLowerCase();
  if (!prompt || prompt.length < 3) {
    toast('Scene ke liye prompt likho');
    els.studioImageText?.focus();
    return null;
  }
  pushStudioTimelineSnapshot(job);
  if (els.studioImageText && overridePrompt !== null) {
    els.studioImageText.value = prompt;
  }
  if (els.studioRegenSceneBtn) {
    els.studioRegenSceneBtn.disabled = true;
    els.studioRegenSceneBtn.textContent = 'Checking QA & Regenerating…';
  }
  if (els.studioImageState) els.studioImageState.textContent = 'QA Checking…';
  try {
    const response = await fetch('/api/video-studio/regenerate-scene', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({
        jobId: job.id,
        sceneIndex: target.sceneIndex,
        trackId: target.trackId,
        clipId: target.clipId,
        prompt,
        mode,
        songGenre: studioState.songGenre || job.songGenre || 'auto',
        regionFeel: studioState.regionFeel || job.regionFeel || 'auto',
        imageProvider: studioImageProvider(),
        imageModel: settings.mediaModels.image,
        videoProvider: studioVideoProvider(),
        videoModel: settings.mediaModels.video,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.error || 'Regenerate fail hua');
    target.prompt = prompt;
    target.kind = mode;
    await loadMediaJobs();
    renderStudioDashboard();
    syncStudioPreviewFrame(studioPlayheadTime());
    if (els.studioImageState) els.studioImageState.textContent = 'Verified ✓';
    const qaNote = data.qa?.summary || 'Safety & anatomy verified';
    if (els.studioImageNote) els.studioImageNote.textContent = `✓ Updated in timeline (${qaNote}). Pasand na aaye to dubara Regenerate dabayein.`;
    toast(`✓ Regenerated & verified in timeline!`);
    return data;
  } catch (err) {
    if (els.studioImageState) els.studioImageState.textContent = 'Blocked / Error';
    if (els.studioImageNote) els.studioImageNote.textContent = err?.message || 'Regenerate nahi hua';
    toast(err?.message || 'Regenerate fail');
    return null;
  } finally {
    if (els.studioRegenSceneBtn) {
      els.studioRegenSceneBtn.disabled = false;
      const hasScene = target.sceneIndex !== null && target.sceneIndex !== undefined;
      els.studioRegenSceneBtn.textContent = hasScene
        ? `🔁 Regenerate Scene #${Number(target.sceneIndex) + 1} (in place)`
        : '🔁 Regenerate Selected Clip (in place)';
    }
  }
}

function openStudioSceneRegenerateModal(job, track, clip) {
  selectStudioClipForPromptEdit(job, track, clip);
  const existingModal = document.getElementById('studioSceneRegenModal');
  if (existingModal) existingModal.remove();

  const hasScene = clip.sceneIndex !== null && clip.sceneIndex !== undefined && Number.isInteger(Number(clip.sceneIndex));
  const scene = hasScene ? job.scenes?.[Number(clip.sceneIndex)] : null;
  const mediaPath = scene ? (scene.video || scene.image) : clip.path;
  const mediaKind = scene ? (scene.video ? 'video' : 'image') : (clip.kind || 'image');
  const promptText = clip.prompt || scene?.imagePrompt || (hasScene ? job.imagePrompts?.[Number(clip.sceneIndex)] : '') || scene?.caption || clip.label || '';
  const qaInfo = scene?.qa || clip?.qa;

  const modal = document.createElement('div');
  modal.id = 'studioSceneRegenModal';
  modal.className = 'studio-picker-modal';
  modal.innerHTML = `
    <div class="studio-picker-card">
      <div class="studio-picker-head">
        <strong>🔁 ${hasScene ? `Scene #${Number(clip.sceneIndex) + 1}` : escapeHtml(clip.label || 'Clip')} Regenerate Karein</strong>
        <button type="button" class="studio-picker-close">&times;</button>
      </div>
      ${mediaPath ? (mediaKind === 'video'
        ? `<video class="studio-regen-modal-preview" src="/api/file?path=${encodeURIComponent(mediaPath)}" controls muted playsinline></video>`
        : `<img class="studio-regen-modal-preview" src="/api/file?path=${encodeURIComponent(mediaPath)}" alt="Current clip preview" />`) : ''}
      ${qaInfo ? `<span class="studio-qa-badge">✓ QA Verified · ${escapeHtml(qaInfo.summary || 'Family-safe & clean anatomy')}</span>` : ''}
      <label class="mini-field">
        <div class="studio-prompt-head-actions" style="justify-content:space-between;margin-bottom:4px;">
          <span>Prompt (wahi rakhein ya apni marzi ka naya likhein)</span>
          <button type="button" class="mini-tool mini-tool--accent" id="regenModalGenPromptBtn">✨ 1-Click Prompt</button>
        </div>
        <textarea id="regenModalPromptInput" class="studio-textarea" rows="3"></textarea>
      </label>
      <div class="tts-controls">
        <label class="mini-field"><span>Type</span><select id="regenModalModeSelect">
          <option value="image" ${mediaKind === 'image' ? 'selected' : ''}>AI Image (QA Checked)</option>
          <option value="video" ${mediaKind === 'video' ? 'selected' : ''}>AI Video Clip (QA Checked)</option>
        </select></label>
        <button type="button" class="studio-regen-btn" id="regenModalSubmitBtn" style="margin-top:0;">🔁 Regenerate Now</button>
      </div>
    </div>
  `;
  document.body.append(modal);

  const promptBox = modal.querySelector('#regenModalPromptInput');
  promptBox.value = promptText;
  const genPromptBtn = modal.querySelector('#regenModalGenPromptBtn');
  genPromptBtn?.addEventListener('click', () => generateStudioScenePrompt(promptBox, genPromptBtn));
  const modeBox = modal.querySelector('#regenModalModeSelect');
  const submitBtn = modal.querySelector('#regenModalSubmitBtn');
  modal.querySelector('.studio-picker-close').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

  submitBtn.addEventListener('click', async () => {
    const newPrompt = promptBox.value.trim();
    const newMode = modeBox.value;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Checking QA & Regenerating…';
    const res = await regenerateSelectedStudioClip(studioState.editingClip, newPrompt, newMode);
    submitBtn.disabled = false;
    submitBtn.textContent = '🔁 Regenerate Now';
    if (res?.ok && res.path) {
      const updatedJob = mediaJobs.find((item) => item.id === job.id) || job;
      openStudioSceneRegenerateModal(updatedJob, track, { ...clip, path: res.path, kind: newMode, prompt: newPrompt });
    }
  });
}

async function generateStudioScenePrompt(targetInput = els.studioImageText, triggerBtn = els.studioGenPromptBtn) {
  const inputEl = targetInput || els.studioImageText;
  const job = currentStudioJob();
  const prevText = triggerBtn?.textContent || '';
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = '✨ Thinking…';
  }
  if (inputEl === els.studioImageText && els.studioImageState) {
    els.studioImageState.textContent = 'Generating prompt…';
  }
  try {
    const response = await fetch('/api/video-studio/generate-prompt', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({
        jobId: job?.id || null,
        seed: Math.floor(Math.random() * 10000),
        currentPrompt: inputEl?.value?.trim() || '',
        caption: studioState.editingClip?.label || els.studioPrompt?.value?.trim() || '',
        regionFeel: studioState.regionFeel || job?.regionFeel || 'auto',
        songGenre: studioState.songGenre || job?.songGenre || 'auto',
        mood: els.studioMood?.value || job?.mood || 'auto',
        style: /cartoon|anime|comic/.test(els.studioCategory?.value || '') ? 'cartoon' : 'cinematic',
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.prompt) throw new Error(data.error || 'Prompt generate nahi hua');
    if (inputEl) {
      inputEl.value = data.prompt;
      inputEl.focus();
    }
    if (inputEl === els.studioImageText && els.studioImageState) {
      els.studioImageState.textContent = 'Prompt Ready';
    }
    toast('✨ Naya AI scene prompt ready!');
    return data.prompt;
  } catch (err) {
    if (inputEl === els.studioImageText && els.studioImageState) {
      els.studioImageState.textContent = 'Error';
    }
    toast(err?.message || 'Prompt generate nahi hua');
    return '';
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = prevText || '✨ 1-Click Prompt';
    }
  }
}

function renderStudioProjectSelect(jobs = [], activeJob = null) {
  const select = els.studioProjectSelect;
  if (!select) return;
  const list = Array.isArray(jobs) ? jobs : [];
  select.replaceChildren();
  if (!list.length) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No saved project';
    select.append(opt);
    select.disabled = true;
    return;
  }
  select.disabled = false;
  list.forEach((item, index) => {
    const opt = document.createElement('option');
    opt.value = item.id;
    const count = (item.scenes || []).length || Number(item.sceneCount) || 0;
    const rawName = String(item.audioName || item.prompt || `Project ${index + 1}`)
      .replace(/^Create a cinematic music video from the uploaded audio track:\s*/i, '')
      .replace(/\.[^.]+$/, '')
      .trim();
    const title = rawName.length > 24 ? `${rawName.slice(0, 22)}…` : rawName;
    opt.textContent = `${title || 'Project'} (${count}s/${Math.round(Number(item.durationSeconds) || 0)}sec)`;
    select.append(opt);
  });
  if (activeJob?.id) select.value = activeJob.id;
}

function exportStudioProjectFile() {
  const job = currentStudioJob();
  if (!job?.id) {
    toast('Save karne ke liye pehle ek timeline project kholo');
    return;
  }
  const format = String(els.studioProjectExportFormat?.value || 'nova').toLowerCase();
  const url = `/api/video-studio/project/export?jobId=${encodeURIComponent(job.id)}&format=${encodeURIComponent(format)}`;
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  document.body.append(a);
  a.click();
  a.remove();
  toast(`Project ${format.toUpperCase()} download shuru!`);
}

async function openStudioProjectFile(file) {
  if (!file) return;
  try {
    const content = await file.text();
    const response = await fetch('/api/video-studio/project/import', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ filename: file.name, content }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.job?.id) throw new Error(data.error || 'Project import nahi hua');
    studioState.jobId = data.job.id;
    clearStudioEditingClip();
    await loadMediaJobs();
    renderStudioDashboard();
    syncStudioPreviewFrame(0);
    toast(`✓ Project "${file.name}" timeline par open ho gaya!`);
  } catch (err) {
    toast(err?.message || 'Project file open nahi ho paayi');
  }
}

// User ke text se video duration detect: "15 मिनट", "10 minutes", "90 seconds" → seconds (15..1200).
function detectRequestedDuration(text) {
  const raw = String(text || '');
  if (!raw.trim()) return 0;
  let total = 0;
  const minutes = raw.match(/(\d+(?:\.\d+)?)\s*(?:मिनट|मिनटों|मिंट|minute|minutes|minet|minets|minit|minits|mint|mints|minuts|min\b|mins\b)/gi);
  const seconds = raw.match(/(\d+(?:\.\d+)?)\s*(?:सेकंड|सेकेंड|second|seconds|sec\b|secs\b)/gi);
  if (minutes) {
    let maxMin = 0;
    for (const m of minutes) {
      const n = Number((/[\d.]+/.exec(m) || [])[0] || 0);
      if (n > maxMin) maxMin = n;
    }
    total += maxMin * 60;
  }
  if (seconds) {
    let maxSec = 0;
    for (const s of seconds) {
      const n = Number((/[\d.]+/.exec(s) || [])[0] || 0);
      if (n > maxSec) maxSec = n;
    }
    total += maxSec;
  }
  if (total > 0) return Math.min(1200, Math.max(15, Math.round(total)));
  // Agar user ne poori 7-10 min ki likhi hui story paste ki hai (100+ words) aur duration nahi likha:
  const words = raw.trim().split(/\s+/).filter(Boolean).length;
  if (words >= 100) {
    const hindi = /[\u0900-\u097F]/.test(raw);
    return Math.min(1200, Math.max(60, Math.round(words / (hindi ? 2.2 : 2.5))));
  }
  return 0;
}

// Studio me uploaded audio ka role-wise selection (voice / bgm / fallback).
function studioAudioSelection() {
  const audioAssets = studioState.assets.filter((asset) => asset.kind === 'audio');
  const voiceAsset = audioAssets.find((asset) => asset.role === 'voice') || null;
  const bgmAsset = audioAssets.find((asset) => asset.role === 'bgm') || null;
  // Voice wali MP3 priority — warna pehli audio (sirf MP3 upload bhi yahi chalega).
  const mainAudio = voiceAsset || audioAssets.find((asset) => asset !== bgmAsset) || bgmAsset || null;
  const extraBgm = bgmAsset && bgmAsset !== mainAudio ? bgmAsset : null;
  return { audioAssets, voiceAsset, bgmAsset, mainAudio, extraBgm };
}

function studioPayload() {
  const storyText = String(els.studioTtsText?.value || '').trim();
  const prompt = els.studioPrompt.value.trim() || storyText;
  const { audioAssets, voiceAsset, bgmAsset, mainAudio, extraBgm } = studioAudioSelection();
  const hasSceneAssets = studioState.assets.some((asset) => asset.role === 'scene');
  const hasAudioAsset = Boolean(mainAudio || extraBgm);
  if (!prompt && !hasSceneAssets && !hasAudioAsset) {
    toast('Idea likho ya image/video/MP3 import karo — sirf MP3 se bhi video banega');
    return null;
  }
  const category = els.studioCategory.value || 'story';
  const voice = els.studioVoice.value || 'auto';
  const voiceText = (!voice || voice === 'auto') ? '' : voice;
  // Uploaded voice MP3 hi narration hai — upar se AI voice mix mat karo.
  const uploadedVoice = Boolean(voiceAsset);
  if (uploadedVoice) els.studioNarration.checked = false;
  const studioMode = ['images', 'ai', 'edit'].includes(String(els.studioVideoMode?.value || ''))
    ? String(els.studioVideoMode.value) : 'images';
  const aiProvider = String(els.studioVideoModeProvider?.value || studioVideoProvider() || 'ltx');
  const categoryType = /cartoon|anime|comic/.test(category) ? 'cartoon'
    : /comedy|meme|funny/.test(category) ? 'meme'
      : /music|song|gaana/.test(category) ? 'song' : 'story';
  // Sirf MP3 hai aur story text nahi — ise song video ki tarah handle karo (TTS nahi).
  const type = mainAudio && !storyText ? 'song' : categoryType;
  const fallbackPrompt = mainAudio
    ? `Create a cinematic music video from the uploaded audio track: ${mainAudio.name || 'MP3'}. One unique visual beat per audio section.`
    : `Create a professional ${category} video from the uploaded media with cinematic editing.`;
  return {
    prompt: prompt || fallbackPrompt,
    chatId: activeChat()?.id,
    studio: true,
    category,
    type,
    mood: els.studioMood?.value || 'auto',
    songGenre: studioState.songGenre || els.studioSongGenre?.value || 'auto',
    regionFeel: studioState.regionFeel || els.studioRegionFeel?.value || 'auto',
    style: /cartoon|anime|comic/.test(category) ? 'cartoon' : 'cinematic',
    // Studio prompt me "15 मिनट" likha hai to AI usi length ka video banaye.
    // MP3 upload ho to server ffprobe se uski asli length khud le lega.
    durationSeconds: detectRequestedDuration(storyText || prompt) || Number(els.studioDuration.value) || 60,
    ratio: els.studioRatio.value || '16:9',
    sourceAssets: studioState.assets.filter((asset) => asset.role === 'scene')
      .map((asset) => ({ path: asset.path, kind: asset.kind, name: asset.name, duration: asset.duration })),
    audioPath: mainAudio?.path || null,
    storyAudioPath: studioState.storyAudio?.path || null,
    storyText: storyText || null,
    bgmPath: extraBgm?.path || null,
    fx: [...studioState.fx],
    transitions: [...studioState.transitions],
    visualizers: [...studioState.visualizers],
    visualizerConfig: studioState.vizConfig ? { ...studioState.vizConfig } : undefined,
    audioFx: [...studioState.audioFx],
    motionFx: [...studioState.motionFx],
    textOverlays: [...studioState.textOverlays],
    templateId: studioState.templateId || els.studioScriptTemplate?.value || els.studioImportTemplate?.value || null,
    captionStyle: els.studioCaptionStyle?.value || studioState.captionStyle || 'hormozi_pop',
    brollMode: els.studioBrollLayout?.value || studioState.brollMode || 'cutaway',
    editFirst: els.studioEditFirst ? Boolean(els.studioEditFirst.checked) : true,
    renderNow: els.studioEditFirst ? !Boolean(els.studioEditFirst.checked) : false,
    bpm: Number(els.studioBpm.value) || 0,
    narration: uploadedVoice ? false : els.studioNarration.checked,
    voice: voiceText,
    // Image mode = uploaded images se poori video | AI Video = har scene ka real AI clip.
    useAiVideo: studioMode === 'ai',
    videoMode: studioMode,
    loopMode: String(els.studioVizLoopMode?.value || studioState.vizConfig?.loopMode || 'single'),
    videoProvider: studioMode === 'ai' ? aiProvider : studioVideoProvider(),
    imageProvider: studioImageProvider(),
    imageModel: settings.mediaModels.image,
    videoModel: studioMode === 'ai'
      ? resolveVideoModelForMode('ai', aiProvider)
      : settings.mediaModels.video,
  };
}

async function renderStudioVideo() {
  // Pehle se bani images + audio track hain to wahi render karo — jab tak user new prompt/audio na de.
  const existing = mediaJobs.find((item) => item.id === studioState.jobId);
  const { mainAudio, extraBgm } = studioAudioSelection();
  const sameAudio = !mainAudio?.path || !existing?.audioPath
    || existing.audioPath === mainAudio.path
    || String(existing.audioPath).endsWith(String(mainAudio.path));
  const reuse = existing && sameAudio
    && (existing.scenes || []).some((scene) => scene.image || scene.video)
    ? existing
    : null;
  // Reuse me bhi nayi imported audio/BGM aur updated FX/3D Text server tak bhejo.
  const payload = reuse
    ? {
      jobId: reuse.id,
      audioPath: mainAudio?.path || null,
      bgmPath: extraBgm?.path || null,
      fx: [...studioState.fx],
      transitions: [...studioState.transitions],
      visualizers: [...studioState.visualizers],
      visualizerConfig: studioState.vizConfig ? { ...studioState.vizConfig } : undefined,
      audioFx: [...studioState.audioFx],
      motionFx: [...studioState.motionFx],
      textOverlays: [...studioState.textOverlays],
      templateId: studioState.templateId || els.studioScriptTemplate?.value || els.studioImportTemplate?.value || null,
      captionStyle: els.studioCaptionStyle?.value || studioState.captionStyle || 'hormozi_pop',
      brollMode: els.studioBrollLayout?.value || studioState.brollMode || 'cutaway',
      imageProvider: studioImageProvider(),
      imageModel: settings.mediaModels.image,
    }
    : studioPayload();
  if (!payload) return;
  const mp3Video = payload.type === 'song' && Boolean(payload.audioPath) && !payload.storyText;
  els.studioRender.disabled = true;
  els.studioRender.textContent = payload.editFirst ? 'Preparing Timeline…' : 'Creating… autosave on';
  els.studioRenderNote.textContent = payload.editFirst
    ? 'Timeline, scenes, Template, B-Roll aur Pro Captions prepare ho rahe hain — Done bolne/dabane par final MP4 render hoga.'
    : mp3Video
      ? 'MP3 ki real length ke hisaab se visuals, beats aur final video ban rahe hain — uploaded track hi audio hoga.'
      : 'Story, beats, voice, images, FX, visualizers aur render — sab chal rahe hain.';
  try {
    const response = await fetch('/api/video-studio/render', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.id) throw new Error(data.error || 'Studio job shuru nahi hua');
    studioState.jobId = data.id;
    applyJobUpdate(data);
    renderStudioDashboard();
    toast(reuse
      ? 'Saved images + audio se final video render ho raha hai'
      : payload.editFirst
        ? 'Timeline prepare ho rahi hai — ready hone par Done dabayein!'
        : mp3Video
          ? 'MP3 se video ban raha hai — sidebar me progress dekhein'
          : 'Pro video ban raha hai — sidebar me progress dekhein');
  } catch (err) {
    els.studioRenderNote.textContent = err.message || 'Render start failed';
    toast(err.message || 'Render start failed');
  } finally {
    els.studioRender.disabled = false;
    els.studioRender.textContent = els.studioEditFirst?.checked ? 'Prepare Timeline →' : 'Create video →';
  }
}

function studioDoneScenes(job) {
  const statuses = new Set(['done', 'ready', 'clip-ready', 'image-ready']);
  return (job?.scenes || []).filter((scene) => statuses.has(scene.status)).length;
}

function studioStageLabel(stage, status) {
  const labels = {
    story: 'Story ready',
    assets: 'Building scenes',
    voice: 'Voice generation',
    render: 'Final FFmpeg render',
    done: 'Ready',
  };
  if (status === 'error') return 'Paused · error';
  if (status === 'cancelled') return 'Stopped · cancelled';
  if (status === 'awaiting-render') return 'Waiting for render';
  return labels[stage] || 'Queued';
}

// ChatGPT chat info — har story ka apna chat, kitni images bani, kaun si lines baki.
function renderStudioChatGptInfo(job) {
  const row = els.studioChatGptInfo;
  const text = els.studioChatGptInfoText || row?.querySelector('span');
  const button = els.studioChatGptOpenBtn;
  if (!row) return;
  const chatId = job?.chatGptChatId || '';
  const total = Number(job?.chatGptImagesTotal) || 0;
  const done = Number(job?.chatGptImagesDone) || 0;
  const pending = Array.isArray(job?.chatGptPendingBeats) ? job.chatGptPendingBeats : [];
  if (!chatId && !total) {
    row.hidden = true;
    if (button) button.hidden = true;
    return;
  }
  row.hidden = false;
  if (button) button.hidden = !chatId;
  if (text) {
    const title = job?.chatGptChatTitle || 'Story chat';
    const parts = [title];
    if (total) parts.push(`${done}/${total} images`);
    if (pending.length) parts.push(`baki: ${pending.join(', ')}`);
    text.textContent = parts.join(' · ');
  }
}

async function openStudioChatGptChat() {
  const job = mediaJobs.find((item) => item.id === studioState.jobId)
    || mediaJobs.find((item) => item.studio);
  const chatId = job?.chatGptChatId || '';
  if (!chatId) {
    toast('Is story ka ChatGPT chat abhi bana nahi — pehle images banayein');
    return;
  }
  try {
    const response = await fetch('/api/chatgpt-open-chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chatId }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'ChatGPT chat nahi khul paaya');
    toast('ChatGPT chat khol diya — images wahi se check karo');
  } catch (error) {
    toast(error?.message || 'ChatGPT chat nahi khul paaya');
  }
}

function openStudioSceneMediaPicker(job, sceneIndex, customClip = null) {
  const existingPicker = document.getElementById('studioSceneMediaPicker');
  if (existingPicker) existingPicker.remove();

  const modal = document.createElement('div');
  modal.id = 'studioSceneMediaPicker';
  modal.className = 'studio-picker-modal';

  const assets = (studioState.assets || []).filter((a) => a.kind === 'image' || a.kind === 'video');
  const titleLabel = Number.isInteger(sceneIndex) && sceneIndex >= 0
    ? `Scene ${sceneIndex + 1} ka Media Badlein`
    : `${customClip?.label || 'Clip'} ka Media Badlein`;

  modal.innerHTML = `
    <div class="studio-picker-card">
      <div class="studio-picker-head">
        <strong>${escapeHtml(titleLabel)}</strong>
        <button type="button" class="studio-picker-close">&times;</button>
      </div>
      <div class="studio-picker-upload">
        <label class="studio-picker-upload-btn">
          📁 Apne PC se New Image/Video File Upload Karein
          <input type="file" accept="image/*,video/*" hidden id="scenePickerFileInput" />
        </label>
      </div>
      <div class="studio-picker-assets">
        <span class="studio-picker-subhead">Ya Imported Files me se chunein (${assets.length}):</span>
        <div class="studio-picker-grid">
          ${assets.length ? '' : '<p class="studio-hint">Koi imported image/video nahi mili. Upar se upload karein.</p>'}
        </div>
      </div>
    </div>
  `;

  document.body.append(modal);

  const closeBtn = modal.querySelector('.studio-picker-close');
  closeBtn.addEventListener('click', () => modal.remove());
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });

  const applyReplacement = async (asset) => {
    await studioTrackAction(job.id, 'replace-scene-media', {
      sceneIndex: Number.isInteger(sceneIndex) && sceneIndex >= 0 ? sceneIndex : undefined,
      trackId: customClip?.trackId || undefined,
      clipId: customClip?.clipId || undefined,
      mediaUrl: asset.path,
      kind: asset.kind,
    });
    toast(Number.isInteger(sceneIndex) && sceneIndex >= 0 ? `Scene ${sceneIndex + 1} updated!` : 'Clip media updated!');
    modal.remove();
  };

  const fileInput = modal.querySelector('#scenePickerFileInput');
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    toast(`Uploading ${file.name}…`);
    try {
      const asset = await uploadStudioAsset(file, 'scene');
      renderStudioAssets();
      await applyReplacement(asset);
    } catch (err) {
      toast(err.message || 'Media replace failed');
    }
  });

  const grid = modal.querySelector('.studio-picker-grid');
  assets.forEach((asset) => {
    const item = document.createElement('div');
    item.className = 'studio-picker-item';
    const thumb = document.createElement(asset.kind === 'image' ? 'img' : 'video');
    thumb.src = `/api/file?path=${encodeURIComponent(asset.path)}`;
    if (asset.kind === 'video') thumb.muted = true;
    const name = document.createElement('span');
    name.textContent = asset.name || 'Asset';
    item.append(thumb, name);
    item.addEventListener('click', async () => {
      try {
        await applyReplacement(asset);
      } catch (err) {
        toast(err.message || 'Media replace failed');
      }
    });
    grid.append(item);
  });
}

function studioAudioEndSeconds(job) {
  if (!job) return 0;
  let maxEnd = Number(job.audioDurationSeconds) || 0;
  const tracks = Array.isArray(job.trackList) ? job.trackList : [];
  for (const t of tracks) {
    if (t?.type !== 'audio') continue;
    for (const c of t.clips || []) {
      const end = (Number(c?.start) || 0) + (Number(c?.duration) || 0);
      if (end > maxEnd) maxEnd = end;
    }
  }
  const liveAudioDur = Number(studioState.audio?.duration);
  if (Number.isFinite(liveAudioDur) && liveAudioDur > maxEnd) maxEnd = liveAudioDur;
  if (!maxEnd && (job.narrationPath || job.audioPath || job.bgmPath)) {
    maxEnd = Number(job.durationSeconds) || 0;
  }
  return Math.max(0, Math.round(maxEnd * 100) / 100);
}

function attachClipTrimHandlers(node, track, clip, job) {
  const leftHandle = document.createElement('div');
  leftHandle.className = 'clip-handle clip-handle-left';
  leftHandle.title = 'Drag to trim start';
  leftHandle.draggable = false;

  const rightHandle = document.createElement('div');
  rightHandle.className = 'clip-handle clip-handle-right';
  rightHandle.title = 'Drag to extend / match audio end';
  rightHandle.draggable = false;

  node.append(leftHandle, rightHandle);

  const durLabel = node.querySelector('.clip-dur');

  const setupHandle = (handle, isLeft) => {
    const canRestoreDrag = () => Boolean(
      (track.type === 'video' || track.type === 'image')
      && clip.sceneIndex !== null && clip.sceneIndex !== undefined && !track.locked
    );
    // Prevent native HTML5 clip drag from hijacking right/left edge resizing
    handle.addEventListener('pointerenter', () => {
      node.draggable = false;
    });
    handle.addEventListener('pointerleave', () => {
      if (!node.classList.contains('trimming')) node.draggable = canRestoreDrag();
    });
    handle.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      node.draggable = false;
    });
    handle.addEventListener('dragstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    handle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const wasDraggable = node.draggable;
      node.draggable = false;
      try { handle.setPointerCapture?.(e.pointerId); } catch {}
      handle.classList.add('active');
      node.classList.add('trimming');
      const startX = e.clientX;
      let lastClientX = e.clientX;
      const lane = node.closest('.multi-track-lane');
      const initialScrollLeft = lane ? lane.scrollLeft : 0;
      const initialStart = Number(clip.start) || 0;
      const initialDuration = Number(clip.duration) || 5;
      const initialEnd = initialStart + initialDuration;
      const pps = studioState.timelinePps || studioTimelinePixelsPerSecond(studioTimelineDuration());
      const audioEnd = track.type !== 'audio' ? studioAudioEndSeconds(job) : 0;
      const canvas = node.closest('.multi-track-canvas');

      let currentStart = initialStart;
      let currentDuration = initialDuration;
      let autoScrollRaf = 0;

      const recomputeFromPointer = () => {
        const scrollDelta = lane ? (lane.scrollLeft - initialScrollLeft) : 0;
        const deltaPx = (lastClientX - startX) + scrollDelta;
        const deltaSec = deltaPx / Math.max(0.4, pps);
        let snappedToAudio = false;
        if (isLeft) {
          const maxStart = Math.max(0, initialEnd - 0.3);
          const newStart = Math.max(0, Math.min(maxStart, initialStart + deltaSec));
          const newDur = Math.max(0.3, initialEnd - newStart);
          currentStart = Math.round(newStart * 100) / 100;
          currentDuration = Math.round(newDur * 100) / 100;
          node.style.left = `${Math.round(currentStart * pps)}px`;
          node.style.width = `${Math.max(26, Math.round(currentDuration * pps))}px`;
        } else {
          let newDur = Math.max(0.3, initialDuration + deltaSec);
          const targetEnd = initialStart + newDur;
          const snapTolSec = Math.max(2.0, 22 / Math.max(0.4, pps));
          // Magnetic snap to audio end when dragging near audio length (especially Single Image mode!)
          if (audioEnd > 1 && Math.abs(targetEnd - audioEnd) <= snapTolSec && audioEnd > initialStart + 0.3) {
            newDur = audioEnd - initialStart;
            snappedToAudio = true;
          }
          currentDuration = Math.round(newDur * 100) / 100;
          const reqPx = Math.round((initialStart + currentDuration) * pps);
          if (canvas && reqPx + 40 > (canvas.offsetWidth || 0)) {
            canvas.style.width = `${reqPx + 120}px`;
            if (els.studioTimelineScrollInner) els.studioTimelineScrollInner.style.width = `${reqPx + 120}px`;
          }
          node.style.width = `${Math.max(26, Math.round(currentDuration * pps))}px`;
        }
        if (durLabel) durLabel.textContent = snappedToAudio ? `${formatStudioClock(currentDuration)} ✓` : formatStudioClock(currentDuration);
        node.title = `${clip.label} · ${formatStudioClock(currentDuration)}`;
      };

      const stepAutoScroll = () => {
        autoScrollRaf = 0;
        if (!lane || !node.classList.contains('trimming')) return;
        const rect = lane.getBoundingClientRect();
        let step = 0;
        if (lastClientX > rect.right - 36) step = Math.min(28, Math.max(8, (lastClientX - (rect.right - 36)) * 0.6));
        else if (lastClientX < rect.left + 36) step = -Math.min(28, Math.max(8, ((rect.left + 36) - lastClientX) * 0.6));
        if (step !== 0) {
          lane.scrollLeft = Math.max(0, lane.scrollLeft + step);
          studioState.timelineScroll = lane.scrollLeft;
          syncStudioTimelineScroll(true);
          recomputeFromPointer();
          autoScrollRaf = requestAnimationFrame(stepAutoScroll);
        }
      };

      const onPointerMove = (moveEvt) => {
        lastClientX = moveEvt.clientX;
        recomputeFromPointer();
        if (lane && !autoScrollRaf) {
          const rect = lane.getBoundingClientRect();
          if (lastClientX > rect.right - 36 || lastClientX < rect.left + 36) {
            autoScrollRaf = requestAnimationFrame(stepAutoScroll);
          }
        }
      };

      const finishTrim = async () => {
        if (autoScrollRaf) cancelAnimationFrame(autoScrollRaf);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', finishTrim);
        window.removeEventListener('pointercancel', finishTrim);
        try { handle.releasePointerCapture?.(e.pointerId); } catch {}
        handle.classList.remove('active');
        node.classList.remove('trimming');
        node.draggable = wasDraggable || canRestoreDrag();

        if (currentStart === initialStart && currentDuration === initialDuration) return;
        clip.start = currentStart;
        clip.duration = currentDuration;
        await studioTrackAction(job.id, 'update-clip', {
          trackId: track.id,
          clipId: clip.id,
          sceneIndex: clip.sceneIndex,
          path: clip.path || undefined,
          label: clip.label || undefined,
          start: currentStart,
          duration: currentDuration,
        });
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', finishTrim);
      window.addEventListener('pointercancel', finishTrim);
    });
  };

  setupHandle(leftHandle, true);
  setupHandle(rightHandle, false);
}

function syncStudioEffectsFromJob(job) {
  if (!job?.id) return;
  studioState.syncedJobId = job.id;
  if (Array.isArray(job.fx) && job.fx.length) studioState.fx = new Set(job.fx);
  if (Array.isArray(job.transitions) && job.transitions.length) studioState.transitions = new Set(job.transitions);
  if (Array.isArray(job.motionFx) && job.motionFx.length) studioState.motionFx = new Set(job.motionFx);
  if (Array.isArray(job.audioFx)) studioState.audioFx = new Set(job.audioFx);
  const jobIsStory = ['story', 'cartoon', 'meme'].includes(String(job.type || '')) && !job.visualizerConfig?.enabled;
  if (Array.isArray(job.visualizers)) {
    studioState.visualizers = new Set(jobIsStory
      ? job.visualizers.filter((v) => !['bounce', 'shake', 'flicker', 'eqbars', 'wavelength'].includes(v))
      : job.visualizers);
  } else if (jobIsStory) {
    studioState.visualizers = new Set();
  }
  if (job.visualizerConfig && typeof job.visualizerConfig === 'object') {
    studioState.vizConfig = { ...studioState.vizConfig, ...job.visualizerConfig };
    if (els.studioVizEnable) els.studioVizEnable.checked = Boolean(studioState.vizConfig.enabled);
    if (els.studioVizKickMode) els.studioVizKickMode.value = studioState.vizConfig.kickMode || 'bounce_flicker';
    if (els.studioVizColor) els.studioVizColor.value = studioState.vizConfig.colorTheme || 'auto';
    if (els.studioVizLoopMode) els.studioVizLoopMode.value = studioState.vizConfig.loopMode || 'single';
    if (els.studioVizLoopSec) els.studioVizLoopSec.value = String(studioState.vizConfig.loopSec || 2);
    if (els.studioVizSensitivity) els.studioVizSensitivity.value = String(Math.round((studioState.vizConfig.sensitivity || 0.42) * 100));
    if (els.studioVizSensVal) els.studioVizSensVal.textContent = `${Math.round((studioState.vizConfig.sensitivity || 0.42) * 100)}%`;
  }
  studioState.textOverlays = Array.isArray(job.textOverlays) ? [...job.textOverlays] : [];
  if (job.templateId) {
    studioState.templateId = job.templateId;
    studioState.templateName = job.templateName || job.templateId;
  }
  if (job.captionStyle) studioState.captionStyle = job.captionStyle;
  studioState.captions = Array.isArray(job.captions) ? [...job.captions] : [];
  if (job.brollMode) studioState.brollMode = job.brollMode;
  renderStudioFxGrid();
  renderStudioTransitionsGrid();
  renderStudioMotionGrid();
  renderStudioVisualizerGrid();
  renderStudioTextStudio();
  renderStudioTemplatesPane();
  renderStudioCaptionsBrollPane();
  const catalog = studioState.catalog || studioFallbackCatalog();
  studioChips(els.studioAudioFx, catalog.audioFx || ['compress', 'echo', 'reverb', 'denoise', 'crusher', 'crystalizer'], studioState.audioFx, 'audioFx');
  if (els.studioAudioFxCount) els.studioAudioFxCount.textContent = `${studioState.audioFx.size} active`;
  syncStudioLiveEffectsPreview(studioPlayheadTime());
}

function renderStudioDashboard() {
  if (!els.studio || els.studio.hidden) return;
  const jobs = mediaJobs.filter((job) => job.studio || job.id === studioState.jobId);
  const job = jobs.find((item) => item.id === studioState.jobId) || jobs[0];
  if (!job) {
    renderStudioProjectSelect([], null);
    els.studioStage.textContent = 'Ready';
    els.studioStepText.textContent = 'Video banane ke liye idea likho ya files import karein.';
    els.studioProgress.style.width = '0%';
    els.studioCounts.textContent = '0 scenes · 0 done';
    if (els.studioTracks) els.studioTracks.replaceChildren();
    if (els.studioTimeline) els.studioTimeline.innerHTML = '<div class="studio-hint">Scene timeline yahan dikhogi.</div>';
    if (els.studioImageTimeline) els.studioImageTimeline.innerHTML = '<div class="studio-hint">Image beats yahan dikhenge.</div>';
    if (els.studioAudioTrack) els.studioAudioTrack.innerHTML = '<div class="audio-wave"><i></i></div><span class="audio-empty">Voice track story ke baad yahan aayega…</span>';
    studioState.audio = null;
    studioState.audioPath = '';
    studioState.audioBar = null;
    renderStudioRuler(60);
    updateStudioPlayhead();
    els.studioDone.innerHTML = '<span class="studio-hint">—</span>';
    els.studioRemaining.innerHTML = '<span class="studio-hint">—</span>';
    els.studioSave.textContent = 'Autosave on';
    els.studioResumeBtn.hidden = true;
    if (els.studioDoneRenderBtn) els.studioDoneRenderBtn.hidden = true;
    if (els.studioStopBtn) els.studioStopBtn.hidden = true;
    if (els.studioDeleteJobBtn) els.studioDeleteJobBtn.hidden = true;
    applyStudioSelection();
    return;
  }
  studioState.jobId = job.id;
  if (studioState.syncedJobId !== job.id) syncStudioEffectsFromJob(job);
  renderStudioProjectSelect(jobs, job);
  syncStudioUndoButtons();
  const scenes = job.scenes || [];
  const done = studioDoneScenes(job);
  const progress = Math.max(0, Math.min(100, Number(job.progress) || 0));
  els.studioStage.textContent = studioStageLabel(job.stage, job.status);
  const songBadge = job.songProfile
    ? `🎧 ${job.songProfile.language || 'Audio'} · ${job.songProfile.songType || 'song'} · ${job.songProfile.visualStyleLabel || 'music video'}`
    : '';
  els.studioStepText.textContent = job.status === 'cancelled'
    ? 'Aapne video cancel kar diya hai — assets bache hain. "Resume remaining" se wapas chala sakte ho, ya "Delete project" se hata sakte ho.'
    : [songBadge, (job.step || job.error || '')].filter(Boolean).join(' — ');
  // Timeline header sirf sleek progress bar dikhata hai — status tooltip me chala jaye.
  if (els.studioStepText?.parentElement) {
    els.studioStepText.parentElement.title = els.studioStepText.textContent || '';
  }
  els.studioProgress.style.width = `${progress}%`;
  if (els.studioProgressPct) els.studioProgressPct.textContent = `${Math.round(progress)}%`;
  els.studioCounts.textContent = `${scenes.length || job.sceneCount || 0} scenes · ${done} done · ${Math.round(progress)}%`;
  if (els.studioCountsDock) els.studioCountsDock.textContent = `${scenes.length || job.sceneCount || 0} scenes · ${done} done`;
  const remaining = Math.max(0, (scenes.length || job.sceneCount || 0) - done);
  const minutes = job.status === 'done' ? 0
    : Math.max(1, Math.ceil(remaining * 0.18 + (Number(job.durationSeconds) || 60) / 45));
  els.studioEta.textContent = job.status === 'done'
    ? 'Finished'
    : `Estimate ~${minutes} min remaining`;
  if (els.studioEtaDock) els.studioEtaDock.textContent = els.studioEta.textContent;
  els.studioSave.textContent = job.autosaveAt
    ? `Autosaved ${new Date(job.autosaveAt).toLocaleTimeString()}`
    : 'Autosave on';

  els.studioTimeline?.replaceChildren();
  if (els.studioTimeline && !scenes.length) {
    const hint = document.createElement('div');
    hint.className = 'studio-hint';
    hint.textContent = 'Scenes banate hi yahan live dikhenge.';
    els.studioTimeline.append(hint);
  }
  scenes.forEach((scene, index) => {
    const node = document.createElement('div');
    const isDone = ['done', 'ready', 'clip-ready', 'image-ready'].includes(scene.status);
    node.className = `studio-scene${isDone ? ' done' : ''}${job.status === 'rendering' && index === scenes.length - 1 ? ' active' : ''}`;
    node.dataset.track = 'video';
    node.dataset.index = String(index);
    const source = scene.image || scene.video;
    if (source) {
      const thumb = document.createElement(scene.image ? 'img' : 'video');
      thumb.src = `/api/file?path=${encodeURIComponent(source)}`;
      if (scene.video) { thumb.muted = true; thumb.preload = 'metadata'; }
      node.append(thumb);
    }
    const copy = document.createElement('div');
    copy.className = 'scene-copy';
    const title = document.createElement('b');
    title.textContent = `Scene ${index + 1}`;
    const caption = document.createElement('span');
    caption.textContent = scene.caption || scene.imagePrompt || '—';
    const state = document.createElement('em');
    state.textContent = isDone ? '✓ ready' : (scene.status || 'queued');
    copy.append(title, caption, state);
    node.append(copy);
    const beat = job.visualBeats?.[index];
    const duration = Number(job.durationSeconds) || 60;
    const seconds = beat?.end > beat?.start ? beat.end - beat.start : duration / Math.max(1, scenes.length);
    const start = Number.isFinite(Number(beat?.start)) ? Number(beat.start) : (duration / Math.max(1, scenes.length)) * index;
    node.dataset.start = String(start);
    const time = document.createElement('span');
    time.className = 'clip-time';
    time.textContent = `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
    node.append(time);

    node.draggable = true;
    node.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', String(index));
      e.dataTransfer.effectAllowed = 'move';
      node.classList.add('dragging-scene');
    });
    node.addEventListener('dragend', () => {
      node.classList.remove('dragging-scene');
      document.querySelectorAll('.studio-scene.drag-over').forEach((el) => el.classList.remove('drag-over'));
    });
    node.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      node.classList.add('drag-over');
    });
    node.addEventListener('dragleave', () => {
      node.classList.remove('drag-over');
    });
    node.addEventListener('drop', async (e) => {
      e.preventDefault();
      node.classList.remove('drag-over');
      const fromIndex = parseInt(e.dataTransfer.getData('text/plain'), 10);
      const toIndex = index;
      if (!isNaN(fromIndex) && fromIndex !== toIndex) {
        await studioTrackAction(job.id, 'reorder-scenes', { fromIndex, toIndex });
      }
    });

    const replaceBtn = document.createElement('button');
    replaceBtn.className = 'scene-replace-btn';
    replaceBtn.type = 'button';
    replaceBtn.title = 'Ek click me media badlo (upload ya imported file)';
    replaceBtn.innerHTML = '🔄 Replace';
    replaceBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openStudioSceneMediaPicker(job, index);
    });
    node.append(replaceBtn);

    els.studioTimeline?.append(node);
  });
  renderStudioImageTimeline(job, scenes);
  renderStudioAudioTrack(job);
  renderStudioTracks(job);
  renderStudioRuler(studioTimelineDuration());
  updateStudioPlayhead();
  applyStudioSelection();
  els.studioSceneCount.textContent = scenes.length ? `· ${done}/${scenes.length} ready` : '';
  if (els.studioImageProgress) {
    const total = Number(job.sceneCount) || scenes.length || 0;
    const readyImages = scenes.filter((scene) => scene.image || scene.video).length;
    if (total || readyImages) {
      els.studioImageProgress.hidden = false;
      const bar = els.studioImageProgressBar;
      const pct = total ? Math.min(100, Math.round((readyImages / total) * 100)) : 0;
      if (bar) bar.style.width = `${pct}%`;
      if (els.studioImageProgressText) {
        els.studioImageProgressText.textContent = job.status === 'done' || job.status === 'awaiting-render'
          ? `${readyImages} images ready`
          : `${readyImages}/${total || readyImages} images ready`;
      }
      if (els.studioImageState) {
        els.studioImageState.textContent = ['done', 'awaiting-render'].includes(job.status) ? 'Ready' : 'Creating…';
      }
    }
  }
  renderStudioChatGptInfo(job);

  const stageOrder = ['story', 'assets', 'voice', 'render'];
  const stageIndex = Math.max(0, stageOrder.indexOf(job.stage || 'story'));
  const doneStages = job.status === 'done' ? stageOrder : stageOrder.slice(0, stageIndex);
  const waitStages = job.status === 'done' ? [] : stageOrder.slice(stageIndex);
  renderStudioPills(els.studioDone, [
    ...doneStages.map((stage) => `${stage} ✓`),
    ...scenes.map((scene, index) => ({ scene, index }))
      .filter(({ scene }) => ['done', 'ready', 'clip-ready', 'image-ready'].includes(scene.status))
      .map(({ index }) => `S${index + 1}`),
  ], 'ok');
  renderStudioPills(els.studioRemaining, [
    ...waitStages,
    ...scenes.map((scene, index) => ({ scene, index }))
      .filter(({ scene }) => !['done', 'ready', 'clip-ready', 'image-ready'].includes(scene.status))
      .map(({ index }) => `S${index + 1}`),
  ], 'wait');

  const canResume = ['error', 'awaiting-render', 'cancelled'].includes(job.status)
    || (job.status !== 'done' && job.running === false);
  els.studioResumeBtn.hidden = !canResume;
  const readyForDoneRender = job.status === 'awaiting-render'
    || (job.status === 'assets' && scenes.some((s) => s.image || s.video) && !job.running);
  if (els.studioDoneRenderBtn) {
    els.studioDoneRenderBtn.hidden = !readyForDoneRender;
  }
  // User ke control: chalu video roke (Stop) ya project poori tarah delete kare.
  const jobActive = ['queued', 'story', 'assets', 'voice', 'rendering'].includes(job.status) && job.running !== false;
  if (els.studioStopBtn) {
    els.studioStopBtn.hidden = !jobActive;
    els.studioStopBtn.textContent = job.status === 'rendering' ? 'Stop render' : 'Stop';
    els.studioStopBtn.title = job.status === 'rendering'
      ? 'FFmpeg render abhi roko (bana hua video delete nahi hoga)'
      : 'Image/voice generation abhi roko — bane hue assets bache rahenge';
  }
  if (els.studioDeleteJobBtn) els.studioDeleteJobBtn.hidden = false;
  // Preview video — proxy 320p/480p par chalta hai taaki lag na ho (Render/Export me 720p/2K/4K milega).
  const previewJob = job.outputUrl ? job : null;
  const previewUrl = previewJob?.outputUrl || '';
  const proxiedFinalUrl = previewUrl ? studioPreviewProxyUrl(previewUrl) : '';
  if (previewUrl && (els.studioPreview.dataset.src !== previewUrl || els.studioPreview.dataset.proxySrc !== proxiedFinalUrl)) {
    els.studioPreview.src = proxiedFinalUrl;
    els.studioPreview.dataset.src = previewUrl;
    els.studioPreview.dataset.proxySrc = proxiedFinalUrl;
    els.studioPreview.dataset.job = previewJob.id;
    els.studioPreview.dataset.mode = 'final';
    els.studioPreview.muted = Boolean(studioState.playerMuted);
    els.studioPreviewEmpty.hidden = true;
  } else if (!previewUrl && els.studioPreview.dataset.mode === 'final') {
    els.studioPreview.removeAttribute('src');
    els.studioPreview.dataset.src = '';
    els.studioPreview.dataset.proxySrc = '';
    els.studioPreview.dataset.job = '';
    els.studioPreview.dataset.mode = '';
  }
  syncStudioPreviewFrame(studioPlayheadTime());
}

function renderStudioAudioTrack(job) {
  const track = els.studioAudioTrack;
  if (!track) return;
  const clipAudioPath = studioTrackList(job)
    .filter((t) => t.type === 'audio')
    .flatMap((t) => t.clips || [])
    .find((c) => c?.path)?.path || '';
  const srcPath = job.narrationPath || job.audioPath || job.ambientPath || job.bgmPath || clipAudioPath || '';
  if (studioState.audio && studioState.audioPath === srcPath) return;
  if (studioState.audio) {
    studioState.audio.pause();
    studioState.audio.removeAttribute('src');
    studioState.audio = null;
    studioState.audioPath = '';
    studioState.audioBar = null;
  }
  if (!srcPath) {
    const empty = document.createElement('span');
    empty.className = 'audio-empty';
    empty.textContent = 'Voice track story ke baad yahan aayega…';
    track.replaceChildren(empty);
    return;
  }
  const audio = document.createElement('audio');
  audio.className = 'studio-audio';
  audio.preload = 'metadata';
  audio.src = `/api/file?path=${encodeURIComponent(srcPath)}`;
  audio.muted = Boolean(studioState.layout?.muted?.audio);
  const wave = document.createElement('div');
  wave.className = 'audio-wave';
  const bar = document.createElement('i');
  wave.append(bar);
  const label = document.createElement('span');
  label.className = 'audio-label';
  label.textContent = job.narrationPath
    ? 'Narration'
    : (job.audioPath ? (job.audioName || 'Uploaded audio') : 'Ambient');
  track.replaceChildren(audio, wave, label);
  studioState.audio = audio;
  studioState.audioPath = srcPath;
  studioState.audioBar = bar;
  const duration = Number(job.audioDurationSeconds) || Number(job.durationSeconds) || 60;
  audio.addEventListener('timeupdate', () => {
    bar.style.width = `${Math.round((Number(audio.currentTime || 0) / duration) * 100)}%`;
    if (!els.studioPreview?.src) updateStudioPlayhead();
  });
  audio.addEventListener('play', () => {
    if (!studioState.playing) startStudioPlayback();
    else syncStudioPlayButton();
  });
  audio.addEventListener('pause', () => {
    if (studioState.playing && !els.studioPreview?.src) stopStudioPlayback();
    else syncStudioPlayButton();
  });
  syncStudioPlayButton();
}

function renderStudioImageTimeline(job, scenes) {
  if (!els.studioImageTimeline) return;
  els.studioImageTimeline.replaceChildren();
  const beats = scenes
    .map((scene, index) => ({ scene, index }))
    .filter(({ scene }) => Boolean(scene.image || scene.video));
  if (!beats.length) {
    const hint = document.createElement('div');
    hint.className = 'studio-hint';
    hint.textContent = 'Image beats yahan dikhenge.';
    els.studioImageTimeline.append(hint);
    return;
  }
  const duration = Number(job.durationSeconds) || 60;
  for (const { scene, index } of beats) {
    const beat = job.visualBeats?.[index];
    const start = Number.isFinite(Number(beat?.start)) ? Number(beat.start) : (duration / scenes.length) * index;
    const end = Number.isFinite(Number(beat?.end)) ? Number(beat.end) : start + duration / scenes.length;
    const node = document.createElement('div');
    node.className = 'studio-beat';
    node.dataset.track = 'image';
    node.dataset.index = String(index);
    node.dataset.start = String(start);
    const image = scene.image || scene.video;
    if (image) {
      const thumb = document.createElement(scene.image ? 'img' : 'video');
      thumb.src = `/api/file?path=${encodeURIComponent(image)}`;
      if (scene.video) { thumb.muted = true; thumb.preload = 'metadata'; }
      node.append(thumb);
    }
    const label = document.createElement('span');
    label.textContent = `${index + 1} · ${formatStudioClock(end - start)}`;
    node.append(label);
    els.studioImageTimeline.append(node);
  }
}

/* ---------------------- Multi-track timeline ------------------------------- */

const STUDIO_TRACK_TYPES = ['video', 'image', 'broll', 'caption', 'audio', 'fx', 'transition'];
const STUDIO_TRACK_PREFIX = { video: 'V', image: 'I', broll: 'BR', caption: 'CC', audio: 'A', fx: 'FX', transition: 'T' };
const STUDIO_TRACK_LABEL = { video: 'Video', image: 'Image', broll: 'B-Roll', caption: 'Captions', audio: 'Audio', fx: 'FX', transition: 'Transition' };

// Job se track list banao — default 5 tracks (video/image/audio/fx/transition) + user added.
function studioTrackList(job) {
  const list = Array.isArray(job?.trackList) ? job.trackList : [];
  const tracks = list
    .filter((track) => STUDIO_TRACK_TYPES.includes(track?.type))
    .map((track, index) => ({
      id: String(track.id || `tr_${track.type}_${index + 1}`),
      type: track.type,
      label: String(track.label || `${STUDIO_TRACK_PREFIX[track.type]}${index + 1}`),
      muted: Boolean(track.muted),
      locked: Boolean(track.locked),
      hidden: Boolean(track.hidden),
      clips: Array.isArray(track.clips) ? track.clips : [],
    }));
  for (const type of STUDIO_TRACK_TYPES) {
    if (tracks.some((track) => track.type === type)) continue;
    const count = tracks.filter((track) => track.type === type).length + 1;
    tracks.push({
      id: `tr_${type}_${count}`,
      type,
      label: `${STUDIO_TRACK_PREFIX[type]}${count} · ${STUDIO_TRACK_LABEL[type]}`,
      muted: false,
      locked: false,
      hidden: false,
      clips: [],
    });
  }
  return tracks;
}

// Track clips ko scene data se bharo (video/image/fx/transition + audio).
// Sirf har type ka PEHLA track scene-derived clips dikhata hai — extra tracks
// sirf user ke manually add kiye clips rakhte hain (CapCut jaisa overlay track).
function studioTrackClips(job, track, isPrimary = true) {
  const scenes = Array.isArray(job?.scenes) ? job.scenes : [];
  const duration = Math.max(1, Number(job?.durationSeconds) || 60);
  const perScene = duration / Math.max(1, scenes.length);
  const clips = [];
  if (isPrimary && (track.type === 'video' || track.type === 'image')) {
    scenes.forEach((scene, sceneIndex) => {
      const path = track.type === 'video' ? scene.video : scene.image;
      if (!path) return;
      const beat = job.visualBeats?.[sceneIndex];
      const start = Number.isFinite(Number(beat?.start)) ? Number(beat.start) : perScene * sceneIndex;
      const end = Number(beat?.end);
      clips.push({
        id: `${track.type}_${sceneIndex}`,
        kind: track.type,
        label: scene.caption || `${track.type === 'video' ? 'Scene' : 'Image'} ${sceneIndex + 1}`,
        prompt: scene.imagePrompt || job.imagePrompts?.[sceneIndex] || scene.caption || '',
        qa: scene.qa || null,
        path,
        start,
        duration: end > start ? end - start : perScene,
        sceneIndex,
      });
    });
  } else if (isPrimary && track.type === 'fx') {
    const globalFx = Array.isArray(job?.fx) ? job.fx : [];
    scenes.forEach((scene, sceneIndex) => {
      const sceneFx = Array.isArray(scene?.fx) ? scene.fx : [];
      const merged = [...new Set([...sceneFx, ...globalFx])];
      const disabledCount = Array.isArray(scene?.fxDisabled) ? scene.fxDisabled.length : 0;
      if (!merged.length && !disabledCount) return;
      const beat = job.visualBeats?.[sceneIndex];
      const start = Number.isFinite(Number(beat?.start)) ? Number(beat.start) : perScene * sceneIndex;
      const end = Number(beat?.end);
      clips.push({
        id: `fx_${sceneIndex}`,
        kind: 'fx',
        label: merged.length ? merged.join(' + ') : `(${disabledCount} OFF)`,
        path: null,
        start,
        duration: end > start ? end - start : perScene,
        sceneIndex,
      });
    });
  } else if (isPrimary && track.type === 'transition') {
    const transitions = Array.isArray(job?.transitions) && job.transitions.length ? job.transitions : ['fade'];
    if (scenes.length > 1) {
      scenes.forEach((scene, sceneIndex) => {
        if (sceneIndex >= scenes.length - 1) return;
        const nextScene = scenes[sceneIndex + 1] || {};
        const beat = job.visualBeats?.[sceneIndex];
        const start = Number.isFinite(Number(beat?.start)) ? Number(beat.start) : perScene * sceneIndex;
        const end = Number(beat?.end);
        const clipDuration = end > start ? end - start : perScene;
        const tLabel = nextScene.transitionDisabled
          ? 'Cut (OFF)'
          : (nextScene.transition || transitions[sceneIndex % transitions.length] || 'fade');
        clips.push({
          id: `t_${sceneIndex}`,
          kind: 'transition',
          label: tLabel,
          path: null,
          start: start + clipDuration,
          duration: Math.min(0.8, Math.max(0.2, clipDuration / 5)),
          sceneIndex: sceneIndex + 1,
        });
      });
    }
  }
  // User ke manually add kiye clips (extra tracks / audio) — sceneIndex >= 0 sirf V1/I1/FX/T1 placeholders par check hota hai.
  for (const clip of track.clips || []) {
    if (track.type !== 'audio' && clip?.sceneIndex !== null && clip?.sceneIndex !== undefined && Number(clip.sceneIndex) >= 0) continue;
    clips.push({ ...clip });
  }
  if (isPrimary && track.type === 'audio') {
    // TrackList me already saved uploads (poori file ke duration ke saath) dobara mat dikhao.
    const savedPaths = new Set((track.clips || []).map((clip) => clip?.path).filter(Boolean));
    const sources = [
      { path: job.narrationPath, label: 'Narration' },
      { path: job.audioPath, label: job.audioName || 'Voice / Audio', duration: job.audioDurationSeconds || duration },
      { path: job.ambientPath, label: 'Ambient' },
      { path: job.bgmPath, label: 'BGM' },
    ].filter((item) => item.path && !savedPaths.has(item.path));
    sources.forEach((source, sourceIndex) => {
      clips.push({
        id: `a_${sourceIndex}`,
        kind: 'audio',
        label: source.label,
        path: source.path,
        start: 0,
        duration: Number(source.duration) || duration,
      });
    });
  }
  return clips;
}

function studioTrackIcon(type) {
  const paths = {
    video: '<rect x="3" y="6" width="13" height="12" rx="2" /><path d="M16 10l5-3v10l-5-3z" />',
    image: '<rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="M4 17l5-5 4 4 3-3 4 4" />',
    broll: '<rect x="3" y="4" width="18" height="16" rx="2" /><rect x="11" y="7" width="8" height="6" rx="1" />',
    caption: '<rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 14h10M7 17h6" />',
    audio: '<path d="M9 18V5l10-2v13" /><path d="M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />',
    fx: '<path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4L12 3z" />',
    transition: '<path d="M3 8h12l-3-3M21 16H9l3 3" />',
  };
  return `<svg viewBox="0 0 24 24">${paths[type] || paths.video}</svg>`;
}

function renderStudioTracks(job) {
  const container = els.studioTracks;
  if (!container) return;
  const preservedScroll = Number(studioState.timelineScroll) || 0;
  container.replaceChildren();
  const tracks = studioTrackList(job);
  if (!tracks.length) return;
  // Ek scale poore timeline par: ruler, har clip aur playhead ek hi pps par.
  const timelineDuration = studioTimelineDuration();
  const pendingClips = [];
  const typeSeen = {};
  const globalMuted = studioState.layout?.muted || {};
  for (const track of tracks) {
    const isPrimary = !typeSeen[track.type];
    typeSeen[track.type] = true;
    if (track.hidden) continue;
    const row = document.createElement('div');
    row.className = `multi-track multi-track--${track.type}`;
    row.dataset.trackId = track.id;
    row.dataset.trackType = track.type;
    if (track.muted || globalMuted[track.type]) row.classList.add('muted');

    const head = document.createElement('div');
    head.className = 'multi-track-head';
    const rowTop = document.createElement('div');
    rowTop.className = 'row';
    const title = document.createElement('strong');
    title.textContent = track.label;
    title.title = `${STUDIO_TRACK_LABEL[track.type]} track — ${track.label}`;
    const typeTag = document.createElement('small');
    typeTag.textContent = STUDIO_TRACK_PREFIX[track.type];
    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = `mini-track-btn${track.muted ? ' on' : ''}`;
    muteBtn.title = track.muted ? 'Unmute track' : 'Mute track';
    muteBtn.setAttribute('aria-label', muteBtn.title);
    muteBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M17 9l4 6M21 9l-4 6" /></svg>';
    muteBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      studioTrackAction(job.id, 'update-track', { trackId: track.id, muted: !track.muted });
    });
    const lockBtn = document.createElement('button');
    lockBtn.type = 'button';
    lockBtn.className = `mini-track-btn${track.locked ? ' on' : ''}`;
    lockBtn.title = track.locked ? 'Unlock track' : 'Lock track';
    lockBtn.setAttribute('aria-label', lockBtn.title);
    lockBtn.innerHTML = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>';
    lockBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      studioTrackAction(job.id, 'update-track', { trackId: track.id, locked: !track.locked });
    });
    rowTop.append(title, typeTag, muteBtn, lockBtn);
    if (track.type === 'fx' || track.type === 'transition') {
      const activeToggle = document.createElement('button');
      activeToggle.type = 'button';
      activeToggle.className = `mini-track-toggle ${track.muted ? 'off' : 'on'}`;
      activeToggle.textContent = track.muted ? 'OFF' : 'ON';
      activeToggle.title = track.muted
        ? `${STUDIO_TRACK_LABEL[track.type]} track inactive hai — 1-click me ON karein`
        : `${STUDIO_TRACK_LABEL[track.type]} track active hai — 1-click me OFF karein`;
      activeToggle.addEventListener('click', (event) => {
        event.stopPropagation();
        const nextMuted = !track.muted;
        const idx = Array.isArray(job.trackList) ? job.trackList.findIndex((t) => t.id === track.id) : -1;
        if (idx >= 0) job.trackList[idx].muted = nextMuted;
        else job.trackList = studioTrackList(job).map((t) => (t.id === track.id ? { ...t, muted: nextMuted } : t));
        syncStudioLiveEffectsPreview(studioPlayheadTime());
        studioTrackAction(job.id, 'update-track', { trackId: track.id, muted: nextMuted });
      });
      rowTop.append(activeToggle);
    }
    const clips = studioTrackClips(job, track, isPrimary);
    const count = document.createElement('small');
    count.textContent = `${clips.length} clips`;
    head.append(rowTop, count);

    const lane = document.createElement('div');
    lane.className = 'multi-track-lane';
    // Canvas = poori time axis (width = duration × pps). Lane ise scroll karta hai.
    const canvas = document.createElement('div');
    canvas.className = 'multi-track-canvas';
    lane.append(canvas);
    if (!clips.length) {
      const hint = document.createElement('span');
      hint.className = 'studio-hint';
      hint.textContent = track.type === 'audio'
        ? 'Voice/BGM import karo ya Text-to-audio se banao.'
        : `${STUDIO_TRACK_LABEL[track.type]} clips yahan aayenge.`;
      canvas.append(hint);
    }
    for (const clip of clips) {
      const node = document.createElement('div');
      node.className = 'track-clip';
      node.dataset.kind = clip.kind;
      node.dataset.trackId = track.id;
      node.dataset.clipId = clip.id;
      node.dataset.track = track.type;
      if (clip.sceneIndex !== null && clip.sceneIndex !== undefined) {
        node.dataset.index = String(clip.sceneIndex);
      } else if (track.type === 'audio') {
        node.dataset.index = '0';
      }
      node.dataset.start = String(clip.start || 0);
      node.dataset.duration = String(clip.duration || 0);
      node.title = `${clip.label} · ${formatStudioClock(clip.duration || 0)}`;
      // Clip apni asli start time par baithta hai — ruler/playhead se exact align.
      const clipStart = Math.max(0, Number(clip.start) || 0);
      const clipDuration = Math.max(0, Number(clip.duration) || 0);
      pendingClips.push({ node, clipStart, clipDuration });
      // Clip par click = select + Image Generator me prompt dikhao + playhead us clip ke start par.
      node.addEventListener('click', (event) => {
        if (event.target.closest('.clip-del') || event.target.closest('.clip-replace-btn') || event.target.closest('.clip-regen-btn') || event.target.closest('.clip-fx-btn') || event.target.closest('.clip-handle')) return;
        if (node.dataset.index !== undefined) {
          selectStudioClip(track.type, Number(node.dataset.index), event);
        }
        if ((clip.kind === 'image' || clip.kind === 'video') && !(event.ctrlKey || event.metaKey || event.shiftKey)) {
          selectStudioClipForPromptEdit(job, track, clip);
        } else if ((clip.kind === 'fx' || clip.kind === 'transition') && Number.isInteger(clip.sceneIndex)) {
          openStudioSceneEffectsPopover(job, clip.sceneIndex, node);
        }
        if (!(event.ctrlKey || event.metaKey || event.shiftKey)) {
          studioSeekTo(clipStart);
        }
      });

      // Drag-and-drop scene reordering directly on timeline track clips (#2 -> #11, #11 -> #4)
      if ((track.type === 'video' || track.type === 'image') && clip.sceneIndex !== null && clip.sceneIndex !== undefined && !track.locked) {
        node.draggable = true;
        node.addEventListener('dragstart', (event) => {
          if (event.target.closest('.clip-handle')) {
            event.preventDefault();
            return;
          }
          event.dataTransfer.setData('application/x-nova-scene-index', String(clip.sceneIndex));
          event.dataTransfer.effectAllowed = 'move';
          node.classList.add('dragging-clip');
        });
        node.addEventListener('dragend', () => {
          node.classList.remove('dragging-clip');
          document.querySelectorAll('.track-clip.drag-over').forEach((el) => el.classList.remove('drag-over'));
        });
        node.addEventListener('dragover', (event) => {
          if (event.dataTransfer?.types?.includes('application/x-nova-scene-index')) {
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'move';
            node.classList.add('drag-over');
          }
        });
        node.addEventListener('dragleave', () => {
          node.classList.remove('drag-over');
        });
        node.addEventListener('drop', async (event) => {
          const rawIdx = event.dataTransfer?.getData('application/x-nova-scene-index');
          if (!rawIdx) return;
          event.preventDefault();
          event.stopPropagation();
          node.classList.remove('drag-over');
          const fromIndex = parseInt(rawIdx, 10);
          const toIndex = Number(clip.sceneIndex);
          if (!isNaN(fromIndex) && !isNaN(toIndex) && fromIndex !== toIndex) {
            await studioTrackAction(job.id, 'reorder-scenes', { fromIndex, toIndex });
          }
        });
      }

      if (clip.path && (clip.kind === 'image' || clip.kind === 'video')) {
        const thumb = document.createElement(clip.kind === 'image' ? 'img' : 'video');
        thumb.src = `/api/file?path=${encodeURIComponent(clip.path)}`;
        if (clip.kind === 'video') { thumb.muted = true; thumb.preload = 'metadata'; }
        node.append(thumb);
      }
      const name = document.createElement('span');
      name.className = 'clip-name';
      name.textContent = clip.label;
      const dur = document.createElement('span');
      dur.className = 'clip-dur';
      dur.textContent = formatStudioClock(clip.duration || 0);
      node.append(name, dur);
      if (track.type !== 'video' && track.type !== 'image') {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'clip-del';
        del.title = 'Clip hatao';
        del.setAttribute('aria-label', 'Clip hatao');
        del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19" /></svg>';
        del.addEventListener('click', (event) => {
          event.stopPropagation();
          studioTrackAction(job.id, 'remove-clip', { trackId: track.id, clipId: clip.id, path: clip.path || undefined });
        });
        node.append(del);
      }
      if (clip.kind === 'image' || clip.kind === 'video') {
        const fxBtn = document.createElement('button');
        fxBtn.type = 'button';
        fxBtn.className = 'clip-fx-btn';
        fxBtn.title = 'Is scene ke FX, Motion & Transition dekhein (ON/OFF/Add/Delete)';
        fxBtn.textContent = '✨ FX';
        fxBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          openStudioSceneEffectsPopover(job, clip.sceneIndex, fxBtn);
        });
        const regenBtn = document.createElement('button');
        regenBtn.type = 'button';
        regenBtn.className = 'clip-regen-btn';
        regenBtn.title = 'AI se regenerate karein (wahi ya naya prompt)';
        regenBtn.textContent = '🔁';
        regenBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          openStudioSceneRegenerateModal(job, track, clip);
        });
        const repBtn = document.createElement('button');
        repBtn.type = 'button';
        repBtn.className = 'clip-replace-btn';
        repBtn.title = '1-Click me file replace karein';
        repBtn.textContent = '🔄';
        repBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          openStudioSceneMediaPicker(job, clip.sceneIndex, { trackId: track.id, clipId: clip.id, label: clip.label });
        });
        node.append(fxBtn, regenBtn, repBtn);
        const targetAudioEnd = studioAudioEndSeconds(job);
        if (targetAudioEnd > clipStart + 0.5) {
          const matchBtn = document.createElement('button');
          matchBtn.type = 'button';
          matchBtn.className = 'clip-match-btn';
          matchBtn.title = `Audio length (${formatStudioClock(targetAudioEnd)}) ke barabar extend karein`;
          matchBtn.textContent = '↔ Audio';
          matchBtn.addEventListener('click', async (event) => {
            event.stopPropagation();
            const fullDur = Math.round((targetAudioEnd - clipStart) * 100) / 100;
            await studioTrackAction(job.id, 'update-clip', {
              trackId: track.id,
              clipId: clip.id,
              sceneIndex: clip.sceneIndex,
              path: clip.path || undefined,
              label: clip.label || undefined,
              start: clipStart,
              duration: fullDur,
            });
          });
          node.append(matchBtn);
        }
      }
      attachClipTrimHandlers(node, track, clip, job);
      canvas.append(node);
    }
    // Lane par click = us time par seek (playhead wahin se chalega).
    lane.addEventListener('click', (event) => {
      if (event.target.closest('.track-clip')) return;
      const rect = lane.getBoundingClientRect();
      const time = (event.clientX - rect.left + lane.scrollLeft) / (studioState.timelinePps || 1);
      studioSeekTo(time);
    });
    // Sab lanes ek saath scroll ho — ruler aur playhead bhi same offset par.
    lane.addEventListener('scroll', () => {
      studioState.timelineScroll = lane.scrollLeft;
      syncStudioTimelineScroll();
    });

    // Import panel se drag karke clip drop karo.
    lane.addEventListener('dragover', (event) => {
      if (event.dataTransfer?.types?.includes('application/x-nova-asset')) {
        event.preventDefault();
        row.classList.add('drop-target');
      }
    });
    lane.addEventListener('dragleave', () => row.classList.remove('drop-target'));
    lane.addEventListener('drop', (event) => {
      const raw = event.dataTransfer?.getData('application/x-nova-asset');
      if (!raw) return;
      event.preventDefault();
      row.classList.remove('drop-target');
      let asset;
      try { asset = JSON.parse(raw); } catch { return; }
      if (!asset?.path) return;
      const kind = asset.kind || track.type;
      const compatible = (track.type === kind)
        || (track.type === 'video' && kind === 'image')
        || (track.type === 'image' && kind === 'video')
        || track.type === 'audio';
      if (!compatible) {
        toast(`${STUDIO_TRACK_LABEL[kind]} clip ${STUDIO_TRACK_LABEL[track.type]} track me nahi aa sakta`);
        return;
      }
      studioTrackAction(job.id, 'add-clip', {
        trackId: track.id,
        kind,
        label: asset.name || 'Imported clip',
        path: asset.path,
        start: 0,
        duration: Number(asset.duration) || 0,
      });
    });

    row.append(head, lane);
    container.append(row);
  }
  // Lanes DOM me aa gaye — ab asli width pata hai, scale finalize karo aur
  // har clip ko usi time axis par position karo.
  const pps = studioTimelinePixelsPerSecond(timelineDuration);
  const laneWidth = Math.max(240, Math.round(timelineDuration * pps));
  container.querySelectorAll('.multi-track-canvas').forEach((canvas) => {
    canvas.style.width = `${laneWidth}px`;
  });
  if (els.studioTimelineScrollInner) {
    els.studioTimelineScrollInner.style.width = `${laneWidth}px`;
  }
  pendingClips.forEach(({ node, clipStart, clipDuration }) => {
    node.style.left = `${Math.round(clipStart * pps)}px`;
    node.style.width = `${Math.max(26, Math.round(clipDuration * pps))}px`;
  });
  const firstLane = container.querySelector('.multi-track-lane');
  const maxScroll = firstLane ? Math.max(0, firstLane.scrollWidth - firstLane.clientWidth) : 0;
  studioState.timelineScroll = Math.min(preservedScroll, maxScroll);
  syncStudioTimelineScroll();
}

function closeStudioSceneEffectsPopover() {
  document.getElementById('studioSceneFxPopover')?.remove();
  if (window.__novaSceneFxOutside) {
    document.removeEventListener('mousedown', window.__novaSceneFxOutside, true);
    window.__novaSceneFxOutside = null;
  }
}

function openStudioSceneEffectsPopover(job, sceneIndex, anchorEl) {
  closeStudioSceneEffectsPopover();
  if (!job || !Array.isArray(job.scenes) || !job.scenes[sceneIndex]) return;

  const catalog = studioState.catalog || studioFallbackCatalog();
  const fxCatalog = Array.isArray(catalog.fxCatalog) ? catalog.fxCatalog : [];
  const motionCatalog = Array.isArray(catalog.motions) ? catalog.motions : [];
  const transitionCatalog = Array.isArray(catalog.transitions) ? catalog.transitions : [];

  const pop = document.createElement('div');
  pop.id = 'studioSceneFxPopover';
  pop.className = 'studio-scene-fx-popover';
  const rect = anchorEl?.getBoundingClientRect ? anchorEl.getBoundingClientRect() : { left: 260, top: 380 };
  const left = Math.max(12, Math.min(window.innerWidth - 336, rect.left));
  const preferTop = rect.top > 360 ? rect.top - 320 : Math.min(window.innerHeight - 360, (rect.bottom || rect.top) + 8);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.max(12, Math.round(preferTop))}px`;

  const saveAndRefresh = () => {
    renderStudioTracks(job);
    syncStudioLiveEffectsPreview(studioPlayheadTime());
    renderContents();
    patchStudioJob(job.id, { scenes: job.scenes }).catch(() => {});
  };

  const renderContents = () => {
    const scene = job.scenes[sceneIndex];
    if (!scene) return;
    if (!Array.isArray(scene.fx)) scene.fx = [];
    if (!Array.isArray(scene.fxDisabled)) scene.fxDisabled = [];

    pop.replaceChildren();
    const head = document.createElement('div');
    head.className = 'studio-scene-fx-head';
    const title = document.createElement('span');
    title.textContent = `Scene ${sceneIndex + 1} · FX, Motion & Transition`;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'studio-scene-fx-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closeStudioSceneEffectsPopover);
    head.append(title, closeBtn);
    pop.append(head);

    // 1. Per-scene FX list (ON/OFF toggle + Delete)
    const fxField = document.createElement('div');
    fxField.className = 'studio-scene-fx-list';
    const entries = [
      ...scene.fx.map((id) => ({ id, active: true })),
      ...scene.fxDisabled.filter((id) => !scene.fx.includes(id)).map((id) => ({ id, active: false })),
    ];
    if (!entries.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'color:#7c818c;font-size:10.5px;padding:3px 2px;';
      empty.textContent = 'Is scene par abhi koi custom FX nahi hai — neeche se add karein.';
      fxField.append(empty);
    } else {
      for (const item of entries) {
        const cfg = fxCatalog.find((c) => c.id === item.id);
        const row = document.createElement('div');
        row.className = `studio-scene-fx-row${item.active ? '' : ' off'}`;
        row.dataset.fxId = item.id;
        const name = document.createElement('span');
        name.className = 'studio-scene-fx-name';
        name.textContent = cfg?.label || item.id;

        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `studio-scene-fx-pill${item.active ? '' : ' off'}`;
        pill.textContent = item.active ? 'ON' : 'OFF';
        pill.addEventListener('click', () => {
          if (item.active) {
            scene.fx = scene.fx.filter((x) => x !== item.id);
            if (!scene.fxDisabled.includes(item.id)) scene.fxDisabled.push(item.id);
          } else {
            scene.fxDisabled = scene.fxDisabled.filter((x) => x !== item.id);
            if (!scene.fx.includes(item.id)) scene.fx.push(item.id);
          }
          saveAndRefresh();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'studio-scene-fx-del';
        delBtn.title = 'Delete FX';
        delBtn.textContent = '🗑';
        delBtn.addEventListener('click', () => {
          scene.fx = scene.fx.filter((x) => x !== item.id);
          scene.fxDisabled = scene.fxDisabled.filter((x) => x !== item.id);
          saveAndRefresh();
        });

        row.append(name, pill, delBtn);
        fxField.append(row);
      }
    }
    pop.append(fxField);

    // 2. + Add FX picker
    const addRow = document.createElement('div');
    addRow.className = 'studio-scene-fx-add';
    const fxSel = document.createElement('select');
    const grouped = new Map();
    for (const f of fxCatalog) {
      const cat = f.cat || 'Effects';
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat).push(f);
    }
    for (const [cat, items] of grouped) {
      const grp = document.createElement('optgroup');
      grp.label = cat;
      for (const f of items) {
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = f.label || f.id;
        grp.append(opt);
      }
      fxSel.append(grp);
    }
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.textContent = '+ Add FX';
    addBtn.addEventListener('click', () => {
      const val = fxSel.value;
      if (!val) return;
      scene.fxDisabled = scene.fxDisabled.filter((x) => x !== val);
      if (!scene.fx.includes(val)) scene.fx.push(val);
      saveAndRefresh();
    });
    addRow.append(fxSel, addBtn);
    pop.append(addRow);

    // 3. Motion FX control (ON/OFF + select)
    const motBox = document.createElement('div');
    motBox.className = 'studio-scene-fx-field';
    const motHead = document.createElement('div');
    motHead.className = 'studio-scene-fx-field-head';
    const motTitle = document.createElement('span');
    motTitle.textContent = 'Scene Motion FX';
    const motToggle = document.createElement('button');
    motToggle.type = 'button';
    motToggle.className = `studio-scene-fx-pill${scene.motionDisabled ? ' off' : ''}`;
    motToggle.textContent = scene.motionDisabled ? 'OFF' : 'ON';
    motToggle.addEventListener('click', () => {
      scene.motionDisabled = !scene.motionDisabled;
      saveAndRefresh();
    });
    motHead.append(motTitle, motToggle);
    const motSel = document.createElement('select');
    const autoMot = document.createElement('option');
    autoMot.value = '';
    autoMot.textContent = 'Auto / Project Default';
    motSel.append(autoMot);
    for (const m of motionCatalog) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.label || m.id;
      motSel.append(opt);
    }
    motSel.value = scene.motionFx || '';
    motSel.addEventListener('change', () => {
      scene.motionFx = motSel.value || undefined;
      scene.motionDisabled = false;
      saveAndRefresh();
    });
    motBox.append(motHead, motSel);
    pop.append(motBox);

    // 4. Transition control (ON/OFF + select)
    const trBox = document.createElement('div');
    trBox.className = 'studio-scene-fx-field';
    const trHead = document.createElement('div');
    trHead.className = 'studio-scene-fx-field-head';
    const trTitle = document.createElement('span');
    trTitle.textContent = 'Scene Transition';
    const trToggle = document.createElement('button');
    trToggle.type = 'button';
    trToggle.className = `studio-scene-fx-pill${scene.transitionDisabled ? ' off' : ''}`;
    trToggle.textContent = scene.transitionDisabled ? 'OFF' : 'ON';
    trToggle.addEventListener('click', () => {
      scene.transitionDisabled = !scene.transitionDisabled;
      saveAndRefresh();
    });
    trHead.append(trTitle, trToggle);
    const trSel = document.createElement('select');
    const autoTr = document.createElement('option');
    autoTr.value = '';
    autoTr.textContent = 'Auto (Project Default)';
    trSel.append(autoTr);
    for (const trName of transitionCatalog) {
      const opt = document.createElement('option');
      opt.value = trName;
      opt.textContent = trName;
      trSel.append(opt);
    }
    trSel.value = scene.transition || '';
    trSel.addEventListener('change', () => {
      scene.transition = trSel.value || undefined;
      scene.transitionDisabled = false;
      saveAndRefresh();
    });
    trBox.append(trHead, trSel);
    pop.append(trBox);
  };

  renderContents();
  document.body.append(pop);
  window.__novaSceneFxOutside = (ev) => {
    if (!pop.contains(ev.target) && !ev.target.closest?.('.clip-fx-btn')) {
      closeStudioSceneEffectsPopover();
    }
  };
  document.addEventListener('mousedown', window.__novaSceneFxOutside, true);
}

async function studioTrackAction(jobId, action, payload = {}) {
  const { skipHistory, ...bodyPayload } = payload || {};
  if (!skipHistory) {
    const job = mediaJobs.find((item) => item.id === jobId) || currentStudioJob();
    if (job) pushStudioTimelineSnapshot(job);
  }
  try {
    const response = await fetch('/api/video-studio/tracks', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ jobId, action, ...bodyPayload }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Track update fail');
    if (data?.job?.id) {
      const idx = mediaJobs.findIndex((item) => item.id === data.job.id);
      if (idx >= 0) mediaJobs[idx] = data.job;
      else mediaJobs.unshift(data.job);
    } else {
      await loadMediaJobs();
    }
    renderStudioDashboard();
    toast(action === 'add-track' ? `${STUDIO_TRACK_LABEL[payload.type] || 'Track'} add ho gayi` : 'Timeline update saved');
  } catch (error) {
    toast(error?.message || 'Track update fail');
  }
}

function renderStudioPills(container, items, className) {  if (!container) return;
  container.replaceChildren();
  const shown = items.slice(-18);
  if (!shown.length) {
    const hint = document.createElement('span');
    hint.className = 'studio-hint';
    hint.textContent = '—';
    container.append(hint);
    return;
  }
  for (const item of shown) {
    const pill = document.createElement('span');
    pill.className = `studio-log-pill ${className}`;
    pill.textContent = item;
    container.append(pill);
  }
}

async function resumeStudioJob() {
  const job = mediaJobs.find((item) => item.id === studioState.jobId);
  if (!job) return;
  try {
    const response = await fetch(`/api/media-jobs/${encodeURIComponent(job.id)}/retry`, {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Resume nahi hua');
    applyJobUpdate(data);
    toast('Same video wahin se resume hoga');
  } catch (err) {
    toast(err.message || 'Resume failed');
  }
}

// Chalu video roko — server side FFmpeg/Arena generation turant ruk jata hai.
// Bane hue scenes/audio delete nahi hote, user "Resume remaining" se wapas chala sakta hai.
async function stopStudioJob() {
  const job = currentStudioJob();
  if (!job) return;
  const button = els.studioStopBtn;
  if (button) button.disabled = true;
  try {
    const response = await fetch(`/api/media-jobs/${encodeURIComponent(job.id)}/cancel`, {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Video rok nahi paya');
    // Browser render queue se bhi hatao.
    mediaRendering.delete(job.id);
    for (let i = renderQueue.length - 1; i >= 0; i -= 1) {
      if (renderQueue[i].id === job.id) renderQueue.splice(i, 1);
    }
    applyJobUpdate(data);
    renderStudioDashboard();
    toast('Video roka diya — assets bache hain, resume kar sakte ho');
  } catch (err) {
    toast(err.message || 'Video rok nahi paya');
  } finally {
    if (button) button.disabled = false;
  }
}

// Project poori tarah delete — disk se images/audio/video bhi hat jayenge.
async function deleteStudioJob() {
  const job = currentStudioJob();
  if (!job) return;
  const ok = window.confirm('Ye project delete karein?\nSaari images, audio aur video hamesha ke liye hat jayengi.');
  if (!ok) return;
  const jobId = job.id;
  rememberDeletedJob(jobId);
  mediaJobs = mediaJobs.filter((item) => item.id !== jobId);
  studioState.selection.clear();
  studioState.jobId = null;
  studioState.audio = null;
  studioState.audioPath = '';
  studioState.audioBar = null;
  mediaRendering.delete(jobId);
  for (let i = renderQueue.length - 1; i >= 0; i -= 1) {
    if (renderQueue[i].id === jobId) renderQueue.splice(i, 1);
  }
  renderStudioDashboard();
  toast('Project delete ho gaya');
  try {
    const response = await fetch(`/api/media-jobs/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
      headers: { ...apiHeaders(), 'x-nova-force': '1' },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Delete nahi hua');
  } catch (err) {
    toast(err.message || 'Delete nahi hua');
  }
}

function askStudioAgent() {
  const prompt = els.studioPrompt.value.trim();
  if (!prompt) {
    toast('Agent ko ek line instruction do');
    return;
  }
  settings.modes.agent = true;
  settings.modes.video = false;
  settings.modes.imagine = false;
  settings.modes.search = false;
  settings.modes.think = false;
  saveSettings();
  renderModes();
  closeStudio();
  const tplId = studioState.templateId || els.studioScriptTemplate?.value || '';
  const tplPart = tplId ? ` Use editing template "${tplId}".` : '';
  send(`Video Studio: ${prompt}.${tplPart} Antigravity Pro Editor flow me create_video_studio_project + add_broll_clip + generate_pro_captions chala kar pehle Timeline ready karo, aur render_video_job mat chalao jab tak main "done" na bolun.`);
}

function findJobMessage(jobId) {
  for (const chat of chats) {
    const message = chat.messages.find((item) => item.kind === 'job' && item.job?.id === jobId);
    if (message) return { chat, message };
  }
  return null;
}

function upsertJobMessage(chat, job) {
  let message = chat.messages.find((item) => item.kind === 'job' && item.job?.id === job.id);
  const isNew = !message;
  if (isNew) {
    message = { role: 'assistant', kind: 'job', job, ts: Date.now() };
    chat.messages.push(message);
  } else {
    message.job = job;
  }
  chat.updatedAt = Date.now();
  saveChats();
  if (activeId === chat.id) {
    if (!isNew && message.kind === 'job') {
      // Progress updates aayein to poori chat rebuild mat karein — video card flicker/refresh rukta hai.
      patchJobCard(job);
    } else {
      renderMessages();
      scrollToBottom();
    }
  }
  renderSidebar();
}

function jobCardSignature(job) {
  const scenes = Array.isArray(job.scenes)
    ? job.scenes.map((scene) => `${scene.index || 0}:${scene.status || ''}:${scene.image || ''}:${scene.video || ''}`).join('|')
    : '';
  return [
    job.status || '',
    Math.round(Number(job.progress) || 0),
    job.step || '',
    job.error || '',
    job.output || '',
    job.outputUrl || '',
    job.sceneCount || 0,
    scenes,
  ].join('::');
}

function patchJobCard(job) {
  const found = findJobMessage(job.id);
  if (!found || found.chat.id !== activeId) return;
  const index = found.chat.messages.indexOf(found.message);
  const node = els.messages.querySelector(`.msg.ai[data-index="${index}"] .job-card`);
  if (!node) return;
  const signature = jobCardSignature(job);
  // 3-second poll me same data aata hai — card bilkul mat badlo, warna video reset hota hai.
  if (node.dataset.signature === signature) return;
  const fresh = jobCard(found.message);
  fresh.dataset.signature = signature;
  // Agar done card kabhi update hua to bhi play position/volume wahi rahe.
  const videoStates = captureChatVideosFrom(node);
  node.replaceWith(fresh);
  restoreChatVideos(videoStates);
}

function captureChatVideosFrom(oldNode) {
  const states = new Map();
  for (const video of oldNode.querySelectorAll('video[data-job-id]')) {
    const id = String(video.dataset.jobId || '');
    if (!id || states.has(id)) continue;
    states.set(id, {
      src: video.currentSrc || video.src || '',
      time: Number(video.currentTime) || 0,
      paused: video.paused,
      muted: video.muted,
      volume: Number.isFinite(video.volume) ? video.volume : 1,
    });
  }
  return states;
}

function applyJobUpdate(job) {
  if (!job?.id) return;
  if (cancelledJobs.has(job.id)) return;
  const index = mediaJobs.findIndex((item) => item.id === job.id);
  if (index === -1) mediaJobs.unshift(job);
  else mediaJobs[index] = job;
  scheduleCloudPush(2500);

  const found = findJobMessage(job.id);
  if (found) upsertJobMessage(found.chat, job);
  else {
    const target = chats.find((item) => item.id === job.chatId) || activeChat() || ensureChat();
    upsertJobMessage(target, job);
  }

  if ((job.status === 'done' || job.status === 'error') && !notifiedJobs.has(job.id)) {
    notifiedJobs.add(job.id);
    playCompletionSound(job.status === 'done' ? 'done' : 'error');
    toast(job.status === 'done' ? 'Video ready — chat me check karein' : `Video failed: ${job.error || 'render error'}`);
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(job.status === 'done' ? 'Nova · Video ready' : 'Nova · Video failed', {
          body: job.step || job.prompt || '',
        });
      } catch {
        /* notifications are optional */
      }
    }
  }

  // Browser render tab hi chale jab server ne ise bheja ho (FFmpeg available nahi tha).
  // Studio job ka render server FFmpeg karta hai — browser double render na kare.
  if (job.status === 'awaiting-render' && job.scenes?.length && browserRenderAllowed(job)) queueMediaRender(job);
}

function browserRenderAllowed(job) {
  if (!job) return false;
  if (job.renderMode === 'browser') return true;
  if (job.renderMode === 'server' || job.renderMode === 'studio') return false;
  // Purane job (renderMode nahi set) — non-studio chat job hi browser render kar sakta hai.
  return !job.studio;
}

function syncMediaJobs(list) {
  if (!Array.isArray(list)) return;
  const prevById = new Map(mediaJobs.map((j) => [j.id, j]));
  // Delete ki hui video/chat server poll se dobara na aaye; purana stale poll naye local edit ko override na kare.
  const visibleList = list
    .filter((job) => !cancelledJobs.has(job.id) && !deletedChatIds.has(String(job.chatId || '')))
    .map((incoming) => {
      const existing = prevById.get(incoming.id);
      if (existing && Number(existing.updatedAt || 0) > Number(incoming.updatedAt || 0)) {
        return existing;
      }
      return incoming;
    });
  for (const chat of chats) {
    chat.messages = chat.messages.filter((message) => {
      const id = message.job?.id || message.jobId;
      return !id || !cancelledJobs.has(id);
    });
  }
  chats = chats.filter((chat) => !deletedChatIds.has(String(chat.id)));
  mediaJobs = visibleList;
  // Server par job maujood nahi (delete/kho gayi) par chat card "rendering" dikha raha hai —
  // use ruka hua dikhao. Warna user ko lagta hai video abhi bhi ban rahi hai.
  const liveJobIds = new Set(visibleList.map((job) => job.id));
  let staleFixed = false;
  for (const chat of chats) {
    for (const message of chat.messages) {
      const id = message.job?.id;
      if (!id || liveJobIds.has(id) || cancelledJobs.has(id)) continue;
      if (!['rendering', 'assets', 'queued', 'awaiting-render'].includes(String(message.job.status))) continue;
      message.job = {
        ...message.job,
        status: 'error',
        error: 'Ye video job server par nahi mili (delete/restart ho gayi) — dobara banao.',
        step: 'Ruk gaya — dobara try karo',
        progress: Number(message.job.progress) || 0,
      };
      staleFixed = true;
      if (chat.id === activeId) patchJobCard(message.job);
    }
  }
  if (staleFixed) saveChats();
  for (const job of visibleList) {
    const found = findJobMessage(job.id);
    if (found) {
      found.message.job = job;
      if (found.chat.id === activeId) patchJobCard(job);
    } else if (!job.studio) {
      // Studio jobs apne dashboard me rehte hain — chat card me mat daalo,
      // warna chat delete karne se user ke banaye images/video delete ho jayenge.
      const target = chats.find((item) => item.id === job.chatId) || activeChat() || ensureChat();
      upsertJobMessage(target, job);
    }
    const lastTouch = Number(job.updatedAt || job.createdAt || 0);
    if (job.status === 'rendering' && Date.now() - lastTouch > 60_000) {
      if (job.renderMode === 'server') {
        // Server FFmpeg render kar raha hai (ek scene me minutes lagte hain) —
        // browser render queue karna double render ban jayega.
        job.step = 'Server render chal raha hai…';
      } else if (job.renderMode === 'studio') {
        // Studio assets ready hain — user "Create video" dabaye, tab render hoga.
        job.status = 'awaiting-render';
        job.step = 'Create video dabayein…';
      } else {
        // Page/renderer refresh ke baad rendering status atak jata hai — dobara queue karein.
        job.status = 'awaiting-render';
        job.step = 'Render resume…';
        updateJobStatus(job, 'awaiting-render', 'Render resume…', 75);
      }
    }
    // Server FFmpeg render kar raha hai to browser render queue mat karo (double render nahi).
    if (job.status === 'awaiting-render' && job.scenes?.length && browserRenderAllowed(job)) queueMediaRender(job);
    if ((job.status === 'done' || job.status === 'error') && !notifiedJobs.has(job.id)) {
      notifiedJobs.add(job.id);
      playCompletionSound(job.status === 'done' ? 'done' : 'error');
      toast(job.status === 'done' ? 'Video ready — chat me check karein' : `Video failed: ${job.error || 'render error'}`);
    }
  }
  saveChats();
}

async function loadMediaJobs() {
  try {
    const response = await fetch('/api/media-jobs');
    if (!response.ok) return;
    const data = await response.json();
    syncMediaJobs(data.jobs || []);
  } catch {
    /* server offline — keep local cards */
  }
}

async function updateJobStatus(job, status, step, progress) {
  try {
    await fetch(`/api/media-jobs/${encodeURIComponent(job.id)}/status`, {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ status, step, progress }),
    });
  } catch {
    /* the next poll will still show local progress */
  }
}

// Browser (canvas) render start ho raha hai — server FFmpeg render na chalaaye.
async function markBrowserRender(job) {
  try {
    await fetch(`/api/media-jobs/${encodeURIComponent(job.id)}/status`, {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ status: 'rendering', step: 'Browser render shuru…', progress: 76, renderMode: 'browser' }),
    });
  } catch {
    /* ignore — server apne aap bhi resume kar lega */
  }
}

async function cancelMediaJob(jobId) {
  if (!jobId) return;
  rememberDeletedJob(jobId);
  mediaJobs = mediaJobs.filter((item) => item.id !== jobId);
  for (let i = renderQueue.length - 1; i >= 0; i -= 1) {
    if (renderQueue[i].id === jobId) renderQueue.splice(i, 1);
  }
  for (const chat of chats) {
    chat.messages = chat.messages.filter((item) => item.job?.id !== jobId);
    chat.updatedAt = Date.now();
  }
  saveChats();
  renderAll();
  try {
    await fetch(`/api/media-jobs/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
      headers: { 'x-nova-force': '1' },
    });
  } catch {
    /* local card already removed */
  }
}

function cancelActiveMediaJobs() {
  // Sirf abhi render chal raha wala job rok do. Studio assets (images/audio
  // + awaiting-render) user ke banaye hain — unhe kabhi delete mat karo.
  const active = mediaJobs.filter((job) =>
    !job.studio && ['queued', 'rendering'].includes(job.status),
  );
  for (const job of active) cancelMediaJob(job.id);
  if (active.length) toast('Stuck video job(s) cancel ho gaye');
  return active.length;
}

async function uploadAudioBlob(blob, name) {
  const response = await fetch('/api/media-upload', {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(name || 'audio.mp3'),
    },
    body: blob,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.path) throw new Error(data.error || 'Audio upload nahi hua.');
  return data.path;
}

async function startVideoJob(chat, prompt, audioAttachment, forcedMode = '', forcedProvider = '') {
  let audioPath = null;
  if (audioAttachment?.blob) {
    toast('MP3 upload ho raha hai…');
    try {
      audioPath = await uploadAudioBlob(audioAttachment.blob, audioAttachment.name);
    } catch (err) {
      toast(err.message || 'MP3 upload failed');
    }
  }

  if (!audioPath && settings.songPath) audioPath = settings.songPath;
  const type = inferVideoType(prompt, Boolean(audioPath));
  const mode = ['images', 'ai', 'edit'].includes(String(forcedMode || ''))
    ? String(forcedMode)
    : (detectVideoMode(prompt) || String(settings.videoCreationMode || 'images'));
  const videoProvider = forcedProvider || resolveVideoProviderForMode(prompt, mode);
  const videoModel = resolveVideoModelForMode(mode, videoProvider);
  let requestedScenes = settings.videoSceneCount === 'auto' ? 0 : (Number(settings.videoSceneCount) || 0);
  // Song upload ya 3+ min story me purana chhota scene count (6/8) kabhi na bhejein.
  if (requestedScenes > 0 && requestedScenes < 20 && (audioPath || (Number(settings.videoLengthSeconds) || 60) >= 180)) {
    requestedScenes = 0;
  }
  // Auto scenes server par actual duration/BPM se decide hote hain — fixed 6 nahi.
  const sceneCount = type === 'meme' && !requestedScenes ? 8 : requestedScenes;
  const payload = {
    prompt,
    chatId: chat.id,
    type,
    ratio: settings.videoRatio || '16:9',
    style: inferVideoStyle(prompt, type),
    fx: inferVideoFx(prompt),
    transitions: inferVideoTransitions(prompt),
    audioPath,
    sceneCount,
    clipSeconds: Number(settings.videoDuration) || 5,
    // Song upload ho to actual MP3 length server ffprobe se lega — 3 min ka song = 3 min video.
    // Text me duration likha ho ("15 मिनट", "10 minutes") to wahi length — 1 se 20 min tak.
    durationSeconds: audioPath ? 0 : (detectRequestedDuration(prompt) || Number(settings.videoLengthSeconds) || 60),
    lyrics: settings.lyrics || '',
    narration: settings.narration !== false,
    voice: settings.voice || 'Microsoft Hazel Desktop',
    // Image mode = images se poori video | AI Video mode = har scene ka real AI clip.
    useAiVideo: mode === 'ai',
    videoMode: mode === 'ai' ? 'ai' : 'images',
    imageProvider: settings.imageProvider || DEFAULT_SETTINGS.imageProvider,
    videoProvider,
    imageModel: settings.mediaModels.image,
    videoModel,
  };

  const response = await fetch('/api/media-jobs', {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.id) {
    const message = { role: 'assistant', content: `Video shuru nahi hua: ${data.error || response.status}`, ts: Date.now() };
    chat.messages.push(message);
    touch(chat);
    renderMessages();
    return;
  }
  applyJobUpdate(data);
  toast('Video job chal raha hai — progress chat me dikhega');
}

async function generateVideo(chat, prompt, imageDataUrl = '') {
  const model = settings.mediaModels?.video || DEFAULT_SETTINGS.mediaModels.video || 'ltx';
  const entry = mediaModelEntry('video', model);
  const provider = (entry?.provider && entry.provider !== 'auto')
    ? entry.provider
    : (settings.videoProvider || DEFAULT_SETTINGS.videoProvider);
  const message = {
    role: 'assistant',
    kind: 'video',
    prompt,
    url: '',
    model,
    provider,
    status: 'loading',
    ts: Date.now(),
  };
  chat.messages.push(message);
  touch(chat);
  renderMessages();
  scrollToBottom();
  syncComposer();
  try {
    // POST + headers — API key (Agnes/NVIDIA) header me jaati hai, file server par save hoti hai.
    const response = await fetch('/api/video', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({
        prompt,
        model,
        duration: Number(settings.videoDuration) || 4,
        ratio: settings.videoRatio || '16:9',
        provider,
        imageDataUrl: imageDataUrl || '',
        imageModel: settings.mediaModels?.image || DEFAULT_SETTINGS.mediaModels.image,
        imageProvider: studioImageProvider() || settings.imageProvider || DEFAULT_SETTINGS.imageProvider,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.url) {
      throw new Error(data.error || `Video generation failed (${response.status}).`);
    }
    message.url = data.url;
    message.model = data.model || model;
    message.provider = data.provider || provider;
    message.status = 'done';
  } catch (err) {
    message.status = 'error';
    message.error = err.message || 'Video generation failed.';
  }
  touch(chat);
  renderMessages();
  scrollToBottom();
}

async function syncMediaCredentials() {
  ensureVaultFromCredentials();
  const creds = settings.mediaCredentials || {};
  const nvidiaKeys = vaultKeysFor('nvidia', [creds.nvidiaToken, settings.apiKeys?.nvidia]);
  const geminiKeys = vaultKeysFor('gemini', [creds.geminiToken]);
  const agnesKeys = vaultKeysFor('agnes', [creds.agnesKey]);
  const grokKeys = vaultKeysFor('grok', [creds.grokKey]);
  const hfKeys = vaultKeysFor('huggingface', [creds.hfToken]);
  const cfCombo = (creds.cloudflareAccount && creds.cloudflareToken)
    ? `${String(creds.cloudflareAccount).trim()}:${String(creds.cloudflareToken).trim()}`
    : '';
  const cloudflareKeys = vaultKeysFor('cloudflare', cfCombo ? [cfCombo] : []);
  try {
    const response = await fetch('/api/media-credentials', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({
        cloudflareAccount: String(creds.cloudflareAccount || ''),
        cloudflareToken: String(creds.cloudflareToken || ''),
        hfToken: String(creds.hfToken || ''),
        geminiToken: String(creds.geminiToken || ''),
        grokKey: String(creds.grokKey || ''),
        agnesKey: String(creds.agnesKey || ''),
        nvidiaToken: String(creds.nvidiaToken || ''),
        nvidiaKeys,
        geminiKeys,
        agnesKeys,
        grokKeys,
        hfKeys,
        cloudflareKeys,
        mediaVault: compactVaultPayload(),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (data.mediaProviders) {
      serverConfig.mediaProviders = data.mediaProviders;
    }
    // Key aate hi 🔒 status turant hatao (dropdown refresh).
    await loadMediaModels();
    return data;
  } catch {
    return null;
  }
}

function mergeVaultModelsIntoCatalog(catalog) {
  const out = {
    image: [...(Array.isArray(catalog?.image) ? catalog.image : MEDIA_FALLBACK.image)],
    video: [...(Array.isArray(catalog?.video) ? catalog.video : MEDIA_FALLBACK.video)],
  };
  const seenImg = new Set(out.image.map((i) => String(i.id || '')));
  const seenVid = new Set(out.video.map((i) => String(i.id || '')));
  for (const [provider, arr] of Object.entries(settings.mediaKeyVault || {})) {
    if (!Array.isArray(arr)) continue;
    for (const entry of arr) {
      const models = Array.isArray(entry?.models) ? entry.models : [];
      for (const m of models) {
        const id = String(typeof m === 'string' ? m : m?.id || '').trim();
        if (!id || id === 'auto') continue;
        const kind = String(m?.kind || entry?.kind || 'image').toLowerCase();
        const item = {
          id,
          title: String(m?.title || id.split('/').pop() || id),
          note: String(m?.note || `${VAULT_PROVIDER_META[provider]?.title || provider} · ${entry?.label || 'Saved API'}`),
          provider: String(m?.provider || provider),
          baseUrl: String(m?.baseUrl || entry?.baseUrl || ''),
          status: String(m?.status || 'works'),
        };
        if ((kind === 'image' || kind === 'both') && !seenImg.has(id)) {
          seenImg.add(id);
          out.image.push(item);
        }
        if ((kind === 'video' || kind === 'both') && !seenVid.has(id)) {
          seenVid.add(id);
          out.video.push(item);
        }
      }
    }
  }
  return out;
}

function fillMediaSelect(select, models, selected, fallback) {
  if (!select) return;
  select.replaceChildren();
  const rawList = Array.isArray(models) && models.length ? models : fallback;
  const list = rawList.filter((item) => !/pollinations|pelistin/i.test(`${item?.id || ''} ${item?.title || ''} ${item?.provider || ''} ${item?.note || ''}`));
  const ids = [...new Set(list.map((item) => String(item.id || '')).filter(Boolean))];
  if (selected && !/pollinations|pelistin/i.test(selected) && !ids.includes(selected)) ids.unshift(selected);
  for (const id of ids) {
    const item = list.find((entry) => String(entry.id) === id) || {};
    const option = document.createElement('option');
    option.value = id;
    const title = item.title ? String(item.title) : id;
    const note = item.note ? String(item.note) : '';
    const status = item.status === 'locked' ? ' · 🔒 key me enable karo'
      : item.status === 'slow' ? ' · slow (4+ min)' : '';
    option.textContent = note ? `${title} — ${note}${status}` : `${title}${status}`;
    option.dataset.provider = String(item.provider || '');
    option.dataset.status = String(item.status || 'works');
    select.append(option);
  }
  select.value = selected && ids.includes(selected) ? selected : ids[0] || '';
}

function allImageModelSelects() {
  return [
    els.imageModelSelect,
    els.studioImageModel,
    els.studioScriptImageModel,
    els.studioImportImageModel,
    els.studioVizImageModel,
    els.composerImageModel,
  ].filter(Boolean);
}

function allStudioImageProviderSelects() {
  return [
    els.studioImageProvider,
    els.studioScriptImageProvider,
    els.studioImportImageProvider,
    els.studioVizImageProvider,
  ].filter(Boolean);
}

function syncAllImageModelSelects(selected) {
  const val = selected || settings.mediaModels.image || 'black-forest-labs/flux.2-klein-4b';
  for (const sel of allImageModelSelects()) {
    fillMediaSelect(sel, mediaCatalog.image, val, MEDIA_FALLBACK.image);
  }
  renderComposerImageMenu();
}

function syncAllStudioProviderSelects(prov) {
  const val = prov && prov !== 'auto' ? prov : '';
  for (const sel of allStudioImageProviderSelects()) {
    if ([...sel.options].some((o) => o.value === val)) sel.value = val;
  }
}

// Catalog me se ek model entry (provider/status samet).
function mediaModelEntry(kind, id) {
  const list = kind === 'video' ? mediaCatalog.video : mediaCatalog.image;
  return (Array.isArray(list) ? list : []).find((item) => String(item.id) === String(id)) || null;
}

// Model chunte hi uska provider bhi switch ho jata hai (Agnes/NVIDIA/Arena…).
function applyModelProvider(kind, id) {
  const entry = mediaModelEntry(kind, id);
  const provider = String(entry?.provider || '').trim();
  if (!provider || provider === 'auto') return;
  if (kind === 'image') {
    if (els.imageProviderSelect) els.imageProviderSelect.value = provider;
    settings.imageProvider = provider;
    settings.imageProviderManual = true;
  } else {
    if (els.videoProviderSelect) els.videoProviderSelect.value = provider;
    settings.videoProvider = provider;
  }
}

function bindMediaModelListeners() {
  if (mediaModelListenersReady) return;
  mediaModelListenersReady = true;
  const handleImageModelChange = (val, fromStudio = false) => {
    settings.mediaModels.image = val || 'black-forest-labs/flux.2-klein-4b';
    for (const sel of allImageModelSelects()) {
      if (sel.value !== settings.mediaModels.image) sel.value = settings.mediaModels.image;
    }
    applyModelProvider('image', settings.mediaModels.image);
    const entry = mediaModelEntry('image', settings.mediaModels.image);
    const prov = String(entry?.provider || '').trim();
    if (prov && prov !== 'auto') {
      syncAllStudioProviderSelects(prov);
    } else if (fromStudio) {
      syncAllStudioProviderSelects('');
    }
    saveSettings();
    if (studioState.jobId) {
      syncActiveJobEffectsPatch({ imageModel: settings.mediaModels.image, imageProvider: studioImageProvider() });
    }
    renderComposerImageMenu();
    if (fromStudio) {
      toast(`Image model set: ${entry?.title || settings.mediaModels.image}`);
    }
  };
  for (const sel of [els.imageModelSelect, els.composerImageModel]) {
    sel?.addEventListener('change', () => handleImageModelChange(sel.value, sel === els.composerImageModel));
  }
  for (const sel of [els.studioImageModel, els.studioScriptImageModel, els.studioImportImageModel, els.studioVizImageModel]) {
    sel?.addEventListener('change', () => handleImageModelChange(sel.value, true));
  }
  const handleVideoModelChange = (val, showToast = false) => {
    settings.mediaModels.video = val || 'ltx';
    for (const sel of [els.videoModelSelect, els.composerVideoModel].filter(Boolean)) {
      if (sel.value !== settings.mediaModels.video) sel.value = settings.mediaModels.video;
    }
    applyModelProvider('video', settings.mediaModels.video);
    saveSettings();
    renderComposerVideoMenu();
    if (showToast) {
      const entry = mediaModelEntry('video', settings.mediaModels.video);
      toast(`Mini AI Video model: ${entry?.title || settings.mediaModels.video}`);
    }
  };
  for (const sel of [els.videoModelSelect, els.composerVideoModel]) {
    sel?.addEventListener('change', () => handleVideoModelChange(sel.value, sel === els.composerVideoModel));
  }
}

function syncAllVideoModelSelects(selected) {
  const val = selected || settings.mediaModels.video || 'ltx';
  for (const sel of [els.videoModelSelect, els.composerVideoModel].filter(Boolean)) {
    fillMediaSelect(sel, mediaCatalog.video, val, MEDIA_FALLBACK.video);
  }
  renderComposerVideoMenu();
}

async function loadMediaModels() {
  bindMediaModelListeners();
  try {
    const response = await fetch('/api/media-models', {
      headers: apiHeaders(),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    mediaCatalog = mergeVaultModelsIntoCatalog({
      image: Array.isArray(data.image) ? data.image : MEDIA_FALLBACK.image,
      video: Array.isArray(data.video) ? data.video : MEDIA_FALLBACK.video,
    });
  } catch {
    mediaCatalog = mergeVaultModelsIntoCatalog({ image: MEDIA_FALLBACK.image, video: MEDIA_FALLBACK.video });
  }

  const savedImage = settings.mediaModels.image;
  const savedVideo = settings.mediaModels.video;
  syncAllImageModelSelects(savedImage);
  syncAllVideoModelSelects(savedVideo);
  settings.mediaModels.image = els.imageModelSelect?.value || savedImage || 'black-forest-labs/flux.2-klein-4b';
  settings.mediaModels.video = els.videoModelSelect?.value || savedVideo || DEFAULT_SETTINGS.mediaModels.video;
  const activeEntry = mediaModelEntry('image', settings.mediaModels.image);
  if (activeEntry?.provider && activeEntry.provider !== 'auto') {
    syncAllStudioProviderSelects(activeEntry.provider);
  }
  const activeVidEntry = mediaModelEntry('video', settings.mediaModels.video);
  if (activeVidEntry?.provider && activeVidEntry.provider !== 'auto') {
    settings.videoProvider = activeVidEntry.provider;
    if (els.videoProviderSelect) els.videoProviderSelect.value = activeVidEntry.provider;
  }
  saveSettings();
}

function loadImageElement(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function loadVideoElement(src) {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onloadeddata = () => resolve(video);
    video.onerror = () => resolve(null);
    video.src = src;
    video.load();
  });
}

function waitForAudio(audio) {
  return new Promise((resolve) => {
    if (audio.readyState >= 2) return resolve(true);
    audio.oncanplay = () => resolve(true);
    audio.onerror = () => resolve(false);
    setTimeout(() => resolve(audio.readyState >= 2), 8000);
  });
}

function stylePalette(style) {
  if (style === 'cartoon' || style === 'anime') return ['#20234a', '#7138a6', '#ff8f6b'];
  if (style === 'meme') return ['#161616', '#4b3a00', '#f2c200'];
  return ['#071824', '#12384a', '#b45a2c'];
}

function drawCover(ctx, media, w, h, zoom, offsetX, offsetY) {
  const iw = media.videoWidth || media.naturalWidth || media.width || w;
  const ih = media.videoHeight || media.naturalHeight || media.height || h;
  const scale = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = (w - dw) / 2 + offsetX * w * 0.08;
  const dy = (h - dh) / 2 + offsetY * h * 0.06;
  ctx.drawImage(media, dx, dy, dw, dh);
}

function wrapCaption(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}

function drawCaption(ctx, job, caption, w, h) {
  const isMeme = job.style === 'meme' || job.type === 'meme';
  const fontSize = Math.max(28, Math.round((isMeme ? 0.055 : 0.045) * w));
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (isMeme) {
    ctx.font = `900 ${fontSize}px Impact, "Arial Black", sans-serif`;
    const lines = wrapCaption(ctx, String(caption || '').toUpperCase(), w * 0.88);
    const bandHeight = lines.length * fontSize * 1.15 + 22;
    ctx.fillStyle = 'rgba(0,0,0,0.86)';
    ctx.fillRect(0, h - bandHeight, w, bandHeight);
    lines.forEach((line, index) => {
      const y = h - bandHeight + 16 + fontSize * (index + 0.55) * 1.15;
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#000';
      ctx.strokeText(line, w / 2, y);
      ctx.fillStyle = '#fff';
      ctx.fillText(line, w / 2, y);
    });
    ctx.restore();
    return;
  }

  const gradient = ctx.createLinearGradient(0, h * 0.55, 0, h);
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(1, 'rgba(0,0,0,0.78)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, h * 0.5, w, h * 0.5);

  ctx.font = `700 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
  const lines = wrapCaption(ctx, caption, w * 0.84);
  lines.forEach((line, index) => {
    const y = h - fontSize * (lines.length - index + 0.6) * 1.25 - h * 0.05;
    ctx.lineWidth = Math.max(4, fontSize * 0.14);
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.strokeText(line, w / 2, y);
    ctx.fillStyle = '#fff';
    ctx.fillText(line, w / 2, y);
  });
  ctx.restore();
}

function drawSparkles(ctx, w, h, t, seed) {
  ctx.save();
  for (let i = 0; i < 22; i += 1) {
    const phase = (t * 0.35 + i * 0.137 + seed * 0.01) % 1;
    const x = ((i * 97 + seed * 13) % 1000) / 1000 * w;
    const y = (1 - phase) * h;
    const alpha = Math.sin(phase * Math.PI) * 0.8;
    const size = 2 + (i % 4);
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = '#fff6c8';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGlitch(ctx, canvas, w, h, t, seed) {
  if (Math.floor(t * 1.5 + seed) % 5 !== 0) return;
  ctx.save();
  for (let i = 0; i < 5; i += 1) {
    const sy = ((i * 173 + Math.floor(t * 30) * 31) % h);
    const sh = 8 + (i % 3) * 12;
    const shift = ((i % 2 ? 1 : -1) * (8 + (i % 4) * 6));
    ctx.drawImage(canvas, 0, sy, w, sh, shift, sy, w, sh);
  }
  ctx.fillStyle = 'rgba(255,0,90,0.08)';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawFrame(ctx, canvas, job, scenes, images, clips, w, h, index, local, t) {
  const fx = Array.isArray(job.fx) ? job.fx : [];
  const transitions = Array.isArray(job.transitions) ? job.transitions : ['fade'];
  const palette = stylePalette(job.style);
  const background = ctx.createLinearGradient(0, 0, w, h);
  background.addColorStop(0, palette[0]);
  background.addColorStop(0.55, palette[1]);
  background.addColorStop(1, palette[2]);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  if (fx.includes('shake')) ctx.translate(Math.sin(t * 21) * 5, Math.cos(t * 29) * 5);

  const drawScene = (sceneIndex, alpha, offsetX = 0, zoomBoost = 1) => {
    const media = clips[sceneIndex]?.readyState >= 2 ? clips[sceneIndex] : images[sceneIndex];
    if (!media) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    const zoom = 1.04 + local * (fx.includes('zoom') ? 0.16 : 0.07);
    const pan = fx.includes('pan') ? Math.sin((local + sceneIndex * 0.2) * Math.PI) : 0;
    drawCover(ctx, media, w, h, zoom * zoomBoost, pan + offsetX, Math.cos(local * Math.PI) * 0.3);
    ctx.restore();
  };

  const transitionTime = 0.45;
  if (index > 0 && local < transitionTime) {
    const progress = local / transitionTime;
    drawScene(index - 1, 1 - progress);
    if (transitions.includes('slide')) drawScene(index, progress, 1 - progress);
    else if (transitions.includes('wipe')) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w * progress, h);
      ctx.clip();
      drawScene(index, 1);
      ctx.restore();
    } else if (transitions.includes('zoom')) drawScene(index, progress, 0, 0.92 + progress * 0.08);
    else drawScene(index, progress);
  } else {
    drawScene(index, 1);
  }
  ctx.restore();

  if (fx.includes('sparkle')) drawSparkles(ctx, w, h, t, index + 1);
  if (fx.includes('fade')) {
    const edge = Math.min(local, 1 - local);
    if (edge < 0.12) {
      ctx.fillStyle = `rgba(0,0,0,${(0.12 - edge) / 0.12 * 0.55})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
  drawGlitch(ctx, canvas, w, h, t, index + 1);

  if (job.type === 'song') {
    ctx.save();
    const bars = 34;
    const barWidth = w / (bars * 1.8);
    for (let i = 0; i < bars; i += 1) {
      const amplitude = 12 + Math.abs(Math.sin(t * 4 + i * 0.7)) * (h * 0.06);
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = i % 3 === 0 ? '#ff7ab6' : '#8ad7ff';
      ctx.fillRect((w - bars * barWidth * 1.8) / 2 + i * barWidth * 1.8, h * 0.12 - amplitude / 2, barWidth, amplitude);
    }
    ctx.restore();
  }

  drawCaption(ctx, job, scenes[index]?.caption || job.prompt, w, h);

  const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.fillStyle = '#fff';
  ctx.font = `600 ${Math.max(15, Math.round(w * 0.018))}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText('NOVA STUDIO', w - w * 0.04, h * 0.055);
  ctx.restore();
}

function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  return [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ].find((mime) => MediaRecorder.isTypeSupported(mime)) || '';
}

function queueMediaRender(job) {
  if (!job?.id || mediaRendering.has(job.id)) return;
  mediaRendering.add(job.id);
  renderQueue.push(job);
  if (!renderingQueue) processRenderQueue();
}

async function processRenderQueue() {
  renderingQueue = true;
  while (renderQueue.length) {
    const job = renderQueue.shift();
    try {
      await renderJobVideo(job);
    } catch (err) {
      const message = String(err?.message || err).slice(0, 500);
      try {
        await fetch(`/api/media-jobs/${encodeURIComponent(job.id)}/error`, {
          method: 'POST',
          headers: apiHeaders(),
          body: JSON.stringify({ error: message }),
        });
        await loadMediaJobs();
      } catch {
        /* keep the local card visible */
      }
      toast(`Video render failed: ${message}`);
    } finally {
      mediaRendering.delete(job.id);
    }
  }
  renderingQueue = false;
}

async function renderJobVideo(job) {
  if (typeof MediaRecorder === 'undefined') throw new Error('Ye browser MediaRecorder support nahi karta — Chrome ya Edge use karein.');
  const mime = pickRecorderMime();
  if (!mime) throw new Error('Browser me WebM recorder available nahi hai — Chrome ya Edge use karein.');

  const scenes = Array.isArray(job.scenes) ? job.scenes : [];
  if (!scenes.length) throw new Error('Video ke liye koi scene nahi mila.');

  const ratio = job.ratio === '9:16' ? '9:16' : '16:9';
  // WebView2 me 1280x720 @24fps MediaRecorder kabhi-kabhi renderer ko crash karta tha.
  const w = ratio === '9:16' ? 540 : 960;
  const h = ratio === '9:16' ? 960 : 540;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  await markBrowserRender(job);
  await updateJobStatus(job, 'rendering', `Assets load ho rahe hain (${ratio})…`, 76);
  const imageSrcs = scenes.map((scene) => `/workspace/${String(scene.image || '').replace(/\\/g, '/')}`);
  const clipSrcs = scenes.map((scene) => (scene.video ? `/workspace/${String(scene.video).replace(/\\/g, '/')}` : null));
  const images = await Promise.all(imageSrcs.map((src) => (src.includes('undefined') ? Promise.resolve(null) : loadImageElement(src))));
  const clips = await Promise.all(clipSrcs.map((src) => (src ? loadVideoElement(src) : Promise.resolve(null))));
  if (!images.some(Boolean)) throw new Error('Scene images load nahi hui — server ya files check karein.');

  let audio = null;
  let mediaStream = null;
  if (job.audioPath) {
    audio = new Audio(`/workspace/${String(job.audioPath).replace(/\\/g, '/')}`);
    audio.preload = 'auto';
    const ready = await waitForAudio(audio);
    if (ready) {
      // WebAudio graph ke jagah direct captureStream — WebView2 me zyada stable.
      try { mediaStream = audio.captureStream ? audio.captureStream() : null; } catch { mediaStream = null; }
    } else {
      audio = null;
    }
  }

  const stream = canvas.captureStream(15);
  mediaStream?.getAudioTracks().forEach((track) => stream.addTrack(track));
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: ratio === '9:16' ? 1_800_000 : 2_400_000,
  });
  const chunks = [];
  const finished = new Promise((resolve, reject) => {
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size) chunks.push(event.data);
    };
    recorder.onerror = (event) => reject(event.error || new Error('Recorder failed.'));
    recorder.onstop = () => resolve();
  });

  const targetDurationMs = (Number(job.durationSeconds) || 0) * 1000;
  const clipMs = targetDurationMs > 0
    ? targetDurationMs / Math.max(1, scenes.length)
    : Math.max(2000, Math.min(10000, Number(job.clipSeconds) || 4)) * 1000;
  const totalMs = targetDurationMs > 0 ? targetDurationMs : scenes.length * clipMs;
  const fps = 15;
  const started = performance.now();
  let lastReport = 0;

  await updateJobStatus(job, 'rendering', `Rendering · ${scenes.length} scenes · ${ratio}`, 78);
  recorder.start(500);
  if (audio) {
    audio.currentTime = 0;
    audio.play().catch(() => {});
  }
  clips.forEach((clip) => clip?.play().catch(() => {}));

  const hardDeadline = totalMs + 60_000;
  const timer = setInterval(() => {
    const rawElapsed = performance.now() - started;
    const elapsed = Math.min(totalMs, rawElapsed);
    const t = elapsed / 1000;
    const index = Math.min(scenes.length - 1, Math.floor(elapsed / clipMs));
    const local = Math.min(1, (elapsed - index * clipMs) / clipMs);
    drawFrame(ctx, canvas, job, scenes, images, clips, w, h, index, local, t);

    if (elapsed - lastReport > 2000) {
      lastReport = elapsed;
      const percent = 78 + Math.round((elapsed / totalMs) * 21);
      updateJobStatus(job, 'rendering', `Rendering scene ${index + 1}/${scenes.length} · ${ratio}`, percent);
    }
    if (cancelledJobs.has(job.id)) {
      clearInterval(timer);
      audio?.pause();
      clips.forEach((clip) => clip?.pause());
      recorder.stop();
    } else if (rawElapsed >= hardDeadline) {
      clearInterval(timer);
      updateJobStatus(job, 'rendering', 'Render timeout — partial video save ho raha hai…', 98);
      recorder.stop();
    } else if (elapsed >= totalMs) {
      clearInterval(timer);
      recorder.stop();
    }
  }, 1000 / fps);

  await finished;
  if (cancelledJobs.has(job.id)) {
    audio?.pause();
    clips.forEach((clip) => clip?.pause());
    mediaStream?.getTracks().forEach((track) => track.stop());
    stream.getTracks().forEach((track) => track.stop());
    return;
  }
  audio?.pause();
  clips.forEach((clip) => clip?.pause());
  mediaStream?.getTracks().forEach((track) => track.stop());
  stream.getTracks().forEach((track) => track.stop());

  const blob = new Blob(chunks, { type: mime.split(';')[0] || 'video/webm' });
  if (!blob.size) throw new Error('Recorder ne koi data nahi diya.');
  await updateJobStatus(job, 'rendering', 'Final video save ho raha hai…', 99);
  const response = await fetch(`/api/media-jobs/${encodeURIComponent(job.id)}/render`, {
    method: 'POST',
    headers: {
      'content-type': blob.type || 'video/webm',
      'x-media-extension': 'webm',
    },
    body: blob,
  });
  const done = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(done.error || 'Final video save nahi hua.');
  applyJobUpdate(done);
}

function patchAssistant(chat, assistant) {
  if (activeId !== chat.id) return;
  const index = chat.messages.indexOf(assistant);
  if (index === -1) return;

  const node = els.messages.querySelector(`.msg.ai[data-index="${index}"]`);
  if (!node) return;

  const oldMeta = node.querySelector('.msg-meta');
  if (oldMeta) oldMeta.replaceWith(metaRow(assistant, index === chat.messages.length - 1));

  const oldBanner = node.querySelector('.nova-work-banner');
  const newBanner = workStatusBannerEl(assistant);
  if (newBanner) {
    if (oldBanner) oldBanner.replaceWith(newBanner);
    else {
      const mRow = node.querySelector('.msg-meta');
      if (mRow) mRow.insertAdjacentElement('afterend', newBanner);
    }
  } else if (oldBanner) {
    oldBanner.remove();
  }

  if (assistant.sources?.length && !node.querySelector('.sources')) {
    const meta = node.querySelector('.msg-meta');
    meta.insertAdjacentElement('afterend', sourcesEl(assistant.sources));
  }

  if (assistant.reasoning && !node.querySelector('.reasoning')) {
    const body = node.querySelector('.body');
    body.insertAdjacentElement('beforebegin', reasoningEl(assistant.reasoning, true));
  }
  const reasoningBody = node.querySelector('.reasoning-body');
  if (reasoningBody) reasoningBody.textContent = assistant.reasoning;

  const body = node.querySelector('.body');
  if (!body) return;

  const hasTrace =
    assistant.steps?.length || assistant.tools?.length || assistant.agentFiles?.length || assistant.agentImages?.length;
  const oldTrace = node.querySelector('.agent-trace');
  if (hasTrace) {
    const open = oldTrace ? oldTrace.open : Boolean(assistant.streaming);
    const fresh = agentTraceEl(assistant, open);
    if (oldTrace) oldTrace.replaceWith(fresh);
    else body.insertAdjacentElement('beforebegin', fresh);
  } else if (oldTrace) {
    oldTrace.remove();
  }

  if (assistant.pending) {
    body.innerHTML = '<span class="typing-dots"><i></i><i></i><i></i></span>';
    return;
  }
  if (assistant.streaming) {
    body.classList.add('streaming');
    body.innerHTML = `${escapeHtml(assistant.content)}<span class="cursor"></span>`;
  } else if (assistant.error) {
    body.classList.remove('streaming');
    body.classList.add('msg-error');
    body.textContent = assistant.error;
  } else {
    body.classList.remove('streaming');
    body.innerHTML = renderMarkdown(assistant.content);
  }
}

function schedulePaint(chat, assistant) {
  if (paintQueued) return;
  paintQueued = true;
  requestAnimationFrame(() => {
    paintQueued = false;
    patchAssistant(chat, assistant);
    scrollToBottom();
  });
}

function stopStream() {
  if (!stream) return;
  els.stopBtn.hidden = true;
  stream.controller.abort();
}

function regenerate() {
  const chat = activeChat();
  if (!chat || busy()) return;

  let lastUser = -1;
  for (let i = chat.messages.length - 1; i >= 0; i -= 1) {
    if (chat.messages[i].role === 'user') {
      lastUser = i;
      break;
    }
  }
  if (lastUser === -1) return;

  const previous = chat.messages[lastUser + 1];
  const lastUserObj = chat.messages[lastUser];
  const prompt = lastUserObj.content;
  const priorMessages = chat.messages.slice(0, lastUser + 1);
  chat.messages = priorMessages;
  touch(chat);
  renderMessages();

  const hasAudio = Boolean(lastUserObj?.mediaFiles?.some((m) => m.kind === 'audio' || m.kind === 'video'));
  if (previous?.kind === 'image') generateImage(chat, prompt);
  else if (previous?.kind === 'video') generateVideo(chat, prompt, lastUserObj?.images?.[0] || '');
  else if (wantsSunoSongRequest(prompt, hasAudio, priorMessages) || wantsVideoRequest(prompt, hasAudio) || Boolean(previous?.steps?.length) || (codingEnabled && !isPureCreativeWritingPrompt(prompt) && !isConversationalQuestionOrChat(prompt))) {
    runAgent(chat);
  } else {
    runChat(chat);
  }
}

/* ------------------------------- attachments ------------------------------- */

async function downscaleImage(file, maxSide = 900) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.85);
}

const TEXT_EXT = /\.(txt|md|markdown|json|csv|tsv|js|jsx|ts|tsx|py|rb|go|rs|java|c|h|cpp|cs|php|html|css|scss|yml|yaml|toml|ini|sh|bat|sql|log)$/i;

async function addFiles(fileList) {
  const files = [...fileList];
  for (const file of files) {
    if (attachments.length >= 6) {
      toast('Up to 6 attachments per message');
      break;
    }
    const base = { id: uid(), name: file.name };

    if (file.type.startsWith('image/')) {
      try {
        const dataUrl = await downscaleImage(file);
        attachments.push({ ...base, kind: 'image', dataUrl, size: dataUrl.length });
      } catch {
        toast(`Could not read ${file.name}`);
      }
      continue;
    }

    const looksText = file.type.startsWith('text/') || TEXT_EXT.test(file.name) || file.type === 'application/json';
    if (looksText && file.size <= 400_000) {
      const text = await file.text();
      attachments.push({ ...base, kind: 'text', text: text.slice(0, 120_000), size: text.length });
      continue;
    }

    const isAudio = file.type.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(file.name);
    if (isAudio && file.size <= 80 * 1024 * 1024) {
      attachments.push({ ...base, kind: 'audio', blob: file, size: file.size });
      continue;
    }

    const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/i.test(file.name);
    if (isVideo && file.size <= 250 * 1024 * 1024) {
      attachments.push({ ...base, kind: 'video', blob: file, size: file.size });
      continue;
    }

    toast(`${file.name}: unsupported (text, images, video or MP3 audio only)`);
  }
  renderAttachments();
  syncComposer();
}

/* ---------------------------------- voice ---------------------------------- */

function toggleMic() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    toast('Voice input is not supported in this browser');
    return;
  }
  if (recognition?.listening) {
    recognition.stop();
    return;
  }

  const instance = new Recognition();
  instance.lang = navigator.language || 'en-US';
  instance.interimResults = true;
  instance.continuous = false;
  recognition = instance;
  instance.listening = true;

  const base = els.input.value;
  instance.onresult = (event) => {
    let transcript = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      transcript += event.results[i][0].transcript;
    }
    els.input.value = `${base}${base && !base.endsWith(' ') ? ' ' : ''}${transcript}`;
    autoGrow();
    syncComposer();
  };
  instance.onend = () => {
    instance.listening = false;
    if (recognition === instance) recognition = null;
    syncComposer();
    els.input.focus();
  };
  instance.onerror = () => {
    instance.listening = false;
    if (recognition === instance) recognition = null;
    syncComposer();
  };

  instance.start();
  syncComposer();
}

/* ---------------------------------- misc ---------------------------------- */

function autoGrow() {
  els.input.style.height = 'auto';
  els.input.style.height = `${Math.min(els.input.scrollHeight, 210)}px`;
}

function scrollToBottom(force = false) {
  const nearBottom = els.chat.scrollHeight - els.chat.scrollTop - els.chat.clientHeight < 160;
  if (force || nearBottom) els.chat.scrollTop = els.chat.scrollHeight;
}

let toastTimer = null;
function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2000);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
}

function openMobileSidebar() {
  els.app.classList.add('mobile-open');
  els.scrim.hidden = false;
}

function closeMobileSidebar() {
  els.app.classList.remove('mobile-open');
  els.scrim.hidden = true;
}

function isNarrowLayout() {
  return window.matchMedia('(max-width: 900px)').matches;
}

function showSidebar() {
  if (isNarrowLayout()) openMobileSidebar();
  else els.app.classList.remove('collapsed');
}

function toggleSidebar() {
  if (isNarrowLayout()) {
    if (els.app.classList.contains('mobile-open')) closeMobileSidebar();
    else openMobileSidebar();
    return;
  }
  els.app.classList.toggle('collapsed');
}

function focusChatSearch() {
  showSidebar();
  requestAnimationFrame(() => {
    els.chatSearch.focus();
    els.chatSearch.select();
  });
}

function openSettings(preferredTab = '') {
  els.providerSelect.value = settings.provider || 'nvidia';
  els.baseUrlInput.value = settings.baseUrl || PROVIDERS.nvidia.base;
  els.apiKeyProvider.textContent = String(settings.provider || 'nvidia').toUpperCase();
  els.apiKeyInput.value = settings.apiKeys?.[settings.provider] || '';
  els.imageProviderSelect.value = settings.imageProvider || DEFAULT_SETTINGS.imageProvider;
  els.imageRatioSelect.value = settings.imageRatio || DEFAULT_SETTINGS.imageRatio;
  els.videoProviderSelect.value = settings.videoProvider || DEFAULT_SETTINGS.videoProvider;
  if (els.videoModeSelect) els.videoModeSelect.value = settings.videoCreationMode || 'images';
  els.cfAccountInput.value = settings.mediaCredentials?.cloudflareAccount || '';
  els.cfTokenInput.value = settings.mediaCredentials?.cloudflareToken || '';
  els.hfTokenInput.value = settings.mediaCredentials?.hfToken || '';
  if (els.geminiTokenInput) els.geminiTokenInput.value = settings.mediaCredentials?.geminiToken || '';
  if (els.grokKeyInput) els.grokKeyInput.value = settings.mediaCredentials?.grokKey || '';
  if (els.agnesKeyInput) els.agnesKeyInput.value = settings.mediaCredentials?.agnesKey || '';
  if (els.nvidiaTokenInput) els.nvidiaTokenInput.value = settings.mediaCredentials?.nvidiaToken || '';
  // NVIDIA rotate hoti hai to user nayi key main "API key" field me daalta hai.
  // Dedicated NIM field khali ho to wahi key yahan bhi dikhado — ek hi key dono jagah chalegi.
  if (els.nvidiaTokenInput && !els.nvidiaTokenInput.value && /^nvapi-/i.test(settings.apiKeys?.nvidia || '')) {
    els.nvidiaTokenInput.value = settings.apiKeys.nvidia;
    settings.mediaCredentials = { ...(settings.mediaCredentials || {}), nvidiaToken: settings.apiKeys.nvidia };
    needsSettingsSave = true;
  }
  ensureVaultFromCredentials();
  mediaCatalog = mergeVaultModelsIntoCatalog(mediaCatalog);
  syncAllImageModelSelects(settings.mediaModels.image);
  syncAllVideoModelSelects(settings.mediaModels.video);
  renderMediaVault();
  if (els.mediaVaultBaseUrl && !editingVaultItem && els.mediaVaultProvider) {
    els.mediaVaultBaseUrl.value = VAULT_PROVIDER_META[els.mediaVaultProvider.value]?.baseUrl || '';
  }
  els.videoRatioSelect.value = settings.videoRatio || '16:9';
  els.videoDurationSelect.value = String(settings.videoDuration || 5);
  els.videoLengthSelect.value = String(settings.videoLengthSeconds || 60);
  els.sceneCountSelect.value = settings.videoSceneCount || 'auto';
  els.songPath.value = settings.songPath || '';
  els.lyricsInput.value = settings.lyrics || '';
  const voiceValue = settings.voice || 'auto';
  const voicePresetMap = {
    'gemini:Kore': 'female', 'gemini:Charon': 'male', 'gemini:Puck': 'child',
    'openai:nova': 'female', 'openai:onyx': 'male', 'openai:alloy': 'auto',
  };
  const isKnownPreset = voiceValue === 'auto' || /^(?:male|female|child)(?:_[1-5])?$/i.test(voiceValue);
  const presetValue = isKnownPreset
    ? (voiceValue === 'male' ? 'male_1' : voiceValue === 'female' ? 'female_1' : voiceValue === 'child' ? 'child_1' : voiceValue.toLowerCase())
    : voicePresetMap[voiceValue] || 'custom';
  if (els.voicePreset) els.voicePreset.value = presetValue;
  els.voiceInput.value = presetValue === 'custom' ? voiceValue : '';
  els.narrationToggle.checked = settings.narration !== false;
  if (els.autoModeToggle) els.autoModeToggle.checked = settings.autoMode !== false;
  if (els.soundToggle) els.soundToggle.checked = settings.soundEnabled !== false;
  updateFolderButton();
  els.modelInput.value = settings.customModel || '';
  els.tempInput.value = String(settings.temperature ?? 0.7);
  els.tempValue.textContent = Number(settings.temperature ?? 0.7).toFixed(1);
  els.systemInput.value = settings.system || '';
  els.modelFilter.value = '';
  renderModelList();
  void refreshLocalAiCard();
  void refreshMcpServers();
  const initialTab = typeof preferredTab === 'string' && preferredTab
    ? preferredTab
    : (isLocalUpstreamSelected() ? 'local' : 'api');
  switchSettingsTab(initialTab);
  els.modal.hidden = false;
  if (initialTab === 'api') els.apiKeyInput?.focus();
}

let activeSettingsTab = 'api';
function switchSettingsTab(tab = 'api') {
  activeSettingsTab = tab || 'api';
  for (const btn of document.querySelectorAll('#settingsTabs .settings-tab')) {
    btn.classList.toggle('on', btn.dataset.stab === activeSettingsTab);
  }
  for (const pane of document.querySelectorAll('.settings-pane')) {
    pane.hidden = pane.dataset.stab !== activeSettingsTab;
  }
}

document.querySelectorAll('#settingsTabs .settings-tab').forEach((btn) => {
  btn.addEventListener('click', () => switchSettingsTab(btn.dataset.stab || 'api'));
});

function isLocalUpstreamSelected() {
  if (settings.provider === 'local') return true;
  return /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?(?:\/|$)/i.test(settings.baseUrl || '');
}

function closeSettings() {
  els.modal.hidden = true;
}

async function refreshKeyStatus() {
  const localMode = isLocalUpstreamSelected();
  const hasKey = localMode || Boolean(settings.apiKey) || Boolean(serverConfig.serverKeys?.[settings.provider]);
  const provider = localMode ? 'LOCAL (NO KEY)' : String(settings.provider || 'nvidia').toUpperCase();
  els.statusDot.classList.toggle('ok', hasKey);
  els.statusDot.classList.toggle('bad', !hasKey);
  els.keyLabel.textContent = `${hasKey ? 'Ready' : 'No key'} · ${provider}`;
  els.keyBanner.hidden = hasKey;
}

function renderModelList() {
  const filter = els.modelFilter.value.trim().toLowerCase();
  const list = availableModels.filter((id) => !filter || id.toLowerCase().includes(filter));
  els.modelList.replaceChildren();

  if (!list.length) {
    const empty = document.createElement('p');
    empty.className = 'help';
    empty.style.padding = '10px';
    empty.textContent = availableModels.length
      ? 'No models match that filter.'
      : modelLoadError
        ? `Models load nahi hue: ${modelLoadError}`
        : 'No models loaded. Pehle provider chuno, phir uski API key paste karein.';
    els.modelList.append(empty);
    return;
  }

  for (const id of list) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = `model-row${settings.customModel === id ? ' active' : ''}`;

    const tick = document.createElement('span');
    tick.className = 'tick';
    tick.textContent = settings.customModel === id ? '✓' : '';
    row.append(tick);

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = id;
    name.title = id;
    row.append(name);

    const kind = document.createElement('span');
    kind.className = 'kind';
    kind.textContent = TOP_MODELS.includes(id)
      ? 'top free'
      : /embed|rerank|clip|guard|safety|detector|calibration/i.test(id)
        ? 'utility'
        : /reason|think|omni/i.test(id)
          ? 'reasoning'
          : 'chat';
    row.append(kind);

    row.addEventListener('click', () => {
      settings.customModel = id;
      settings.tier = 'custom';
      els.modelInput.value = id;
      syncActiveModel();
      saveSettings();
      renderModelList();
      renderTiers();
      syncComposer();
      toast(`Model: ${id.split('/').pop()}`);
    });

    els.modelList.append(row);
  }
}

async function loadModels() {
  els.modelCount.textContent = 'Loading…';
  modelLoadError = '';
  try {
    const response = await fetch('/api/models', {
      headers: {
        'x-api-key': settings.apiKey || '',
        'x-provider': settings.provider || 'nvidia',
        'x-upstream-base': settings.baseUrl || PROVIDERS.nvidia.base,
      },
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load models');
    availableModels = (data.models || []).sort((a, b) => {
      const ai = TOP_MODELS.indexOf(a);
      const bi = TOP_MODELS.indexOf(b);
      if (ai !== -1 || bi !== -1) {
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      }
      return a.localeCompare(b);
    });
    els.modelCount.textContent = `${availableModels.length} models`;
  } catch (err) {
    availableModels = [];
    modelLoadError = err.message || 'Could not load models';
    els.modelCount.textContent = 'Load error';
  }

  els.modelOptions.replaceChildren();
  const ids = [...new Set([...availableModels, settings.customModel].filter(Boolean))];
  for (const id of ids) {
    const option = document.createElement('option');
    option.value = id;
    els.modelOptions.append(option);
  }
  renderModelList();
  renderTiers();
  // Daily refresh of latest working models across ALL saved API providers for Chat Box
  void refreshMultiProviderChatModels();
}

async function refreshMultiProviderChatModels(force = false) {
  const dayKey = new Date().toISOString().slice(0, 10);
  const cacheKey = 'nova.dailyMultiChatModels.v1';
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (cached?.dayKey === dayKey && Array.isArray(cached.items) && cached.items.length) {
        window.__multiProviderChatModels = cached.items;
        renderComposerChatMenu();
        return;
      }
    } catch {}
  }
  const providersReq = Object.entries(PROVIDERS).map(([id, meta]) => ({
    id,
    name: { nvidia: 'NVIDIA NIM', groq: 'Groq', openrouter: 'OpenRouter', minimax: 'MiniMax', local: 'Offline 12GB (Local)', custom: 'Custom / Ollama' }[id] || id,
    base: (id === settings.provider ? settings.baseUrl : '') || meta.base,
    key: String(settings.apiKeys?.[id] || (id === settings.provider ? settings.apiKey : '') || '').trim(),
  })).filter((p) => p.base && (p.key || p.id === 'nvidia' || p.id === 'local' || /^https?:\/\/(?:localhost|127\.0\.0\.1)/i.test(p.base)));
  if (!providersReq.length) return;
  try {
    const resp = await fetch('/api/models/multi', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({ providers: providersReq, refresh: force }),
    });
    if (!resp.ok) return;
    const data = await resp.json().catch(() => ({}));
    if (Array.isArray(data.items) && data.items.length) {
      window.__multiProviderChatModels = data.items;
      try { localStorage.setItem(cacheKey, JSON.stringify({ dayKey, items: data.items })); } catch {}
      renderComposerChatMenu();
    }
  } catch { /* ignore transient offline */ }
}

const VAULT_CREDENTIAL_FIELD = {
  nvidia: 'nvidiaToken',
  gemini: 'geminiToken',
  agnes: 'agnesKey',
  huggingface: 'hfToken',
  grok: 'grokKey',
  cloudflare: 'cloudflareToken',
};

function vaultKeysFor(provider, extras = []) {
  const list = Array.isArray(settings.mediaKeyVault?.[provider]) ? settings.mediaKeyVault[provider] : [];
  const raw = [
    ...list.map((entry) => String(entry?.key || '').trim()),
    ...extras.map((v) => String(v || '').trim()),
  ].filter(Boolean);
  return [...new Set(raw)];
}

function maskMediaKey(key) {
  const s = String(key || '').trim();
  if (s.length <= 10) return '••••••';
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

const VAULT_PROVIDER_META = {
  nvidia: { title: 'NVIDIA NIM', baseUrl: 'https://integrate.api.nvidia.com/v1', hint: 'e.g. black-forest-labs/flux.2-klein-4b' },
  gemini: { title: 'Gemini / Google AI', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', hint: 'gemini-2.5-flash-image, imagen-3.0-generate-002' },
  agnes: { title: 'Agnes.ai', baseUrl: 'https://apihub.agnes-ai.com', hint: 'agnes-image-2.5-flash, agnes-video-v2.5' },
  openrouter: { title: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', hint: 'google/gemini-2.5-flash-image, black-forest-labs/flux.2-pro' },
  together: { title: 'Together AI', baseUrl: 'https://api.together.xyz/v1', hint: 'black-forest-labs/FLUX.1-schnell-Free' },
  siliconflow: { title: 'SiliconFlow', baseUrl: 'https://api.siliconflow.cn/v1', hint: 'Kwai-Kolors/Kolors, black-forest-labs/FLUX.1-schnell' },
  fireworks: { title: 'Fireworks AI', baseUrl: 'https://api.fireworks.ai/inference/v1', hint: 'accounts/fireworks/models/flux-1-schnell-fp8' },
  openai: { title: 'OpenAI', baseUrl: 'https://api.openai.com/v1', hint: 'gpt-image-1, dall-e-3' },
  fal: { title: 'Fal.ai', baseUrl: 'https://fal.run', hint: 'fal-ai/flux/schnell, fal-ai/flux-pro' },
  replicate: { title: 'Replicate', baseUrl: 'https://api.replicate.com/v1', hint: 'black-forest-labs/flux-schnell' },
  stability: { title: 'Stability AI', baseUrl: 'https://api.stability.ai/v2beta', hint: 'sd3.5-large, core, ultra' },
  huggingface: { title: 'Hugging Face', baseUrl: 'https://huggingface.co', hint: 'black-forest-labs/FLUX.1-schnell' },
  grok: { title: 'Grok / xAI', baseUrl: 'https://api.x.ai/v1', hint: 'grok-imagine-video-1.5' },
  cloudflare: { title: 'Cloudflare', baseUrl: 'https://api.cloudflare.com/client/v4', hint: '@cf/black-forest-labs/flux-1-schnell' },
  custom: { title: 'Custom API', baseUrl: '', hint: 'Base URL aur model IDs likhein (e.g. flux-schnell)' },
};

let editingVaultItem = null;

function compactVaultPayload() {
  const out = {};
  for (const [provider, arr] of Object.entries(settings.mediaKeyVault || {})) {
    if (!Array.isArray(arr) || !arr.length) continue;
    out[provider] = arr.map((e) => ({
      id: String(e?.id || ''),
      label: String(e?.label || ''),
      key: String(e?.key || '').trim(),
      baseUrl: String(e?.baseUrl || '').trim(),
      kind: String(e?.kind || 'image'),
      models: Array.isArray(e?.models) ? e.models.slice(0, 40) : [],
    })).filter((e) => e.key);
  }
  return out;
}

function detectVaultProviderFromKey(key) {
  const k = String(key || '').trim();
  if (/^nvapi-/i.test(k)) return 'nvidia';
  if (/^AIza[0-9A-Za-z_-]{20,}/.test(k)) return 'gemini';
  if (/^hf_[A-Za-z0-9]{12,}/.test(k)) return 'huggingface';
  if (/^sk-or-v1-/i.test(k)) return 'openrouter';
  if (/^xai-/i.test(k)) return 'grok';
  if (/^r8_[A-Za-z0-9]+/.test(k)) return 'replicate';
  if (/^tgp_v1_/i.test(k)) return 'together';
  return '';
}

async function discoverModelsForVaultEntry(entry, provider) {
  try {
    const response = await fetch('/api/media-vault/discover', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({
        provider,
        key: entry.key,
        baseUrl: entry.baseUrl || VAULT_PROVIDER_META[provider]?.baseUrl || '',
        kind: entry.kind || 'image',
        models: Array.isArray(entry.models) ? entry.models : [],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && Array.isArray(data.models) && data.models.length) {
      entry.models = data.models;
    }
    return data;
  } catch (err) {
    return { ok: false, error: err?.message || 'Discovery failed' };
  }
}

function ensureVaultFromCredentials() {
  if (!settings.mediaKeyVault || typeof settings.mediaKeyVault !== 'object') {
    settings.mediaKeyVault = { ...DEFAULT_SETTINGS.mediaKeyVault };
  }
  for (const p of Object.keys(DEFAULT_SETTINGS.mediaKeyVault)) {
    if (!Array.isArray(settings.mediaKeyVault[p])) settings.mediaKeyVault[p] = [];
  }
  const creds = settings.mediaCredentials || {};
  const seed = (provider, rawKey, label) => {
    const clean = String(rawKey || '').trim();
    if (!clean) return;
    if (!Array.isArray(settings.mediaKeyVault[provider])) settings.mediaKeyVault[provider] = [];
    if (!settings.mediaKeyVault[provider].some((item) => item.key === clean)) {
      settings.mediaKeyVault[provider].push({
        id: `vk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label,
        key: clean,
        baseUrl: VAULT_PROVIDER_META[provider]?.baseUrl || '',
        kind: 'image',
        models: [],
      });
    }
  };
  seed('nvidia', creds.nvidiaToken || (/^nvapi-/i.test(settings.apiKeys?.nvidia || '') ? settings.apiKeys.nvidia : ''), 'NVIDIA Key');
  seed('gemini', creds.geminiToken, 'Gemini Key');
  seed('agnes', creds.agnesKey, 'Agnes Key');
  seed('huggingface', creds.hfToken, 'HF Token');
  seed('grok', creds.grokKey, 'Grok Key');
  if (creds.cloudflareAccount && creds.cloudflareToken) {
    seed('cloudflare', `${creds.cloudflareAccount.trim()}:${creds.cloudflareToken.trim()}`, 'Cloudflare');
  }
}

function syncPrimaryCredentialFromVault(provider) {
  const list = Array.isArray(settings.mediaKeyVault?.[provider]) ? settings.mediaKeyVault[provider] : [];
  const primary = String(list[0]?.key || '').trim();
  if (provider === 'cloudflare') {
    const [acc, tok] = primary.includes(':') ? primary.split(':', 2) : ['', primary];
    settings.mediaCredentials.cloudflareAccount = acc || settings.mediaCredentials.cloudflareAccount || '';
    settings.mediaCredentials.cloudflareToken = tok || '';
    if (els.cfAccountInput && acc) els.cfAccountInput.value = acc;
    if (els.cfTokenInput) els.cfTokenInput.value = tok || '';
    return;
  }
  const field = VAULT_CREDENTIAL_FIELD[provider];
  if (field) settings.mediaCredentials[field] = primary;
  const inputMap = {
    nvidia: els.nvidiaTokenInput,
    gemini: els.geminiTokenInput,
    agnes: els.agnesKeyInput,
    huggingface: els.hfTokenInput,
    grok: els.grokKeyInput,
  };
  if (inputMap[provider]) inputMap[provider].value = primary;
}

function renderMediaVault() {
  if (!els.mediaVaultList) return;
  const items = [];
  for (const [provider, arr] of Object.entries(settings.mediaKeyVault || {})) {
    if (!Array.isArray(arr)) continue;
    const title = VAULT_PROVIDER_META[provider]?.title || provider.toUpperCase();
    arr.forEach((entry, index) => items.push({ provider, title, entry, index }));
  }
  if (els.mediaVaultCount) els.mediaVaultCount.textContent = `${items.length} saved`;
  els.mediaVaultList.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'help';
    empty.textContent = 'Abhi koi extra image/video key save nahi hai — upar se provider chun kar add karein.';
    els.mediaVaultList.append(empty);
    return;
  }
  for (const item of items) {
    const row = document.createElement('div');
    row.className = `media-vault-item${item.index === 0 ? ' active' : ''}`;
    const meta = document.createElement('div');
    meta.className = 'media-vault-meta';
    const badge = document.createElement('span');
    badge.className = 'media-vault-badge';
    badge.textContent = item.title;
    const nameEl = document.createElement('strong');
    nameEl.textContent = item.entry.label || `${item.title} #${item.index + 1}`;
    const mask = document.createElement('code');
    mask.textContent = maskMediaKey(item.entry.key);
    meta.append(badge, nameEl, mask);
    const modelCount = Array.isArray(item.entry.models) ? item.entry.models.length : 0;
    if (modelCount > 0) {
      const mc = document.createElement('span');
      mc.className = 'media-vault-active';
      mc.textContent = `${modelCount} models`;
      meta.append(mc);
    }
    if (item.index === 0) {
      const act = document.createElement('span');
      act.className = 'media-vault-active';
      act.textContent = 'Active #1';
      meta.append(act);
    }
    const actions = document.createElement('div');
    actions.className = 'media-vault-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'ghost-btn';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => {
      editingVaultItem = { provider: item.provider, index: item.index, id: item.entry.id };
      if (els.mediaVaultProvider) els.mediaVaultProvider.value = item.provider;
      if (els.mediaVaultLabel) els.mediaVaultLabel.value = item.entry.label || '';
      if (els.mediaVaultKey) els.mediaVaultKey.value = item.entry.key || '';
      if (els.mediaVaultBaseUrl) els.mediaVaultBaseUrl.value = item.entry.baseUrl || VAULT_PROVIDER_META[item.provider]?.baseUrl || '';
      if (els.mediaVaultModels) {
        const modelIds = (item.entry.models || []).map((m) => (typeof m === 'string' ? m : m?.id)).filter(Boolean);
        els.mediaVaultModels.value = modelIds.join(', ');
      }
      if (els.mediaVaultKind) els.mediaVaultKind.value = item.entry.kind || 'image';
      if (els.mediaVaultAddBtn) els.mediaVaultAddBtn.textContent = '✓ Update Key & Models';
      els.mediaVaultProvider?.focus();
    });
    actions.append(editBtn);

    const scanBtn = document.createElement('button');
    scanBtn.type = 'button';
    scanBtn.className = 'ghost-btn';
    scanBtn.textContent = 'Scan';
    scanBtn.addEventListener('click', async () => {
      scanBtn.disabled = true;
      scanBtn.textContent = 'Scanning…';
      const info = await discoverModelsForVaultEntry(item.entry, item.provider);
      saveSettings();
      renderMediaVault();
      await syncMediaCredentials();
      scanBtn.disabled = false;
      scanBtn.textContent = 'Scan';
      const count = Array.isArray(item.entry.models) ? item.entry.models.length : 0;
      toast(count ? `${item.title}: ${count} models list me add ho gaye!` : (info?.error || 'Koi naya model detect nahi hua — Model ID field me manually bhi likh sakte hain.'));
    });
    actions.append(scanBtn);

    if (item.index > 0) {
      const useBtn = document.createElement('button');
      useBtn.type = 'button';
      useBtn.className = 'ghost-btn';
      useBtn.textContent = 'Use #1';
      useBtn.addEventListener('click', async () => {
        const arr = settings.mediaKeyVault[item.provider];
        const [picked] = arr.splice(item.index, 1);
        arr.unshift(picked);
        syncPrimaryCredentialFromVault(item.provider);
        saveSettings();
        renderMediaVault();
        await syncMediaCredentials();
        toast(`${item.title}: Key #1 updated`);
      });
      actions.append(useBtn);
    }
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'ghost-btn';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      const arr = settings.mediaKeyVault[item.provider] || [];
      arr.splice(item.index, 1);
      if (editingVaultItem?.id === item.entry.id) {
        editingVaultItem = null;
        if (els.mediaVaultAddBtn) els.mediaVaultAddBtn.textContent = '+ Save & Fetch Models';
      }
      syncPrimaryCredentialFromVault(item.provider);
      saveSettings();
      renderMediaVault();
      await syncMediaCredentials();
      toast(`${item.title} key removed`);
    });
    actions.append(delBtn);
    row.append(meta, actions);
    els.mediaVaultList.append(row);
  }
}

function apiHeaders() {
  const creds = settings.mediaCredentials || {};
  // User aksar key ko "API key" field me daalta hai (apiKeys.nvidia).
  // NIM calls ke liye use bhi x-nvidia-key bhejo, taaki dedicated field khali ho tab bhi key kaam kare.
  const nvidiaKeys = vaultKeysFor('nvidia', [creds.nvidiaToken, settings.apiKeys?.nvidia]);
  const geminiKeys = vaultKeysFor('gemini', [creds.geminiToken]);
  const agnesKeys = vaultKeysFor('agnes', [creds.agnesKey]);
  const grokKeys = vaultKeysFor('grok', [creds.grokKey]);
  const hfKeys = vaultKeysFor('huggingface', [creds.hfToken]);
  const cfCombo = (creds.cloudflareAccount && creds.cloudflareToken)
    ? `${String(creds.cloudflareAccount).trim()}:${String(creds.cloudflareToken).trim()}`
    : '';
  const cloudflareKeys = vaultKeysFor('cloudflare', cfCombo ? [cfCombo] : []);
  const nvidiaKey = nvidiaKeys[0] || '';
  const vaultHeader = {};
  for (const [p, arr] of Object.entries(settings.mediaKeyVault || {})) {
    if (!Array.isArray(arr) || !arr.length) continue;
    vaultHeader[p] = arr.map((e) => ({
      label: String(e?.label || '').slice(0, 40),
      key: String(e?.key || '').trim(),
      baseUrl: String(e?.baseUrl || '').trim(),
      kind: String(e?.kind || 'image'),
      models: Array.isArray(e?.models)
        ? e.models.slice(0, 20).map((m) => (typeof m === 'string' ? m : { id: m.id, title: m.title, kind: m.kind, baseUrl: m.baseUrl }))
        : [],
    })).filter((e) => e.key);
  }
  return {
    'content-type': 'application/json',
    'x-api-key': settings.apiKey || '',
    'x-provider': settings.provider || 'nvidia',
    'x-upstream-base': settings.baseUrl || PROVIDERS.nvidia.base,
    'x-image-model': String(settings.mediaModels?.image || 'black-forest-labs/flux.2-klein-4b'),
    'x-image-provider': String(studioImageProvider() || settings.imageProvider || 'nvidia'),
    'x-video-model': String(settings.mediaModels?.video || 'ltx'),
    'x-video-provider': String(settings.videoProvider || 'auto'),
    // Agnes / NVIDIA / Custom keys browser se server ko har request me jaati hain (plus full multi-key vault header).
    'x-agnes-key': agnesKeys[0] || '',
    'x-nvidia-key': nvidiaKey,
    'x-gemini-key': geminiKeys[0] || '',
    'x-grok-key': grokKeys[0] || '',
    'x-media-keys': JSON.stringify({
      nvidia: nvidiaKeys,
      gemini: geminiKeys,
      agnes: agnesKeys,
      grok: grokKeys,
      huggingface: hfKeys,
      cloudflare: cloudflareKeys,
    }),
    'x-media-vault': JSON.stringify(vaultHeader).slice(0, 24000),
  };
}

function defaultDate() {
  const d = new Date(Date.now() + 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatWhen(ms) {
  if (!Number.isFinite(ms)) return 'Manual only';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

function buildYouTubePrompt() {
  const date = els.scheduleDate.value;
  const time = els.scheduleTime.value;
  if (!date || !time) return '';

  const publish = new Date(`${date}T${time}:00`);
  const iso = publish.toISOString();
  const file = els.videoFile.value.trim() || '(path not given — search the allowed folder for the video)';
  const topic = els.videoTopic.value.trim() || 'infer the topic from the video';
  const slug = `${date}-youtube-package`;

  return [
    'You are a YouTube upload-preparation agent. Finish the whole package, not just a plan.',
    `Publish slot: ${date} ${time} (local time), ISO ${iso}.`,
    `Video file: ${file}. Topic/niche: ${topic}.`,
    'Steps:',
    '1. List the allowed folder and locate the video file. If it is missing, say so clearly and stop.',
    '2. Write an SEO title under 60 characters, a description with timestamps/chapters, 12–15 hashtags, 20 tags, a category and a thumbnail idea.',
    `3. Save the complete metadata package as youtube/${slug}.md inside the allowed folder.`,
    '4. Generate youtube_upload.py using google-api-python-client with OAuth. It must set privacyStatus="private" and publishAt to the ISO slot above, then call videos.insert so YouTube schedules the video.',
    '5. Add a short README with the exact OAuth setup steps and the command to run the script.',
    'Do NOT claim the video was uploaded. Report exactly which files you created and the remaining OAuth step the user must complete.',
  ].join('\n');
}

function syncScheduleForm() {
  const isYouTube = els.scheduleWorkflow.value === 'youtube';
  els.youtubeFields.hidden = !isYouTube;
  els.scheduleDateLabel.textContent = isYouTube ? 'Publish date *' : 'Run date *';

  if (isYouTube) {
    const prompt = buildYouTubePrompt();
    if (prompt) els.schedulePrompt.value = prompt;
    els.schedulePrompt.dataset.auto = 'youtube';
  } else if (els.schedulePrompt.dataset.auto === 'youtube') {
    els.schedulePrompt.value = '';
    els.schedulePrompt.dataset.auto = '';
  }
}

function openSchedule() {
  if (!els.scheduleDate.value) els.scheduleDate.value = defaultDate();
  if (!els.scheduleTime.value) els.scheduleTime.value = '09:00';
  syncScheduleForm();
  els.scheduleModal.hidden = false;
  loadSchedules();
  els.scheduleDate.focus();
}

function closeSchedule() {
  els.scheduleModal.hidden = true;
}

function renderJobs(tasks, container, kind) {
  container.replaceChildren();
  if (!tasks.length) {
    const empty = document.createElement('p');
    empty.className = 'help';
    empty.textContent = kind === 'bot' ? 'Abhi koi bot nahi hai.' : 'Abhi koi task scheduled nahi hai.';
    container.append(empty);
    return;
  }

  const base = kind === 'bot' ? '/api/bots' : '/api/schedules';

  for (const task of tasks) {
    const item = document.createElement('div');
    item.className = 'job-item';

    const title = document.createElement('div');
    title.className = 'job-title';
    const name = document.createElement('span');
    name.textContent = `${kind === 'bot' ? '🤖' : '🕒'} ${task.name}`;
    const status = document.createElement('span');
    status.className = 'badge';
    status.textContent = task.lastStatus === 'error' ? 'Failed' : task.lastStatus === 'ok' ? 'Done' : task.enabled ? 'Armed' : 'Off';
    title.append(name, status);

    const meta = document.createElement('div');
    meta.className = 'job-meta';
    meta.textContent = `${formatWhen(task.nextRun)} · ${task.repeat}${task.rootDir ? ` · ${task.rootDir}` : ''}`;
    item.append(title, meta);

    if (task.lastOutput) {
      const out = document.createElement('div');
      out.className = 'job-meta';
      out.textContent = task.lastOutput.slice(0, 180);
      item.append(out);
    }

    const actions = document.createElement('div');
    actions.className = 'job-actions';

    const run = document.createElement('button');
    run.type = 'button';
    run.textContent = 'Run now';
    run.addEventListener('click', async () => {
      toast('Running…');
      await fetch(`${base}/${task.id}/run`, { method: 'POST', headers: apiHeaders() });
      await (kind === 'bot' ? loadBots() : loadSchedules());
      toast('Run finished');
    });

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = task.enabled ? 'Pause' : 'Resume';
    toggle.addEventListener('click', async () => {
      await fetch(`${base}/${task.id}`, {
        method: 'PATCH',
        headers: apiHeaders(),
        body: JSON.stringify({ enabled: !task.enabled }),
      });
      await (kind === 'bot' ? loadBots() : loadSchedules());
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'danger';
    del.textContent = 'Delete';
    del.addEventListener('click', async () => {
      if (!confirm(`Delete "${task.name}"?`)) return;
      await fetch(`${base}/${task.id}`, { method: 'DELETE', headers: apiHeaders() });
      await (kind === 'bot' ? loadBots() : loadSchedules());
    });

    actions.append(run, toggle, del);
    item.append(actions);
    container.append(item);
  }
}

async function loadSchedules() {
  try {
    const response = await fetch('/api/schedules');
    const data = await response.json();
    renderJobs(data.tasks || [], els.scheduledList, 'schedule');
  } catch {
    /* keep existing view */
  }
}

async function saveNewSchedule() {
  const date = els.scheduleDate.value;
  const time = els.scheduleTime.value;
  if (!date || !time) {
    toast('Pehle date aur time bharo');
    els.scheduleDate.focus();
    return;
  }

  const isYouTube = els.scheduleWorkflow.value === 'youtube';
  const slot = new Date(`${date}T${time}:00`);
  const lead = isYouTube ? Math.max(0, Number(els.leadMinutes.value) || 0) : 0;
  const runAt = new Date(slot.getTime() - lead * 60_000);
  const prompt = els.schedulePrompt.value.trim();
  if (!prompt) {
    toast('Master prompt likho');
    els.schedulePrompt.focus();
    return;
  }

  const name = els.scheduleName.value.trim() || (isYouTube ? `YouTube · ${date} ${time}` : `Task · ${date} ${time}`);
  const response = await fetch('/api/schedules', {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({
      name,
      prompt,
      workflow: els.scheduleWorkflow.value,
      model: settings.customModel || '',
      runAt: runAt.toISOString(),
      repeat: els.scheduleRepeat.value,
      enabled: true,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    toast(data.error || 'Could not schedule');
    return;
  }

  closeSchedule();
  await loadSchedules();
  toast(isYouTube ? `Scheduled · agent ${lead}m pehle chalega` : 'Task scheduled');
}

function nativeRequest(type, extra = {}) {
  return new Promise((resolve) => {
    if (!window.chrome?.webview?.postMessage) {
      resolve(null);
      return;
    }
    const requestId = `native_${Date.now()}_${++nativeRequestSeq}`;
    nativeRequests.set(requestId, resolve);
    window.chrome.webview.postMessage({ type, requestId, ...extra });
  });
}

if (window.chrome?.webview?.addEventListener) {
  window.chrome.webview.addEventListener('message', (event) => {
    const data = event.data || {};
    if (!data.requestId || !nativeRequests.has(data.requestId)) return;
    const resolve = nativeRequests.get(data.requestId);
    nativeRequests.delete(data.requestId);
    resolve(data);
  });
}

function folderOf(filePath) {
  const clean = String(filePath || '').replace(/^"|"$/g, '');
  const cut = Math.max(clean.lastIndexOf('\\'), clean.lastIndexOf('/'));
  return cut > 0 ? clean.slice(0, cut) : clean;
}

function updateFolderButton() {
  if (!els.folderBtnText) return;
  const folder = settings.codingFolder || '';
  const short = folder.split(/[\\/]/).filter(Boolean).pop() || '';
  els.folderBtnText.textContent = short || 'Coding folder';
  els.folderBtn.title = folder ? `Coding folder: ${folder}` : 'Choose coding folder';
}

async function allowFolderPath(folderPath, options = {}) {
  const response = await fetch('/api/folders', {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({ path: folderPath }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Folder allow nahi hua');
  allowedFolders = data.folders || allowedFolders;
  if (options.selectCoding) {
    settings.codingFolder = data.added || folderPath;
    settings.modes.agent = true;
    settings.modes.imagine = false;
    settings.modes.video = false;
    saveSettings();
    renderModes();
  }
  if (els.botFolderPath) els.botFolderPath.value = '';
  await loadFolders();
  if (data.added && els.botRoot) els.botRoot.value = data.added;
  if (!options.quiet) {
    toast(options.selectCoding ? 'Coding folder set · Agent mode ON — ab code yahin save hoga' : 'Folder allowed');
  }
  return data.added || folderPath;
}

async function chooseCodingFolder() {
  const result = await nativeRequest('choose-folder', { initialPath: settings.codingFolder || '' });
  if (!result) {
    if (els.botFolderPath) els.botFolderPath.focus();
    toast('Desktop app me folder picker available hai. Yahan path type karein.');
    return;
  }
  if (result.cancelled || !result.path) return;
  try {
    await allowFolderPath(result.path, { selectCoding: true });
  } catch (err) {
    toast(err.message || 'Folder set nahi hua');
  }
}

async function chooseNativeFile(input, multiple = false) {
  const result = await nativeRequest(multiple ? 'choose-files' : 'choose-file', {});
  if (!result) {
    input.focus();
    toast('Desktop app me file picker available hai. Yahan path type karein.');
    return;
  }
  const paths = result.paths || (result.path ? [result.path] : []);
  if (!paths.length) return;
  input.value = multiple ? paths.join('\n') : paths[0];
  input.dispatchEvent(new Event('input', { bubbles: true }));
  for (const filePath of paths) {
    const parent = folderOf(filePath);
    if (parent) await allowFolderPath(parent, { quiet: true }).catch(() => {});
  }
}

async function loadFolders() {
  try {
    const response = await fetch('/api/folders');
    const data = await response.json();
    allowedFolders = data.folders || [];
  } catch {
    allowedFolders = [];
  }
  if (settings.codingFolder && !allowedFolders.includes(settings.codingFolder)) {
    settings.codingFolder = '';
    saveSettings();
  }
  updateFolderButton();

  els.botRoot.replaceChildren();
  for (const folder of allowedFolders) {
    const option = document.createElement('option');
    option.value = folder;
    option.textContent = folder;
    els.botRoot.append(option);
  }
  if (settings.codingFolder) els.botRoot.value = settings.codingFolder;

  els.folderList.replaceChildren();
  for (const folder of allowedFolders) {
    const item = document.createElement('div');
    item.className = 'folder-item';
    const label = document.createElement('span');
    label.textContent = folder;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'ghost-btn';
    remove.textContent = 'Remove';
    remove.addEventListener('click', async () => {
      try {
        const response = await fetch('/api/folders', {
          method: 'DELETE',
          headers: apiHeaders(),
          body: JSON.stringify({ path: folder }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Remove nahi hua');
        if (settings.codingFolder === folder) {
          settings.codingFolder = '';
          saveSettings();
        }
        await loadFolders();
        toast('Folder access hata diya');
      } catch (err) {
        toast(err.message || 'Folder remove nahi hua');
      }
    });
    item.append(label, remove);
    els.folderList.append(item);
  }
}

function openFfmpeg() {
  els.ffmpegModal.hidden = false;
  loadFfmpegStatus();
  loadFfmpegJobs();
}

function closeFfmpeg() {
  els.ffmpegModal.hidden = true;
}

async function loadFfmpegStatus() {
  try {
    const response = await fetch('/api/ffmpeg/status');
    const data = await response.json();
    ffmpegAvailable = Boolean(data.available);
    els.ffmpegStatusText.textContent = ffmpegAvailable
      ? `FFmpeg ready · ${data.version || 'installed'}`
      : 'FFmpeg bundled nahi mila — installer dobara install karein.';
  } catch {
    ffmpegAvailable = false;
    els.ffmpegStatusText.textContent = 'FFmpeg status check nahi hua.';
  }
}

async function loadFfmpegJobs() {
  try {
    const response = await fetch('/api/ffmpeg/jobs');
    const data = await response.json();
    ffmpegJobs = data.jobs || [];
    for (const job of ffmpegJobs) {
      if (['done', 'error'].includes(job.status)) {
        if (ffmpegNotifyReady && !notifiedFfmpegJobs.has(job.id)) {
          notifiedFfmpegJobs.add(job.id);
          playCompletionSound(job.status === 'done' ? 'done' : 'error');
          toast(job.status === 'done' ? 'FFmpeg edit ready' : `FFmpeg edit failed: ${job.error || 'error'}`);
        } else {
          notifiedFfmpegJobs.add(job.id);
        }
      }
    }
    ffmpegNotifyReady = true;
    renderFfmpegJobs();
  } catch {
    /* keep local list */
  }
}

function renderFfmpegJobs() {
  els.ffmpegJobs.replaceChildren();
  if (!ffmpegJobs.length) {
    const empty = document.createElement('p');
    empty.className = 'help';
    empty.textContent = 'Abhi koi editing job nahi hai.';
    els.ffmpegJobs.append(empty);
    return;
  }
  for (const job of ffmpegJobs.slice(0, 8)) {
    const item = document.createElement('div');
    item.className = 'job-item ffmpeg-job';
    const head = document.createElement('div');
    head.className = 'job-title';
    const name = document.createElement('strong');
    name.textContent = `${job.operation} · ${job.status || 'queued'}`;
    const badge = document.createElement('span');
    badge.textContent = `${job.progress || 0}%`;
    head.append(name, badge);
    const step = document.createElement('div');
    step.textContent = job.step || '';
    const bar = document.createElement('div');
    bar.className = 'progress-track';
    const fill = document.createElement('span');
    fill.style.width = `${Math.max(0, Math.min(100, job.progress || 0))}%`;
    bar.append(fill);
    item.append(head, step, bar);
    if (job.status === 'done' && job.outputUrl) {
      const link = document.createElement('a');
      link.href = job.outputUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Open / download edited video';
      item.append(link);
    }
    if (job.status === 'error') {
      const error = document.createElement('div');
      error.className = 'help';
      error.textContent = job.error || 'Editing failed';
      item.append(error);
    }
    if (['queued', 'rendering'].includes(job.status)) {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'ghost-btn';
      cancel.textContent = 'Cancel';
      cancel.addEventListener('click', async () => {
        await fetch(`/api/ffmpeg/jobs/${encodeURIComponent(job.id)}`, { method: 'DELETE' });
        await loadFfmpegJobs();
      });
      item.append(cancel);
    }
    els.ffmpegJobs.append(item);
  }
}

function syncFfmpegOperationFields() {
  const operation = els.ffmpegOperation.value;
  els.ffmpegMergeFields.hidden = operation !== 'merge';
  els.ffmpegAudioFields.hidden = operation !== 'add-audio';
  els.ffmpegStart.closest('.field').hidden = operation !== 'trim';
  els.ffmpegDuration.closest('.field').hidden = operation !== 'trim';
  els.ffmpegWidth.closest('.field').hidden = operation !== 'resize';
  els.ffmpegHeight.closest('.field').hidden = operation !== 'resize';
}

async function runFfmpegJob() {
  if (!ffmpegAvailable) {
    toast('FFmpeg available nahi hai');
    return;
  }
  const operation = els.ffmpegOperation.value;
  const inputs = els.ffmpegMergeInputs.value.split(/\n+/).map((item) => item.trim()).filter(Boolean);
  const input = operation === 'merge' ? inputs[0] : els.ffmpegInput.value.trim();
  if (!input) {
    toast('Source video choose karein');
    return;
  }
  if (operation === 'merge' && inputs.length < 2) {
    toast('Merge ke liye 2 clips choose karein');
    return;
  }
  const payload = {
    operation,
    input,
    inputs,
    audio: els.ffmpegAudioInput.value.trim(),
    outputName: els.ffmpegOutputName.value.trim(),
    outputFolder: els.ffmpegOutputFolder.value.trim(),
    start: Number(els.ffmpegStart.value) || 0,
    duration: Number(els.ffmpegDuration.value) || 0,
    width: Number(els.ffmpegWidth.value) || 0,
    height: Number(els.ffmpegHeight.value) || 0,
    accurate: true,
  };
  const response = await fetch('/api/ffmpeg/jobs', {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.id) {
    toast(data.error || 'Editing job shuru nahi hua');
    return;
  }
  ffmpegJobs.unshift(data);
  renderFfmpegJobs();
  toast('FFmpeg editing shuru ho gaya');
}

function openBots() {
  els.botsModal.hidden = false;
  loadFolders();
  loadBots();
  els.botName.focus();
}

function closeBots() {
  els.botsModal.hidden = true;
}

async function loadBots() {
  try {
    const response = await fetch('/api/bots');
    const data = await response.json();
    renderJobs(data.bots || [], els.botList, 'bot');
  } catch {
    /* keep existing view */
  }
}

async function addNewBot() {
  const name = els.botName.value.trim();
  const prompt = els.botPrompt.value.trim();
  if (!name || !prompt) {
    toast('Bot name aur master prompt likho');
    return;
  }

  const hasDate = Boolean(els.botDate.value);
  const runAt = hasDate ? new Date(`${els.botDate.value}T${els.botTime.value || '09:00'}:00`).toISOString() : null;
  const response = await fetch('/api/bots', {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({
      name,
      prompt,
      model: settings.customModel || '',
      rootDir: els.botRoot.value,
      runAt,
      repeat: els.botRepeat.value,
      enabled: true,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    toast(data.error || 'Could not add bot');
    return;
  }

  els.botName.value = '';
  els.botPrompt.value = '';
  els.botDate.value = '';
  await loadBots();
  toast('Bot added');
}

async function runAllBotsNow() {
  toast('Sab bots chal rahe hain…');
  await fetch('/api/bots/run-all', { method: 'POST', headers: apiHeaders() });
  await loadBots();
  toast('Sab bots ho gaye');
}

async function loadConfig() {
  try {
    const response = await fetch('/api/config');
    if (response.ok) serverConfig = await response.json();
  } catch {
    /* keep fallbacks */
  }
  // Render me sirf provider key env me hai, browser me nahi — to usi provider par switch karo.
  const currentProvider = settings.provider || 'nvidia';
  const browserKey = settings.apiKeys?.[currentProvider];
  const serverKey = serverConfig.serverKeys?.[currentProvider];
  if (!isLocalUpstreamSelected() && !browserKey && !serverKey) {
    const configured = Object.entries(serverConfig.serverKeys || {}).find(
      ([id, ok]) => ok && PROVIDERS[id],
    );
    if (configured) {
      settings.provider = configured[0];
      settings.baseUrl = PROVIDERS[configured[0]].base;
      syncActiveKey();
      saveSettings();
      els.providerSelect.value = settings.provider;
      els.baseUrlInput.value = settings.baseUrl;
      els.apiKeyProvider.textContent = String(settings.provider).toUpperCase();
      els.apiKeyInput.value = '';
    }
  }
  await refreshKeyStatus();
  await loadModels();
}

/* --------------------------------- events --------------------------------- */

els.composer.addEventListener('submit', (event) => {
  event.preventDefault();
  send(els.input.value);
});

els.input.addEventListener('input', () => {
  autoGrow();
  syncComposer();
});

els.input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    send(els.input.value);
  }
});

els.stopBtn.addEventListener('click', stopStream);
els.newChatBtn.addEventListener('click', newChat);
els.brand.addEventListener('click', (event) => {
  event.preventDefault();
  newChat();
});
els.menuBtn.addEventListener('click', toggleSidebar);
els.topSearchBtn.addEventListener('click', focusChatSearch);
els.scrim.addEventListener('click', closeMobileSidebar);
els.collapseBtn.addEventListener('click', toggleSidebar);
els.micBtn.addEventListener('click', toggleMic);

els.modes.addEventListener('click', (event) => {
  const button = event.target.closest('.mode');
  if (!button) return;
  const mode = button.dataset.mode;
  settings.modes[mode] = !settings.modes[mode];

  if (mode === 'video' && settings.modes.video) {
    settings.modes.imagine = false;
    settings.modes.agent = false;
    settings.modes.search = false;
    settings.modes.think = false;
  }
  if (mode === 'imagine' && settings.modes.imagine) {
    settings.modes.search = false;
    settings.modes.think = false;
    settings.modes.agent = false;
    settings.modes.video = false;
  }
  if (mode === 'agent' && settings.modes.agent) {
    settings.modes.imagine = false;
    settings.modes.video = false;
  }
  if ((mode === 'search' || mode === 'think') && settings.modes[mode]) {
    settings.modes.imagine = false;
    settings.modes.video = false;
  }

  saveSettings();
  renderModes();
  els.input.focus();
});

els.suggestions.addEventListener('click', (event) => {
  const suggestion = event.target.closest('.suggestion');
  if (!suggestion) return;
  const mode = suggestion.dataset.mode;
  if (mode === 'search' || mode === 'think' || mode === 'imagine') {
    settings.modes.imagine = mode === 'imagine';
    settings.modes.search = mode === 'search';
    settings.modes.think = mode === 'think';
    settings.modes.agent = mode !== 'imagine';
    settings.modes.video = false;
    saveSettings();
    renderModes();
  }
  send(suggestion.dataset.prompt || '');
});

els.attachBtn.addEventListener('click', () => {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.multiple = true;
  picker.accept = 'image/*,audio/*,text/*,.md,.json,.csv,.js,.ts,.py,.html,.css,.yml,.yaml,.sh,.sql,.mp3,.m4a,.wav,.ogg';
  picker.addEventListener('change', () => addFiles(picker.files));
  picker.click();
});

els.input.addEventListener('paste', (event) => {
  const files = [...(event.clipboardData?.files || [])];
  if (files.length) {
    event.preventDefault();
    addFiles(files);
  }
});

els.chatSearch.addEventListener('input', renderSidebar);

els.modelFilter.addEventListener('input', renderModelList);

els.providerSelect.addEventListener('change', () => {
  const preset = PROVIDERS[els.providerSelect.value];
  if (!preset) return;

  syncActiveModel();
  settings.provider = els.providerSelect.value;
  settings.baseUrl = preset.base;
  settings.customModel = settings.providerModels[settings.provider] || preset.model || '';
  settings.tier = settings.customModel ? 'custom' : 'auto';
  syncActiveKey();

  els.baseUrlInput.value = settings.baseUrl;
  els.apiKeyProvider.textContent = settings.provider.toUpperCase();
  els.apiKeyInput.value = settings.apiKey;
  els.modelInput.value = settings.customModel || '';
  saveSettings();
  renderTiers();
  syncComposer();
  refreshKeyStatus();
  loadModels();
  toast(`${settings.provider.toUpperCase()} key field ready`);
});

els.composerImageBtn?.addEventListener('click', (event) => {
  event.stopPropagation();
  const willOpen = Boolean(els.composerImageMenu?.hidden);
  closeComposerMenus();
  if (willOpen && els.composerImageMenu) {
    renderComposerImageMenu();
    els.composerImageMenu.hidden = false;
    els.composerImageBtn.classList.add('on');
  }
});

els.composerVideoBtn?.addEventListener('click', (event) => {
  event.stopPropagation();
  const willOpen = Boolean(els.composerVideoMenu?.hidden);
  closeComposerMenus();
  if (willOpen && els.composerVideoMenu) {
    renderComposerVideoMenu();
    els.composerVideoMenu.hidden = false;
    els.composerVideoBtn.classList.add('on');
  }
});

els.composerChatBtn?.addEventListener('click', (event) => {
  event.stopPropagation();
  const willOpen = Boolean(els.composerChatMenu?.hidden);
  closeComposerMenus();
  if (willOpen && els.composerChatMenu) {
    renderComposerChatMenu();
    els.composerChatMenu.hidden = false;
    els.composerChatBtn.classList.add('on');
  }
});

document.addEventListener('click', (event) => {
  if (!event.target?.closest?.('.composer-picker')) {
    closeComposerMenus();
  }
});

els.tierSelect.addEventListener('change', () => {
  const value = els.tierSelect.value;
  if (value.startsWith('model:')) {
    settings.customModel = value.slice(6);
    settings.tier = 'custom';
  } else if (value === '__custom') {
    settings.tier = 'custom';
  } else {
    settings.tier = value;
    settings.customModel = '';
    els.modelInput.value = '';
  }
  syncActiveModel();
  saveSettings();
  renderTiers();
  syncComposer();
  toast(`Model: ${els.tierSelect.selectedOptions[0]?.textContent || value}`);
});

els.messages.addEventListener('click', async (event) => {
  const button = event.target.closest('.copy-code');
  if (!button) return;
  const code = button.closest('.code-block')?.querySelector('code')?.textContent || '';
  await copyText(code);
  button.textContent = 'Copied';
  setTimeout(() => {
    button.textContent = 'Copy';
  }, 1400);
});

els.scheduleBtn.addEventListener('click', openSchedule);
els.botsBtn.addEventListener('click', openBots);
els.folderBtn.addEventListener('click', chooseCodingFolder);
els.chooseFolderBtn.addEventListener('click', chooseCodingFolder);
els.studioBtn.addEventListener('click', openStudio);
els.topStudioBtn.addEventListener('click', openStudio);
els.googleLoginBtn?.addEventListener('click', googleLogin);
els.studioClose.addEventListener('click', closeStudio);
els.studioUpload.addEventListener('click', () => els.studioFiles.click());
els.studioDrop?.addEventListener('click', () => els.studioFiles.click());
els.studioFiles.addEventListener('change', () => {
  importStudioFiles(els.studioFiles.files);
  els.studioFiles.value = '';
});
els.studioAudioVideoBtn?.addEventListener('click', () => els.studioAudioVideoInput?.click());
els.studioAudioVideoInput?.addEventListener('change', async () => {
  const file = els.studioAudioVideoInput.files?.[0];
  els.studioAudioVideoInput.value = '';
  if (!file) return;
  try {
    await startAudioToVideo(file);
  } catch (err) {
    const message = err?.message || 'Audio → Video nahi chal paaya';
    if (els.studioAudioVideoNote) els.studioAudioVideoNote.textContent = message;
    toast(message);
  }
});
const studioDropZone = els.studio?.querySelector('.studio-left');
if (studioDropZone) {
  studioDropZone.addEventListener('dragover', (event) => event.preventDefault());
  studioDropZone.addEventListener('drop', (event) => {
    event.preventDefault();
    importStudioFiles(event.dataTransfer?.files);
  });
}
els.studioPreset.addEventListener('change', () => applyStudioPreset(els.studioPreset.value));
els.studioTransition.addEventListener('change', () => {
  const value = els.studioTransition.value;
  if (value) {
    studioState.transitions = new Set([value, ...studioState.transitions]);
    renderStudioTransitionsGrid();
    syncActiveJobEffectsPatch({ transitions: [...studioState.transitions] });
  }
});
function syncStudioExportMenuButton() {
  if (!els.studioExportMenuBtn) return;
  const fmt = els.studioExportFormat?.value === 'mp3' ? 'MP3' : 'Video';
  const res = String(els.studioExportResolution?.value || '720p').toUpperCase();
  els.studioExportMenuBtn.textContent = fmt === 'MP3' ? 'MP3 ▾' : `${fmt} · ${res} ▾`;
}
els.studioExportMenuBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = !els.studioExportMenu.hidden;
  if (els.studioProjectMenu) els.studioProjectMenu.hidden = true;
  if (els.studioLayoutMenu) els.studioLayoutMenu.hidden = true;
  els.studioExportMenu.hidden = next;
});
els.studioProjectMenuBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = !els.studioProjectMenu.hidden;
  if (els.studioExportMenu) els.studioExportMenu.hidden = true;
  if (els.studioLayoutMenu) els.studioLayoutMenu.hidden = true;
  els.studioProjectMenu.hidden = next;
});
document.addEventListener('click', (e) => {
  if (els.studioExportMenu && !els.studioExportMenu.hidden && !e.target.closest('#studioExportMenu, #studioExportMenuBtn')) {
    els.studioExportMenu.hidden = true;
  }
  if (els.studioProjectMenu && !els.studioProjectMenu.hidden && !e.target.closest('#studioProjectMenu, #studioProjectMenuBtn')) {
    els.studioProjectMenu.hidden = true;
  }
});
els.studioExportFormat?.addEventListener('change', syncStudioExportMenuButton);
els.studioExportResolution?.addEventListener('change', syncStudioExportMenuButton);
els.studioAddTextBtn?.addEventListener('click', addStudio3DTextLayer);
els.studioUniversalSearch?.addEventListener('input', () => runStudioLocalSearch(els.studioUniversalSearch.value));
els.studioUniversalSearch?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    runStudioAiWebSearch();
  }
});
els.studioAiSearchBtn?.addEventListener('click', runStudioAiWebSearch);
els.studioSearchClearBtn?.addEventListener('click', () => {
  if (els.studioUniversalSearch) els.studioUniversalSearch.value = '';
  runStudioLocalSearch('');
});
els.studioRender.addEventListener('click', renderStudioVideo);
els.studioDoneRenderBtn?.addEventListener('click', doneRenderStudioJob);
els.studioEditFirst?.addEventListener('change', () => {
  if (els.studioRender) els.studioRender.textContent = els.studioEditFirst.checked ? 'Prepare Timeline →' : 'Create video →';
});
els.studioImportTemplate?.addEventListener('change', () => applyStudioEditingTemplate(els.studioImportTemplate.value));
els.studioScriptTemplate?.addEventListener('change', () => applyStudioEditingTemplate(els.studioScriptTemplate.value));
els.studioTemplateSearch?.addEventListener('input', () => {
  studioState.templateSearch = els.studioTemplateSearch.value;
  renderStudioTemplatesPane();
});
els.studioCaptionStyle?.addEventListener('change', () => {
  studioState.captionStyle = els.studioCaptionStyle.value;
  syncStudioLiveEffectsPreview(studioPlayheadTime());
});
els.studioBrollLayout?.addEventListener('change', () => {
  studioState.brollMode = els.studioBrollLayout.value;
});
els.studioGenCaptionsBtn?.addEventListener('click', generateStudioProCaptions);
els.studioAddBrollAiBtn?.addEventListener('click', () => insertStudioBrollClip(null));
els.studioUploadBrollBtn?.addEventListener('click', () => els.studioBrollFileInput?.click());
els.studioBrollFileInput?.addEventListener('change', async () => {
  const file = els.studioBrollFileInput?.files?.[0];
  if (!file) return;
  try {
    const uploaded = await uploadStudioAsset(file, 'broll');
    if (uploaded?.path) await insertStudioBrollClip(uploaded.path);
  } catch (err) {
    toast(err.message || 'B-Roll upload failed');
  } finally {
    els.studioBrollFileInput.value = '';
  }
});
els.studioResumeBtn.addEventListener('click', resumeStudioJob);
els.studioStopBtn?.addEventListener('click', stopStudioJob);
els.studioDeleteJobBtn?.addEventListener('click', deleteStudioJob);
els.studioAgentBtn.addEventListener('click', askStudioAgent);
els.studioTtsBtn?.addEventListener('click', generateStudioAudio);
els.studioImageBtn?.addEventListener('click', generateStudioImages);
els.studioGenPromptBtn?.addEventListener('click', () => generateStudioScenePrompt());
els.studioRegenSceneBtn?.addEventListener('click', () => regenerateSelectedStudioClip());
els.studioScenePromptClear?.addEventListener('click', clearStudioEditingClip);
els.studioProjectSelect?.addEventListener('change', () => {
  const id = els.studioProjectSelect.value;
  if (!id || id === studioState.jobId) return;
  clearStudioEditingClip();
  studioState.jobId = id;
  const targetJob = mediaJobs.find((j) => j.id === id);
  if (targetJob) syncStudioEffectsFromJob(targetJob);
  renderStudioDashboard();
  syncStudioPreviewFrame(0);
});
els.studioSaveProjectBtn?.addEventListener('click', exportStudioProjectFile);
els.studioOpenProjectBtn?.addEventListener('click', () => els.studioOpenProjectInput?.click());
els.studioOpenProjectInput?.addEventListener('change', async () => {
  const file = els.studioOpenProjectInput.files?.[0];
  els.studioOpenProjectInput.value = '';
  await openStudioProjectFile(file);
});

// Vizzy.io Visualizer tab controls & real-time config binding
const syncVizConfigPatch = () => {
  studioState.vizConfig.enabled = Boolean(els.studioVizEnable?.checked);
  studioState.vizConfig.kickMode = String(els.studioVizKickMode?.value || 'bounce_flicker');
  studioState.vizConfig.colorTheme = String(els.studioVizColor?.value || 'auto');
  studioState.vizConfig.loopMode = String(els.studioVizLoopMode?.value || 'single');
  studioState.vizConfig.loopSec = Math.max(0.2, Number(els.studioVizLoopSec?.value) || 2);
  studioState.vizConfig.sensitivity = Math.max(0.15, Math.min(0.85, (Number(els.studioVizSensitivity?.value) || 42) / 100));
  if (els.studioVizSensVal) els.studioVizSensVal.textContent = `${Math.round(studioState.vizConfig.sensitivity * 100)}%`;
  syncActiveJobEffectsPatch({ visualizerConfig: { ...studioState.vizConfig } });
  syncStudioPreviewFrame(studioPlayheadTime());
};
[els.studioVizEnable, els.studioVizKickMode, els.studioVizColor, els.studioVizLoopMode, els.studioVizLoopSec].forEach((el) => {
  el?.addEventListener('change', syncVizConfigPatch);
});
els.studioVizSensitivity?.addEventListener('input', syncVizConfigPatch);
els.studioVizSearch?.addEventListener('input', () => {
  studioState.vizSearch = els.studioVizSearch.value;
  renderStudioVisualizerGrid();
});
els.studioVizUploadBtn?.addEventListener('click', () => els.studioVizImgFiles?.click());
els.studioVizImgFiles?.addEventListener('change', async () => {
  const files = [...(els.studioVizImgFiles.files || [])];
  els.studioVizImgFiles.value = '';
  if (!files.length) return;
  await uploadStudioAssets(files);
  if (files.length > 1 && els.studioVizLoopMode) {
    els.studioVizLoopMode.value = 'cycle';
  }
  if (els.studioVizEnable) els.studioVizEnable.checked = true;
  syncVizConfigPatch();
});
els.studioVizPreviewBtn?.addEventListener('click', () => {
  if (els.studioVizEnable) els.studioVizEnable.checked = true;
  syncVizConfigPatch();
  if (els.studioPreview) els.studioPreview.dataset.mode = '';
  if (!studioState.playing) toggleStudioPlayback();
});
els.studioVizRenderBtn?.addEventListener('click', createVisualizerVideoJob);

let cppPresetsCache = [];
async function initCppStudioPane() {
  if (!els.studioCppPreset) return;
  try {
    const resp = await fetch('/api/cpp-video/status');
    const data = await resp.json().catch(() => ({}));
    if (els.studioCppState) {
      els.studioCppState.textContent = data.available ? `✓ ${data.kind || 'g++'} ready` : 'Compiler missing';
    }
    cppPresetsCache = Array.isArray(data.presets) ? data.presets : [];
    if (els.studioCppPreset && cppPresetsCache.length && !els.studioCppPreset.options.length) {
      for (const p of cppPresetsCache) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.label;
        els.studioCppPreset.append(opt);
      }
      const first = cppPresetsCache[0];
      if (els.studioCppCode && !els.studioCppCode.value.trim()) els.studioCppCode.value = first.code || '';
      if (els.studioCppDuration && first.defaultDuration) els.studioCppDuration.value = String(first.defaultDuration);
      if (els.studioCppNote && first.desc) els.studioCppNote.textContent = first.desc;
    }
  } catch { /* offline ignore */ }
}

els.studioCppPreset?.addEventListener('change', () => {
  const p = cppPresetsCache.find((x) => x.id === els.studioCppPreset.value);
  if (!p) return;
  if (els.studioCppCode) els.studioCppCode.value = p.code || '';
  if (els.studioCppDuration && p.defaultDuration) els.studioCppDuration.value = String(p.defaultDuration);
  if (els.studioCppFps && p.defaultFps) els.studioCppFps.value = String(p.defaultFps);
  if (els.studioCppNote && p.desc) els.studioCppNote.textContent = p.desc;
});

async function runCppStudioRender(addToStudio = false) {
  const btn = addToStudio ? els.studioCppTimelineBtn : els.studioCppRenderBtn;
  const origText = btn?.textContent || '';
  const [wStr, hStr] = String(els.studioCppRes?.value || '1280x720').split('x');
  const width = Number(wStr) || 1280;
  const height = Number(hStr) || 720;
  const fps = Number(els.studioCppFps?.value) || 30;
  const durationSeconds = Math.max(1, Math.min(30, Number(els.studioCppDuration?.value) || 3));
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⚙ Compiling C++ & Rendering…';
  }
  if (els.studioCppState) els.studioCppState.textContent = 'Compiling…';
  try {
    const resp = await fetch('/api/cpp-video/render', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({
        presetId: els.studioCppPreset?.value || 'lambo_cartoon_loop',
        code: els.studioCppCode?.value || '',
        width,
        height,
        fps,
        durationSeconds,
        addToStudio,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok) throw new Error(data.error || 'C++ render fail ho gaya');
    if (els.studioCppState) els.studioCppState.textContent = `✓ ${data.width}x${data.height} MP4 ready`;
    if (els.studioCppNote) els.studioCppNote.textContent = `C++ video ready (${Math.round((data.size || 0) / 1024)} KB, ${data.durationSeconds}s · ${data.compiler}).`;
    if (els.studioCppPreview && data.outputUrl) {
      els.studioCppPreview.src = `${data.outputUrl}&t=${Date.now()}`;
      if (els.studioCppResultBox) els.studioCppResultBox.hidden = false;
    }
    if (addToStudio && data.job?.id) {
      studioState.jobId = data.job.id;
      await loadMediaJobs();
      renderStudioDashboard();
      toast('✓ C++ video Timeline me add ho gaya — ab FX / Bounce / Flicker lagayein!');
    } else {
      toast('✓ C++ MP4 render complete!');
    }
  } catch (err) {
    if (els.studioCppState) els.studioCppState.textContent = 'Error';
    if (els.studioCppNote) els.studioCppNote.textContent = err?.message || 'C++ compile/render error';
    toast(err?.message || 'C++ render fail');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

els.studioCppRenderBtn?.addEventListener('click', () => runCppStudioRender(false));
els.studioCppTimelineBtn?.addEventListener('click', () => runCppStudioRender(true));
initCppStudioPane();
for (const sel of [els.studioSongGenre, els.studioImportSongGenre]) {
  sel?.addEventListener('change', () => syncStudioStyleValues({ songGenre: sel.value }));
}
for (const sel of [els.studioRegionFeel, els.studioImportRegionFeel, els.studioImageRegionFeel]) {
  sel?.addEventListener('change', () => syncStudioStyleValues({ regionFeel: sel.value }));
}
for (const sel of allStudioImageProviderSelects()) {
  sel.addEventListener('change', () => {
    const chosenProv = String(sel.value || '').trim();
    syncAllStudioProviderSelects(chosenProv);
    if (chosenProv) {
      settings.imageProvider = chosenProv;
      settings.imageProviderManual = true;
      if (els.imageProviderSelect) els.imageProviderSelect.value = chosenProv;
    }
    const currentEntry = mediaModelEntry('image', settings.mediaModels.image);
    if (chosenProv && currentEntry?.provider && currentEntry.provider !== 'auto' && currentEntry.provider !== chosenProv) {
      settings.mediaModels.image = 'auto';
      syncAllImageModelSelects('auto');
    }
    saveSettings();
  });
}
els.studioVideoBtn?.addEventListener('click', generateStudioVideoClip);
els.studioThumbBtn?.addEventListener('click', generateStudioThumbnail);
els.studioChatGptBtn?.addEventListener('click', chatGptLogin);
els.studioChatGptLoginBtn?.addEventListener('click', chatGptLogin);
els.studioRailChatGpt?.addEventListener('click', chatGptLogin);
els.chatGptLoginBtn?.addEventListener('click', chatGptLogin);
els.studioChatGptOpenBtn?.addEventListener('click', openStudioChatGptChat);
els.studioArenaLoginBtn?.addEventListener('click', arenaLogin);
els.studioArenaLoginBtnVideo?.addEventListener('click', arenaLogin);
els.studioArenaOpenBtn?.addEventListener('click', arenaOpenWindow);
els.studioArenaOpenBtnVideo?.addEventListener('click', arenaOpenWindow);
els.studioMusicImport?.addEventListener('click', () => els.studioMusicFiles?.click());
els.studioMusicFiles?.addEventListener('change', () => {
  importStudioMusic(els.studioMusicFiles.files);
  els.studioMusicFiles.value = '';
});
els.studioSteps.addEventListener('click', (event) => {
  const step = event.target.closest('.studio-step');
  if (!step) return;
  for (const button of els.studioSteps.querySelectorAll('.studio-step')) button.classList.remove('active');
  step.classList.add('active');
  if (step.dataset.stage === 'create') els.studioPrompt.focus();
  if (step.dataset.stage === 'edit') els.studioTracks?.scrollIntoView({ block: 'center' });
  if (step.dataset.stage === 'export') els.studioPreviewWrap?.scrollIntoView?.({ block: 'center' });
});
els.ffmpegBtn.addEventListener('click', openFfmpeg);
els.closeFfmpeg.addEventListener('click', closeFfmpeg);
els.ffmpegModal.addEventListener('click', (event) => {
  if (event.target === els.ffmpegModal) closeFfmpeg();
});
els.ffmpegOperation.addEventListener('change', syncFfmpegOperationFields);
els.runFfmpeg.addEventListener('click', runFfmpegJob);
els.chooseVideoBtn.addEventListener('click', () => chooseNativeFile(els.ffmpegInput));
els.chooseClipsBtn.addEventListener('click', () => chooseNativeFile(els.ffmpegMergeInputs, true));
els.chooseAudioBtn.addEventListener('click', () => chooseNativeFile(els.ffmpegAudioInput));
els.chooseOutputFolderBtn.addEventListener('click', async () => {
  const result = await nativeRequest('choose-folder', { initialPath: els.ffmpegOutputFolder.value });
  if (!result || result.cancelled || !result.path) return;
  els.ffmpegOutputFolder.value = result.path;
  await allowFolderPath(result.path, { quiet: true }).catch(() => {});
});
els.closeSchedule.addEventListener('click', closeSchedule);
els.cancelSchedule.addEventListener('click', closeSchedule);
els.closeBots.addEventListener('click', closeBots);
els.scheduleModal.addEventListener('click', (event) => {
  if (event.target === els.scheduleModal) closeSchedule();
});
els.botsModal.addEventListener('click', (event) => {
  if (event.target === els.botsModal) closeBots();
});
els.scheduleWorkflow.addEventListener('change', syncScheduleForm);
els.scheduleDate.addEventListener('input', syncScheduleForm);
els.scheduleTime.addEventListener('input', syncScheduleForm);
els.videoFile.addEventListener('input', syncScheduleForm);
els.videoTopic.addEventListener('input', syncScheduleForm);
els.chooseSongBtn.addEventListener('click', () => chooseNativeFile(els.songPath));
els.schedulePrompt.addEventListener('input', () => {
  if (els.schedulePrompt.dataset.auto) els.schedulePrompt.dataset.auto = 'user';
});
els.saveSchedule.addEventListener('click', saveNewSchedule);
els.allowFolderBtn.addEventListener('click', async () => {
  const folderPath = els.botFolderPath.value.trim();
  if (!folderPath) return;
  try {
    await allowFolderPath(folderPath, { selectCoding: true });
  } catch (err) {
    toast(err.message || 'Folder allow nahi hua');
  }
});
els.addBot.addEventListener('click', addNewBot);
els.runAllBots.addEventListener('click', runAllBotsNow);

els.settingsBtn.addEventListener('click', openSettings);
els.topSettingsBtn.addEventListener('click', openSettings);
els.bannerBtn.addEventListener('click', openSettings);
els.closeSettings.addEventListener('click', closeSettings);
els.modal.addEventListener('click', (event) => {
  if (event.target === els.modal) closeSettings();
});

els.apiKeyInput.addEventListener('input', () => {
  settings.apiKeys[settings.provider] = els.apiKeyInput.value.trim();
  syncActiveKey();
  saveSettings();
  refreshKeyStatus();
  clearTimeout(modelLoadTimer);
  modelLoadTimer = setTimeout(() => loadModels(), 500);
});

els.imageProviderSelect.addEventListener('change', () => {
  settings.imageProvider = els.imageProviderSelect.value;
  // User ne khud provider chuna — ab auto-switch usse nahi badlega.
  settings.imageProviderManual = true;
  saveSettings();
  toast(`Image provider: ${els.imageProviderSelect.selectedOptions[0]?.textContent || settings.imageProvider}`);
});

els.videoProviderSelect.addEventListener('change', () => {
  settings.videoProvider = els.videoProviderSelect.value;
  saveSettings();
  toast(`Video provider: ${els.videoProviderSelect.selectedOptions[0]?.textContent || settings.videoProvider}`);
});

els.videoModeSelect?.addEventListener('change', () => {
  settings.videoCreationMode = els.videoModeSelect.value || 'images';
  saveSettings();
  toast(`Video mode: ${els.videoModeSelect.selectedOptions[0]?.textContent || settings.videoCreationMode}`);
});

async function refreshLocalAiCard() {
  const badge = $('localAiStatusBadge');
  const detail = $('localAiStatusDetail');
  const installedListEl = $('localInstalledList');
  const imgBadge = $('localImageStatusBadge');
  const imgDetail = $('localImageStatusDetail');
  const localUrlInput = $('localOllamaUrlInput');
  try {
    const rawLocalUrl = (localUrlInput?.value || '').trim();
    const localBase = /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?/i.test(rawLocalUrl)
      ? rawLocalUrl
      : (/^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?/i.test(settings.baseUrl || '') ? settings.baseUrl : 'http://127.0.0.1:11434/v1');
    const resp = await fetch('/api/local/status', {
      headers: { 'x-upstream-base': localBase },
      signal: AbortSignal.timeout(4000),
    });
    const d = await resp.json();
    const ollamaLabel = d.ollamaRunning ? 'Running' : (d.ollamaInstalled ? 'Stopped' : 'Not installed');
    if (badge) badge.textContent = `${d.totalRamGb || 12}GB RAM · Ollama: ${ollamaLabel}`;
    const setupBtn = $('localSetupOllamaBtn');
    if (setupBtn) {
      setupBtn.hidden = Boolean(d.ollamaRunning);
      setupBtn.textContent = d.ollamaInstalled ? '▶ Start Ollama' : '⬇ Download Ollama';
    }
    const modelsArr = Array.isArray(d.installedChatModels) ? d.installedChatModels : [];
    if (detail) {
      detail.textContent = modelsArr.length
        ? `${modelsArr.length} local model(s) ready. Click any model below to activate it in Chat.`
        : (d.ollamaInstalled
          ? 'Ollama installed hai par abhi koi 7B model pull nahi hai — upar se "Pull Ollama Model" dabayein.'
          : 'Ollama app PC par nahi mila — ollama.com se install karke "Refresh Status" dabayein.');
    }
    if (installedListEl) {
      installedListEl.replaceChildren();
      for (const m of modelsArr) {
        const row = document.createElement('div');
        row.className = `media-vault-item${settings.provider === 'local' && settings.customModel === m ? ' active' : ''}`;
        const meta = document.createElement('div');
        meta.className = 'media-vault-meta';
        const nm = document.createElement('span');
        nm.textContent = m;
        meta.append(nm);
        const actions = document.createElement('div');
        actions.className = 'media-vault-actions';
        const useBtn = document.createElement('button');
        useBtn.type = 'button';
        useBtn.className = 'ghost-btn';
        useBtn.textContent = settings.provider === 'local' && settings.customModel === m ? '✓ Active' : 'Use';
        useBtn.addEventListener('click', () => {
          if ($('localChatPullSelect')) {
            const exists = [...$('localChatPullSelect').options].some((o) => o.value === m);
            if (!exists) {
              const opt = document.createElement('option');
              opt.value = m;
              opt.textContent = m;
              $('localChatPullSelect').append(opt);
            }
            $('localChatPullSelect').value = m;
          }
          $('localActivateChatBtn')?.click();
        });
        actions.append(useBtn);
        row.append(meta, actions);
        installedListEl.append(row);
      }
    }
    const imgModels = Array.isArray(d.imageModels) ? d.imageModels : [];
    const sdTurbo = imgModels.find((m) => m.id === 'local:sd-turbo-16x9');
    const smallSd = imgModels.find((m) => m.id === 'local:small-sd-16x9');
    const a1111 = imgModels.find((m) => m.id === 'local:a1111-16x9');
    if (imgBadge) {
      imgBadge.textContent = `${d.totalRamGb || 12}GB RAM · SD-Turbo: ${sdTurbo?.cached ? 'Ready (Offline)' : 'Not Downloaded'}`;
    }
    if (imgDetail) {
      imgDetail.textContent = `SD-Turbo 16:9: ${sdTurbo?.cached ? 'Ready (100% offline)' : 'Needs 1x Download'} · Small-SD 16:9: ${smallSd?.cached ? 'Ready' : 'Not cached'} · Local WebUI SD (7860): ${a1111?.cached ? 'Running' : 'Off'}.`;
    }
  } catch (err) {
    if (badge) badge.textContent = 'Check failed';
    if (detail) detail.textContent = err.message || 'Local AI status check nahi hua.';
  }
}

$('localStatusRefreshBtn')?.addEventListener('click', () => refreshLocalAiCard());
$('localImageRefreshBtn')?.addEventListener('click', () => refreshLocalAiCard());
$('localUnloadImageBtn')?.addEventListener('click', async () => {
  await fetch('/api/local/unload', { method: 'POST' }).catch(() => {});
  toast('Offline SD image worker RAM free kar di gayi');
});
$('localActivateChatBtn')?.addEventListener('click', async () => {
  const model = $('localChatPullSelect')?.value || 'qwen2.5-coder:7b';
  const baseUrl = ($('localOllamaUrlInput')?.value || 'http://127.0.0.1:11434/v1').trim();
  settings.provider = 'local';
  settings.baseUrl = baseUrl;
  settings.customModel = model;
  settings.tier = 'custom';
  settings.providerModels.local = model;
  if (els.providerSelect) els.providerSelect.value = 'local';
  if (els.baseUrlInput) els.baseUrlInput.value = baseUrl;
  if (els.modelInput) els.modelInput.value = model;
  syncActiveKey();
  syncActiveModel();
  saveSettings();
  await refreshKeyStatus();
  renderTiers();
  syncComposer();
  await loadModels();
  void refreshLocalAiCard();
  toast(`✅ Offline Chat activated: ${model}`);
});
$('localActivateImageBtn')?.addEventListener('click', () => {
  const model = $('localImageModelPullSelect')?.value || 'local:sd-turbo-16x9';
  settings.imageProvider = 'local_sd';
  settings.imageProviderManual = true;
  settings.imageRatio = '16:9';
  settings.mediaModels.image = model;
  if (els.imageProviderSelect) els.imageProviderSelect.value = 'local_sd';
  if (els.imageRatioSelect) els.imageRatioSelect.value = '16:9';
  saveSettings();
  syncAllImageModelSelects(model);
  syncAllStudioProviderSelects('local_sd');
  toast(`✅ 16:9 Offline Image activated: ${model}`);
});
$('localSetupOllamaBtn')?.addEventListener('click', async () => {
  try {
    const r = await fetch('/api/local/ollama-start', { method: 'POST' });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.running) {
      toast('✅ Ollama start ho gaya!');
      await refreshLocalAiCard();
      return;
    }
    const url = d.downloadUrl || ((r.status === 404 || r.status === 405) ? 'https://ollama.com/download/windows' : '');
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      toast('Ollama download page khul gaya — install karke "Refresh Status" dabayein');
      return;
    }
    toast(`❌ ${d.error || 'Ollama start nahi hua'}`);
  } catch (err) {
    window.open('https://ollama.com/download/windows', '_blank', 'noopener,noreferrer');
    toast('Ollama download page khul gaya — install karke "Refresh Status" dabayein');
  }
});
$('localPullChatBtn')?.addEventListener('click', async () => {
  const model = $('localChatPullSelect')?.value || 'qwen2.5-coder:7b';
  const rawLocalUrl = ($('localOllamaUrlInput')?.value || '').trim();
  const localBase = /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?/i.test(rawLocalUrl)
    ? rawLocalUrl
    : 'http://127.0.0.1:11434/v1';
  const btn = $('localPullChatBtn');
  if (btn) { btn.disabled = true; btn.textContent = `⏳ Pulling ${model}…`; }
  toast(`Ollama model download shuru: ${model} (thoda time lag sakta hai)…`);
  try {
    const resp = await fetch('/api/local/pull', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-upstream-base': localBase },
      body: JSON.stringify({ kind: 'chat', model }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || 'Pull failed');
    toast(`✅ Offline model ready: ${model}`);
    await refreshLocalAiCard();
    if (settings.provider === 'local' || settings.provider === 'custom') await loadModels();
  } catch (err) {
    toast(`❌ ${err.message}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '⬇ Pull Ollama Model'; }
  }
});
$('localPullImageBtn')?.addEventListener('click', async () => {
  const sel = $('localImageModelPullSelect')?.value || 'local:sd-turbo-16x9';
  if (sel === 'local:a1111-16x9') {
    return toast('Local WebUI (127.0.0.1:7860) ko alag se --api flag ke saath start karein.');
  }
  const btn = $('localPullImageBtn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Downloading Model…'; }
  toast(`Offline 16:9 image model download shuru (${sel})…`);
  try {
    const resp = await fetch('/api/local/pull', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'image', model: sel }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || 'Download failed');
    toast(`✅ Offline 16:9 Image model ready: ${sel}`);
    await refreshLocalAiCard();
  } catch (err) {
    toast(`❌ ${err.message}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '⬇ Download Selected Model'; }
  }
});

async function refreshMcpServers() {
  const container = $('mcpServersList');
  const badge = $('mcpStatusBadge');
  if (!container) return;
  try {
    const resp = await fetch('/api/mcp/servers');
    const data = await resp.json();
    const servers = Array.isArray(data.servers) ? data.servers : [];
    const connectedCount = servers.filter((s) => s.connected).length;
    if (badge) badge.textContent = connectedCount ? `${connectedCount} Connected` : 'Login Required';
    container.replaceChildren();
    for (const srv of servers) {
      const row = document.createElement('div');
      row.className = `media-vault-item${srv.connected ? ' active' : ''}`;
      const meta = document.createElement('div');
      meta.className = 'media-vault-meta';
      const titleBadge = document.createElement('span');
      titleBadge.className = 'media-vault-badge';
      titleBadge.textContent = srv.name || srv.id;
      const urlSpan = document.createElement('span');
      urlSpan.textContent = `${srv.url}${srv.toolCount ? ` · ${srv.toolCount} tools` : ''}`;
      meta.append(titleBadge, urlSpan);
      if (srv.connected) {
        const ok = document.createElement('span');
        ok.className = 'media-vault-active';
        ok.textContent = 'Connected';
        meta.append(ok);
      } else if (srv.lastError) {
        const errSpan = document.createElement('span');
        errSpan.style.color = '#f28b82';
        errSpan.textContent = srv.lastError.slice(0, 80);
        meta.append(errSpan);
      }
      const actions = document.createElement('div');
      actions.className = 'media-vault-actions';

      const oauthBtn = document.createElement('button');
      oauthBtn.type = 'button';
      oauthBtn.className = 'ghost-btn';
      oauthBtn.textContent = srv.connected ? '↻ Reconnect' : '🔗 Connect OAuth';
      oauthBtn.addEventListener('click', () => {
        window.open(`/api/mcp/oauth/start?serverId=${encodeURIComponent(srv.id)}`, 'novaMcpOAuth', 'width=540,height=720');
      });
      actions.append(oauthBtn);

      const tokBtn = document.createElement('button');
      tokBtn.type = 'button';
      tokBtn.className = 'ghost-btn';
      tokBtn.textContent = '🔑 Token';
      tokBtn.addEventListener('click', async () => {
        const tok = window.prompt(`${srv.name} ka Bearer token paste karein:`);
        if (tok === null) return;
        const r = await fetch('/api/mcp/token', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ serverId: srv.id, token: tok.trim() }),
        });
        const resData = await r.json().catch(() => ({}));
        if (!r.ok) toast(`❌ ${resData.error || 'Token save fail'}`);
        else toast(`✅ ${srv.name} token updated!`);
        await refreshMcpServers();
      });
      actions.append(tokBtn);

      if (srv.connected) {
        const syncBtn = document.createElement('button');
        syncBtn.type = 'button';
        syncBtn.className = 'ghost-btn';
        syncBtn.textContent = '↻ Sync';
        syncBtn.addEventListener('click', async () => {
          const r = await fetch('/api/mcp/sync', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ serverId: srv.id }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) toast(`❌ ${d.error || 'Sync failed'}`);
          else toast(`✅ ${(d.tools || []).length} MCP tools loaded`);
          await refreshMcpServers();
        });
        const discBtn = document.createElement('button');
        discBtn.type = 'button';
        discBtn.className = 'ghost-btn';
        discBtn.textContent = 'Disconnect';
        discBtn.addEventListener('click', async () => {
          await fetch('/api/mcp/disconnect', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ serverId: srv.id }),
          });
          await refreshMcpServers();
        });
        actions.append(syncBtn, discBtn);
      }
      if (!srv.builtIn) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'ghost-btn';
        delBtn.textContent = '✕';
        delBtn.addEventListener('click', async () => {
          await fetch('/api/mcp/remove', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ serverId: srv.id }),
          });
          await refreshMcpServers();
        });
        actions.append(delBtn);
      }
      row.append(meta, actions);
      container.append(row);
    }
  } catch {
    container.innerHTML = '<p class="help">MCP servers load nahi hue.</p>';
  }
}

$('mcpAddServerBtn')?.addEventListener('click', async () => {
  const name = ($('mcpCustomName')?.value || '').trim();
  const url = ($('mcpCustomUrl')?.value || '').trim();
  const accessToken = ($('mcpCustomToken')?.value || '').trim();
  if (!url) return toast('MCP URL daalein');
  try {
    const r = await fetch('/api/mcp/servers', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: name || 'Custom MCP', url, accessToken }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'MCP save fail');
    if ($('mcpCustomName')) $('mcpCustomName').value = '';
    if ($('mcpCustomUrl')) $('mcpCustomUrl').value = '';
    if ($('mcpCustomToken')) $('mcpCustomToken').value = '';
    toast(`✅ MCP server added: ${d.server?.name || url}`);
    await refreshMcpServers();
  } catch (err) {
    toast(`❌ ${err.message}`);
  }
});

window.addEventListener('message', (event) => {
  if (event?.data?.type === 'nova-mcp-oauth') {
    if (event.data.ok) {
      toast(`✅ ${event.data.name || event.data.serverId} connected (${event.data.toolCount || 0} tools)`);
    } else {
      toast(`❌ MCP OAuth: ${event.data.error || 'failed'}`);
    }
    void refreshMcpServers();
  }
});

for (const [input, field] of [
  [els.cfAccountInput, 'cloudflareAccount'],
  [els.cfTokenInput, 'cloudflareToken'],
  [els.hfTokenInput, 'hfToken'],
  [els.geminiTokenInput, 'geminiToken'],
  [els.grokKeyInput, 'grokKey'],
  [els.agnesKeyInput, 'agnesKey'],
  [els.nvidiaTokenInput, 'nvidiaToken'],
]) {
  if (!input) continue;
  input.addEventListener('input', () => {
    settings.mediaCredentials[field] = input.value.trim();
    saveSettings();
    clearTimeout(mediaCredentialsTimer);
    mediaCredentialsTimer = setTimeout(() => syncMediaCredentials(), 400);
  });
}

els.mediaVaultProvider?.addEventListener('change', () => {
  const p = String(els.mediaVaultProvider.value || 'nvidia');
  const meta = VAULT_PROVIDER_META[p];
  if (els.mediaVaultBaseUrl && !editingVaultItem) {
    els.mediaVaultBaseUrl.value = meta?.baseUrl || '';
  }
  if (els.mediaVaultModels && meta?.hint) {
    els.mediaVaultModels.placeholder = `Models (${meta.hint}, ya blank = auto detect)`;
  }
});

els.mediaVaultKey?.addEventListener('input', () => {
  if (editingVaultItem) return;
  const detected = detectVaultProviderFromKey(els.mediaVaultKey.value);
  if (detected && els.mediaVaultProvider && els.mediaVaultProvider.value === 'nvidia' && detected !== 'nvidia') {
    els.mediaVaultProvider.value = detected;
    if (els.mediaVaultBaseUrl) els.mediaVaultBaseUrl.value = VAULT_PROVIDER_META[detected]?.baseUrl || '';
    toast(`Key detected: ${VAULT_PROVIDER_META[detected]?.title || detected}`);
  }
});

els.mediaVaultScanBtn?.addEventListener('click', async () => {
  const btn = els.mediaVaultScanBtn;
  btn.disabled = true;
  btn.textContent = 'Scanning…';
  let foundTotal = 0;
  try {
    for (const [provider, arr] of Object.entries(settings.mediaKeyVault || {})) {
      if (!Array.isArray(arr)) continue;
      for (const entry of arr) {
        const res = await discoverModelsForVaultEntry(entry, provider);
        if (Array.isArray(res?.models)) foundTotal += res.models.length;
      }
    }
    saveSettings();
    renderMediaVault();
    await syncMediaCredentials();
    toast(foundTotal ? `${foundTotal} models discover karke dropdown list me add kiye!` : 'Scan complete — models refreshed.');
  } finally {
    btn.disabled = false;
    btn.textContent = '↻ Scan Models';
  }
});

els.mediaVaultAddBtn?.addEventListener('click', async () => {
  let provider = String(els.mediaVaultProvider?.value || 'nvidia').trim();
  const label = String(els.mediaVaultLabel?.value || '').trim();
  let keyVal = String(els.mediaVaultKey?.value || '').trim();
  const baseUrl = String(els.mediaVaultBaseUrl?.value || VAULT_PROVIDER_META[provider]?.baseUrl || '').trim();
  const kind = String(els.mediaVaultKind?.value || 'image').trim();
  const manualModelsRaw = String(els.mediaVaultModels?.value || '').trim();
  const manualModels = manualModelsRaw
    ? manualModelsRaw.split(',').map((m) => m.trim()).filter(Boolean).map((id) => ({ id, title: id.split('/').pop() || id, provider, kind, baseUrl }))
    : [];

  if (!keyVal) {
    toast('Pehle API key paste karein');
    els.mediaVaultKey?.focus();
    return;
  }
  if (!editingVaultItem && provider === 'nvidia') {
    const autoProv = detectVaultProviderFromKey(keyVal);
    if (autoProv && autoProv !== 'nvidia') provider = autoProv;
  }
  if (provider === 'cloudflare' && !keyVal.includes(':')) {
    const acc = String(els.cfAccountInput?.value || settings.mediaCredentials?.cloudflareAccount || '').trim();
    if (!acc) {
      toast('Cloudflare ke liye accountId:apiToken format me paste karein (ya upar Account ID daalo)');
      return;
    }
    keyVal = `${acc}:${keyVal}`;
  }

  if (editingVaultItem) {
    const oldArr = settings.mediaKeyVault[editingVaultItem.provider] || [];
    const oldIdx = oldArr.findIndex((x) => x.id === editingVaultItem.id);
    if (oldIdx !== -1) oldArr.splice(oldIdx, 1);
  }
  if (!Array.isArray(settings.mediaKeyVault[provider])) settings.mediaKeyVault[provider] = [];
  const existingIdx = settings.mediaKeyVault[provider].findIndex((item) => item.key === keyVal);
  const entry = {
    id: editingVaultItem?.id || `vk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: label || `${VAULT_PROVIDER_META[provider]?.title || provider.toUpperCase()} Key #${settings.mediaKeyVault[provider].length + 1}`,
    key: keyVal,
    baseUrl,
    kind,
    models: manualModels,
  };
  if (existingIdx !== -1) {
    settings.mediaKeyVault[provider][existingIdx] = entry;
  } else {
    settings.mediaKeyVault[provider].unshift(entry);
  }
  editingVaultItem = null;
  syncPrimaryCredentialFromVault(provider);
  if (els.mediaVaultLabel) els.mediaVaultLabel.value = '';
  if (els.mediaVaultKey) els.mediaVaultKey.value = '';
  if (els.mediaVaultModels) els.mediaVaultModels.value = '';
  saveSettings();
  renderMediaVault();

  els.mediaVaultAddBtn.textContent = 'Discovering…';
  els.mediaVaultAddBtn.disabled = true;
  await discoverModelsForVaultEntry(entry, provider);
  els.mediaVaultAddBtn.disabled = false;
  els.mediaVaultAddBtn.textContent = '+ Save & Fetch Models';

  saveSettings();
  renderMediaVault();
  await syncMediaCredentials();
  const mCount = Array.isArray(entry.models) ? entry.models.length : 0;
  toast(`${VAULT_PROVIDER_META[provider]?.title || provider} saved · ${mCount} models list me add!`);
});

els.testCloudflareBtn.addEventListener('click', async () => {
  const button = els.testCloudflareBtn;
  const result = els.cloudflareTestResult;
  button.disabled = true;
  button.textContent = 'Testing…';
  result.textContent = '';
  try {
    await fetch('/api/media-credentials', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        cloudflareAccount: els.cfAccountInput.value.trim(),
        cloudflareToken: els.cfTokenInput.value.trim(),
      }),
    });
    const response = await fetch('/api/media/test/cloudflare', { method: 'POST' });
    const data = await response.json().catch(() => ({}));
    result.textContent = data.ok ? '✓ Token sahi hai' : `✗ ${data.error || 'Test fail'}`;
    result.style.color = data.ok ? 'var(--ok, #4ade80)' : 'var(--danger, #f87171)';
    if (!data.ok) toast(data.error || 'Cloudflare test fail');
  } catch (err) {
    result.textContent = `✗ ${err.message || 'Test fail'}`;
    result.style.color = 'var(--danger, #f87171)';
  } finally {
    button.disabled = false;
    button.textContent = 'Test Cloudflare token';
  }
});

els.imageModelSelect.addEventListener('change', () => {
  settings.mediaModels.image = els.imageModelSelect.value;
  saveSettings();
  toast(`Image model: ${els.imageModelSelect.value.split('/').pop()}`);
});

els.videoModelSelect.addEventListener('change', () => {
  settings.mediaModels.video = els.videoModelSelect.value;
  if (els.composerVideoModel && els.composerVideoModel.value !== els.videoModelSelect.value) {
    els.composerVideoModel.value = els.videoModelSelect.value;
  }
  applyModelProvider('video', els.videoModelSelect.value);
  renderComposerVideoMenu();
  saveSettings();
  toast(`Mini AI Video: ${els.videoModelSelect.value.split('/').pop()}`);
});

els.videoRatioSelect.addEventListener('change', () => {
  settings.videoRatio = els.videoRatioSelect.value;
  saveSettings();
});

els.videoDurationSelect.addEventListener('change', () => {
  settings.videoDuration = Number(els.videoDurationSelect.value) || 5;
  saveSettings();
});

els.tempInput.addEventListener('input', () => {
  els.tempValue.textContent = Number(els.tempInput.value).toFixed(1);
});

els.browserLoginBtn?.addEventListener('click', async () => {
  const button = els.browserLoginBtn;
  button.disabled = true;
  const original = button.textContent;
  button.textContent = 'Opening Chrome…';
  try {
    const response = await fetch('/api/browser-login', { method: 'POST' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Chrome login tab nahi khul paaya.');
    toast('Chrome me login tabs khul gaye. Ek baar sign-in kar lo — baad me dobara nahi mangega.');
  } catch (err) {
    toast(err.message || 'Chrome login tab nahi khul paaya.');
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
});

if (els.bingSyncField) {
  els.bingSyncField.hidden = !appIsLocal;
  els.bingSyncField.style.display = appIsLocal ? '' : 'none';
}

els.bingSyncBtn?.addEventListener('click', async () => {
  const button = els.bingSyncBtn;
  button.disabled = true;
  const original = button.textContent;
  button.textContent = 'Syncing…';
  try {
    const response = await fetch('/api/sync-bing-login', {
      method: 'POST',
      signal: AbortSignal.timeout(90_000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Bing login sync nahi hua.');
    toast('Bing login live site par sync ho gaya. Ab live par auto images Bing se banengi.');
  } catch (err) {
    toast(err.message || 'Bing login sync nahi hua.');
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
});

els.puterLoginBtn?.addEventListener('click', async () => {
  const button = els.puterLoginBtn;
  button.disabled = true;
  const original = button.textContent;
  button.textContent = 'Opening Puter…';
  try {
    await loadPuter();
    await window.puter.auth.signIn({ attempt_temp_user_creation: true });
    button.textContent = 'Enabled ✓';
    toast('Free Puter account ready. Ab live par images banengi.');
  } catch (err) {
    toast(err.message || 'Puter sign-in nahi hua.');
    button.textContent = original;
  } finally {
    button.disabled = false;
    if (puterIsSignedIn()) button.textContent = 'Enabled ✓';
    else if (button.textContent !== 'Enabled ✓') button.textContent = original;
  }
});

els.saveSettings.addEventListener('click', async () => {
  settings.provider = els.providerSelect.value;
  settings.apiKeys[settings.provider] = els.apiKeyInput.value.trim();
  // NVIDIA key ek hi jagah daalo — main API key ya NIM field, dono me same key set kar do.
  const nvidiaKeyFromMain = /^nvapi-/i.test(settings.apiKeys.nvidia || '') ? settings.apiKeys.nvidia : '';
  const nvidiaKeyForNim = String(els.nvidiaTokenInput?.value || '').trim() || nvidiaKeyFromMain;
  if (settings.provider === 'nvidia' && nvidiaKeyForNim && els.nvidiaTokenInput) {
    els.nvidiaTokenInput.value = nvidiaKeyForNim;
  }
  settings.imageProvider = els.imageProviderSelect.value || DEFAULT_SETTINGS.imageProvider;
  settings.imageRatio = els.imageRatioSelect.value || DEFAULT_SETTINGS.imageRatio;
  settings.videoProvider = els.videoProviderSelect.value || DEFAULT_SETTINGS.videoProvider;
  settings.videoCreationMode = els.videoModeSelect?.value || settings.videoCreationMode || 'images';
  settings.mediaCredentials = {
    cloudflareAccount: els.cfAccountInput.value.trim(),
    cloudflareToken: els.cfTokenInput.value.trim(),
    hfToken: els.hfTokenInput.value.trim(),
    geminiToken: els.geminiTokenInput?.value.trim() || '',
    grokKey: els.grokKeyInput?.value.trim() || '',
    agnesKey: els.agnesKeyInput?.value.trim() || '',
    nvidiaToken: settings.provider === 'nvidia' ? nvidiaKeyForNim : (els.nvidiaTokenInput?.value.trim() || ''),
  };
  syncActiveKey();
  settings.mediaModels.image = els.imageModelSelect.value || DEFAULT_SETTINGS.mediaModels.image;
  syncAllImageModelSelects(settings.mediaModels.image);
  settings.mediaModels.video = els.videoModelSelect.value || DEFAULT_SETTINGS.mediaModels.video;
  ensureVaultFromCredentials();
  renderMediaVault();
  settings.videoRatio = els.videoRatioSelect.value === '9:16' ? '9:16' : '16:9';
  settings.videoDuration = Number(els.videoDurationSelect.value) || 5;
  settings.videoLengthSeconds = Number(els.videoLengthSelect.value) || 60;
  settings.videoSceneCount = els.sceneCountSelect.value || 'auto';
  settings.songPath = els.songPath.value.trim();
  settings.lyrics = els.lyricsInput.value.trim();
  const selectedPreset = els.voicePreset?.value || 'auto';
  settings.voice = selectedPreset === 'custom'
    ? (els.voiceInput.value.trim() || 'Microsoft Hazel Desktop')
    : selectedPreset;
  settings.narration = els.narrationToggle.checked;
  settings.autoMode = els.autoModeToggle ? els.autoModeToggle.checked : settings.autoMode !== false;
  settings.soundEnabled = els.soundToggle ? els.soundToggle.checked : settings.soundEnabled !== false;
  if (settings.soundEnabled) unlockAudio();
  settings.baseUrl = els.baseUrlInput.value.trim() || PROVIDERS[settings.provider]?.base || PROVIDERS.nvidia.base;
  settings.customModel = els.modelInput.value.trim();
  syncActiveModel();
  settings.temperature = Number(els.tempInput.value);
  settings.system = els.systemInput.value.trim();
  if (settings.customModel && settings.tier !== 'custom') settings.tier = 'custom';
  if (!settings.customModel && settings.tier === 'custom') settings.tier = 'auto';
  saveSettings();
  renderTiers();
  syncComposer();
  await syncMediaCredentials();
  await refreshKeyStatus();
  await loadModels();
  closeSettings();
  toast('Settings saved');
});

els.clearAllBtn.addEventListener('click', () => {
  if (!chats.length) return;
  if (!confirm('Delete all chats? This cannot be undone.')) return;
  if (busy()) stopStream();
  for (const chat of chats) {
    rememberDeletedChat(chat.id);
    void removeMediaJobsForChat(chat);
  }
  chats = [];
  activeId = null;
  saveChats();
  renderAll();
  toast('All chats deleted');
});

els.exportBtn.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), chats, settings }, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `nova-chats-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!els.scheduleModal.hidden) closeSchedule();
    else if (!els.botsModal.hidden) closeBots();
    else if (!els.modal.hidden) closeSettings();
    else if (document.activeElement === els.chatSearch && els.chatSearch.value) {
      els.chatSearch.value = '';
      renderSidebar();
    } else if (els.app.classList.contains('mobile-open')) closeMobileSidebar();
    else if (busy()) stopStream();
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    focusChatSearch();
  }
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'o') {
    event.preventDefault();
    newChat();
  }
  if (event.key === '/' && document.activeElement !== els.input && els.modal.hidden) {
    event.preventDefault();
    els.input.focus();
  }
});

window.addEventListener('resize', () => {
  autoGrow();
  if (window.innerWidth > 900) closeMobileSidebar();
});

/* ---------------------------------- boot ---------------------------------- */

// Server ne login fail/error bheja to app page ke andar message dikhao
// (raw JSON screen nahi) aur URL saaf kar do.
function handleAuthErrorParam() {
  const params = new URLSearchParams(location.search || '');
  const error = params.get('auth_error');
  if (!error) return;
  const messages = {
    google_not_configured: 'Google login configure nahi hai (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET chahiye).',
    google_no_code: 'Google ne login code nahi diya — dobara sign in karein.',
    google_state_mismatch: 'Login state mismatch — dobara sign in karein.',
    google_failed: 'Google login fail ho gaya — dobara try karein.',
  };
  const message = messages[error] || 'Google login me problem aayi — dobara try karein.';
  params.delete('auth_error');
  const query = params.toString();
  history.replaceState({}, '', `${location.pathname}${query ? `?${query}` : ''}`);
  showAuthBanner(message, error === 'google_not_configured' ? googleSetupGuide() : '');
}

function boot() {
  settings = { ...DEFAULT_SETTINGS, ...settings };
  loadPuter().catch(() => {});
  renderAll();
  autoGrow();
  els.input.focus();
  updateFolderButton();
  ensureVaultFromCredentials();
  mediaCatalog = mergeVaultModelsIntoCatalog(mediaCatalog);
  renderMediaVault();
  syncAllImageModelSelects(settings.mediaModels.image);
  const activeProv = mediaModelEntry('image', settings.mediaModels.image)?.provider || settings.imageProvider;
  if (activeProv && activeProv !== 'auto') syncAllStudioProviderSelects(activeProv);
  bindMediaModelListeners();
  syncFfmpegOperationFields();
  loadFolders();
  loadAuthSession().catch(() => {});
  handleAuthErrorParam();
  resumeImagineJobs();
  migrateStoredMedia().catch(() => {});
  loadConfig().then(() => {
    syncMediaCredentials();
    loadMediaModels();
    loadMediaJobs();
  });
  setInterval(() => {
    if (document.visibilityState !== 'hidden') loadMediaJobs();
    loadFfmpegJobs();
  }, 3000);
  setInterval(() => {
    if (document.visibilityState !== 'hidden') syncMediaCredentials();
  }, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncMediaCredentials();
  });
}

boot();
