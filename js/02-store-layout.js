// Apollo v4.6.0 — 02: Reactive Store, CustomLayoutEngine, Memory, TasksV2, Themes & LivingSky
'use strict';

/* Unified Customization State & Diffed CSS Variable Engine (Chrome 80 safe) */
const DEFAULT_CUSTOM_CONFIG = {
  version: 1,
  clock: {
    style: 'fliqlo', width: 300, height: 290, fontScale: 78,
    colonDot: 19, colonGap: 18, radius: 16, offsetY: 0,
    format24: false, showSeconds: false, showFlaps: true, dimOpacity: 1.0, dimAuto: false,
    pixelShiftPx: 4, lcdWidgetSwap: false, idleDimMin: 4
  },
  widgets: {
    weather: { show: true, width: 256, scale: 100, mode: 'full', corner: 'top-right' },
    horizon: { show: true, width: 480, thickness: 1, offsetY: 0, showEvents: true, showMarker: true },
    alarm:   { show: true, width: 280, scale: 100, showCountdown: true, corner: 'bottom-left' },
    focus:   { show: true, width: 280, scale: 100, maxItems: 2, showTimeBadges: true },
    topBar:  { show: true, scale: 100, showDate: true, showMic: true, showSleep: true },
    answer:  { width: 720, maxHeightPct: 72, fontSize: 18, autoDismissSec: 0 }
  },
  singularity: {
    mode: 'core', width: 160, height: 160, anchor: 'top-center',
    idleMode: 'hidden', density: 'balanced', speed: 1.0,
    reactivity: 'balanced', colorMode: 'accent'
  },
  accentPreset: 'theme',
  surfacePreset: 'original'
};
window.DEFAULT_CUSTOM_CONFIG = DEFAULT_CUSTOM_CONFIG;

