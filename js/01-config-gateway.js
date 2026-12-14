// Apollo v4.0 — 01: ConfigLoader, Gateway, Connectivity, Hardware Bridges & BootGuard
'use strict';

const APOLLO_BUILD = Object.freeze({
  version: 'v4.0.0',
  codename: 'Modular Stream & Barge-In',
  builtAt: '2026-12-14',
  label: 'Apollo v4.0.0 (Modular Stream & Barge-In)'
});
window.APOLLO_BUILD = APOLLO_BUILD;

/* =========================================================================
   MODULE 1: ZERO-TYPING CONFIG LOADER (URL HASH + CLIPBOARD + LOCALSTORAGE)
   Supports: apollo.html#key=AIza...&groq=gsk_...&voice=voice_...&city=Ahmedabad&lat=23.0225&lon=72.5714
   ========================================================================= */
const $ = (id) => document.getElementById(id);
const escHTML = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function isValidBridgeUrl(raw) {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:') return true;
    if (u.protocol === 'http:') {
      const h = u.hostname.toLowerCase();
      return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.local') || h.endsWith('.ts.net') ||
        /^192\.168\.\d+\.\d+$/.test(h) || /^10\.\d+\.\d+\.\d+$/.test(h) || /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(h);
    }
    return false;
  } catch (_) { return false; }
}

async function fetchWithTimeout(url, opts = {}, timeoutMs = 8000, externalSignal = null) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false && !/^(http:\/\/(127\.0\.0\.1|localhost|192\.168\.|10\.|172\.))/.test(url)) {
    throw new Error('offline');
  }
  const ctrl = new AbortController();
  const externalSig = externalSignal || opts.signal;
  const onExternalAbort = () => ctrl.abort();
  if (externalSig) {
    if (externalSig.aborted) { ctrl.abort(); throw new DOMException('Aborted', 'AbortError'); }
    externalSig.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
    if (externalSig) externalSig.removeEventListener('abort', onExternalAbort);
  }
}

const LS = {
  GEMINI_KEY: 'apollo_gemini_key',
  GROQ_KEY: 'apollo_groq_key',
  OPENROUTER_KEY: 'apollo_openrouter_key',
  NIM_KEY: 'apollo_nim_key',
  CF_ACCOUNT: 'apollo_cf_account',
  CF_TOKEN: 'apollo_cf_token',
  ZAI_KEY: 'apollo_zai_key',
  COHERE_KEY: 'apollo_cohere_key',
  TAVILY_KEY: 'apollo_tavily_key',
  EXA_KEY: 'apollo_exa_key',
  FIRECRAWL_KEY: 'apollo_firecrawl_key',
  GATEWAY_URL: 'apollo_gateway_url',
  GATEWAY_TOKEN: 'apollo_gateway_token',
  OLLAMA_URL: 'apollo_ollama_url',
  CALENDAR_URL: 'apollo_calendar_url',
  CALENDAR_SECRET: 'apollo_calendar_secret',
  CALENDAR_CACHE: 'apollo_calendar_cache_v1',
  LOCAL_CALENDAR_EVENTS: 'apollo_local_calendar_events_v1',
  VOICE_ID: 'apollo_voice_id',
  VOICE_PRESET: 'apollo_voice_preset',
  CITY: 'apollo_city',
  LAT: 'apollo_lat',
  LON: 'apollo_lon',
  TOD_OVERRIDE: 'apollo_tod_override',
  TASKS: 'apollo_tasks_v2',
  TASKS_V2: 'apollo_tasks_v3',
  SYNC_OUTBOX: 'apollo_sync_outbox_v1',
  OFFLINE_QUEUE: 'apollo_offline_queue_v1',
  COG_GRAPH: 'apollo_cog_graph_v1',
  LOCATION_CACHE: 'apollo_location_cache_v1',
  VAULT_META: 'apollo_vault_meta_v1',
  REMINDERS: 'apollo_reminders_v2',
  ALARMS: 'apollo_alarms_v1',
  TTS_ROUTE: 'apollo_tts_route_v1',
  WAKE_CACHE: 'apollo_wake_cache_v1',
  DEEP_SLEEP: 'apollo_deep_sleep',
  SLEEP_MODE_TIER: 'apollo_sleep_tier_v1',
  MORNING_INBOX: 'apollo_morning_inbox_v1',
  ALARM_TONE: 'apollo_alarm_tone_v1',
  OVERNIGHT_MAINT: 'apollo_overnight_maint_v1',
  FK_BRIDGE: 'apollo_fk_bridge',
  FK_PORT: 'apollo_fk_port',
  FK_KEY: 'apollo_fk_key',
  BRIDGE_URL: 'apollo_bridge_url',
  BRIDGE_TOKEN: 'apollo_bridge_token',
  BRAIN_MODE: 'apollo_brain_mode',
  MASTER_MEMORY: 'apollo_master_memory_v1',
  MACRO_WEBHOOK: 'apollo_macro_webhook',
  MILESTONES: 'apollo_milestones_v1',
  SCRATCHPAD: 'apollo_scratchpad_v1',
  STUDY_STATS: 'apollo_study_stats_v1',
  PRIVACY_MODE: 'apollo_privacy_mode',
  APOLLO_SKILLS: 'apollo_skills_v1',
  APOLLO_WORKFLOWS: 'apollo_workflows_v1',
  WORKFLOW_ACTIVE: 'apollo_workflow_active_v1',
  APOLLO_SESSIONS: 'apollo_sessions_v1',
  AUTO_LEARN: 'apollo_auto_learn_v1',
  CLOCK_STYLE: 'apollo_clock_style_v1',
  CLOCK_SIZE: 'apollo_clock_size_v1',
  CLOCK_FORMAT: 'apollo_clock_format_v1',
  CLOCK_DIMMER: 'apollo_clock_dimmer_v1',
  CLOCK_FLAPS: 'apollo_clock_flaps_v1',
  POLAR_COLOR: 'apollo_polar_color_v1',
  DIGITAL7_COLOR: 'apollo_digital7_color_v1',
  THEME_PACK: 'apollo_theme_pack_v1',
  DAYLIGHT_PAPER_AUTO: 'apollo_daylight_paper_auto_v1',
  THINKING_STYLE: 'apollo_thinking_style_v1',
  CUSTOM_LAYOUT: 'apollo_custom_layout_v1',
  CUSTOM_PRESETS: 'apollo_custom_presets_v1'
};