const CustomLayoutEngine = (() => {
  function cloneDeep(obj) { return JSON.parse(JSON.stringify(obj)); }
  function mergeDefaults(def, raw) {
    const out = cloneDeep(def);
    if (!raw || typeof raw !== 'object') return out;
    for (const k of Object.keys(def)) {
      if (raw[k] === undefined) continue;
      if (def[k] && typeof def[k] === 'object' && !Array.isArray(def[k])) {
        out[k] = mergeDefaults(def[k], raw[k]);
      } else {
        out[k] = raw[k];
      }
    }
    return out;
  }

  const LAYOUT_PRESETS = {
    balanced: () => cloneDeep(DEFAULT_CUSTOM_CONFIG),
    pure: () => {
      const c = cloneDeep(DEFAULT_CUSTOM_CONFIG);
      c.clock.width = 380; c.clock.height = 350;
      c.widgets.weather.show = false;
      c.widgets.horizon.show = false;
      c.widgets.alarm.show = false;
      c.widgets.focus.show = false;
      return c;
    },
    study: () => {
      const c = cloneDeep(DEFAULT_CUSTOM_CONFIG);
      c.clock.width = 230; c.clock.height = 220; c.clock.offsetY = -40;
      c.widgets.focus.width = 380; c.widgets.focus.maxItems = 4;
      c.widgets.answer.width = 840;
      return c;
    },
    nightstand: () => {
      const c = cloneDeep(DEFAULT_CUSTOM_CONFIG);
      c.clock.style = 'ember'; c.clock.width = 260; c.clock.height = 240; c.clock.dimOpacity = 0.75;
      c.widgets.weather.show = false;
      c.widgets.horizon.show = false;
      c.widgets.focus.show = false;
      c.widgets.alarm.show = true;
      c.singularity.mode = 'halo';
      return c;
    }
  };

  let cfg = null;
  let personalSlots = { 1: null, 2: null };
  let saveTimer = null;
  const cachedProps = {};
  const cachedAttrs = {};
  const cachedClasses = {};

  function load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(LS.CUSTOM_LAYOUT) || 'null'); } catch (_) {}
    cfg = mergeDefaults(DEFAULT_CUSTOM_CONFIG, raw);
    if (!raw) {
      // Seed seamlessly from legacy per-key settings when upgrading
      const stStyle = lsGet(LS.CLOCK_STYLE);
      if (stStyle) cfg.clock.style = stStyle;
      if (lsGet(LS.CLOCK_FORMAT) === '24h') cfg.clock.format24 = true;
      if (lsGet(LS.CLOCK_FLAPS) === 'off') cfg.clock.showFlaps = false;
      const prec = lsGet('apollo_clock_precision');
      if (prec && prec !== 'hm') cfg.clock.showSeconds = true;
      const dim = lsGet(LS.CLOCK_DIMMER);
      if (dim === 'auto') cfg.clock.dimAuto = true;
      else if (dim && !isNaN(Number(dim))) cfg.clock.dimOpacity = Math.max(0.2, Math.min(1, Number(dim) / 100));
      const ts = lsGet(LS.THINKING_STYLE);
      if (ts === 'vustrip' || ts === 'escapement' || ts === 'scramble') {
        cfg.singularity.mode = ts === 'vustrip' ? 'vustrip' : (ts === 'escapement' ? 'escapement' : 'core');
      }
    }
    try {
      const savedSlots = JSON.parse(localStorage.getItem(LS.CUSTOM_PRESETS) || 'null');
      if (savedSlots && typeof savedSlots === 'object') {
        if (savedSlots[1]) personalSlots[1] = mergeDefaults(DEFAULT_CUSTOM_CONFIG, savedSlots[1]);
        if (savedSlots[2]) personalSlots[2] = mergeDefaults(DEFAULT_CUSTOM_CONFIG, savedSlots[2]);
      }
    } catch (_) {}
    return cfg;
  }

  function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!cfg) return;
    try { localStorage.setItem(LS.CUSTOM_LAYOUT, JSON.stringify(cfg)); } catch (_) {}
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 180);
  }

  function setProp(r, key, val) {
    if (cachedProps[key] === val) return;
    cachedProps[key] = val;
    r.setProperty(key, val);
  }
  function setAttr(b, key, val) {
    if (cachedAttrs[key] === val) return;
    cachedAttrs[key] = val;
    b.setAttribute(key, val);
  }
  function setClass(b, cls, flag) {
    if (!b || !b.classList) return;
    const bool = Boolean(flag);
    if (cachedClasses[cls] === bool) return;
    cachedClasses[cls] = bool;
    b.classList.toggle(cls, bool);
  }

  let customAccentActive = false;
  function applyAccent(b) {
    const preset = cfg?.accentPreset || 'theme';
    if (preset && preset !== 'theme' && /^#[0-9a-fA-F]{6}$/.test(preset)) {
      const n = parseInt(preset.slice(1), 16);
      const rgb = `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
      b.style.setProperty('--tod-accent', preset);
      b.style.setProperty('--tod-accent-rgb', rgb);
      b.style.setProperty('--accent', preset);
      b.style.setProperty('--accent-rgb', rgb);
      customAccentActive = true;
    } else if (customAccentActive) {
      customAccentActive = false;
      b.style.removeProperty('--tod-accent');
      b.style.removeProperty('--tod-accent-rgb');
      b.style.removeProperty('--accent');
      b.style.removeProperty('--accent-rgb');
    }
  }

  function apply(nextCfg, opts = {}) {
    if (!cfg) load();
    if (nextCfg && nextCfg !== cfg) cfg = mergeDefaults(DEFAULT_CUSTOM_CONFIG, nextCfg);
    const c = cfg;
    const r = document.documentElement.style;
    const b = document.body;

    setAttr(b, 'data-clock-style', c.clock.style);
    setAttr(b, 'data-flaps', c.clock.showFlaps ? 'on' : 'off');
    setAttr(b, 'data-clock-format', c.clock.format24 ? '24h' : '12h');
    setProp(r, '--clock-tile-w', c.clock.width + 'px');
    setProp(r, '--clock-card-h', c.clock.height + 'px');
    setProp(r, '--clock-font-size', Math.round(c.clock.height * (c.clock.fontScale / 100)) + 'px');
    setProp(r, '--clock-colon-dot', c.clock.colonDot + 'px');
    setProp(r, '--clock-colon-gap', c.clock.colonGap + 'px');
    setProp(r, '--clock-radius', c.clock.radius + 'px');
    setProp(r, '--clock-offset-y', c.clock.offsetY + 'px');
    if (!c.clock.dimAuto) {
      setProp(r, '--clock-dim-opacity', String(c.clock.dimOpacity));
    }

    setProp(r, '--weather-w', c.widgets.weather.width + 'px');
    setProp(r, '--weather-scale', String(c.widgets.weather.scale / 100));
    setAttr(b, 'data-weather-mode', c.widgets.weather.mode || 'full');
    setAttr(b, 'data-weather-corner', c.widgets.weather.corner || 'top-right');

    setProp(r, '--horizon-w', c.widgets.horizon.width + 'px');
    setProp(r, '--horizon-thickness', c.widgets.horizon.thickness + 'px');
    setProp(r, '--horizon-offset-y', c.widgets.horizon.offsetY + 'px');

    setProp(r, '--alarm-w', c.widgets.alarm.width + 'px');
    setProp(r, '--alarm-scale', String(c.widgets.alarm.scale / 100));
    setAttr(b, 'data-alarm-corner', c.widgets.alarm.corner || 'bottom-left');

    setProp(r, '--focus-w', c.widgets.focus.width + 'px');
    setProp(r, '--focus-scale', String(c.widgets.focus.scale / 100));
    setProp(r, '--topbar-scale', String(c.widgets.topBar.scale / 100));

    setProp(r, '--answer-w', c.widgets.answer.width + 'px');
    setProp(r, '--answer-max-h', c.widgets.answer.maxHeightPct + 'vh');
    setProp(r, '--answer-font-size', c.widgets.answer.fontSize + 'px');

    setClass(b, 'hide-weather', !c.widgets.weather.show);
    setClass(b, 'hide-horizon', !c.widgets.horizon.show);
    setClass(b, 'hide-alarm', !c.widgets.alarm.show);
    setClass(b, 'hide-focus', !c.widgets.focus.show);
    setClass(b, 'hide-topbar', !c.widgets.topBar.show);
    setClass(b, 'hide-top-date', !c.widgets.topBar.showDate);
    setClass(b, 'hide-top-mic', !c.widgets.topBar.showMic);
    setClass(b, 'hide-top-sleep', !c.widgets.topBar.showSleep);

    setAttr(b, 'data-singularity-mode', c.singularity.mode);
    setAttr(b, 'data-singularity-anchor', c.singularity.anchor);
    setAttr(b, 'data-singularity-idle', c.singularity.idleMode);
    setAttr(b, 'data-singularity-density', c.singularity.density);
    setAttr(b, 'data-singularity-color', c.singularity.colorMode);
    const surf = ['original', 'rounded', 'flat', 'seamless', 'glass'].includes(c.surfacePreset) ? c.surfacePreset : 'original';
    setAttr(b, 'data-surface', surf);
    setProp(r, '--singularity-w', c.singularity.width + 'px');
    setProp(r, '--singularity-h', c.singularity.height + 'px');
    setProp(r, '--singularity-speed', String(c.singularity.speed));

    applyAccent(b);
    if (opts.immediate) flushSave();
    else if (!opts.skipSave) scheduleSave();
    return c;
  }

  function syncSideEffects(prevClockStyle) {
    const c = cfg;
    if (typeof FlipClockRenderer !== 'undefined') {
      if (FlipClockRenderer.syncFromCustomConfig) FlipClockRenderer.syncFromCustomConfig(c, prevClockStyle !== c.clock.style);
    }
    if (typeof SolarHorizonSVG !== 'undefined' && SolarHorizonSVG.render) SolarHorizonSVG.render(true);
    if (typeof renderWhisperRail === 'function') renderWhisperRail();
    if (typeof ThinkingAnimEngine !== 'undefined' && ThinkingAnimEngine.syncFromSingularity) {
      ThinkingAnimEngine.syncFromSingularity(c.singularity.mode);
    }
    if (typeof UIMotion !== 'undefined' && UIMotion.syncTargets) UIMotion.syncTargets();
    try { window.dispatchEvent(new CustomEvent('apollo:layout-sync')); } catch (_) {}
  }

  function setPath(path, val, immediate = false) {
    if (!cfg) load();
    const prevStyle = cfg.clock.style;
    const parts = path.split('.');
    let cur = cfg;
    for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
    cur[parts[parts.length - 1]] = val;
    apply(cfg, { immediate });
    syncSideEffects(prevStyle);
    return cfg;
  }

  function getPath(path) {
    if (!cfg) load();
    const parts = path.split('.');
    let cur = cfg;
    for (let i = 0; i < parts.length; i++) cur = cur?.[parts[i]];
    return cur;
  }

  function getDefaultPath(path) {
    const parts = path.split('.');
    let cur = DEFAULT_CUSTOM_CONFIG;
    for (let i = 0; i < parts.length; i++) cur = cur?.[parts[i]];
    return cur;
  }

  function applyPreset(name) {
    if (!LAYOUT_PRESETS[name]) return false;
    const prevStyle = cfg ? cfg.clock.style : 'fliqlo';
    cfg = LAYOUT_PRESETS[name]();
    apply(cfg, { immediate: true });
    syncSideEffects(prevStyle);
    if (typeof TimeThemeEngine !== 'undefined') TimeThemeEngine.apply(true);
    return true;
  }

  function saveSlot(slot) {
    if (!cfg) load();
    personalSlots[slot] = cloneDeep(cfg);
    try { localStorage.setItem(LS.CUSTOM_PRESETS, JSON.stringify(personalSlots)); } catch (_) {}
  }

  function applySlot(slot) {
    if (!personalSlots[slot]) return false;
    const prevStyle = cfg ? cfg.clock.style : 'fliqlo';
    cfg = mergeDefaults(DEFAULT_CUSTOM_CONFIG, personalSlots[slot]);
    apply(cfg, { immediate: true });
    syncSideEffects(prevStyle);
    if (typeof TimeThemeEngine !== 'undefined') TimeThemeEngine.apply(true);
    return true;
  }

  function resetAll() {
    const prevStyle = cfg ? cfg.clock.style : 'fliqlo';
    cfg = cloneDeep(DEFAULT_CUSTOM_CONFIG);
    try {
      localStorage.removeItem(LS.CLOCK_STYLE);
      localStorage.removeItem(LS.CLOCK_FORMAT);
      localStorage.removeItem(LS.CLOCK_FLAPS);
      localStorage.removeItem(LS.CLOCK_DIMMER);
      localStorage.removeItem('apollo_clock_precision');
      localStorage.removeItem(LS.THINKING_STYLE);
    } catch (_) {}
    apply(cfg, { immediate: true });
    if (typeof TimeThemeEngine !== 'undefined') {
      TimeThemeEngine.setThemePack('daylight-paper');
      TimeThemeEngine.setDaylightPaperAuto(false);
      TimeThemeEngine.setOverride('auto');
    }
    syncSideEffects(prevStyle);
  }

  function exportAll() {
    if (!cfg) load();
    return { layout: cloneDeep(cfg), presets: cloneDeep(personalSlots) };
  }

  function importAll(data) {
    if (!data || typeof data !== 'object') return false;
    const prevStyle = cfg ? cfg.clock.style : 'fliqlo';
    if (data.layout) cfg = mergeDefaults(DEFAULT_CUSTOM_CONFIG, data.layout);
    if (data.presets && typeof data.presets === 'object') {
      if (data.presets[1]) personalSlots[1] = mergeDefaults(DEFAULT_CUSTOM_CONFIG, data.presets[1]);
      if (data.presets[2]) personalSlots[2] = mergeDefaults(DEFAULT_CUSTOM_CONFIG, data.presets[2]);
      try { localStorage.setItem(LS.CUSTOM_PRESETS, JSON.stringify(personalSlots)); } catch (_) {}
    }
    apply(cfg, { immediate: true });
    syncSideEffects(prevStyle);
    return true;
  }

  window.addEventListener('pagehide', flushSave);

  return {
    load,
    get: () => cfg || load(),
    apply,
    applyAccent,
    setPath,
    update: setPath,
    getPath,
    getDefaultPath,
    applyPreset,
    saveSlot,
    applySlot,
    hasSlot: (slot) => Boolean(personalSlots[slot]),
    resetAll,
    exportAll,
    importAll,
    flushSave
  };
})();
window.applyCustomLayout = (c) => CustomLayoutEngine.apply(c);


/* =========================================================================
   MODULE 2: DECOUPLED REACTIVE STORE (ApolloStore)
   ========================================================================= */
const ApolloStore = (() => {
  const config = ConfigLoader.load();
  let tasks = [];
  let reminders = [];
  let alarms = [];
  let morningInbox = [];
  let tasksV2 = [];
  let offlineQueue = [];
  let syncOutbox = [];
  let masterMemory = [];
  let studyStats = {};
  let calendarCache = { events: [], ts: 0 };
  let localCalendarEvents = [];
  let savedTimer = null;
  let savedPomodoro = null;
  let savedStopwatch = null;
  try {
    const rawTasks = JSON.parse(localStorage.getItem(LS.TASKS) || '[]');
    if (Array.isArray(rawTasks)) tasks = rawTasks.filter((t) => t && typeof t === 'object');
  } catch (_) {}
  try {
    const rawRems = JSON.parse(localStorage.getItem(LS.REMINDERS) || '[]');
    if (Array.isArray(rawRems)) reminders = rawRems.filter((r) => r && typeof r === 'object');
  } catch (_) {}
  try {
    const rawAlarms = JSON.parse(localStorage.getItem(LS.ALARMS) || '[]');
    if (Array.isArray(rawAlarms)) alarms = rawAlarms.filter((a) => a && typeof a === 'object');
  } catch (_) {}
  let savedDeskMode = 'normal';
  try {
    const rawDm = String(localStorage.getItem(LS.DESK_MODE) || 'normal').toLowerCase();
    if (rawDm === 'study' || rawDm === 'chill' || rawDm === 'normal') savedDeskMode = rawDm;
    // Never auto-lock into sleep on boot from saved deskMode
  } catch (_) {}
  try {
    const rawMem = JSON.parse(localStorage.getItem('apollo_master_memory_v1') || 'null');
    if (rawMem !== null && typeof rawMem === 'object') masterMemory = rawMem;
  } catch (_) {}
  try {
    const rawStats = JSON.parse(localStorage.getItem('apollo_study_stats_v1') || 'null');
    if (rawStats && typeof rawStats === 'object') studyStats = rawStats;
  } catch (_) {}
  try {
    const rawCal = JSON.parse(localStorage.getItem('apollo_calendar_cache_v1') || 'null');
    if (rawCal && typeof rawCal === 'object') calendarCache = rawCal;
  } catch (_) {}
  try {
    const rawLocCal = JSON.parse(localStorage.getItem('apollo_local_calendar_events_v1') || '[]');
    if (Array.isArray(rawLocCal)) localCalendarEvents = rawLocCal;
  } catch (_) {}
  try {
    const t = JSON.parse(localStorage.getItem('apollo_timer_state_v1') || 'null');
    if (t && typeof t === 'object') {
      if (t.active && !t.paused && t.savedAt) {
        const elapsed = Math.max(0, Math.floor((Date.now() - Number(t.savedAt)) / 1000));
        t.remainSec = Math.max(0, Number(t.remainSec || 0) - elapsed);
      }
      savedTimer = t;
    }
  } catch (_) {}
  try {
    const p = JSON.parse(localStorage.getItem('apollo_pomodoro_state_v1') || 'null');
    if (p && typeof p === 'object') {
      if (p.active && !p.paused && p.savedAt) {
        const elapsed = Math.max(0, Math.floor((Date.now() - Number(p.savedAt)) / 1000));
        p.remainSec = Math.max(0, Number(p.remainSec || 0) - elapsed);
      }
      savedPomodoro = p;
    }
  } catch (_) {}
  try {
    const sw = JSON.parse(localStorage.getItem('apollo_stopwatch_state_v1') || 'null');
    if (sw && typeof sw === 'object') {
      if (sw.running && sw.savedAt) {
        sw.elapsedMs = Number(sw.elapsedMs || 0) + Math.max(0, Date.now() - Number(sw.savedAt));
        sw.startPerf = performance.now();
      }
      savedStopwatch = sw;
    }
  } catch (_) {}
  try {
    const rawInb = JSON.parse(localStorage.getItem(LS.MORNING_INBOX) || '[]');
    if (Array.isArray(rawInb)) morningInbox = rawInb;
  } catch (_) {}
  try {
    const rawV2 = JSON.parse(localStorage.getItem(LS.TASKS_V2) || '[]');
    if (Array.isArray(rawV2)) tasksV2 = rawV2;
  } catch (_) {}
  try {
    const rawOQ = JSON.parse(localStorage.getItem(LS.OFFLINE_QUEUE) || '[]');
    if (Array.isArray(rawOQ)) offlineQueue = rawOQ;
  } catch (_) {}
  try {
    const rawSO = JSON.parse(localStorage.getItem(LS.SYNC_OUTBOX) || '[]');
    if (Array.isArray(rawSO)) syncOutbox = rawSO;
  } catch (_) {}

  const state = {
    config,
    mode: 'AMBIENT_IDLE', // AMBIENT_IDLE | LISTENING | THINKING | SPEAKING | FOLLOW_UP | MUSIC_MODE | ALERT | BEDSIDE_SLEEP | DEEP_SLEEP | BLACKOUT_SLEEP
    deskMode: savedDeskMode, // normal | study | chill | sleep
    tod: '',
    isMuted: false,
    audioLevel: 0,
    simAudio: false,
    activeCard: null,
    statusPill: '',
    transcript: '',
    replyText: '',
    weather: null,
    air: null,
    skyOverride: 'live',
    tasks,
    tasksV2,
    offlineQueue,
    syncOutbox,
    reminders,
    alarms,
    masterMemory,
    studyStats,
    calendarCache,
    localCalendarEvents,
    ringingAlarm: null,
    connectivity: { state: 'ONLINE_CLOUD', cloudOk: true, lanOk: false, lastProbeAt: 0 },
    sleep: {
      active: false,
      tier: lsGet(LS.SLEEP_MODE_TIER) || 'deep',
      silentOutput: false,
      enteredAt: 0,
      workingSilently: false,
      soundTimerMin: 0,
      soundEndsAt: 0,
      bedsidePromptPending: false,
      earlyAwakeDismissed: false,
      preGlowAlpha: 0
    },
    remDiffLog: null,
    morningInbox,
    stopwatch: savedStopwatch || { running: false, elapsedMs: 0, startPerf: 0, laps: [] },
    timer: savedTimer || { active: false, totalSec: 0, remainSec: 0, paused: false, label: 'Focus Timer' },
    micDiag: { engine: 'Initializing…', statusLine: 'Mic: Tap Clock or press Spacebar to speak' },
    pomodoro: savedPomodoro || {
      active: false, phase: 'focus', cycle: 1, totalCycles: 4,
      focusSec: 25 * 60, breakSec: 5 * 60, longBreakSec: 15 * 60,
      remainSec: 25 * 60, paused: false, label: 'Pomodoro'
    },
    gateway: { online: false, kvEnabled: false, aiEnabled: false, ttsEnabled: false, ttsPrimaryVoice: '', guest: false, providers: [], lastError: '' },
    routerDiag: { lastLane: '—', lastProvider: '—', lastLatencyMs: 0, lastTtfaMs: 0, lastBargeInMs: 0, lastTurnTotalMs: 0, lastSearchSource: '—', hedgedWins: 0, health: {} },
    ttsDiag: {
      level: (config.geminiKey || config.gatewayUrl) ? 'warn' : 'err',
      statusLine: config.geminiKey
        ? `Voice: Ready (Gemini ${ConfigLoader.activeVoiceName(config)} — tap Test Gemini TTS)`
        : (config.gatewayUrl
          ? 'Voice: Edge Gateway linked (verifying /api/status…)'
          : 'Voice: No Gemini API key saved — will fall back to browser speechSynthesis'),
      attemptLog: 'Attempt trace: none yet'
    }
  };

  const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  const TOMBSTONE_CAP = 250;
  let deletedIds = {};
  try {
    const rawDel = JSON.parse(localStorage.getItem(LS.SYNC_TOMBSTONES) || '{}');
    if (rawDel && typeof rawDel === 'object') deletedIds = rawDel;
  } catch (_) {}

  function pruneDeletedIds(mapObj) {
    const cutoff = Date.now() - TOMBSTONE_TTL_MS;
    const out = {};
    if (!mapObj || typeof mapObj !== 'object') return out;
    Object.keys(mapObj).forEach((bucket) => {
      const entries = mapObj[bucket];
      if (!entries || typeof entries !== 'object') return;
      const kept = Object.keys(entries)
        .map((id) => [id, Number(entries[id] || 0)])
        .filter((pair) => pair[1] >= cutoff)
        .sort((a, b) => b[1] - a[1])
        .slice(0, TOMBSTONE_CAP);
      if (kept.length) {
        out[bucket] = {};
        kept.forEach((pair) => { out[bucket][pair[0]] = pair[1]; });
      }
    });
    return out;
  }
  deletedIds = pruneDeletedIds(deletedIds);

  function saveDeletedIds() {
    deletedIds = pruneDeletedIds(deletedIds);
    lsSet(LS.SYNC_TOMBSTONES, JSON.stringify(deletedIds));
  }

  let syncPushTimer = null;
  let applyingRemoteSync = false;
  function scheduleSyncPush() {
    if (applyingRemoteSync || (state.gateway && state.gateway.guest)) return;
    clearTimeout(syncPushTimer);
    syncPushTimer = setTimeout(() => {
      if (state.gateway && state.gateway.guest) return;
      if (typeof CloudGateway !== 'undefined' && state.gateway.online) {
        CloudGateway.syncMemory('push').catch(() => {});
      } else if (typeof SyncOutboxEngine !== 'undefined' && SyncOutboxEngine.enqueue) {
        SyncOutboxEngine.enqueue('memory_push', { source: 'store', ts: Date.now() });
      }
    }, 1600);
  }

  const listeners = new Set();
  return {
    get: () => state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(topic) { listeners.forEach((fn) => { try { fn(state, topic); } catch (e) { console.error(e); } }); },
    setRemoteSyncFlag(flag) { applyingRemoteSync = Boolean(flag); },
    scheduleSyncPush,
    getDeletedIds() { return deletedIds; },
    markDeleted(bucket, id) {
      if (!bucket || id == null) return;
      const k = String(id);
      if (!deletedIds[bucket]) deletedIds[bucket] = {};
      deletedIds[bucket][k] = Date.now();
      saveDeletedIds();
      scheduleSyncPush();
    },
    mergeDeletedIds(remoteMap) {
      if (!remoteMap || typeof remoteMap !== 'object') return;
      Object.keys(remoteMap).forEach((bucket) => {
        const entries = remoteMap[bucket];
        if (!entries || typeof entries !== 'object') return;
        if (!deletedIds[bucket]) deletedIds[bucket] = {};
        Object.keys(entries).forEach((id) => {
          const ts = Number(entries[id] || 0);
          if (ts > Number(deletedIds[bucket][id] || 0)) deletedIds[bucket][id] = ts;
        });
      });
      saveDeletedIds();
    },
    setMode(nextMode) {
      if (state.mode === nextMode) return;
      const prev = state.mode;
      state.mode = nextMode;
      document.body.setAttribute('data-state', nextMode);
      this.emit('mode', prev);
    },
    setDeskMode(nextDeskMode) {
      const valid = ['normal', 'study', 'chill', 'sleep'];
      const clean = valid.indexOf(nextDeskMode) >= 0 ? nextDeskMode : 'normal';
      state.deskMode = clean;
      if (document.body) document.body.setAttribute('data-desk-mode', clean);
      try { localStorage.setItem(LS.DESK_MODE, clean === 'sleep' ? 'normal' : clean); } catch (_) {}
      this.emit('deskMode');
    },
    setTTSDiag(level, statusLine, attemptLog) {
      state.ttsDiag = {
        level,
        statusLine,
        attemptLog: attemptLog || state.ttsDiag.attemptLog
      };
      this.emit('ttsDiag');
    },
    saveTasks() {
      try { localStorage.setItem(LS.TASKS, JSON.stringify(state.tasks)); } catch (_) {}
      this.emit('tasks');
      scheduleSyncPush();
    },
    saveTasksV2() {
      try { localStorage.setItem(LS.TASKS_V2, JSON.stringify(state.tasksV2.slice(0, 120))); } catch (_) {}
      this.emit('tasksV2');
      scheduleSyncPush();
    },
    saveOfflineQueue() {
      try { localStorage.setItem(LS.OFFLINE_QUEUE, JSON.stringify(state.offlineQueue.slice(0, 10))); } catch (_) {}
      this.emit('offlineQueue');
    },
    saveSyncOutbox() {
      try { localStorage.setItem(LS.SYNC_OUTBOX, JSON.stringify(state.syncOutbox.slice(0, 40))); } catch (_) {}
      this.emit('syncOutbox');
    },
    saveReminders() {
      try { localStorage.setItem(LS.REMINDERS, JSON.stringify(state.reminders)); } catch (_) {}
      this.emit('reminders');
      scheduleSyncPush();
    },
    saveAlarms() {
      try { localStorage.setItem(LS.ALARMS, JSON.stringify(state.alarms)); } catch (_) {}
      this.emit('alarms');
      scheduleSyncPush();
    },
    saveMasterMemory() {
      try { localStorage.setItem('apollo_master_memory_v1', JSON.stringify(state.masterMemory)); } catch (_) {}
      this.emit('masterMemory');
      scheduleSyncPush();
    },
    saveStudyStats() {
      try { localStorage.setItem('apollo_study_stats_v1', JSON.stringify(state.studyStats)); } catch (_) {}
      this.emit('studyStats');
      scheduleSyncPush();
    },
    saveTimerState() {
      try {
        localStorage.setItem('apollo_timer_state_v1', JSON.stringify({ ...state.timer, savedAt: Date.now() }));
      } catch (_) {}
    },
    savePomodoroState() {
      try {
        localStorage.setItem('apollo_pomodoro_state_v1', JSON.stringify({ ...state.pomodoro, savedAt: Date.now() }));
      } catch (_) {}
    },
    saveStopwatchState() {
      try {
        localStorage.setItem('apollo_stopwatch_state_v1', JSON.stringify({ ...state.stopwatch, savedAt: Date.now() }));
      } catch (_) {}
    },
    saveMorningInbox() {
      try { localStorage.setItem(LS.MORNING_INBOX, JSON.stringify(state.morningInbox.slice(0, 20))); } catch (_) {}
      this.emit('morningInbox');
    },
    pushMorningInbox(item) {
      if (!item || typeof item !== 'object') return;
      state.morningInbox.unshift({
        ts: item.ts || Date.now(),
        query: String(item.query || 'Overnight Update'),
        speak: String(item.speak || ''),
        display: String(item.display || item.speak || ''),
        sources: Array.isArray(item.sources) ? item.sources : [],
        searchUrl: String(item.searchUrl || ''),
        kind: String(item.kind || 'answer')
      });
      state.morningInbox = state.morningInbox.slice(0, 20);
      this.saveMorningInbox();
    },
    clearMorningInbox() {
      state.morningInbox = [];
      this.saveMorningInbox();
    },
    setMicDiag(engine, statusLine) {
      state.micDiag = { engine: engine || state.micDiag.engine, statusLine: statusLine || state.micDiag.statusLine };
      this.emit('micDiag');
    }
  };
})();

/* =========================================================================
   MODULE 3: SPRING PHYSICS ENGINE (STIFFNESS 260, DAMPING 26 — INTERRUPTIBLE)
   ========================================================================= */
class Spring {
  constructor(value = 0, stiffness = 260, damping = 26) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }
  setTarget(t) { this.target = t; }
  snap(v) { this.value = v; this.target = v; this.velocity = 0; }
  step(dt) {
    const clampedDt = Math.min(dt, 0.05);
    const force = -this.stiffness * (this.value - this.target);
    const damp = -this.damping * this.velocity;
    this.velocity += (force + damp) * clampedDt;
    this.value += this.velocity * clampedDt;
    if (Math.abs(this.target - this.value) < 0.0005 && Math.abs(this.velocity) < 0.0005) {
      this.value = this.target;
      this.velocity = 0;
      return false;
    }
    return true;
  }
}

const UIMotion = (() => {
  const ambientOpacity = new Spring(1, 260, 26);
  const ambientScale = new Spring(1, 260, 26);
  const singOpacity = new Spring(0, 260, 26);
  const singOffsetX = new Spring(0, 240, 26);
  const cardProgress = new Spring(0, 260, 26);
  const wakeThread = new Spring(0, 220, 24);
  let rafId = null;
  let lastT = 0;

  function tick(now) {
    const dt = lastT ? (now - lastT) / 1000 : 0.016;
    lastT = now;
    const moving =
      ambientOpacity.step(dt) |
      ambientScale.step(dt) |
      singOpacity.step(dt) |
      singOffsetX.step(dt) |
      cardProgress.step(dt) |
      wakeThread.step(dt);

    const ambEl = $('ambient-layer');
    ambEl.style.opacity = ambientOpacity.value.toFixed(4);
    ambEl.style.transform = `scale(${ambientScale.value.toFixed(4)})`;
    ambEl.style.pointerEvents = ambientOpacity.value > 0.5 ? 'auto' : 'none';

    const sModeRaw = (typeof CustomLayoutEngine !== 'undefined' && CustomLayoutEngine.get().singularity?.mode) || 'core';
    const isCanvasMode = (sModeRaw === 'core' || sModeRaw === 'halo');
    const el = $('singularity-canvas');
    if (el) el.style.opacity = isCanvasMode ? singOpacity.value.toFixed(4) : '0';

    const cardEl = $('card-mount');
    const cp = cardProgress.value;
    cardEl.style.opacity = Math.max(0, Math.min(1, cp)).toFixed(4);
    cardEl.style.transform = `translate3d(0, ${((1 - cp) * 18).toFixed(2)}px, 0) scale(${(0.96 + cp * 0.04).toFixed(4)})`;

    if (isCanvasMode) SingularityRenderer.setLayoutOffset(singOffsetX.value, wakeThread.value);

    if (moving) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
      lastT = 0;
      if (ApolloStore.get().mode === 'AMBIENT_IDLE' && singOpacity.value < 0.01) {
        SingularityRenderer.stop();
      }
    }
  }

  function ensureRunning() {
    if (!rafId) {
      lastT = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function isSleepModeState(mode) {
    return mode === 'BEDSIDE_SLEEP' || mode === 'DEEP_SLEEP' || mode === 'BLACKOUT_SLEEP';
  }

  function syncTargets() {
    const st = ApolloStore.get();
    const isIdle = st.mode === 'AMBIENT_IDLE';
    const isMusic = st.mode === 'MUSIC_MODE';
    const isSleep = isSleepModeState(st.mode);
    const hasCard = !isIdle && !isMusic && !isSleep && Boolean(st.activeCard);

    const sCfg = (typeof CustomLayoutEngine !== 'undefined') ? CustomLayoutEngine.get().singularity : { mode: 'core', anchor: 'top-center', idleMode: 'hidden' };
    const sMode = sCfg.mode === 'flap' ? 'scramble' : (sCfg.mode || 'core');
    const isCanvasMode = sMode === 'core' || sMode === 'halo';
    const isVu = sMode === 'vustrip';
    const idleAmbient = isIdle && sCfg.idleMode === 'ambient' && isCanvasMode;
    if (document.body) document.body.classList.toggle('has-active-card', hasCard);
    ambientOpacity.setTarget(isIdle ? 1 : ((isMusic || isSleep) ? 0 : (hasCard ? 0.08 : 0.14)));
    ambientScale.setTarget(isIdle ? 1 : 0.92);
    singOpacity.setTarget((isSleep || isYT || !isCanvasMode) ? 0 : (isIdle ? (idleAmbient ? 0.42 : 0) : (isMusic ? 0.52 : 1)));
    singOffsetX.setTarget((hasCard && sCfg.anchor === 'left-of-card') ? -0.25 : 0);
    cardProgress.setTarget(hasCard ? 1 : 0);
    wakeThread.setTarget((isSleep || isYT || !isCanvasMode) ? 0 : (isIdle ? (idleAmbient ? 1 : 0) : 1));

    const overlayVisible = !isIdle && !isMusic && !isSleep && !isYT;
    const ovEl = $('active-overlay');
    if (ovEl) {
      ovEl.classList.toggle('interactive', overlayVisible);
      ovEl.classList.toggle('visible', overlayVisible);
      if (!overlayVisible) {
        ovEl.style.opacity = '';
        ovEl.style.pointerEvents = '';
      }
    }
    if (!isSleep && typeof syncScreenDimmer === 'function') syncScreenDimmer();
    const musicLayerEl = $('music-layer');
    if (musicLayerEl) musicLayerEl.classList.toggle('active', isMusic);
    const sleepCurtainEl = $('sleep-curtain');
    if (sleepCurtainEl) sleepCurtainEl.classList.toggle('active', isSleep);
    WeatherPollutionService.setPaused(st.mode === 'BLACKOUT_SLEEP' || isYT);

    if (isSleep || isYT || !isCanvasMode) SingularityRenderer.stop();
    else if (!isIdle || idleAmbient) SingularityRenderer.start();
    if (typeof ThinkingAnimEngine !== 'undefined') ThinkingAnimEngine.sync(st.mode);
    ensureRunning();
  }

  return { syncTargets };
})();


const CognitiveGraphEngine = (() => {
  let graph = {
    nodes: [],
    edges: [],
    persona: {
      tone: 'calm-concise',
      verbosity: 'short',
      humor: 'subtle',
      directness: 'high',
      studyStyle: 'first-principles-examples',
      peakFocusHours: 'evening',
      motivators: ['clarity', 'speed'],
      petPeeves: ['fluff', 'filler']
    },
    lastPrunedAt: 0
  };
  try {
    const saved = JSON.parse(localStorage.getItem(LS.COG_GRAPH) || 'null');
    if (saved && Array.isArray(saved.nodes)) {
      graph = { ...graph, ...saved, edges: Array.isArray(saved.edges) ? saved.edges : [] };
    }
  } catch (_) {}

  function persist() {
    try {
      graph.nodes = graph.nodes.slice(0, 120);
      graph.edges = graph.edges.slice(0, 240);
      localStorage.setItem(LS.COG_GRAPH, JSON.stringify(graph));
    } catch (_) {}
  }

  function slugify(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().replace(/\s+/g, '_').slice(0, 40);
  }

  function upsertNode({ type = 'fact', topicKey = '', summary = '', weight = 0.72, confidence = 0.88, pinned = false, sensitivity = 'standard' }) {
    const sum = LocationSanitizer.scrub(String(summary || '').trim()).slice(0, 180);
    const key = slugify(topicKey || sum.split(/\s+/).slice(0, 5).join('_'));
    if (!sum || !key) return null;
    const now = Date.now();
    let node = graph.nodes.find((n) => n.topic_key === key);
    if (node) {
      node.summary = sum;
      node.type = type || node.type;
      node.weight = Math.min(1, Math.max(node.weight, weight) + 0.08);
      node.confidence = Math.min(1, (node.confidence + confidence) * 0.55);
      node.reinforcement_count = (node.reinforcement_count || 1) + 1;
      node.pinned = node.pinned || Boolean(pinned);
      node.sensitivity = sensitivity || node.sensitivity || 'standard';
      node.updatedAt = now;
    } else {
      node = {
        id: now + Math.floor(Math.random() * 999),
        type,
        topic_key: key,
        summary: sum,
        weight: Math.max(0.1, Math.min(1, weight)),
        confidence: Math.max(0.1, Math.min(1, confidence)),
        recency_decay: 0.04,
        reinforcement_count: 1,
        pinned: Boolean(pinned),
        sensitivity,
        updatedAt: now
      };
      graph.nodes.unshift(node);
    }
    persist();
    return node;
  }

  function linkNodes(keyA, keyB, rel = 'co_occurs', delta = 0.15) {
    const a = slugify(keyA);
    const b = slugify(keyB);
    if (!a || !b || a === b) return;
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    let edge = graph.edges.find((e) => e.src === lo && e.dst === hi && e.rel === rel);
    if (edge) {
      edge.weight = Math.min(1, edge.weight + delta * (1 - edge.weight));
      edge.updatedAt = Date.now();
    } else {
      graph.edges.unshift({ id: Date.now() + Math.floor(Math.random() * 999), src: lo, dst: hi, rel, weight: Math.min(1, 0.35 + delta), updatedAt: Date.now() });
    }
    persist();
  }

  function recordContradiction(topicKey) {
    const k = slugify(topicKey);
    const n = graph.nodes.find((x) => x.topic_key === k);
    if (n && !n.pinned) {
      n.confidence = +(n.confidence * 0.65).toFixed(3);
      n.updatedAt = Date.now();
      persist();
    }
  }

  function baseActivation(node, nowMs) {
    const days = Math.max(0, (nowMs - (node.updatedAt || nowMs)) / 86400000);
    const decay = node.pinned ? 1 : Math.exp(-(node.recency_decay || 0.04) * days);
    const freqBoost = 0.08 * Math.log(1 + (node.reinforcement_count || 1));
    return Math.max(0, Math.min(1, (node.weight || 0.7) * (node.confidence || 0.85) * decay + freqBoost));
  }

  function spreadActivate(query, limit = 5) {
    const now = Date.now();
    const toks = String(query || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3);
    const scores = new Map();
    const nodeByKey = new Map();
    for (const n of graph.nodes) {
      nodeByKey.set(n.topic_key, n);
      const act = baseActivation(n, now);
      let match = 0;
      const hay = `${n.topic_key} ${n.summary}`.toLowerCase();
      for (const t of toks) {
        if (hay.includes(t)) match += 0.32;
      }
      if (match > 0 || n.pinned) scores.set(n.topic_key, act + match);
    }
    // 2-hop spreading activation across edges
    for (let hop = 0; hop < 2; hop++) {
      const snapshot = [...scores.entries()];
      for (const [k, sc] of snapshot) {
        if (sc < 0.25) continue;
        for (const e of graph.edges) {
          const nb = e.src === k ? e.dst : (e.dst === k ? e.src : '');
          if (!nb || !nodeByKey.has(nb)) continue;
          const prop = sc * e.weight * 0.45;
          scores.set(nb, Math.max(scores.get(nb) || 0, prop));
        }
      }
    }
    return [...scores.entries()]
      .map(([k, sc]) => ({ node: nodeByKey.get(k), score: sc }))
      .filter((x) => x.node && x.node.sensitivity !== 'local_only')
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.node);
  }

  function learnCoActivation(query, items = []) {
    const qNode = upsertNode({ type: 'pattern', summary: query, weight: 0.55, confidence: 0.75 });
    const actNodes = spreadActivate(query, 3);
    if (qNode) {
      for (const an of actNodes) {
        linkNodes(qNode.topic_key, an.topic_key, 'co_occurs', 0.15);
      }
    }
    for (const it of items) {
      if (it && it.value) {
        const n = upsertNode({ type: 'fact', topicKey: it.topicKey, summary: it.value, weight: 0.75, confidence: 0.9 });
        if (n && qNode) linkNodes(n.topic_key, qNode.topic_key, 'prefers_for', 0.15);
      }
    }
  }

  function pruneNightly() {
    const now = Date.now();
    graph.nodes = graph.nodes.filter((n) => n.pinned || baseActivation(n, now) >= 0.12);
    const liveKeys = new Set(graph.nodes.map((n) => n.topic_key));
    graph.edges = graph.edges.filter((e) => e.weight >= 0.08 && liveKeys.has(e.src) && liveKeys.has(e.dst));
    graph.lastPrunedAt = now;
    persist();
  }

  function compilePersonaVector(query = '', maxChars = 750) {
    const p = graph.persona;
    const activated = spreadActivate(query, 5);
    const lines = [
      `Persona: tone=${p.tone}; style=${p.studyStyle}; directness=${p.directness}; focus=${p.peakFocusHours}; avoid=${(p.petPeeves || []).join(',')}`
    ];
    if (activated.length) {
      lines.push(`Activated Context: ${activated.map((n) => `${n.summary}`).join(' | ')}`);
    }
    return lines.join('\n').slice(0, maxChars);
  }

  function togglePin(id) {
    const n = graph.nodes.find((x) => x.id === id);
    if (n) { n.pinned = !n.pinned; persist(); return n.pinned; }
    return false;
  }

  function removeNode(id) {
    const hit = graph.nodes.find((x) => x.id === id);
    graph.nodes = graph.nodes.filter((x) => x.id !== id);
    if (hit) graph.edges = graph.edges.filter((e) => e.src !== hit.topic_key && e.dst !== hit.topic_key);
    persist();
  }

  function mergeRemote(remNodes, remEdges) {
    let changed = false;
    const nMap = new Map(graph.nodes.map((n) => [String(n.id), n]));
    for (const rn of (Array.isArray(remNodes) ? remNodes : [])) {
      if (!rn || !rn.id) continue;
      const cur = nMap.get(String(rn.id));
      if (!cur || Number(rn.lastActivatedAt || 0) > Number(cur.lastActivatedAt || 0)) {
        nMap.set(String(rn.id), rn);
        changed = true;
      }
    }
    const eKey = (e) => `${e.src}->${e.dst}:${e.rel}`;
    const eMap = new Map(graph.edges.map((e) => [eKey(e), e]));
    for (const re of (Array.isArray(remEdges) ? remEdges : [])) {
      if (!re || !re.src || !re.dst) continue;
      const k = eKey(re);
      const cur = eMap.get(k);
      if (!cur || Number(re.weight || 0) > Number(cur.weight || 0)) {
        eMap.set(k, re);
        changed = true;
      }
    }
    if (changed) {
      graph.nodes = [...nMap.values()].slice(0, 120);
      graph.edges = [...eMap.values()].slice(0, 260);
      persist();
    }
    return changed;
  }

  return {
    upsertNode, linkNodes, recordContradiction, spreadActivate, learnCoActivation,
    pruneNightly, compilePersonaVector, togglePin, removeNode, mergeRemote,
    getAll: () => ({ ...graph, nodes: graph.nodes.slice(), edges: graph.edges.slice() }),
    updatePersona: (patch) => { graph.persona = { ...graph.persona, ...(patch || {}) }; persist(); }
  };
})();


const ScheduleConflictEngine = (() => {
  const BUFFER_MS = 10 * 60000;
  const HARD_CUTOFF_MIN = 22 * 60 + 30;

  function getBusyIntervalsForDate(dateObj = new Date(), excludeTaskId = null) {
    const y = dateObj.getFullYear(), m = dateObj.getMonth(), d = dateObj.getDate();
    const dayStart = new Date(y, m, d, 0, 0, 0, 0).getTime();
    const dayEnd = dayStart + 86400000 - 1;
    const blocks = [];

    const st = ApolloStore.get();
    for (const t of (st.tasksV2 || [])) {
      if (t.deletedAt || t.status === 'completed' || !t.scheduledStart || t.id === excludeTaskId) continue;
      const s = Number(t.scheduledStart);
      if (s >= dayStart && s <= dayEnd) {
        const e = s + Math.max(10, Number(t.durationMin || 30)) * 60000;
        blocks.push({ start: s, end: e, title: t.title, kind: 'task', id: t.id });
      }
    }
    return blocks.sort((a, b) => a.start - b.start);
  }

  function checkSlot(startMs, durationMin = 30, excludeTaskId = null) {
    const d = new Date(startMs);
    const endMs = startMs + Math.max(10, durationMin) * 60000;
    const endMinOfDay = new Date(endMs).getHours() * 60 + new Date(endMs).getMinutes();
    const endDaySame = new Date(endMs).getDate() === d.getDate();
    if (!endDaySame || endMinOfDay > HARD_CUTOFF_MIN) {
      return { conflict: true, reason: 'exceeds 22:30 cutoff', hit: { title: '22:30 Cutoff', start: startMs, end: endMs } };
    }
    const busy = getBusyIntervalsForDate(d, excludeTaskId);
    for (const b of busy) {
      if (startMs < (b.end + BUFFER_MS) && endMs > (b.start - BUFFER_MS)) {
        return { conflict: true, reason: `overlaps ${b.title} (10m buffer)`, hit: b };
      }
    }
    return { conflict: false, hit: null };
  }

  function findNextFreeSlot(durationMin = 30, afterMs = Date.now(), excludeTaskId = null) {
    const durMs = Math.max(10, durationMin) * 60000;
    const startDt = new Date(afterMs);
    const dayCutoff = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate(), 22, 30, 0, 0).getTime();
    const roundMin = Math.ceil(afterMs / (15 * 60000)) * (15 * 60000);
    let cursor = Math.max(roundMin, new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate(), 7, 0, 0, 0).getTime());
    while (cursor + durMs <= dayCutoff) {
      const chk = checkSlot(cursor, durationMin, excludeTaskId);
      if (!chk.conflict) return cursor;
      cursor = chk.hit ? Math.max(cursor + 15 * 60000, chk.hit.end + BUFFER_MS) : (cursor + 15 * 60000);
      cursor = Math.ceil(cursor / (5 * 60000)) * (5 * 60000);
    }
    // Fallback: next day 09:00 AM
    const tmr = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate() + 1, 9, 0, 0, 0).getTime();
    return tmr;
  }

  return { BUFFER_MS, HARD_CUTOFF_MIN, getBusyIntervalsForDate, checkSlot, findNextFreeSlot };
})();

const TaskV2Engine = (() => {
  const ENERGY_PRESETS = {
    quick: { label: 'Quick 10m', mins: 10 },
    light: { label: 'Light 25m', mins: 25 },
    focus: { label: 'Focus 50m', mins: 50 },
    deep: { label: 'Deep 90m', mins: 90 }
  };

  function normalizeTask(raw) {
    const now = Date.now();
    return {
      id: raw.id || ('tv2_' + now + '_' + Math.floor(Math.random() * 9999)),
      title: String(raw.title || raw.text || 'Untitled Task').trim(),
      notes: String(raw.notes || ''),
      status: raw.status || (raw.done ? 'completed' : (raw.scheduledStart ? 'scheduled' : 'inbox')),
      scheduledStart: raw.scheduledStart ? Number(raw.scheduledStart) : null,
      durationMin: Math.max(5, Math.min(240, Number(raw.durationMin || 25))),
      priority: /^P[1-4]$/.test(raw.priority || '') ? raw.priority : 'P2',
      energy: ENERGY_PRESETS[raw.energy] ? raw.energy : 'light',
      rrule: String(raw.rrule || ''),
      milestoneOffsetDays: raw.milestoneOffsetDays != null ? Number(raw.milestoneOffsetDays) : null,
      subtasks: Array.isArray(raw.subtasks) ? raw.subtasks : [],
      deletedAt: raw.deletedAt ? Number(raw.deletedAt) : null,
      updatedAt: Number(raw.updatedAt || now),
      legacyId: raw.legacyId || null
    };
  }

  function syncMirrorLegacyTasks() {
    const st = ApolloStore.get();
    const active = (st.tasksV2 || []).filter((t) => !t.deletedAt);
    st.tasks = active.slice(0, 50).map((t) => ({
      id: typeof t.legacyId === 'number' ? t.legacyId : (Number(String(t.id).replace(/\D/g, '').slice(-9)) || Date.now()),
      text: t.title,
      done: t.status === 'completed',
      updatedAt: t.updatedAt
    }));
    ApolloStore.saveTasks();
  }

  function migrateLegacyOnce() {
    const st = ApolloStore.get();
    if (!Array.isArray(st.tasksV2)) st.tasksV2 = [];
    const existingTitles = new Set(st.tasksV2.map((t) => t.title.toLowerCase()));
    let added = 0;
    for (const lt of (st.tasks || [])) {
      if (!lt || !lt.text) continue;
      const k = String(lt.text).trim().toLowerCase();
      if (existingTitles.has(k)) continue;
      existingTitles.add(k);
      st.tasksV2.push(normalizeTask({
        id: 'tv2_leg_' + (lt.id || added),
        title: lt.text,
        status: lt.done ? 'completed' : 'inbox',
        legacyId: lt.id,
        updatedAt: lt.updatedAt || Date.now()
      }));
      added++;
    }
    if (added > 0) ApolloStore.saveTasksV2();
  }

  function listActive(includeCompleted = true) {
    migrateLegacyOnce();
    const list = (ApolloStore.get().tasksV2 || []).filter((t) => !t.deletedAt && (includeCompleted || t.status !== 'completed'));
    const prioRank = { P1: 1, P2: 2, P3: 3, P4: 4 };
    return list.sort((a, b) => {
      const da = a.status === 'completed' ? 1 : 0;
      const db = b.status === 'completed' ? 1 : 0;
      if (da !== db) return da - db;
      if ((prioRank[a.priority] || 9) !== (prioRank[b.priority] || 9)) return (prioRank[a.priority] || 9) - (prioRank[b.priority] || 9);
      return Number(a.scheduledStart || 9e15) - Number(b.scheduledStart || 9e15);
    });
  }

  function create(opts) {
    migrateLegacyOnce();
    const st = ApolloStore.get();
    const energy = ENERGY_PRESETS[opts.energy] ? opts.energy : 'light';
    const dur = Number(opts.durationMin) || ENERGY_PRESETS[energy].mins;
    let sched = opts.scheduledStart ? Number(opts.scheduledStart) : null;
    let conflict = null;
    if (sched) {
      const chk = ScheduleConflictEngine.checkSlot(sched, dur);
      if (chk.conflict) {
        conflict = {
          requestedStart: sched,
          suggestedStart: ScheduleConflictEngine.findNextFreeSlot(dur, sched),
          reason: chk.reason
        };
      }
    }
    const task = normalizeTask({
      title: opts.title,
      notes: opts.notes || '',
      status: sched ? 'scheduled' : 'inbox',
      scheduledStart: sched,
      durationMin: dur,
      priority: opts.priority || 'P2',
      energy,
      rrule: opts.rrule || '',
      subtasks: opts.subtasks || []
    });
    st.tasksV2.unshift(task);
    ApolloStore.saveTasksV2();
    syncMirrorLegacyTasks();
    SyncOutboxEngine.enqueue('memory_push', { taskId: task.id });
    return { task, conflict };
  }

  function scheduleBlock(id, startMs, durationMin = null) {
    const st = ApolloStore.get();
    const t = (st.tasksV2 || []).find((x) => x.id === id && !x.deletedAt);
    if (!t) return { ok: false };
    const dur = durationMin || t.durationMin || 30;
    const chk = ScheduleConflictEngine.checkSlot(startMs, dur, t.id);
    t.scheduledStart = startMs;
    t.durationMin = dur;
    t.status = 'scheduled';
    t.updatedAt = Date.now();
    ApolloStore.saveTasksV2();
    syncMirrorLegacyTasks();
    SyncOutboxEngine.enqueue('memory_push', { taskId: t.id });
    return { ok: true, task: t, conflict: chk.conflict ? { reason: chk.reason, suggestedStart: ScheduleConflictEngine.findNextFreeSlot(dur, startMs, t.id) } : null };
  }

  function toggleComplete(id) {
    const st = ApolloStore.get();
    const t = (st.tasksV2 || []).find((x) => x.id === id && !x.deletedAt);
    if (!t) return null;
    const wasDone = t.status === 'completed';
    t.status = wasDone ? (t.scheduledStart ? 'scheduled' : 'inbox') : 'completed';
    t.updatedAt = Date.now();
    // Recurring RRULE next-instance spawn
    if (!wasDone && t.rrule) {
      const stepMs = /WEEKLY/i.test(t.rrule) ? 7 * 86400000 : 86400000;
      const nextStart = (t.scheduledStart || Date.now()) + stepMs;
      const alreadyNext = st.tasksV2.some((x) => !x.deletedAt && x.title === t.title && x.status !== 'completed');
      if (!alreadyNext) {
        st.tasksV2.push(normalizeTask({ ...t, id: undefined, status: t.scheduledStart ? 'scheduled' : 'inbox', scheduledStart: t.scheduledStart ? nextStart : null, updatedAt: Date.now() }));
      }
    }
    ApolloStore.saveTasksV2();
    syncMirrorLegacyTasks();
    SyncOutboxEngine.enqueue('memory_push', { taskId: t.id });
    return t;
  }

  function softDelete(id) {
    const st = ApolloStore.get();
    const t = (st.tasksV2 || []).find((x) => x.id === id);
    if (!t) return false;
    t.deletedAt = Date.now();
    t.updatedAt = Date.now();
    // Purge tombstones > 30 days
    const cutoff = Date.now() - 30 * 86400000;
    st.tasksV2 = st.tasksV2.filter((x) => !x.deletedAt || x.deletedAt > cutoff);
    ApolloStore.saveTasksV2();
    syncMirrorLegacyTasks();
    SyncOutboxEngine.enqueue('memory_push', { taskId: id });
    return true;
  }

  function updateTask(id, patch) {
    const st = ApolloStore.get();
    const t = (st.tasksV2 || []).find((x) => x.id === id && !x.deletedAt);
    if (!t) return null;
    Object.assign(t, patch || {});
    if (patch && patch.energy && ENERGY_PRESETS[patch.energy] && !patch.durationMin) {
      t.durationMin = ENERGY_PRESETS[patch.energy].mins;
    }
    t.updatedAt = Date.now();
    ApolloStore.saveTasksV2();
    syncMirrorLegacyTasks();
    return t;
  }

  function findByQuery(q) {
    const lower = String(q || '').trim().toLowerCase();
    if (!lower) return null;
    return listActive(true).find((t) => t.title.toLowerCase().includes(lower));
  }

  function getCarryoverOverdue() {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const ts0 = todayStart.getTime();
    return listActive(false).filter((t) => t.scheduledStart && t.scheduledStart < ts0);
  }

  function rollOverIncomplete(targetDayOffset = 1) {
    const st = ApolloStore.get();
    const active = listActive(false);
    const now = new Date();
    const baseDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + targetDayOffset, 9, 0, 0, 0).getTime();
    let rolled = 0;
    let cursor = baseDay;
    for (const t of active) {
      if (t.scheduledStart && t.scheduledStart < Date.now()) {
        const free = ScheduleConflictEngine.findNextFreeSlot(t.durationMin || 25, cursor, t.id);
        t.scheduledStart = free;
        t.status = 'scheduled';
        t.updatedAt = Date.now();
        cursor = free + (t.durationMin || 25) * 60000;
        rolled++;
      }
    }
    if (rolled > 0) {
      ApolloStore.saveTasksV2();
      syncMirrorLegacyTasks();
      SyncOutboxEngine.enqueue('memory_push', { rolled });
    }
    return rolled;
  }

  function mergeRemote(remList) {
    const st = ApolloStore.get();
    const map = new Map((st.tasksV2 || []).map((t) => [String(t.id), t]));
    let changed = false;
    for (const item of (Array.isArray(remList) ? remList : [])) {
      if (!item || !item.id) continue;
      const k = String(item.id);
      const cur = map.get(k);
      if (!cur || Number(item.updatedAt || 0) > Number(cur.updatedAt || 0)) {
        map.set(k, normalizeTask(item));
        changed = true;
      }
    }
    if (changed) {
      st.tasksV2 = [...map.values()].slice(0, 200);
      ApolloStore.saveTasksV2();
      syncMirrorLegacyTasks();
    }
    return changed;
  }

  return {
    ENERGY_PRESETS, migrateLegacyOnce, listActive, create, scheduleBlock, toggleComplete,
    softDelete, updateTask, findByQuery, getCarryoverOverdue, rollOverIncomplete, mergeRemote
  };
})();

const BrightnessRampEngine = (() => {
  let timer = null;

  function cancel() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  function ramp(fromPct, toPct, durationMs = 3000, onDone = null) {
    cancel();
    const steps = 25;
    const stepMs = Math.max(40, Math.round(durationMs / steps));
    let curStep = 0;
    const applyStep = (pct) => {
      const p = Math.max(0, Math.min(100, Math.round(pct)));
      if (NativeBridge.isAvailable()) {
        NativeBridge.setBrightness(Math.max(1, p));
      } else if (typeof FreeKioskBridge !== 'undefined' && FreeKioskBridge.setBrightness) {
        FreeKioskBridge.setBrightness(Math.max(1, p), { persist: false });
      }
      const scrim = $('sleep-dim-scrim');
      if (scrim) {
        const dimAlpha = Math.max(0, Math.min(0.88, (100 - p) / 115));
        scrim.style.opacity = dimAlpha.toFixed(3);
      }
    };
    applyStep(fromPct);
    timer = setInterval(() => {
      curStep++;
      const u = curStep / steps;
      // Cubic ease-in-out
      const eased = u < 0.5 ? (4 * u * u * u) : (1 - Math.pow(-2 * u + 2, 3) / 2);
      const curPct = fromPct + (toPct - fromPct) * eased;
      applyStep(curPct);
      if (curStep >= steps) {
        cancel();
        if (typeof onDone === 'function') onDone();
      }
    }, stepMs);
  }

  return { ramp, cancel };
})();


/* =========================================================================
   MODULE 4: CIRCADIAN TIME-OF-DAY THEME ENGINE (5 IPS LCD THEMES)
   ========================================================================= */
/* =========================================================================
   MODULE 1B: MASTER MEMORY & BEHAVIORAL LEARNING ENGINE (LOCAL-FIRST)
   ========================================================================= */
const MasterMemoryEngine = (() => {
  const SECTION_META = [
    { key: 'roleGoals', num: '1', label: 'Role & Goals', short: 'ROLE' },
    { key: 'companyProducts', num: '2', label: 'Projects & Subjects', short: 'PROJECT' },
    { key: 'peopleClients', num: '3', label: 'People & Contacts', short: 'PEOPLE' },
    { key: 'decisions', num: '4', label: 'Locked Decisions', short: 'DECISION' },
    { key: 'deliveryPrefs', num: '5', label: 'Delivery Preferences', short: 'PREF' },
    { key: 'habits', num: '6', label: 'Learned Habits & Rules', short: 'HABIT' }
  ];
  const SECTION_KEYS = SECTION_META.map((s) => s.key);
  const EMPTY_SECTIONS = () => ({
    roleGoals: [],
    companyProducts: [],
    peopleClients: [],
    decisions: [],
    deliveryPrefs: [],
    habits: []
  });

  const DEFAULT_MEM = () => ({
    version: 2,
    masterName: '',
    nameUpdatedAt: 0,
    sections: EMPTY_SECTIONS(),
    facts: [],
    taughtRules: [],
    recentTopics: [],
    favoriteMusic: [],
    toolCounts: {},
    hourBuckets: Array(24).fill(0),
    preferredPomoMin: 25,
    preferredClockPrecision: 'hm',
    totalInteractions: 0,
    lastSeenAt: 0
  });

  const MemoryGuard = {
    check(rawText, opts = {}) {
      const text = LocationSanitizer.scrub(String(rawText || '').trim());
      if (!text || text.length < 3) {
        return { ok: false, reason: 'empty', spoken: 'Tell me what you want me to remember, master.' };
      }
      const secretPatterns = [
        /\bsk-[a-zA-Z0-9_-]{14,}\b/,
        /\bAIza[0-9A-Za-z_-]{20,}\b/,
        /\bgsk_[a-zA-Z0-9_-]{16,}\b/,
        /\bnvapi-[a-zA-Z0-9_-]{16,}\b/,
        /\btvly-[a-zA-Z0-9_-]{14,}\b/,
        /\bxai-[a-zA-Z0-9_-]{16,}\b/,
        /\bgh[pousr]_[a-zA-Z0-9]{20,}\b/,
        /\bgithub_pat_[a-zA-Z0-9_]{20,}\b/,
        /\bhf_[a-zA-Z0-9]{18,}\b/,
        /\bAKIA[0-9A-Z]{16}\b/,
        /\bBearer\s+[a-zA-Z0-9._-]{16,}\b/i,
        /-----BEGIN\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/i,
        /\b(?:my\s+|the\s+)?(?:password|passcode|pin\s+code|cvv|otp|api\s*key|secret\s*key|access\s*token|auth\s*token)\s*(?:is|=|:)\s*\S+/i
      ];
      for (const rx of secretPatterns) {
        if (rx.test(text)) {
          return { ok: false, reason: 'secret', spoken: 'I cannot save secrets, passwords, or API keys to memory, master.' };
        }
      }
      // Block 13-19 digit card numbers, while allowing 10-13 digit phone numbers explicitly labeled phone/mobile/call
      const isPhoneCtx = /\b(?:phone|mobile|cell|tel|whatsapp|call)\b/i.test(text);
      const cardM = text.match(/\b(?:\d[ -]*?){13,19}\b/);
      if (cardM) {
        const digitLen = cardM[0].replace(/\D/g, '').length;
        if (!isPhoneCtx || digitLen >= 15) {
          return { ok: false, reason: 'secret', spoken: 'I cannot save financial card numbers or secrets to memory, master.' };
        }
      }
      if (opts.strictOneOff) {
        const oneOffRx = /^(?:set\s+(?:an?\s+)?(?:timer|alarm)|remind\s+me\s+(?:in|at)\s+|what(?:'s| is)\s+(?:the\s+)?(?:time|weather|temperature|aqi|score|price|news)|play\s+(?:music|song)|stop\s+(?:timer|alarm|music)|hello|hi|hey|thanks|thank you|goodnight)\b/i;
        if (oneOffRx.test(text)) {
          return { ok: false, reason: 'transient', spoken: 'That sounds like a one-off request, so I will not store it permanently, master.' };
        }
      }
      return { ok: true, reason: '' };
    }
  };

  function classifySection(text, explicitSection = '') {
    if (explicitSection && SECTION_KEYS.includes(explicitSection)) return explicitSection;
    const lower = String(text || '').toLowerCase();
    if (/\b(decided|decision|locked in|lock in|we chose|agreed to|deadline is|going with)\b/.test(lower)) return 'decisions';
    if (/\b(always|never|prefer|tone|format|briefly|concise|bullet|step by step|speak\s+(?:slower|faster)|explain\s+.*like|avoid saying|call me)\b/.test(lower)) return 'deliveryPrefs';
    if (/\b(my\s+(?:mom|mother|dad|father|brother|sister|friend|teacher|sir|ma'am|professor|boss|client|partner|wife|husband|doctor|tutor)|client\b|contact\b)\b/.test(lower)) return 'peopleClients';
    if (/\b(project|apollo|isc|physics|chemistry|maths?|biology|syllabus|exam|board|company|startup|product|repo|stack|app|apk|tablet|lenovo|client work)\b/.test(lower)) return 'companyProducts';
    if (/\b(my name is|master's name is|i am a|i work as|studying|class\s*\d+|goal\b|aiming|preparing for|target score|my role)\b/.test(lower)) return 'roleGoals';
    return 'habits';
  }

  function extractTopicKey(text) {
    let clean = String(text || '').trim().replace(/^master'?s\s+/i, '');
    clean = clean.replace(/^(?:actually|btw|by the way|update|correction|now|from now on)[,\s]+/i, '').trim();
    const splitMatch = clean.match(/^([^:]{3,42}?)(?:\s*(?::|->|=|\bswitched\s+to\b|\bchanged\s+to\b|\bmoved\s+to\b|\bupdated\s+to\b|\bis\b|\bare\b|\bwas\b|\bwill\s+be\b|\bprefers?\b|\buses?\b|\bhas\b))/i);
    const basis = splitMatch ? splitMatch[1] : clean.split(/\s+/).slice(0, 5).join(' ');
    const slug = basis.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().replace(/\s+/g, '-').slice(0, 36);
    return slug || `fact-${Math.abs(clean.length * 31)}`;
  }

  const PROMPT_STOPWORDS = new Set([
    'the','and','for','with','that','this','from','have','has','was','were','are','you','your',
    'about','what','how','why','when','where','who','can','could','would','should','please',
    'make','give','tell','help','into','some','more','also','just','like','want','need',
    'draft','write','check','show','apollo','master','using','use','today','now','then'
  ]);

  function extractKeywords(text) {
    const out = [];
    const seen = {};
    const toks = String(text || '').toLowerCase().split(/[^a-z0-9]+/);
    for (let i = 0; i < toks.length; i++) {
      const w = toks[i];
      if (w.length < 3 || seen[w]) continue;
      if (PROMPT_STOPWORDS.has(w)) continue;
      seen[w] = true;
      out.push(w);
      if (out.length >= 10) break;
    }
    return out;
  }

  function normalizeSections(rawSections) {
    const out = EMPTY_SECTIONS();
    if (!rawSections || typeof rawSections !== 'object') return out;
    for (const k of SECTION_KEYS) {
      const arr = Array.isArray(rawSections[k]) ? rawSections[k] : [];
      out[k] = arr.filter((e) => e && e.value).map((e) => {
        const val = String(e.value).trim().slice(0, 180);
        const ts = Number(e.updatedAt || e.timestamp || Date.now());
        return {
          id: e.id || (Date.now() + Math.floor(Math.random() * 1000)),
          section: k,
          topicKey: String(e.topicKey || extractTopicKey(val)).slice(0, 40),
          value: val,
          keywords: Array.isArray(e.keywords) && e.keywords.length ? e.keywords.slice(0, 10) : extractKeywords(val),
          source: String(e.source || 'voice'),
          confidence: Number(e.confidence || 0.9),
          timestamp: ts,
          updatedAt: ts,
          deleted: Boolean(e.deleted)
        };
      }).slice(0, 35);
    }
    return out;
  }

  function enforceMemoryCap(maxEntries = 100) {
    const active = [];
    for (const k of SECTION_KEYS) {
      const arr = mem.sections[k] || [];
      for (let i = 0; i < arr.length; i++) {
        if (!arr[i].deleted) active.push(arr[i]);
      }
    }
    if (active.length <= maxEntries) return;
    active.sort((a, b) => Number(a.updatedAt || 0) - Number(b.updatedAt || 0));
    const excess = active.length - maxEntries;
    for (let i = 0; i < excess; i++) {
      active[i].deleted = true;
      active[i].updatedAt = Date.now();
    }
  }

  let mem = DEFAULT_MEM();
  try {
    const raw = JSON.parse(localStorage.getItem(LS.MASTER_MEMORY) || 'null');
    if (raw && typeof raw === 'object') {
      mem = { ...DEFAULT_MEM(), ...raw };
      mem.sections = normalizeSections(raw.sections);
      if (!Array.isArray(mem.facts)) mem.facts = [];
      if (!Array.isArray(mem.taughtRules)) mem.taughtRules = [];
      if (!Array.isArray(mem.recentTopics)) mem.recentTopics = [];
      if (!Array.isArray(mem.favoriteMusic)) mem.favoriteMusic = [];
      if (!Array.isArray(mem.hourBuckets) || mem.hourBuckets.length !== 24) mem.hourBuckets = Array(24).fill(0);
      if (!mem.toolCounts || typeof mem.toolCounts !== 'object') mem.toolCounts = {};
    }
  } catch (_) {}

  function mirrorLegacyFactsFromSections() {
    const flat = [];
    for (const k of SECTION_KEYS) {
      for (const e of (mem.sections[k] || [])) {
        flat.push({ id: e.id, text: e.value, section: k, topicKey: e.topicKey, updatedAt: e.updatedAt, deleted: Boolean(e.deleted) });
      }
    }
    flat.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    mem.facts = flat.slice(0, 60);
  }

  function migrateV1FactsIfNeeded() {
    if (!Array.isArray(mem.facts) || !mem.facts.length) return;
    const totalInSections = SECTION_KEYS.reduce((acc, k) => acc + (mem.sections[k]?.length || 0), 0);
    if (totalInSections > 0 && mem.version >= 2) return;
    for (const f of mem.facts) {
      if (!f || !f.text) continue;
      const sec = classifySection(f.text, f.section);
      const tKey = extractTopicKey(f.text);
      const list = mem.sections[sec];
      if (!list.some((x) => x.topicKey === tKey || x.value.toLowerCase() === String(f.text).toLowerCase())) {
        list.push({
          id: f.id || (Date.now() + Math.floor(Math.random() * 1000)),
          section: sec,
          topicKey: tKey,
          value: String(f.text).trim().slice(0, 180),
          source: 'migrated',
          confidence: 0.9,
          updatedAt: Number(f.updatedAt || Date.now()),
          deleted: Boolean(f.deleted)
        });
      }
    }
    mem.version = 2;
    mirrorLegacyFactsFromSections();
  }
  migrateV1FactsIfNeeded();

  function persist(pushSync = true) {
    mem.version = 2;
    enforceMemoryCap(100);
    mirrorLegacyFactsFromSections();
    try { localStorage.setItem(LS.MASTER_MEMORY, JSON.stringify(mem)); } catch (_) {}
    if (pushSync && typeof ApolloStore !== 'undefined' && ApolloStore.scheduleSyncPush) {
      ApolloStore.scheduleSyncPush();
    }
  }

  function setMasterName(name) {
    const clean = String(name || '').replace(/[^a-zA-Z0-9\s'-]/g, '').trim().slice(0, 32);
    if (!clean) return '';
    mem.masterName = clean;
    mem.nameUpdatedAt = Date.now();
    upsertFact(`Master's preferred name is ${clean}`, { section: 'roleGoals', topicKey: 'master-name', source: 'voice', skipOneOffCheck: true });
    persist();
    return clean;
  }

  function upsertFact(text, opts = {}) {
    const clean = String(text || '').trim().slice(0, 180);
    const guard = MemoryGuard.check(clean, { strictOneOff: !opts.skipOneOffCheck });
    if (!guard.ok) {
      return { blocked: true, reason: guard.reason, spoken: guard.spoken };
    }
    const sec = classifySection(clean, opts.section || '');
    const tKey = String(opts.topicKey || extractTopicKey(clean)).toLowerCase().slice(0, 40);
    const list = mem.sections[sec] || (mem.sections[sec] = []);
    const now = Date.now();
    const existing = list.find((e) => e.topicKey === tKey || e.value.toLowerCase() === clean.toLowerCase());
    if (existing) {
      existing.value = clean;
      existing.keywords = extractKeywords(clean);
      existing.source = opts.source || existing.source || 'voice';
      existing.confidence = Math.max(Number(existing.confidence || 0.8), Number(opts.confidence || 0.9));
      existing.timestamp = now;
      existing.updatedAt = now;
      existing.deleted = false;
      persist(opts.pushSync !== false);
      return existing;
    }
    const item = {
      id: now + Math.floor(Math.random() * 1000),
      section: sec,
      topicKey: tKey,
      value: clean,
      keywords: extractKeywords(clean),
      source: opts.source || 'voice',
      confidence: Number(opts.confidence || 0.9),
      timestamp: now,
      updatedAt: now,
      deleted: false
    };
    list.unshift(item);
    if (list.length > 35) mem.sections[sec] = list.slice(0, 35);
    persist(opts.pushSync !== false);
    return item;
  }

  function addFact(text, opts = {}) {
    const clean = String(text || '').trim();
    if (!clean || clean.endsWith('?') || /^(?:what|when|where|who|why|how|can you)\b/i.test(clean)) return null;
    return upsertFact(text, opts);
  }

  function removeFactById(id) {
    let touched = false;
    for (const k of SECTION_KEYS) {
      const hit = (mem.sections[k] || []).find((e) => e.id === id && !e.deleted);
      if (hit) {
        hit.deleted = true;
        hit.updatedAt = Date.now();
        touched = true;
      }
    }
    const legacyHit = mem.facts.find((f) => f.id === id && !f.deleted);
    if (legacyHit) {
      legacyHit.deleted = true;
      legacyHit.updatedAt = Date.now();
      touched = true;
    }
    if (touched) {
      if (typeof ApolloStore.markDeleted === 'function') ApolloStore.markDeleted('facts', id);
      persist();
    }
  }

  function forgetByQuery(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return null;
    if (mem.masterName && q.includes('my name')) {
      const old = mem.masterName;
      mem.masterName = '';
      mem.nameUpdatedAt = Date.now();
      for (const e of mem.sections.roleGoals) {
        if (e.topicKey === 'master-name') { e.deleted = true; e.updatedAt = Date.now(); }
      }
      persist();
      return { text: `your name (${old})` };
    }
    for (const k of SECTION_KEYS) {
      const hit = (mem.sections[k] || []).find((e) => !e.deleted && (e.value.toLowerCase().includes(q) || e.topicKey.toLowerCase().includes(q)));
      if (hit) {
        hit.deleted = true;
        hit.updatedAt = Date.now();
        persist();
        return { id: hit.id, text: hit.value };
      }
    }
    const rHit = mem.taughtRules.find((r) => !r.deleted && (r.trigger.toLowerCase().includes(q) || r.value.toLowerCase().includes(q)));
    if (rHit) {
      rHit.deleted = true;
      rHit.updatedAt = Date.now();
      persist();
      return { text: `rule "${rHit.trigger}"` };
    }
    return null;
  }

  function recordInteraction(query, actionType, meta = {}) {
    const hr = new Date().getHours();
    mem.totalInteractions = (mem.totalInteractions || 0) + 1;
    mem.lastSeenAt = Date.now();
    mem.hourBuckets[hr] = (mem.hourBuckets[hr] || 0) + 1;
    if (actionType && actionType !== 'none') {
      mem.toolCounts[actionType] = (mem.toolCounts[actionType] || 0) + 1;
    }
    if (actionType === 'start_pomodoro' && Number(meta.focus_minutes) > 0) {
      mem.preferredPomoMin = Math.round(Number(meta.focus_minutes));
    }
    if (actionType === 'set_clock_precision' && meta.mode) {
      mem.preferredClockPrecision = meta.mode;
    }
    const qStr = String(query || '').trim();
    if (qStr.length >= 6 && !/^(hi|hello|hey|thanks|thank you|no|yes|standby)$/i.test(qStr)) {
      mem.recentTopics = [qStr.slice(0, 90), ...mem.recentTopics.filter((x) => x !== qStr.slice(0, 90))].slice(0, 10);
    }
    persist();
  }

  function getPeakHoursSummary() {
    const pairs = mem.hourBuckets.map((c, h) => ({ h, c })).filter((x) => x.c > 0).sort((a, b) => b.c - a.c);
    if (!pairs.length) return 'still learning';
    const fmt = (h) => `${h % 12 || 12}${h < 12 ? 'AM' : 'PM'}`;
    return pairs.slice(0, 2).map((p) => fmt(p.h)).join(', ');
  }

  function getTopTools() {
    return Object.entries(mem.toolCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k, v]) => `${k}(${v})`);
  }

  function teachRule(triggerPhrase, responseOrCmd, isAction = false) {
    const trig = String(triggerPhrase || '').toLowerCase().replace(/[?.!,]+$/g, '').trim();
    const val = String(responseOrCmd || '').trim().slice(0, 200);
    if (!trig || !val) return null;
    const guard = MemoryGuard.check(val, { strictOneOff: false });
    if (!guard.ok) return null;
    mem.taughtRules = mem.taughtRules.filter((r) => r.trigger !== trig);
    const rule = { id: Date.now() + Math.floor(Math.random() * 1000), trigger: trig, value: val, isAction: Boolean(isAction), updatedAt: Date.now(), deleted: false };
    mem.taughtRules.unshift(rule);
    if (mem.taughtRules.length > 40) mem.taughtRules = mem.taughtRules.slice(0, 40);
    persist();
    return rule;
  }

  function removeRuleById(id) {
    const hit = mem.taughtRules.find((r) => r.id === id && !r.deleted);
    if (hit) {
      hit.deleted = true;
      hit.updatedAt = Date.now();
      persist();
    }
  }

  function matchTaughtRule(queryLower) {
    const clean = String(queryLower || '').replace(/[?.!,]+$/g, '').trim();
    if (!clean || !mem.taughtRules.length) return null;
    return mem.taughtRules.find((r) => !r.deleted && (clean === r.trigger || clean.includes(r.trigger))) || null;
  }

  function resetAll() {
    mem = DEFAULT_MEM();
    persist();
  }

  function getAllActiveItems(filterSection = 'all') {
    const out = [];
    for (const meta of SECTION_META) {
      if (filterSection !== 'all' && filterSection !== meta.key) continue;
      for (const e of (mem.sections[meta.key] || [])) {
        if (!e.deleted) out.push({ ...e, shortLabel: meta.short, sectionLabel: meta.label });
      }
    }
    return out.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }

  function toMarkdown() {
    const lines = ['# Apollo Master Memory', `Name: ${mem.masterName || 'master'}`, ''];
    for (const meta of SECTION_META) {
      lines.push(`## ${meta.num}. ${meta.label}`);
      const active = (mem.sections[meta.key] || []).filter((e) => !e.deleted);
      if (active.length) {
        for (const e of active) {
          lines.push(`- [${e.topicKey}] ${e.value}`);
        }
      }
      if (meta.key === 'habits') {
        for (const r of (mem.taughtRules || []).filter((x) => !x.deleted)) {
          lines.push(`- [rule:${r.trigger}] ${r.isAction ? 'CMD: ' : ''}${r.value}`);
        }
      }
      lines.push('');
    }
    return lines.join('\n').trim() + '\n';
  }

  function importMarkdown(mdText) {
    const raw = String(mdText || '');
    if (!raw.trim() || (!/apollo\s+master\s+memory/i.test(raw) && !/^##\s+/m.test(raw))) {
      return { ok: false, importedCount: 0, skippedSecrets: 0 };
    }
    const lines = raw.split(/\r?\n/);
    let curSection = 'habits';
    let importedCount = 0;
    let skippedSecrets = 0;
    const mapHeadingToSection = (h) => {
      const l = h.toLowerCase();
      if (l.includes('role') || l.includes('goal')) return 'roleGoals';
      if (l.includes('project') || l.includes('company') || l.includes('product') || l.includes('subject')) return 'companyProducts';
      if (l.includes('people') || l.includes('client') || l.includes('contact')) return 'peopleClients';
      if (l.includes('decision')) return 'decisions';
      if (l.includes('delivery') || l.includes('pref') || l.includes('style')) return 'deliveryPrefs';
      return 'habits';
    };
    for (const line of lines) {
      const trim = line.trim();
      if (/^name:\s*/i.test(trim)) {
        const nm = trim.replace(/^name:\s*/i, '').trim();
        if (nm && nm.toLowerCase() !== 'master') setMasterName(nm);
        continue;
      }
      if (/^##\s+/.test(trim)) {
        curSection = mapHeadingToSection(trim.replace(/^##\s+/, ''));
        continue;
      }
      if (/^-\s+/.test(trim)) {
        const body = trim.replace(/^-\s+/, '').trim();
        const ruleM = body.match(/^\[rule:([^\]]+)\]\s*(.+)$/i);
        if (ruleM) {
          const isAct = /^CMD:\s*/i.test(ruleM[2]);
          const rVal = ruleM[2].replace(/^CMD:\s*/i, '').trim();
          if (teachRule(ruleM[1].trim(), rVal, isAct)) importedCount++;
          else skippedSecrets++;
          continue;
        }
        const tagM = body.match(/^\[([^\]]+)\]\s*(.+)$/);
        const tKey = tagM ? tagM[1].trim() : '';
        const val = tagM ? tagM[2].trim() : body;
        const res = upsertFact(val, { section: curSection, topicKey: tKey, source: 'imported', skipOneOffCheck: true, pushSync: false });
        if (res && res.blocked) skippedSecrets++;
        else if (res) importedCount++;
      }
    }
    persist();
    return { ok: importedCount > 0 || Boolean(mem.masterName), importedCount, skippedSecrets };
  }

  function compactMemory(maxChars = 3000) {
    let removedCount = 0;
    const staleCutoff = Date.now() - (30 * 24 * 60 * 60 * 1000);
    for (const k of SECTION_KEYS) {
      const seenKeys = new Map();
      const kept = [];
      const list = (mem.sections[k] || []).slice().sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
      for (const e of list) {
        if (e.deleted && Number(e.updatedAt || 0) < staleCutoff) { removedCount++; continue; }
        if (!e.deleted && seenKeys.has(e.topicKey)) { removedCount++; continue; }
        if (!e.deleted) seenKeys.set(e.topicKey, true);
        kept.push(e);
      }
      mem.sections[k] = kept;
    }
    let safety = 0;
    while (toMarkdown().length > maxChars && safety < 40) {
      safety++;
      let oldestSec = '';
      let oldestIdx = -1;
      let oldestScore = Infinity;
      for (const k of SECTION_KEYS) {
        (mem.sections[k] || []).forEach((e, idx) => {
          if (e.deleted) return;
          const score = Number(e.updatedAt || 0) + (Number(e.confidence || 0.8) * 1e9);
          if (score < oldestScore) { oldestScore = score; oldestSec = k; oldestIdx = idx; }
        });
      }
      if (!oldestSec || oldestIdx < 0) break;
      mem.sections[oldestSec][oldestIdx].deleted = true;
      mem.sections[oldestSec][oldestIdx].updatedAt = Date.now();
      removedCount++;
    }
    persist();
    return { removedCount, finalChars: toMarkdown().length };
  }

  function getPromptSummary(query = '', declaredLinks = [], maxChars = 1350) {
    if (typeof PrivacyEngine !== 'undefined' && PrivacyEngine.isEnabled()) {
      return 'Privacy Mode active (personal memory hidden).';
    }
    const parts = [];
    if (mem.masterName) parts.push(`Name: ${mem.masterName}`);

    const qTokens = [...new Set(
      `${String(query || '')} ${(Array.isArray(declaredLinks) ? declaredLinks.join(' ') : '')}`
        .toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !PROMPT_STOPWORDS.has(w))
    )];
    const linkSet = new Set((Array.isArray(declaredLinks) ? declaredLinks : []).map((x) => String(x || '').toLowerCase()));

    const matchedAll = [];
    for (const k of SECTION_KEYS) {
      for (const e of (mem.sections[k] || [])) {
        if (e.deleted) continue;
        const hay = `${e.topicKey} ${e.value}`.toLowerCase();
        let hits = 0;
        if (linkSet.has(k.toLowerCase()) || linkSet.has(e.topicKey.toLowerCase())) hits += 4;
        for (const tok of qTokens) {
          if (e.topicKey.toLowerCase().includes(tok)) hits += 4;
          else if (hay.includes(tok)) hits += 2;
        }
        if (hits > 0) {
          const ageDays = Math.max(0, (Date.now() - Number(e.updatedAt || 0)) / 86400000);
          const recencyBonus = Math.max(0, 1.5 - (ageDays / 30));
          matchedAll.push({ score: hits + recencyBonus + (k === 'decisions' ? 1.0 : 0), text: e.value });
        }
      }
    }
    matchedAll.sort((a, b) => b.score - a.score);
    if (matchedAll.length) {
      parts.push(`RELEVANT_MATCHED_FACTS: ${matchedAll.slice(0, 3).map((x) => x.text).join(' | ')}`);
    }

    const alwaysRole = (mem.sections.roleGoals || []).filter((e) => !e.deleted).slice(0, 2).map((e) => e.value.slice(0, 120));
    if (alwaysRole.length) parts.push(`Role/Goals: ${alwaysRole.join(' | ')}`);

    const alwaysPrefs = (mem.sections.deliveryPrefs || []).filter((e) => !e.deleted).slice(0, 2).map((e) => e.value.slice(0, 120));
    if (alwaysPrefs.length) parts.push(`Delivery Prefs: ${alwaysPrefs.join(' | ')}`);

    const recentDecisions = (mem.sections.decisions || []).filter((e) => !e.deleted).slice(0, 3).map((e) => e.value);
    if (recentDecisions.length && !matchedAll.length) {
      parts.push(`Locked Decisions: ${recentDecisions.join(' | ')}`);
    }

    const activeRules = (mem.taughtRules || []).filter((r) => !r.deleted);
    if (activeRules.length) {
      parts.push(`Rules: ${activeRules.slice(0, 4).map((r) => `"${r.trigger}" -> "${r.value}"`).join('; ')}`);
    }
    if (mem.totalInteractions >= 2) {
      const topTools = getTopTools();
      parts.push(`Habits(${mem.totalInteractions}): peak ${getPeakHoursSummary()}, Pomo ${mem.preferredPomoMin}m${topTools.length ? ', tools ' + topTools.join(',') : ''}${mem.favoriteMusic.length ? ', music ' + mem.favoriteMusic.slice(0, 2).join(',') : ''}`);
    }
    let out = parts.join('. ') || 'No saved facts yet (learning master preferences over time).';
    if (out.length > maxChars) out = out.slice(0, maxChars - 3) + '...';
    return out;
  }

  function getSpokenProfileSummary() {
    const active = getAllActiveItems('all');
    if (!active.length && !mem.masterName) {
      return `I do not have saved profile memories yet, ${getAddressName()}. Tell me your role, goals, or preferences anytime.`;
    }
    const bySec = SECTION_META.map((m) => {
      const items = (mem.sections[m.key] || []).filter((e) => !e.deleted).slice(0, 2).map((e) => e.value);
      return items.length ? `${m.label}: ${items.join(', ')}` : '';
    }).filter(Boolean);
    return `${mem.masterName ? `Your name is ${mem.masterName}. ` : ''}I have ${active.length} saved memories across your profile. ${bySec.slice(0, 3).join('. ')}.`;
  }

  function getAddressName() {
    return mem.masterName ? mem.masterName : 'master';
  }

  function exportSyncPayload() {
    const extras = {};
    if (typeof SkillEngine !== 'undefined' && SkillEngine.exportSync) extras.skills = SkillEngine.exportSync();
    if (typeof WorkflowEngine !== 'undefined' && WorkflowEngine.exportSync) extras.workflows = WorkflowEngine.exportSync();
    if (typeof SessionArchive !== 'undefined' && SessionArchive.exportSync) extras.sessions = SessionArchive.exportSync();
    return {
      version: 2,
      masterName: mem.masterName || '',
      nameUpdatedAt: mem.nameUpdatedAt || 0,
      sections: mem.sections,
      facts: mem.facts.slice(0, 60),
      taughtRules: mem.taughtRules.slice(0, 40),
      preferredPomoMin: mem.preferredPomoMin || 25,
      preferredClockPrecision: mem.preferredClockPrecision || 'hm',
      updatedAt: mem.lastSeenAt || Date.now(),
      ...extras
    };
  }

  function mergeSyncPayload(remote) {
    if (!remote || typeof remote !== 'object') return false;
    let changed = false;
    const rNameAt = Number(remote.nameUpdatedAt || 0);
    const lNameAt = Number(mem.nameUpdatedAt || 0);
    if ((rNameAt > lNameAt) || (!mem.masterName && remote.masterName)) {
      const nextName = String(remote.masterName || '').slice(0, 32);
      if (nextName !== mem.masterName) {
        mem.masterName = nextName;
        mem.nameUpdatedAt = rNameAt || Date.now();
        changed = true;
      }
    }
    if (remote.sections && typeof remote.sections === 'object') {
      for (const k of SECTION_KEYS) {
        const remArr = Array.isArray(remote.sections[k]) ? remote.sections[k] : [];
        const curArr = mem.sections[k] || (mem.sections[k] = []);
        const byKey = new Map(curArr.map((e) => [String(e.topicKey || e.value).toLowerCase(), e]));
        for (const re of remArr) {
          if (!re || !re.value) continue;
          const tk = String(re.topicKey || extractTopicKey(re.value)).toLowerCase();
          const cur = byKey.get(tk);
          const rAt = Number(re.updatedAt || 0);
          if (!cur) {
            const entry = {
              id: re.id || (Date.now() + Math.floor(Math.random() * 1000)),
              section: k,
              topicKey: tk,
              value: String(re.value).slice(0, 180),
              source: String(re.source || 'sync'),
              confidence: Number(re.confidence || 0.9),
              updatedAt: rAt || Date.now(),
              deleted: Boolean(re.deleted)
            };
            curArr.push(entry);
            byKey.set(tk, entry);
            changed = true;
          } else if (rAt > Number(cur.updatedAt || 0)) {
            cur.value = String(re.value).slice(0, 180);
            cur.deleted = Boolean(re.deleted);
            cur.updatedAt = rAt;
            changed = true;
          }
        }
        if (curArr.length > 35) mem.sections[k] = curArr.slice(0, 35);
      }
    }
    if (Array.isArray(remote.facts)) {
      for (const rf of remote.facts) {
        if (!rf || !rf.text) continue;
        const sec = classifySection(rf.text, rf.section);
        const tKey = String(rf.topicKey || extractTopicKey(rf.text)).toLowerCase();
        const list = mem.sections[sec] || (mem.sections[sec] = []);
        const cur = list.find((e) => e.topicKey === tKey || e.value.toLowerCase() === String(rf.text).toLowerCase());
        const rAt = Number(rf.updatedAt || 0);
        if (!cur) {
          list.push({
            id: rf.id || (Date.now() + Math.floor(Math.random() * 1000)),
            section: sec,
            topicKey: tKey,
            value: String(rf.text).slice(0, 180),
            source: 'sync',
            confidence: 0.9,
            updatedAt: rAt || Date.now(),
            deleted: Boolean(rf.deleted)
          });
          changed = true;
        } else if (rAt > Number(cur.updatedAt || 0) && Boolean(rf.deleted) !== Boolean(cur.deleted)) {
          cur.deleted = Boolean(rf.deleted);
          cur.updatedAt = rAt;
          changed = true;
        }
      }
    }
    if (Array.isArray(remote.taughtRules)) {
      const byRule = new Map(mem.taughtRules.map((r) => [String(r.trigger || '').toLowerCase(), r]));
      for (const rr of remote.taughtRules) {
        if (!rr || !rr.trigger) continue;
        const k = String(rr.trigger).toLowerCase();
        const cur = byRule.get(k);
        const rAt = Number(rr.updatedAt || 0);
        if (!cur && rr.value) {
          const item = { id: rr.id || Date.now(), trigger: k, value: String(rr.value).slice(0, 200), isAction: Boolean(rr.isAction), updatedAt: rAt || Date.now(), deleted: Boolean(rr.deleted) };
          mem.taughtRules.push(item);
          byRule.set(k, item);
          changed = true;
        } else if (cur && rAt > Number(cur.updatedAt || 0)) {
          cur.value = rr.value ? String(rr.value).slice(0, 200) : cur.value;
          cur.isAction = Boolean(rr.isAction);
          cur.deleted = Boolean(rr.deleted);
          cur.updatedAt = rAt;
          changed = true;
        }
      }
      if (mem.taughtRules.length > 40) mem.taughtRules = mem.taughtRules.slice(0, 40);
    }
    if (remote.skills && typeof SkillEngine !== 'undefined' && SkillEngine.mergeSync) {
      if (SkillEngine.mergeSync(remote.skills)) changed = true;
    }
    if (remote.workflows && typeof WorkflowEngine !== 'undefined' && WorkflowEngine.mergeSync) {
      if (WorkflowEngine.mergeSync(remote.workflows)) changed = true;
    }
    if (remote.sessions && typeof SessionArchive !== 'undefined' && SessionArchive.mergeSync) {
      if (SessionArchive.mergeSync(remote.sessions)) changed = true;
    }
    if (changed) persist(false);
    return changed;
  }

  function recallByQuery(query, limit = 3) {
    if (typeof PrivacyEngine !== 'undefined' && PrivacyEngine.isEnabled()) return [];
    const raw = String(query || '').toLowerCase().trim();
    if (!raw) return getAllActiveItems('all').slice(0, limit);
    const qTokens = extractKeywords(raw);
    const scored = [];
    for (const k of SECTION_KEYS) {
      for (const e of (mem.sections[k] || [])) {
        if (e.deleted) continue;
        const kws = Array.isArray(e.keywords) && e.keywords.length ? e.keywords : extractKeywords(e.value);
        const hay = `${e.topicKey} ${e.value}`.toLowerCase();
        let score = 0;
        if (hay.indexOf(raw) >= 0) score += 5;
        for (let i = 0; i < qTokens.length; i++) {
          const tok = qTokens[i];
          if (kws.indexOf(tok) >= 0) score += 4;
          else if (hay.indexOf(tok) >= 0) score += 2;
        }
        if (score > 0) {
          const ageDays = Math.max(0, (Date.now() - Number(e.updatedAt || 0)) / 86400000);
          score += Math.max(0, 1.2 - (ageDays / 30));
          scored.push({ score, item: e });
        }
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, Math.max(1, limit)).map((x) => x.item);
  }

  return {
    get: () => mem,
    SECTION_META,
    MemoryGuard,
    classifySection,
    extractTopicKey,
    extractKeywords,
    recallByQuery,
    setMasterName,
    upsertFact,
    addFact,
    removeFactById,
    forgetByQuery,
    teachRule,
    removeRuleById,
    matchTaughtRule,
    resetAll,
    recordInteraction,
    getPeakHoursSummary,
    getTopTools,
    getAllActiveItems,
    toMarkdown,
    importMarkdown,
    compactMemory,
    getPromptSummary,
    getSpokenProfileSummary,
    getAddressName,
    exportSyncPayload,
    mergeSyncPayload
  };
})();