const ConfigLoader = {
  lastError: '',
  bootedViaLink: false,
  bootedAt: Date.now(),

  normalizeGatewayUrl(raw) {
    let u = String(raw || '').trim().replace(/\/+$/, '');
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u;
  },

  consumeHash(cfg, onSuccess = null) {
    if (!location.hash || location.hash.length <= 1) return false;
    let changed = false;
    try {
      changed = this.applyParamString(location.hash.slice(1), cfg);
      this.lastError = '';
    } catch (err) {
      this.lastError = (err && err.message) ? err.message : String(err);
      try { if (typeof showToast === 'function') showToast(`Config hash error: ${this.lastError.slice(0, 60)}`); } catch (_) {}
    } finally {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    }
    if (changed) {
      if (cfg.gatewayUrl && typeof CloudGateway !== 'undefined' && typeof CloudGateway.ping === 'function') {
        CloudGateway.ping(true);
      }
      if (typeof onSuccess === 'function') onSuccess();
    }
    return changed;
  },

  load() {
    this.lastError = '';
    this.bootedAt = Date.now();
    this.bootedViaLink = Boolean(location.hash && location.hash.length > 1);
    const storedGwRaw = (localStorage.getItem(LS.GATEWAY_URL) || '').trim();
    const storedGwNorm = this.normalizeGatewayUrl(storedGwRaw);
    if (storedGwNorm && storedGwNorm !== storedGwRaw && isValidBridgeUrl(storedGwNorm)) {
      try { localStorage.setItem(LS.GATEWAY_URL, storedGwNorm); } catch (_) {}
    }
    const cfg = {
      geminiKey: (localStorage.getItem(LS.GEMINI_KEY) || '').trim(),
      groqKey: (localStorage.getItem(LS.GROQ_KEY) || '').trim(),
      openrouterKey: (localStorage.getItem(LS.OPENROUTER_KEY) || '').trim(),
      nimKey: (localStorage.getItem(LS.NIM_KEY) || '').trim(),
      cfAccount: (localStorage.getItem(LS.CF_ACCOUNT) || '').trim(),
      cfToken: (localStorage.getItem(LS.CF_TOKEN) || '').trim(),
      zaiKey: (localStorage.getItem(LS.ZAI_KEY) || '').trim(),
      cohereKey: (localStorage.getItem(LS.COHERE_KEY) || '').trim(),
      tavilyKey: (localStorage.getItem(LS.TAVILY_KEY) || '').trim(),
      exaKey: (localStorage.getItem(LS.EXA_KEY) || '').trim(),
      firecrawlKey: (localStorage.getItem(LS.FIRECRAWL_KEY) || '').trim(),
      gatewayUrl: isValidBridgeUrl(storedGwNorm) ? storedGwNorm : '',
      gatewayToken: (localStorage.getItem(LS.GATEWAY_TOKEN) || '').trim(),
      ollamaUrl: (localStorage.getItem(LS.OLLAMA_URL) || '').trim().replace(/\/+$/, ''),
      calendarUrl: (localStorage.getItem(LS.CALENDAR_URL) || '').trim(),
      calendarSecret: (localStorage.getItem(LS.CALENDAR_SECRET) || '').trim(),
      voiceId: (localStorage.getItem(LS.VOICE_ID) || '').trim(),
      voicePreset: localStorage.getItem(LS.VOICE_PRESET) || 'Zubenelgenubi',
      city: localStorage.getItem(LS.CITY) || 'Ahmedabad',
      lat: parseFloat(localStorage.getItem(LS.LAT)) || 23.0225,
      lon: parseFloat(localStorage.getItem(LS.LON)) || 72.5714,
      todOverride: localStorage.getItem(LS.TOD_OVERRIDE) || 'auto',
      fkBridge: localStorage.getItem(LS.FK_BRIDGE) !== '0',
      fkPort: parseInt(localStorage.getItem(LS.FK_PORT), 10) || 8080,
      fkKey: (localStorage.getItem(LS.FK_KEY) || '').trim(),
      bridgeUrl: (localStorage.getItem(LS.BRIDGE_URL) || '').trim().replace(/\/+$/, ''),
      bridgeToken: (localStorage.getItem(LS.BRIDGE_TOKEN) || '').trim(),
      brainMode: localStorage.getItem(LS.BRAIN_MODE) || 'auto', // 'auto' (Cloud -> Ollama backup) | 'ollama' (Ollama -> Cloud)
      themePack: localStorage.getItem(LS.THEME_PACK) || 'braun',
      daylightPaperAuto: localStorage.getItem(LS.DAYLIGHT_PAPER_AUTO) === '1',
      thinkingStyle: localStorage.getItem(LS.THINKING_STYLE) || 'scramble'
    };
    this.consumeHash(cfg, () => setTimeout(() => showToast('Configuration saved & URL scrubbed'), 400));
    try {
      if (window.ApolloNative && typeof window.ApolloNative.getBootstrapConfig === 'function') {
        const natCfg = String(window.ApolloNative.getBootstrapConfig() || '').trim();
        if (natCfg) this.applyParamString(natCfg, cfg);
      }
    } catch (err) {
      this.lastError = (err && err.message) ? err.message : String(err);
    }
    return cfg;
  },

  applyParamString(raw, cfg) {
    let str = (raw || '').trim();
    if (!str) return false;
    // Accept full URL with #, raw #key=..., query string, or raw Gemini API key starting with AIza/AQ.
    if (str.includes('#')) str = str.split('#').pop();
    else if (str.includes('?')) str = str.split('?').pop();
    str = str.replace(/^[/?]+/, '');
    if (!str.includes('=') && /%3D/i.test(str)) {
      try { str = decodeURIComponent(str); } catch (_) {}
    }

    let changed = false;
    if (!str.includes('=') && (/^AIza[0-9A-Za-z_-]{20,}$/.test(str) || /^AQ\.[0-9A-Za-z._-]{15,}$/.test(str))) {
      cfg.geminiKey = str;
      localStorage.setItem(LS.GEMINI_KEY, str);
      return true;
    }
    if (!str.includes('=') && /^gsk_[0-9A-Za-z_-]{15,}$/.test(str)) {
      cfg.groqKey = str;
      localStorage.setItem(LS.GROQ_KEY, str);
      return true;
    }
    if (!str.includes('=') && /^sk-or-v1-[0-9A-Za-z_-]{20,}$/.test(str)) {
      cfg.openrouterKey = str;
      localStorage.setItem(LS.OPENROUTER_KEY, str);
      return true;
    }
    if (!str.includes('=') && /^nvapi-[0-9A-Za-z_-]{20,}$/.test(str)) {
      cfg.nimKey = str;
      localStorage.setItem(LS.NIM_KEY, str);
      return true;
    }
    if (!str.includes('=') && /^tvly-[0-9A-Za-z_-]{16,}$/.test(str)) {
      cfg.tavilyKey = str;
      localStorage.setItem(LS.TAVILY_KEY, str);
      return true;
    }
    if (!str.includes('=') && /^fc-[0-9A-Za-z_-]{16,}$/.test(str)) {
      cfg.firecrawlKey = str;
      localStorage.setItem(LS.FIRECRAWL_KEY, str);
      return true;
    }
    if (/^https:\/\/(calendar\.google\.com\/calendar\/ical\/|script\.google\.com\/macros\/s\/)/i.test(str) || (/^https?:\/\/.+\.ics(\?.*)?$/i.test(str))) {
      cfg.calendarUrl = str;
      localStorage.setItem(LS.CALENDAR_URL, str);
      return true;
    }
    if (!str.includes('=') && /^voice(key)?_[0-9A-Za-z_-]+$/.test(str)) {
      cfg.voiceId = str;
      localStorage.setItem(LS.VOICE_ID, str);
      return true;
    }

    const params = new URLSearchParams(str);
    const key = (params.get('key') || params.get('gemini') || params.get('apikey') || '').trim();
    const groq = (params.get('groq') || '').trim();
    const openrouter = (params.get('openrouter') || params.get('or') || '').trim();
    const nim = (params.get('nim') || params.get('nvidia') || '').trim();
    const cfAccount = (params.get('cfaccount') || params.get('cfa') || '').trim();
    const cfToken = (params.get('cftoken') || params.get('cf') || '').trim();
    const zai = (params.get('zai') || params.get('glm') || '').trim();
    const cohere = (params.get('cohere') || '').trim();
    const tavily = (params.get('tavily') || '').trim();
    const exa = (params.get('exa') || '').trim();
    const firecrawl = (params.get('firecrawl') || '').trim();
    const rawGw = (params.get('gateway') || params.get('gw') || params.get('v') || params.get('vault') || '').trim();
    const gateway = this.normalizeGatewayUrl(rawGw);
    const gwtoken = (params.get('gwtoken') || params.get('token') || params.get('t') || '').trim();
    const ollama = (params.get('ollama') || '').trim().replace(/\/+$/, '');
    const calUrl = (params.get('cal') || params.get('calurl') || params.get('cal_url') || params.get('calendar') || params.get('ics') || params.get('ical') || params.get('gcal') || params.get('calendar_url') || '').trim();
    const calSecret = (params.get('calsecret') || params.get('cal_secret') || params.get('calkey') || '').trim();
    const voice = (params.get('voice') || '').trim();
    const city = (params.get('city') || '').trim();
    const lat = params.get('lat');
    const lon = params.get('lon');
    const fkport = params.get('fkport');
    const fkkey = (params.get('fkkey') || '').trim();
    const bridge = (params.get('bridge') || params.get('pc') || '').trim().replace(/\/+$/, '');
    const bkey = (params.get('bkey') || params.get('btoken') || '').trim();
    const brain = (params.get('brain') || '').trim().toLowerCase();
    const theme = (params.get('theme') || '').trim().toLowerCase();

    if (key) { cfg.geminiKey = key; localStorage.setItem(LS.GEMINI_KEY, key); changed = true; }
    if (groq) { cfg.groqKey = groq; localStorage.setItem(LS.GROQ_KEY, groq); changed = true; }
    if (openrouter) { cfg.openrouterKey = openrouter; localStorage.setItem(LS.OPENROUTER_KEY, openrouter); changed = true; }
    if (nim) { cfg.nimKey = nim; localStorage.setItem(LS.NIM_KEY, nim); changed = true; }
    if (cfAccount) { cfg.cfAccount = cfAccount; localStorage.setItem(LS.CF_ACCOUNT, cfAccount); changed = true; }
    if (cfToken) { cfg.cfToken = cfToken; localStorage.setItem(LS.CF_TOKEN, cfToken); changed = true; }
    if (zai) { cfg.zaiKey = zai; localStorage.setItem(LS.ZAI_KEY, zai); changed = true; }
    if (cohere) { cfg.cohereKey = cohere; localStorage.setItem(LS.COHERE_KEY, cohere); changed = true; }
    if (tavily) { cfg.tavilyKey = tavily; localStorage.setItem(LS.TAVILY_KEY, tavily); changed = true; }
    if (exa) { cfg.exaKey = exa; localStorage.setItem(LS.EXA_KEY, exa); changed = true; }
    if (firecrawl) { cfg.firecrawlKey = firecrawl; localStorage.setItem(LS.FIRECRAWL_KEY, firecrawl); changed = true; }
    if (gateway && isValidBridgeUrl(gateway)) { cfg.gatewayUrl = gateway; localStorage.setItem(LS.GATEWAY_URL, gateway); changed = true; }
    else if (rawGw) { this.lastError = `Invalid gateway URL (${rawGw.slice(0, 48)})`; }
    if (gwtoken) { cfg.gatewayToken = gwtoken; localStorage.setItem(LS.GATEWAY_TOKEN, gwtoken); changed = true; }
    if (ollama && /^https?:\/\/.+/.test(ollama)) { cfg.ollamaUrl = ollama; localStorage.setItem(LS.OLLAMA_URL, ollama); changed = true; }
    if (calUrl && /^https?:\/\/.+/.test(calUrl)) { cfg.calendarUrl = calUrl; localStorage.setItem(LS.CALENDAR_URL, calUrl); changed = true; }
    if (calSecret) { cfg.calendarSecret = calSecret; localStorage.setItem(LS.CALENDAR_SECRET, calSecret); changed = true; }
    if (voice) {
      if (/^voice(key)?_/i.test(voice)) {
        cfg.voiceId = voice; localStorage.setItem(LS.VOICE_ID, voice);
      } else {
        cfg.voicePreset = voice; cfg.voiceId = '';
        localStorage.setItem(LS.VOICE_PRESET, voice); localStorage.removeItem(LS.VOICE_ID);
      }
      changed = true;
    }
    if (city) { cfg.city = city; localStorage.setItem(LS.CITY, city); changed = true; }
    if (lat && !isNaN(parseFloat(lat))) { cfg.lat = parseFloat(lat); localStorage.setItem(LS.LAT, String(cfg.lat)); changed = true; }
    if (lon && !isNaN(parseFloat(lon))) { cfg.lon = parseFloat(lon); localStorage.setItem(LS.LON, String(cfg.lon)); changed = true; }
    if (fkport && !isNaN(parseInt(fkport, 10))) { cfg.fkPort = parseInt(fkport, 10); localStorage.setItem(LS.FK_PORT, String(cfg.fkPort)); changed = true; }
    if (fkkey) { cfg.fkKey = fkkey; localStorage.setItem(LS.FK_KEY, fkkey); changed = true; }
    if (bridge && isValidBridgeUrl(bridge)) { cfg.bridgeUrl = bridge; localStorage.setItem(LS.BRIDGE_URL, bridge); changed = true; }
    if (bkey) { cfg.bridgeToken = bkey; localStorage.setItem(LS.BRIDGE_TOKEN, bkey); changed = true; }
    if (brain === 'auto' || brain === 'ollama') { cfg.brainMode = brain; localStorage.setItem(LS.BRAIN_MODE, brain); changed = true; }
    if (['braun', 'flexoki-dark', 'leica', 'espresso', 'daylight-paper'].includes(theme)) {
      cfg.themePack = theme; localStorage.setItem(LS.THEME_PACK, theme); changed = true;
    }
    return changed;
  },

  maskKey(k) {
    if (!k) return 'MISSING';
    if (k.length <= 10) return k.slice(0, 3) + '…';
    return k.slice(0, 5) + '…' + k.slice(-4);
  },

  activeVoiceName(cfg) {
    return cfg.voiceId || cfg.voicePreset || 'Zubenelgenubi';
  },

  init(existingCfg = null) {
    if (existingCfg) {
      this.consumeHash(existingCfg, () => setTimeout(() => showToast('Configuration saved & URL scrubbed'), 400));
      return existingCfg;
    }
    return this.load();
  }
};

let toastTimer = null;
function showToast(msg) {
  if (typeof msg !== 'string') return;
  const safe = msg.trim().slice(0, 140);
  if (!safe) return;
  const el = $('toast-pill');
  if (!el) return;
  el.textContent = safe;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

window.addEventListener('error', (ev) => {
  try {
    const msg = ev?.message || 'Unknown script error';
    if (typeof showToast === 'function') showToast('Apollo error: ' + msg.slice(0, 80));
  } catch (_) {}
});


/* =========================================================================
   MODULE 3B: PRIVACY GEOLOCATION, ENCRYPTED VAULT, COGNITIVE GRAPH & CONNECTIVITY
   ========================================================================= */
const LocationSanitizer = {
  scrub(rawText) {
    return String(rawText || '')
      .replace(/\b-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}\b/g, '[redacted-coords]')
      .replace(/\b(?:lat|latitude|lon|lng|longitude)\s*[:=]\s*-?\d+(?:\.\d+)?/gi, '[redacted-geo]');
  }
};