/* =========================================================================
   MODULE 1C: NEWFEATURES SUITE (SOUNDSCAPES, MILESTONES, SCRATCHPAD, QUIZ, BACKUP, PRIVACY, GLANCE)
   ========================================================================= */
const SkillEngine = (() => {
  const STARTER_SKILLS = [
    {
      id: 'weekly-client-update',
      name: 'Weekly Client Update',
      description: 'Summarize weekly progress into crisp, client-ready highlights and next steps.',
      triggers: ['weekly update', 'client update', 'weekly client update', 'draft client update'],
      memoryLinks: ['companyProducts', 'peopleClients', 'deliveryPrefs'],
      steps: [
        'Check provided completed tasks, blockers, and next milestone.',
        'Match user delivery preferences and client context from memory.',
        'Respond with 2 crisp spoken sentences and structured screen bullet points.'
      ],
      constraints: ['Keep tone calm and direct', 'Avoid internal jargon unless requested'],
      outputs: ['spoken summary', 'structured bullet display'],
      runCount: 0,
      source: 'starter',
      updatedAt: 1700000001000,
      deleted: false
    },
    {
      id: 'weekly-chapter-sheet',
      name: 'Weekly Chapter Sheet',
      description: 'Create a compact formula and concept revision sheet for a study chapter.',
      triggers: ['chapter sheet', 'revision sheet', 'study cheat sheet', 'weekly chapter sheet'],
      memoryLinks: ['companyProducts', 'roleGoals', 'deliveryPrefs'],
      steps: [
        'Identify target subject and chapter from prompt or active study workflow.',
        'Organize core laws, key equations, edge cases, and common exam traps.',
        'Keep spoken overview concise while showing clean step/formula lines on screen.'
      ],
      constraints: ['Every equation on its own line', 'Include at least 2 exam tips'],
      outputs: ['spoken overview', 'formula and tip study card'],
      runCount: 0,
      source: 'starter',
      updatedAt: 1700000002000,
      deleted: false
    },
    {
      id: 'quick-meeting-brief',
      name: 'Quick Meeting Brief',
      description: 'Prepare a 30-second pre-meeting brief with people context, open decisions, and talking points.',
      triggers: ['meeting brief', 'prep me for meeting', 'quick meeting brief', 'pre-meeting brief'],
      memoryLinks: ['peopleClients', 'decisions', 'deliveryPrefs'],
      steps: [
        'Pull relevant people, locked decisions, and active context facts.',
        'Summarize purpose, key watch-outs, and 3 crisp talking points.',
        'Ask one clarifying question only if target person or goal is ambiguous.'
      ],
      constraints: ['Under 35 spoken words when possible', 'Actionable bullet points on screen'],
      outputs: ['brief spoken intro', 'talking-points card'],
      runCount: 0,
      source: 'starter',
      updatedAt: 1700000003000,
      deleted: false
    },
    {
      id: 'daily-briefing',
      name: 'Daily Desk Briefing',
      description: 'Deliver a calm, high-signal summary of weather, AQI, calendar, pending tasks, and milestones.',
      triggers: ['daily briefing', 'morning briefing', 'brief me', 'status report', 'catch me up'],
      memoryLinks: ['roleGoals', 'decisions', 'deliveryPrefs'],
      steps: [
        'Check current weather, Indian AQI, today calendar events, pending tasks, and closest milestones.',
        'Lead with what matters right now in under 25 spoken words.',
        'Show grouped schedule, tasks, and alerts clearly in display.'
      ],
      constraints: ['Do not read raw timestamps aloud', 'Highlight overdue or urgent items first'],
      outputs: ['concise spoken brief', 'grouped daily card'],
      runCount: 0,
      source: 'starter',
      updatedAt: 1700000004000,
      deleted: false
    },
    {
      id: 'exam-problem-solver',
      name: 'Exam Numerical & Derivation Coach',
      description: 'Solve physics, chemistry, and math problems step-by-step with clear formulas and SI unit checks.',
      triggers: ['solve numerical', 'exam problem', 'solve this physics', 'solve this chemistry', 'solve this math', 'step by step solution'],
      memoryLinks: ['roleGoals', 'deliveryPrefs'],
      steps: [
        'List given quantities with SI units and identify the governing formula or law.',
        'Show clean step-by-step substitution and final answer with units in display.',
        'Speak the core approach and final numerical result calmly in 2 to 3 sentences.'
      ],
      constraints: ['Check units and sign conventions carefully', 'Mention one common exam mistake to avoid'],
      outputs: ['concise spoken explanation', 'step-by-step equation card'],
      runCount: 0,
      source: 'starter',
      updatedAt: 1700000005000,
      deleted: false
    }
  ];

  function slugify(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').trim().replace(/\s+/g, '-').slice(0, 42) || ('skill-' + Date.now());
  }

  function normalizeSkill(raw) {
    if (!raw || (!raw.name && !raw.id)) return null;
    const cleanName = String(raw.name || raw.id).trim().slice(0, 56);
    const id = slugify(raw.id || cleanName);
    return {
      id,
      name: cleanName,
      description: String(raw.description || '').trim().slice(0, 180) || 'Reusable Apollo voice playbook.',
      triggers: Array.isArray(raw.triggers) && raw.triggers.length
        ? raw.triggers.map((t) => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 8)
        : [cleanName.toLowerCase()],
      memoryLinks: Array.isArray(raw.memoryLinks)
        ? raw.memoryLinks.map((m) => String(m).trim()).filter(Boolean).slice(0, 6)
        : ['deliveryPrefs'],
      steps: Array.isArray(raw.steps) && raw.steps.length
        ? raw.steps.map((s) => String(s).trim()).filter(Boolean).slice(0, 8)
        : ['Follow the user request using this playbook cleanly.'],
      constraints: Array.isArray(raw.constraints)
        ? raw.constraints.map((c) => String(c).trim()).filter(Boolean).slice(0, 6)
        : [],
      outputs: Array.isArray(raw.outputs)
        ? raw.outputs.map((o) => String(o).trim()).filter(Boolean).slice(0, 4)
        : ['spoken reply', 'structured display'],
      runCount: Number(raw.runCount || 0),
      source: String(raw.source || 'voice'),
      updatedAt: Number(raw.updatedAt || Date.now()),
      deleted: Boolean(raw.deleted)
    };
  }

  let store = { version: 1, skills: [], patternLog: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(LS.APOLLO_SKILLS) || 'null');
    if (raw && typeof raw === 'object' && Array.isArray(raw.skills)) {
      store.skills = raw.skills.map(normalizeSkill).filter(Boolean);
      store.patternLog = Array.isArray(raw.patternLog) ? raw.patternLog.slice(0, 40) : [];
    }
  } catch (_) {}

  // Ensure 3 starters exist on first launch (respecting tombstones if user deleted one later)
  for (const st of STARTER_SKILLS) {
    if (!store.skills.some((x) => x.id === st.id)) {
      store.skills.push(normalizeSkill(st));
    }
  }

  function persist(pushSync = true) {
    try { localStorage.setItem(LS.APOLLO_SKILLS, JSON.stringify(store)); } catch (_) {}
    if (pushSync && typeof ApolloStore !== 'undefined' && ApolloStore.scheduleSyncPush) {
      ApolloStore.scheduleSyncPush();
    }
  }
  persist(false);

  function listActive() {
    return store.skills.filter((s) => !s.deleted).sort((a, b) => (b.runCount - a.runCount) || (b.updatedAt - a.updatedAt));
  }

  function findByName(q) {
    const clean = String(q || '').toLowerCase().trim();
    if (!clean) return null;
    const active = listActive();
    return active.find((s) => s.id === slugify(clean) || s.name.toLowerCase() === clean)
      || active.find((s) => s.name.toLowerCase().includes(clean) || s.triggers.some((t) => clean.includes(t) || t.includes(clean)))
      || null;
  }

  function matchSkill(query, workflowSkillIds = []) {
    const q = String(query || '').toLowerCase().trim();
    if (!q) return null;
    const explicitRun = q.match(/^(?:run|use|execute)\s+(?:the\s+)?(.+?)\s+skill\b/);
    if (explicitRun) {
      const hit = findByName(explicitRun[1]);
      if (hit) return hit;
    }
    const wfSet = new Set((Array.isArray(workflowSkillIds) ? workflowSkillIds : []).map((x) => String(x).toLowerCase()));
    let best = null;
    let bestScore = 0;
    const qWords = q.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    for (const s of listActive()) {
      let score = 0;
      if (s.triggers.some((t) => t.length >= 4 && q.includes(t))) score += 12;
      if (q.includes(s.name.toLowerCase())) score += 12;
      const hay = `${s.name} ${s.description} ${s.triggers.join(' ')}`.toLowerCase();
      for (const w of qWords) {
        if (hay.includes(w)) score += 2;
      }
      if (wfSet.has(s.id.toLowerCase())) score += 3;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    return bestScore >= 6 ? best : null;
  }

  function recordRun(skillId) {
    const hit = store.skills.find((s) => s.id === skillId && !s.deleted);
    if (!hit) return;
    hit.runCount = (hit.runCount || 0) + 1;
    hit.updatedAt = Date.now();
    persist();
  }

  function getIndexLine(workflowSkillIds = []) {
    const active = listActive();
    if (!active.length) return '';
    const wfSet = new Set((Array.isArray(workflowSkillIds) ? workflowSkillIds : []).map((x) => String(x).toLowerCase()));
    const ordered = active.slice().sort((a, b) => (wfSet.has(b.id) ? 1 : 0) - (wfSet.has(a.id) ? 1 : 0));
    return `[Skills available: ${ordered.slice(0, 8).map((s) => s.name).join(', ')}]`;
  }

  function getFullPlaybookPrompt(skill) {
    if (!skill) return '';
    const lines = [
      `ACTIVE SKILL RECIPE CARD: ${skill.name} (${skill.id})`,
      `Description: ${skill.description}`,
      `Steps: ${skill.steps.map((st, idx) => `${idx + 1}. ${st}`).join(' ')}`
    ];
    if (skill.constraints?.length) lines.push(`Constraints: ${skill.constraints.join('; ')}`);
    if (skill.outputs?.length) lines.push(`Outputs: ${skill.outputs.join(', ')}`);
    return lines.join('\n');
  }

  function learnSkill({ name, description, bodyText, triggers, steps, constraints, memoryLinks, source = 'voice' }) {
    const cleanName = String(name || '').trim().slice(0, 56);
    if (!cleanName) return null;
    const id = slugify(cleanName);
    const guard = MasterMemoryEngine.MemoryGuard.check(`${cleanName} ${bodyText || ''} ${description || ''}`, { strictOneOff: false });
    if (!guard.ok) return { blocked: true, spoken: guard.spoken };

    let parsedSteps = Array.isArray(steps) && steps.length ? steps : [];
    if (!parsedSteps.length && bodyText) {
      parsedSteps = String(bodyText)
        .split(/(?:;|\bthen\b|\n|\d+\.)/i)
        .map((x) => x.trim())
        .filter((x) => x.length >= 4)
        .slice(0, 6);
    }
    if (!parsedSteps.length) {
      parsedSteps = [String(bodyText || description || cleanName).trim()];
    }

    const existing = store.skills.find((s) => s.id === id);
    const now = Date.now();
    if (existing) {
      existing.name = cleanName;
      existing.description = String(description || bodyText || existing.description).trim().slice(0, 180);
      existing.steps = parsedSteps;
      if (Array.isArray(triggers) && triggers.length) existing.triggers = triggers.map((t) => t.toLowerCase().trim()).slice(0, 8);
      if (Array.isArray(constraints) && constraints.length) existing.constraints = constraints.slice(0, 6);
      if (Array.isArray(memoryLinks) && memoryLinks.length) existing.memoryLinks = memoryLinks.slice(0, 6);
      existing.source = source;
      existing.deleted = false;
      existing.updatedAt = now;
      persist();
      return existing;
    }
    const created = normalizeSkill({
      id,
      name: cleanName,
      description: String(description || parsedSteps[0] || cleanName).slice(0, 180),
      triggers: Array.isArray(triggers) && triggers.length ? triggers : [cleanName.toLowerCase()],
      memoryLinks: Array.isArray(memoryLinks) && memoryLinks.length ? memoryLinks : ['deliveryPrefs'],
      steps: parsedSteps,
      constraints: constraints || [],
      outputs: ['spoken summary', 'structured screen card'],
      runCount: 0,
      source,
      updatedAt: now,
      deleted: false
    });
    store.skills.unshift(created);
    if (store.skills.length > 40) store.skills = store.skills.slice(0, 40);
    persist();
    return created;
  }

  function learnFromLastRun(name, lastUserPrompt, lastAssistantReply) {
    const cleanName = String(name || '').trim().slice(0, 56);
    if (!cleanName) return null;
    const basis = lastUserPrompt || 'Follow user prompt style cleanly';
    const steps = [
      `Handle requests shaped like: "${String(basis).slice(0, 90)}"`,
      'Preserve the same concise spoken structure and structured display formatting.',
      lastAssistantReply ? `Reference style: ${String(lastAssistantReply).slice(0, 90)}` : 'Apply saved user delivery preferences.'
    ];
    return learnSkill({
      name: cleanName,
      description: `Saved playbook from recent flow: ${String(basis).slice(0, 90)}`,
      triggers: [cleanName.toLowerCase()],
      steps,
      source: 'voice'
    });
  }

  function updateSkill(nameOrQuery, adjustment) {
    const hit = findByName(nameOrQuery);
    const adj = String(adjustment || '').trim().slice(0, 160);
    if (!hit || !adj) return null;
    const guard = MasterMemoryEngine.MemoryGuard.check(adj, { strictOneOff: false });
    if (!guard.ok) return { blocked: true, spoken: guard.spoken };
    if (!hit.steps.some((s) => s.toLowerCase() === adj.toLowerCase())) {
      hit.steps = [...hit.steps, adj].slice(0, 8);
    }
    hit.updatedAt = Date.now();
    persist();
    return hit;
  }

  function deleteSkill(idOrName) {
    const hit = store.skills.find((s) => !s.deleted && (s.id === idOrName || s.name.toLowerCase() === String(idOrName || '').toLowerCase() || s.name.toLowerCase().includes(String(idOrName || '').toLowerCase())));
    if (!hit) return null;
    hit.deleted = true;
    hit.updatedAt = Date.now();
    persist();
    return hit;
  }

  function toMarkdown(singleSkill = null) {
    const targets = singleSkill ? [singleSkill] : listActive();
    const blocks = ['# Apollo Skills Library', ''];
    for (const s of targets) {
      blocks.push(`## Skill: ${s.name}`);
      blocks.push(`ID: ${s.id}`);
      blocks.push(`Description: ${s.description}`);
      blocks.push(`Triggers: ${s.triggers.join(', ')}`);
      blocks.push(`Memory Links: ${s.memoryLinks.join(', ')}`);
      blocks.push('Steps:');
      s.steps.forEach((st, idx) => blocks.push(`${idx + 1}. ${st}`));
      if (s.constraints?.length) blocks.push(`Constraints: ${s.constraints.join(' | ')}`);
      blocks.push('');
    }
    return blocks.join('\n').trim() + '\n';
  }

  function importMarkdown(mdText) {
    const raw = String(mdText || '');
    if (!/##\s+Skill:/i.test(raw)) return { ok: false, count: 0 };
    const chunks = raw.split(/^##\s+Skill:\s*/m).slice(1);
    let count = 0;
    for (const ch of chunks) {
      const lines = ch.split(/\r?\n/);
      const name = (lines[0] || '').trim();
      if (!name) continue;
      let description = '';
      let triggers = [];
      let memoryLinks = ['deliveryPrefs'];
      const steps = [];
      let constraints = [];
      for (const line of lines.slice(1)) {
        const t = line.trim();
        if (/^Description:/i.test(t)) description = t.replace(/^Description:/i, '').trim();
        else if (/^Triggers:/i.test(t)) triggers = t.replace(/^Triggers:/i, '').split(',').map((x) => x.trim()).filter(Boolean);
        else if (/^Memory Links:/i.test(t)) memoryLinks = t.replace(/^Memory Links:/i, '').split(',').map((x) => x.trim()).filter(Boolean);
        else if (/^Constraints:/i.test(t)) constraints = t.replace(/^Constraints:/i, '').split('|').map((x) => x.trim()).filter(Boolean);
        else if (/^\d+\.\s+/.test(t)) steps.push(t.replace(/^\d+\.\s+/, '').trim());
      }
      const res = learnSkill({ name, description, triggers, memoryLinks, steps, constraints, source: 'imported' });
      if (res && !res.blocked) count++;
    }
    return { ok: count > 0, count };
  }

  function exportSync() {
    return store.skills.slice(0, 40);
  }

  function mergeSync(remoteSkills) {
    if (!Array.isArray(remoteSkills)) return false;
    let changed = false;
    const byId = new Map(store.skills.map((s) => [s.id, s]));
    for (const rs of remoteSkills) {
      const norm = normalizeSkill(rs);
      if (!norm) continue;
      const cur = byId.get(norm.id);
      if (!cur) {
        store.skills.push(norm);
        byId.set(norm.id, norm);
        changed = true;
      } else if (Number(norm.updatedAt || 0) > Number(cur.updatedAt || 0)) {
        Object.assign(cur, norm);
        changed = true;
      }
    }
    if (changed) persist(false);
    return changed;
  }

  return {
    listActive,
    findByName,
    matchSkill,
    recordRun,
    getIndexLine,
    getFullPlaybookPrompt,
    learnSkill,
    learnFromLastRun,
    updateSkill,
    deleteSkill,
    toMarkdown,
    importMarkdown,
    exportSync,
    mergeSync
  };
})();

const WorkflowEngine = (() => {
  const STARTER_WORKFLOWS = [
    {
      id: 'client-invoicing',
      name: 'Client Invoicing',
      description: 'Freelance deliverables, client updates, and milestone billing.',
      domainRules: ['Keep client status concise and outcome-focused', 'Flag blockers and next due dates clearly'],
      currentState: 'Ready to track active deliverables and client updates.',
      recentDecisions: [],
      linkedSkills: ['weekly-client-update', 'quick-meeting-brief'],
      openQuestions: [],
      source: 'starter',
      updatedAt: 1700000101000,
      deleted: false
    },
    {
      id: 'isc-boards',
      name: 'ISC Board Prep',
      description: 'Class 12 ISC Physics, Chemistry, Mathematics, and revision pacing.',
      domainRules: ['Present derivations step-by-step with board exam accuracy', 'Keep key formulas separated line by line'],
      currentState: 'Focus on chapter revision sheets and timed practice.',
      recentDecisions: [],
      linkedSkills: ['weekly-chapter-sheet'],
      openQuestions: [],
      source: 'starter',
      updatedAt: 1700000102000,
      deleted: false
    },
    {
      id: 'apollo-dev',
      name: 'Apollo Build',
      description: 'Apollo desk assistant architecture, Android WebView UI, and gateway setup.',
      domainRules: ['Target Lenovo Tab M10 Chrome 80-83 compatibility with 0 text inputs', 'Keep memory footprint lean for 2 GB RAM'],
      currentState: 'Standalone cloud + local assistant workflows active.',
      recentDecisions: [],
      linkedSkills: ['quick-meeting-brief'],
      openQuestions: [],
      source: 'starter',
      updatedAt: 1700000103000,
      deleted: false
    }
  ];

  function slugify(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').trim().replace(/\s+/g, '-').slice(0, 38) || ('wf-' + Date.now());
  }

  function normalizeWf(raw) {
    if (!raw || (!raw.name && !raw.id)) return null;
    const name = String(raw.name || raw.id).trim().slice(0, 48);
    return {
      id: slugify(raw.id || name),
      name,
      description: String(raw.description || '').trim().slice(0, 160) || 'Local workflow context.',
      domainRules: Array.isArray(raw.domainRules) ? raw.domainRules.map((x) => String(x).trim()).filter(Boolean).slice(0, 6) : [],
      currentState: String(raw.currentState || '').trim().slice(0, 220) || 'Active.',
      recentDecisions: Array.isArray(raw.recentDecisions) ? raw.recentDecisions.map((x) => String(x).trim()).filter(Boolean).slice(0, 6) : [],
      linkedSkills: Array.isArray(raw.linkedSkills) ? raw.linkedSkills.map((x) => String(x).trim()).filter(Boolean).slice(0, 6) : [],
      openQuestions: Array.isArray(raw.openQuestions) ? raw.openQuestions.map((x) => String(x).trim()).filter(Boolean).slice(0, 4) : [],
      source: String(raw.source || 'voice'),
      updatedAt: Number(raw.updatedAt || Date.now()),
      deleted: Boolean(raw.deleted)
    };
  }

  let workflows = [];
  let activeId = '';
  try {
    const raw = JSON.parse(localStorage.getItem(LS.APOLLO_WORKFLOWS) || 'null');
    if (Array.isArray(raw)) workflows = raw.map(normalizeWf).filter(Boolean);
    activeId = String(localStorage.getItem(LS.WORKFLOW_ACTIVE) || '');
  } catch (_) {}

  for (const sw of STARTER_WORKFLOWS) {
    if (!workflows.some((x) => x.id === sw.id)) workflows.push(normalizeWf(sw));
  }

  function refreshPill() {
    const pill = $('workflow-pill');
    if (!pill) return;
    const mounted = getMounted();
    if (mounted) {
      pill.textContent = `WF: ${mounted.name}`;
      pill.classList.add('visible');
      pill.onclick = (e) => {
        e.stopPropagation();
        ApolloStore.setMode('SPEAKING');
        CardRenderer.show({ type: 'workflows' });
      };
    } else {
      pill.textContent = '';
      pill.classList.remove('visible');
    }
  }

  function persist(pushSync = true) {
    try {
      localStorage.setItem(LS.APOLLO_WORKFLOWS, JSON.stringify(workflows));
      localStorage.setItem(LS.WORKFLOW_ACTIVE, activeId || '');
    } catch (_) {}
    refreshPill();
    if (pushSync && typeof ApolloStore !== 'undefined' && ApolloStore.scheduleSyncPush) {
      ApolloStore.scheduleSyncPush();
    }
  }
  persist(false);

  function listActive() {
    return workflows.filter((w) => !w.deleted).sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }

  function findByName(q) {
    const clean = String(q || '').toLowerCase().trim();
    if (!clean) return null;
    const active = listActive();
    return active.find((w) => w.id === slugify(clean) || w.name.toLowerCase() === clean)
      || active.find((w) => w.name.toLowerCase().includes(clean) || w.description.toLowerCase().includes(clean))
      || null;
  }

  function getMounted() {
    if (!activeId) return null;
    return workflows.find((w) => w.id === activeId && !w.deleted) || null;
  }

  function mount(nameOrId) {
    const wf = findByName(nameOrId);
    if (!wf) return null;
    activeId = wf.id;
    wf.updatedAt = Date.now();
    persist();
    return wf;
  }

  function unmount() {
    const prev = getMounted();
    activeId = '';
    persist();
    return prev;
  }

  function create(name, notes = '') {
    const clean = String(name || '').trim().slice(0, 48);
    if (!clean) return null;
    const guard = MasterMemoryEngine.MemoryGuard.check(`${clean} ${notes}`, { strictOneOff: false });
    if (!guard.ok) return { blocked: true, spoken: guard.spoken };
    const id = slugify(clean);
    const cur = workflows.find((w) => w.id === id);
    if (cur) {
      cur.name = clean;
      if (notes) cur.currentState = String(notes).slice(0, 220);
      cur.deleted = false;
      cur.updatedAt = Date.now();
      activeId = cur.id;
      persist();
      return cur;
    }
    const wf = normalizeWf({
      id,
      name: clean,
      description: notes ? String(notes).slice(0, 140) : `Local context for ${clean}.`,
      currentState: notes ? String(notes).slice(0, 200) : `Mounted ${clean} workflow.`,
      source: 'voice',
      updatedAt: Date.now()
    });
    workflows.unshift(wf);
    if (workflows.length > 25) workflows = workflows.slice(0, 25);
    activeId = wf.id;
    persist();
    return wf;
  }

  function appendState(noteText, isDecision = false) {
    const wf = getMounted();
    const clean = String(noteText || '').trim().slice(0, 180);
    if (!wf || !clean) return null;
    const guard = MasterMemoryEngine.MemoryGuard.check(clean, { strictOneOff: true });
    if (!guard.ok) return { blocked: true, spoken: guard.spoken };
    if (isDecision) {
      wf.recentDecisions = [clean, ...(wf.recentDecisions || []).filter((x) => x !== clean)].slice(0, 6);
    } else {
      wf.currentState = clean;
    }
    wf.updatedAt = Date.now();
    persist();
    return wf;
  }

  function deleteWorkflow(idOrName) {
    const hit = workflows.find((w) => !w.deleted && (w.id === idOrName || w.name.toLowerCase() === String(idOrName || '').toLowerCase() || w.name.toLowerCase().includes(String(idOrName || '').toLowerCase())));
    if (!hit) return null;
    hit.deleted = true;
    hit.updatedAt = Date.now();
    if (activeId === hit.id) activeId = '';
    persist();
    return hit;
  }

  function findRelevantForQuery(query = '') {
    const clean = String(query || '').toLowerCase();
    const toks = clean.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^(what|when|where|which|about|with|from|this|that|your|have|just|help|draft|make|show)$/.test(w));
    if (!toks.length) return null;
    let best = null;
    let bestScore = 0;
    for (const w of listActive()) {
      const hay = `${w.name} ${w.description} ${w.currentState} ${(w.domainRules || []).join(' ')} ${(w.recentDecisions || []).join(' ')}`.toLowerCase();
      let sc = clean.includes(w.name.toLowerCase()) ? 6 : 0;
      for (const t of toks) {
        if (hay.includes(t)) sc += 2;
      }
      if (sc > bestScore) { bestScore = sc; best = w; }
    }
    return bestScore >= 4 ? best : null;
  }

  function getPromptBlock(query = '') {
    const wf = getMounted() || (query ? findRelevantForQuery(query) : null);
    if (!wf) return '';
    const isMounted = Boolean(getMounted() && getMounted().id === wf.id);
    const parts = [`[${isMounted ? 'Mounted Workflow' : 'Related Saved Workflow'}: ${wf.name}`];
    if (wf.currentState) parts.push(`State: ${wf.currentState}`);
    if (wf.domainRules?.length) parts.push(`Rules: ${wf.domainRules.slice(0, 3).join('; ')}`);
    if (wf.recentDecisions?.length) parts.push(`Decisions: ${wf.recentDecisions.slice(0, 2).join('; ')}`);
    let out = parts.join(' | ') + ']';
    if (out.length > 420) out = out.slice(0, 417) + '...]';
    return out;
  }

  function toMarkdown(singleWf = null) {
    const targets = singleWf ? [singleWf] : listActive();
    const out = ['# Apollo Local Workflows', ''];
    for (const w of targets) {
      out.push(`## Workflow: ${w.name}`);
      out.push(`ID: ${w.id}`);
      out.push(`Description: ${w.description}`);
      out.push(`Current State: ${w.currentState}`);
      if (w.domainRules?.length) out.push(`Rules: ${w.domainRules.join(' | ')}`);
      if (w.linkedSkills?.length) out.push(`Skills: ${w.linkedSkills.join(', ')}`);
      if (w.recentDecisions?.length) out.push(`Decisions: ${w.recentDecisions.join(' | ')}`);
      out.push('');
    }
    return out.join('\n').trim() + '\n';
  }

  function importMarkdown(mdText) {
    const raw = String(mdText || '');
    if (!/##\s+Workflow:/i.test(raw)) return { ok: false, count: 0 };
    const chunks = raw.split(/^##\s+Workflow:\s*/m).slice(1);
    let count = 0;
    for (const ch of chunks) {
      const lines = ch.split(/\r?\n/);
      const name = (lines[0] || '').trim();
      if (!name) continue;
      let description = '';
      let currentState = '';
      let domainRules = [];
      let linkedSkills = [];
      let recentDecisions = [];
      for (const line of lines.slice(1)) {
        const t = line.trim();
        if (/^Description:/i.test(t)) description = t.replace(/^Description:/i, '').trim();
        else if (/^Current State:/i.test(t)) currentState = t.replace(/^Current State:/i, '').trim();
        else if (/^Rules:/i.test(t)) domainRules = t.replace(/^Rules:/i, '').split('|').map((x) => x.trim()).filter(Boolean);
        else if (/^Skills:/i.test(t)) linkedSkills = t.replace(/^Skills:/i, '').split(',').map((x) => x.trim()).filter(Boolean);
        else if (/^Decisions:/i.test(t)) recentDecisions = t.replace(/^Decisions:/i, '').split('|').map((x) => x.trim()).filter(Boolean);
      }
      const guard = MasterMemoryEngine.MemoryGuard.check(`${name} ${description} ${currentState}`, { strictOneOff: false });
      if (!guard.ok) continue;
      const id = slugify(name);
      const cur = workflows.find((w) => w.id === id);
      const wf = normalizeWf({ id, name, description, currentState, domainRules, linkedSkills, recentDecisions, source: 'imported', updatedAt: Date.now() });
      if (cur) Object.assign(cur, wf);
      else workflows.unshift(wf);
      count++;
    }
    if (count > 0) persist();
    return { ok: count > 0, count };
  }

  function exportSync() {
    return { workflows: workflows.slice(0, 25), activeId };
  }

  function mergeSync(rem) {
    if (!rem || typeof rem !== 'object') return false;
    const arr = Array.isArray(rem.workflows) ? rem.workflows : [];
    let changed = false;
    const byId = new Map(workflows.map((w) => [w.id, w]));
    for (const rw of arr) {
      const norm = normalizeWf(rw);
      if (!norm) continue;
      const cur = byId.get(norm.id);
      if (!cur) { workflows.push(norm); byId.set(norm.id, norm); changed = true; }
      else if (Number(norm.updatedAt || 0) > Number(cur.updatedAt || 0)) { Object.assign(cur, norm); changed = true; }
    }
    if (rem.activeId && !activeId && workflows.some((w) => w.id === rem.activeId && !w.deleted)) {
      activeId = String(rem.activeId);
      changed = true;
    }
    if (changed) persist(false);
    return changed;
  }

  return {
    listActive, findByName, getMounted, mount, unmount, create, appendState,
    deleteWorkflow, getPromptBlock, toMarkdown, importMarkdown, exportSync, mergeSync, refreshPill
  };
})();

const SessionArchive = (() => {
  let sessions = [];
  try {
    const raw = JSON.parse(localStorage.getItem(LS.APOLLO_SESSIONS) || '[]');
    if (Array.isArray(raw)) sessions = raw.slice(0, 60);
  } catch (_) {}

  function persist(pushSync = true) {
    try { localStorage.setItem(LS.APOLLO_SESSIONS, JSON.stringify(sessions.slice(0, 60))); } catch (_) {}
    if (pushSync && typeof ApolloStore !== 'undefined' && ApolloStore.scheduleSyncPush) {
      ApolloStore.scheduleSyncPush();
    }
  }

  function recordSession({ query, replyText, actionType, workflow }) {
    const q = String(query || '').trim();
    if (!q || q.split(/\s+/).length < 3) return null;
    if (/^(hi|hello|hey|thanks|thank you|goodnight|yes|no|stop)$/i.test(q)) return null;
    const rClean = String(replyText || '').trim();
    const isDecision = /\b(decided|decision|lock|agreed|chose|prefer|deadline)\b/i.test(q);
    const card = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      ts: Date.now(),
      updatedAt: Date.now(),
      workflowId: workflow?.id || '',
      workflowName: workflow?.name || 'General',
      topic: q.slice(0, 96),
      decision: isDecision ? q.slice(0, 120) : (actionType && actionType !== 'none' ? `Action: ${actionType}` : ''),
      nextStep: rClean.slice(0, 120),
      keywords: `${q} ${rClean} ${workflow?.name || ''}`.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3).slice(0, 18),
      deleted: false
    };
    sessions.unshift(card);
    if (sessions.length > 60) sessions = sessions.slice(0, 60);
    persist();
    return card;
  }

  function searchRecall(query, limit = 4) {
    const qTokens = String(query || '').toLowerCase()
      .replace(/\b(what|did|we|decide|about|summarize|my|last|session|on|recall|earlier|previously|apollo)\b/g, ' ')
      .split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    const active = sessions.filter((s) => !s.deleted);
    if (!qTokens.length) return active.slice(0, limit);
    const scored = active.map((s) => {
      const hay = `${s.topic} ${s.decision} ${s.nextStep} ${s.workflowName} ${(s.keywords || []).join(' ')}`.toLowerCase();
      let score = 0;
      for (const tok of qTokens) {
        if (hay.includes(tok)) score += 3;
      }
      const ageDays = Math.max(0, (Date.now() - Number(s.ts || 0)) / 86400000);
      score += Math.max(0, 1.5 - (ageDays / 14));
      return { score, card: s };
    }).filter((x) => x.score >= 3).sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((x) => x.card);
  }

  function listRecent(limit = 15) {
    return sessions.filter((s) => !s.deleted).slice(0, limit);
  }

  function exportSync() {
    return sessions.slice(0, 40);
  }

  function mergeSync(remArr) {
    if (!Array.isArray(remArr)) return false;
    let changed = false;
    const byId = new Map(sessions.map((s) => [String(s.id), s]));
    for (const rs of remArr) {
      if (!rs || rs.id == null) continue;
      const k = String(rs.id);
      const cur = byId.get(k);
      if (!cur || Number(rs.updatedAt || 0) > Number(cur.updatedAt || 0)) {
        byId.set(k, rs);
        changed = true;
      }
    }
    if (changed) {
      sessions = [...byId.values()].sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0)).slice(0, 60);
      persist(false);
    }
    return changed;
  }

  return { recordSession, searchRecall, listRecent, exportSync, mergeSync };
})();