const LocationEngine = (() => {
  const CITY_DB = {
    ahmedabad: { region: 'Gujarat', country: 'India', tz: 'Asia/Kolkata', lat: 23.02, lon: 72.57 },
    mumbai: { region: 'Maharashtra', country: 'India', tz: 'Asia/Kolkata', lat: 19.08, lon: 72.88 },
    delhi: { region: 'Delhi', country: 'India', tz: 'Asia/Kolkata', lat: 28.61, lon: 77.21 },
    bengaluru: { region: 'Karnataka', country: 'India', tz: 'Asia/Kolkata', lat: 12.97, lon: 77.59 },
    bangalore: { region: 'Karnataka', country: 'India', tz: 'Asia/Kolkata', lat: 12.97, lon: 77.59 },
    hyderabad: { region: 'Telangana', country: 'India', tz: 'Asia/Kolkata', lat: 17.39, lon: 78.49 },
    chennai: { region: 'Tamil Nadu', country: 'India', tz: 'Asia/Kolkata', lat: 13.08, lon: 80.27 },
    kolkata: { region: 'West Bengal', country: 'India', tz: 'Asia/Kolkata', lat: 22.57, lon: 88.36 },
    pune: { region: 'Maharashtra', country: 'India', tz: 'Asia/Kolkata', lat: 18.52, lon: 73.86 },
    jaipur: { region: 'Rajasthan', country: 'India', tz: 'Asia/Kolkata', lat: 26.91, lon: 75.79 },
    surat: { region: 'Gujarat', country: 'India', tz: 'Asia/Kolkata', lat: 21.17, lon: 72.83 },
    vadodara: { region: 'Gujarat', country: 'India', tz: 'Asia/Kolkata', lat: 22.31, lon: 73.18 },
    london: { region: 'England', country: 'UK', tz: 'Europe/London', lat: 51.51, lon: -0.13 },
    'new york': { region: 'NY', country: 'USA', tz: 'America/New_York', lat: 40.71, lon: -74.01 },
    singapore: { region: 'Singapore', country: 'SG', tz: 'Asia/Singapore', lat: 1.35, lon: 103.82 },
    tokyo: { region: 'Kanto', country: 'Japan', tz: 'Asia/Tokyo', lat: 35.68, lon: 139.69 },
    dubai: { region: 'Dubai', country: 'UAE', tz: 'Asia/Dubai', lat: 25.20, lon: 55.27 }
  };

  function getCachedMeta() {
    const cfg = ApolloStore.get().config;
    const cName = (cfg.city || 'Ahmedabad').trim();
    const hit = CITY_DB[cName.toLowerCase()];
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) {}
    return {
      city: cName,
      region: hit?.region || '',
      country: hit?.country || '',
      timezone: hit?.tz || tz || 'Asia/Kolkata',
      lat2: Number((cfg.lat || hit?.lat || 23.02).toFixed(2)),
      lon2: Number((cfg.lon || hit?.lon || 72.57).toFixed(2))
    };
  }

  // Jean Meeus astronomical solar declination + equation of time approximation
  function computeSolarState(date = new Date(), lat = null, lon = null) {
    const meta = getCachedMeta();
    const phi = (lat != null ? Number(lat) : meta.lat2) * Math.PI / 180;
    const lam = lon != null ? Number(lon) : meta.lon2;
    const start = new Date(date.getFullYear(), 0, 0);
    const doy = Math.floor((date - start) / 86400000);
    const gamma = (2 * Math.PI / 365) * (doy - 1 + (date.getHours() - 12) / 24);
    const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
    const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma);
    const tzOffMin = -date.getTimezoneOffset();
    const trueSolarMin = (date.getHours() * 60 + date.getMinutes() + eqTime + 4 * lam - tzOffMin + 1440) % 1440;
    const hourAngle = ((trueSolarMin / 4) - 180) * Math.PI / 180;
    const cosZen = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(hourAngle);
    const elevRad = Math.asin(Math.max(-1, Math.min(1, cosZen)));
    const elevDeg = elevRad * 180 / Math.PI;
    return {
      solarElevNorm: Math.max(-1, Math.min(1, elevDeg / 65)),
      elevDeg: +elevDeg.toFixed(1),
      city: meta.city
    };
  }

  function refreshCoarseLocation() {
    try {
      if (window.ApolloNative && typeof window.ApolloNative.getCoarseLocation === 'function') {
        const j = JSON.parse(String(window.ApolloNative.getCoarseLocation() || 'null'));
        if (j && typeof j.lat === 'number' && typeof j.lon === 'number') {
          const cfg = ApolloStore.get().config;
          cfg.lat = Number(j.lat.toFixed(2));
          cfg.lon = Number(j.lon.toFixed(2));
          if (j.city) cfg.city = String(j.city);
          localStorage.setItem(LS.LAT, String(cfg.lat));
          localStorage.setItem(LS.LON, String(cfg.lon));
          if (j.city) localStorage.setItem(LS.CITY, cfg.city);
          localStorage.setItem(LS.LOCATION_CACHE, JSON.stringify({ lat2: cfg.lat, lon2: cfg.lon, city: cfg.city, ts: Date.now() }));
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  return {
    getWeatherCoords: () => {
      const m = getCachedMeta();
      return { lat: m.lat2, lon: m.lon2 };
    },
    getSemanticPromptContext: () => {
      const m = getCachedMeta();
      return [m.city, m.region, m.country].filter(Boolean).join(', ') + ` | ${m.timezone}`;
    },
    computeSolarState,
    refreshCoarseLocation
  };
})();

const ApolloVaultDB = (() => {
  const DB_NAME = 'apollo_vault_db';
  const STORE_NAME = 'keys';
  let cachedKey = null;

  function openDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('No IDB')); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IDB failed'));
    });
  }

  async function getLocalKey() {
    if (cachedKey) return cachedKey;
    if (!window.crypto || !window.crypto.subtle) return null;
    try {
      const db = await openDb();
      const loaded = await new Promise((res) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const g = tx.objectStore(STORE_NAME).get('vault_aes_key');
        g.onsuccess = () => res(g.result || null);
        g.onerror = () => res(null);
      });
      if (loaded) { cachedKey = loaded; return loaded; }
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await new Promise((res) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(key, 'vault_aes_key');
        tx.oncomplete = () => res(true);
        tx.onerror = () => res(false);
      });
      cachedKey = key;
      return key;
    } catch (_) {
      return null;
    }
  }

  async function derivePassphraseKey(passphrase, saltBytes) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: 200000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  const toB64 = (u8) => {
    let s = '';
    for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return btoa(s);
  };
  const fromB64 = (b64) => {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  };

  async function encryptBackup(plainText, passphrase = '') {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('WebCrypto requires HTTPS or WebViewAssetLoader');
    }
    const secret = passphrase || (ApolloStore.get().config.gatewayToken || ApolloStore.get().config.bridgeToken || 'apollo-local-vault-2026');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await derivePassphraseKey(secret, salt);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plainText));
    return JSON.stringify({
      format: 'apollo.enc.v1',
      kdf: 'PBKDF2-SHA256-200k',
      salt: toB64(salt),
      iv: toB64(iv),
      ciphertext: toB64(new Uint8Array(ct))
    }, null, 2);
  }

  async function decryptBackup(rawEnc, passphrase = '') {
    const doc = JSON.parse(String(rawEnc || ''));
    if (doc?.format !== 'apollo.enc.v1') return null;
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('WebCrypto unavailable');
    }
    const secret = passphrase || (ApolloStore.get().config.gatewayToken || ApolloStore.get().config.bridgeToken || 'apollo-local-vault-2026');
    const key = await derivePassphraseKey(secret, fromB64(doc.salt));
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(doc.iv) }, key, fromB64(doc.ciphertext));
    return new TextDecoder().decode(pt);
  }

  return { getLocalKey, encryptBackup, decryptBackup };
})();


const ApolloConnectivity = (() => {
  let probeTimer = null;
  let probing = false;

  function updatePill() {
    const st = ApolloStore.get();
    const conn = st.connectivity || { state: 'ONLINE_CLOUD' };
    const pill = $('conn-pill');
    const lbl = $('conn-label');
    const sDot = $('sleep-conn-dot');
    const qCnt = (st.offlineQueue || []).length;

    if (pill) {
      pill.classList.remove('state-online', 'state-lan', 'state-offline');
      if (conn.state === 'ONLINE_CLOUD') {
        pill.classList.add('state-online');
        if (lbl) lbl.textContent = st.bridge.online ? 'CLOUD · LAN' : 'ONLINE';
      } else if (conn.state === 'LAN_BRIDGE_ONLY') {
        pill.classList.add('state-lan');
        if (lbl) lbl.textContent = 'LAN ONLY';
      } else {
        pill.classList.add('state-offline');
        if (lbl) lbl.textContent = qCnt > 0 ? `OFFLINE · ${qCnt} QUEUED` : 'OFFLINE · LOCAL';
      }
    }
    if (sDot) {
      sDot.classList.remove('lan', 'offline');
      if (conn.state === 'LAN_BRIDGE_ONLY') sDot.classList.add('lan');
      else if (conn.state === 'OFFLINE') sDot.classList.add('offline');
    }
  }

  async function probeOnce() {
    if (probing) return ApolloStore.get().connectivity.state;
    probing = true;
    const st = ApolloStore.get();
    const prevState = st.connectivity.state;
    let cloudOk = false;
    let lanOk = false;

    try {
      let natNet = null;
      if (window.ApolloNative && typeof window.ApolloNative.getNetworkState === 'function') {
        try { natNet = String(window.ApolloNative.getNetworkState() || ''); } catch (_) {}
      }
      if (natNet === 'OFFLINE' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        cloudOk = false;
      } else if (st.config.gatewayUrl) {
        const cCtrl = new AbortController();
        const ct = setTimeout(() => cCtrl.abort(), 5500);
        try {
          const r = await fetch(`${st.config.gatewayUrl}/api/status`, {
            method: 'GET',
            headers: st.config.gatewayToken ? { 'X-Apollo-Token': st.config.gatewayToken } : {},
            signal: cCtrl.signal
          });
          if (r.ok) {
            cloudOk = true;
            if (!st.gateway?.online && typeof CloudGateway !== 'undefined' && CloudGateway.applyStatusPayload) {
              try { CloudGateway.applyStatusPayload(await r.json(), true); } catch (_) {}
            }
          } else {
            cloudOk = typeof navigator === 'undefined' ? (r.status === 401) : (navigator.onLine === true || r.status === 401);
          }
        } catch (_) {
          cloudOk = typeof navigator !== 'undefined' && navigator.onLine === true;
        } finally { clearTimeout(ct); }
      } else {
        cloudOk = typeof navigator === 'undefined' ? true : (navigator.onLine !== false);
      }

      if (st.config.bridgeUrl && isValidBridgeUrl(st.config.bridgeUrl)) {
        const lCtrl = new AbortController();
        const lt = setTimeout(() => lCtrl.abort(), 1800);
        try {
          const hr = await fetch(`${st.config.bridgeUrl}/health`, { method: 'GET', signal: lCtrl.signal });
          if (hr.ok) { lanOk = true; st.bridge.online = true; }
        } catch (_) { lanOk = false; } finally { clearTimeout(lt); }
      } else if (st.bridge.online) {
        lanOk = true;
      }
    } finally {
      probing = false;
    }

    const nextState = cloudOk ? 'ONLINE_CLOUD' : (lanOk ? 'LAN_BRIDGE_ONLY' : 'OFFLINE');
    st.connectivity = { state: nextState, cloudOk, lanOk, lastProbeAt: Date.now() };
    updatePill();
    if (prevState !== nextState) {
      ApolloStore.emit('connectivity');
      if (nextState !== 'OFFLINE') {
        if (typeof SyncOutboxEngine !== 'undefined') SyncOutboxEngine.flush();
        if (nextState === 'ONLINE_CLOUD' && typeof ApolloOfflineQueue !== 'undefined') ApolloOfflineQueue.flush();
      }
    }
    return nextState;
  }

  function init() {
    updatePill();
    probeOnce();
    if (!probeTimer) probeTimer = setInterval(probeOnce, 25000);
    window.addEventListener('online', probeOnce);
    window.addEventListener('offline', () => {
      ApolloStore.get().connectivity.state = 'OFFLINE';
      ApolloStore.get().connectivity.cloudOk = false;
      updatePill();
    });
    ApolloStore.subscribe((_, topic) => {
      if (topic === 'bridge' || topic === 'offlineQueue' || topic === 'connectivity') updatePill();
    });
  }

  return {
    init, probeOnce, updatePill,
    getState: () => ApolloStore.get().connectivity.state,
    isOffline: () => ApolloStore.get().connectivity.state === 'OFFLINE',
    isLanOnly: () => ApolloStore.get().connectivity.state === 'LAN_BRIDGE_ONLY'
  };
})();

/* =========================================================================
   MODULE 3B: OFFLINE DEFERRED QUEUE, SYNC OUTBOX, TASKV2 ENGINE & RAMP
   ========================================================================= */
const ApolloOfflineQueue = (() => {
  let flushing = false;

  function enqueue(query, source = 'voice') {
    const st = ApolloStore.get();
    const item = {
      id: 'oq_' + Date.now() + '_' + Math.floor(Math.random() * 999),
      query: String(query || '').trim(),
      source,
      createdAt: Date.now()
    };
    if (!item.query) return null;
    st.offlineQueue = [item, ...(st.offlineQueue || [])].slice(0, 25);
    ApolloStore.saveOfflineQueue();
    if (typeof ApolloConnectivity !== 'undefined') ApolloConnectivity.updatePill();
    return item;
  }

  function remove(id) {
    const st = ApolloStore.get();
    st.offlineQueue = (st.offlineQueue || []).filter((x) => x.id !== id);
    ApolloStore.saveOfflineQueue();
  }

  function clear() {
    ApolloStore.get().offlineQueue = [];
    ApolloStore.saveOfflineQueue();
  }

  async function flush() {
    const st = ApolloStore.get();
    if (flushing || !(st.offlineQueue || []).length) return 0;
    if (typeof ApolloConnectivity !== 'undefined' && ApolloConnectivity.isOffline()) return 0;
    flushing = true;
    let done = 0;
    try {
      const items = st.offlineQueue.slice().reverse();
      for (const item of items) {
        if (typeof ApolloConnectivity !== 'undefined' && ApolloConnectivity.isOffline()) break;
        if (typeof VoiceEngine !== 'undefined' && VoiceEngine.runBrainQuery) {
          const res = await VoiceEngine.runBrainQuery(item.query, null).catch(() => null);
          if (res && (res.speak || res.display)) {
            done++;
            remove(item.id);
            ApolloStore.pushMorningInbox({
              ts: Date.now(),
              kind: 'deferred_queue',
              query: item.query,
              speak: res.speak || res.display,
              display: res.display || res.speak || ''
            });
          }
        }
      }
      if (done > 0) showToast(`Synced ${done} deferred ${done === 1 ? 'query' : 'queries'}`);
    } finally {
      flushing = false;
    }
    return done;
  }

  return { enqueue, remove, clear, flush, list: () => (ApolloStore.get().offlineQueue || []).slice() };
})();

const SyncOutboxEngine = (() => {
  const BACKOFF_MS = [15000, 30000, 60000, 120000, 300000];
  let retryTimer = null;
  let flushing = false;

  function enqueue(kind, payload) {
    const st = ApolloStore.get();
    const item = {
      id: 'ob_' + Date.now() + '_' + Math.floor(Math.random() * 999),
      kind,
      payload,
      attempts: 0,
      nextRetryAt: Date.now(),
      createdAt: Date.now()
    };
    st.syncOutbox = [item, ...(st.syncOutbox || [])].slice(0, 60);
    ApolloStore.saveSyncOutbox();
    scheduleNext();
    return item;
  }

  function scheduleNext() {
    clearTimeout(retryTimer);
    const st = ApolloStore.get();
    if (!(st.syncOutbox || []).length) return;
    const earliest = Math.min(...st.syncOutbox.map((x) => Number(x.nextRetryAt || 0)));
    const wait = Math.max(2500, earliest - Date.now());
    retryTimer = setTimeout(() => { flush(); }, Math.min(wait, 300000));
  }

  async function flush() {
    const st = ApolloStore.get();
    if (flushing || !(st.syncOutbox || []).length) return 0;
    if (typeof ApolloConnectivity !== 'undefined' && ApolloConnectivity.isOffline()) return 0;
    flushing = true;
    let synced = 0;
    try {
      const keep = [];
      const now = Date.now();
      for (const item of (st.syncOutbox || [])) {
        if (Number(item.nextRetryAt || 0) > now) { keep.push(item); continue; }
        let ok = false;
        try {
          if (item.kind === 'memory_push') {
            const okBr = st.bridge.online ? await LaptopBridge.syncMemory('push') : false;
            const okGw = st.config.gatewayUrl ? await CloudGateway.syncMemory('push') : false;
            ok = okBr || okGw;
          } else if (item.kind === 'calendar_create' && typeof CalendarFeedService !== 'undefined' && CalendarFeedService.createEvent) {
            const res = await CalendarFeedService.createEvent(item.payload);
            ok = Boolean(res && (res.syncedToGoogle || res.ok));
          } else {
            ok = true;
          }
        } catch (_) { ok = false; }
        if (ok) {
          synced++;
        } else {
          const att = Math.min(BACKOFF_MS.length - 1, Number(item.attempts || 0) + 1);
          keep.push({ ...item, attempts: Number(item.attempts || 0) + 1, nextRetryAt: Date.now() + BACKOFF_MS[att] });
        }
      }
      st.syncOutbox = keep;
      ApolloStore.saveSyncOutbox();
      scheduleNext();
    } finally {
      flushing = false;
    }
    return synced;
  }

  return { enqueue, flush, scheduleNext };
})();


/* =========================================================================
   MODULE 7A: OPTIONAL LOCAL ANDROID APK BRIDGE (window.ApolloNative)
   No-ops silently in Chrome / Edge / FreeKiosk today; lights up native
   SpeechRecognizer, Audio Focus, brightness/volume, app launch & TTS
   automatically when wrapped inside a local Android APK later.
   ========================================================================= */