const LoopEngine = (() => {
  const PAT_STORE_KEY = 'apollo_pattern_counts_v1';
  let autoLearn = lsGet(LS.AUTO_LEARN) !== '0';
  let pendingSuggestions = [];
  let patternCounts = {};
  try {
    const savedPats = JSON.parse(localStorage.getItem(PAT_STORE_KEY) || '{}');
    if (savedPats && typeof savedPats === 'object') patternCounts = savedPats;
  } catch (_) {}
  let learnLog = [];

  function savePatternCounts() {
    try {
      const entries = Object.entries(patternCounts).sort((a, b) => b[1] - a[1]).slice(0, 50);
      patternCounts = Object.fromEntries(entries);
      localStorage.setItem(PAT_STORE_KEY, JSON.stringify(patternCounts));
    } catch (_) {}
  }

  function isAutoLearn() { return autoLearn; }
  function toggleAutoLearn() {
    autoLearn = !autoLearn;
    try { localStorage.setItem(LS.AUTO_LEARN, autoLearn ? '1' : '0'); } catch (_) {}
    return autoLearn;
  }

  const AUTO_LEARN_REJECT_PREFIXES = [
    'what ', 'when ', 'where ', 'who ', 'whom ', 'whose ', 'why ', 'how ',
    'is ', 'are ', 'am ', 'was ', 'were ', 'can ', 'could ',
    'do ', 'does ', 'did ', 'will ', 'would ', 'should ',
    'tell me ', 'check ', 'search ', 'find ', 'show me ', 'set a ', 'remind me '
  ];

  function shouldAutoLearnMemory(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (clean.length < 8) return false;
    if (clean.endsWith('?')) return false;
    const lower = clean.toLowerCase();
    for (let i = 0; i < AUTO_LEARN_REJECT_PREFIXES.length; i++) {
      if (lower.indexOf(AUTO_LEARN_REJECT_PREFIXES[i]) === 0) return false;
    }
    if (typeof MasterMemoryEngine !== 'undefined' && typeof MasterMemoryEngine.getAllActiveItems === 'function') {
      const existing = MasterMemoryEngine.getAllActiveItems('all') || [];
      for (let i = 0; i < existing.length; i++) {
        const val = String((existing[i] && existing[i].value) || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (val && val === lower) return false;
      }
    }
    return true;
  }

  function normalizePatternKey(q) {
    const clean = String(q || '').toLowerCase()
      .replace(/\b(\d+|today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g, '')
      .replace(/[^a-z\s]/g, ' ').trim().split(/\s+/).filter((w) => w.length >= 3).slice(0, 4).join(' ');
    return clean;
  }

  function distillTurn({ query, replyText, actionType, matchedSkill }) {
    pendingSuggestions = [];
    const q = String(query || '').trim();
    const wf = WorkflowEngine.getMounted();
    SessionArchive.recordSession({ query: q, replyText, actionType, workflow: wf });

    // Gear 1: Extract high-signal durable fact, correction, or workflow state update
    const guard = MasterMemoryEngine.MemoryGuard.check(q, { strictOneOff: true });
    const hasSignal = /\b(i am|i'm|my goal|my exam|deadline|decided|we chose|from now on|actually|instead\s+use|always\s+(?:use|keep|format|reply)|make\s+it\s+shorter|keep\s+it\s+brief|prefer\s+|working on|client\s+|call\s+me)\b/i.test(q);
    if (guard.ok && hasSignal && shouldAutoLearnMemory(q) && !/^(save|remember|forget|list|show)\b/i.test(q)) {
      if (autoLearn) {
        const saved = MasterMemoryEngine.addFact(q, { source: 'distill' });
        if (saved && !saved.blocked) {
          learnLog.unshift({ ts: Date.now(), kind: 'memory', id: saved.id, label: saved.value });
          learnLog = learnLog.slice(0, 20);
          if (wf) WorkflowEngine.appendState(q, /\bdecided|decision|actually\b/i.test(q));
        }
      } else {
        pendingSuggestions.push({
          id: 'sug-mem',
          label: '+ Save to Memory',
          kind: 'memory',
          payload: { text: q }
        });
        if (wf) {
          pendingSuggestions.push({
            id: 'sug-wf',
            label: `+ Update ${wf.name}`,
            kind: 'workflow',
            payload: { text: q, isDecision: /\bdecided|decision|actually\b/i.test(q) }
          });
        }
      }
    }

    // Gear 2: Detect 3-run repeatable task pattern across sessions -> suggest Skill Recipe Card
    const pKey = normalizePatternKey(q);
    if (!matchedSkill && pKey && q.split(/\s+/).length >= 4 && (!actionType || actionType === 'none' || actionType === 'summary')) {
      patternCounts[pKey] = (patternCounts[pKey] || 0) + 1;
      savePatternCounts();
      if (patternCounts[pKey] >= 3) {
        pendingSuggestions.push({
          id: 'sug-skill',
          label: `+ Save "${pKey}" as Skill?`,
          kind: 'skill',
          payload: { name: pKey.replace(/\b\w/g, (c) => c.toUpperCase()), samplePrompt: q, sampleReply: replyText }
        });
      }
    }
    return pendingSuggestions;
  }

  function applySuggestion(id) {
    const sug = pendingSuggestions.find((s) => s.id === id);
    if (!sug) return null;
    pendingSuggestions = pendingSuggestions.filter((s) => s.id !== id);
    if (sug.kind === 'memory') {
      const saved = MasterMemoryEngine.addFact(sug.payload.text, { source: 'distill' });
      if (saved && !saved.blocked) {
        showToast('Saved to Master Memory');
        return { type: 'memory', item: saved };
      }
      showToast(saved?.spoken || 'Blocked by MemoryGuard');
    } else if (sug.kind === 'workflow') {
      const wf = WorkflowEngine.appendState(sug.payload.text, sug.payload.isDecision);
      if (wf && !wf.blocked) { showToast(`Updated workflow: ${wf.name}`); return { type: 'workflow', item: wf }; }
    } else if (sug.kind === 'skill') {
      const sk = SkillEngine.learnFromLastRun(sug.payload.name, sug.payload.samplePrompt, sug.payload.sampleReply);
      if (sk && !sk.blocked) {
        showToast(`Saved reusable Skill: ${sk.name}`);
        CardRenderer.show({ type: 'skills', data: { inspectId: sk.id } });
        return { type: 'skill', item: sk };
      }
    }
    return null;
  }

  function getPendingChips() {
    return pendingSuggestions.slice(0, 2);
  }

  function clearPending() {
    pendingSuggestions = [];
  }

  function getWeeklyDigest() {
    const cutoff = Date.now() - (7 * 24 * 60 * 60 * 1000);
    const memories = MasterMemoryEngine.getAllActiveItems('all').filter((e) => Number(e.updatedAt || 0) >= cutoff);
    const skills = SkillEngine.listActive().filter((s) => s.source !== 'starter' || Number(s.runCount || 0) > 0);
    const sessions = SessionArchive.listRecent(15).filter((s) => Number(s.ts || 0) >= cutoff);
    const workflows = WorkflowEngine.listActive();
    return {
      memories: memories.slice(0, 12),
      skills: skills.slice(0, 8),
      sessions: sessions.slice(0, 8),
      workflowsCount: workflows.length
    };
  }

  return {
    isAutoLearn,
    toggleAutoLearn,
    shouldAutoLearnMemory,
    distillTurn,
    applySuggestion,
    getPendingChips,
    clearPending,
    getWeeklyDigest
  };
})();

const SoundscapeEngine = (() => {
  const PRESETS = {
    brown: { label: 'Brown Noise', baseGain: 0.24 },
    rain: { label: 'Soft Rain', baseGain: 0.22 },
    hum: { label: 'Focus Hum', baseGain: 0.17 },
    lofi: { label: 'Soft Lo-Fi Drone', baseGain: 0.18 },
    fireplace: { label: 'Warm Fireplace', baseGain: 0.24 },
    cafe: { label: 'Study Cafe', baseGain: 0.18 }
  };
  let activeKind = '';
  let scGain = null;
  let nodes = [];
  let crackleTimer = null;
  let ducked = false;
  let fadeEndsAt = 0;
  let fadeTotalSec = 0;
  let fadeTickTimer = null;
  let volumePct = 60;
  let preferredFadeMin = 30;
  try {
    const savedVol = parseInt(localStorage.getItem(LS.SC_VOLUME) || '60', 10);
    if (Number.isFinite(savedVol) && savedVol >= 10 && savedVol <= 100) volumePct = savedVol;
  } catch (_) {}
  try {
    const savedFade = parseInt(localStorage.getItem(LS.SC_FADE_MIN) || '30', 10);
    if ([0, 15, 30, 60].indexOf(savedFade) >= 0) preferredFadeMin = savedFade;
  } catch (_) {}

  function ensureNoiseBuffer(ctx, mode = 'white') {
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    if (mode === true || mode === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.4;
      }
    } else if (mode === 'pink') {
      // Paul Kellet pink noise filter for soft, warm rain/sleep ambience
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.085;
        b6 = white * 0.115926;
      }
    } else {
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  function clearFadeTimer() {
    clearInterval(fadeTickTimer);
    fadeTickTimer = null;
    fadeEndsAt = 0;
    fadeTotalSec = 0;
    const st = ApolloStore.get();
    if (st?.sleep) { st.sleep.soundTimerMin = 0; st.sleep.soundEndsAt = 0; }
  }

  function stop() {
    clearFadeTimer();
    clearInterval(crackleTimer);
    crackleTimer = null;
    nodes.forEach((n) => {
      try { if (typeof n.stop === 'function') n.stop(); } catch (_) {}
      try { if (typeof n.disconnect === 'function') n.disconnect(); } catch (_) {}
    });
    nodes = [];
    if (scGain) { try { scGain.disconnect(); } catch (_) {} scGain = null; }
    activeKind = '';
    if (typeof GlanceRail !== 'undefined') GlanceRail.refresh();
    if (typeof BedsideSleepEngine !== 'undefined') BedsideSleepEngine.syncControls();
    if (typeof ApolloStore !== 'undefined' && ApolloStore.emit) ApolloStore.emit('soundscape');
  }

  function updateGainTarget(ctx) {
    if (!scGain || !ctx || !activeKind) return;
    const base = (PRESETS[activeKind]?.baseGain || 0.2) * (volumePct / 100);
    let fadeScale = 1;
    if (fadeEndsAt > 0) {
      const remMs = fadeEndsAt - Date.now();
      if (remMs <= 0) { stop(); return; }
      // Smoothly ramp volume down to 0 over the final 30 seconds
      if (remMs < 30000) fadeScale = Math.max(0.0001, remMs / 30000);
    }
    const st = ApolloStore.get();
    const isNight = st.mode === 'BEDSIDE_SLEEP' || st.mode === 'DEEP_SLEEP' || st.tod === 'night' || st.config.todOverride === 'night';
    const nightScale = isNight ? 0.55 : 1.0;
    // Automatically duck ambient volume by 75% whenever listening or speaking TTS
    const target = (ducked ? base * 0.25 : base) * fadeScale * nightScale;
    try {
      scGain.gain.setTargetAtTime(target, ctx.currentTime, 0.2);
    } catch (_) {
      scGain.gain.value = target;
    }
  }

  function setVolume(pct) {
    const next = Math.max(10, Math.min(100, Math.round(Number(pct) || 60)));
    volumePct = next;
    try { localStorage.setItem(LS.SC_VOLUME, String(next)); } catch (_) {}
    const ctx = typeof VoiceEngine !== 'undefined' && VoiceEngine.getAudioCtx ? VoiceEngine.getAudioCtx() : null;
    if (ctx) updateGainTarget(ctx);
    return volumePct;
  }

  function stepVolume(delta = 10) {
    return setVolume(volumePct + Number(delta || 0));
  }

  function playChime(kind = 'soft') {
    const ctx = typeof VoiceEngine !== 'undefined' && VoiceEngine.getAudioCtx ? VoiceEngine.getAudioCtx() : null;
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const seq = kind === 'nudge'
        ? [523.25, 659.25]
        : (kind === 'memory' ? [587.33, 783.99] : (kind === 'mode' ? [440, 554.37] : [493.88]));
      seq.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.11);
        g.gain.setValueAtTime(0.0001, now + idx * 0.11);
        g.gain.linearRampToValueAtTime(0.06, now + idx * 0.11 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.34);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.38);
      });
    } catch (_) {}
  }

  function setFadeTimer(minutes = 0) {
    const mins = Math.max(0, Math.min(180, Math.round(Number(minutes) || 0)));
    preferredFadeMin = mins;
    try { localStorage.setItem(LS.SC_FADE_MIN, String(mins)); } catch (_) {}
    clearFadeTimer();
    if (!mins || !activeKind) {
      const ctx = typeof VoiceEngine !== 'undefined' && VoiceEngine.getAudioCtx ? VoiceEngine.getAudioCtx() : null;
      if (ctx) updateGainTarget(ctx);
      if (typeof BedsideSleepEngine !== 'undefined') BedsideSleepEngine.syncControls();
      return 0;
    }
    fadeTotalSec = mins * 60;
    fadeEndsAt = Date.now() + fadeTotalSec * 1000;
    const st = ApolloStore.get();
    if (st?.sleep) { st.sleep.soundTimerMin = mins; st.sleep.soundEndsAt = fadeEndsAt; }
    fadeTickTimer = setInterval(() => {
      if (!activeKind || !fadeEndsAt) { clearFadeTimer(); return; }
      const ctx = typeof VoiceEngine !== 'undefined' && VoiceEngine.getAudioCtx ? VoiceEngine.getAudioCtx() : null;
      if (Date.now() >= fadeEndsAt) { stop(); return; }
      if (ctx) updateGainTarget(ctx);
      if (typeof BedsideSleepEngine !== 'undefined') BedsideSleepEngine.syncControls();
    }, 1000);
    if (typeof BedsideSleepEngine !== 'undefined') BedsideSleepEngine.syncControls();
    return mins;
  }

  function getTimerRemainingMin() {
    if (!fadeEndsAt) return 0;
    return Math.max(0, Math.ceil((fadeEndsAt - Date.now()) / 60000));
  }

  function start(kind = 'rain', opts = {}) {
    const k = PRESETS[kind] ? kind : 'rain';
    const ctx = typeof VoiceEngine !== 'undefined' && VoiceEngine.getAudioCtx ? VoiceEngine.getAudioCtx() : null;
    if (!ctx) return false;
    stop();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    activeKind = k;
    scGain = ctx.createGain();
    scGain.gain.value = 0.001;
    scGain.connect(ctx.destination);

    if (k === 'hum') {
      // Calm Focus Hum: gentle warm low drone (zero harsh highs)
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 185;
      lp.connect(scGain);
      nodes.push(lp);
      [65.41, 98.0, 130.81].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f;
        g.gain.value = idx === 0 ? 0.42 : (idx === 1 ? 0.24 : 0.14);
        osc.connect(g);
        g.connect(lp);
        osc.start();
        nodes.push(osc, g);
      });
    } else if (k === 'lofi') {
      const freqs = [110, 164.81, 220, 277.18];
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      lp.connect(scGain);
      nodes.push(lp);
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f;
        g.gain.value = 0.14 / freqs.length;
        osc.connect(g);
        g.connect(lp);
        osc.start();
        nodes.push(osc, g);
      });
    } else {
      const noiseMode = (k === 'brown' || k === 'fireplace') ? 'brown' : (k === 'rain' ? 'pink' : 'white');
      const src = ctx.createBufferSource();
      src.buffer = ensureNoiseBuffer(ctx, noiseMode);
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      if (k === 'rain') { filter.type = 'lowpass'; filter.frequency.value = 1450; filter.Q.value = 0.45; }
      else if (k === 'brown') { filter.type = 'lowpass'; filter.frequency.value = 320; }
      else if (k === 'fireplace') { filter.type = 'lowpass'; filter.frequency.value = 480; }
      else { filter.type = 'bandpass'; filter.frequency.value = 680; filter.Q.value = 0.7; }
      src.connect(filter);
      filter.connect(scGain);
      src.start();
      nodes.push(src, filter);
      if (k === 'fireplace') {
        crackleTimer = setInterval(() => {
          if (!scGain || ctx.state !== 'running' || Math.random() > 0.45) return;
          try {
            const pop = ctx.createOscillator();
            const pg = ctx.createGain();
            pop.type = 'triangle';
            pop.frequency.setValueAtTime(900 + Math.random() * 1400, ctx.currentTime);
            pg.gain.setValueAtTime(0.06, ctx.currentTime);
            pg.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);
            pop.connect(pg);
            pg.connect(scGain);
            pop.start();
            pop.stop(ctx.currentTime + 0.05);
          } catch (_) {}
        }, 340);
      }
    }
    updateGainTarget(ctx);
    if ((!opts || !opts.skipFade) && preferredFadeMin > 0) {
      setFadeTimer(preferredFadeMin);
    }
    if (typeof GlanceRail !== 'undefined') GlanceRail.refresh();
    if (typeof ApolloStore !== 'undefined' && ApolloStore.emit) ApolloStore.emit('soundscape');
    return true;
  }

  function toggle(kind = 'rain') {
    if (activeKind === kind) { stop(); return false; }
    return start(kind);
  }

  function duck(flag) {
    ducked = Boolean(flag);
    const ctx = typeof VoiceEngine !== 'undefined' && VoiceEngine.getAudioCtx ? VoiceEngine.getAudioCtx() : null;
    if (ctx) updateGainTarget(ctx);
  }

  // Auto-duck by 75% whenever Apollo enters LISTENING, SPEAKING, or FOLLOW_UP
  if (typeof ApolloStore !== 'undefined' && ApolloStore.subscribe) {
    ApolloStore.subscribe((st, topic) => {
      if (topic !== 'mode' && topic !== 'tod') return;
      if (topic === 'mode') {
        const shouldDuck = st.mode === 'LISTENING' || st.mode === 'SPEAKING' || st.mode === 'FOLLOW_UP';
        duck(shouldDuck);
      } else {
        const ctx = typeof VoiceEngine !== 'undefined' && VoiceEngine.getAudioCtx ? VoiceEngine.getAudioCtx() : null;
        if (ctx) updateGainTarget(ctx);
      }
    });
  }

  return {
    PRESETS,
    start,
    stop,
    toggle,
    duck,
    playChime,
    getVolume: () => volumePct,
    setVolume,
    stepVolume,
    getPreferredFadeMin: () => preferredFadeMin,
    setFadeTimer,
    getTimerRemainingMin,
    isPlaying: () => Boolean(activeKind),
    getActive: () => activeKind ? { id: activeKind, label: PRESETS[activeKind]?.label || activeKind, remainingMin: getTimerRemainingMin(), volumePct } : null
  };
})();

const MilestoneEngine = (() => {
  let list = [];
  try {
    const raw = JSON.parse(localStorage.getItem(LS.MILESTONES) || '[]');
    if (Array.isArray(raw)) list = raw;
  } catch (_) {}

  function persist() {
    try { localStorage.setItem(LS.MILESTONES, JSON.stringify(list.slice(0, 20))); } catch (_) {}
    if (typeof GlanceRail !== 'undefined') GlanceRail.refresh();
  }

  function daysUntil(dateIso) {
    const m = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((target.getTime() - today.getTime()) / 86400000);
  }

  function parseDateStr(raw) {
    const s = String(raw || '').trim();
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(s)) {
      const [y, mo, d] = s.split('-').map(Number);
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    const months = { jan:1, january:1, feb:2, february:2, mar:3, march:3, apr:4, april:4, may:5, jun:6, june:6, jul:7, july:7, aug:8, august:8, sep:9, sept:9, september:9, oct:10, october:10, nov:11, november:11, dec:12, december:12 };
    const dm = s.match(/(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]+)(?:\s+(\d{4}))?/i)
      || s.match(/([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?/i);
    if (!dm) return '';
    const isD = /^\d/.test(dm[1]);
    const day = parseInt(isD ? dm[1] : dm[2], 10);
    const mo = months[(isD ? dm[2] : dm[1]).toLowerCase()];
    if (!mo || day < 1 || day > 31) return '';
    const now = new Date();
    let yr = dm[3] ? parseInt(dm[3], 10) : now.getFullYear();
    const cand = new Date(yr, mo - 1, day);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (!dm[3] && cand < today) yr += 1;
    return `${yr}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  function add(title, rawDate) {
    const cleanTitle = String(title || '').trim().slice(0, 60);
    const dateIso = parseDateStr(rawDate);
    if (!cleanTitle || !dateIso) return null;
    list = list.filter((x) => x.title.toLowerCase() !== cleanTitle.toLowerCase());
    const item = { id: Date.now() + Math.floor(Math.random() * 1000), title: cleanTitle, dateIso };
    list.push(item);
    list.sort((a, b) => a.dateIso.localeCompare(b.dateIso));
    persist();
    return item;
  }

  function removeById(id) {
    list = list.filter((x) => x.id !== id);
    persist();
  }

  function removeByQuery(q) {
    const low = String(q || '').toLowerCase().trim();
    const hit = list.find((x) => x.title.toLowerCase().includes(low));
    if (hit) { removeById(hit.id); return hit; }
    return null;
  }

  function getAll() {
    return list.map((m) => ({ ...m, daysLeft: daysUntil(m.dateIso) })).filter((m) => m.daysLeft !== null && m.daysLeft >= -1);
  }

  function getNearest() {
    return getAll().find((m) => m.daysLeft >= 0) || null;
  }

  function setAll(arr) {
    if (Array.isArray(arr)) { list = arr.slice(0, 20); persist(); }
  }

  return { add, removeById, removeByQuery, getAll, getNearest, daysUntil, setAll };
})();

const ScratchpadEngine = (() => {
  let notes = [];
  try {
    const raw = JSON.parse(localStorage.getItem(LS.SCRATCHPAD) || '[]');
    if (Array.isArray(raw)) notes = raw;
  } catch (_) {}

  function persist() {
    try { localStorage.setItem(LS.SCRATCHPAD, JSON.stringify(notes.slice(0, 40))); } catch (_) {}
  }

  function add(text) {
    const clean = String(text || '').trim().slice(0, 240);
    if (!clean) return null;
    const item = { id: Date.now() + Math.floor(Math.random() * 1000), text: clean, createdAt: Date.now() };
    notes.unshift(item);
    if (notes.length > 40) notes = notes.slice(0, 40);
    persist();
    return item;
  }

  function remove(id) {
    notes = notes.filter((n) => n.id !== id);
    persist();
  }

  function clear() { notes = []; persist(); }

  return { add, remove, clear, list: () => notes.slice(), setAll: (arr) => { if (Array.isArray(arr)) { notes = arr.slice(0, 40); persist(); } } };
})();

const StudyStats = (() => {
  let stats = { days: {}, subjects: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(LS.STUDY_STATS) || 'null');
    if (raw && typeof raw === 'object') {
      stats = { days: raw.days || {}, subjects: raw.subjects || {} };
    }
  } catch (_) {}

  function localDateKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function persist() {
    try { localStorage.setItem(LS.STUDY_STATS, JSON.stringify(stats)); } catch (_) {}
  }

  function recordFocus(minutes, label = 'Study') {
    const mins = Math.max(1, Math.round(Number(minutes) || 0));
    const key = localDateKey();
    stats.days[key] = (stats.days[key] || 0) + mins;
    const subj = String(label || 'Study').replace(/\b(pomodoro|focus|deep|study|mode)\b/gi, '').trim() || 'General Focus';
    stats.subjects[subj] = (stats.subjects[subj] || 0) + mins;
    persist();
  }

  function getWeeklySummary() {
    const week = [];
    let totalMin = 0;
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const k = localDateKey(d);
      const mins = stats.days[k] || 0;
      totalMin += mins;
      week.push({ key: k, label: d.toLocaleDateString([], { weekday: 'short' }).slice(0, 2), mins });
    }
    let streak = 0;
    for (let i = 0; i < 30; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      if ((stats.days[localDateKey(d)] || 0) > 0) streak++;
      else if (i > 0) break;
    }
    const topSubjects = Object.entries(stats.subjects).sort((a, b) => b[1] - a[1]).slice(0, 4);
    return { week, totalMin, streak, topSubjects };
  }

  return {
    recordFocus,
    getWeeklySummary,
    exportData: () => ({ days: { ...stats.days }, subjects: { ...stats.subjects } }),
    importData: (d) => { if (d && typeof d === 'object') { stats = { days: d.days || {}, subjects: d.subjects || {} }; persist(); } }
  };
})();

const QuizEngine = (() => {
  let state = { active: false, topic: '', items: [], idx: 0, score: 0, weakTopics: [], lastFeedback: '' };

  function start(topic, items) {
    if (!Array.isArray(items) || !items.length) return false;
    state = {
      active: true,
      topic: String(topic || 'Study Quiz').trim(),
      items: items.slice(0, 6).map((x) => ({
        q: String(x.q || x.question || '').trim(),
        a: String(x.a || x.answer || '').trim(),
        hint: String(x.hint || '').trim()
      })).filter((x) => x.q && x.a),
      idx: 0,
      score: 0,
      weakTopics: [],
      lastFeedback: ''
    };
    return state.items.length > 0;
  }

  function currentQuestion() {
    return state.active ? (state.items[state.idx] || null) : null;
  }

  function evaluateSpokenAnswer(spokenRaw) {
    const cur = currentQuestion();
    if (!cur) return null;
    const userNorm = String(spokenRaw || '').toLowerCase().replace(/[^a-z0-9.\s-]/g, ' ').trim();
    const ansWords = cur.a.toLowerCase().replace(/[^a-z0-9.\s-]/g, ' ').split(/\s+/).filter((w) => w.length >= 2);
    const stop = new Set(['the', 'is', 'are', 'of', 'to', 'and', 'in', 'for', 'a', 'an', 'equals', 'equal']);
    const keyWords = ansWords.filter((w) => !stop.has(w));
    const targetWords = keyWords.length ? keyWords : ansWords;
    let hits = 0;
    for (const w of targetWords) {
      if (userNorm.includes(w)) hits++;
    }
    const ratio = targetWords.length ? (hits / targetWords.length) : 0;
    const correct = ratio >= 0.45 || (cur.a.length <= 16 && userNorm.includes(cur.a.toLowerCase()));
    if (correct) state.score++;
    else state.weakTopics.push(cur.q.slice(0, 60));
    state.lastFeedback = correct ? `Correct! (${cur.a})` : `Answer: ${cur.a}`;
    state.idx++;
    const done = state.idx >= state.items.length;
    if (done) state.active = false;
    return {
      correct,
      expected: cur.a,
      done,
      score: state.score,
      total: state.items.length,
      nextQuestion: done ? null : state.items[state.idx]
    };
  }

  function skipQuestion() {
    const cur = currentQuestion();
    if (!cur) return null;
    state.weakTopics.push(cur.q.slice(0, 60));
    state.lastFeedback = `Skipped · Answer: ${cur.a}`;
    state.idx++;
    const done = state.idx >= state.items.length;
    if (done) state.active = false;
    return { expected: cur.a, done, score: state.score, total: state.items.length, nextQuestion: done ? null : state.items[state.idx] };
  }

  function stop() { state.active = false; }

  return { start, currentQuestion, evaluateSpokenAnswer, skipQuestion, stop, getState: () => ({ ...state }) };
})();

const PrivacyEngine = (() => {
  let enabled = lsGet(LS.PRIVACY_MODE) === '1';

  function apply() {
    document.body.setAttribute('data-privacy', enabled ? 'true' : 'false');
    const btn = $('btn-privacy-diag');
    if (btn) {
      btn.textContent = `Privacy Mode: ${enabled ? 'On' : 'Off'}`;
      btn.classList.toggle('selected', enabled);
    }
  }

  function setEnabled(flag) {
    enabled = Boolean(flag);
    try { localStorage.setItem(LS.PRIVACY_MODE, enabled ? '1' : '0'); } catch (_) {}
    apply();
    if (typeof GlanceRail !== 'undefined') GlanceRail.refresh();
    return enabled;
  }

  return { init: apply, isEnabled: () => enabled, setEnabled, toggle: () => setEnabled(!enabled) };
})();

const BackupEngine = (() => {
  function exportJson() {
    const st = ApolloStore.get();
    const payload = {
      version: 3,
      exportedAt: new Date().toISOString(),
      memory: MasterMemoryEngine.exportSyncPayload(),
      skills: SkillEngine.exportSync(),
      workflows: WorkflowEngine.exportSync(),
      sessions: SessionArchive.exportSync(),
      tasks: st.tasks || [],
      reminders: st.reminders || [],
      alarms: st.alarms || [],
      milestones: MilestoneEngine.getAll(),
      scratchpad: ScratchpadEngine.list(),
      studyStats: StudyStats.exportData(),
      city: st.config.city,
      voicePreset: st.config.voicePreset,
      customLayout: typeof CustomLayoutEngine !== 'undefined' ? CustomLayoutEngine.exportAll() : null
    };
    return JSON.stringify(payload, null, 2);
  }

  function importJson(raw) {
    const d = JSON.parse(String(raw || ''));
    if (!d || typeof d !== 'object' || (!d.memory && !d.tasks && !d.alarms && !d.milestones && !d.skills && !d.customLayout)) return false;
    const st = ApolloStore.get();
    if (d.memory) MasterMemoryEngine.mergeSyncPayload(d.memory);
    if (Array.isArray(d.skills)) SkillEngine.mergeSync(d.skills);
    if (d.workflows) WorkflowEngine.mergeSync(d.workflows);
    if (Array.isArray(d.sessions)) SessionArchive.mergeSync(d.sessions);
    if (Array.isArray(d.tasks)) { st.tasks = d.tasks.slice(0, 50); ApolloStore.saveTasks(); }
    if (Array.isArray(d.reminders)) { st.reminders = d.reminders.slice(0, 50); ApolloStore.saveReminders(); }
    if (Array.isArray(d.alarms)) { st.alarms = d.alarms.slice(0, 30); ApolloStore.saveAlarms(); }
    if (Array.isArray(d.milestones)) MilestoneEngine.setAll(d.milestones);
    if (Array.isArray(d.scratchpad)) ScratchpadEngine.setAll(d.scratchpad);
    if (d.studyStats) StudyStats.importData(d.studyStats);
    if (d.city) { st.config.city = String(d.city); try { localStorage.setItem(LS.CITY, st.config.city); } catch (_) {} }
    if (d.voicePreset) { st.config.voicePreset = String(d.voicePreset); try { localStorage.setItem(LS.VOICE_PRESET, st.config.voicePreset); } catch (_) {} }
    if (d.customLayout && typeof CustomLayoutEngine !== 'undefined') CustomLayoutEngine.importAll(d.customLayout);
    if (typeof renderWhisperRail === 'function') renderWhisperRail();
    if (typeof GlanceRail !== 'undefined') GlanceRail.refresh();
    return true;
  }

  async function exportEncryptedJson(passphrase = '') {
    return ApolloVaultDB.encryptBackup(exportJson(), passphrase);
  }

  async function importSmart(raw, passphrase = '') {
    const txt = String(raw || '').trim();
    if (!txt) return false;
    if (txt.includes('"apollo.enc.v1"')) {
      const dec = await ApolloVaultDB.decryptBackup(txt, passphrase);
      return dec ? importJson(dec) : false;
    }
    return importJson(txt);
  }

  return { exportJson, importJson, exportEncryptedJson, importSmart };
})();

const GlanceRail = (() => {
  let curTargetCard = null;
  function refresh() {
    const el = $('glance-pill');
    if (!el) return;
    const st = ApolloStore.get();
    let text = '';
    curTargetCard = null;

    const sc = SoundscapeEngine.getActive();
    const nearestMs = MilestoneEngine.getNearest();

    if (sc) {
      text = `♪ ${sc.label}`;
      curTargetCard = { type: 'soundscapes' };
    } else if (st.air?.naqi?.value >= 200) {
      text = `HIGH AQI ${st.air.naqi.value}`;
      curTargetCard = { type: 'weather' };
    } else if (nearestMs && !PrivacyEngine.isEnabled()) {
      text = nearestMs.daysLeft === 0 ? `TODAY · ${nearestMs.title.slice(0, 20)}` : `${nearestMs.daysLeft}D TO ${nearestMs.title.slice(0, 18)}`;
      curTargetCard = { type: 'milestones' };
    }

    el.textContent = text;
    el.classList.toggle('visible', Boolean(text));
    el.onclick = (e) => {
      e.stopPropagation();
      if (!curTargetCard) return;
      ApolloStore.setMode('SPEAKING');
      CardRenderer.show(curTargetCard);
    };
  }
  return { refresh };
})();

const BatteryStrip = (() => {
  let lastLevel = 100;
  let lastCharging = true;
  let samples = [];
  let lastEtaLabel = '';

  function formatEta(totalMin) {
    if (!Number.isFinite(totalMin) || totalMin < 2 || totalMin > 24 * 60) return '';
    const rounded = Math.round(totalMin);
    const h = Math.floor(rounded / 60);
    const m = rounded % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }

  function computeEtaLabel(pct, charging) {
    const now = Date.now();
    if (samples.length && samples[samples.length - 1].charging !== charging) {
      samples = [];
    }
    const last = samples.length ? samples[samples.length - 1] : null;
    if (!last || last.pct !== pct || (now - last.ts) >= 60000) {
      samples.push({ pct, ts: now, charging });
      if (samples.length > 8) samples.shift();
    }
    if (samples.length < 2) return '';
    const first = samples[0];
    const dtMin = (now - first.ts) / 60000;
    const dPct = pct - first.pct;
    if (dtMin < 1.5 || Math.abs(dPct) < 1) return '';
    if (!charging && dPct < 0) {
      const ratePctPerMin = Math.abs(dPct) / dtMin;
      const eta = formatEta(pct / Math.max(0.01, ratePctPerMin));
      return eta ? `~${eta}` : '';
    }
    if (charging && dPct > 0 && pct < 100) {
      const ratePctPerMin = dPct / dtMin;
      const eta = formatEta((100 - pct) / Math.max(0.01, ratePctPerMin));
      return eta ? `~${eta} FULL` : '';
    }
    return '';
  }

  function render(levelPct, charging) {
    const el = $('battery-pill');
    if (typeof levelPct !== 'number' || !Number.isFinite(levelPct)) return;
    const pct = Math.max(0, Math.min(100, Math.round(levelPct)));
    lastLevel = pct;
    lastCharging = Boolean(charging);
    lastEtaLabel = computeEtaLabel(pct, lastCharging);
    if (!el) return;
    // Hide battery badge when plugged in & charged >= 80%; show only if unplugged or < 80%
    if (lastCharging && pct >= 80) {
      el.classList.remove('visible');
      return;
    }
    el.textContent = `${lastCharging ? '⚡ ' : ''}${pct}% BAT${lastEtaLabel ? ' · ' + lastEtaLabel : ''}`;
    el.classList.add('visible');
  }

  function init() {
    const nat = NativeBridge.getBattery();
    if (nat && typeof nat.level === 'number') {
      render(nat.level, Boolean(nat.charging));
      setInterval(() => {
        const cur = NativeBridge.getBattery();
        if (cur && typeof cur.level === 'number') render(cur.level, Boolean(cur.charging));
      }, 60000);
      return;
    }
    if (navigator.getBattery) {
      navigator.getBattery().then((bat) => {
        const sync = () => render(bat.level * 100, bat.charging);
        sync();
        bat.addEventListener('levelchange', sync);
        bat.addEventListener('chargingchange', sync);
      }).catch(() => {});
    }
  }
  return {
    init,
    isLowUnplugged: () => false,
    isCharging: () => true,
    getLevel: () => Number(lastLevel || 100),
    getEtaLabel: () => lastEtaLabel
  };
})();

const WakeLockManager = (() => {
  let sentinel = null;
  let keepAliveTimer = null;

  function hasArmedAlarms() {
    const st = ApolloStore.get();
    return Boolean((st.alarms || []).some((a) => a.enabled)) || st.mode === 'BEDSIDE_SLEEP';
  }

  async function acquire() {
    try {
      if (NativeBridge.isAvailable()) NativeBridge.setKeepScreenOn(ApolloStore.get().mode !== 'BLACKOUT_SLEEP');
    } catch (_) {}
    if (document.hidden || !('wakeLock' in navigator) || !navigator.wakeLock || sentinel) return false;
    try {
      sentinel = await navigator.wakeLock.request('screen');
      sentinel.addEventListener('release', () => { sentinel = null; });
      return true;
    } catch (_) {
      sentinel = null;
      return false;
    }
  }

  async function release() {
    if (!sentinel) return;
    try { await sentinel.release(); } catch (_) {}
    sentinel = null;
  }

  function syncKeepAliveHeartbeat() {
    if (keepAliveTimer) return;
    keepAliveTimer = setInterval(() => {
      const st = ApolloStore.get();
      const armed = (st.alarms || []).some((a) => a.enabled);
      if (!armed && st.mode !== 'BEDSIDE_SLEEP' && st.mode !== 'DEEP_SLEEP') return;
      if (!NativeBridge.isAvailable() && typeof VoiceEngine !== 'undefined' && VoiceEngine.pulseKeepAliveAudio) {
        VoiceEngine.pulseKeepAliveAudio();
      }
      if (!document.hidden && !sentinel && (st.mode === 'BEDSIDE_SLEEP' || st.mode === 'DEEP_SLEEP' || armed)) {
        acquire();
      }
    }, 25000);
  }

  function init() {
    syncKeepAliveHeartbeat();
    ApolloStore.subscribe((_, topic) => {
      if (topic === 'alarms' || topic === 'mode') {
        const st = ApolloStore.get();
        if (st.mode === 'BLACKOUT_SLEEP' && !(st.alarms || []).some((a) => a.enabled)) release();
        else if (hasArmedAlarms()) acquire();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        if (hasArmedAlarms()) acquire();
        if (typeof AlarmEngine !== 'undefined' && AlarmEngine.check) {
          AlarmEngine.check(new Date());
        }
      }
    });
  }

  return { init, acquire, release, isActive: () => Boolean(sentinel) };
})();

const ProactiveAlerts = (() => {
  const alertedEvents = new Set();
  let lastAqiAlertDay = '';

  function check(now) {
    const st = ApolloStore.get();
    if (st.mode !== 'AMBIENT_IDLE' || st.isMuted || PrivacyEngine.isEnabled()) return;
    // Unhealthy AQI >= 200 threshold alert once per day
    const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    if (st.air?.naqi?.value >= 200 && lastAqiAlertDay !== dayKey) {
      lastAqiAlertDay = dayKey;
      VoiceEngine.speak(`Air quality alert for ${st.config.city}, master. Indian A Q I has reached ${st.air.naqi.value}, ${st.air.naqi.category}.`, { enterFollowUp: false });
    }
  }
  return { check };
})();

const TimeThemeEngine = (() => {
  const ATMOS_VARS = [
    '--bg-base', '--bg-vignette-center', '--bg-vignette-edge',
    '--flap-top-a', '--flap-top-b', '--flap-bot-a', '--flap-bot-b',
    '--surface-card', '--surface-elevated', '--hairline', '--hairline-strong',
    '--ink-primary', '--ink-secondary', '--tod-accent', '--tod-accent-rgb', '--tod-glow'
  ];

  function clearDynamicVars() {
    for (const v of ATMOS_VARS) document.body.style.removeProperty(v);
  }

  function computeAutoTod(w) {
    const now = new Date();
    const hr = now.getHours();
    if (w && w.sunriseMs && w.sunsetMs) {
      const t = now.getTime();
      if (Math.abs(t - w.sunriseMs) <= 45 * 60000) return 'dawn';
      if (Math.abs(t - w.sunsetMs) <= 45 * 60000) return 'evening';
      if (t < w.sunriseMs || t > w.sunsetMs) return 'night';
      if (t < (w.sunriseMs + w.sunsetMs) / 2) return 'morning';
      return 'afternoon';
    }
    if (hr >= 5 && hr < 8) return 'dawn';
    if (hr >= 8 && hr < 12) return 'morning';
    if (hr >= 12 && hr < 17) return 'afternoon';
    if (hr >= 17 && hr < 22) return 'evening';
    return 'night';
  }

  function resolveAtmosphere(w, a, tod) {
    if (!w) return { label: tod.toUpperCase(), palette: null };
    const rad = Number(w.radiation) || 0;
    const clouds = Number(w.cloudCover) || 0;
    const temp = Number(w.temp) || 25;
    const code = Number(w.code) || 0;
    const aqi = Number(a?.naqi?.value) || 0;
    const isDay = Boolean(w.isDay);

    // 1. Storm / Rain (Slate Basalt + Muted Amber / Graphite — zero cyan)
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 99)) {
      const isStorm = code >= 95;
      return {
        label: isStorm ? 'THUNDERSTORM' : (temp < 22 ? 'RAINY & COOL' : 'RAIN OUTSIDE'),
        palette: {
          '--bg-base': '#101213', '--bg-vignette-center': '#16191B', '--bg-vignette-edge': '#0A0B0C',
          '--flap-top-a': '#1D2022', '--flap-top-b': '#181A1C', '--flap-bot-a': '#16181A', '--flap-bot-b': '#111314',
          '--surface-card': '#17191B', '--surface-elevated': '#212427',
          '--hairline': 'rgba(242, 240, 229, 0.08)', '--hairline-strong': 'rgba(242, 240, 229, 0.16)',
          '--ink-primary': '#ECEAE2', '--ink-secondary': '#8E9296',
          '--tod-accent': isStorm ? '#D0923E' : '#8FA4B8', '--tod-accent-rgb': isStorm ? '208, 146, 62' : '143, 164, 184',
          '--tod-glow': 'transparent'
        }
      };
    }

    // 2. Heavy Haze / Fog / High Pollution (AQI >= 200 warm ochre mineral haze)
    if (code === 45 || code === 48 || aqi >= 200) {
      return {
        label: aqi >= 200 ? `HAZY · AQI ${aqi}` : 'FOGGY MIST',
        palette: {
          '--bg-base': '#15120F', '--bg-vignette-center': '#1D1813', '--bg-vignette-edge': '#0E0C09',
          '--flap-top-a': '#25201A', '--flap-top-b': '#1E1A15', '--flap-bot-a': '#1C1813', '--flap-bot-b': '#16130F',
          '--surface-card': '#1D1914', '--surface-elevated': '#28221B',
          '--hairline': 'rgba(242, 224, 196, 0.09)', '--hairline-strong': 'rgba(242, 224, 196, 0.18)',
          '--ink-primary': '#EFE4D2', '--ink-secondary': '#AB9C87',
          '--tod-accent': '#D0923E', '--tod-accent-rgb': '208, 146, 62',
          '--tod-glow': 'transparent'
        }
      };
    }

    // 3. Nighttime (Matte Basalt / Deep Espresso Ember)
    if (!isDay) {
      if (clouds >= 65) {
        return {
          label: `CLOUDY NIGHT · ${Math.round(clouds)}%`,
          palette: {
            '--bg-base': '#0F1011', '--bg-vignette-center': '#151618', '--bg-vignette-edge': '#090A0B',
            '--flap-top-a': '#1B1C1E', '--flap-top-b': '#161719', '--flap-bot-a': '#141517', '--flap-bot-b': '#101112',
            '--surface-card': '#151618', '--surface-elevated': '#1F2023',
            '--hairline': 'rgba(242, 240, 229, 0.08)', '--hairline-strong': 'rgba(242, 240, 229, 0.16)',
            '--ink-primary': '#E4E2DC', '--ink-secondary': '#878580',
            '--tod-accent': '#8FA4B8', '--tod-accent-rgb': '143, 164, 184',
            '--tod-glow': 'transparent'
          }
        };
      }
      return {
        label: temp < 18 ? 'CRISP CLEAR NIGHT' : 'CLEAR NIGHT',
        palette: {
          '--bg-base': '#070504', '--bg-vignette-center': '#0C0907', '--bg-vignette-edge': '#040302',
          '--flap-top-a': '#15100E', '--flap-top-b': '#110D0B', '--flap-bot-a': '#100C0A', '--flap-bot-b': '#0C0908',
          '--surface-card': '#100C0A', '--surface-elevated': '#18120F',
          '--hairline': 'rgba(200, 140, 90, 0.09)', '--hairline-strong': 'rgba(200, 140, 90, 0.18)',
          '--ink-primary': '#C88C5A', '--ink-secondary': '#8C6444',
          '--tod-accent': '#C24338', '--tod-accent-rgb': '194, 67, 56',
          '--tod-glow': 'transparent'
        }
      };
    }

    // 4. Golden Hour (Warm Kelvin Terracotta — zero violet)
    if (tod === 'dawn' || tod === 'evening') {
      return {
        label: tod === 'dawn' ? 'SUNRISE GOLDEN HOUR' : 'SUNSET GOLDEN HOUR',
        palette: {
          '--bg-base': '#15110E', '--bg-vignette-center': '#1D1712', '--bg-vignette-edge': '#0E0B09',
          '--flap-top-a': '#261F1A', '--flap-top-b': '#1F1A15', '--flap-bot-a': '#1E1914', '--flap-bot-b': '#171310',
          '--surface-card': '#1D1814', '--surface-elevated': '#28211B',
          '--hairline': 'rgba(242, 224, 196, 0.09)', '--hairline-strong': 'rgba(242, 224, 196, 0.18)',
          '--ink-primary': '#EFE4D2', '--ink-secondary': '#A6957E',
          '--tod-accent': tod === 'dawn' ? '#D16A47' : '#D0923E', '--tod-accent-rgb': tod === 'dawn' ? '209, 106, 71' : '208, 146, 62',
          '--tod-glow': 'transparent'
        }
      };
    }

    // 5. Overcast Daytime (Cooler ash shift, softer indirect contrast)
    if (clouds >= 72 || (rad > 0 && rad < 140)) {
      return {
        label: `OVERCAST · ${Math.round(clouds)}% CLOUDS`,
        palette: {
          '--bg-base': '#121314', '--bg-vignette-center': '#191A1C', '--bg-vignette-edge': '#0C0D0E',
          '--flap-top-a': '#202123', '--flap-top-b': '#1A1B1D', '--flap-bot-a': '#18191B', '--flap-bot-b': '#131416',
          '--surface-card': '#191A1C', '--surface-elevated': '#232427',
          '--hairline': 'rgba(242, 240, 229, 0.08)', '--hairline-strong': 'rgba(242, 240, 229, 0.16)',
          '--ink-primary': '#ECEAE2', '--ink-secondary': '#878580',
          '--tod-accent': '#8F9B96', '--tod-accent-rgb': '143, 155, 150',
          '--tod-glow': 'transparent'
        }
      };
    }

    // 6. Blazing Sun / Hot Midday (Warm amber matte charcoal)
    if (rad >= 600 || temp >= 34) {
      return {
        label: rad >= 100 ? `BLAZING SUN · ${Math.round(rad)} W/m²` : 'HOT & SUNNY',
        palette: {
          '--bg-base': '#16120E', '--bg-vignette-center': '#1F1913', '--bg-vignette-edge': '#0E0B08',
          '--flap-top-a': '#272018', '--flap-top-b': '#201A13', '--flap-bot-a': '#1E1812', '--flap-bot-b': '#18130E',
          '--surface-card': '#1E1812', '--surface-elevated': '#292119',
          '--hairline': 'rgba(242, 224, 196, 0.09)', '--hairline-strong': 'rgba(242, 224, 196, 0.18)',
          '--ink-primary': '#F2ECDF', '--ink-secondary': '#A99B88',
          '--tod-accent': '#D0923E', '--tod-accent-rgb': '208, 146, 62',
          '--tod-glow': 'transparent'
        }
      };
    }

    // 7. Cool Crisp Sunny Day (< 20°C — Mineral Sage on Matte Graphite)
    if (temp < 20) {
      return {
        label: rad >= 100 ? `CRISP SUN · ${Math.round(rad)} W/m²` : 'COOL & CLEAR',
        palette: {
          '--bg-base': '#121312', '--bg-vignette-center': '#181A18', '--bg-vignette-edge': '#0B0C0B',
          '--flap-top-a': '#212320', '--flap-top-b': '#1B1C1A', '--flap-bot-a': '#191B18', '--flap-bot-b': '#141513',
          '--surface-card': '#1A1C1A', '--surface-elevated': '#242724',
          '--hairline': 'rgba(242, 240, 229, 0.09)', '--hairline-strong': 'rgba(242, 240, 229, 0.18)',
          '--ink-primary': '#ECEAE2', '--ink-secondary': '#8C918A',
          '--tod-accent': '#6B9E78', '--tod-accent-rgb': '107, 158, 120',
          '--tod-glow': 'transparent'
        }
      };
    }

    // 8. Pleasant Bright Sunlit Day (Braun Matte Graphite + Brushed Brass)
    return {
      label: rad >= 100 ? `BRIGHT SUN · ${Math.round(rad)} W/m²` : 'SUNNY & MILD',
      palette: {
        '--bg-base': '#141413', '--bg-vignette-center': '#1B1B19', '--bg-vignette-edge': '#0E0E0D',
        '--flap-top-a': '#242321', '--flap-top-b': '#1E1D1B', '--flap-bot-a': '#1C1B19', '--flap-bot-b': '#161514',
        '--surface-card': '#1C1B19', '--surface-elevated': '#282725',
        '--hairline': 'rgba(242, 240, 229, 0.09)', '--hairline-strong': 'rgba(242, 240, 229, 0.18)',
        '--ink-primary': '#ECEAE2', '--ink-secondary': '#878580',
        '--tod-accent': '#C6974F', '--tod-accent-rgb': '198, 151, 79',
        '--tod-glow': 'transparent'
      }
    };
  }

  let ambientLux = null;

  function hexToRgb(hex) {
    const h = String(hex || '').replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function srgbToLinear(c) {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }
  function linearToSrgb(v) {
    const clamped = Math.max(0, Math.min(1, v));
    const s = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
    return Math.max(0, Math.min(255, Math.round(s * 255)));
  }
  function rgbToOklab(rgb) {
    const r = srgbToLinear(rgb[0]), g = srgbToLinear(rgb[1]), b = srgbToLinear(rgb[2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    ];
  }
  function oklabToRgb(L, a, b) {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    const s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
    return [
      linearToSrgb(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)
    ];
  }
  // Chrome 80-safe perceptual Oklab interpolation between Kelvin keyframes
  function lerpHex(a, b, t) {
    if (t <= 0) return a;
    if (t >= 1) return b;
    const c1 = rgbToOklab(hexToRgb(a));
    const c2 = rgbToOklab(hexToRgb(b));
    const out = oklabToRgb(
      c1[0] + (c2[0] - c1[0]) * t,
      c1[1] + (c2[1] - c1[1]) * t,
      c1[2] + (c2[2] - c1[2]) * t
    );
    return '#' + out.map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  function computeAstroState(now, w) {
    const t = now.getTime();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime();
    const defaultRise = dayStart + 6 * 3600000;
    const defaultSet = dayStart + 18.25 * 3600000;
    const sunriseMs = (w && w.sunriseMs) ? w.sunriseMs : defaultRise;
    const sunsetMs = (w && w.sunsetMs) ? w.sunsetMs : defaultSet;
    const dayLen = Math.max(3600000, sunsetMs - sunriseMs);
    let solarElev = 0;
    let sunX = 50;
    let sunY = 50;
    if ((!w || !w.sunriseMs) && typeof LocationEngine !== 'undefined' && LocationEngine.computeSolarState) {
      const jSolar = LocationEngine.computeSolarState(now);
      solarElev = jSolar.solarElevNorm;
      const dayFrac = Math.max(0, Math.min(1, ((now.getHours() + now.getMinutes() / 60) - 6) / 12.25));
      sunX = Math.round(12 + dayFrac * 76);
      sunY = solarElev >= 0 ? Math.round(78 - solarElev * 68) : 82;
    } else if (t >= sunriseMs && t <= sunsetMs) {
      const dayFrac = (t - sunriseMs) / dayLen;
      solarElev = Math.sin(dayFrac * Math.PI);
      sunX = Math.round(12 + dayFrac * 76);
      sunY = Math.round(78 - solarElev * 68);
    } else {
      const nightHalf = t < sunriseMs ? ((sunriseMs - t) / (6 * 3600000)) : ((t - sunsetMs) / (6 * 3600000));
      solarElev = -Math.min(1, Math.max(0.05, nightHalf));
      sunX = t < sunriseMs ? 16 : 84;
      sunY = 82;
    }
    const SYNODIC_MS = 29.53058867 * 86400000;
    const NEW_MOON_EPOCH = Date.UTC(2000, 0, 6, 18, 14, 0);
    const moonPhase = (((t - NEW_MOON_EPOCH) % SYNODIC_MS) + SYNODIC_MS) % SYNODIC_MS / SYNODIC_MS;
    const moonIllum = (1 - Math.cos(moonPhase * Math.PI * 2)) / 2;
    return { solarElev, sunX, sunY, sunriseMs, sunsetMs, moonPhase, moonIllum };
  }

  // Five Blackbody Kelvin keyframes: Deep Night (1800K) -> Nightfall (2600K) -> Dawn (2700K) -> Morning (4800K) -> Afternoon (4000K)
  const SOLAR_KEYS = [
    { e: -0.9, bg: '#070504', vig: '#0C0907', edge: '#040302', top: '#15100E', bot: '#0C0908', card: '#100C0A', elev: '#18120F', ink: '#C88C5A', sec: '#8C6444', acc: '#C24338' },
    { e: -0.25, bg: '#14100D', vig: '#1C1612', edge: '#0D0A08', top: '#251F1A', bot: '#16120F', card: '#1D1814', elev: '#29221C', ink: '#EFE2CC', sec: '#A6957E', acc: '#D0923E' },
    { e: 0.04, bg: '#151311', vig: '#1D1916', edge: '#0E0C0B', top: '#25211E', bot: '#171512', card: '#1F1C19', elev: '#2B2723', ink: '#EFE9DF', sec: '#9C948A', acc: '#D16A47' },
    { e: 0.42, bg: '#121211', vig: '#181816', edge: '#0C0C0B', top: '#22211F', bot: '#141312', card: '#1B1A18', elev: '#262523', ink: '#ECEAE2', sec: '#878580', acc: '#DA5928' },
    { e: 0.88, bg: '#141413', vig: '#1B1B19', edge: '#0E0E0D', top: '#242321', bot: '#161514', card: '#1C1B19', elev: '#282725', ink: '#ECEAE2', sec: '#878580', acc: '#C6974F' }
  ];

  function interpolateSolarPalette(elev, st) {
    let lo = SOLAR_KEYS[0], hi = SOLAR_KEYS[SOLAR_KEYS.length - 1];
    for (let i = 0; i < SOLAR_KEYS.length - 1; i++) {
      if (elev >= SOLAR_KEYS[i].e && elev <= SOLAR_KEYS[i + 1].e) {
        lo = SOLAR_KEYS[i]; hi = SOLAR_KEYS[i + 1]; break;
      }
    }
    if (elev <= SOLAR_KEYS[0].e) { lo = hi = SOLAR_KEYS[0]; }
    if (elev >= SOLAR_KEYS[SOLAR_KEYS.length - 1].e) { lo = hi = SOLAR_KEYS[SOLAR_KEYS.length - 1]; }
    const span = Math.max(0.001, hi.e - lo.e);
    const t = lo === hi ? 0 : Math.max(0, Math.min(1, (elev - lo.e) / span));
    const bg = lerpHex(lo.bg, hi.bg, t);
    const vig = lerpHex(lo.vig, hi.vig, t);
    const edge = lerpHex(lo.edge, hi.edge, t);
    const topA = lerpHex(lo.top, hi.top, t);
    const botB = lerpHex(lo.bot, hi.bot, t);
    const card = lerpHex(lo.card, hi.card, t);
    const elevC = lerpHex(lo.elev, hi.elev, t);
    const ink = lerpHex(lo.ink, hi.ink, t);
    const sec = lerpHex(lo.sec, hi.sec, t);
    let acc = lerpHex(lo.acc, hi.acc, t);
    if (st?.pomodoro?.active && st.pomodoro.phase === 'focus') {
      acc = lerpHex(acc, '#D0923E', 0.45);
    }
    const rgb = hexToRgb(acc);
    const lineRgb = elev >= 0 ? '242, 240, 229' : '220, 178, 136';
    return {
      '--bg-base': bg, '--bg-vignette-center': vig, '--bg-vignette-edge': edge,
      '--flap-top-a': topA, '--flap-top-b': lerpHex(topA, botB, 0.35),
      '--flap-bot-a': lerpHex(topA, botB, 0.65), '--flap-bot-b': botB,
      '--surface-card': card, '--surface-elevated': elevC,
      '--hairline': `rgba(${lineRgb}, 0.09)`,
      '--hairline-strong': `rgba(${lineRgb}, 0.18)`,
      '--ink-primary': ink, '--ink-secondary': sec,
      '--tod-accent': acc, '--tod-accent-rgb': `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`,
      '--tod-glow': 'transparent'
    };
  }

  function setAmbientLux(lux) {
    const val = Number(lux);
    if (!Number.isFinite(val)) return;
    ambientLux = Math.max(0, val);
    const dimEl = $('screen-dim-overlay');
    if (dimEl && ApolloStore.get().mode === 'AMBIENT_IDLE') {
      if (ambientLux < 8) dimEl.style.opacity = '0.32';
      else if (ambientLux < 25) dimEl.style.opacity = '0.14';
      else if (typeof syncScreenDimmer === 'function') syncScreenDimmer();
      else dimEl.style.opacity = '0';
    }
  }

  const VALID_PACKS = ['braun', 'flexoki-dark', 'leica', 'espresso', 'daylight-paper', 'amoled'];
  let lastThemeKey = '';

  function apply(force = false) {
    const st = ApolloStore.get();
    const nowDt = new Date();
    const nowMs = nowDt.getTime();
    const minuteBucket = Math.floor(nowMs / 60000);
    const override = st.config.todOverride || 'auto';
    const pack = VALID_PACKS.includes(st.config.themePack) ? st.config.themePack : 'daylight-paper';
    const autoPaper = Boolean(st.config.daylightPaperAuto);
    const code = Number(st.weather?.code || 0);
    const aqiBucket = Math.floor(Number(st.air?.naqi?.value || 0) / 50);
    const pomoFocus = Boolean(st?.pomodoro?.active && st.pomodoro.phase === 'focus');
    const nextKey = `${minuteBucket}:${override}:${pack}:${autoPaper ? 1 : 0}:${code}:${aqiBucket}:${pomoFocus}:${st.weather ? 1 : 0}`;
    if (!force && nextKey === lastThemeKey) return;
    lastThemeKey = nextKey;

    const astro = computeAstroState(nowDt, st.weather);
    st.astro = astro;
    document.documentElement.style.setProperty('--sun-x', astro.sunX + '%');
    document.documentElement.style.setProperty('--sun-y', astro.sunY + '%');

    const nextTod = override === 'auto' ? computeAutoTod(st.weather) : override;
    st.tod = nextTod;
    document.body.setAttribute('data-tod', nextTod);

    // Optional sunrise+30m .. sunset-30m Automatic Daylight Paper window
    let effectivePack = pack;
    if (pack === 'braun' && autoPaper) {
      const isDaylightWindow = nowMs >= (astro.sunriseMs + 30 * 60000) && nowMs <= (astro.sunsetMs - 30 * 60000);
      if (isDaylightWindow) effectivePack = 'daylight-paper';
    }
    if (effectivePack !== 'braun') {
      document.body.setAttribute('data-theme', effectivePack);
    } else {
      document.body.removeAttribute('data-theme');
    }

    if (effectivePack === 'braun' && override === 'auto') {
      const atmos = st.weather ? resolveAtmosphere(st.weather, st.air, nextTod) : null;
      const isStormOrHaze = (code >= 51 && code <= 67) || (code >= 80 && code <= 99) || code === 45 || code === 48 || Number(st.air?.naqi?.value || 0) >= 200 || (Number(st.weather?.cloudCover || 0) >= 72 && st.weather?.isDay);
      const palette = (isStormOrHaze && atmos?.palette) ? atmos.palette : interpolateSolarPalette(astro.solarElev, st);
      st.atmosphereLabel = atmos ? atmos.label : nextTod.toUpperCase();
      for (const [k, v] of Object.entries(palette)) {
        document.body.style.setProperty(k, v);
      }
    } else {
      st.atmosphereLabel = effectivePack !== 'braun' ? effectivePack.toUpperCase() : override.toUpperCase();
      clearDynamicVars();
    }
    const nightComfort = (nowDt.getHours() * 60 + nowDt.getMinutes()) >= (22 * 60 + 30) || nowDt.getHours() < 7;
    document.body.setAttribute('data-night-comfort', nightComfort ? 'true' : 'false');
    if (typeof CustomLayoutEngine !== 'undefined') CustomLayoutEngine.applyAccent(document.body);
    try {
      if (window.ApolloNative && typeof window.ApolloNative.setSystemBarColor === 'function') {
        const cs = getComputedStyle(document.body);
        window.ApolloNative.setSystemBarColor(
          cs.getPropertyValue('--bg-base').trim() || '#141413',
          cs.getPropertyValue('--accent').trim() || '#DA5928'
        );
      }
    } catch (_) {}
    ApolloStore.emit('tod');
  }

  function setOverride(val) {
    const st = ApolloStore.get();
    const prevNight = st.tod === 'night' || st.config.todOverride === 'night';
    st.config.todOverride = val;
    lsSet(LS.TOD_OVERRIDE, val);
    apply(true);
    const nowNight = st.tod === 'night' || val === 'night';
    if (typeof VoiceEngine !== 'undefined' && VoiceEngine.syncNightAudioLevel && prevNight !== nowNight) {
      VoiceEngine.syncNightAudioLevel(nowNight);
    }
  }

  function setThemePack(pack) {
    const p = VALID_PACKS.includes(pack) ? pack : 'braun';
    const st = ApolloStore.get();
    st.config.themePack = p;
    try { localStorage.setItem(LS.THEME_PACK, p); } catch (_) {}
    apply(true);
    if (typeof LivingSkyRenderer !== 'undefined' && LivingSkyRenderer.renderOnce) LivingSkyRenderer.renderOnce();
    return p;
  }

  function setDaylightPaperAuto(flag) {
    const val = Boolean(flag);
    ApolloStore.get().config.daylightPaperAuto = val;
    try { localStorage.setItem(LS.DAYLIGHT_PAPER_AUTO, val ? '1' : '0'); } catch (_) {}
    apply(true);
    return val;
  }

  return {
    apply,
    setOverride,
    setThemePack,
    getThemePack: () => ApolloStore.get().config.themePack || 'daylight-paper',
    setDaylightPaperAuto,
    getDaylightPaperAuto: () => Boolean(ApolloStore.get().config.daylightPaperAuto),
    resolveAtmosphere,
    setAmbientLux,
    getAstroState: () => ApolloStore.get().astro || computeAstroState(new Date(), ApolloStore.get().weather)
  };
})();


const LivingSkyRenderer = (() => {
  let canvas = null;
  let ctx = null;
  let rafId = null;
  let lastDrawAt = 0;
  let slowFrames = 0;
  let ecoFallback = false;
  // 18 hairline outer-margin rain ticks max (horizon rendered crisp in SolarHorizonSVG)
  const DROPS = Array.from({ length: 18 }, (_, i) => ({
    side: i % 2 === 0 ? 'L' : 'R',
    xFrac: ((i * 37) % 100) / 100,
    y: (i * 29) % 200
  }));

  function renderFrame() {
    const st = ApolloStore.get();
    const W = canvas.width;
    const H = canvas.height;
    const sky = (st.skyOverride && st.skyOverride !== 'live') ? st.skyOverride : '';
    const w = st.weather || {};
    const aqi = Number(st.air?.naqi?.value || 0);
    const code = Number(w.code || 0);
    const isRain = sky === 'rain' || (code >= 51 && code <= 67) || (code >= 80 && code <= 99);
    const isHaze = sky === 'haze' || code === 45 || code === 48 || aqi >= 200;
    const windSpd = Math.max(2, Number(w.wind || 8));
    const windDirRad = ((Number(w.windDir || 270) % 360) * Math.PI) / 180;
    const windVx = (Math.sin(windDirRad) || 0.7) * Math.min(1.6, windSpd / 20);
    const isPaper = document.body.getAttribute('data-theme') === 'daylight-paper';

    ctx.clearRect(0, 0, W, H);
    SolarHorizonSVG.render();

    if (isHaze) {
      ctx.fillStyle = 'rgba(208, 146, 62, 0.06)';
      ctx.fillRect(0, H - 18, W, 1);
    }

    // Restrained outer-margin hairline rain ticks (1px wide, 14px long, 6% opacity, never over clock digits)
    if (isRain) {
      const marginW = Math.round(W * 0.18);
      const tilt = Math.max(-2.5, Math.min(2.5, windVx * 1.2));
      ctx.strokeStyle = isPaper ? 'rgba(16, 15, 15, 0.08)' : 'rgba(236, 234, 226, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const d of DROPS) {
        d.y = (d.y + 6.5) % H;
        const baseX = d.side === 'L' ? Math.round(d.xFrac * marginW) : Math.round(W - marginW + d.xFrac * marginW);
        ctx.moveTo(baseX, d.y);
        ctx.lineTo(baseX - tilt * 2.2, d.y + 14);
      }
      ctx.stroke();
    }
  }

  function isBusyUi() {
    const st = ApolloStore.get();
    return document.hidden
      || Boolean(st.activeCard)
      || st.mode === 'BLACKOUT_SLEEP'
      || st.mode === 'DEEP_SLEEP'
      || st.mode === 'LISTENING' || st.mode === 'THINKING' || st.mode === 'SPEAKING' || st.mode === 'FOLLOW_UP'
      || st.mode === 'MUSIC_MODE'
      || BatteryStrip.isLowUnplugged();
  }

  function loop(ts) {
    if (ecoFallback || isBusyUi()) { rafId = null; return; }
    const st = ApolloStore.get();
    const sky = (st.skyOverride && st.skyOverride !== 'live') ? st.skyOverride : '';
    const code = Number(st.weather?.code || 0);
    const isRain = sky === 'rain' || (code >= 51 && code <= 67) || (code >= 80 && code <= 99);
    const targetMs = isRain ? 50 : (st.mode === 'BEDSIDE_SLEEP' ? 2000 : 1200);
    if (ts - lastDrawAt >= targetMs) {
      lastDrawAt = ts;
      const t0 = performance.now();
      renderFrame();
      const dt = performance.now() - t0;
      if (dt > 35) {
        slowFrames++;
        if (slowFrames >= 3) {
          ecoFallback = true;
          rafId = null;
          return;
        }
      } else {
        slowFrames = 0;
      }
    }
    rafId = requestAnimationFrame(loop);
  }

  function ensureLoop() {
    if (ecoFallback || rafId || !canvas || !ctx || isBusyUi()) return;
    rafId = requestAnimationFrame(loop);
  }

  function init() {
    canvas = $('living-sky-canvas');
    if (!canvas || !canvas.getContext) return;
    ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;
    renderFrame();
    ensureLoop();
    ApolloStore.subscribe((_, topic) => {
      if (topic === 'mode' || topic === 'weather' || topic === 'tod') {
        renderFrame();
        ensureLoop();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) ensureLoop();
    });
  }

  return { init, renderOnce: () => { if (canvas && ctx) renderFrame(); } };
})();