const NativeBridge = (() => {
  const api = () => (typeof window !== 'undefined' && window.ApolloNative) ? window.ApolloNative : null;
  let onResultCb = null;
  let onStateCb = null;
  let onTtsDoneCb = null;

  window.__apolloNativeResult = (text, isFinal = true, altsJson = '') => {
    if (!onResultCb || !text) return;
    let alts = [String(text)];
    if (altsJson) {
      try {
        const parsed = JSON.parse(altsJson);
        if (Array.isArray(parsed) && parsed.length) alts = parsed.map((x) => String(x || '').trim()).filter(Boolean);
      } catch (_) {}
    }
    const entry = alts.map((t) => ({ transcript: t }));
    entry.isFinal = Boolean(isFinal);
    onResultCb({ resultIndex: 0, results: [entry] });
  };

  window.__apolloNativeState = (state, detail = '') => {
    if (onStateCb) onStateCb(String(state || ''), String(detail || ''));
  };

  window.__apolloNativeRms = (rms) => {
    const val = Number(rms);
    if (Number.isFinite(val)) {
      ApolloStore.get().audioLevel = Math.max(0, Math.min(1, val));
    }
  };

  window.__apolloNativeTtsDone = () => {
    if (onTtsDoneCb) { const fn = onTtsDoneCb; onTtsDoneCb = null; fn(); }
  };

  window.__apolloNativeLux = (lux) => {
    if (typeof TimeThemeEngine !== 'undefined' && TimeThemeEngine.setAmbientLux) {
      TimeThemeEngine.setAmbientLux(lux);
    }
  };

  return {
    isAvailable: () => Boolean(api()),
    hasVoice: () => typeof api()?.startListening === 'function',
    hasTTS: () => typeof api()?.speak === 'function',
    hasAEC: () => Boolean(typeof api()?.hasAEC === 'function' ? api().hasAEC() : api()?.aecEnabled),
    onLuxChange(lux) {
      if (typeof TimeThemeEngine !== 'undefined' && TimeThemeEngine.setAmbientLux) TimeThemeEngine.setAmbientLux(lux);
    },
    setHandlers({ onResult, onState }) { onResultCb = onResult; onStateCb = onState; },
    startListening(lang = 'en-IN') { try { api()?.startListening?.(lang); return true; } catch (_) { return false; } },
    stopListening() { try { api()?.stopListening?.(); } catch (_) {} },
    stopSpeaking() { onTtsDoneCb = null; try { api()?.stopSpeaking?.(); } catch (_) {} },
    setBrightness(pct) { try { api()?.setBrightness?.(Math.round(pct)); return true; } catch (_) { return false; } },
    setVolume(pct) { try { api()?.setVolume?.(Math.round(pct)); return true; } catch (_) { return false; } },
    setMediaVolume(pct) {
      try {
        const p = Math.max(0, Math.min(100, Math.round(pct)));
        if (typeof api()?.setMediaVolume === 'function') { api().setMediaVolume(p); return true; }
        if (typeof api()?.setVolume === 'function') { api().setVolume(p); return true; }
      } catch (_) {}
      return false;
    },
    scheduleExactAlarm(alarm) {
      try {
        if (typeof api()?.scheduleExactAlarm === 'function' && alarm) {
          api().scheduleExactAlarm(String(alarm.id || ''), String(alarm.hhmm || ''), String(alarm.label || 'Alarm'), JSON.stringify(alarm.days || []));
          return true;
        }
      } catch (_) {}
      return false;
    },
    cancelExactAlarm(id) {
      try {
        if (typeof api()?.cancelExactAlarm === 'function') {
          api().cancelExactAlarm(String(id || ''));
          return true;
        }
      } catch (_) {}
      return false;
    },
    setKeepScreenOn(flag) { try { api()?.setKeepScreenOn?.(Boolean(flag)); return true; } catch (_) { return false; } },
    setScreenSleep(flag) { try { if (typeof api()?.setScreenSleep === 'function') { api().setScreenSleep(Boolean(flag)); return true; } } catch (_) {} return false; },
    setDnd(flag) { try { if (typeof api()?.setDnd === 'function') { api().setDnd(Boolean(flag)); return true; } } catch (_) {} return false; },
    getBattery() { try { if (typeof api()?.getBattery === 'function') return JSON.parse(String(api().getBattery() || 'null')); } catch (_) {} return null; },
    requestAudioFocus(duck = false) { try { api()?.requestAudioFocus?.(Boolean(duck)); return true; } catch (_) { return false; } },
    abandonAudioFocus() { try { api()?.abandonAudioFocus?.(); } catch (_) {} },
    launchApp(targetOrPkg, fallbackUrl = '') {
      try {
        if (typeof api()?.launchApp === 'function') return Boolean(api().launchApp(String(targetOrPkg || ''), String(fallbackUrl || '')));
      } catch (_) {}
      return false;
    },
    getNetworkState() {
      try {
        if (typeof api()?.getNetworkState === 'function') return String(api().getNetworkState() || 'ONLINE_CLOUD');
      } catch (_) {}
      return null;
    },
    openNetworkPanel() {
      try {
        if (typeof api()?.openNetworkPanel === 'function') { api().openNetworkPanel(); return true; }
      } catch (_) {}
      return false;
    },
    playCoreCue(cueId) {
      try {
        if (typeof api()?.playCoreCue === 'function') return Boolean(api().playCoreCue(String(cueId || '')));
      } catch (_) {}
      return false;
    },
    speakOffline(text) {
      return new Promise((resolve) => {
        if (typeof api()?.speakOffline !== 'function') { resolve(false); return; }
        let done = false;
        const finish = (ok) => { if (!done) { done = true; onTtsDoneCb = null; resolve(ok); } };
        const timer = setTimeout(() => finish(true), Math.max(4500, String(text || '').length * 130));
        onTtsDoneCb = () => { clearTimeout(timer); finish(true); };
        try {
          const started = api().speakOffline(String(text || ''));
          if (started === false) { clearTimeout(timer); finish(false); }
        } catch (_) { clearTimeout(timer); finish(false); }
      });
    },
    installVoicePack(voiceId = 'en_US-ryan-medium') {
      try {
        if (typeof api()?.installVoicePack === 'function') return Boolean(api().installVoicePack(String(voiceId || '')));
      } catch (_) {}
      return false;
    },
    getCoarseLocation() {
      try {
        if (typeof api()?.getCoarseLocation === 'function') return JSON.parse(String(api().getCoarseLocation() || 'null'));
      } catch (_) {}
      return null;
    },
    speak(text) {
      return new Promise((resolve) => {
        if (typeof api()?.speak !== 'function') { resolve(false); return; }
        let done = false;
        const finish = (ok) => { if (!done) { done = true; onTtsDoneCb = null; resolve(ok); } };
        const timer = setTimeout(() => finish(true), Math.max(4500, String(text || '').length * 130));
        onTtsDoneCb = () => { clearTimeout(timer); finish(true); };
        try { api().speak(String(text || '')); } catch (_) { clearTimeout(timer); finish(false); }
      });
    }
  };
})();

window.__apolloNativeBargeIn = () => {
  try {
    if (typeof VoiceEngine !== 'undefined' && VoiceEngine.summonApollo) VoiceEngine.summonApollo(true);
  } catch (_) {}
};

/* =========================================================================
   MODULE 7B: FREEKIOSK LOCAL BACKLIGHT BRIDGE (IPS LCD TRUE NIGHT SLEEP)
   Requires FreeKiosk -> Settings -> Advanced -> REST API (Port 8080) enabled.
   Silently no-ops when FreeKiosk REST API is unavailable (e.g., on desktop).
   ========================================================================= */
const FreeKioskBridge = (() => {
  let guardTimer = null;
  let unreachable = false;

  async function callEndpoint(path) {
    if (NativeBridge.isAvailable()) return false;
    const cfg = ApolloStore.get().config;
    if (!cfg.fkBridge || unreachable || !/android/i.test(navigator.userAgent)) return false;
    const fkBase = (cfg.fkUrl || '').replace(/\/+$/, '') || ('http://' + [127, 0, 0, 1].join('.') + ':' + (cfg.fkPort || 8080));
    const url = `${fkBase}${path}`;
    const opts = cfg.fkKey
      ? { method: 'POST', headers: { 'X-Api-Key': cfg.fkKey } }
      : { method: 'POST', mode: 'no-cors' };
    try {
      await fetchWithTimeout(url, opts, 2500);
      return true;
    } catch (_) {
      // Localhost server not listening (desktop browser or REST API off) — pause retries quietly
      unreachable = true;
      stopGuard();
      return false;
    }
  }

  function stopGuard() {
    if (guardTimer) { clearInterval(guardTimer); guardTimer = null; }
  }

  async function sleepScreen() {
    if (NativeBridge.isAvailable()) {
      NativeBridge.setScreenSleep(true);
      NativeBridge.setKeepScreenOn(false);
      return;
    }
    unreachable = false;
    const ok = await callEndpoint('/api/screen/off');
    if (ok) {
      stopGuard();
      // Re-assert 0% dim every 8s during Blackout Sleep so room movement cannot keep the backlight lit
      guardTimer = setInterval(() => {
        if (ApolloStore.get().mode === 'BLACKOUT_SLEEP') callEndpoint('/api/screen/off');
        else stopGuard();
      }, 8000);
    }
  }

  async function wakeScreen() {
    if (NativeBridge.isAvailable()) {
      NativeBridge.setScreenSleep(false);
      NativeBridge.setKeepScreenOn(true);
      return;
    }
    stopGuard();
    unreachable = false;
    await callEndpoint('/api/screen/on');
    await callEndpoint('/api/screensaver/off');
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && ApolloStore.get().mode === 'BLACKOUT_SLEEP') {
      callEndpoint('/api/screen/off');
    }
  });

  function getSavedDayBrightness() {
    try {
      const raw = parseInt(localStorage.getItem('apollo_brightness') || '100', 10);
      if (!Number.isFinite(raw) || raw < 20) {
        localStorage.setItem('apollo_brightness', '100');
        return 100;
      }
      return Math.min(100, raw);
    } catch (_) {
      return 100;
    }
  }

  function syncScreenDimmer(overridePct = null) {
    const dimEl = $('screen-dim-overlay');
    const scrimEl = $('sleep-dim-scrim');
    const mode = (typeof ApolloStore !== 'undefined' && ApolloStore.get) ? ApolloStore.get().mode : 'AMBIENT_IDLE';
    const inSleep = mode === 'BEDSIDE_SLEEP' || mode === 'DEEP_SLEEP' || mode === 'BLACKOUT_SLEEP';
    if (!inSleep) {
      if (scrimEl) scrimEl.style.opacity = '0';
      if (dimEl) {
        const pct = overridePct != null ? Math.max(20, Math.min(100, Math.round(overridePct))) : getSavedDayBrightness();
        dimEl.style.opacity = pct >= 100 ? '0' : ((100 - pct) / 100 * 0.76).toFixed(3);
      }
    }
  }

  async function setBrightness(pct, opts = {}) {
    const persist = opts.persist !== false;
    const clamped = Math.max(1, Math.min(100, Math.round(pct)));
    if (persist) {
      const dayPct = Math.max(20, clamped);
      try { localStorage.setItem('apollo_brightness', String(dayPct)); } catch (_) {}
      syncScreenDimmer(dayPct);
    }
    if (!NativeBridge.setBrightness(clamped)) {
      await callEndpoint(`/api/brightness?level=${Math.max(5, clamped)}`);
    }
    return clamped;
  }
  async function setVolume(pct) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (!NativeBridge.setVolume(clamped)) {
      await callEndpoint(`/api/volume?level=${clamped}`);
    }
    return clamped;
  }
  return { sleepScreen, wakeScreen, stopGuard, setBrightness, setVolume, syncScreenDimmer, getSavedDayBrightness };
})();
window.syncScreenDimmer = FreeKioskBridge.syncScreenDimmer;

/* =========================================================================
   MODULE 6B: TABLET DEVICE CONTROL ENGINE (INTENTS + FREEKIOSK + MACRODROID)
   ========================================================================= */
const DeviceControlEngine = (() => {
  const ANDROID_APPS = {
    'youtube': { pkg: 'com.google.android.youtube', web: 'https://www.youtube.com', label: 'YouTube' },
    'youtube music': { pkg: 'com.google.android.apps.youtube.music', web: 'https://music.youtube.com', label: 'YouTube Music' },
    'spotify': { pkg: 'com.spotify.music', web: 'https://open.spotify.com', label: 'Spotify' },
    'whatsapp': { pkg: 'com.whatsapp', web: 'https://web.whatsapp.com', label: 'WhatsApp' },
    'instagram': { pkg: 'com.instagram.android', web: 'https://www.instagram.com', label: 'Instagram' },
    'chrome': { pkg: 'com.android.chrome', web: 'https://www.google.com', label: 'Chrome' },
    'google': { pkg: 'com.google.android.googlequicksearchbox', web: 'https://www.google.com', label: 'Google' },
    'maps': { pkg: 'com.google.android.apps.maps', web: 'https://maps.google.com', label: 'Google Maps' },
    'google maps': { pkg: 'com.google.android.apps.maps', web: 'https://maps.google.com', label: 'Google Maps' },
    'calendar': { pkg: 'com.google.android.calendar', web: 'https://calendar.google.com', label: 'Google Calendar' },
    'google calendar': { pkg: 'com.google.android.calendar', web: 'https://calendar.google.com', label: 'Google Calendar' },
    'gmail': { pkg: 'com.google.android.gm', web: 'https://mail.google.com', label: 'Gmail' },
    'calculator': { pkg: 'com.google.android.calculator', web: '', label: 'Calculator' },
    'clock': { pkg: 'com.google.android.deskclock', web: '', label: 'Clock' },
    'camera': { action: 'android.media.action.STILL_IMAGE_CAMERA', web: '', label: 'Camera' },
    'settings': { action: 'android.settings.SETTINGS', web: '', label: 'Device Settings' },
    'wifi': { action: 'android.settings.WIFI_SETTINGS', web: '', label: 'Wi-Fi Settings' },
    'wi-fi': { action: 'android.settings.WIFI_SETTINGS', web: '', label: 'Wi-Fi Settings' },
    'bluetooth': { action: 'android.settings.BLUETOOTH_SETTINGS', web: '', label: 'Bluetooth Settings' },
    'display': { action: 'android.settings.DISPLAY_SETTINGS', web: '', label: 'Display Settings' },
    'sound': { action: 'android.settings.SOUND_SETTINGS', web: '', label: 'Sound Settings' }
  };

  function getMacroUrl() {
    return (localStorage.getItem(LS.MACRO_WEBHOOK) || '').trim();
  }

  function setMacroUrl(url) {
    const clean = String(url || '').trim();
    if (!clean) { localStorage.removeItem(LS.MACRO_WEBHOOK); return ''; }
    if (!isValidBridgeUrl(clean)) return null;
    localStorage.setItem(LS.MACRO_WEBHOOK, clean);
    return clean;
  }

  async function sendMacro(action, value = '') {
    const base = getMacroUrl();
    if (!base) return false;
    try {
      const sep = base.includes('?') ? '&' : '?';
      const url = `${base}${sep}action=${encodeURIComponent(action)}&value=${encodeURIComponent(String(value))}`;
      const res = await fetchWithTimeout(url, { method: 'GET' }, 3000);
      return res.ok;
    } catch (_) {
      return false;
    }
  }

  function openAppOrSetting(targetRaw) {
    const key = String(targetRaw || '').toLowerCase().replace(/\b(settings?|app|the)\b/g, '').trim();
    const fullKey = String(targetRaw || '').toLowerCase().trim();
    const entry = ANDROID_APPS[fullKey] || ANDROID_APPS[key]
      || Object.entries(ANDROID_APPS).find(([k]) => fullKey.includes(k))?.[1];
    const isAndroid = /android/i.test(navigator.userAgent);

    if (entry) {
      if (NativeBridge.isAvailable() && NativeBridge.launchApp(entry.pkg || entry.action || fullKey, entry.web || '')) {
        return { ok: true, label: entry.label };
      }
      if (isAndroid) {
        if (entry.action) {
          location.href = `intent:#Intent;action=${entry.action};end`;
          return { ok: true, label: entry.label };
        }
        if (entry.pkg) {
          const fb = entry.web ? `;S.browser_fallback_url=${encodeURIComponent(entry.web)}` : '';
          location.href = `intent:#Intent;package=${entry.pkg}${fb};end`;
          return { ok: true, label: entry.label };
        }
      } else if (entry.web) {
        window.open(entry.web, '_blank', 'noopener,noreferrer');
        return { ok: true, label: entry.label };
      }
    }
    sendMacro('open_app', targetRaw);
    return { ok: Boolean(getMacroUrl()), label: targetRaw || 'App' };
  }

  async function toggleSetting(settingName, stateVal) {
    const ok = await sendMacro(settingName, stateVal);
    if (ok) return { ok: true, via: 'macro' };
    if (/android/i.test(navigator.userAgent)) {
      openAppOrSetting(settingName);
      return { ok: true, via: 'intent' };
    }
    return { ok: false, via: 'none' };
  }

  return { getMacroUrl, setMacroUrl, sendMacro, openAppOrSetting, toggleSetting };
})();

/* =========================================================================
   MODULE 7C: LAPTOP EXTENSION BRIDGE (OPTIONAL PC CONTROL + YT MUSIC + OLLAMA)
   Apollo runs 100% standalone when the laptop is off; unlocks PC control,
   full YouTube Music control, Ollama backup AI, and laptop-to-tablet pushes
   automatically whenever apollo_bridge.py is reachable.
   ========================================================================= */
const LaptopBridge = (() => {
  let pollTimer = null;
  let inboxBusy = false;
  let pingBusy = false;
  let failStreak = 0;

  function authHeaders() {
    const cfg = ApolloStore.get().config;
    const h = { 'Content-Type': 'application/json' };
    if (cfg.bridgeToken) h['X-Apollo-Token'] = cfg.bridgeToken;
    return h;
  }

  function updateVisualState() {
    const b = ApolloStore.get().bridge;
    document.body.classList.toggle('bridge-online', b.online);
    const pill = $('bridge-pill-text');
    if (pill) {
      pill.textContent = b.ollamaReady ? 'PC + OLLAMA' : 'PC LINKED';
    }
    ApolloStore.emit('bridge');
  }

  async function ping(quiet = true) {
    const st = ApolloStore.get();
    const url = st.config.bridgeUrl;
    if (!url) {
      st.bridge.online = false;
      st.bridge.ollamaReady = false;
      st.bridge.lastError = '';
      updateVisualState();
      return false;
    }
    if (pingBusy) return st.bridge.online;
    pingBusy = true;
    try {
      const res = await fetchWithTimeout(`${url}/api/status`, {
        method: 'GET',
        headers: authHeaders()
      }, 3500);
      if (!res.ok) {
        st.bridge.online = false;
        st.bridge.lastError = `HTTP ${res.status} (check bridge token)`;
        updateVisualState();
        return false;
      }
      const d = await res.json();
      const wasOffline = !st.bridge.online;
      st.bridge.online = true;
      st.bridge.host = d.host || 'Laptop';
      st.bridge.os = d.os || '';
      st.bridge.ollamaReady = Boolean(d.ollama_ready);
      st.bridge.ollamaModel = d.ollama_model || '';
      st.bridge.ttsReady = Boolean(d.tts_ready);
      st.bridge.ttsEngine = d.tts_engine || '';
      st.bridge.lastError = '';
      if (Array.isArray(d.mcp_servers)) st.bridge.mcpServers = d.mcp_servers;
      updateVisualState();
      if (wasOffline || !st.bridge.mcpTools.length) {
        fetchMcpTools(true);
        syncMemory('pull').catch(() => {});
      }
      if (!quiet) showToast(`Connected to ${st.bridge.host}${st.bridge.ollamaReady ? ' + Ollama' : ''}${st.bridge.mcpTools.length ? ' · ' + st.bridge.mcpTools.length + ' MCP' : ''}`);
      return true;
    } catch (err) {
      st.bridge.online = false;
      st.bridge.ollamaReady = false;
      st.bridge.lastError = 'Laptop offline (Apollo running standalone)';
      updateVisualState();
      if (!quiet) showToast('Laptop bridge unreachable — standalone mode active');
      return false;
    } finally {
      pingBusy = false;
    }
  }

  async function fetchMcpTools(quiet = false) {
    const st = ApolloStore.get();
    if (!st.config.bridgeUrl || !st.bridge.online) return [];
    try {
      const res = await fetchWithTimeout(`${st.config.bridgeUrl}/mcp/tools`, {
        method: 'GET',
        headers: authHeaders()
      }, 4500);
      if (!res.ok) return [];
      const d = await res.json();
      const tools = Array.isArray(d.tools) ? d.tools : [];
      st.bridge.mcpTools = tools;
      if (Array.isArray(d.servers)) st.bridge.mcpServers = d.servers;
      ApolloStore.emit('bridge');
      if (!quiet) showToast(`Loaded ${tools.length} MCP tools from laptop`);
      return tools;
    } catch (_) {
      return st.bridge.mcpTools || [];
    }
  }

  async function callMcpTool(server, tool, args = {}, signal = null) {
    const st = ApolloStore.get();
    if (!st.config.bridgeUrl || !st.bridge.online) return { ok: false, error: 'Laptop bridge offline' };
    try {
      const res = await fetchWithTimeout(`${st.config.bridgeUrl}/mcp/call`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ server, tool, args })
      }, 12000, signal);
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.ok === false) return { ok: false, error: d.error || `HTTP ${res.status}` };
      return { ok: true, result: d.result ?? d.output ?? d };
    } catch (e) {
      return { ok: false, error: e?.message || 'MCP call failed' };
    }
  }

  async function search(query, signal = null) {
    const st = ApolloStore.get();
    if (!st.config.bridgeUrl || !st.bridge.online) return null;
    try {
      const res = await fetchWithTimeout(`${st.config.bridgeUrl}/api/search`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ query })
      }, 5500, signal);
      if (!res.ok) return null;
      const d = await res.json();
      return d && d.ok && d.text ? d : null;
    } catch (_) { return null; }
  }

  async function proxyLLM(url, headers, body, timeoutMs = 12000, signal = null) {
    const st = ApolloStore.get();
    if (!st.config.bridgeUrl || !st.bridge.online) return null;
    try {
      const res = await fetchWithTimeout(`${st.config.bridgeUrl}/api/proxy`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ url, headers, body })
      }, timeoutMs, signal);
      return res;
    } catch (_) { return null; }
  }

  function mergeRemoteStoreLists(d) {
    if (!d || typeof d !== 'object') return;
    const st = ApolloStore.get();
    ApolloStore.setRemoteSyncFlag(true);
    try {
      if (d.memory) MasterMemoryEngine.mergeSyncPayload(d.memory);
      const mergeById = (curArr, remArr) => {
        const map = new Map((curArr || []).map((x) => [String(x.id), x]));
        let changed = false;
        for (const item of (Array.isArray(remArr) ? remArr : [])) {
          if (!item || item.id == null) continue;
          const k = String(item.id);
          const cur = map.get(k);
          if (!cur || Number(item.updatedAt || 0) > Number(cur.updatedAt || 0)) {
            map.set(k, item);
            changed = true;
          }
        }
        return changed ? [...map.values()] : null;
      };
      const nextTasks = mergeById(st.tasks, d.tasks);
      if (nextTasks) { st.tasks = nextTasks.slice(0, 50); ApolloStore.saveTasks(); }
      const nextRems = mergeById(st.reminders, d.reminders);
      if (nextRems) { st.reminders = nextRems.slice(0, 50); ApolloStore.saveReminders(); }
      const nextAlarms = mergeById(st.alarms, d.alarms);
      if (nextAlarms) { st.alarms = nextAlarms.slice(0, 30); ApolloStore.saveAlarms(); }
      if (Array.isArray(d.tasksV2) && typeof TaskV2Engine !== 'undefined' && TaskV2Engine.mergeRemote) {
        TaskV2Engine.mergeRemote(d.tasksV2);
      }
      if ((Array.isArray(d.cognitiveNodes) || Array.isArray(d.cognitiveEdges)) && typeof CognitiveGraphEngine !== 'undefined' && CognitiveGraphEngine.mergeRemote) {
        CognitiveGraphEngine.mergeRemote(d.cognitiveNodes || [], d.cognitiveEdges || []);
      }
    } finally {
      ApolloStore.setRemoteSyncFlag(false);
    }
  }

  async function syncMemory(mode = 'both') {
    const st = ApolloStore.get();
    if (!st.config.bridgeUrl || !st.bridge.online) return false;
    try {
      if (mode === 'pull' || mode === 'both') {
        const res = await fetchWithTimeout(`${st.config.bridgeUrl}/api/memory`, {
          method: 'GET',
          headers: authHeaders()
        }, 4000);
        if (res.ok) {
          const d = await res.json();
          mergeRemoteStoreLists(d);
        }
      }
      if (mode === 'push' || mode === 'both') {
        const cg = typeof CognitiveGraphEngine !== 'undefined' ? CognitiveGraphEngine.getAll() : { nodes: [], edges: [] };
        await fetchWithTimeout(`${st.config.bridgeUrl}/api/memory`, {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            memory: MasterMemoryEngine.exportSyncPayload(),
            tasks: st.tasks.slice(0, 50),
            tasksV2: (st.tasksV2 || []).slice(0, 200),
            cognitiveNodes: (cg.nodes || []).slice(0, 120),
            cognitiveEdges: (cg.edges || []).slice(0, 250),
            reminders: st.reminders.slice(0, 50),
            alarms: st.alarms.slice(0, 30)
          })
        }, 4000);
      }
      return true;
    } catch (_) { return false; }
  }

  async function pollInbox() {
    const st = ApolloStore.get();
    if (inboxBusy || !st.config.bridgeUrl || !st.bridge.online || st.mode === 'BLACKOUT_SLEEP') return;
    inboxBusy = true;
    try {
      const res = await fetchWithTimeout(`${st.config.bridgeUrl}/api/inbox`, {
        method: 'GET',
        headers: authHeaders()
      }, 3500);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.commands)) {
        for (const cmd of data.commands) {
          if (cmd && cmd.action) {
            await VoiceEngine.runExternalAction(cmd.action, cmd.speak || '');
          } else if (cmd && cmd.command) {
            await VoiceEngine.runExternalCommand(cmd.command);
          }
        }
      }
    } catch (_) {} finally {
      inboxBusy = false;
    }
  }

  async function sendPC(action, payload = {}) {
    const st = ApolloStore.get();
    if (!st.config.bridgeUrl) return { ok: false, reason: 'no_bridge' };
    try {
      const res = await fetchWithTimeout(`${st.config.bridgeUrl}/api/pc`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ action, ...payload })
      }, 5000);
      if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
      const d = await res.json();
      st.bridge.online = true;
      updateVisualState();
      return { ok: Boolean(d.ok), message: d.message || '' };
    } catch (_) {
      st.bridge.online = false;
      updateVisualState();
      return { ok: false, reason: 'offline' };
    }
  }

  async function askOllama(systemPrompt, userPrompt, signal = null) {
    const st = ApolloStore.get();
    if (!st.config.bridgeUrl || !st.bridge.online || !st.bridge.ollamaReady) return null;
    try {
      const res = await fetchWithTimeout(`${st.config.bridgeUrl}/api/ollama`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ system: systemPrompt, prompt: userPrompt })
      }, 18000, signal);
      if (!res.ok) return null;
      const d = await res.json();
      return d.text || null;
    } catch (_) {
      return null;
    }
  }

  function init() {
    let tickCount = 0;
    clearTimeout(pollTimer);
    async function loop() {
      const st = ApolloStore.get();
      let nextMs = 4500;
      if (st.config.bridgeUrl && st.mode !== 'BLACKOUT_SLEEP') {
        tickCount++;
        if (!st.bridge.online) {
          const ok = await ping(true);
          failStreak = ok ? 0 : Math.min(failStreak + 1, 5);
          nextMs = ok ? 4500 : Math.min(30000, 6000 * Math.pow(1.6, failStreak));
        } else {
          failStreak = 0;
          await pollInbox();
          if (tickCount % 8 === 0) await ping(true);
        }
      } else {
        nextMs = 8000;
      }
      pollTimer = setTimeout(loop, nextMs);
    }
    ping(true).finally(() => { pollTimer = setTimeout(loop, 4500); });
  }

  async function synthesizeTTS(text, signal = null) {
    const st = ApolloStore.get();
    if (!st.config.bridgeUrl || !st.bridge.online || !st.bridge.ttsReady) return null;
    try {
      const res = await fetchWithTimeout(`${st.config.bridgeUrl}/api/tts`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ text })
      }, 8000, signal);
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      return (ab && ab.byteLength > 64) ? ab : null;
    } catch (_) { return null; }
  }

  return { init, ping, sendPC, askOllama, fetchMcpTools, callMcpTool, search, proxyLLM, syncMemory, synthesizeTTS, updateVisualState };
})();

const CloudGateway = (() => {
  function authHeaders() {
    const cfg = ApolloStore.get().config;
    const h = { 'Content-Type': 'application/json' };
    if (cfg.gatewayToken) h['X-Apollo-Token'] = cfg.gatewayToken;
    return h;
  }

  function applyStatusData(d, quiet = true) {
    const st = ApolloStore.get();
    const isGuest = Boolean(d && (d.guest_mode || d.role === 'guest'));
    st.gateway = {
      online: true,
      guest: isGuest,
      kvEnabled: !isGuest && Boolean(d?.kv_enabled),
      calendarEnabled: !isGuest && Boolean(d?.calendar_enabled),
      aiEnabled: Boolean(d?.ai_enabled),
      ttsEnabled: Boolean(d?.tts_enabled),
      providers: Array.isArray(d?.providers) ? d.providers : [],
      lastError: ''
    };
    if (st.connectivity.state !== 'ONLINE_CLOUD' || !st.connectivity.cloudOk) {
      st.connectivity = { ...st.connectivity, state: 'ONLINE_CLOUD', cloudOk: true, lastProbeAt: Date.now() };
      if (typeof ApolloConnectivity !== 'undefined') ApolloConnectivity.updatePill();
      ApolloStore.emit('connectivity');
      if (typeof ApolloOfflineQueue !== 'undefined') ApolloOfflineQueue.flush();
    }
    if (!st.config.geminiKey && (st.gateway.ttsEnabled || st.gateway.online)) {
      ApolloStore.setTTSDiag(
        'ok',
        isGuest ? 'Voice: Edge Gateway (Guest · Worker TTS ready)' : 'Voice: Edge Gateway (Worker TTS ready)',
        'Worker key vault active'
      );
    }
    ApolloStore.emit('gateway');
    if (!quiet) showToast(isGuest ? `Edge Gateway GUEST (${st.gateway.providers.length} secrets · memory isolated)` : `Edge Gateway online (${st.gateway.providers.length} secrets)`);
    if (!isGuest && d?.home_city && !localStorage.getItem(LS.CITY) && typeof WeatherPollutionService !== 'undefined') {
      WeatherPollutionService.setCityByName(d.home_city).catch(() => {});
    }
    if (st.gateway.calendarEnabled && typeof CalendarFeedService !== 'undefined') {
      CalendarFeedService.fetchFeed(true).catch(() => {});
    }
    if (st.gateway.kvEnabled && !isGuest) syncMemory('pull').catch(() => {});
  }

  let pingInFlight = null;
  async function ping(quiet = true) {
    if (pingInFlight) return pingInFlight;
    const st = ApolloStore.get();
    const url = st.config.gatewayUrl;
    if (!url) {
      let rawStored = '';
      try { rawStored = (localStorage.getItem(LS.GATEWAY_URL) || '').trim(); } catch (_) {}
      const errReason = ConfigLoader.lastError || (rawStored && !/^https?:\/\//i.test(rawStored) ? 'Missing https://' : '');
      st.gateway = { online: false, kvEnabled: false, calendarEnabled: false, aiEnabled: false, ttsEnabled: false, guest: false, providers: [], lastError: errReason };
      ApolloStore.emit('gateway');
      return false;
    }
    pingInFlight = (async () => {
      try {
        const res = await fetchWithTimeout(`${url}/api/status`, { method: 'GET', headers: authHeaders() }, 5000);
        if (!res.ok) {
          const errLabel = (res.status === 401 || res.status === 403) ? `HTTP ${res.status} Invalid Token` : `HTTP ${res.status}`;
          st.gateway = { online: false, kvEnabled: false, calendarEnabled: false, aiEnabled: false, ttsEnabled: false, guest: false, providers: [], lastError: errLabel };
          ApolloStore.emit('gateway');
          return false;
        }
        const d = await res.json();
        applyStatusData(d, quiet);
        return true;
      } catch (e) {
        const msg = e?.message || '';
        const errLabel = (typeof navigator !== 'undefined' && navigator.onLine === false)
          ? 'Network offline'
          : (e?.name === 'AbortError'
              ? 'Timeout (5s)'
              : (/Failed to fetch|NetworkError|CORS/i.test(msg) ? 'CORS / Network blocked' : (msg || 'unreachable')));
        st.gateway = { online: false, kvEnabled: false, calendarEnabled: false, aiEnabled: false, ttsEnabled: false, guest: false, providers: [], lastError: errLabel };
        ApolloStore.emit('gateway');
        return false;
      } finally {
        pingInFlight = null;
      }
    })();
    return pingInFlight;
  }

  async function search(query, signal = null) {
    const st = ApolloStore.get();
    if (!st.config.gatewayUrl) return null;
    try {
      const res = await fetchWithTimeout(`${st.config.gatewayUrl}/api/search`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ query })
      }, 12000, signal);
      if (!res.ok) return null;
      const d = await res.json();
      return d && d.ok && d.text ? d : null;
    } catch (_) { return null; }
  }

  async function browse(url, signal = null) {
    const st = ApolloStore.get();
    if (!st.config.gatewayUrl || !url) return null;
    try {
      const res = await fetchWithTimeout(`${st.config.gatewayUrl}/api/browse`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ url })
      }, 14000, signal);
      if (!res.ok) return null;
      const d = await res.json();
      return d && d.ok && d.text ? d : null;
    } catch (_) { return null; }
  }

  async function ask(payload, timeoutMs = 11000, signal = null) {
    const st = ApolloStore.get();
    if (!st.config.gatewayUrl) return null;
    try {
      return await fetchWithTimeout(`${st.config.gatewayUrl}/api/ask`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify(payload)
      }, timeoutMs, signal);
    } catch (_) { return null; }
  }

  async function proxyLLM(url, headers, body, timeoutMs = 12000, signal = null) {
    const st = ApolloStore.get();
    if (!st.config.gatewayUrl) return null;
    try {
      return await fetchWithTimeout(`${st.config.gatewayUrl}/api/proxy`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ url, headers, body })
      }, timeoutMs, signal);
    } catch (_) { return null; }
  }

  async function tts(text, voice = 'Zubenelgenubi', signal = null) {
    const st = ApolloStore.get();
    if (!st.config.gatewayUrl) return null;
    try {
      const res = await fetchWithTimeout(`${st.config.gatewayUrl}/api/tts`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ text, voice })
      }, 9500, signal);
      if (!res.ok) return null;
      const d = await res.json();
      return (d && d.ok && d.data) ? d : null;
    } catch (_) { return null; }
  }

  async function syncMemory(mode = 'both') {
    const st = ApolloStore.get();
    if (!st.config.gatewayUrl || st.gateway.guest || !st.gateway.kvEnabled) return false;
    try {
      if (mode === 'pull' || mode === 'both') {
        const res = await fetchWithTimeout(`${st.config.gatewayUrl}/api/memory`, {
          method: 'GET', headers: authHeaders()
        }, 4500);
        if (res.ok) {
          const d = await res.json();
          ApolloStore.setRemoteSyncFlag(true);
          try {
            if (d && d.memory) MasterMemoryEngine.mergeSyncPayload(d.memory);
            const mergeById = (curArr, remArr) => {
              const map = new Map((curArr || []).map((x) => [String(x.id), x]));
              let changed = false;
              for (const item of (Array.isArray(remArr) ? remArr : [])) {
                if (!item || item.id == null) continue;
                const k = String(item.id);
                const cur = map.get(k);
                if (!cur || Number(item.updatedAt || 0) > Number(cur.updatedAt || 0)) {
                  map.set(k, item);
                  changed = true;
                }
              }
              return changed ? [...map.values()] : null;
            };
            const nextTasks = mergeById(st.tasks, d.tasks);
            if (nextTasks) { st.tasks = nextTasks.slice(0, 50); ApolloStore.saveTasks(); }
            const nextRems = mergeById(st.reminders, d.reminders);
            if (nextRems) { st.reminders = nextRems.slice(0, 50); ApolloStore.saveReminders(); }
            const nextAlarms = mergeById(st.alarms, d.alarms);
            if (nextAlarms) { st.alarms = nextAlarms.slice(0, 30); ApolloStore.saveAlarms(); }
            if (Array.isArray(d.tasksV2) && typeof TaskV2Engine !== 'undefined' && TaskV2Engine.mergeRemote) {
              TaskV2Engine.mergeRemote(d.tasksV2);
            }
            if ((Array.isArray(d.cognitiveNodes) || Array.isArray(d.cognitiveEdges)) && typeof CognitiveGraphEngine !== 'undefined' && CognitiveGraphEngine.mergeRemote) {
              CognitiveGraphEngine.mergeRemote(d.cognitiveNodes || [], d.cognitiveEdges || []);
            }
            if (Array.isArray(d.milestones) && typeof MilestoneEngine !== 'undefined' && MilestoneEngine.setAll) {
              MilestoneEngine.setAll(d.milestones);
            }
            if (Array.isArray(d.scratchpad) && typeof ScratchpadEngine !== 'undefined' && ScratchpadEngine.setAll) {
              ScratchpadEngine.setAll(d.scratchpad);
            }
            if (d.studyStats && typeof StudyStats !== 'undefined' && StudyStats.importData) {
              StudyStats.importData(d.studyStats);
            }
            if (d.vaultPrefs && typeof d.vaultPrefs === 'object') {
              if (d.vaultPrefs.city && !localStorage.getItem(LS.CITY)) {
                st.config.city = String(d.vaultPrefs.city);
                localStorage.setItem(LS.CITY, st.config.city);
              }
              if (d.vaultPrefs.voicePreset && !localStorage.getItem(LS.VOICE_PRESET)) {
                st.config.voicePreset = String(d.vaultPrefs.voicePreset);
                localStorage.setItem(LS.VOICE_PRESET, st.config.voicePreset);
              }
            }
          } finally {
            ApolloStore.setRemoteSyncFlag(false);
          }
        }
      }
      if (mode === 'push' || mode === 'both') {
        const cg = typeof CognitiveGraphEngine !== 'undefined' ? CognitiveGraphEngine.getAll() : { nodes: [], edges: [] };
        await fetchWithTimeout(`${st.config.gatewayUrl}/api/memory`, {
          method: 'POST', headers: authHeaders(),
          body: JSON.stringify({
            memory: MasterMemoryEngine.exportSyncPayload(),
            tasks: st.tasks.slice(0, 50),
            tasksV2: (st.tasksV2 || []).slice(0, 200),
            cognitiveNodes: (cg.nodes || []).slice(0, 120),
            cognitiveEdges: (cg.edges || []).slice(0, 250),
            reminders: st.reminders.slice(0, 50),
            alarms: st.alarms.slice(0, 30),
            milestones: typeof MilestoneEngine !== 'undefined' ? MilestoneEngine.getAll().slice(0, 25) : [],
            scratchpad: typeof ScratchpadEngine !== 'undefined' ? ScratchpadEngine.list().slice(0, 40) : [],
            studyStats: typeof StudyStats !== 'undefined' ? StudyStats.exportData() : { days: {}, subjects: {} },
            vaultPrefs: { city: st.config.city, voicePreset: st.config.voicePreset, updatedAt: Date.now() }
          })
        }, 4500);
      }
      return true;
    } catch (_) { return false; }
  }

  function init() {
    if (ApolloStore.get().config.gatewayUrl) ping(true);
  }

  return { init, ping, applyStatusPayload: applyStatusData, search, browse, ask, tts, proxyLLM, syncMemory };
})();

/* =========================================================================
   APOLLO BOOT GUARD — 4-Stage Fault-Isolated Startup & Self-Healing Watchdog
   ========================================================================= */
const ApolloBootGuard = (() => {
  let booted = false;
  let watchdogTimer = null;
  const status = {
    stage1: 'pending',
    stage2: 'pending',
    stage3: 'pending',
    stage4: 'pending',
    swRegistered: false,
    bootedAt: 0,
    lastReconnectAt: 0
  };

  function safeRun(name, fn) {
    try {
      if (typeof fn === 'function') fn();
      return true;
    } catch (e) {
      try { showToast(`${name} error: ${(e && e.message) ? e.message.slice(0, 50) : e}`); } catch (_) {}
      return false;
    }
  }

  function registerServiceWorker() {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const isSwProtocol = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (!isSwProtocol) return;
    try {
      navigator.serviceWorker.register('./sw.js').then(() => {
        status.swRegistered = true;
      }).catch(() => {});
    } catch (_) {}
  }

  async function runReconnectCheck() {
    if (typeof ApolloConnectivity === 'undefined') return;
    const prev = ApolloConnectivity.getState();
    const next = await ApolloConnectivity.probeOnce().catch(() => prev);
    if (next !== 'OFFLINE') {
      status.lastReconnectAt = Date.now();
      if (typeof CloudGateway !== 'undefined' && ApolloStore.get().config.gatewayUrl && !ApolloStore.get().gateway.online) {
        CloudGateway.ping(true).catch(() => {});
      }
      if (typeof SyncOutboxEngine !== 'undefined') SyncOutboxEngine.flush();
      if (next === 'ONLINE_CLOUD' && typeof ApolloOfflineQueue !== 'undefined') ApolloOfflineQueue.flush();
    }
  }

  function boot() {
    if (booted) return status;
    booted = true;
    status.bootedAt = Date.now();

    // Stage 1 (0ms — Sync): Config hash parse/normalization & Service Worker registration
    safeRun('ConfigLoader', () => ConfigLoader.init(ApolloStore.get().config));
    registerServiceWorker();
    status.stage1 = 'ok';

    // Stage 2 (10ms — Sync): Immediate Always-On Clock & Saved Layout paint (never auto-locks sleep)
    const runStage2 = () => {
      safeRun('Layout', () => {
        if (typeof CustomLayoutEngine !== 'undefined') CustomLayoutEngine.apply();
      });
      safeRun('Theme', () => {
        if (typeof TimeThemeEngine !== 'undefined') TimeThemeEngine.apply();
      });
      safeRun('Clock', () => {
        if (typeof FlipClockRenderer !== 'undefined') FlipClockRenderer.init();
      });
      safeRun('LivingSky', () => {
        if (typeof LivingSkyRenderer !== 'undefined') LivingSkyRenderer.init();
      });
      safeRun('ThinkingAnim', () => {
        if (typeof ThinkingAnimEngine !== 'undefined') ThinkingAnimEngine.sync(ApolloStore.get().mode);
      });
      safeRun('Rail', () => {
        if (typeof renderWhisperRail === 'function') renderWhisperRail();
      });
      safeRun('Glance', () => {
        if (typeof GlanceRail !== 'undefined') GlanceRail.refresh();
      });
      safeRun('Location', () => LocationEngine.refreshCoarseLocation());
      safeRun('TasksV2', () => {
        if (typeof TaskV2Engine !== 'undefined') TaskV2Engine.migrateLegacyOnce();
      });
      safeRun('Settings', () => {
        if (typeof DiagnosticDrawer !== 'undefined') DiagnosticDrawer.init();
      });
      safeRun('Privacy', () => {
        if (typeof PrivacyEngine !== 'undefined') PrivacyEngine.init();
      });
      safeRun('Battery', () => {
        if (typeof BatteryStrip !== 'undefined') BatteryStrip.init();
      });
      safeRun('WakeLock', () => {
        if (typeof WakeLockManager !== 'undefined') WakeLockManager.init();
      });
      safeRun('DimmerSync', () => {
        if (typeof syncScreenDimmer === 'function') syncScreenDimmer();
      });
      status.stage2 = 'ok';
    };
    runStage2();

    // Stage 3 (50ms — Parallel Async, 5s Timeout): Gateway /api/status + Weather/AQI + Calendar + Bridge + Voice
    setTimeout(() => {
      Promise.allSettled([
        Promise.resolve().then(() => { if (typeof ApolloConnectivity !== 'undefined') ApolloConnectivity.init(); }),
        Promise.resolve().then(() => CloudGateway.init()),
        Promise.resolve().then(() => { if (typeof WeatherPollutionService !== 'undefined') WeatherPollutionService.init(); }),
        Promise.resolve().then(() => { if (typeof CalendarFeedService !== 'undefined') CalendarFeedService.init(); }),
        Promise.resolve().then(() => LaptopBridge.init()),
        Promise.resolve().then(() => { if (typeof VoiceEngine !== 'undefined') VoiceEngine.init(); }),
        Promise.resolve().then(() => SyncOutboxEngine.scheduleNext())
      ]).then(() => {
        status.stage3 = 'ok';
      });
    }, 50);

    // Stage 4 (Self-Healing Reconnect): Re-probe /api/status on 'online' or every 60s when OFFLINE
    window.addEventListener('online', () => { runReconnectCheck(); });
    if (!watchdogTimer) {
      watchdogTimer = setInterval(() => {
        if (typeof ApolloConnectivity !== 'undefined' && ApolloConnectivity.isOffline()) {
          runReconnectCheck();
        }
      }, 60000);
    }
    status.stage4 = 'armed';
    return status;
  }

  return {
    boot,
    runReconnectCheck,
    getStatus: () => ({ ...status })
  };
})();
window.ApolloBootGuard = ApolloBootGuard;

