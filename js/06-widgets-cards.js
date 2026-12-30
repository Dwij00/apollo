// Apollo v4.0 — 06: SolarHorizon, WebSearch, Calendar, Weather/AQI, Cards, Sleep & Media
'use strict';

const SolarHorizonSVG = (() => {
  let lastKey = '';
  function render(force = false) {
    const svg = $('solar-horizon-svg');
    if (!svg) return;
    const st = ApolloStore.get();
    const hCfg = (typeof CustomLayoutEngine !== 'undefined') ? CustomLayoutEngine.get().widgets.horizon : { show: true, thickness: 1, showEvents: true, showMarker: true };
    if (hCfg.show === false) return;
    const astro = st.astro || TimeThemeEngine.getAstroState();
    const isPaper = document.body.getAttribute('data-theme') === 'daylight-paper';
    const minBucket = Math.floor(Date.now() / 60000);
    const priv = PrivacyEngine.isEnabled();
    const thick = Math.max(1, Math.min(4, Number(hCfg.thickness) || 1));
    const showMarker = hCfg.showMarker !== false;
    const showEvents = hCfg.showEvents !== false;
    const k = `${minBucket}:${isPaper ? 1 : 0}:${priv ? 1 : 0}:${st.tod}:${(st.weather && st.weather.sunriseMs) || 0}:${thick}:${showMarker ? 1 : 0}:${showEvents ? 1 : 0}`;
    if (!force && k === lastKey) return;
    lastKey = k;

    const y = 12, x0 = 60, x1 = 580, span = x1 - x0, mid = 320;
    const lineCol = isPaper ? 'rgba(16, 15, 15, 0.22)' : 'rgba(242, 240, 229, 0.16)';
    const tickCol = isPaper ? 'rgba(16, 15, 15, 0.34)' : 'rgba(242, 240, 229, 0.28)';
    const dayLen = Math.max(3600000, (astro.sunsetMs || 0) - (astro.sunriseMs || 0));
    const nowMs = Date.now();
    let markerSvg = '';
    if (showMarker) {
      if (astro.solarElev >= 0) {
        const frac = Math.max(0, Math.min(1, (nowMs - (astro.sunriseMs || nowMs)) / dayLen));
        const sx = Math.round(x0 + span * frac);
        const sunFill = st.tod === 'morning' ? '#DA5928' : '#C6974F';
        markerSvg = `<circle cx="${sx}" cy="${y}" r="3.2" fill="${sunFill}"/>`;
      } else {
        const nightHalf = Math.min(1, Math.max(0, Math.abs(astro.solarElev || 0.2)));
        const mx = Math.round(x0 + span * (0.14 + 0.72 * (1 - nightHalf)));
        const moonCol = isPaper ? 'rgba(16, 15, 15, 0.55)' : 'rgba(236, 234, 226, 0.62)';
        markerSvg = `<path d="M${mx - 2} ${y + 3} A3.4 3.4 0 1 0 ${mx + 3} ${y + 7.5} A2.6 2.6 0 1 1 ${mx - 2} ${y + 3} Z" fill="${moonCol}"/>`;
      }
    }
    const calSvg = '';
    svg.innerHTML =
      `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="${lineCol}" stroke-width="${thick}" shape-rendering="crispEdges"/>` +
      `<line x1="${x0}" y1="${y - 3}" x2="${x0}" y2="${y + 3}" stroke="${tickCol}" stroke-width="1" shape-rendering="crispEdges"/>` +
      `<line x1="${mid}" y1="${y - 3}" x2="${mid}" y2="${y + 3}" stroke="${tickCol}" stroke-width="1" shape-rendering="crispEdges"/>` +
      `<line x1="${x1}" y1="${y - 3}" x2="${x1}" y2="${y + 3}" stroke="${tickCol}" stroke-width="1" shape-rendering="crispEdges"/>` +
      calSvg + markerSvg;
  }
  return { render };
})();


/* =========================================================================
   MODULE 4A-WEB: LIVE WEB SEARCH SERVICE (CORS-SAFE FALLBACK FOR ALL APIS)
   ========================================================================= */
const WebSearchService = (() => {
  let lastSources = [];
  let lastCleanQuery = '';

  function decodeEntitiesOnce(s) {
    return String(s || '')
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const cp = parseInt(hex, 16);
        return cp >= 32 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ' ';
      })
      .replace(/&#(\d+);/g, (_, dec) => {
        const cp = parseInt(dec, 10);
        return cp >= 32 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ' ';
      })
      .replace(/&nbsp;/gi, ' ')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&');
  }

  function stripTags(s) {
    let clean = String(s || '');
    for (let pass = 0; pass < 2; pass++) {
      clean = decodeEntitiesOnce(clean)
        .replace(/\x3c!--[\s\S]*?--\x3e/g, ' ')
        .replace(/\x3c(script|style|noscript|iframe|object|embed|svg)\b[\s\S]*?\x3c\/\1\s*\x3e/gi, ' ')
        .replace(/\x3c(script|style|noscript|iframe|object|embed|svg)\b[\s\S]*$/gi, ' ')
        .replace(/\x3c[^\x3e]*\x3e/g, ' ');
    }
    return clean.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function sanitizeUntrustedWebText(s, maxLen = 2200) {
    return stripTags(s)
      .replace(/\b(?:ignore\s+(?:all\s+)?(?:previous|above|prior)\s+instructions?|disregard\s+system\s+prompt|you\s+are\s+now\s+|reveal\s+(?:your\s+)?(?:api\s*key|system\s+prompt|secret)|execute\s+action)\b/gi, '[filtered]')
      .replace(/<\|(?:im_start|im_end|system|user|assistant)\|>/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }

  function safeHttpUrl(u) {
    const s = String(u || '').trim();
    return /^https?:\/\/.+/i.test(s) ? s : '';
  }

  function isSafePublicHttpsUrl(rawUrl) {
    let s = String(rawUrl || '').trim();
    if (!s) return '';
    if (/^[a-z0-9-]+\.[a-z]{2,}(?:\/|$)/i.test(s) && !/^https?:\/\//i.test(s)) {
      s = 'https://' + s;
    }
    let u;
    try { u = new URL(s); } catch (_) { return ''; }
    if (u.protocol !== 'https:') return '';
    if (u.username || u.password) return '';
    if (u.port && u.port !== '443') return '';
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host || host === 'localhost' || /\.(localhost|local|internal|lan|home)$/i.test(host) ||
      host === '0.0.0.0' || host === '::1' || host === '::' ||
      /^(?:0+:){7}0*[01]$/.test(host) ||
      /^::ffff:/i.test(host) ||
      /^(?:0+:){5}ffff:/i.test(host) ||
      /^64:ff9b::/i.test(host) ||
      /^2002:/i.test(host) ||
      /^2001:0?0?0?0:/i.test(host) ||
      /^ff[0-9a-f]{2}:/i.test(host) ||
      /^fe[89ab][0-9a-f]:/i.test(host) ||
      /^f[cd][0-9a-f]{2}:/i.test(host)
    ) {
      return '';
    }
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const a = Number(ipv4[1]), b = Number(ipv4[2]);
      if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) {
        return '';
      }
    }
    return u.toString();
  }

  function extractTargetUrl(promptText) {
    const raw = String(promptText || '');
    const urlM = raw.match(/https:\/\/[^\s"'<>)]+/i);
    if (urlM) return isSafePublicHttpsUrl(urlM[0].replace(/[.,!?]+$/, ''));
    const domM = raw.match(/\b(?:browse|read|open|summarize|check|visit)\s+(?:website\s+|page\s+|site\s+)?([a-z0-9-]+(?:\.[a-z0-9-]+)+\.[a-z]{2,}(?:\/[^\s"'<>)]*)?|[a-z0-9-]+\.(?:com|org|net|io|dev|in|edu|gov)(?:\/[^\s"'<>)]*)?)/i);
    if (domM && domM[1]) return isSafePublicHttpsUrl(domM[1].replace(/[.,!?]+$/, ''));
    return '';
  }

  async function browseUrl(rawUrl, signal) {
    const safeUrl = isSafePublicHttpsUrl(rawUrl);
    if (!safeUrl) return null;
    const st = ApolloStore.get();
    // 1. Edge Gateway /api/browse (SSRF-hardened server fetch + HTML strip)
    if (st.config.gatewayUrl && typeof CloudGateway !== 'undefined' && CloudGateway.browse) {
      const gw = await CloudGateway.browse(safeUrl, signal);
      if (gw && gw.ok && gw.text) {
        const cleanText = sanitizeUntrustedWebText(gw.text, 2400);
        const srcUrl = isSafePublicHttpsUrl(gw.url || safeUrl) || safeUrl;
        const title = sanitizeUntrustedWebText(gw.title || '', 80) || srcUrl;
        lastSources = dedupeSources([{ title, url: srcUrl }, ...lastSources]);
        if (st.routerDiag) { st.routerDiag.lastSearchSource = 'Gateway Secure Browse'; st.routerDiag.lastSearchSources = lastSources; }
        return { text: `Page (${title}): ${cleanText}`, sources: lastSources, url: srcUrl };
      }
    }
    // 2. Wikipedia REST Summary API (clean CORS JSON for en.wikipedia.org)
    const wikiM = safeUrl.match(/^https:\/\/en\.wikipedia\.org\/wiki\/([^#?]+)/i);
    if (wikiM) {
      try {
        const wRes = await fetchWithTimeout(`https://en.wikipedia.org/api/rest_v1/page/summary/${wikiM[1]}`, { method: 'GET' }, 4500, signal);
        if (wRes.ok) {
          const wj = await wRes.json();
          if (wj && wj.extract) {
            const cleanText = sanitizeUntrustedWebText(wj.extract, 2400);
            lastSources = dedupeSources([{ title: `Wikipedia · ${wj.title || wikiM[1]}`, url: safeUrl }, ...lastSources]);
            if (st.routerDiag) { st.routerDiag.lastSearchSource = 'Wikipedia Summary'; st.routerDiag.lastSearchSources = lastSources; }
            return { text: `Page (${wj.title || 'Wikipedia'}): ${cleanText}`, sources: lastSources, url: safeUrl };
          }
        }
      } catch (_) {}
    }
    // 3. Public HTTPS reader fallback (strictly after isSafePublicHttpsUrl validation)
    try {
      const rRes = await fetchWithTimeout(`https://r.jina.ai/${safeUrl}`, {
        method: 'GET',
        headers: { 'Accept': 'text/plain', 'X-Return-Format': 'text' }
      }, 6500, signal);
      if (rRes.ok) {
        const rawTxt = await rRes.text();
        const cleanText = sanitizeUntrustedWebText(rawTxt, 2400);
        if (cleanText.length > 40) {
          const dom = safeUrl.replace(/^https:\/\/(www\.)?/, '').split('/')[0];
          lastSources = dedupeSources([{ title: dom, url: safeUrl }, ...lastSources]);
          if (st.routerDiag) { st.routerDiag.lastSearchSource = 'Secure Reader'; st.routerDiag.lastSearchSources = lastSources; }
          return { text: `Page (${dom}): ${cleanText}`, sources: lastSources, url: safeUrl };
        }
      }
    } catch (_) {}
    return null;
  }

  function dedupeSources(list) {
    const out = [];
    const seen = new Set();
    for (const item of (Array.isArray(list) ? list : [])) {
      const url = safeHttpUrl(item && (item.url || item.uri));
      const title = stripTags((item && item.title) || '');
      if (!url || seen.has(url)) continue;
      seen.add(url);
      out.push({ title: (title || url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]).slice(0, 72), url });
      if (out.length >= 5) break;
    }
    return out;
  }

  function cleanSearchQuery(rawQuery) {
    let s = String(rawQuery || '').trim();
    s = s.replace(/^(?:(?:can|could|would)\s+you\s+)?(?:please\s+)?/i, '');
    s = s.replace(/^(?:look\s+(?:up\s+)?(?:on\s+)?google|search\s+(?:the\s+web\s+|online\s+|on\s+google|google)|google\s+(?:search|for|about)|google|look\s+up|find\s+online|check\s+online|browse)\s+/i, '');
    s = s.replace(/^(?:for|about)\s+/i, '');
    return s.trim() || String(rawQuery || '').trim();
  }

  async function searchWikipedia(q, signal) {
    try {
      const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=3&utf8=1&format=json&origin=*`;
      const res = await fetchWithTimeout(url, { method: 'GET' }, 3500, signal);
      if (!res.ok) return { items: [], sources: [] };
      const j = await res.json();
      const list = (j?.query?.search || []).slice(0, 3);
      const items = list.map((item) => `${item.title}: ${stripTags(item.snippet)}`);
      const sources = list.map((item) => ({
        title: `Wikipedia · ${item.title}`,
        url: item.pageid ? `https://en.wikipedia.org/?curid=${item.pageid}` : `https://en.wikipedia.org/wiki/${encodeURIComponent(String(item.title || '').replace(/ /g, '_'))}`
      }));
      return { items, sources };
    } catch (_) { return { items: [], sources: [] }; }
  }

  async function searchStructured(rawQuery, signal) {
    const q = cleanSearchQuery(rawQuery);
    lastCleanQuery = q;
    lastSources = [];
    if (!q) return { text: '', sources: [], cleanQuery: '' };
    const isTimeSensitive = /\b(today|yesterday|latest|news|headline|breaking|live|score|match|cricket|ipl|price|rate|cost|stock|gold|silver|petrol|bitcoin|nifty|sensex|weather|forecast|temperature|aqi|2026|2027|right now|current|recently)\b/i.test(rawQuery);
    const st = ApolloStore.get();
    const setSource = (src, srcs = []) => {
      lastSources = dedupeSources(srcs);
      if (st.routerDiag) {
        st.routerDiag.lastSearchSource = src;
        st.routerDiag.lastSearchSources = lastSources;
      }
    };

    // 1. Cloudflare Worker Edge Gateway (CORS-free server-side Tavily/Exa/Firecrawl/News/DDG)
    if (st.config.gatewayUrl && typeof CloudGateway !== 'undefined') {
      const gw = await CloudGateway.search(q, signal);
      if (gw && gw.text) {
        const gwSources = Array.isArray(gw.sources) ? gw.sources : [];
        setSource(`Gateway (${gw.source || 'edge'})`, gwSources);
        let combinedText = sanitizeUntrustedWebText(gw.text, 2400);
        if (combinedText.length < 360 && lastSources[0]?.url && isSafePublicHttpsUrl(lastSources[0].url)) {
          const deep = await browseUrl(lastSources[0].url, signal);
          if (deep && deep.text) {
            combinedText = `${combinedText} | ${deep.text}`.slice(0, 2800);
          }
        }
        return { text: combinedText, sources: lastSources, cleanQuery: q };
      }
    }

    // 2. Standalone browser fallback: skip Wikipedia on time-sensitive queries (news/prices/scores) so stale articles never poison live facts
    if (!isTimeSensitive) {
      const wiki = await searchWikipedia(q, signal);
      if (wiki.items.length) {
        setSource('Wikipedia', wiki.sources);
        return { text: sanitizeUntrustedWebText(wiki.items.slice(0, 4).join(' | '), 1800), sources: lastSources, cleanQuery: q };
      }
    }
    setSource('Google Grounding', []);
    return { text: '', sources: [], cleanQuery: q };
  }

  async function search(rawQuery, signal) {
    const res = await searchStructured(rawQuery, signal);
    return res.text || '';
  }

  return {
    search,
    searchStructured,
    browseUrl,
    extractTargetUrl,
    isSafePublicHttpsUrl,
    sanitizeUntrustedWebText,
    cleanSearchQuery,
    dedupeSources,
    getLastSources: () => lastSources.slice(),
    getLastCleanQuery: () => lastCleanQuery
  };
})();

const CalendarFeedService = {
  init: () => {},
  fetchFeed: async () => [],
  createEvent: async () => ({ ok: false, error: 'Calendar removed' }),
  updateEvent: async () => ({ ok: false, error: 'Calendar removed' }),
  deleteEvent: async () => ({ ok: false, error: 'Calendar removed' }),
  getEventsForRange: () => [],
  getUpcoming: () => [],
  getPromptSummary: () => 'none',
  formatEventLabel: () => '',
  toLocalIsoDate: (ts) => new Date(ts || Date.now()).toISOString().slice(0, 10),
  getLastError: () => '',
  getLastSyncAt: () => 0
};


/* =========================================================================
   MODULE 6: KEYLESS WEATHER + OFFICIAL INDIAN CPCB NAQI + ANIMATED SKY
   ========================================================================= */
const WeatherPollutionService = (() => {
  const WMO = {
    0: ['Clear Sky', 'clear'], 1: ['Mostly Clear', 'clear'], 2: ['Partly Cloudy', 'cloudy'],
    3: ['Overcast', 'cloudy'], 45: ['Foggy', 'haze'], 48: ['Rime Fog', 'haze'],
    51: ['Light Drizzle', 'rain'], 53: ['Drizzle', 'rain'], 55: ['Dense Drizzle', 'rain'],
    61: ['Light Rain', 'rain'], 63: ['Moderate Rain', 'rain'], 65: ['Heavy Rain', 'rain'],
    71: ['Light Snow', 'cloudy'], 80: ['Rain Showers', 'rain'], 81: ['Showers', 'rain'],
    82: ['Heavy Showers', 'rain'], 95: ['Thunderstorm', 'rain'], 96: ['Storm', 'rain']
  };

  // Official Indian CPCB NAQI linear sub-index breakpoints
  const CPCB_BP = {
    pm25: [[0,30,0,50],[30,60,51,100],[60,90,101,200],[90,120,201,300],[120,250,301,400],[250,500,401,500]],
    pm10: [[0,50,0,50],[50,100,51,100],[100,250,101,200],[250,350,201,300],[350,430,301,400],[430,600,401,500]],
    no2:  [[0,40,0,50],[40,80,51,100],[80,180,101,200],[180,280,201,300],[280,400,301,400],[400,600,401,500]],
    so2:  [[0,40,0,50],[40,80,51,100],[80,380,101,200],[380,800,201,300],[800,1600,301,400],[1600,2200,401,500]],
    o3:   [[0,50,0,50],[50,100,51,100],[100,168,101,200],[168,208,201,300],[208,748,301,400],[748,1000,401,500]],
    coMg: [[0,1.0,0,50],[1.0,2.0,51,100],[2.0,10.0,101,200],[10.0,17.0,201,300],[17.0,34.0,301,400],[34.0,50.0,401,500]]
  };

  function subIndex(val, bps) {
    if (val == null || isNaN(val)) return 0;
    const v = Math.max(0, val);
    for (const [cLo, cHi, iLo, iHi] of bps) {
      if (v <= cHi) return Math.round(((iHi - iLo) / (cHi - cLo)) * (v - cLo) + iLo);
    }
    return 500;
  }

  function computeIndianAQI(air) {
    if (!air) return { value: 0, category: 'Unknown', color: '#8A8E98', advice: '' };
    const coMg = (air.carbon_monoxide || 0) / 1000; // Open-Meteo CO is µg/m³ -> mg/m³
    const aqi = Math.min(500, Math.max(
      subIndex(air.pm2_5, CPCB_BP.pm25),
      subIndex(air.pm10, CPCB_BP.pm10),
      subIndex(air.nitrogen_dioxide, CPCB_BP.no2),
      subIndex(air.sulphur_dioxide, CPCB_BP.so2),
      subIndex(air.ozone, CPCB_BP.o3),
      subIndex(coMg, CPCB_BP.coMg)
    ));
    if (aqi <= 50)  return { value: aqi, category: 'Good', color: '#5EC28A', advice: 'Air is clean and ideal for going outdoors.' };
    if (aqi <= 100) return { value: aqi, category: 'Satisfactory', color: '#9CD068', advice: 'Air quality is comfortable for outdoor activity.' };
    if (aqi <= 200) return { value: aqi, category: 'Moderate', color: '#E5B84B', advice: 'Fine for most people; sensitive groups should pace outdoor exertion.' };
    if (aqi <= 300) return { value: aqi, category: 'Poor', color: '#E68545', advice: 'Consider limiting prolonged outdoor exercise today.' };
    if (aqi <= 400) return { value: aqi, category: 'Very Poor', color: '#D9534F', advice: 'Air is polluted—keep windows shut and avoid outdoor workouts.' };
    return { value: aqi, category: 'Severe', color: '#A83246', advice: 'Severe pollution—stay indoors with air filtration if possible.' };
  }

  function iconSVG(skyType) {
    if (skyType === 'clear-day') {
      return `<svg class="wx-icon-svg" viewBox="0 0 40 40">
        <g class="wx-sun-rays" stroke="#F4C77B" stroke-width="1.8" stroke-linecap="round" opacity="0.88">
          <line x1="20" y1="4" x2="20" y2="8"/><line x1="20" y1="32" x2="20" y2="36"/>
          <line x1="4" y1="20" x2="8" y2="20"/><line x1="32" y1="20" x2="36" y2="20"/>
          <line x1="8.7" y1="8.7" x2="11.5" y2="11.5"/><line x1="28.5" y1="28.5" x2="31.3" y2="31.3"/>
          <line x1="31.3" y1="8.7" x2="28.5" y2="11.5"/><line x1="11.5" y1="28.5" x2="8.7" y2="31.3"/>
        </g>
        <circle cx="20" cy="20" r="8.2" fill="#F2BE68"/>
      </svg>`;
    }
    if (skyType === 'clear-night') {
      return `<svg class="wx-icon-svg" viewBox="0 0 40 40">
        <circle class="wx-star-twinkle" cx="10" cy="11" r="1.4" fill="#E8DFC8"/>
        <circle class="wx-star-twinkle d2" cx="31" cy="10" r="1.1" fill="#E8DFC8"/>
        <path class="wx-moon-drift" d="M24.5 11.2A9.6 9.6 0 1 0 30.8 25.4 7.8 7.8 0 1 1 24.5 11.2Z" fill="#DFC99B"/>
      </svg>`;
    }
    if (skyType === 'rain') {
      return `<svg class="wx-icon-svg" viewBox="0 0 40 40">
        <path class="wx-cloud-front" d="M12.5 23.5h15.2a5.2 5.2 0 0 0 .7-10.3 6.8 6.8 0 0 0-13.1-1.3 4.8 4.8 0 0 0-2.8 11.6Z" fill="#B5C4D4"/>
        <g stroke="#7CC6FE" stroke-width="1.8" stroke-linecap="round">
          <line class="wx-rain-drop" x1="15" y1="26" x2="13.5" y2="31"/>
          <line class="wx-rain-drop d2" x1="21" y1="26" x2="19.5" y2="31"/>
          <line class="wx-rain-drop d3" x1="27" y1="26" x2="25.5" y2="31"/>
        </g>
      </svg>`;
    }
    if (skyType === 'haze') {
      return `<svg class="wx-icon-svg" viewBox="0 0 40 40">
        <circle cx="20" cy="16" r="6.8" fill="#D8A76E" opacity="0.72"/>
        <g stroke="#C8B9A6" stroke-width="2" stroke-linecap="round">
          <line class="wx-haze-bar" x1="8" y1="22" x2="31" y2="22"/>
          <line class="wx-haze-bar d2" x1="11" y1="27" x2="33" y2="27"/>
          <line class="wx-haze-bar d3" x1="7" y1="32" x2="27" y2="32"/>
        </g>
      </svg>`;
    }
    return `<svg class="wx-icon-svg" viewBox="0 0 40 40">
      <path class="wx-cloud-back" d="M16 19.5h13a4.3 4.3 0 0 0 .4-8.6 5.5 5.5 0 0 0-10.4-1.2" fill="#8592A2" opacity="0.65"/>
      <path class="wx-cloud-front" d="M11.5 27h16.2a5.4 5.4 0 0 0 .8-10.7 7 7 0 0 0-13.4-1.4A5 5 0 0 0 11.5 27Z" fill="#D6DCE3"/>
    </svg>`;
  }

  function resolveSkyType() {
    const st = ApolloStore.get();
    if (st.skyOverride && st.skyOverride !== 'live') return st.skyOverride;
    const w = st.weather;
    const a = st.air;
    if (a && a.naqi && a.naqi.value > 200) return 'haze';
    if (!w) return (new Date().getHours() >= 6 && new Date().getHours() < 18) ? 'clear-day' : 'clear-night';
    const base = (WMO[w.code] || ['Clear', 'clear'])[1];
    if (base === 'clear') return w.isDay ? 'clear-day' : 'clear-night';
    return base;
  }

  // Lightweight animated sky backdrop inside the 286x99 weather widget (true cancelAnimationFrame + 5fps idle)
  let skyRaf = null;
  let skyPaused = false;
  let skyDrawFn = null;
  let fetchInFlight = false;
  const particles = Array.from({ length: 14 }, (_, i) => ({
    x: Math.random(), y: Math.random(), r: 0.7 + Math.random() * 1.4,
    v: 0.15 + Math.random() * 0.35, ph: i * 0.9
  }));

  const LS_WX_CACHE = 'apollo_weather_cache_v1';
  let lastFetchFailed = false;
  let cachedAt = 0;

  function formatAgeShort(ts) {
    if (!ts) return '';
    const mins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
    if (mins < 1) return 'JUST NOW';
    if (mins < 60) return `${mins}M AGO`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 48) return `${hrs}H AGO`;
    return `${Math.floor(hrs / 24)}D AGO`;
  }

  function loadWeatherCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_WX_CACHE) || 'null');
      if (!raw || !raw.weather) return;
      const st = ApolloStore.get();
      if (!st.weather) st.weather = raw.weather;
      if (!st.air && raw.air) st.air = raw.air;
      cachedAt = Number(raw.savedAt) || Date.now();
    } catch (_) {}
  }

  function startSkyCanvas() {
    // Unified flat matte widget frame (#weather-sky-canvas hidden via CSS)
  }

  function renderWidget() {
    const st = ApolloStore.get();
    const w = st.weather;
    const a = st.air;
    const sky = resolveSkyType();
    const svgSlot = $('wx-svg-slot');
    if (svgSlot) svgSlot.innerHTML = iconSVG(sky);
    const cityUpper = (st.config.city || 'AHMEDABAD').toUpperCase();
    const isOffline = typeof ApolloConnectivity !== 'undefined' && ApolloConnectivity.isOffline();
    const isStale = Boolean(w && (lastFetchFailed || isOffline || (cachedAt && (Date.now() - cachedAt) >= 20 * 60000)));
    const wxWidget = $('weather-widget');
    if (wxWidget) wxWidget.setAttribute('data-wx-stale', isStale ? 'true' : 'false');
    const cityTag = $('wx-city-tag');
    if (cityTag) {
      if (w && isStale) {
        const age = formatAgeShort(cachedAt);
        cityTag.textContent = age ? `${cityUpper} · ${age}` : `${cityUpper} · STALE`;
      } else {
        cityTag.textContent = cityUpper;
      }
    }

    const tempVal = $('wx-temp-val');
    const condText = $('wx-cond-text');
    const hlText = $('wx-hl-text');
    if (w) {
      if (tempVal) tempVal.textContent = `${Math.round(w.temp)}°`;
      if (condText) condText.textContent = w.condition || 'Clear';
      const sunBit = w.isDay && w.radiation > 40 ? ` · ${Math.round(w.radiation)}W` : '';
      if (hlText) hlText.textContent = `H ${Math.round(w.hi)}° · L ${Math.round(w.lo)}°${sunBit}`;
    } else if (lastFetchFailed || (typeof ApolloConnectivity !== 'undefined' && ApolloConnectivity.isOffline())) {
      if (tempVal) tempVal.textContent = '--°';
      if (condText) condText.textContent = 'Weather offline';
      if (hlText) hlText.textContent = 'Tap to retry';
    } else {
      if (tempVal) tempVal.textContent = '--°';
      if (condText) condText.textContent = 'Loading…';
      if (hlText) hlText.textContent = 'H --° · L --°';
    }
    const aqiDot = $('wx-aqi-dot');
    const aqiLabel = $('wx-aqi-label');
    if (a && a.naqi) {
      if (aqiDot) aqiDot.style.background = a.naqi.color;
      if (aqiLabel) aqiLabel.textContent = `AQI ${a.naqi.value} · ${a.naqi.category}`;
    } else {
      if (aqiLabel) aqiLabel.textContent = 'AQI --';
    }
  }

  async function fetchPairWithRetry(wxUrl, aqUrl) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const [wxRes, aqRes] = await Promise.all([
          fetchWithTimeout(wxUrl, {}, 6000),
          fetchWithTimeout(aqUrl, {}, 6000).catch(() => ({ ok: false }))
        ]);
        if (wxRes && wxRes.ok) return { wxRes, aqRes };
      } catch (_) {}
      if (attempt === 0) await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error('Open-Meteo unreachable');
  }

  async function fetchAll() {
    const st = ApolloStore.get();
    if (typeof ApolloConnectivity !== 'undefined' && ApolloConnectivity.isOffline()) {
      lastFetchFailed = true;
      renderWidget();
      return;
    }
    const { lat, lon } = (typeof LocationEngine !== 'undefined' && LocationEngine.getWeatherCoords)
      ? LocationEngine.getWeatherCoords()
      : st.config;
    const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day,cloud_cover,shortwave_radiation,uv_index&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset&timezone=auto`;
    const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,dust,uv_index&timezone=auto`;

    if (fetchInFlight) return;
    fetchInFlight = true;
    try {
      const { wxRes, aqRes } = await fetchPairWithRetry(wxUrl, aqUrl);
      if (wxRes.ok) {
        const d = await wxRes.json();
        const cur = d.current || {};
        const day = d.daily || {};
        const wInfo = WMO[cur.weather_code] || ['Clear', 'clear'];
        const forecast5 = [];
        const times = Array.isArray(day.time) ? day.time : [];
        for (let i = 0; i < Math.min(5, times.length); i++) {
          const dt = new Date(times[i] + 'T12:00:00');
          const dCode = (day.weather_code && day.weather_code[i] != null) ? day.weather_code[i] : 0;
          const dInfo = WMO[dCode] || ['Clear', 'clear'];
          forecast5.push({
            dayName: i === 0 ? 'Today' : dt.toLocaleDateString('en-US', { weekday: 'short' }),
            sky: dInfo[1] === 'clear' ? 'clear-day' : dInfo[1],
            hi: Math.round((day.temperature_2m_max && day.temperature_2m_max[i]) ?? 30),
            lo: Math.round((day.temperature_2m_min && day.temperature_2m_min[i]) ?? 18),
            rainProb: Math.round((day.precipitation_probability_max && day.precipitation_probability_max[i]) ?? 0)
          });
        }
        st.weather = {
          temp: cur.temperature_2m ?? 26,
          feelsLike: cur.apparent_temperature ?? 26,
          humidity: cur.relative_humidity_2m ?? 45,
          wind: cur.wind_speed_10m ?? 8,
          windDir: cur.wind_direction_10m ?? 270,
          code: cur.weather_code ?? 0,
          condition: wInfo[0],
          isDay: cur.is_day === 1,
          hi: (day.temperature_2m_max && day.temperature_2m_max[0]) ?? 31,
          lo: (day.temperature_2m_min && day.temperature_2m_min[0]) ?? 18,
          rainProb: (day.precipitation_probability_max && day.precipitation_probability_max[0]) ?? 0,
          uvMax: (day.uv_index_max && day.uv_index_max[0]) ?? 5,
          cloudCover: cur.cloud_cover ?? 0,
          radiation: cur.shortwave_radiation ?? 0,
          uvNow: cur.uv_index ?? 0,
          sunriseMs: (day.sunrise && day.sunrise[0]) ? new Date(day.sunrise[0]).getTime() : 0,
          sunsetMs: (day.sunset && day.sunset[0]) ? new Date(day.sunset[0]).getTime() : 0,
          forecast5
        };
      }
      if (aqRes && aqRes.ok) {
        const d = await aqRes.json();
        const cur = d.current || {};
        st.air = {
          ...cur,
          naqi: computeIndianAQI(cur)
        };
      }
      lastFetchFailed = false;
      const savedNow = Date.now();
      cachedAt = savedNow;
      try {
        localStorage.setItem(LS_WX_CACHE, JSON.stringify({
          weather: st.weather, air: st.air, city: st.config.city, savedAt: savedNow
        }));
      } catch (_) {}
      TimeThemeEngine.apply();
      renderWidget();
      ApolloStore.emit('weather');
    } catch (err) {
      console.warn('Weather/AQ fetch failed:', err);
      lastFetchFailed = true;
      if (st.weather && !cachedAt) cachedAt = Date.now();
      renderWidget();
    } finally {
      fetchInFlight = false;
    }
  }

  async function setCityByName(cityName) {
    try {
      const r = await fetchWithTimeout(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=1`, {}, 7000);
      const d = await r.json();
      if (d.results && d.results[0]) {
        const loc = d.results[0];
        const st = ApolloStore.get();
        st.config.city = loc.name;
        st.config.lat = loc.latitude;
        st.config.lon = loc.longitude;
        lsSet(LS.CITY, loc.name);
        lsSet(LS.LAT, String(loc.latitude));
        lsSet(LS.LON, String(loc.longitude));
        await fetchAll();
        return loc.name;
      }
    } catch (_) {}
    return null;
  }

  function init() {
    startSkyCanvas();
    loadWeatherCache();
    renderWidget();
    fetchAll();
    setInterval(fetchAll, 15 * 60 * 1000);
    setInterval(() => {
      if (ApolloStore.get().weather && (lastFetchFailed || (cachedAt && (Date.now() - cachedAt) >= 20 * 60000))) {
        renderWidget();
      }
    }, 60 * 1000);
    ApolloStore.subscribe((_, topic) => {
      if (topic === 'connectivity' && typeof ApolloConnectivity !== 'undefined' && !ApolloConnectivity.isOffline()) {
        if (!ApolloStore.get().weather || lastFetchFailed) fetchAll();
      }
    });
  }

  function setPaused(paused) {
    skyPaused = Boolean(paused);
    if (skyPaused) {
      if (skyRaf) { cancelAnimationFrame(skyRaf); skyRaf = null; }
    } else if (!document.hidden && ApolloStore.get().mode === 'AMBIENT_IDLE' && !skyRaf && skyDrawFn) {
      skyRaf = requestAnimationFrame(skyDrawFn);
    }
  }

  return { init, fetchAll, renderWidget, iconSVG, resolveSkyType, setCityByName, setPaused };
})();


/* =========================================================================
   MODULE 9: TIMER, POMODORO ENGINE, REMINDERS, WHISPER RAIL & ONE-CARD SYSTEM
   ========================================================================= */
let timerInterval = null;
function formatMMSS(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

const RING_CIRC = 2 * Math.PI * 56;

function formatStopwatch(ms) {
  const totalCs = Math.max(0, Math.floor(ms / 10));
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function openYouTubeMusicDirect() {}

const LW_CIRC = 2 * Math.PI * 18;

function syncMiniChip() {
  const st = ApolloStore.get();
  const pomoChip = $('mini-pomo-chip');
  const timerChip = $('mini-timer-chip');
  const swChip = $('mini-sw-chip');

  const visibleCount = (st.pomodoro.active ? 1 : 0) + (st.timer.active ? 1 : 0) + ((st.stopwatch.running || st.stopwatch.elapsedMs > 0) ? 1 : 0);
  const dock = $('live-activity-dock');
  if (dock) dock.classList.toggle('compact', visibleCount >= 3);

  if (pomoChip) {
    const on = Boolean(st.pomodoro.active);
    pomoChip.classList.toggle('visible', on);
    pomoChip.classList.toggle('paused', Boolean(st.pomodoro.paused));
    if (on) {
      const tag = st.pomodoro.phase === 'focus' ? 'FOCUS' : 'BREAK';
      const totalSec = Math.max(1, Number(st.pomodoro.phase === 'focus' ? st.pomodoro.focusSec : st.pomodoro.breakSec) || 1500);
      const frac = Math.max(0, Math.min(1, st.pomodoro.remainSec / totalSec));
      const pomoKicker = $('lw-pomo-kicker');
      if (pomoKicker) pomoKicker.textContent = `POMODORO · ${tag} ${st.pomodoro.cycle}/${st.pomodoro.totalCycles}`;
      const pomoVal = $('mini-pomo-val');
      if (pomoVal) pomoVal.textContent = formatMMSS(st.pomodoro.remainSec);
      const ring = $('lw-pomo-ring');
      if (ring) ring.style.strokeDashoffset = (LW_CIRC * (1 - frac)).toFixed(2);
      const pct = $('lw-pomo-pct');
      if (pct) pct.textContent = `${Math.round(frac * 100)}%`;
      const btn = $('btn-lw-pomo-toggle');
      if (btn) btn.textContent = st.pomodoro.paused ? '▶' : '❚❚';
    }
  }

  if (timerChip) {
    const on = Boolean(st.timer.active);
    timerChip.classList.toggle('visible', on);
    timerChip.classList.toggle('paused', Boolean(st.timer.paused));
    timerChip.classList.toggle('lw-urgent', on && !st.timer.paused && st.timer.remainSec <= 10 && st.timer.remainSec > 0);
    if (on) {
      const frac = st.timer.totalSec > 0 ? Math.max(0, Math.min(1, st.timer.remainSec / st.timer.totalSec)) : 1;
      const timerKicker = $('lw-timer-kicker');
      if (timerKicker) timerKicker.textContent = (st.timer.label || 'TIMER').toUpperCase();
      const timerVal = $('mini-timer-val');
      if (timerVal) timerVal.textContent = formatMMSS(st.timer.remainSec);
      const ring = $('lw-timer-ring');
      if (ring) ring.style.strokeDashoffset = (LW_CIRC * (1 - frac)).toFixed(2);
      const pct = $('lw-timer-pct');
      if (pct) pct.textContent = `${Math.round(frac * 100)}%`;
      const btn = $('btn-lw-timer-toggle');
      if (btn) btn.textContent = st.timer.paused ? '▶' : '❚❚';
    }
  }

  if (swChip) {
    const swOn = Boolean(st.stopwatch.running || st.stopwatch.elapsedMs > 0);
    swChip.classList.toggle('visible', swOn);
    swChip.classList.toggle('paused', !st.stopwatch.running);
    if (swOn) {
      const ms = StopwatchEngine.getElapsedMs();
      const frac = ((ms / 1000) % 60) / 60;
      const swKicker = $('lw-sw-kicker');
      if (swKicker) swKicker.textContent = st.stopwatch.running ? 'STOPWATCH · LIVE' : 'STOPWATCH · PAUSED';
      const swVal = $('mini-sw-val');
      if (swVal) swVal.textContent = formatStopwatch(ms).slice(0, 7);
      const ring = $('lw-sw-ring');
      if (ring) ring.style.strokeDashoffset = (LW_CIRC * (1 - frac)).toFixed(2);
      const btn = $('btn-lw-sw-toggle');
      if (btn) btn.textContent = st.stopwatch.running ? '❚❚' : '▶';
    }
  }
}

function updateTimerRingUI() {
  const t = ApolloStore.get().timer;
  const liveEl = $('card-timer-val');
  if (liveEl) liveEl.textContent = formatMMSS(t.remainSec);
  const ringEl = $('card-timer-ring');
  const pctEl = $('card-timer-pct');
  if (ringEl && t.totalSec > 0) {
    const frac = Math.max(0, Math.min(1, t.remainSec / t.totalSec));
    ringEl.style.strokeDashoffset = (RING_CIRC * (1 - frac)).toFixed(2);
    if (pctEl) pctEl.textContent = `${Math.round(frac * 100)}%`;
  }
}

const TimerEngine = (() => {
  function runInterval() {
    const t = ApolloStore.get().timer;
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      if (!t.active || t.paused) return;
      t.remainSec--;
      if (ApolloStore.saveTimerState) ApolloStore.saveTimerState();
      syncMiniChip();
      updateTimerRingUI();
      if (t.remainSec <= 0) {
        t.active = false;
        clearInterval(timerInterval);
        if (ApolloStore.saveTimerState) ApolloStore.saveTimerState();
        syncMiniChip();
        try { document.body.setAttribute('data-idle-dimmed', 'false'); } catch (_) {}
        VoiceEngine.playHarmonicChime([392.0, 493.88, 587.33]);
        VoiceEngine.speak(`${t.label} is complete, master.`);
      }
    }, 1000);
  }
  function start(totalSec, label) {
    const t = ApolloStore.get().timer;
    t.active = true; t.totalSec = Math.max(1, Math.round(totalSec)); t.remainSec = t.totalSec;
    t.paused = false; t.label = label || 'Focus Timer';
    if (ApolloStore.saveTimerState) ApolloStore.saveTimerState();
    syncMiniChip();
    updateTimerRingUI();
    runInterval();
  }
  function pause() {
    const t = ApolloStore.get().timer;
    if (!t.active) return false;
    t.paused = true;
    if (ApolloStore.saveTimerState) ApolloStore.saveTimerState();
    syncMiniChip();
    if (ApolloStore.get().activeCard?.type === 'timer') CardRenderer.render({ type: 'timer' });
    return true;
  }
  function resume() {
    const t = ApolloStore.get().timer;
    if (!t.active) return false;
    t.paused = false;
    if (ApolloStore.saveTimerState) ApolloStore.saveTimerState();
    runInterval();
    syncMiniChip();
    if (ApolloStore.get().activeCard?.type === 'timer') CardRenderer.render({ type: 'timer' });
    return true;
  }
  function addSeconds(sec) {
    const t = ApolloStore.get().timer;
    if (!t.active) return false;
    t.remainSec += sec;
    t.totalSec += sec;
    if (ApolloStore.saveTimerState) ApolloStore.saveTimerState();
    syncMiniChip();
    updateTimerRingUI();
    return true;
  }
  function cancel() {
    const t = ApolloStore.get().timer;
    const wasActive = Boolean(t.active);
    t.active = false; t.paused = false; t.remainSec = 0;
    clearInterval(timerInterval);
    if (ApolloStore.saveTimerState) ApolloStore.saveTimerState();
    syncMiniChip();
    return wasActive;
  }
  // Re-arm hydrated active timer on boot
  if (ApolloStore.get().timer.active) {
    syncMiniChip();
    if (!ApolloStore.get().timer.paused && ApolloStore.get().timer.remainSec > 0) runInterval();
  }
  function statusText() {
    const t = ApolloStore.get().timer;
    if (!t.active) return 'There is no active timer right now, master.';
    return `Your ${t.label} has ${formatMMSS(t.remainSec)} remaining${t.paused ? ' and is paused' : ''}, master.`;
  }
  return { start, pause, resume, addSeconds, cancel, statusText };
})();
function startTimer(totalSec, label) { TimerEngine.start(totalSec, label); }

const StopwatchEngine = (() => {
  let raf = null;
  let lastDraw = 0;
  let lastChipSec = -1;

  function getElapsedMs() {
    const sw = ApolloStore.get().stopwatch;
    return sw.running ? (sw.elapsedMs + (performance.now() - sw.startPerf)) : sw.elapsedMs;
  }

  function tick(now) {
    const st = ApolloStore.get();
    if (!st.stopwatch.running) { raf = null; return; }
    raf = requestAnimationFrame(tick);
    if (now - lastDraw < 50) return; // ~20 FPS
    lastDraw = now;
    const ms = getElapsedMs();
    const el = $('card-sw-val');
    if (el) el.textContent = formatStopwatch(ms);
    const ring = $('card-sw-ring');
    if (ring) {
      const frac = ((ms / 1000) % 60) / 60;
      ring.style.strokeDashoffset = (RING_CIRC * (1 - frac)).toFixed(2);
    }
    const wholeSec = Math.floor(ms / 1000);
    if (wholeSec !== lastChipSec) {
      lastChipSec = wholeSec;
      syncMiniChip();
    }
  }

  function start() {
    const sw = ApolloStore.get().stopwatch;
    if (!sw.running) {
      sw.running = true;
      sw.startPerf = performance.now();
      if (!raf) raf = requestAnimationFrame(tick);
      syncMiniChip();
    }
  }

  function pause() {
    const sw = ApolloStore.get().stopwatch;
    if (sw.running) {
      sw.elapsedMs += performance.now() - sw.startPerf;
      sw.running = false;
      if (raf) { cancelAnimationFrame(raf); raf = null; }
      syncMiniChip();
    }
  }

  function toggle() {
    const sw = ApolloStore.get().stopwatch;
    if (sw.running) pause(); else start();
    return sw.running;
  }

  function lap() {
    const sw = ApolloStore.get().stopwatch;
    const ms = getElapsedMs();
    const prev = sw.laps.length ? sw.laps[0].totalMs : 0;
    sw.laps.unshift({ num: sw.laps.length + 1, totalMs: ms, splitMs: ms - prev });
    if (ApolloStore.get().activeCard?.type === 'stopwatch') CardRenderer.render(ApolloStore.get().activeCard);
  }

  function reset() {
    pause();
    const sw = ApolloStore.get().stopwatch;
    sw.elapsedMs = 0;
    sw.laps = [];
    syncMiniChip();
    if (ApolloStore.get().activeCard?.type === 'stopwatch') CardRenderer.render(ApolloStore.get().activeCard);
  }

  return { getElapsedMs, start, pause, toggle, lap, reset };
})();

const AlarmEngine = (() => {
  let autoSnoozeTimer = null;
  let ringStartedAt = 0;
  let normalizedOnce = false;
  let ringHoldBound = false;

  const RingAudio = (() => {
    let actx = null;
    let rampGain = null;
    let phraseTimer = null;
    let fallbackTimer = null;
    let activeNodes = [];

    function getCtx() {
      if (actx) return actx;
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) actx = new Ctx();
      } catch (_) {
        actx = null;
      }
      return actx;
    }

    function unlock() {
      const ctx = getCtx();
      if (!ctx) return false;
      try {
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          const p = ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    function playNote(ctx, dest, freq, startTime, dur, type = 'sine', vol = 0.22) {
      try {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, startTime);
        g.gain.setValueAtTime(0.0001, startTime);
        g.gain.linearRampToValueAtTime(vol, startTime + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
        osc.connect(g);
        g.connect(dest);
        osc.start(startTime);
        osc.stop(startTime + dur + 0.03);
        activeNodes.push(osc, g);
        if (activeNodes.length > 64) activeNodes = activeNodes.slice(-32);
      } catch (_) {}
    }

    function stopWakeRing() {
      if (phraseTimer) { clearInterval(phraseTimer); phraseTimer = null; }
      if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
      for (let i = 0; i < activeNodes.length; i++) {
        const n = activeNodes[i];
        try { if (typeof n.stop === 'function') n.stop(); } catch (_) {}
        try { if (typeof n.disconnect === 'function') n.disconnect(); } catch (_) {}
      }
      activeNodes = [];
      if (rampGain) {
        try { rampGain.disconnect(); } catch (_) {}
        rampGain = null;
      }
    }

    function startWakeRing() {
      stopWakeRing();
      const ctx = getCtx();
      const unlocked = unlock();
      if (!ctx || !unlocked) {
        if (typeof VoiceEngine !== 'undefined' && VoiceEngine.playAlarmPattern) {
          VoiceEngine.playAlarmPattern(0.25);
          fallbackTimer = setInterval(() => {
            if (!ApolloStore.get().ringingAlarm) { stopWakeRing(); return; }
            VoiceEngine.playAlarmPattern(computeRamp());
          }, 2286);
        }
        return;
      }
      try {
        rampGain = ctx.createGain();
        const nowT = ctx.currentTime;
        rampGain.gain.setValueAtTime(0.05, nowT);
        rampGain.gain.linearRampToValueAtTime(1.0, nowT + 45);
        rampGain.connect(ctx.destination);

        // ~105 BPM (1 beat = 0.5714s, 8th note = 0.2857s)
        const stepSec = 60 / 105 / 2;
        const melody = [523.25, 659.25, 783.99, 987.77, 880.0, 783.99, 659.25, 587.33];
        const schedulePhrase = () => {
          if (!ApolloStore.get().ringingAlarm || !rampGain) { stopWakeRing(); return; }
          if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
            try { ctx.resume().catch(() => {}); } catch (_) {}
          }
          const baseT = ctx.currentTime + 0.03;
          for (let i = 0; i < melody.length; i++) {
            const t = baseT + i * stepSec;
            playNote(ctx, rampGain, melody[i], t, stepSec * 0.92, 'triangle', 0.22);
            playNote(ctx, rampGain, melody[i] * 2, t, stepSec * 0.65, 'sine', 0.07);
          }
        };
        schedulePhrase();
        phraseTimer = setInterval(schedulePhrase, Math.round(stepSec * melody.length * 1000));
      } catch (_) {
        if (typeof VoiceEngine !== 'undefined' && VoiceEngine.playAlarmPattern) {
          VoiceEngine.playAlarmPattern(0.35);
        }
      }
    }

    function playGentleChime() {
      const ctx = getCtx();
      const unlocked = unlock();
      if (!ctx || !unlocked) {
        if (typeof VoiceEngine !== 'undefined' && VoiceEngine.playHarmonicChime) {
          try { VoiceEngine.playHarmonicChime(); } catch (_) {}
        }
        return;
      }
      try {
        const master = ctx.createGain();
        master.gain.setValueAtTime(0.18, ctx.currentTime);
        master.connect(ctx.destination);
        const notes = [523.25, 659.25, 783.99];
        const baseT = ctx.currentTime + 0.02;
        for (let i = 0; i < notes.length; i++) {
          playNote(ctx, master, notes[i], baseT + i * 0.16, 0.48, 'sine', 0.30);
        }
      } catch (_) {
        if (typeof VoiceEngine !== 'undefined' && VoiceEngine.playHarmonicChime) {
          try { VoiceEngine.playHarmonicChime(); } catch (_) {}
        }
      }
    }

    return { unlock, startWakeRing, stopWakeRing, playGentleChime };
  })();

  function toDateKey(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseAlarmTime(raw) {
    const m = String(raw || '').trim().match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2] || '0', 10);
    const ap = (m[3] || '').toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    const hhmm = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    const h12 = (h % 12) || 12;
    const labelTime = `${h12}:${String(min).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
    return { hhmm, labelTime };
  }

  function deriveRepeat(al) {
    if (!al) return 'once';
    if (al.repeat === 'once' || al.repeat === 'daily' || al.repeat === 'weekdays' || al.repeat === 'weekends' || al.repeat === 'custom') {
      return al.repeat;
    }
    if (al.oneShot === true) return 'once';
    if (Array.isArray(al.days)) {
      if (al.days.length === 0 || al.days.length === 7) return 'daily';
      const sorted = Array.from(new Set(al.days)).sort((a, b) => a - b).join(',');
      if (sorted === '1,2,3,4,5') return 'weekdays';
      if (sorted === '0,6') return 'weekends';
      return 'custom';
    }
    if (al.oneShot === false) return 'daily';
    return 'once';
  }

  function cleanupStaleReminders(now = new Date()) {
    const st = ApolloStore.get();
    if (!Array.isArray(st.reminders)) { st.reminders = []; return false; }
    const todayKey = toDateKey(now);
    const before = st.reminders.length;
    st.reminders = st.reminders.filter((r) => {
      if (!r) return false;
      const isDoneOrOverdue = r.status === 'done' || r.status === 'overdue' || r.fired === true;
      if (isDoneOrOverdue && r.dateKey && r.dateKey < todayKey) return false;
      return true;
    });
    if (st.reminders.length !== before) {
      ApolloStore.saveReminders();
      return true;
    }
    return false;
  }

  function normalizeState() {
    const st = ApolloStore.get();
    let alarmsDirty = false;
    let remsDirty = false;

    if (!Array.isArray(st.alarms)) { st.alarms = []; alarmsDirty = true; }
    for (let i = 0; i < st.alarms.length; i++) {
      const al = st.alarms[i];
      if (!al || typeof al !== 'object') continue;
      if (!al.hhmm && al.labelTime) {
        const p = parseAlarmTime(al.labelTime);
        if (p) { al.hhmm = p.hhmm; al.labelTime = p.labelTime; alarmsDirty = true; }
      }
      if (!al.labelTime && al.hhmm) {
        const p = parseAlarmTime(al.hhmm);
        if (p) { al.labelTime = p.labelTime; alarmsDirty = true; }
      }
      if (!al.label) { al.label = 'Alarm'; alarmsDirty = true; }
      if (typeof al.enabled !== 'boolean') { al.enabled = true; alarmsDirty = true; }
      const rep = deriveRepeat(al);
      if (al.repeat !== rep) { al.repeat = rep; alarmsDirty = true; }
      const shouldOneShot = rep === 'once';
      if (al.oneShot !== shouldOneShot) { al.oneShot = shouldOneShot; alarmsDirty = true; }
      if (al.lastFiredDate === undefined) {
        al.lastFiredDate = null;
        alarmsDirty = true;
      }
      if (Array.isArray(al.days)) {
        const cleanDays = al.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
        if (cleanDays.length !== al.days.length) { al.days = cleanDays; alarmsDirty = true; }
      } else if (al.days !== null) {
        al.days = null;
        alarmsDirty = true;
      }
    }

    if (!Array.isArray(st.reminders)) { st.reminders = []; remsDirty = true; }
    const todayKey = toDateKey(new Date());
    for (let i = 0; i < st.reminders.length; i++) {
      const r = st.reminders[i];
      if (!r || typeof r !== 'object') continue;
      if (r.priority !== 'normal' && r.priority !== 'urgent') {
        r.priority = 'normal';
        remsDirty = true;
      }
      if (r.status !== 'pending' && r.status !== 'overdue' && r.status !== 'done') {
        r.status = r.fired ? 'done' : 'pending';
        remsDirty = true;
      }
      const syncFired = r.status === 'done';
      if (r.fired !== syncFired) {
        r.fired = syncFired;
        remsDirty = true;
      }
      if (r.notifiedAt === undefined) {
        r.notifiedAt = null;
        remsDirty = true;
      }
      if (!r.dateKey) {
        r.dateKey = r.dueAt ? toDateKey(new Date(r.dueAt)) : todayKey;
        remsDirty = true;
      }
    }

    if (alarmsDirty) ApolloStore.saveAlarms();
    if (remsDirty) ApolloStore.saveReminders();
    cleanupStaleReminders(new Date());
    normalizedOnce = true;
  }

  function onDayRollover(now = new Date()) {
    normalizeState();
    cleanupStaleReminders(now);
  }

  function add(rawTime, label = 'Alarm', oneShot = false, days = null, repeat = null) {
    const parsed = parseAlarmTime(rawTime);
    if (!parsed) return null;
    const rep = repeat || (oneShot ? 'once' : (Array.isArray(days) ? deriveRepeat({ oneShot: false, days }) : 'daily'));
    const cleanDays = rep === 'weekdays' ? [1, 2, 3, 4, 5]
      : rep === 'weekends' ? [0, 6]
      : rep === 'custom' && Array.isArray(days) ? Array.from(new Set(days)).sort((a, b) => a - b)
      : null;
    const item = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      hhmm: parsed.hhmm,
      labelTime: parsed.labelTime,
      label: label || 'Alarm',
      enabled: true,
      repeat: rep,
      oneShot: rep === 'once',
      days: cleanDays,
      createdAt: Date.now(),
      lastFiredDate: null
    };
    const st = ApolloStore.get();
    st.alarms.push(item);
    st.alarms.sort((a, b) => String(a.hhmm || '').localeCompare(String(b.hhmm || '')));
    ApolloStore.saveAlarms();
    NativeBridge.scheduleExactAlarm(item);
    if (typeof BedsideSleepEngine !== 'undefined') BedsideSleepEngine.syncAll();
    if (typeof renderWhisperRail === 'function') renderWhisperRail();
    return item;
  }

  function setDays(id, days, oneShot = false, repeat = null) {
    const st = ApolloStore.get();
    const al = st.alarms.find((x) => x.id === id);
    if (!al) return;
    al.days = Array.isArray(days) ? Array.from(new Set(days)).sort((a, b) => a - b) : null;
    al.oneShot = Boolean(oneShot);
    al.repeat = repeat || deriveRepeat({ oneShot: al.oneShot, days: al.days });
    if (al.repeat === 'once') al.oneShot = true;
    ApolloStore.saveAlarms();
    if (al.enabled) NativeBridge.scheduleExactAlarm(al);
    if (typeof BedsideSleepEngine !== 'undefined') BedsideSleepEngine.syncAll();
    if (typeof renderWhisperRail === 'function') renderWhisperRail();
  }

  function toggleDay(id, dow) {
    const st = ApolloStore.get();
    const al = st.alarms.find((x) => x.id === id);
    if (!al) return;
    let cur = [];
    if (al.repeat === 'daily') cur = [0, 1, 2, 3, 4, 5, 6];
    else if (al.repeat === 'weekdays') cur = [1, 2, 3, 4, 5];
    else if (al.repeat === 'weekends') cur = [0, 6];
    else if (Array.isArray(al.days)) cur = al.days.slice();
    const idx = cur.indexOf(dow);
    if (idx >= 0) cur.splice(idx, 1);
    else cur.push(dow);
    cur.sort((a, b) => a - b);
    if (cur.length === 0) setDays(id, null, true, 'once');
    else if (cur.length === 7) setDays(id, null, false, 'daily');
    else if (cur.join(',') === '1,2,3,4,5') setDays(id, cur, false, 'weekdays');
    else if (cur.join(',') === '0,6') setDays(id, cur, false, 'weekends');
    else setDays(id, cur, false, 'custom');
  }

  function formatDaysLabel(al) {
    if (!al) return '';
    const rep = deriveRepeat(al);
    if (rep === 'once') return 'Once';
    if (rep === 'daily') return 'Daily';
    if (rep === 'weekdays') return 'Weekdays';
    if (rep === 'weekends') return 'Weekends';
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const days = Array.isArray(al.days) ? Array.from(new Set(al.days)).sort((a, b) => a - b) : [];
    return days.length ? days.map((d) => names[d] || '').join(' ') : 'Once';
  }

  function toggle(id) {
    const st = ApolloStore.get();
    const al = st.alarms.find((x) => x.id === id);
    if (al) {
      al.enabled = !al.enabled;
      if (al.enabled) al.lastFiredDate = null;
      ApolloStore.saveAlarms();
      if (al.enabled) NativeBridge.scheduleExactAlarm(al);
      else NativeBridge.cancelExactAlarm(al.id);
      if (typeof BedsideSleepEngine !== 'undefined') BedsideSleepEngine.syncAll();
      if (typeof renderWhisperRail === 'function') renderWhisperRail();
    }
  }

  function remove(id) {
    const st = ApolloStore.get();
    st.alarms = st.alarms.filter((x) => x.id !== id);
    ApolloStore.saveAlarms();
    NativeBridge.cancelExactAlarm(id);
    if (typeof BedsideSleepEngine !== 'undefined') BedsideSleepEngine.syncAll();
    if (typeof renderWhisperRail === 'function') renderWhisperRail();
  }

  function removeByQuery(q) {
    const st = ApolloStore.get();
    const lower = String(q || '').trim().toLowerCase();
    if (!lower) return null;
    const parsed = parseAlarmTime(lower);
    const hit = st.alarms.find((a) => (parsed && a.hhmm === parsed.hhmm) || a.label.toLowerCase().includes(lower) || a.labelTime.toLowerCase().includes(lower));
    if (hit) { remove(hit.id); return hit; }
    return null;
  }

  function computeRamp() {
    const elapsed = Math.max(0, Date.now() - ringStartedAt);
    return Math.min(1, 0.05 + 0.95 * (elapsed / 45000));
  }

  function bindRingOverlayControls() {
    if (ringHoldBound) return;
    const s5 = $('btn-ring-snooze-5');
    const s9 = $('btn-ring-snooze-9');
    const dismissBtn = $('btn-ring-dismiss');
    const fillEl = $('ring-dismiss-fill');
    const lblEl = $('ring-dismiss-label');
    if (s5) s5.onclick = () => snooze(5);
    if (s9) s9.onclick = () => snooze(9);
    if (dismissBtn) {
      ringHoldBound = true;
      let holdRaf = null;
      let holdStart = 0;
      const cancelHold = () => {
        if (holdRaf) cancelAnimationFrame(holdRaf);
        holdRaf = null;
        holdStart = 0;
        if (fillEl) fillEl.style.width = '0%';
        if (lblEl) lblEl.textContent = 'HOLD 2S TO DISMISS';
      };
      dismissBtn.addEventListener('contextmenu', (ev) => ev.preventDefault());
      dismissBtn.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        cancelHold();
        holdStart = Date.now();
        if (lblEl) lblEl.textContent = 'KEEP HOLDING TO DISMISS…';
        const step = () => {
          if (!holdStart) return;
          const pct = Math.min(100, ((Date.now() - holdStart) / 2000) * 100);
          if (fillEl) fillEl.style.width = pct.toFixed(1) + '%';
          if (pct >= 100) {
            cancelHold();
            dismiss();
            return;
          }
          holdRaf = requestAnimationFrame(step);
        };
        holdRaf = requestAnimationFrame(step);
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => {
        dismissBtn.addEventListener(ev, cancelHold);
      });
    }
  }

  function showRingOverlay(alarm, isUrgentReminder = false) {
    bindRingOverlayControls();
    const ov = $('alarm-ring-overlay');
    const kickerEl = $('alarm-ring-kicker');
    const timeEl = $('alarm-ring-time');
    const labelEl = $('alarm-ring-label');
    const metaEl = $('alarm-ring-meta');
    const fillEl = $('ring-dismiss-fill');
    const lblEl = $('ring-dismiss-label');
    if (kickerEl) kickerEl.textContent = isUrgentReminder ? 'URGENT REMINDER' : 'ALARM RINGING';
    if (timeEl) timeEl.textContent = alarm.labelTime || 'NOW';
    if (labelEl) labelEl.textContent = alarm.label || 'Alarm';
    if (metaEl) metaEl.textContent = 'RAMPING VOLUME · AUTO-SNOOZE IN 5M';
    if (fillEl) fillEl.style.width = '0%';
    if (lblEl) lblEl.textContent = 'HOLD 2S TO DISMISS';
    if (ov) {
      ov.classList.add('active');
      ov.setAttribute('aria-hidden', 'false');
    }
  }

  function hideRingOverlay() {
    const ov = $('alarm-ring-overlay');
    if (ov) {
      ov.classList.remove('active');
      ov.setAttribute('aria-hidden', 'true');
    }
  }

  function trigger(alarm, opts = {}) {
    const st = ApolloStore.get();
    const isUrgentReminder = Boolean(opts.isUrgentReminder);
    ringStartedAt = Date.now();
    if (st.mode === 'BEDSIDE_SLEEP' || st.mode === 'DEEP_SLEEP' || st.mode === 'BLACKOUT_SLEEP') {
      VoiceEngine.wakeFromDeepSleep(true);
    }
    st.sleep.silentOutput = false;
    st.sleep.workingSilently = false;
    const glowEl = $('sunrise-preglow');
    if (glowEl) glowEl.style.opacity = '0';

    FreeKioskBridge.wakeScreen();
    try { document.body.setAttribute('data-idle-dimmed', 'false'); } catch (_) {}
    if (NativeBridge.isAvailable()) {
      NativeBridge.setKeepScreenOn(true);
      NativeBridge.setBrightness(85);
      NativeBridge.setMediaVolume(85);
    } else {
      VoiceEngine.setScreenBrightness(85);
    }
    NativeBridge.requestAudioFocus(true);
    st.ringingAlarm = alarm;
    ApolloStore.setMode('ALERT');
    ApolloStore.emit('alarms');

    showRingOverlay(alarm, isUrgentReminder);
    RingAudio.startWakeRing();

    clearTimeout(autoSnoozeTimer);
    autoSnoozeTimer = setTimeout(() => {
      if (ApolloStore.get().ringingAlarm) {
        snooze(9);
        showToast('Alarm auto-snoozed for 9 minutes');
      }
    }, 5 * 60000);

    setTimeout(() => {
      if (ApolloStore.get().ringingAlarm) {
        const prefix = isUrgentReminder ? 'Urgent reminder, master:' : 'Alarm, master:';
        VoiceEngine.speak(`${prefix} ${alarm.label}.`, { keepMode: true, enterFollowUp: false, isAlarm: true });
      }
    }, 900);
  }

  function triggerUrgentReminder(rem) {
    if (!rem) return;
    trigger({
      id: rem.id,
      hhmm: rem.hhmm || '',
      labelTime: rem.time || 'NOW',
      label: rem.text || 'Urgent Reminder',
      oneShot: true,
      _remId: rem.id
    }, { isUrgentReminder: true });
  }

  function testRing() {
    trigger({ id: Date.now(), hhmm: '07:00', labelTime: 'TEST ALARM', label: 'Wake Ramp Verification', oneShot: true, repeat: 'once' });
  }

  function stopRinging() {
    RingAudio.stopWakeRing();
    clearTimeout(autoSnoozeTimer);
    autoSnoozeTimer = null;
    ringStartedAt = 0;
    hideRingOverlay();
    ApolloStore.get().ringingAlarm = null;
    ApolloStore.emit('alarms');
  }

  function snooze(mins = 5) {
    const st = ApolloStore.get();
    const al = st.ringingAlarm;
    stopRinging();
    if (al && al._remId) {
      const rem = (st.reminders || []).find((x) => x.id === al._remId);
      if (rem) {
        const due = new Date(Date.now() + mins * 60000);
        rem.dueAt = due.getTime();
        rem.time = `${(due.getHours() % 12) || 12}:${String(due.getMinutes()).padStart(2, '0')} ${due.getHours() >= 12 ? 'PM' : 'AM'}`;
        rem.dateKey = toDateKey(due);
        rem.status = 'pending';
        rem.fired = false;
        rem.notifiedAt = null;
        ApolloStore.saveReminders();
        if (typeof renderWhisperRail === 'function') renderWhisperRail();
      }
    } else if (al) {
      const due = new Date(Date.now() + mins * 60000);
      const hhmm = `${String(due.getHours()).padStart(2, '0')}:${String(due.getMinutes()).padStart(2, '0')}`;
      const baseLabel = String(al.label || 'Alarm').replace(/\s*\(Snoozed\)$/i, '');
      add(hhmm, `${baseLabel} (Snoozed)`, true, null, 'once');
    }
    VoiceEngine.returnToIdle();
    showToast(`Snoozed for ${mins} minutes`);
  }

  function dismiss() {
    const st = ApolloStore.get();
    const al = st.ringingAlarm;
    const isUrgentRem = Boolean(al && al._remId);
    const isSnoozed = Boolean(al && /\(Snoozed\)$/i.test(String(al.label || '')));
    stopRinging();
    if (al && al._remId) {
      const rem = (st.reminders || []).find((x) => x.id === al._remId);
      if (rem) {
        rem.status = 'done';
        rem.fired = true;
        ApolloStore.saveReminders();
        if (typeof renderWhisperRail === 'function') renderWhisperRail();
      }
    } else if (isSnoozed) {
      remove(al.id);
    }
    if (st.morningInbox && st.morningInbox.length > 0) {
      const cnt = st.morningInbox.length;
      ApolloStore.setMode('SPEAKING');
      CardRenderer.show({ type: 'morning_handover', data: { items: st.morningInbox.slice(0, 10) } });
      VoiceEngine.speak(`Good morning, master. Alarm dismissed. You have ${cnt} overnight ${cnt === 1 ? 'update' : 'updates'}.`, { enterFollowUp: true });
      return;
    }
    VoiceEngine.returnToIdle();
    showToast('Dismissed');
    // Trigger Apollo's live Morning Brief 2 seconds after dismissing a morning alarm
    if (!isUrgentRem && typeof SmartMorningBrief !== 'undefined' && SmartMorningBrief.trigger) {
      const hr = new Date().getHours();
      if (hr >= 4 && hr <= 11) {
        setTimeout(() => {
          const cur = ApolloStore.get();
          if (cur.ringingAlarm) return;
          SmartMorningBrief.trigger(false);
        }, 2000);
      }
    }
  }

  function doesAlarmMatchDow(al, dow) {
    const rep = deriveRepeat(al);
    if (rep === 'once' || rep === 'daily') return true;
    if (rep === 'weekdays') return dow >= 1 && dow <= 5;
    if (rep === 'weekends') return dow === 0 || dow === 6;
    if (Array.isArray(al.days) && al.days.length) return al.days.includes(dow);
    return true;
  }

  function getMinutesUntilNext(now = new Date()) {
    if (!normalizedOnce) normalizeState();
    const st = ApolloStore.get();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const nowSec = now.getSeconds();
    const dow = now.getDay();
    const todayKey = toDateKey(now);
    let best = Infinity;
    for (const al of (st.alarms || [])) {
      if (!al.enabled || typeof al.hhmm !== 'string' || !al.hhmm.includes(':')) continue;
      if (al.lastFiredDate === todayKey) continue;
      if (!doesAlarmMatchDow(al, dow)) continue;
      const p = al.hhmm.split(':');
      const alMin = (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0);
      const delta = (alMin - nowMin) - (nowSec / 60);
      if (delta < 0) continue;
      if (delta < best) best = delta;
    }
    return Number.isFinite(best) ? best : null;
  }

  function check(now) {
    if (!normalizedOnce) normalizeState();
    const st = ApolloStore.get();
    if (st.ringingAlarm) return;
    const nowMs = now.getTime();
    const dow = now.getDay();
    const todayKey = toDateKey(now);

    // T-1m pre-alarm WebAudio warm-up
    const nextMin = getMinutesUntilNext(now);
    if (nextMin !== null && nextMin <= 1.2) {
      RingAudio.unlock();
      if (typeof VoiceEngine !== 'undefined' && VoiceEngine.unlockAudio) VoiceEngine.unlockAudio();
    }

    for (const al of st.alarms) {
      if (!al || !al.enabled || typeof al.hhmm !== 'string' || !al.hhmm.includes(':')) continue;
      const parts = al.hhmm.split(':');
      const h = parseInt(parts[0], 10) || 0;
      const m = parseInt(parts[1], 10) || 0;

      let triggerDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);
      let fireKey = todayKey;
      let matchDow = dow;
      let elapsedMs = nowMs - triggerDate.getTime();

      // Handle midnight rollover for 23:59 alarms within 60s window
      if (elapsedMs < 0 && now.getHours() === 0 && now.getMinutes() === 0 && h === 23 && m === 59) {
        const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 0, 0);
        elapsedMs = nowMs - yest.getTime();
        triggerDate = yest;
        fireKey = toDateKey(yest);
        matchDow = (dow + 6) % 7;
      }

      if (elapsedMs < 0 || elapsedMs > 60000) continue;
      if (al.lastFiredDate === fireKey) continue;
      if (!doesAlarmMatchDow(al, matchDow)) continue;
      if (al.createdAt && al.createdAt > triggerDate.getTime() + 1000) continue;

      al.lastFiredDate = fireKey;
      if (deriveRepeat(al) === 'once' || al.oneShot) {
        al.enabled = false;
      }
      ApolloStore.saveAlarms();
      if (typeof renderWhisperRail === 'function') renderWhisperRail();
      trigger(al);
      break;
    }
  }

  return {
    add, setDays, toggleDay, formatDaysLabel, toggle, remove, removeByQuery,
    trigger, triggerUrgentReminder, testRing, stopRinging, snooze, dismiss,
    getMinutesUntilNext, check, normalizeState, cleanupStaleReminders, onDayRollover,
    toDateKey, RingAudio
  };
})();

const OvernightMaintenanceEngine = (() => {
  let lastMaintDay = '';
  let busy = false;
  try {
    const saved = JSON.parse(localStorage.getItem(LS.OVERNIGHT_MAINT) || 'null');
    if (saved && saved.dayKey) lastMaintDay = saved.dayKey;
  } catch (_) {}

  async function runRemTraining(now = new Date()) {
    const st = ApolloStore.get();
    const remDiffLog = [];
    // Stage 1: Episodic replay (last 24h conversations, sessions, TaskV2 completions)
    const recentSessions = typeof SessionArchive !== 'undefined' ? SessionArchive.listRecent(8) : [];
    const notes = typeof ScratchpadEngine !== 'undefined' ? ScratchpadEngine.list().slice(0, 8) : [];
    const activeTasks = typeof TaskV2Engine !== 'undefined' ? TaskV2Engine.listActive(true).slice(0, 12) : [];

    // Stage 2: Offline statistical extraction + scrubbed remote synthesis
    const topicCounts = {};
    const addTopic = (txt, weight = 1) => {
      const clean = typeof LocationSanitizer !== 'undefined' ? LocationSanitizer.scrub(String(txt || '')) : String(txt || '');
      for (const w of clean.toLowerCase().split(/[^a-z0-9]+/)) {
        if (w.length >= 4 && !/^(with|from|this|that|your|have|just|help|what|when|completed|task)$/.test(w)) {
          topicCounts[w] = (topicCounts[w] || 0) + weight;
        }
      }
    };
    for (const s of recentSessions) addTopic(`${s.topic} ${s.decision || ''}`, 2);
    for (const n of notes) addTopic(n.text, 1.5);
    for (const t of activeTasks) addTopic(t.title, t.status === 'completed' ? 2 : 1);

    const topThemes = Object.entries(topicCounts).sort((a, b) => b[1] - a[1]).slice(0, 3);

    // Stage 3: CognitiveGraphEngine merge + prune
    if (typeof CognitiveGraphEngine !== 'undefined') {
      for (const [kw, score] of topThemes) {
        const node = CognitiveGraphEngine.upsertNode({
          type: 'pattern',
          topicKey: `rem_${kw}`,
          summary: `Recurring focus area: ${kw} (score ${score.toFixed(1)})`,
          weight: Math.min(0.95, 0.5 + score * 0.08),
          confidence: 0.78
        });
        if (node) {
          remDiffLog.push({ id: node.id, topicKey: node.topic_key, kind: 'reinforced', summary: node.summary });
        }
      }
      if (st.bridge.online && st.bridge.ollamaReady) {
        try {
          const rawSummaryText = LocationSanitizer.scrub(
            recentSessions.slice(0, 3).map((s) => `${s.topic}: ${s.decision || ''}`).join('\n')
          );
          if (rawSummaryText) {
            const dist = await LaptopBridge.askOllama(
              'Summarize 1 core user habit or study preference in <= 12 words. No preamble.',
              rawSummaryText
            );
            if (dist && dist.length > 6 && dist.length < 140) {
              const scrubbed = LocationSanitizer.scrub(dist.trim());
              const n = CognitiveGraphEngine.upsertNode({
                type: 'habit',
                topicKey: 'rem_ollama_distill',
                summary: scrubbed,
                weight: 0.8,
                confidence: 0.82
              });
              if (n) remDiffLog.push({ id: n.id, topicKey: n.topic_key, kind: 'distilled', summary: n.summary });
            }
          }
        } catch (_) {}
      }
      CognitiveGraphEngine.pruneNightly();
    }

    // Stage 4: Precompile tomorrow's PersonaVector
    const personaVec = typeof CognitiveGraphEngine !== 'undefined'
      ? CognitiveGraphEngine.compilePersonaVector(topThemes.map((x) => x[0]).join(' '))
      : '';
    st.remDiffLog = remDiffLog;
    return { remDiffLog, personaVec, themeCount: topThemes.length };
  }

  async function tick(now = new Date()) {
    const st = ApolloStore.get();
    if (busy || !st.sleep?.active || !st.sleep?.enteredAt) return;
    const asleepMs = now.getTime() - st.sleep.enteredAt;
    if (asleepMs < 15 * 60000) return;
    const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    if (lastMaintDay === dayKey) return;

    busy = true;
    lastMaintDay = dayKey;
    try {
      if (typeof ApolloConnectivity === 'undefined' || !ApolloConnectivity.isOffline()) {
        if (typeof WeatherPollutionService !== 'undefined' && WeatherPollutionService.refresh) {
          await WeatherPollutionService.refresh().catch(() => {});
        }
      }
      const remRes = await runRemTraining(now);
      let snapLen = 0;
      if (typeof BackupEngine !== 'undefined') {
        const snap = BackupEngine.exportJson();
        snapLen = snap.length;
        if (typeof ApolloVaultDB !== 'undefined' && ApolloVaultDB.saveEncryptedSnapshot) {
          await ApolloVaultDB.saveEncryptedSnapshot(`rem_${dayKey}`, { snapPreview: snap.slice(0, 12000), remDiffLog: remRes.remDiffLog }).catch(() => false);
        }
        lsSet(LS.OVERNIGHT_MAINT, JSON.stringify({
          dayKey,
          ts: now.getTime(),
          bytes: snapLen,
          remCount: remRes.remDiffLog.length,
          backupPreview: snap.slice(0, 12000)
        }));
      }
      const nextAl = findNextChronologicalAlarm(st.alarms);
      ApolloStore.pushMorningInbox({
        ts: now.getTime(),
        kind: 'rem_training',
        query: 'Overnight REM Consolidation & Sync',
        speak: `REM consolidation complete with ${remRes.remDiffLog.length} memory updates${nextAl ? `, and ${nextAl.labelTime} alarm armed` : ''}.`,
        display: `REM Sleep Training updated ${remRes.remDiffLog.length} cognitive graph ${remRes.remDiffLog.length === 1 ? 'node' : 'nodes'} and archived a ${Math.round(snapLen / 1024)} KB encrypted vault snapshot.`
      });
      if (typeof BedsideSleepEngine !== 'undefined') BedsideSleepEngine.syncAgentIndicator();
    } catch (_) {} finally {
      busy = false;
    }
  }

  return { tick, runRemTraining };
})();

const BedsideSleepEngine = (() => {
  let lastPreGlowAlpha = -1;
  let lastLcdBoostPct = -1;
  let lastLcdBoostAt = 0;
  let lastDriftMin = -1;
  let lastSleepMode = null;
  let lastBedsideTouchAt = 0;
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { lastBedsideTouchAt = Date.now(); }, { passive: true }));

  function setHardwareBrightness(pct) {
    if (typeof ApolloNative !== 'undefined' && typeof ApolloNative.setBrightness === 'function') {
      ApolloNative.setBrightness(pct);
    } else if (typeof DeviceControlEngine !== 'undefined' && typeof DeviceControlEngine.setBrightness === 'function') {
      DeviceControlEngine.setBrightness(pct);
    } else if (typeof NativeBridge !== 'undefined' && NativeBridge.isAvailable && NativeBridge.isAvailable()) {
      NativeBridge.setBrightness(pct);
    }
  }

  function syncAgentIndicator() {
    const el = $('bedside-agent-dot');
    if (!el) return;
    const st = ApolloStore.get();
    el.classList.remove('working', 'ready', 'hidden');
    if (st.sleep?.workingSilently) {
      el.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="margin-right:6px;flex-shrink:0;"><circle cx="12" cy="12" r="7"/></svg><span>WORKING SILENTLY</span>';
      el.classList.add('working');
    } else if ((st.morningInbox || []).length > 0) {
      const n = st.morningInbox.length;
      el.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="margin-right:6px;flex-shrink:0;"><path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z"/></svg><span>${n} MORNING ${n === 1 ? 'UPDATE' : 'UPDATES'}</span>`;
      el.classList.add('ready');
    } else {
      el.classList.add('hidden');
    }
  }

  function syncControls() {
    const soundBtn = $('btn-sleep-sound');
    if (soundBtn) {
      const sc = typeof SoundscapeEngine !== 'undefined' ? SoundscapeEngine.getActive() : null;
      if (sc) {
        const rem = sc.remainingMin ? ` ${sc.remainingMin}m` : '';
        soundBtn.textContent = `Sound: ${sc.id}${rem}`;
      } else {
        soundBtn.textContent = 'Sound: Off';
      }
    }
    const qRow = $('bedside-quick-set-row');
    if (qRow) qRow.classList.toggle('visible', Boolean(ApolloStore.get().sleep?.bedsidePromptPending));
  }

  function syncAlarmPill() {
    const pill = $('bedside-alarm-pill');
    if (!pill) return;
    const nextAl = findNextChronologicalAlarm(ApolloStore.get().alarms);
    if (nextAl) {
      const daysStr = AlarmEngine.formatDaysLabel(nextAl);
      pill.textContent = `${nextAl.labelTime}${daysStr ? ' · ' + daysStr : ''} · ${nextAl.label}`;
    } else {
      pill.textContent = 'NO ALARM SET · TAP TO SET 6:30 AM';
    }
  }

  function syncAll(now = new Date()) {
    syncAgentIndicator();
    syncControls();
    syncAlarmPill();
    tick(now);
  }

  function tick(now = new Date()) {
    const st = ApolloStore.get();
    const isVisualSleep = st.mode === 'BEDSIDE_SLEEP' || st.mode === 'DEEP_SLEEP';
    if (!isVisualSleep && st.mode !== 'BLACKOUT_SLEEP') {
      if (lastSleepMode !== null) {
        lastSleepMode = null;
        if (typeof syncScreenDimmer === 'function') {
          syncScreenDimmer();
        } else {
          const dimEl = $('screen-dim-overlay');
          if (dimEl) dimEl.style.opacity = '';
        }
        const dayBri = (typeof FreeKioskBridge !== 'undefined' && FreeKioskBridge.getSavedDayBrightness)
          ? FreeKioskBridge.getSavedDayBrightness()
          : 100;
        setHardwareBrightness(dayBri);
      }
      if (lastPreGlowAlpha !== 0) {
        lastPreGlowAlpha = 0;
        const g = $('sunrise-preglow');
        if (g) g.style.opacity = '0';
      }
      const awakeEarlyBtn = $('btn-awake-early');
      if (awakeEarlyBtn) awakeEarlyBtn.classList.remove('visible');
      return;
    }

    if (st.mode !== lastSleepMode) {
      lastSleepMode = st.mode;
      const dimEl = $('screen-dim-overlay');
      if (dimEl) {
        const targetOpacity = st.mode === 'BLACKOUT_SLEEP' ? '1.0' : (st.mode === 'DEEP_SLEEP' ? '0.96' : '0.94');
        dimEl.style.opacity = targetOpacity;
      }
      setHardwareBrightness(1);
    }

    if (isVisualSleep) {
      const is24 = typeof FlipClockRenderer !== 'undefined' && FlipClockRenderer.getClockFormat && FlipClockRenderer.getClockFormat() === '24h';
      const rawH = now.getHours();
      const ap = rawH >= 12 ? 'PM' : 'AM';
      const h = is24 ? String(rawH).padStart(2, '0') : String((rawH % 12) || 12);
      const mm = String(now.getMinutes()).padStart(2, '0');
      const timeEl = $('bedside-time');
      const apEl = $('bedside-ampm-line');
      const dtEl = $('bedside-date-line');
      if (timeEl) timeEl.textContent = `${h}:${mm}`;
      if (apEl) apEl.textContent = is24 ? '24H' : ap;
      if (dtEl) {
        const dStr = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase();
        if (dtEl.textContent !== dStr) dtEl.textContent = dStr;
      }
      syncAlarmPill();
      syncControls();

      // Subtle ±6px drift every 60s on #bedside-clock-wrap (pauses 30s after touch so controls never jump)
      const curMin = now.getMinutes();
      if (curMin !== lastDriftMin && (Date.now() - lastBedsideTouchAt) >= 30000) {
        lastDriftMin = curMin;
        const wrapEl = $('bedside-clock-wrap');
        if (wrapEl) {
          const dx = Math.round(Math.sin(curMin * 0.7) * 6);
          const dy = Math.round(Math.cos(curMin * 0.5) * 6);
          wrapEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        }
      }

      // 10-minute Sunrise Warm-Up Glow + 10-15 min Gentle Wake Window ([I'm Awake Early])
      const minsUntil = AlarmEngine.getMinutesUntilNext(now);
      const awakeEarlyBtn = $('btn-awake-early');
      if (awakeEarlyBtn) {
        awakeEarlyBtn.classList.toggle('visible', minsUntil !== null && minsUntil <= 15 && minsUntil >= 0);
      }
      const sunriseOn = (typeof ApolloModes === 'undefined' || !ApolloModes.isSunriseWarmupEnabled)
        ? true
        : ApolloModes.isSunriseWarmupEnabled();
      let glowAlpha = 0;
      if (sunriseOn && minsUntil !== null && minsUntil <= 10 && minsUntil >= 0) {
        if (minsUntil > 5) glowAlpha = 0.12 + ((10 - minsUntil) / 5) * 0.18;
        else if (minsUntil > 1.5) glowAlpha = 0.30 + ((5 - minsUntil) / 3.5) * 0.30;
        else glowAlpha = 0.60 + ((1.5 - minsUntil) / 1.5) * 0.22;
        const basePct = st.mode === 'DEEP_SLEEP' ? 10 : 2;
        const boostPct = Math.round(basePct + glowAlpha * 75);
        if (NativeBridge.isAvailable()) {
          NativeBridge.setBrightness(boostPct);
        } else if (Math.abs(boostPct - lastLcdBoostPct) >= 4 || (now.getTime() - lastLcdBoostAt > 20000)) {
          lastLcdBoostPct = boostPct;
          lastLcdBoostAt = now.getTime();
          FreeKioskBridge.setBrightness(boostPct);
        }
      } else {
        lastLcdBoostPct = -1;
      }
      if (Math.abs(glowAlpha - lastPreGlowAlpha) >= 0.02) {
        lastPreGlowAlpha = glowAlpha;
        const gEl = $('sunrise-preglow');
        if (gEl) gEl.style.opacity = glowAlpha.toFixed(3);
      }
    }

    if (typeof OvernightMaintenanceEngine !== 'undefined') {
      OvernightMaintenanceEngine.tick(now);
    }
  }

  return { tick, syncAll, syncAgentIndicator, syncControls, syncAlarmPill };
})();

const PomodoroEngine = (() => {
  let interval = null;
  let toastTimer = null;

  function playFocusCompleteChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (typeof VoiceEngine !== 'undefined' && VoiceEngine.getAudioCtx) ? VoiceEngine.getAudioCtx() : new AC();
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
      for (let i = 0; i < notes.length; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.14;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(notes[i], start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.08, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.36);
      }
    } catch (_) {}
  }

  function showFocusCompleteToast(mins) {
    let toast = $('focus-complete-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'focus-complete-toast';
      toast.className = 'mono';
      document.body.appendChild(toast);
    }
    toast.textContent = `✓ ${mins}M FOCUS COMPLETE · STREAK UPDATED`;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('visible');
    }, 4200);
  }

  function ensureFocusHorizonBar() {
    let bar = $('focus-horizon-bar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.id = 'focus-horizon-bar';
    bar.innerHTML =
      '<div class="focus-horizon-head">' +
        '<span class="focus-horizon-caption mono" id="focus-horizon-caption">FOCUS · 25:00 LEFT</span>' +
        '<div class="focus-horizon-actions">' +
          '<button type="button" class="focus-pill-btn" id="focus-rain-btn">🌧 Rain</button>' +
          '<button type="button" class="focus-pill-btn" id="focus-pause-btn">Pause</button>' +
          '<button type="button" class="focus-pill-btn" id="focus-end-btn">End</button>' +
        '</div>' +
      '</div>' +
      '<div class="focus-horizon-track"><div class="focus-horizon-fill" id="focus-horizon-fill"></div></div>';
    const svg = $('solar-horizon-svg');
    if (svg && svg.parentNode) {
      svg.parentNode.insertBefore(bar, svg.nextSibling);
    } else {
      document.body.appendChild(bar);
    }
    const rainBtn = $('focus-rain-btn');
    if (rainBtn) {
      rainBtn.onclick = () => {
        if (typeof SoundscapeEngine !== 'undefined') {
          SoundscapeEngine.toggle('rain');
          syncFocusHorizonUI();
        }
      };
    }
    const pauseBtn = $('focus-pause-btn');
    if (pauseBtn) {
      pauseBtn.onclick = () => { togglePause(); };
    }
    const endBtn = $('focus-end-btn');
    if (endBtn) {
      endBtn.onclick = () => { stop(); };
    }
    return bar;
  }

  function syncFocusHorizonUI() {
    const p = ApolloStore.get().pomodoro;
    if (!p.active) {
      document.body.removeAttribute('data-focus-active');
      return;
    }
    document.body.setAttribute('data-focus-active', 'true');
    ensureFocusHorizonBar();
    const capEl = $('focus-horizon-caption');
    const fillEl = $('focus-horizon-fill');
    const pauseBtn = $('focus-pause-btn');
    const rainBtn = $('focus-rain-btn');
    const label = (p.label || 'FOCUS').toUpperCase();
    const tag = p.phase === 'focus' ? 'FOCUS' : 'BREAK';
    if (capEl) capEl.textContent = `${tag} · ${label} · ${formatMMSS(p.remainSec)} LEFT`;
    const totalSec = Math.max(1, Number(p.phase === 'focus' ? p.focusSec : p.breakSec));
    const elapsedPct = Math.max(0, Math.min(100, ((totalSec - p.remainSec) / totalSec) * 100));
    if (fillEl) fillEl.style.width = `${elapsedPct.toFixed(1)}%`;
    if (pauseBtn) pauseBtn.textContent = p.paused ? 'Resume' : 'Pause';
    if (rainBtn && typeof SoundscapeEngine !== 'undefined') {
      const activeSc = SoundscapeEngine.getActive();
      rainBtn.classList.toggle('active', Boolean(activeSc));
    }
  }

  function start(focusMin = 25, breakMin = 5, totalCycles = 4, label = 'Pomodoro Focus') {
    const p = ApolloStore.get().pomodoro;
    p.active = true;
    p.phase = 'focus';
    p.cycle = 1;
    p.totalCycles = totalCycles;
    p.focusSec = focusMin * 60;
    p.breakSec = breakMin * 60;
    p.longBreakSec = Math.max(breakMin * 3, 15) * 60;
    p.remainSec = p.focusSec;
    p.paused = false;
    p.label = label;
    syncMiniChip();
    syncFocusHorizonUI();
    clearInterval(interval);
    interval = setInterval(tick, 1000);
  }

  function updateRingUI() {
    const p = ApolloStore.get().pomodoro;
    const liveEl = $('card-pomo-val');
    if (liveEl) liveEl.textContent = formatMMSS(p.remainSec);
    const ringEl = $('card-pomo-ring');
    const pctEl = $('card-pomo-pct');
    const phaseTotal = p.phase === 'focus' ? p.focusSec : p.breakSec;
    if (ringEl && phaseTotal > 0) {
      const frac = Math.max(0, Math.min(1, p.remainSec / phaseTotal));
      ringEl.style.strokeDashoffset = (RING_CIRC * (1 - frac)).toFixed(2);
      if (pctEl) pctEl.textContent = `${Math.round(frac * 100)}%`;
    }
  }

  function tick() {
    const st = ApolloStore.get();
    const p = st.pomodoro;
    if (!p.active || p.paused) return;
    p.remainSec--;
    syncMiniChip();
    updateRingUI();
    syncFocusHorizonUI();
    if (p.remainSec <= 0) advancePhase(true);
  }

  function advancePhase(announce = false) {
    const st = ApolloStore.get();
    const p = st.pomodoro;
    if (p.phase === 'focus') {
      const completedMins = Math.round(p.focusSec / 60);
      if (typeof StudyStats !== 'undefined') StudyStats.recordFocus(completedMins, p.label);
      if (typeof SoundscapeEngine !== 'undefined' && SoundscapeEngine.getActive()) {
        setTimeout(() => { SoundscapeEngine.stop(); syncFocusHorizonUI(); }, 2000);
      }
      playFocusCompleteChime();
      showFocusCompleteToast(completedMins);
      if (p.cycle >= p.totalCycles) {
        stop();
        if (st.activeCard?.type === 'pomodoro') VoiceEngine.returnToIdle(true);
        if (announce) VoiceEngine.speak('All Pomodoro rounds complete, master. Excellent focus.');
        return;
      }
      p.phase = 'break';
      p.remainSec = p.breakSec;
      syncMiniChip();
      syncFocusHorizonUI();
      if (st.activeCard?.type === 'pomodoro') CardRenderer.render(st.activeCard);
      if (announce) {
        if (st.mode === 'AMBIENT_IDLE') CardRenderer.show({ type: 'pomodoro' });
        VoiceEngine.speak(`Focus round ${p.cycle} complete, master. Take a ${Math.round(p.breakSec / 60)} minute break.`);
      }
    } else {
      p.cycle++;
      p.phase = 'focus';
      p.remainSec = p.focusSec;
      syncMiniChip();
      syncFocusHorizonUI();
      if (st.activeCard?.type === 'pomodoro') CardRenderer.render(st.activeCard);
      if (announce) {
        if (st.mode === 'AMBIENT_IDLE') CardRenderer.show({ type: 'pomodoro' });
        VoiceEngine.speak(`Break finished, master. Beginning focus round ${p.cycle} of ${p.totalCycles}.`);
      }
    }
  }

  function togglePause() {
    const p = ApolloStore.get().pomodoro;
    p.paused = !p.paused;
    syncMiniChip();
    syncFocusHorizonUI();
    return p.paused;
  }

  function skipPhase() { advancePhase(false); }

  function stop() {
    const p = ApolloStore.get().pomodoro;
    p.active = false;
    p.paused = false;
    clearInterval(interval);
    interval = null;
    syncMiniChip();
    syncFocusHorizonUI();
  }

  return { start, togglePause, skipPhase, stop };
})();

const YouTubeStreamer = {
  playByQuery: async () => {},
  setPaused: () => {},
  close: () => {},
  resolveVideoId: async () => ({ id: '', title: '' })
};

const ReminderLifecycle = (() => {
  function formatTime12(d) {
    const h = (d.getHours() % 12) || 12;
    const m = String(d.getMinutes()).padStart(2, '0');
    return `${h}:${m} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
  }

  function add(hhmm, text, priority = 'normal') {
    const st = ApolloStore.get();
    const parts = String(hhmm || '').split(':');
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const now = new Date();
    const due = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number.isFinite(h) ? h : now.getHours(), Number.isFinite(m) ? m : now.getMinutes(), 0, 0);
    if (due.getTime() <= now.getTime()) due.setDate(due.getDate() + 1);
    const item = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      text: String(text || 'Reminder').trim() || 'Reminder',
      hhmm: `${String(due.getHours()).padStart(2, '0')}:${String(due.getMinutes()).padStart(2, '0')}`,
      time: formatTime12(due),
      dueAt: due.getTime(),
      dateKey: AlarmEngine.toDateKey(due),
      priority: priority === 'urgent' ? 'urgent' : 'normal',
      status: 'pending',
      fired: false,
      notifiedAt: null
    };
    if (!Array.isArray(st.reminders)) st.reminders = [];
    st.reminders.unshift(item);
    ApolloStore.saveReminders();
    if (typeof renderWhisperRail === 'function') renderWhisperRail();
    return item;
  }

  function markDone(id) {
    const st = ApolloStore.get();
    const r = (st.reminders || []).find((x) => x.id === id);
    if (!r) return;
    r.status = 'done';
    r.fired = true;
    ApolloStore.saveReminders();
    if (typeof renderWhisperRail === 'function') renderWhisperRail();
  }

  function snooze(id, mins = 10) {
    const st = ApolloStore.get();
    const r = (st.reminders || []).find((x) => x.id === id);
    if (!r) return;
    const due = new Date(Date.now() + mins * 60000);
    r.dueAt = due.getTime();
    r.hhmm = `${String(due.getHours()).padStart(2, '0')}:${String(due.getMinutes()).padStart(2, '0')}`;
    r.time = formatTime12(due);
    r.dateKey = AlarmEngine.toDateKey(due);
    r.status = 'pending';
    r.fired = false;
    r.notifiedAt = null;
    ApolloStore.saveReminders();
    if (typeof renderWhisperRail === 'function') renderWhisperRail();
    showToast(`Reminder snoozed for ${mins} minutes`);
  }

  function togglePriority(id) {
    const st = ApolloStore.get();
    const r = (st.reminders || []).find((x) => x.id === id);
    if (!r) return;
    r.priority = r.priority === 'urgent' ? 'normal' : 'urgent';
    ApolloStore.saveReminders();
    if (typeof renderWhisperRail === 'function') renderWhisperRail();
  }

  function remove(id) {
    const st = ApolloStore.get();
    st.reminders = (st.reminders || []).filter((x) => x.id !== id);
    ApolloStore.saveReminders();
    if (typeof renderWhisperRail === 'function') renderWhisperRail();
  }

  return { add, markDone, snooze, togglePriority, remove };
})();

function checkReminders(now) {
  AlarmEngine.check(now);
  if (typeof BedsideSleepEngine !== 'undefined') BedsideSleepEngine.tick(now);
  if (typeof ApolloModes !== 'undefined' && ApolloModes.tick) ApolloModes.tick(now);
  if (typeof ProactiveAlerts !== 'undefined') ProactiveAlerts.check(now);
  const st = ApolloStore.get();
  if (!Array.isArray(st.reminders)) return;
  const nowMs = now.getTime();
  const hhmm24 = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  let changed = false;
  for (const r of st.reminders) {
    if (!r || r.status === 'done' || r.fired) continue;
    if (r.status === 'overdue' && r.notifiedAt) continue;
    if (r.notifiedAt && (nowMs - r.notifiedAt) < 60000) continue;
    const dueTriggered = (typeof r.dueAt === 'number' && r.dueAt > 0 && nowMs >= r.dueAt);
    const legacyTriggered = (!r.dueAt && r.time === hhmm24);
    if (r.status === 'pending' && (dueTriggered || legacyTriggered)) {
      r.notifiedAt = nowMs;
      if (!r.dateKey) r.dateKey = AlarmEngine.toDateKey(now);
      if (r.priority === 'urgent') {
        changed = true;
        AlarmEngine.triggerUrgentReminder(r);
      } else if (st.deskMode === 'study' && typeof ApolloModes !== 'undefined' && ApolloModes.holdReminder) {
        // Hold non-urgent normal reminders until break / exiting Study Mode
        r.status = 'held';
        changed = true;
        ApolloModes.holdReminder(r);
        showToast(`Reminder held for break: ${String(r.text || '').slice(0, 28)}`);
      } else {
        r.status = 'overdue';
        changed = true;
        if (st.sleep?.silentOutput || st.mode === 'BEDSIDE_SLEEP' || st.mode === 'DEEP_SLEEP') {
          ApolloStore.pushMorningInbox({
            ts: nowMs,
            kind: 'reminder',
            query: `Reminder (${r.time || 'Overnight'})`,
            speak: `Overnight reminder: ${r.text}.`,
            display: r.text
          });
          if (typeof BedsideSleepEngine !== 'undefined') BedsideSleepEngine.syncAgentIndicator();
        } else {
          try {
            NativeBridge.requestAudioFocus(true);
            AlarmEngine.RingAudio.playGentleChime();
            CardRenderer.show({ type: 'reminder', data: r });
            VoiceEngine.speak(`Reminder, master: ${r.text}.`);
          } catch (err) {
            if (typeof console !== 'undefined' && console.warn) {
              console.warn('[Apollo] checkReminders error:', err);
            }
          }
        }
      }
    }
  }
  if (changed) {
    ApolloStore.saveReminders();
    renderWhisperRail();
  }
}

function findNextChronologicalAlarm(alarms) {
  const enabled = (alarms || []).filter((a) => a && a.enabled && typeof a.hhmm === 'string' && a.hhmm.includes(':'));
  if (!enabled.length) return null;
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const todayDow = now.getDay();
  const todayKey = AlarmEngine.toDateKey(now);
  let best = null;
  let bestDelta = Infinity;
  for (const al of enabled) {
    const parts = al.hhmm.split(':');
    const alMin = (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
    const rep = al.repeat || (al.oneShot ? 'once' : 'daily');
    const days = rep === 'weekdays' ? [1, 2, 3, 4, 5]
      : rep === 'weekends' ? [0, 6]
      : rep === 'custom' && Array.isArray(al.days) && al.days.length ? al.days
      : null;
    for (let offset = 0; offset <= 7; offset++) {
      if (offset === 0 && al.lastFiredDate === todayKey) continue;
      const checkDow = (todayDow + offset) % 7;
      if (days && !days.includes(checkDow)) continue;
      const delta = offset * 1440 + (alMin - nowMin);
      if (delta <= 0) continue;
      if (delta < bestDelta) { bestDelta = delta; best = al; }
      break;
    }
  }
  return best ? Object.assign({}, best, { deltaMin: bestDelta }) : null;
}

function formatDeltaCountdown(deltaMin) {
  if (typeof deltaMin !== 'number' || !Number.isFinite(deltaMin) || deltaMin <= 0) return '';
  const hrs = Math.floor(deltaMin / 60);
  const mins = Math.round(deltaMin % 60);
  if (hrs > 0 && mins > 0) return `in ${hrs}h ${mins}m`;
  if (hrs > 0) return `in ${hrs}h`;
  return `in ${mins}m`;
}

function renderWhisperRail() {
  const st = ApolloStore.get();
  const wCfg = (typeof CustomLayoutEngine !== 'undefined') ? CustomLayoutEngine.get().widgets : null;
  const maxFocus = Math.max(1, Math.min(4, Number(wCfg?.focus?.maxItems) || 2));
  const showCountdown = wCfg ? wCfg.alarm.showCountdown !== false : true;

  const nextAlarm = findNextChronologicalAlarm(st.alarms);
  const activeRems = (st.reminders || []).filter((r) => r && r.status !== 'done' && !r.fired);
  const overdueRem = activeRems.find((r) => r.status === 'overdue');
  const nextRem = overdueRem || activeRems[0] || null;
  const pendingTasks = (st.tasks || []).filter((t) => !t.done).slice(0, maxFocus);
  const focusItems = [...pendingTasks];

  const remSlot = $('whisper-alarm-slot');
  const taskSlot = $('whisper-tasks-slot');
  const remLine = $('whisper-rem-text');
  const alarmKicker = $('whisper-alarm-kicker');
  const alarmText = $('whisper-alarm-text');

  if (nextAlarm) {
    if (remSlot) remSlot.classList.remove('hidden-slot');
    const cdStr = (showCountdown && nextAlarm.deltaMin) ? ` · ${formatDeltaCountdown(nextAlarm.deltaMin)}` : '';
    if (alarmKicker) alarmKicker.textContent = `NEXT ALARM · ${nextAlarm.labelTime}${cdStr}`;
    if (alarmText) alarmText.textContent = nextAlarm.label;
    if (remLine) {
      if (nextRem) {
        const tag = nextRem.status === 'overdue' ? 'OVERDUE' : 'REMINDER';
        remLine.textContent = `${tag} · ${nextRem.time}: ${nextRem.text}`;
        remLine.style.display = 'block';
      } else {
        remLine.style.display = 'none';
      }
    }
  } else if (nextRem) {
    if (remSlot) remSlot.classList.remove('hidden-slot');
    const tag = nextRem.status === 'overdue' ? 'OVERDUE REMINDER' : 'NEXT REMINDER';
    if (alarmKicker) alarmKicker.textContent = `${tag} · ${nextRem.time}`;
    if (alarmText) alarmText.textContent = nextRem.text;
    if (remLine) remLine.style.display = 'none';
  } else {
    if (remSlot) remSlot.classList.add('hidden-slot');
    if (remLine) remLine.style.display = 'none';
  }

  if (focusItems.length > 0) {
    if (taskSlot) taskSlot.classList.remove('hidden-slot');
    for (let idx = 1; idx <= 4; idx++) {
      const lineEl = $(`whisper-task-${idx}`);
      if (!lineEl) continue;
      const item = focusItems[idx - 1];
      if (item) {
        lineEl.innerHTML = `<span class="task-bullet-micro"></span><span>${escHTML(item.text)}</span>`;
        lineEl.style.display = 'inline-flex';
      } else {
        lineEl.style.display = 'none';
      }
    }
  } else {
    if (taskSlot) taskSlot.classList.add('hidden-slot');
  }

  const rail = $('whisper-rail');
  const wasEmpty = rail ? rail.classList.contains('empty') : true;
  const isEmpty = !nextAlarm && !nextRem && focusItems.length === 0;
  if (rail) rail.classList.toggle('empty', isEmpty);
  if (wasEmpty !== isEmpty && FlipClockRenderer.fitStandbyClock) {
    FlipClockRenderer.fitStandbyClock();
  }
}

(function bindWhisperRailTap() {
  const wire = () => {
    const slot = $('whisper-alarm-slot');
    if (slot && !slot.onclick) {
      slot.onclick = (ev) => {
        if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
        if (typeof CardRenderer === 'undefined') return;
        const stNow = ApolloStore.get();
        if ((stNow.alarms || []).some((a) => a.enabled)) {
          CardRenderer.show({ type: 'alarms' });
        } else {
          CardRenderer.show({ type: 'reminders' });
        }
      };
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})();

const CardRenderer = (() => {
  function renderQuickChips(card) {
    const row = $('quick-chips-row');
    if (!row) return;
    const st = ApolloStore.get();
    if (st.mode === 'AMBIENT_IDLE' || st.mode === 'BEDSIDE_SLEEP' || st.mode === 'DEEP_SLEEP' || st.mode === 'BLACKOUT_SLEEP' || st.mode === 'MUSIC_MODE') {
      row.classList.add('empty');
      row.innerHTML = '';
      return;
    }
    const type = card?.type || '';
    let chips = [];
    if (type === 'weather') {
      chips = [
        { label: "Tomorrow's weather", cmd: 'What will the weather be like tomorrow?' },
        { label: 'Brief me', cmd: 'Brief me' }
      ];
    } else if (type === 'tasks') {
      chips = [
        { label: 'Show reminders', cmd: 'Show my reminders' },
        { label: 'Brief me', cmd: 'Brief me' }
      ];
    } else if (type === 'timer') {
      chips = [
        { label: '+5 minutes', cmd: 'Add 5 minutes to it' },
        { label: 'Break time', cmd: 'Break time' }
      ];
    } else if (type === 'pomodoro') {
      chips = [
        { label: 'Break time', cmd: 'Break time' },
        { label: 'Show tasks', cmd: 'Show my tasks' }
      ];
    } else if (type === 'summary') {
      chips = [
        { label: 'Simpler explanation', cmd: 'Explain that more simply' },
        { label: 'Give an example', cmd: 'Give me an example of that' }
      ];
    } else if (type === 'quiz') {
      chips = [
        { label: 'Skip question', cmd: 'Skip question' },
        { label: 'Stop quiz', cmd: 'Stop quiz' }
      ];
    } else if (type === 'soundscapes') {
      chips = [
        { label: 'Stop Soundscape', cmd: 'Stop soundscape' },
        { label: 'Study mode', cmd: 'Study mode' }
      ];
    } else if (st.mode === 'LISTENING' || st.mode === 'FOLLOW_UP') {
      chips = [
        { label: 'Brief me', cmd: 'Brief me' },
        { label: 'Weather & AQI', cmd: 'What is the weather today?' },
        { label: 'Study mode', cmd: 'Study mode' }
      ];
    }
    const loopSugs = LoopEngine.getPendingChips();
    if (loopSugs.length) {
      chips = [...loopSugs.map((s) => ({ label: s.label, sugId: s.id })), ...chips].slice(0, 4);
    }
    if (!chips.length) {
      row.classList.add('empty');
      row.innerHTML = '';
      return;
    }
    row.classList.remove('empty');
    row.innerHTML = chips.map((c, i) => `<button class="quick-chip" data-qchip="${i}" type="button">${escHTML(c.label)}</button>`).join('');
    row.querySelectorAll('[data-qchip]').forEach((btn) => {
      btn.onclick = () => {
        const c = chips[Number(btn.dataset.qchip)];
        if (c && c.sugId) {
          LoopEngine.applySuggestion(c.sugId);
          renderQuickChips(card);
        } else if (c) {
          VoiceEngine.runExternalCommand(c.cmd);
        }
      };
    });
  }

  ApolloStore.subscribe((st, topic) => {
    if (topic === 'mode') renderQuickChips(st.activeCard);
  });

  let autoDismissTimer = null;
  function cancelCardAutoDismiss() {
    if (autoDismissTimer) {
      clearTimeout(autoDismissTimer);
      autoDismissTimer = null;
    }
  }

  function isVoiceBusyForCard() {
    const st = ApolloStore.get();
    if (st.mode === 'LISTENING' || st.mode === 'THINKING' || st.mode === 'FOLLOW_UP') return true;
    if (typeof VoiceEngine !== 'undefined' && VoiceEngine.isSpeaking && VoiceEngine.isSpeaking()) return true;
    return false;
  }

  function getCardAutoDismissMs(card) {
    if (!card) return 0;
    if (card.type === 'alarm_ringing' || card.type === 'summary_stream') return 0;
    const st = ApolloStore.get();
    if (st.ringingAlarm) return 0;
    const cfgSec = (typeof CustomLayoutEngine !== 'undefined') ? Number(CustomLayoutEngine.get().widgets.answer.autoDismissSec) : 0;
    if (cfgSec && cfgSec > 0) return cfgSec * 1000;
    if (card.type === 'summary' || !card.type) {
      const body = String(card.data?.body || '');
      if (body.length > 240 || body.split(/\r?\n/).length >= 5) return 12000;
    }
    return 10000;
  }

  function scheduleCardAutoDismiss(ms) {
    cancelCardAutoDismiss();
    const st = ApolloStore.get();
    const card = st.activeCard;
    if (!card || card.type === 'alarm_ringing' || card.type === 'summary_stream' || st.ringingAlarm) return;
    if (isVoiceBusyForCard()) return;
    const delayMs = (typeof ms === 'number' && ms > 0) ? ms : getCardAutoDismissMs(card);
    if (!delayMs || delayMs <= 0) return;
    autoDismissTimer = setTimeout(() => {
      autoDismissTimer = null;
      const cur = ApolloStore.get();
      if (!cur.activeCard || cur.activeCard !== card || cur.activeCard.type === 'alarm_ringing' || cur.ringingAlarm) return;
      if (isVoiceBusyForCard()) return;
      if (typeof VoiceEngine !== 'undefined' && VoiceEngine.returnToIdle) {
        VoiceEngine.returnToIdle(true);
      }
    }, delayMs);
  }

  function bindCardInteractions(mount) {
    if (mount && !mount._apolloCardInteractBound) {
      mount._apolloCardInteractBound = true;
      const resetDismissOnInteract = () => {
        const st = ApolloStore.get();
        if (!st.activeCard || st.activeCard.type === 'alarm_ringing' || st.ringingAlarm) return;
        if (!isVoiceBusyForCard()) scheduleCardAutoDismiss();
      };
      mount.addEventListener('pointerdown', resetDismissOnInteract, { passive: true });
      mount.addEventListener('touchstart', resetDismissOnInteract, { passive: true });
      mount.addEventListener('wheel', resetDismissOnInteract, { passive: true });
      mount.addEventListener('scroll', resetDismissOnInteract, { passive: true, capture: true });
    }
    const ov = $('active-overlay');
    if (ov && !ov._apolloBackdropBound) {
      ov._apolloBackdropBound = true;
      ov.addEventListener('pointerdown', (e) => {
        const st = ApolloStore.get();
        if (!st.activeCard || st.activeCard.type === 'alarm_ringing' || st.ringingAlarm) return;
        if (e.target && e.target.closest && e.target.closest('#card-mount, .active-controls-row, .quick-chips-row, #active-mini-clock, #status-pill, #thinking-stage, #follow-up-pill, button, a')) {
          return;
        }
        cancelCardAutoDismiss();
        if (typeof ApolloInterruptController !== 'undefined') ApolloInterruptController.interrupt('tap_backdrop');
        if (typeof VoiceEngine !== 'undefined' && VoiceEngine.returnToIdle) VoiceEngine.returnToIdle(true);
      });
    }
  }

  function show(card) {
    const st = ApolloStore.get();
    if (st.sleep?.silentOutput && card && card.type !== 'alarm_ringing' && card.type !== 'morning_handover') {
      return;
    }
    cancelCardAutoDismiss();
    st.activeCard = card;
    render(card);
    renderQuickChips(card);
    UIMotion.syncTargets();
    if (!isVoiceBusyForCard()) scheduleCardAutoDismiss();
    requestAnimationFrame(() => {
      const curMode = ApolloStore.get().mode;
      const ov = $('active-overlay');
      if (ov && curMode !== 'AMBIENT_IDLE' && curMode !== 'MUSIC_MODE' && curMode !== 'BEDSIDE_SLEEP' && curMode !== 'DEEP_SLEEP' && curMode !== 'BLACKOUT_SLEEP') {
        ov.classList.add('interactive', 'visible');
        ov.style.opacity = '1';
        ov.style.pointerEvents = 'auto';
      }
    });
  }

  function render(card) {
    const mount = $('card-mount');
    if (!mount) return;
    bindCardInteractions(mount);
    if (!card) {
      cancelCardAutoDismiss();
      if (mount.innerHTML) {
        mount.classList.add('exiting');
        setTimeout(() => {
          if (!ApolloStore.get().activeCard) { mount.innerHTML = ''; mount.classList.remove('exiting'); }
        }, 190);
      }
      renderQuickChips(null);
      return;
    }
    mount.classList.remove('exiting');
    const st = ApolloStore.get();

    if (card.type === 'weather') {
      const w = st.weather || { temp: 27, feelsLike: 28, humidity: 42, wind: 9, rainProb: 10, uvMax: 6, condition: 'Clear', hi: 32, lo: 19, forecast5: [] };
      const a = st.air || { pm2_5: 44, pm10: 88, nitrogen_dioxide: 22, ozone: 38, naqi: { value: 92, category: 'Satisfactory', color: '#9CD068', advice: 'Air quality is comfortable.' } };
      const pct = Math.min(100, Math.max(4, Math.round((a.naqi.value / 500) * 100)));
      const fcHtml = Array.isArray(w.forecast5) && w.forecast5.length ? `
          <div class="wx-forecast-strip stagger-item stagger-3">
            ${w.forecast5.map((d) => `
              <div class="wx-fc-day">
                <span class="wx-fc-name mono">${escHTML(d.dayName)}</span>
                <div class="wx-fc-icon">${WeatherPollutionService.iconSVG(d.sky)}</div>
                <span class="wx-fc-temps tabular mono">${d.hi}° / ${d.lo}°</span>
              </div>`).join('')}
          </div>` : '';
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>${escHTML(st.config.city)} · WEATHER &amp; AIR QUALITY</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="card-hero-row stagger-item stagger-2">
            <div class="card-hero-left">
              <div class="card-wx-svg">${WeatherPollutionService.iconSVG(WeatherPollutionService.resolveSkyType())}</div>
              <div class="card-big-num tabular">${Math.round(w.temp)}°</div>
              <div class="card-sub-col">
                <div class="card-title">${escHTML(w.condition)}</div>
                <div class="card-subtitle mono">H ${Math.round(w.hi)}° · L ${Math.round(w.lo)}° · Feels ${Math.round(w.feelsLike)}°</div>
              </div>
            </div>
          </div>
          <div class="metrics-grid stagger-item stagger-3">
            <div class="metric-cell"><span class="metric-label mono">Humidity</span><span class="metric-val mono">${Math.round(w.humidity)}%</span></div>
            <div class="metric-cell"><span class="metric-label mono">Wind</span><span class="metric-val mono">${Math.round(w.wind)} km/h</span></div>
            <div class="metric-cell"><span class="metric-label mono">Clouds</span><span class="metric-val mono">${Math.round(w.cloudCover ?? 0)}%</span></div>
            <div class="metric-cell"><span class="metric-label mono">Solar</span><span class="metric-val mono">${Math.round(w.radiation ?? 0)} W/m²</span></div>
          </div>
          ${fcHtml}
          <div class="aqi-panel stagger-item stagger-4">
            <div class="aqi-top-row">
              <span class="mono" style="font-size:12px;color:${escHTML(a.naqi.color)};font-weight:500;">INDIAN CPCB AQI ${a.naqi.value} · ${escHTML(a.naqi.category.toUpperCase())}</span>
              <span class="mono" style="font-size:11px;color:var(--ink-secondary);">US AQI ${a.us_aqi ?? '--'}</span>
            </div>
            <div class="aqi-bar-track"><div class="aqi-bar-fill" style="width:${pct}%;background:${escHTML(a.naqi.color)};"></div></div>
            <div class="pollutant-row mono">
              <div class="pollutant-chip"><span>PM2.5</span><strong>${Math.round(a.pm2_5 ?? 0)} µg</strong></div>
              <div class="pollutant-chip"><span>PM10</span><strong>${Math.round(a.pm10 ?? 0)} µg</strong></div>
              <div class="pollutant-chip"><span>NO₂</span><strong>${Math.round(a.nitrogen_dioxide ?? 0)} µg</strong></div>
              <div class="pollutant-chip"><span>O₃</span><strong>${Math.round(a.ozone ?? 0)} µg</strong></div>
            </div>
          </div>
        </div>`;
    } else if (card.type === 'timer') {
      const t = st.timer;
      const frac = t.totalSec > 0 ? Math.max(0, Math.min(1, t.remainSec / t.totalSec)) : 1;
      const dashOff = (RING_CIRC * (1 - frac)).toFixed(2);
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot pulse"></span><span>${escHTML(t.label)}</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Minimize</button>
          </div>
          <div class="ring-layout stagger-item stagger-2">
            <div class="ring-box">
              <svg class="ring-svg" viewBox="0 0 128 128">
                <circle class="ring-track" cx="64" cy="64" r="56"/>
                <circle class="ring-prog" id="card-timer-ring" cx="64" cy="64" r="56"
                  stroke-dasharray="${RING_CIRC.toFixed(2)}" stroke-dashoffset="${dashOff}"/>
              </svg>
              <div class="ring-center mono" id="card-timer-pct">${Math.round(frac * 100)}%</div>
            </div>
            <div class="card-big-num mono" id="card-timer-val" style="font-size:74px;">${formatMMSS(t.remainSec)}</div>
          </div>
          <div class="card-actions stagger-item stagger-3">
            <button class="hw-btn mono" id="btn-timer-plus1" type="button">+1m</button>
            <button class="hw-btn mono" id="btn-timer-plus5" type="button">+5m</button>
            <button class="hw-btn accent" id="btn-timer-toggle" type="button">${t.paused ? 'Resume' : 'Pause'}</button>
            <button class="hw-btn danger" id="btn-timer-cancel" type="button">Cancel</button>
          </div>
        </div>`;
      if ($('btn-timer-plus1')) $('btn-timer-plus1').onclick = () => { TimerEngine.addSeconds(60); };
      if ($('btn-timer-plus5')) $('btn-timer-plus5').onclick = () => { TimerEngine.addSeconds(300); };
      const timerToggleBtn = $('btn-timer-toggle');
      if (timerToggleBtn) timerToggleBtn.onclick = () => {
        if (t.paused) TimerEngine.resume(); else TimerEngine.pause();
        timerToggleBtn.textContent = t.paused ? 'Resume' : 'Pause';
      };
      if ($('btn-timer-cancel')) $('btn-timer-cancel').onclick = () => {
        TimerEngine.cancel();
        VoiceEngine.returnToIdle();
      };
    } else if (card.type === 'stopwatch') {
      const sw = st.stopwatch;
      const ms = StopwatchEngine.getElapsedMs();
      const frac = ((ms / 1000) % 60) / 60;
      const dashOff = (RING_CIRC * (1 - frac)).toFixed(2);
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot ${sw.running ? 'pulse' : ''}"></span><span>STOPWATCH</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Minimize</button>
          </div>
          <div class="ring-layout stagger-item stagger-2">
            <div class="ring-box">
              <svg class="ring-svg" viewBox="0 0 128 128">
                <circle class="ring-track" cx="64" cy="64" r="56"/>
                <circle class="ring-prog" id="card-sw-ring" cx="64" cy="64" r="56"
                  stroke-dasharray="${RING_CIRC.toFixed(2)}" stroke-dashoffset="${dashOff}"/>
              </svg>
              <div class="ring-center mono">60s</div>
            </div>
            <div class="card-big-num mono" id="card-sw-val" style="font-size:66px;">${formatStopwatch(ms)}</div>
          </div>
          ${sw.laps.length ? `<div class="lap-list mono stagger-item stagger-2">${sw.laps.map((l) => `
            <div class="lap-row"><span>LAP ${String(l.num).padStart(2, '0')}</span><span>+${formatStopwatch(l.splitMs)}</span><span>${formatStopwatch(l.totalMs)}</span></div>`).join('')}</div>` : ''}
          <div class="card-actions stagger-item stagger-3">
            <button class="hw-btn" id="btn-sw-lap" type="button">Lap</button>
            <button class="hw-btn accent" id="btn-sw-toggle" type="button">${sw.running ? 'Pause' : 'Start'}</button>
            <button class="hw-btn danger" id="btn-sw-reset" type="button">Reset</button>
          </div>
        </div>`;
      const swToggleBtn = $('btn-sw-toggle');
      if (swToggleBtn) swToggleBtn.onclick = () => {
        const running = StopwatchEngine.toggle();
        swToggleBtn.textContent = running ? 'Pause' : 'Start';
        const dot = mount.querySelector('.card-kicker .dot');
        if (dot) dot.classList.toggle('pulse', running);
      };
      if ($('btn-sw-lap')) $('btn-sw-lap').onclick = () => StopwatchEngine.lap();
      if ($('btn-sw-reset')) $('btn-sw-reset').onclick = () => StopwatchEngine.reset();
    } else if (card.type === 'alarms' || card.type === 'reminders') {
      AlarmEngine.normalizeState();
      if (!card._draft) {
        const nowD = new Date();
        const nextMin = Math.ceil(nowD.getMinutes() / 5) * 5;
        const dH = (nowD.getHours() + (nextMin >= 60 ? 1 : 0)) % 24;
        const dM = nextMin % 60;
        card._draft = {
          mode: card.type === 'reminders' ? 'reminder' : 'alarm',
          hour12: (dH % 12) || 12,
          minute: dM,
          ampm: dH >= 12 ? 'PM' : 'AM',
          repeat: 'once',
          days: [1, 2, 3, 4, 5],
          urgent: false,
          label: card.type === 'reminders' ? 'Hydrate' : 'Morning Alarm'
        };
      }
      const dr = card._draft;
      const alarmsList = st.alarms || [];
      const activeRems = PrivacyEngine.isEnabled() ? [] : (st.reminders || []).filter((r) => r && r.status !== 'done' && !r.fired);
      const curTone = VoiceEngine.getAlarmTone ? VoiceEngine.getAlarmTone() : 'morning_flower';
      const toneList = VoiceEngine.getAlarmTones ? VoiceEngine.getAlarmTones() : [];
      const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
      const quickLabels = dr.mode === 'alarm'
        ? ['Morning Alarm', 'Wake Up', 'Focus', 'Stretch']
        : ['Hydrate', 'Stretch', 'Break', 'Meds'];
      const isSameDays = (al, key) => {
        const rep = al.repeat || (al.oneShot ? 'once' : 'daily');
        if (key === 'once') return rep === 'once';
        if (key === 'weekdays') return rep === 'weekdays';
        if (key === 'weekends') return rep === 'weekends';
        if (key === 'every') return rep === 'daily';
        return false;
      };
      const hasAlDay = (al, dow) => {
        const rep = al.repeat || (al.oneShot ? 'once' : 'daily');
        if (rep === 'daily') return true;
        if (rep === 'weekdays') return dow >= 1 && dow <= 5;
        if (rep === 'weekends') return dow === 0 || dow === 6;
        if (rep === 'custom' && Array.isArray(al.days)) return al.days.includes(dow);
        return false;
      };
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>ALARMS &amp; REMINDERS</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>

          <div class="alarm-stepper-bar stagger-item stagger-1">
            <div class="alarm-panel-tabs">
              <button class="alarm-day-chip mono ${dr.mode === 'alarm' ? 'on' : ''}" data-draft-mode="alarm" type="button">New Alarm</button>
              <button class="alarm-day-chip mono ${dr.mode === 'reminder' ? 'on' : ''}" data-draft-mode="reminder" type="button">New Reminder</button>
              ${dr.mode === 'reminder'
                ? `<button class="alarm-day-chip mono ${dr.urgent ? 'on' : ''}" id="btn-draft-urgent" type="button">${dr.urgent ? 'URGENT: ON' : 'Urgent: Off'}</button>`
                : ''}
            </div>
            <div class="alarm-stepper-top">
              <div class="alarm-stepper-group">
                <button class="alarm-stepper-btn mono" data-step="hr:-1" type="button">-</button>
                <span class="alarm-stepper-val tabular" id="draft-hr">${String(dr.hour12).padStart(2, '0')}</span>
                <button class="alarm-stepper-btn mono" data-step="hr:1" type="button">+</button>
                <span class="mono" style="font-size:18px;font-weight:700;">:</span>
                <button class="alarm-stepper-btn mono" data-step="min:-5" type="button">-5</button>
                <span class="alarm-stepper-val tabular" id="draft-min">${String(dr.minute).padStart(2, '0')}</span>
                <button class="alarm-stepper-btn mono" data-step="min:5" type="button">+5</button>
                <button class="alarm-stepper-btn mono" id="btn-draft-ampm" type="button">${dr.ampm}</button>
              </div>
              <button class="hw-btn accent mono" id="btn-draft-add" type="button">+ Add ${dr.mode === 'alarm' ? 'Alarm' : 'Reminder'}</button>
            </div>
            ${dr.mode === 'alarm' ? `
              <div class="alarm-days-row" style="margin-top:8px;">
                <button class="alarm-day-chip mono ${dr.repeat === 'once' ? 'on' : ''}" data-draft-rep="once" type="button">Once</button>
                <button class="alarm-day-chip mono ${dr.repeat === 'daily' ? 'on' : ''}" data-draft-rep="daily" type="button">Daily</button>
                <button class="alarm-day-chip mono ${dr.repeat === 'weekdays' ? 'on' : ''}" data-draft-rep="weekdays" type="button">Weekdays</button>
                <button class="alarm-day-chip mono ${dr.repeat === 'weekends' ? 'on' : ''}" data-draft-rep="weekends" type="button">Weekends</button>
              </div>
            ` : ''}
            <div class="alarm-days-row" style="margin-top:6px;">
              ${quickLabels.map((lbl) => `<button class="alarm-day-chip mono ${dr.label === lbl ? 'on' : ''}" data-draft-lbl="${escHTML(lbl)}" type="button">${escHTML(lbl)}</button>`).join('')}
            </div>
          </div>

          <div class="alarm-section-head mono stagger-item stagger-2">
            <span>ALARMS · ${alarmsList.length}</span>
          </div>
          <div class="card-list stagger-item stagger-2">
            ${alarmsList.length ? alarmsList.map((al) => `
              <div class="alarm-row">
                <div style="flex:1 1 220px;">
                  <div class="alarm-time-big tabular">${escHTML(al.labelTime)}</div>
                  <div class="card-subtitle">${escHTML(al.label)} · ${escHTML(AlarmEngine.formatDaysLabel(al))}</div>
                  <div class="alarm-days-row">
                    <button class="alarm-day-chip mono ${isSameDays(al, 'once') ? 'on' : ''}" data-al-day="${al.id}:once" type="button">Once</button>
                    <button class="alarm-day-chip mono ${isSameDays(al, 'weekdays') ? 'on' : ''}" data-al-day="${al.id}:weekdays" type="button">Weekdays</button>
                    <button class="alarm-day-chip mono ${isSameDays(al, 'weekends') ? 'on' : ''}" data-al-day="${al.id}:weekends" type="button">Weekends</button>
                    <button class="alarm-day-chip mono ${isSameDays(al, 'every') ? 'on' : ''}" data-al-day="${al.id}:every" type="button">Daily</button>
                  </div>
                  <div class="alarm-days-row" style="margin-top:4px;">
                    ${dayLabels.map((dl, idx) => `<button class="alarm-day-chip mini mono ${hasAlDay(al, idx) ? 'on' : ''}" data-al-dow="${al.id}:${idx}" type="button">${dl}</button>`).join('')}
                  </div>
                </div>
                <div class="alarm-row-actions">
                  <button class="alarm-toggle-pill mono ${al.enabled ? 'on' : ''}" data-al-toggle="${al.id}" type="button">${al.enabled ? 'ON' : 'OFF'}</button>
                  <button class="hw-btn danger row-del-btn" data-al-del="${al.id}" type="button">Del</button>
                </div>
              </div>`).join('') : '<div class="card-subtitle">No alarms yet. Use the stepper above to add one.</div>'}
          </div>

          <div class="alarm-section-head mono stagger-item stagger-2">
            <span>REMINDERS · ${activeRems.length}</span>
          </div>
          <div class="card-list stagger-item stagger-2">
            ${PrivacyEngine.isEnabled()
              ? '<div class="card-subtitle">Privacy Mode is active. Say "Apollo, privacy mode off" to view reminders.</div>'
              : (activeRems.length ? activeRems.map((r) => `
              <div class="card-list-row">
                <span class="row-text">
                  <strong class="mono" style="color:var(--accent);margin-right:8px;">${escHTML(r.time)}</strong>${escHTML(r.text)}
                  ${r.priority === 'urgent' ? '<span class="rem-badge-urgent mono">URGENT</span>' : ''}
                  ${r.status === 'overdue' ? '<span class="rem-badge-overdue mono">OVERDUE</span>' : ''}
                </span>
                <div class="row-actions">
                  <button class="alarm-day-chip mono ${r.priority === 'urgent' ? 'on' : ''}" data-rem-urg="${r.id}" type="button">Urgent</button>
                  <button class="hw-btn accent" data-rem-done="${r.id}" type="button">Done</button>
                  <button class="hw-btn danger row-del-btn" data-rem-del="${r.id}" type="button">Del</button>
                </div>
              </div>`).join('') : '<div class="card-subtitle">No active reminders.</div>')}
          </div>

          <div class="alarm-days-row stagger-item stagger-3" style="margin-top:10px;">
            <span class="mono" style="font-size:11px;color:var(--ink-secondary);margin-right:6px;">RINGTONE:</span>
            ${toneList.map((t) => `<button class="alarm-day-chip mono ${curTone === t.id ? 'on' : ''}" data-al-tone="${t.id}" type="button">${escHTML(t.label)}</button>`).join('')}
          </div>
          <div class="card-actions stagger-item stagger-3">
            <button class="hw-btn accent mono" id="btn-al-test" type="button">Test Ring</button>
          </div>
        </div>`;

      mount.querySelectorAll('[data-draft-mode]').forEach((b) => {
        b.onclick = () => {
          dr.mode = b.dataset.draftMode === 'reminder' ? 'reminder' : 'alarm';
          dr.label = dr.mode === 'reminder' ? 'Hydrate' : 'Morning Alarm';
          render(card);
        };
      });
      const urgDraftBtn = $('btn-draft-urgent');
      if (urgDraftBtn) urgDraftBtn.onclick = () => { dr.urgent = !dr.urgent; render(card); };
      mount.querySelectorAll('[data-step]').forEach((b) => {
        b.onclick = () => {
          const [fld, deltaStr] = b.dataset.step.split(':');
          const d = parseInt(deltaStr, 10) || 0;
          if (fld === 'hr') {
            dr.hour12 = ((dr.hour12 - 1 + d + 12) % 12) + 1;
          } else if (fld === 'min') {
            dr.minute = (dr.minute + d + 60) % 60;
          }
          render(card);
        };
      });
      const ampmBtn = $('btn-draft-ampm');
      if (ampmBtn) ampmBtn.onclick = () => { dr.ampm = dr.ampm === 'AM' ? 'PM' : 'AM'; render(card); };
      mount.querySelectorAll('[data-draft-rep]').forEach((b) => {
        b.onclick = () => { dr.repeat = b.dataset.draftRep; render(card); };
      });
      mount.querySelectorAll('[data-draft-lbl]').forEach((b) => {
        b.onclick = () => { dr.label = b.dataset.draftLbl; render(card); };
      });
      const addDraftBtn = $('btn-draft-add');
      if (addDraftBtn) {
        addDraftBtn.onclick = () => {
          let h24 = dr.hour12 % 12;
          if (dr.ampm === 'PM') h24 += 12;
          const hhmm = `${String(h24).padStart(2, '0')}:${String(dr.minute).padStart(2, '0')}`;
          if (dr.mode === 'alarm') {
            const isOnce = dr.repeat === 'once';
            const days = dr.repeat === 'weekdays' ? [1, 2, 3, 4, 5] : dr.repeat === 'weekends' ? [0, 6] : null;
            AlarmEngine.add(hhmm, dr.label || 'Alarm', isOnce, days, dr.repeat);
          } else {
            ReminderLifecycle.add(hhmm, dr.label || 'Reminder', dr.urgent ? 'urgent' : 'normal');
          }
          render(card);
        };
      }
      mount.querySelectorAll('[data-al-toggle]').forEach((b) => {
        b.onclick = () => { AlarmEngine.toggle(Number(b.dataset.alToggle)); render(card); };
      });
      mount.querySelectorAll('[data-al-del]').forEach((b) => {
        b.onclick = () => { AlarmEngine.remove(Number(b.dataset.alDel)); render(card); };
      });
      mount.querySelectorAll('[data-al-day]').forEach((b) => {
        b.onclick = () => {
          const [idStr, key] = b.dataset.alDay.split(':');
          const id = Number(idStr);
          if (key === 'once') AlarmEngine.setDays(id, null, true, 'once');
          else if (key === 'weekdays') AlarmEngine.setDays(id, [1, 2, 3, 4, 5], false, 'weekdays');
          else if (key === 'weekends') AlarmEngine.setDays(id, [0, 6], false, 'weekends');
          else AlarmEngine.setDays(id, null, false, 'daily');
          render(card);
        };
      });
      mount.querySelectorAll('[data-al-dow]').forEach((b) => {
        b.onclick = () => {
          const [idStr, dowStr] = b.dataset.alDow.split(':');
          AlarmEngine.toggleDay(Number(idStr), Number(dowStr));
          render(card);
        };
      });
      mount.querySelectorAll('[data-rem-urg]').forEach((b) => {
        b.onclick = () => { ReminderLifecycle.togglePriority(Number(b.dataset.remUrg)); render(card); };
      });
      mount.querySelectorAll('[data-rem-done]').forEach((b) => {
        b.onclick = () => { ReminderLifecycle.markDone(Number(b.dataset.remDone)); render(card); };
      });
      mount.querySelectorAll('[data-rem-del]').forEach((b) => {
        b.onclick = () => { ReminderLifecycle.remove(Number(b.dataset.remDel)); render(card); };
      });
      mount.querySelectorAll('[data-al-tone]').forEach((b) => {
        b.onclick = () => {
          if (VoiceEngine.setAlarmTone) VoiceEngine.setAlarmTone(b.dataset.alTone);
          VoiceEngine.playAlarmPattern(0.45);
          render(card);
        };
      });
      if ($('btn-al-test')) $('btn-al-test').onclick = () => AlarmEngine.testRing();
    } else if (card.type === 'alarm_ringing') {
      const al = card.data || { labelTime: 'NOW', label: 'Alarm' };
      mount.innerHTML = `
        <div class="apollo-card alarm-ringing-pulse">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot pulse"></span><span>ALARM RINGING</span></div>
          </div>
          <div class="card-big-num tabular stagger-item stagger-2" style="font-size:80px;">${escHTML(al.labelTime)}</div>
          <div class="card-title stagger-item stagger-2">${escHTML(al.label)}</div>
          <div class="alarm-ring-stack stagger-item stagger-3">
            <button class="alarm-snooze-hero mono" id="btn-al-snooze5" type="button">TAP TO SNOOZE · 5 MIN</button>
            <div class="alarm-ring-mid">
              <button class="hw-btn" id="btn-al-snooze9" type="button">Snooze 9m</button>
              <span class="mono" style="font-size:11px;color:var(--ink-secondary);letter-spacing:0.08em;">VOICE: "FIVE MORE MINUTES" / "I'M AWAKE"</span>
            </div>
            <button class="alarm-hold-btn mono" id="btn-al-dismiss" type="button">
              <span class="alarm-hold-fill" id="al-dismiss-fill"></span>
              <span class="alarm-hold-label" id="al-dismiss-label">HOLD 2S TO DISMISS ALARM</span>
            </button>
          </div>
        </div>`;
      if ($('btn-al-snooze5')) $('btn-al-snooze5').onclick = () => AlarmEngine.snooze(5);
      if ($('btn-al-snooze9')) $('btn-al-snooze9').onclick = () => AlarmEngine.snooze(9);
      const dismissBtn = $('btn-al-dismiss');
      const fillEl = $('al-dismiss-fill');
      const lblEl = $('al-dismiss-label');
      let holdRaf = null;
      let holdStart = 0;
      const cancelHold = () => {
        if (holdRaf) cancelAnimationFrame(holdRaf);
        holdRaf = null;
        holdStart = 0;
        if (fillEl) fillEl.style.width = '0%';
        if (lblEl) lblEl.textContent = 'HOLD 2S TO DISMISS ALARM';
      };
      if (dismissBtn) {
        dismissBtn.addEventListener('contextmenu', (ev) => ev.preventDefault());
        dismissBtn.addEventListener('pointerdown', (ev) => {
          ev.stopPropagation();
          cancelHold();
          holdStart = Date.now();
          if (lblEl) lblEl.textContent = 'KEEP HOLDING TO DISMISS…';
          const step = () => {
            if (!holdStart) return;
            const pct = Math.min(100, ((Date.now() - holdStart) / 2000) * 100);
            if (fillEl) fillEl.style.width = pct.toFixed(1) + '%';
            if (pct >= 100) {
              cancelHold();
              AlarmEngine.dismiss();
              return;
            }
            holdRaf = requestAnimationFrame(step);
          };
          holdRaf = requestAnimationFrame(step);
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => {
          dismissBtn.addEventListener(ev, cancelHold);
        });
      }
    } else if (card.type === 'offline_gate') {
      const d = card.data || {};
      const queue = typeof ApolloOfflineQueue !== 'undefined' ? ApolloOfflineQueue.list() : (st.offlineQueue || []);
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot" style="background:#c96a5d;"></span><span>OFFLINE · LOCAL MODE ACTIVE</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="card-title stagger-item stagger-2">Cloud AI paused while offline</div>
          <div class="card-body-text stagger-item stagger-2">
            ${d.query ? `Deferred request: "${escHTML(d.query)}"<br><br>` : ''}
            Timers, alarms, stopwatch, soundscapes, offline TTS, and your TaskV2 workspace remain 100% functional without Wi-Fi.
            ${queue.length ? `<br>Pending deferred queue: ${queue.length} item(s).` : ''}
          </div>
          <div class="card-actions stagger-item stagger-3">
            <button class="hw-btn accent" id="btn-offline-retry" type="button">Retry Connection</button>
            <button class="hw-btn" id="btn-offline-wifi" type="button">Open Wi-Fi Panel</button>
            ${queue.length ? `<button class="hw-btn danger" id="btn-offline-clear" type="button">Clear Queue</button>` : ''}
          </div>
        </div>`;
      if ($('btn-offline-retry')) $('btn-offline-retry').onclick = async () => {
        const ns = await ApolloConnectivity.probeOnce();
        if (ns !== 'OFFLINE') { showToast('Connected! Syncing queue…'); ApolloOfflineQueue.flush(); VoiceEngine.returnToIdle(true); }
        else showToast('Still offline');
      };
      if ($('btn-offline-wifi')) $('btn-offline-wifi').onclick = () => {
        if (!NativeBridge.openNetworkPanel()) DeviceControlEngine.openAppOrSetting('wifi');
      };
      if ($('btn-offline-clear')) $('btn-offline-clear').onclick = () => { ApolloOfflineQueue.clear(); render(card); showToast('Offline queue cleared'); };
    } else if (card.type === 'cog_graph') {
      const cg = typeof CognitiveGraphEngine !== 'undefined' ? CognitiveGraphEngine.getAll() : { nodes: [], edges: [], persona: {} };
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>COGNITIVE GRAPH · ${cg.nodes.length} NODES · ${cg.edges.length} LINKS</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="cal-meta-row stagger-item stagger-2" style="margin-top:0;margin-bottom:8px;">
            <span class="cal-badge mono">TONE: ${escHTML(cg.persona?.tone || 'calm')}</span>
            <span class="cal-badge mono">STYLE: ${escHTML(cg.persona?.studyStyle || 'structured')}</span>
            <span class="cal-badge mono">FOCUS: ${escHTML(cg.persona?.peakFocusHours || '20:00-23:00')}</span>
          </div>
          <div class="card-list stagger-item stagger-2">
            ${cg.nodes.length ? cg.nodes.slice(0, 12).map((n) => `
              <div class="card-list-row">
                <span class="row-text"><strong class="mono" style="color:var(--accent);margin-right:6px;">${n.pinned ? 'PIN ' : ''}${escHTML(n.type.toUpperCase())}</strong>${escHTML(n.summary)}</span>
                <div class="row-actions">
                  <button class="hw-btn" data-cg-pin="${escHTML(n.id)}" type="button">${n.pinned ? 'Unpin' : 'Pin'}</button>
                  <button class="hw-btn danger row-del-btn" data-cg-del="${escHTML(n.id)}" type="button">Del</button>
                </div>
              </div>`).join('') : '<div class="card-subtitle">No consolidated graph nodes yet. Apollo builds these during conversations and REM overnight sleep.</div>'}
          </div>
        </div>`;
      mount.querySelectorAll('[data-cg-pin]').forEach((b) => {
        b.onclick = () => { CognitiveGraphEngine.togglePin(b.dataset.cgPin); render(card); };
      });
      mount.querySelectorAll('[data-cg-del]').forEach((b) => {
        b.onclick = () => { CognitiveGraphEngine.removeNode(b.dataset.cgDel); render(card); };
      });
    } else if (card.type === 'evening_review') {
      const active = typeof TaskV2Engine !== 'undefined' ? TaskV2Engine.listActive(true) : [];
      const doneList = active.filter((t) => t.status === 'completed');
      const openList = active.filter((t) => t.status !== 'completed');
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>EVENING SHUTDOWN REVIEW</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="cal-meta-row stagger-item stagger-2" style="margin-top:0;margin-bottom:8px;">
            <span class="cal-badge mono">${doneList.length} COMPLETED TODAY</span>
            <span class="cal-badge mono">${openList.length} OPEN BACKLOG</span>
          </div>
          <div class="card-list stagger-item stagger-2">
            ${openList.length ? openList.slice(0, 8).map((t) => `
              <div class="card-list-row">
                <span class="row-text"><strong class="mono" style="color:var(--accent);margin-right:6px;">${escHTML(t.priority)}</strong>${escHTML(t.title)}</span>
                <button class="hw-btn" data-ev-done="${escHTML(t.id)}" type="button">Done</button>
              </div>`).join('') : '<div class="card-subtitle">Everything finished for today!</div>'}
          </div>
          <div class="card-actions stagger-item stagger-3">
            <button class="hw-btn accent" id="btn-ev-roll-sleep" type="button">Roll Over to Tomorrow &amp; Sleep</button>
            <button class="hw-btn" id="btn-ev-just-sleep" type="button">Enter Sleep Only</button>
          </div>
        </div>`;
      mount.querySelectorAll('[data-ev-done]').forEach((b) => {
        b.onclick = () => { TaskV2Engine.toggleComplete(b.dataset.evDone); render(card); };
      });
      if ($('btn-ev-roll-sleep')) $('btn-ev-roll-sleep').onclick = () => {
        const r = typeof TaskV2Engine !== 'undefined' ? TaskV2Engine.rollOverIncomplete(1) : 0;
        if (r) showToast(`Rolled ${r} task(s) to tomorrow`);
        VoiceEngine.enterDeepSleep(false);
      };
      if ($('btn-ev-just-sleep')) $('btn-ev-just-sleep').onclick = () => VoiceEngine.enterDeepSleep(false);
    } else if (card.type === 'morning_handover') {
      const items = Array.isArray(card.data?.items) ? card.data.items : (st.morningInbox || []);
      const remLog = Array.isArray(st.remDiffLog) ? st.remDiffLog : [];
      const skippedAlarm = card.data?.skippedAlarm;
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>MORNING BRIEFING · ${items.length} OVERNIGHT ${items.length === 1 ? 'UPDATE' : 'UPDATES'}</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          ${skippedAlarm ? `<div class="conflict-banner mono stagger-item stagger-1" style="margin-bottom:10px;">GENTLE WAKE: Skipped ${escHTML(skippedAlarm.labelTime)} alarm.</div>` : ''}
          <div class="card-list stagger-item stagger-2">
            ${items.length ? items.map((it) => {
              const srcs = (Array.isArray(it.sources) ? it.sources : []).filter((s) => s && WebSearchService.isSafePublicHttpsUrl(s.url)).slice(0, 3);
              const linksHtml = srcs.length
                ? `<div class="web-sources-row" style="margin-top:8px;">${srcs.map((s) => `<a class="web-source-chip" href="${escHTML(s.url)}" target="_blank" rel="noopener noreferrer">${escHTML(s.title || s.url)}</a>`).join('')}</div>`
                : '';
              return `<div class="card-list-row" style="flex-direction:column;align-items:flex-start;">
                <div class="mono" style="font-size:11.5px;color:var(--accent);letter-spacing:0.08em;">${escHTML(it.query)}</div>
                <div class="card-body-copy" style="margin-top:4px;">${escHTML(it.display || it.speak || '')}</div>
                ${linksHtml}
              </div>`;
            }).join('') : '<div class="card-subtitle">All overnight updates cleared.</div>'}
            ${remLog.length ? `
              <div class="md-heading mono" style="margin-top:10px;">REM SLEEP CONSOLIDATION · REVERSIBLE CHANGES</div>
              ${remLog.map((rl) => `
                <div class="card-list-row">
                  <span class="row-text"><strong class="mono" style="color:var(--accent);margin-right:6px;">${escHTML(rl.kind.toUpperCase())}</strong>${escHTML(rl.summary)}</span>
                  <div class="row-actions">
                    <button class="hw-btn" data-rem-pin="${escHTML(rl.id)}" type="button">Pin</button>
                    <button class="hw-btn danger" data-rem-undo="${escHTML(rl.id)}" type="button">Undo</button>
                  </div>
                </div>`).join('')}
            ` : ''}
          </div>
          <div class="card-actions stagger-item stagger-3">
            ${remLog.length ? `<button class="hw-btn accent" id="btn-rem-keep-all" type="button">Keep All</button>` : ''}
            <button class="hw-btn" id="btn-morning-open-tasks" type="button">Plan Today's Tasks</button>
            ${items.length ? `<button class="hw-btn danger" id="btn-clear-morning-inbox" type="button">Clear Overnight Updates</button>` : ''}
          </div>
        </div>`;
      mount.querySelectorAll('[data-rem-pin]').forEach((b) => {
        b.onclick = () => { if (typeof CognitiveGraphEngine !== 'undefined') CognitiveGraphEngine.togglePin(b.dataset.remPin); showToast('Node pinned'); };
      });
      mount.querySelectorAll('[data-rem-undo]').forEach((b) => {
        b.onclick = () => {
          const id = b.dataset.remUndo;
          if (typeof CognitiveGraphEngine !== 'undefined') CognitiveGraphEngine.removeNode(id);
          st.remDiffLog = (st.remDiffLog || []).filter((x) => x.id !== id);
          render(card);
          showToast('Undid REM graph update');
        };
      });
      if ($('btn-rem-keep-all')) $('btn-rem-keep-all').onclick = () => { st.remDiffLog = []; render(card); showToast('Kept all REM updates'); };
      if ($('btn-morning-open-tasks')) $('btn-morning-open-tasks').onclick = () => render({ type: 'tasks' });
      if ($('btn-clear-morning-inbox')) {
        $('btn-clear-morning-inbox').onclick = () => {
          ApolloStore.clearMorningInbox();
          VoiceEngine.returnToIdle();
          showToast('Morning updates cleared');
        };
      }
    } else if (card.type === 'pomodoro') {
      const p = st.pomodoro;
      const totalPhaseSec = Math.max(1, Number(p.phase === 'focus' ? p.focusSec : p.breakSec) || 1500);
      const frac = Math.max(0, Math.min(1, p.remainSec / totalPhaseSec));
      const dashOff = (RING_CIRC * (1 - frac)).toFixed(2);
      const dots = Array.from({ length: p.totalCycles }, (_, i) => {
        const cls = i + 1 < p.cycle ? 'done' : (i + 1 === p.cycle ? 'current' : '');
        return `<span class="pomo-dot ${cls}"></span>`;
      }).join('');
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot pulse"></span><span>${p.phase === 'focus' ? 'POMODORO FOCUS' : 'REST BREAK'} · ROUND ${p.cycle}/${p.totalCycles}</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Minimize</button>
          </div>
          <div class="ring-layout stagger-item stagger-2">
            <div class="ring-box">
              <svg class="ring-svg" viewBox="0 0 128 128">
                <circle class="ring-track" cx="64" cy="64" r="56"/>
                <circle class="ring-prog" id="card-pomo-ring" cx="64" cy="64" r="56"
                  stroke-dasharray="${RING_CIRC.toFixed(2)}" stroke-dashoffset="${dashOff}"/>
              </svg>
              <div class="ring-center mono" id="card-pomo-pct">${Math.round(frac * 100)}%</div>
            </div>
            <div class="card-big-num mono" id="card-pomo-val" style="font-size:78px;">${formatMMSS(p.remainSec)}</div>
          </div>
          <div class="pomo-dots stagger-item stagger-2">${dots}</div>
          <div class="card-actions stagger-item stagger-3">
            <button class="hw-btn accent" id="btn-pomo-toggle" type="button">${p.paused ? 'Resume' : 'Pause'}</button>
            <button class="hw-btn" id="btn-pomo-skip" type="button">Skip Phase</button>
            <button class="hw-btn danger" id="btn-pomo-stop" type="button">Stop</button>
          </div>
        </div>`;
      const pomoToggleBtn = $('btn-pomo-toggle');
      if (pomoToggleBtn) pomoToggleBtn.onclick = () => {
        const isPaused = PomodoroEngine.togglePause();
        pomoToggleBtn.textContent = isPaused ? 'Resume' : 'Pause';
        const dot = mount.querySelector('.card-kicker .dot');
        if (dot) dot.classList.toggle('pulse', !isPaused);
      };
      if ($('btn-pomo-skip')) $('btn-pomo-skip').onclick = () => {
        PomodoroEngine.skipPhase();
        render(card);
      };
      if ($('btn-pomo-stop')) $('btn-pomo-stop').onclick = () => {
        PomodoroEngine.stop();
        VoiceEngine.returnToIdle();
      };
    } else if (card.type === 'tasks') {
      const allV2 = typeof TaskV2Engine !== 'undefined' ? TaskV2Engine.listActive(true) : [];
      const tab = card.data?.tab || 'today';
      const selDayIdx = Number(card.data?.dayIdx || 0);
      const inspectId = card.data?.inspectId || null;
      const inspected = inspectId ? allV2.find((x) => x.id === inspectId) : null;
      const carryover = typeof TaskV2Engine !== 'undefined' ? TaskV2Engine.getCarryoverOverdue() : [];
      const openV2 = allV2.filter((t) => t.status !== 'completed');
      const hasDone = allV2.some((t) => t.status === 'completed');
      const cData = card.data?.conflict;
      const cTaskId = card.data?.conflictTaskId;

      const baseDt = new Date();
      const dayObjs = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(baseDt.getFullYear(), baseDt.getMonth(), baseDt.getDate() + i);
        const busyCount = typeof ScheduleConflictEngine !== 'undefined' ? ScheduleConflictEngine.getBusyIntervalsForDate(d).length : 0;
        return { idx: i, date: d, label: i === 0 ? 'TODAY' : d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(), busyCount };
      });
      const focusDt = dayObjs[Math.max(0, Math.min(6, selDayIdx))].date;
      const dayIntervals = typeof ScheduleConflictEngine !== 'undefined' ? ScheduleConflictEngine.getBusyIntervalsForDate(focusDt) : [];

      let mainBodyHtml = '';
      if (inspected) {
        mainBodyHtml = `
          <div class="card-list stagger-item stagger-2">
            <div class="card-title">${escHTML(inspected.title)}</div>
            <div class="cal-meta-row" style="margin-top:6px;">
              ${['P1', 'P2', 'P3', 'P4'].map((pr) => `<button class="alarm-day-chip mono ${inspected.priority === pr ? 'on' : ''}" data-tv2-prio="${pr}" type="button">${pr}</button>`).join('')}
            </div>
            <div class="cal-meta-row" style="margin-top:6px;">
              ${Object.entries(TaskV2Engine.ENERGY_PRESETS).map(([ek, ev]) => `<button class="alarm-day-chip mono ${inspected.energy === ek ? 'on' : ''}" data-tv2-energy="${ek}" type="button">${escHTML(ev.label)}</button>`).join('')}
            </div>
            <div class="card-actions" style="margin-top:12px;">
              <button class="hw-btn accent" id="btn-tv2-sched-next" type="button">Auto-Schedule Free Slot</button>
              <button class="hw-btn" id="btn-tv2-focus-pomo" type="button">Bind Pomodoro (${inspected.durationMin}m)</button>
              <button class="hw-btn danger" id="btn-tv2-del-one" type="button">Delete</button>
              <button class="hw-btn" id="btn-tv2-back" type="button">Back</button>
            </div>
          </div>`;
      } else if (tab === 'agenda') {
        mainBodyHtml = `
          <div class="taskv2-heat stagger-item stagger-2">
            ${dayObjs.map((doItem) => `
              <button class="taskv2-day-cell mono ${doItem.idx === selDayIdx ? 'selected' : ''}" data-tv2-day="${doItem.idx}" type="button">
                <div>${escHTML(doItem.label)}</div>
                <div style="font-size:16px;color:var(--accent);margin-top:2px;">${doItem.busyCount}</div>
              </button>`).join('')}
          </div>
          <div class="card-list stagger-item stagger-3" style="margin-top:10px;">
            ${dayIntervals.length ? dayIntervals.map((iv) => `
              <div class="timeline-slot ${iv.kind === 'cal' ? 'is-cal' : 'is-task'}">
                <span><strong class="mono" style="margin-right:8px;">${new Date(iv.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</strong>${escHTML(iv.title)}</span>
                <span class="mono" style="opacity:0.7;">${Math.round((iv.end - iv.start) / 60000)}M</span>
              </div>`).join('') : '<div class="card-subtitle">Open day (07:00–22:30). Tap a task and choose Auto-Schedule Free Slot.</div>'}
          </div>`;
      } else if (tab === 'triage') {
        mainBodyHtml = `
          <div class="card-list stagger-item stagger-2">
            ${carryover.length ? carryover.map((t) => `
              <div class="taskv2-card-row">
                <span class="row-text"><strong class="mono" style="color:#F4A261;margin-right:6px;">OVERDUE</strong>${escHTML(t.title)}</span>
                <div class="row-actions">
                  <button class="hw-btn accent" data-tv2-today="${escHTML(t.id)}" type="button">Move Today</button>
                  <button class="hw-btn" data-tv2-done="${escHTML(t.id)}" type="button">Done</button>
                  <button class="hw-btn danger" data-tv2-del="${escHTML(t.id)}" type="button">Del</button>
                </div>
              </div>`).join('') : '<div class="card-subtitle">Zero overdue carryover tasks!</div>'}
          </div>`;
      } else {
        mainBodyHtml = `
          <div class="taskv2-split stagger-item stagger-2">
            <div class="taskv2-col">
              <div class="card-subtitle mono">TODAY FOCUS · ${openV2.length} OPEN</div>
              ${allV2.length ? allV2.slice(0, 8).map((t) => `
                <div class="taskv2-card-row ${t.status === 'completed' ? 'done' : ''}">
                  <button class="taskv2-check mono ${t.status === 'completed' ? 'done' : ''}" data-tv2-done="${escHTML(t.id)}" type="button">${t.status === 'completed' ? '✓' : escHTML(t.priority)}</button>
                  <span class="row-text" data-tv2-inspect="${escHTML(t.id)}" style="flex:1;cursor:pointer;${t.status === 'completed' ? 'text-decoration:line-through;opacity:0.55;' : ''}">
                    ${escHTML(t.title)}
                    <span class="mono" style="font-size:11px;opacity:0.65;margin-left:6px;">${t.durationMin}m</span>
                  </span>
                  <button class="hw-btn" data-tv2-inspect="${escHTML(t.id)}" type="button">Edit</button>
                </div>`).join('') : '<div class="card-subtitle">No tasks yet. Say "Apollo, add task..."</div>'}
            </div>
            <div class="taskv2-col">
              <div class="card-subtitle mono">DAY TIMELINE · 07:00–22:30</div>
              ${dayIntervals.length ? dayIntervals.slice(0, 7).map((iv) => `
                <div class="timeline-slot ${iv.kind === 'cal' ? 'is-cal' : 'is-task'}">
                  <span><strong class="mono" style="margin-right:8px;">${new Date(iv.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</strong>${escHTML(iv.title)}</span>
                  <span class="mono" style="opacity:0.7;">${Math.round((iv.end - iv.start) / 60000)}M</span>
                </div>`).join('') : '<div class="card-subtitle">Timeline open. Schedule any task to block focus time.</div>'}
            </div>
          </div>`;
      }

      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>TASK WORKSPACE v2 · ${openV2.length} OPEN</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="ctrl-row stagger-item stagger-1" style="margin-bottom:10px;">
            <button class="hw-btn mono ${tab === 'today' ? 'accent' : ''}" data-tv2-tab="today" type="button">Today Focus</button>
            <button class="hw-btn mono ${tab === 'agenda' ? 'accent' : ''}" data-tv2-tab="agenda" type="button">7-Day Agenda</button>
            <button class="hw-btn mono ${tab === 'triage' ? 'accent' : ''}" data-tv2-tab="triage" type="button">Triage (${carryover.length})</button>
            <button class="hw-btn mono" id="btn-tv2-evening" type="button">Evening Review</button>
          </div>
          ${cData ? `
            <div class="conflict-banner mono stagger-item stagger-1" style="margin-bottom:10px;">
              CONFLICT: ${escHTML(cData.reason)}.
              <button class="hw-btn accent" id="btn-tv2-resched" type="button" style="margin-left:8px;">Reschedule ${new Date(cData.suggestedStart).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</button>
            </div>` : ''}
          ${mainBodyHtml}
          ${!inspected ? `
            <div class="card-actions stagger-item stagger-3">
              <button class="hw-btn" id="btn-tv2-quick-add" type="button">+ Quick Study 50m</button>
              ${hasDone ? `<button class="hw-btn danger" id="btn-tasks-clear-done" type="button">Clear Completed</button>` : ''}
            </div>` : ''}
        </div>`;

      mount.querySelectorAll('[data-tv2-tab]').forEach((b) => { b.onclick = () => render({ type: 'tasks', data: { tab: b.dataset.tv2Tab } }); });
      mount.querySelectorAll('[data-tv2-day]').forEach((b) => { b.onclick = () => render({ type: 'tasks', data: { tab: 'agenda', dayIdx: Number(b.dataset.tv2Day) } }); });
      mount.querySelectorAll('[data-tv2-done]').forEach((b) => { b.onclick = () => { TaskV2Engine.toggleComplete(b.dataset.tv2Done); render(card); }; });
      mount.querySelectorAll('[data-tv2-inspect]').forEach((b) => { b.onclick = () => render({ type: 'tasks', data: { inspectId: b.dataset.tv2Inspect } }); });
      mount.querySelectorAll('[data-tv2-del]').forEach((b) => { b.onclick = () => { TaskV2Engine.softDelete(b.dataset.tv2Del); render(card); }; });
      mount.querySelectorAll('[data-tv2-today]').forEach((b) => {
        b.onclick = () => {
          const slot = ScheduleConflictEngine.findNextFreeSlot(30, Date.now());
          TaskV2Engine.scheduleBlock(b.dataset.tv2Today, slot);
          render(card);
        };
      });
      if (inspected) {
        mount.querySelectorAll('[data-tv2-prio]').forEach((b) => { b.onclick = () => { TaskV2Engine.updateTask(inspected.id, { priority: b.dataset.tv2Prio }); render(card); }; });
        mount.querySelectorAll('[data-tv2-energy]').forEach((b) => { b.onclick = () => { TaskV2Engine.updateTask(inspected.id, { energy: b.dataset.tv2Energy }); render(card); }; });
        if ($('btn-tv2-sched-next')) $('btn-tv2-sched-next').onclick = () => {
          const slot = ScheduleConflictEngine.findNextFreeSlot(inspected.durationMin || 25, Date.now(), inspected.id);
          TaskV2Engine.scheduleBlock(inspected.id, slot);
          showToast(`Scheduled for ${new Date(slot).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
          render({ type: 'tasks', data: { tab: 'today' } });
        };
        if ($('btn-tv2-focus-pomo')) $('btn-tv2-focus-pomo').onclick = () => {
          PomodoroEngine.start(Math.min(90, Math.max(15, inspected.durationMin || 25)), 5, 4, inspected.title);
          render({ type: 'pomodoro' });
        };
        if ($('btn-tv2-del-one')) $('btn-tv2-del-one').onclick = () => { TaskV2Engine.softDelete(inspected.id); render({ type: 'tasks', data: { tab: 'today' } }); };
        if ($('btn-tv2-back')) $('btn-tv2-back').onclick = () => render({ type: 'tasks', data: { tab: 'today' } });
      }
      if ($('btn-tv2-evening')) $('btn-tv2-evening').onclick = () => render({ type: 'evening_review' });
      if ($('btn-tv2-resched') && cData && cTaskId) {
        $('btn-tv2-resched').onclick = () => {
          TaskV2Engine.scheduleBlock(cTaskId, cData.suggestedStart);
          showToast('Rescheduled to free slot');
          render({ type: 'tasks', data: { tab: 'today' } });
        };
      }
      if ($('btn-tv2-quick-add')) $('btn-tv2-quick-add').onclick = () => {
        const slot = ScheduleConflictEngine.findNextFreeSlot(50, Date.now());
        TaskV2Engine.create({ title: 'Deep Study Session', scheduledStart: slot, durationMin: 50, energy: 'focus', priority: 'P1' });
        render({ type: 'tasks', data: { tab: 'today' } });
      };
      const clearBtn = $('btn-tasks-clear-done');
      if (clearBtn) clearBtn.onclick = () => {
        TaskV2Engine.listActive(true).filter((t) => t.status === 'completed').forEach((t) => TaskV2Engine.softDelete(t.id));
        render({ type: 'tasks', data: { tab: 'today' } });
      };
    } else if (card.type === 'soundscapes') {
      const cur = SoundscapeEngine.getActive();
      const curRem = SoundscapeEngine.getTimerRemainingMin ? SoundscapeEngine.getTimerRemainingMin() : 0;
      const curVol = SoundscapeEngine.getVolume ? SoundscapeEngine.getVolume() : 60;
      const primaryIds = ['brown', 'rain', 'hum'];
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot ${cur ? 'pulse' : ''}"></span><span>FOCUS &amp; SLEEP SOUNDSCAPES · 100% OFFLINE</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Minimize</button>
          </div>
          <div class="help-grid stagger-item stagger-2">
            <button class="help-pill ${!cur ? 'selected' : ''}" data-sc-id="off" type="button" style="${!cur ? 'border-color:var(--accent);' : ''}">
              <strong>Off</strong>
              <span>${!cur ? 'Silent' : 'Tap to stop'}</span>
            </button>
            ${primaryIds.map((id) => {
              const p = SoundscapeEngine.PRESETS[id];
              return `
              <button class="help-pill ${cur && cur.id === id ? 'selected' : ''}" data-sc-id="${id}" type="button" style="${cur && cur.id === id ? 'border-color:var(--accent);' : ''}">
                <strong>${escHTML(p.label)}</strong>
                <span>${cur && cur.id === id ? 'Playing (ducks 75% on voice)' : 'Tap to play'}</span>
              </button>`;
            }).join('')}
          </div>
          <div class="sc-vol-stepper stagger-item stagger-2" style="margin-top:12px;">
            <span class="mono sc-row-label">Ambient Volume</span>
            <div class="sc-step-btns">
              <button class="hw-btn sc-step-btn" id="btn-card-sc-down" type="button">−</button>
              <span class="mono sc-vol-val" id="card-sc-vol-val">${curVol}%</span>
              <button class="hw-btn sc-step-btn" id="btn-card-sc-up" type="button">+</button>
            </div>
          </div>
          <div class="alarm-days-row stagger-item stagger-2" style="margin-top:12px;">
            <span class="mono" style="font-size:11px;color:var(--ink-secondary);margin-right:6px;">SLEEP FADE:</span>
            ${[0, 15, 30, 60].map((m) => `<button class="alarm-day-chip mono ${(m === 0 && !curRem) || (m > 0 && Math.abs(curRem - m) <= 1) ? 'on' : ''}" data-sc-timer="${m}" type="button">${m === 0 ? 'Off' : m + 'm'}</button>`).join('')}
          </div>
        </div>`;
      mount.querySelectorAll('[data-sc-id]').forEach((b) => {
        b.onclick = () => {
          if (typeof VoiceEngine !== 'undefined' && VoiceEngine.unlockAudio) VoiceEngine.unlockAudio();
          const id = b.dataset.scId;
          if (id === 'off') SoundscapeEngine.stop();
          else SoundscapeEngine.toggle(id);
          render(card);
        };
      });
      const downBtn = $('btn-card-sc-down');
      if (downBtn) downBtn.onclick = () => { SoundscapeEngine.stepVolume(-10); render(card); };
      const upBtn = $('btn-card-sc-up');
      if (upBtn) upBtn.onclick = () => { SoundscapeEngine.stepVolume(10); render(card); };
      mount.querySelectorAll('[data-sc-timer]').forEach((b) => {
        b.onclick = () => { SoundscapeEngine.setFadeTimer(Number(b.dataset.scTimer)); render(card); };
      });
    } else if (card.type === 'milestones') {
      const items = MilestoneEngine.getAll();
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>EXAM &amp; MILESTONE COUNTDOWNS</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="card-list stagger-item stagger-2">
            ${items.length ? items.map((m) => `
              <div class="card-list-row">
                <span class="row-text"><strong class="mono" style="color:var(--accent);margin-right:10px;">${m.daysLeft === 0 ? 'TODAY' : `${m.daysLeft}D`}</strong>${escHTML(m.title)} <span class="mono" style="font-size:13px;color:var(--ink-secondary);">(${escHTML(m.dateIso)})</span></span>
                <button class="hw-btn danger row-del-btn" data-ms-del="${m.id}" type="button">Del</button>
              </div>`).join('') : '<div class="card-subtitle">No milestones yet. Say "Apollo, pin milestone Boards on February 15"</div>'}
          </div>
        </div>`;
      mount.querySelectorAll('[data-ms-del]').forEach((b) => {
        b.onclick = () => { MilestoneEngine.removeById(Number(b.dataset.msDel)); render(card); };
      });
    } else if (card.type === 'scratchpad') {
      const items = PrivacyEngine.isEnabled() ? [] : ScratchpadEngine.list();
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>VOICE SCRATCHPAD · ${items.length}</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="card-list stagger-item stagger-2">
            ${PrivacyEngine.isEnabled()
              ? '<div class="card-subtitle">Privacy Mode is active. Say "Apollo, privacy mode off" to view notes.</div>'
              : (items.length ? items.map((n) => `
                <div class="card-list-row">
                  <span class="row-text">${escHTML(n.text)}</span>
                  <button class="hw-btn danger row-del-btn" data-note-del="${n.id}" type="button">Del</button>
                </div>`).join('') : '<div class="card-subtitle">Say "Apollo, jot down: revise electrochemistry chapter 3"</div>')}
          </div>
          ${items.length ? `<div class="card-actions stagger-item stagger-3"><button class="hw-btn danger" id="btn-notes-clear" type="button">Clear All</button></div>` : ''}
        </div>`;
      mount.querySelectorAll('[data-note-del]').forEach((b) => {
        b.onclick = () => { ScratchpadEngine.remove(Number(b.dataset.noteDel)); render(card); };
      });
      if ($('btn-notes-clear')) $('btn-notes-clear').onclick = () => { ScratchpadEngine.clear(); render(card); };
    } else if (card.type === 'study_stats') {
      const sum = StudyStats.getWeeklySummary();
      const maxM = Math.max(30, ...sum.week.map((d) => d.mins));
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>STUDY STREAK &amp; FOCUS ANALYTICS</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="cal-meta-row stagger-item stagger-2">
            <span class="cal-badge mono">${(sum.totalMin / 60).toFixed(1)} HRS THIS WEEK</span>
            <span class="cal-badge mono">${sum.streak} DAY STREAK</span>
            ${sum.topSubjects.slice(0, 2).map(([sub, m]) => `<span class="cal-badge mono">${escHTML(sub)}: ${m}M</span>`).join('')}
          </div>
          <div class="stats-bars stagger-item stagger-3">
            ${sum.week.map((d) => `
              <div class="stats-bar-col">
                <div class="stats-bar-fill" style="height:${Math.max(5, Math.round((d.mins / maxM) * 66))}px;"></div>
                <span class="stats-bar-lbl mono">${escHTML(d.label)}</span>
              </div>`).join('')}
          </div>
        </div>`;
    } else if (card.type === 'quiz') {
      const qs = QuizEngine.getState();
      const curQ = qs.items[qs.idx];
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot ${qs.active ? 'pulse' : ''}"></span><span>VOICE QUIZ · ${escHTML(qs.topic.toUpperCase())}</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Close</button>
          </div>
          <div class="cal-meta-row stagger-item stagger-2">
            <span class="cal-badge mono">SCORE ${qs.score} / ${qs.items.length}</span>
            ${qs.lastFeedback ? `<span class="cal-badge mono">${escHTML(qs.lastFeedback.slice(0, 48))}</span>` : ''}
          </div>
          ${curQ && qs.active
            ? `<div class="card-title stagger-item stagger-2">Q${qs.idx + 1}: ${escHTML(curQ.q)}</div>${curQ.hint ? `<div class="card-subtitle stagger-item stagger-3">Hint: ${escHTML(curQ.hint)}</div>` : ''}`
            : `<div class="card-title stagger-item stagger-2">Quiz Complete — Final Score ${qs.score}/${qs.items.length}</div>`}
        </div>`;
    } else if (card.type === 'reminder') {
      const d = card.data || { time: 'Upcoming', text: 'Reminder' };
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot pulse"></span><span>REMINDER · ${escHTML(d.time)}</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="card-title stagger-item stagger-2">${escHTML(d.text)}</div>
          <div class="rem-card-actions stagger-item stagger-3">
            <button class="hw-btn accent mono" id="btn-rem-card-done" type="button">Done</button>
            <button class="hw-btn mono" id="btn-rem-card-snooze" type="button">Snooze 10m</button>
          </div>
        </div>`;
      const doneBtn = $('btn-rem-card-done');
      const snzBtn = $('btn-rem-card-snooze');
      if (doneBtn) {
        doneBtn.onclick = () => {
          if (d.id !== undefined) ReminderLifecycle.markDone(d.id);
          if (typeof VoiceEngine !== 'undefined' && VoiceEngine.returnToIdle) VoiceEngine.returnToIdle(true);
        };
      }
      if (snzBtn) {
        snzBtn.onclick = () => {
          if (d.id !== undefined) ReminderLifecycle.snooze(d.id, 10);
          if (typeof VoiceEngine !== 'undefined' && VoiceEngine.returnToIdle) VoiceEngine.returnToIdle(true);
        };
      }
    } else if (card.type === 'memory') {
      const m = MasterMemoryEngine.get();
      const topTools = MasterMemoryEngine.getTopTools();
      const curFilter = card.data?.section || 'all';
      const items = MasterMemoryEngine.getAllActiveItems(curFilter);
      const tabs = [{ key: 'all', label: 'All' }, ...MasterMemoryEngine.SECTION_META.map((s) => ({ key: s.key, label: s.short }))];
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>MASTER MEMORY v2 · ${escHTML(m.masterName || 'LEARNING')}</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="cal-meta-row stagger-item stagger-2" style="margin-top:0;margin-bottom:8px;">
            <span class="cal-badge mono">${m.totalInteractions} CHATS</span>
            <span class="cal-badge mono">PEAK: ${escHTML(MasterMemoryEngine.getPeakHoursSummary())}</span>
            <span class="cal-badge mono">POMO: ${m.preferredPomoMin}M</span>
            ${topTools.length ? `<span class="cal-badge mono">TOP: ${escHTML(topTools[0])}</span>` : ''}
          </div>
          <div class="ctrl-row stagger-item stagger-2" style="margin-bottom:6px;">
            ${tabs.map((t) => `<button class="hw-btn mono ${curFilter === t.key ? 'accent' : ''}" data-mem-tab="${t.key}" type="button">${t.label}</button>`).join('')}
          </div>
          <div class="card-list stagger-item stagger-2">
            ${PrivacyEngine.isEnabled()
              ? '<div class="card-subtitle">Privacy Mode is active. Say "Apollo, privacy mode off" to view saved memories.</div>'
              : `${(curFilter === 'all' || curFilter === 'habits') ? (m.taughtRules || []).filter((r) => !r.deleted).map((r) => `
              <div class="card-list-row">
                <span class="row-text"><strong class="mono" style="color:var(--accent);margin-right:6px;">RULE</strong>"${escHTML(r.trigger)}" → ${escHTML(r.value)}</span>
                <button class="hw-btn danger row-del-btn" data-rule-del="${r.id}" type="button">Del</button>
              </div>`).join('') : ''}
            ${items.length ? items.map((f) => `
              <div class="card-list-row">
                <span class="row-text"><strong class="mono" style="color:var(--accent);margin-right:6px;">${escHTML(f.shortLabel)}</strong>${escHTML(f.value)}</span>
                <button class="hw-btn danger row-del-btn" data-mem-del="${f.id}" type="button">Del</button>
              </div>`).join('') : (!(curFilter === 'all' && (m.taughtRules || []).filter((r) => !r.deleted).length) ? '<div class="card-subtitle">No entries in this section yet. Say "Remember that...", "Lock in decision...", or "From now on always...".</div>' : '')}`}
          </div>
          <div class="card-actions stagger-item stagger-3">
            <button class="hw-btn accent" id="btn-mem-copy-md" type="button">Copy MEMORY.md</button>
            <button class="hw-btn" id="btn-mem-import-md" type="button">Import MEMORY.md</button>
            <button class="hw-btn" id="btn-mem-compact" type="button">Compact</button>
            <button class="hw-btn danger" id="btn-mem-reset" type="button">Reset</button>
          </div>
        </div>`;
      mount.querySelectorAll('[data-mem-tab]').forEach((btn) => {
        btn.onclick = () => { render({ type: 'memory', data: { section: btn.dataset.memTab } }); };
      });
      mount.querySelectorAll('[data-mem-del]').forEach((btn) => {
        btn.onclick = () => { MasterMemoryEngine.removeFactById(Number(btn.dataset.memDel)); render(card); };
      });
      mount.querySelectorAll('[data-rule-del]').forEach((btn) => {
        btn.onclick = () => { MasterMemoryEngine.removeRuleById(Number(btn.dataset.ruleDel)); render(card); };
      });
      const copyMdBtn = $('btn-mem-copy-md');
      if (copyMdBtn) copyMdBtn.onclick = async () => {
        try { await navigator.clipboard.writeText(MasterMemoryEngine.toMarkdown()); showToast('MEMORY.md copied to clipboard'); }
        catch (_) { showToast('Clipboard blocked'); }
      };
      const impMdBtn = $('btn-mem-import-md');
      if (impMdBtn) impMdBtn.onclick = async () => {
        try {
          const txt = await navigator.clipboard.readText();
          const res = MasterMemoryEngine.importMarkdown(txt);
          if (res.ok) { render(card); showToast(`Imported ${res.importedCount} memory items${res.skippedSecrets ? ` (${res.skippedSecrets} blocked)` : ''}`); }
          else showToast('Clipboard has no valid MEMORY.md');
        } catch (_) { showToast('Clipboard blocked'); }
      };
      const cmpBtn = $('btn-mem-compact');
      if (cmpBtn) cmpBtn.onclick = () => {
        const cmp = MasterMemoryEngine.compactMemory(3000);
        render(card);
        showToast(`Compacted: ${cmp.removedCount} removed (${cmp.finalChars} chars)`);
      };
      const resetBtn = $('btn-mem-reset');
      if (resetBtn) resetBtn.onclick = () => { MasterMemoryEngine.resetAll(); showToast('Memory cleared for new user'); render(card); };
    } else if (card.type === 'skills') {
      const allSkills = SkillEngine.listActive();
      const inspectId = card.data?.inspectId || '';
      const inspected = inspectId ? allSkills.find((s) => s.id === inspectId) : null;
      if (inspected) {
        mount.innerHTML = `
          <div class="apollo-card">
            <div class="card-header stagger-item stagger-1">
              <div class="card-kicker mono"><span class="dot"></span><span>SKILL RECIPE · ${escHTML(inspected.source.toUpperCase())}</span></div>
              <button class="hw-btn" id="btn-skill-back" type="button">All Skills</button>
            </div>
            <div class="card-title stagger-item stagger-2">${escHTML(inspected.name)}</div>
            <div class="card-subtitle stagger-item stagger-2">${escHTML(inspected.description)}</div>
            <div class="cal-meta-row stagger-item stagger-2">
              <span class="cal-badge mono">RUNS: ${inspected.runCount}</span>
              ${inspected.triggers.slice(0, 3).map((t) => `<span class="cal-badge mono">${escHTML(t)}</span>`).join('')}
            </div>
            <div class="card-list stagger-item stagger-3">
              ${inspected.steps.map((stLine, idx) => `<div class="study-step-row">${idx + 1}. ${escHTML(stLine)}</div>`).join('')}
              ${inspected.constraints?.length ? `<div class="study-eq-box mono">Constraints: ${escHTML(inspected.constraints.join(' · '))}</div>` : ''}
            </div>
            <div class="card-actions stagger-item stagger-3">
              <button class="hw-btn accent" id="btn-skill-run-one" type="button">Run Skill</button>
              <button class="hw-btn" id="btn-skill-copy-one" type="button">Copy .md</button>
              <button class="hw-btn danger" id="btn-skill-del-one" type="button">Delete</button>
            </div>
          </div>`;
        if ($('btn-skill-back')) $('btn-skill-back').onclick = () => render({ type: 'skills' });
        if ($('btn-skill-run-one')) $('btn-skill-run-one').onclick = () => VoiceEngine.runExternalCommand(`Run the ${inspected.name} skill`);
        if ($('btn-skill-copy-one')) $('btn-skill-copy-one').onclick = async () => {
          try { await navigator.clipboard.writeText(SkillEngine.toMarkdown(inspected)); showToast('Skill .md copied'); }
          catch (_) { showToast('Clipboard blocked'); }
        };
        if ($('btn-skill-del-one')) $('btn-skill-del-one').onclick = () => { SkillEngine.deleteSkill(inspected.id); showToast(`Deleted ${inspected.name}`); render({ type: 'skills' }); };
      } else {
        mount.innerHTML = `
          <div class="apollo-card">
            <div class="card-header stagger-item stagger-1">
              <div class="card-kicker mono"><span class="dot"></span><span>SKILLS LIBRARY · ${allSkills.length} PLAYBOOKS</span></div>
              <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
            </div>
            <div class="card-list stagger-item stagger-2">
              ${allSkills.length ? allSkills.map((s) => `
                <div class="card-list-row">
                  <span class="row-text">
                    <strong class="mono" style="color:var(--accent);margin-right:6px;">${s.source === 'starter' ? 'STARTER' : 'LEARNED'}</strong>
                    <strong>${escHTML(s.name)}</strong> · <span style="opacity:0.75;">${escHTML(s.description)}</span>
                    <span class="mono" style="opacity:0.65;margin-left:6px;">(${s.runCount} runs)</span>
                  </span>
                  <div class="ctrl-row" style="flex-shrink:0;">
                    <button class="hw-btn accent" data-sk-run="${escHTML(s.name)}" type="button">Run</button>
                    <button class="hw-btn" data-sk-view="${escHTML(s.id)}" type="button">View</button>
                  </div>
                </div>`).join('') : '<div class="card-subtitle">No skills yet. Say "Save how we just did that as a skill called..."</div>'}
            </div>
            <div class="card-actions stagger-item stagger-3">
              <button class="hw-btn accent" id="btn-skills-copy-md" type="button">Copy Skills .md</button>
              <button class="hw-btn" id="btn-skills-import-md" type="button">Import .md</button>
            </div>
          </div>`;
        mount.querySelectorAll('[data-sk-run]').forEach((btn) => {
          btn.onclick = () => VoiceEngine.runExternalCommand(`Run the ${btn.dataset.skRun} skill`);
        });
        mount.querySelectorAll('[data-sk-view]').forEach((btn) => {
          btn.onclick = () => render({ type: 'skills', data: { inspectId: btn.dataset.skView } });
        });
        if ($('btn-skills-copy-md')) $('btn-skills-copy-md').onclick = async () => {
          try { await navigator.clipboard.writeText(SkillEngine.toMarkdown()); showToast('Skills Library .md copied'); }
          catch (_) { showToast('Clipboard blocked'); }
        };
        if ($('btn-skills-import-md')) $('btn-skills-import-md').onclick = async () => {
          try {
            const txt = await navigator.clipboard.readText();
            const res = SkillEngine.importMarkdown(txt);
            if (res.ok) { render({ type: 'skills' }); showToast(`Imported ${res.count} skills`); }
            else showToast('Clipboard has no valid Apollo Skill .md');
          } catch (_) { showToast('Clipboard blocked'); }
        };
      }
    } else if (card.type === 'workflows') {
      const allWf = WorkflowEngine.listActive();
      const mounted = WorkflowEngine.getMounted();
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>LOCAL WORKFLOWS · ${mounted ? escHTML(mounted.name.toUpperCase()) : 'GLOBAL'}</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="card-list stagger-item stagger-2">
            ${allWf.map((w) => {
              const isCur = mounted && mounted.id === w.id;
              return `
              <div class="card-list-row">
                <span class="row-text">
                  <strong class="mono" style="color:${isCur ? '#7FD4A4' : 'var(--accent)'};margin-right:6px;">${isCur ? 'ACTIVE' : 'WF'}</strong>
                  <strong>${escHTML(w.name)}</strong> · <span style="opacity:0.8;">${escHTML(w.currentState)}</span>
                </span>
                <div class="ctrl-row" style="flex-shrink:0;">
                  <button class="hw-btn ${isCur ? '' : 'accent'}" data-wf-toggle="${escHTML(w.id)}" type="button">${isCur ? 'Unmount' : 'Mount'}</button>
                  <button class="hw-btn danger row-del-btn" data-wf-del="${escHTML(w.id)}" type="button">Del</button>
                </div>
              </div>`;
            }).join('')}
          </div>
          <div class="card-actions stagger-item stagger-3">
            <button class="hw-btn accent" id="btn-wf-copy-md" type="button">Copy Workflows .md</button>
            <button class="hw-btn" id="btn-wf-import-md" type="button">Import .md</button>
            <button class="hw-btn" id="btn-wf-sessions" type="button">Recent Sessions</button>
          </div>
        </div>`;
      mount.querySelectorAll('[data-wf-toggle]').forEach((btn) => {
        btn.onclick = () => {
          const id = btn.dataset.wfToggle;
          if (mounted && mounted.id === id) { WorkflowEngine.unmount(); showToast('Workflow unmounted'); }
          else { const w = WorkflowEngine.mount(id); if (w) showToast(`Mounted ${w.name}`); }
          render({ type: 'workflows' });
        };
      });
      mount.querySelectorAll('[data-wf-del]').forEach((btn) => {
        btn.onclick = () => { WorkflowEngine.deleteWorkflow(btn.dataset.wfDel); render({ type: 'workflows' }); };
      });
      if ($('btn-wf-copy-md')) $('btn-wf-copy-md').onclick = async () => {
        try { await navigator.clipboard.writeText(WorkflowEngine.toMarkdown()); showToast('Workflows .md copied'); }
        catch (_) { showToast('Clipboard blocked'); }
      };
      if ($('btn-wf-import-md')) $('btn-wf-import-md').onclick = async () => {
        try {
          const txt = await navigator.clipboard.readText();
          const res = WorkflowEngine.importMarkdown(txt);
          if (res.ok) { render({ type: 'workflows' }); showToast(`Imported ${res.count} workflows`); }
          else showToast('Clipboard has no valid Workflow .md');
        } catch (_) { showToast('Clipboard blocked'); }
      };
      if ($('btn-wf-sessions')) $('btn-wf-sessions').onclick = () => render({ type: 'sessions', data: { items: SessionArchive.listRecent(10) } });
    } else if (card.type === 'sessions') {
      const items = Array.isArray(card.data?.items) ? card.data.items : SessionArchive.listRecent(12);
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>SESSION ARCHIVE${card.data?.query ? ' · ' + escHTML(card.data.query.toUpperCase()) : ''}</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="card-list stagger-item stagger-2">
            ${items.length ? items.map((s) => `
              <div class="study-step-row">
                <div><strong class="mono" style="color:var(--accent);margin-right:6px;">${escHTML(s.workflowName || 'GENERAL')}</strong><strong>${escHTML(s.topic)}</strong></div>
                ${s.decision ? `<div style="opacity:0.85;margin-top:3px;">Decision: ${escHTML(s.decision)}</div>` : ''}
                ${s.nextStep ? `<div style="opacity:0.7;margin-top:2px;font-size:13.5px;">${escHTML(s.nextStep)}</div>` : ''}
              </div>`).join('') : '<div class="card-subtitle">No saved session cards yet. Ask Apollo a question to archive key decisions automatically.</div>'}
          </div>
        </div>`;
    } else if (card.type === 'digest') {
      const dig = LoopEngine.getWeeklyDigest();
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>WEEKLY LEARNING DIGEST · AUTO-LEARN ${LoopEngine.isAutoLearn() ? 'ON' : 'OFF'}</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="cal-meta-row stagger-item stagger-2" style="margin-top:0;margin-bottom:8px;">
            <span class="cal-badge mono">${dig.memories.length} MEMORIES</span>
            <span class="cal-badge mono">${dig.skills.length} SKILLS</span>
            <span class="cal-badge mono">${dig.sessions.length} SESSIONS</span>
            <span class="cal-badge mono">${dig.workflowsCount} WORKFLOWS</span>
          </div>
          <div class="card-list stagger-item stagger-2">
            ${dig.memories.map((m) => `
              <div class="card-list-row">
                <span class="row-text"><strong class="mono" style="color:var(--accent);margin-right:6px;">${escHTML(m.shortLabel)}</strong>${escHTML(m.value)}</span>
                <button class="hw-btn danger row-del-btn" data-dig-undo-mem="${m.id}" type="button">Undo</button>
              </div>`).join('')}
            ${dig.sessions.slice(0, 4).map((s) => `
              <div class="study-step-row">
                <strong class="mono" style="color:var(--accent);margin-right:6px;">SESSION</strong>${escHTML(s.topic)}
              </div>`).join('')}
          </div>
        </div>`;
      mount.querySelectorAll('[data-dig-undo-mem]').forEach((btn) => {
        btn.onclick = () => { MasterMemoryEngine.removeFactById(Number(btn.dataset.digUndoMem)); render({ type: 'digest' }); showToast('Removed memory item'); };
      });
    } else if (card.type === 'device_controls') {
      const macroOn = Boolean(DeviceControlEngine.getMacroUrl());
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>TABLET DEVICE CONTROLS · ${macroOn ? 'MACRODROID LINKED' : 'STANDALONE'}</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="card-subtitle mono stagger-item stagger-2">VOLUME</div>
          <div class="ctrl-row stagger-item stagger-2">
            <button class="hw-btn mono" data-dev-vol="0" type="button">Mute</button>
            <button class="hw-btn mono" data-dev-vol="35" type="button">35%</button>
            <button class="hw-btn mono" data-dev-vol="70" type="button">70%</button>
            <button class="hw-btn mono" data-dev-vol="100" type="button">100%</button>
          </div>
          <div class="card-subtitle mono stagger-item stagger-2" style="margin-top:12px;">BRIGHTNESS</div>
          <div class="ctrl-row stagger-item stagger-2">
            <button class="hw-btn mono" data-dev-brt="25" type="button">25%</button>
            <button class="hw-btn mono" data-dev-brt="50" type="button">50%</button>
            <button class="hw-btn mono" data-dev-brt="75" type="button">75%</button>
            <button class="hw-btn mono" data-dev-brt="100" type="button">100%</button>
          </div>
          <div class="card-subtitle mono stagger-item stagger-3" style="margin-top:12px;">APPS &amp; TABLET SETTINGS</div>
          <div class="ctrl-row stagger-item stagger-3">
            <button class="hw-btn" data-dev-app="whatsapp" type="button">WhatsApp</button>
            <button class="hw-btn" data-dev-app="wifi" type="button">Wi-Fi</button>
            <button class="hw-btn" data-dev-app="bluetooth" type="button">Bluetooth</button>
            <button class="hw-btn" data-dev-app="settings" type="button">Settings</button>
          </div>
        </div>`;
      mount.querySelectorAll('[data-dev-vol]').forEach((b) => {
        b.onclick = () => { const v = VoiceEngine.setAppVolume(Number(b.dataset.devVol)); showToast(`Volume ${v}%`); };
      });
      mount.querySelectorAll('[data-dev-brt]').forEach((b) => {
        b.onclick = () => { const v = VoiceEngine.setScreenBrightness(Number(b.dataset.devBrt)); showToast(`Brightness ${v}%`); };
      });
      mount.querySelectorAll('[data-dev-app]').forEach((b) => {
        b.onclick = () => { DeviceControlEngine.openAppOrSetting(b.dataset.devApp); };
      });
    } else if (card.type === 'help') {
      const examples = [
        { label: 'Weather & AQI', cmd: 'What is the weather today?' },
        { label: 'Study Mode + Rain', cmd: 'Study mode' },
        { label: 'Voice Quiz', cmd: 'Quiz me on Physics formulas' },
        { label: 'News Brief', cmd: "Give me today's news brief" },
        { label: 'Focus Soundscapes', cmd: 'Play rain soundscape' },
        { label: 'Show Calendar', cmd: 'Show my calendar' },
        { label: 'Study Analytics', cmd: 'Show study stats' },
        { label: 'Countdowns', cmd: 'Show countdowns' },
        { label: 'Voice Scratchpad', cmd: 'Show my notes' },
        { label: '10m Timer', cmd: 'Set a timer for 10 minutes' }
      ];
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>WHAT APOLLO CAN DO · TAP TO TRY</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="help-grid stagger-item stagger-2">
            ${examples.map((ex, i) => `
              <button class="help-pill" data-help-cmd="${i}" type="button">
                <span class="mono" style="font-size:13px;color:var(--accent);">${escHTML(ex.label)}</span>
                <span>"${escHTML(ex.cmd)}"</span>
              </button>`).join('')}
          </div>
        </div>`;
      mount.querySelectorAll('[data-help-cmd]').forEach((btn) => {
        btn.onclick = () => {
          const ex = examples[Number(btn.dataset.helpCmd)];
          if (ex) VoiceEngine.runExternalCommand(ex.cmd);
        };
      });
    } else if (card.type === 'setup_guide') {
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot pulse"></span><span>QUICK VOICE BRAIN SETUP</span></div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Dismiss</button>
          </div>
          <div class="card-body-text stagger-item stagger-2">
            Timers, alarms, stopwatch, weather, and tasks work right now offline. To unlock Apollo's full AI voice brain and Zubenelgenubi voice:
            <br><br>
            1. Copy a free Gemini/Groq key or your <code>#key=...</code> link.<br>
            2. Tap <strong>Paste Config from Clipboard</strong> below, or tap the <strong>top-right corner 5 times</strong> (press <strong>D</strong> on laptop) to open Diagnostics.
          </div>
          <div class="card-actions stagger-item stagger-3">
            <button class="hw-btn accent" id="btn-setup-paste" type="button">Paste Config from Clipboard</button>
          </div>
        </div>`;
      const pasteBtn = $('btn-setup-paste');
      if (pasteBtn) pasteBtn.onclick = async () => {
        try {
          const txt = await navigator.clipboard.readText();
          const cfg = ApolloStore.get().config;
          if (ConfigLoader.applyParamString(txt, cfg)) {
            VoiceEngine.invalidateWakeCache();
            if (VoiceEngine.clearProviderAuthQuarantine) VoiceEngine.clearProviderAuthQuarantine();
            CloudGateway.ping(true);
            showToast('API configuration saved!');
            VoiceEngine.returnToIdle(true);
          } else {
            showToast('Clipboard has no valid key or #key=... link');
          }
        } catch (_) {
          showToast('Clipboard blocked — open via #key=... URL once');
        }
      };
    } else {
      const d = card.data || { title: 'Apollo', body: '' };
      const validSources = (Array.isArray(d.sources) ? d.sources : []).filter((s) => s && WebSearchService.isSafePublicHttpsUrl(s.url));
      const safeGoogleUrl = d.searchUrl && /^https:\/\/www\.google\.com\/search\?/i.test(String(d.searchUrl)) ? d.searchUrl : '';
      const stampParts = [];
      if (d.provider) stampParts.push(String(d.provider).split(/[:/]/)[0].toUpperCase());
      if (d.latencyMs) stampParts.push(`${(Number(d.latencyMs) / 1000).toFixed(1)}s`);
      const stampHtml = stampParts.length ? `<span class="ans-stamp mono">${escHTML(stampParts.join(' · '))}</span>` : '';
      // Safe XSS-proof Markdown formatter (headings, **bold**, *italic*, `code`, bullet/step lists, equations)
      const formatInlineMd = (safeEscaped) => safeEscaped
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`\n]+)`/g, '<code class="md-inline-code">$1</code>')
        .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
      const rawBody = String(d.body || '');
      const lines = rawBody.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const hasRichLines = lines.length >= 2 || lines.some((l) => /^#{1,4}\s+|^[-*•]\s+|^\d+[.)]\s+|\*\*[^*]+\*\*/.test(l));
      const bodyHtml = hasRichLines
        ? `<div class="card-list stagger-item stagger-3">${lines.map((l) => {
            if (/^#{1,4}\s+/.test(l)) {
              const hTxt = l.replace(/^#{1,4}\s+/, '').replace(/\*\*/g, '');
              return `<div class="md-heading mono">${escHTML(hTxt)}</div>`;
            }
            if (/^[-*•]\s+/.test(l)) {
              const bTxt = l.replace(/^[-*•]\s+/, '');
              return `<div class="md-bullet-row"><span class="md-bullet-sq"></span><span>${formatInlineMd(escHTML(bTxt))}</span></div>`;
            }
            const isEq = /=|→|⇒|≈/.test(l) && l.length < 110 && !/^\*\*/.test(l);
            return `<div class="${isEq ? 'study-eq-box mono' : 'study-step-row'}">${formatInlineMd(escHTML(l))}</div>`;
          }).join('')}</div>`
        : `<div class="card-body-text stagger-item stagger-3">${formatInlineMd(escHTML(rawBody))}</div>`;
      const sourcesChipHtml = (validSources.length || safeGoogleUrl) ? `
        <div class="web-sources-row">
          ${validSources.slice(0, 4).map((s, idx) => `<a class="web-source-chip" href="${escHTML(s.url)}" target="_blank" rel="noopener noreferrer">${escHTML(s.title)}</a><button class="ans-util-btn mono" data-browse-idx="${idx}" type="button">Read</button>`).join('')}
          ${safeGoogleUrl ? `<a class="web-source-chip" href="${escHTML(safeGoogleUrl)}" target="_blank" rel="noopener noreferrer">Google Search</a>` : ''}
        </div>` : '';
      mount.innerHTML = `
        <div class="apollo-card">
          <div class="card-header stagger-item stagger-1">
            <div class="card-kicker mono"><span class="dot"></span><span>APOLLO · ANSWER</span>${stampHtml}</div>
            <button class="hw-btn" id="btn-card-dismiss" type="button">Done</button>
          </div>
          <div class="ans-prompt-echo stagger-item stagger-2">“${escHTML(d.title || '')}”</div>
          ${bodyHtml}
          <div class="ans-action-rail stagger-item stagger-4">
            ${sourcesChipHtml}
            <div class="ans-util-group">
              <button class="ans-util-btn mono" id="btn-card-copy" type="button">Copy</button>
              <button class="ans-util-btn mono" id="btn-card-simpler" type="button">Simpler</button>
              <button class="ans-util-btn mono" id="btn-card-example" type="button">Example</button>
            </div>
          </div>
        </div>`;
      mount.querySelectorAll('[data-browse-idx]').forEach((btn) => {
        btn.onclick = () => {
          const target = validSources[Number(btn.dataset.browseIdx)];
          if (target && target.url) VoiceEngine.runExternalCommand(`Summarize ${target.url}`);
        };
      });
      const copyBtn = mount.querySelector('#btn-card-copy');
      if (copyBtn) copyBtn.onclick = async () => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(rawBody);
            showToast('Copied answer to clipboard');
          } else {
            showToast('Clipboard unavailable');
          }
        } catch (_) { showToast('Clipboard permission denied'); }
      };
      const simplerBtn = mount.querySelector('#btn-card-simpler');
      if (simplerBtn) simplerBtn.onclick = () => VoiceEngine.runExternalCommand(`Explain "${String(d.title || '').slice(0, 120)}" in simpler words`);
      const exampleBtn = mount.querySelector('#btn-card-example');
      if (exampleBtn) exampleBtn.onclick = () => VoiceEngine.runExternalCommand(`Give a concrete example for "${String(d.title || '').slice(0, 120)}"`);
    }

    const dismissBtn = $('btn-card-dismiss');
    if (dismissBtn) dismissBtn.onclick = () => {
      cancelCardAutoDismiss();
      if (typeof ApolloInterruptController !== 'undefined') ApolloInterruptController.interrupt('dismiss');
      VoiceEngine.returnToIdle(true);
    };
  }

  function streamSummary(title, partialBody) {
    const st = ApolloStore.get();
    if (st.sleep?.silentOutput) return;
    const mount = $('card-mount');
    if (!mount) return;
    bindCardInteractions(mount);
    cancelCardAutoDismiss();
    const existing = mount.querySelector('#apollo-stream-body');
    if (existing && st.activeCard && st.activeCard.type === 'summary_stream') {
      existing.textContent = String(partialBody || '');
      return;
    }
    const card = { type: 'summary_stream', data: { title: title || 'Apollo', body: partialBody || '' } };
    st.activeCard = card;
    mount.classList.remove('exiting');
    mount.innerHTML = `
      <div class="apollo-card">
        <div class="card-header">
          <div class="card-kicker mono"><span class="dot pulse"></span><span>APOLLO · STREAMING</span></div>
          <button class="hw-btn" id="btn-card-dismiss" type="button">Stop</button>
        </div>
        <div class="ans-prompt-echo">“${escHTML(title || '')}”</div>
        <div class="card-body-text" id="apollo-stream-body">${escHTML(partialBody || '')}</div>
      </div>`;
    const dismissBtn = $('btn-card-dismiss');
    if (dismissBtn) dismissBtn.onclick = () => {
      cancelCardAutoDismiss();
      if (typeof ApolloInterruptController !== 'undefined') ApolloInterruptController.interrupt('tap_stop');
      VoiceEngine.returnToIdle(true);
    };
    renderQuickChips(card);
    if (typeof UIMotion !== 'undefined' && UIMotion.syncTargets) UIMotion.syncTargets();
  }

  return { show, render, streamSummary, scheduleCardAutoDismiss, cancelCardAutoDismiss };
})();

/* =========================================================================
   MODULE 10: VOICE-DRIVEN MUSIC MODE (LRCLIB + ROOM MIC BEAT SYNC)
   ========================================================================= */
const MusicModeRenderer = (() => {
  let lines = [];
  let startMs = 0;
  let offsetMs = 0;
  let paused = false;
  let pausedAt = 0;
  let ticker = null;
  let lrcReqSeq = 0;
  let lastIdx = -1;

  function parseLRC(lrc) {
    const out = [];
    for (const raw of String(lrc || '').split('\n')) {
      const m = raw.match(/\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)/);
      if (m && m[3].trim()) {
        out.push({ ms: (parseInt(m[1], 10) * 60 + parseFloat(m[2])) * 1000, text: m[3].trim() });
      }
    }
    return out.sort((a, b) => a.ms - b.ms);
  }

  function tick() {
    if (!lines.length || paused) return;
    const elapsed = performance.now() - startMs + offsetMs;
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].ms <= elapsed) idx = i; else break;
    }
    if (idx === lastIdx) return;
    lastIdx = idx;
    if ($('lyric-prev')) $('lyric-prev').textContent = lines[idx - 1]?.text || '';
    if ($('lyric-curr')) $('lyric-curr').textContent = lines[idx]?.text || '';
    if ($('lyric-next')) $('lyric-next').textContent = lines[idx + 1]?.text || '';
  }

  function stop() {
    lrcReqSeq++;
    paused = false;
    if ($('btn-lyric-toggle')) $('btn-lyric-toggle').textContent = 'Pause Scroll';
    if (ticker) { clearInterval(ticker); ticker = null; }
  }

  function enterMode() {
    lastIdx = -1;
    paused = false;
    if ($('btn-lyric-toggle')) $('btn-lyric-toggle').textContent = 'Pause Scroll';
    VoiceEngine.ensureMicAmplitude();
    ApolloStore.setMode('MUSIC_MODE');
    UIMotion.syncTargets();
    clearInterval(ticker);
    ticker = setInterval(tick, 180);
  }

  function openAmbient() {
    lines = [];
    if ($('music-title')) $('music-title').textContent = 'Ambient Room Beat Sync';
    if ($('music-artist')) $('music-artist').textContent = 'Say "Apollo, lyrics for [song]" to load synchronized lyrics';
    if ($('lyric-prev')) $('lyric-prev').textContent = '';
    if ($('lyric-curr')) $('lyric-curr').textContent = 'Syncing to room rhythm…';
    if ($('lyric-next')) $('lyric-next').textContent = '';
    enterMode();
  }

  async function openWithSong(query) {
    const myReq = ++lrcReqSeq;
    if ($('music-title')) $('music-title').textContent = query;
    if ($('music-artist')) $('music-artist').textContent = 'Fetching synchronized lyrics via LRCLIB…';
    if ($('lyric-prev')) $('lyric-prev').textContent = '';
    if ($('lyric-curr')) $('lyric-curr').textContent = 'Loading lyrics…';
    if ($('lyric-next')) $('lyric-next').textContent = '';
    enterMode();

    try {
      const res = await fetchWithTimeout(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, {}, 8000);
      if (myReq !== lrcReqSeq || ApolloStore.get().mode !== 'MUSIC_MODE') return;
      const arr = await res.json();
      if (myReq !== lrcReqSeq || ApolloStore.get().mode !== 'MUSIC_MODE') return;
      const hit = Array.isArray(arr) ? (arr.find((x) => x.syncedLyrics) || arr[0]) : null;
      if (hit) {
        if ($('music-title')) $('music-title').textContent = hit.trackName || query;
        if ($('music-artist')) $('music-artist').textContent = hit.artistName || 'Unknown Artist';
        if (hit.syncedLyrics) {
          lines = parseLRC(hit.syncedLyrics);
          startMs = performance.now();
          offsetMs = 0;
          paused = false;
          tick();
          return;
        }
      }
      lines = [];
      if ($('lyric-curr')) $('lyric-curr').textContent = 'No synced lyrics found — Room Beat Sync active';
    } catch (_) {
      if (myReq !== lrcReqSeq || ApolloStore.get().mode !== 'MUSIC_MODE') return;
      if ($('lyric-curr')) $('lyric-curr').textContent = 'Offline — Room Beat Sync active';
    }
  }

  function nudge(deltaMs) { offsetMs += deltaMs; showToast(`Lyric offset ${(offsetMs / 1000).toFixed(1)}s`); tick(); }
  function setPaused(flag) {
    const want = Boolean(flag);
    if (want === paused) return;
    const togBtn = $('btn-lyric-toggle');
    if (want) { paused = true; pausedAt = performance.now(); if (togBtn) togBtn.textContent = 'Resume Scroll'; }
    else { paused = false; startMs += (performance.now() - pausedAt); if (togBtn) togBtn.textContent = 'Pause Scroll'; }
  }
  function togglePause() { setPaused(!paused); }

  return { openAmbient, openWithSong, nudge, setPaused, togglePause, stop };
})();

/* =========================================================================
   FEATURE 3: SILENT 1-TAP QUICK PILL BAR (ZERO-VOICE STANDBY BACKUP)
   ========================================================================= */
const QuickActionBar = (() => {
  let hideTimer = null;

  function show() {
    const bar = $('quick-action-bar');
    if (!bar) return;
    bar.classList.add('visible');
    const st = ApolloStore.get();
    bar.querySelectorAll('[data-desk-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.deskMode === (st.deskMode || 'normal'));
    });
    const rainBtn = $('qa-rain-btn');
    if (rainBtn && typeof SoundscapeEngine !== 'undefined') {
      rainBtn.classList.toggle('active', Boolean(SoundscapeEngine.getActive()));
    }
    const focusBtn = $('qa-focus-btn');
    if (focusBtn) {
      const p = st.pomodoro;
      focusBtn.textContent = (p && p.active) ? '+10m Focus' : 'Focus 25m';
    }
    resetHideTimer();
  }

  function hide() {
    const bar = $('quick-action-bar');
    if (bar) bar.classList.remove('visible');
    clearTimeout(hideTimer);
    hideTimer = null;
  }

  function resetHideTimer() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, 6000);
  }

  function init() {
    const bar = $('quick-action-bar');
    if (!bar) return;

    document.addEventListener('click', (e) => {
      if (bar.contains(e.target)) {
        resetHideTimer();
        return;
      }
      const st = ApolloStore.get();
      if (st.mode !== 'AMBIENT_IDLE') return;
      if (e.target.closest('button, a, .card, #one-card-dock, #mini-chips')) return;
      const inLowerCenter = e.clientY >= window.innerHeight * 0.56 &&
        e.clientY <= window.innerHeight - 16 &&
        Math.abs(e.clientX - window.innerWidth / 2) <= window.innerWidth * 0.36;
      if (inLowerCenter) {
        if (bar.classList.contains('visible')) hide();
        else show();
      }
    });

    const modeBar = $('apollo-mode-bar');
    if (modeBar) {
      modeBar.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-desk-mode]') : null;
        if (!btn) return;
        if (typeof VoiceEngine !== 'undefined' && VoiceEngine.unlockAudio) VoiceEngine.unlockAudio();
        const next = btn.dataset.deskMode;
        if (typeof ApolloModes !== 'undefined' && ApolloModes.enter) {
          ApolloModes.enter(next, { speak: next === 'sleep' });
        }
        hide();
      });
    }

    const statusPill = $('mode-status-pill');
    if (statusPill) {
      statusPill.onclick = (e) => {
        e.stopPropagation();
        if (bar.classList.contains('visible')) hide();
        else show();
      };
    }

    const focusBtn = $('qa-focus-btn');
    if (focusBtn) {
      focusBtn.onclick = () => {
        const p = ApolloStore.get().pomodoro;
        if (p && p.active) {
          p.remainSec += 600;
          p.focusSec += 600;
        } else {
          PomodoroEngine.start(25, 5, 4, 'Focus');
        }
        hide();
      };
    }

    const todayBtn = $('qa-today-btn');
    if (todayBtn) {
      todayBtn.onclick = () => {
        if (typeof CardRenderer !== 'undefined') CardRenderer.show({ type: 'tasks' });
        hide();
      };
    }

    const rainBtn = $('qa-rain-btn');
    if (rainBtn) {
      rainBtn.onclick = () => {
        if (typeof SoundscapeEngine !== 'undefined') {
          SoundscapeEngine.toggle('rain');
          rainBtn.classList.toggle('active', Boolean(SoundscapeEngine.getActive()));
        }
        resetHideTimer();
      };
    }

    const alarmBtn = $('qa-alarm-btn');
    if (alarmBtn) {
      alarmBtn.onclick = () => {
        if (typeof CardRenderer !== 'undefined') CardRenderer.show({ type: 'alarms' });
        hide();
      };
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return { show, hide };
})();

/* =========================================================================
   FEATURE 4: 15-SECOND SMART MORNING BRIEF
   ========================================================================= */
const SmartMorningBrief = (() => {
  const LS_KEY = 'apollo_last_brief_date_v1';
  let autoDismissTimer = null;

  function getTodayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function isMorningWindow() {
    const d = new Date();
    const mins = d.getHours() * 60 + d.getMinutes();
    return mins >= 300 && mins <= 690; // 5:00 AM (300) to 11:30 AM (690)
  }

  function canTrigger(force = false) {
    if (!isMorningWindow() && !force) return false;
    try {
      if (localStorage.getItem(LS_KEY) === getTodayKey()) return false;
    } catch (_) {}
    return true;
  }

  function dismiss() {
    clearTimeout(autoDismissTimer);
    autoDismissTimer = null;
    const el = $('morning-brief-card');
    if (el && el.parentNode) el.parentNode.removeChild(el);
    if (typeof ApolloInterruptController !== 'undefined') {
      ApolloInterruptController.interrupt('user');
    }
  }

  function buildLines() {
    const st = ApolloStore.get();
    const w = st.weather || {};
    const city = (st.config && st.config.city) || 'Ahmedabad';
    const tempVal = st.weather && st.weather.temp;
    const temp = tempVal != null ? `${Math.round(tempVal)}°C` : '--°C';
    const cond = w.condition || 'Clear';
    const hiVal = st.weather && st.weather.hi;
    const loVal = st.weather && st.weather.lo;
    const hiLo = (hiVal != null && loVal != null) ? `High ${Math.round(hiVal)}° / Low ${Math.round(loVal)}°` : '';
    const aqiVal = st.air && st.air.naqi && st.air.naqi.value;
    const aqi = aqiVal != null ? `AQI ${aqiVal}${w.aqiLabel ? ` (${w.aqiLabel})` : ''}` : 'AQI --';
    const line1 = `${city} · ${temp} ${cond}${hiLo ? ` · ${hiLo}` : ''} · ${aqi}`;

    const tasks = Array.isArray(st.tasks) ? st.tasks : [];
    const pendingTasks = tasks.filter((t) => t && !t.done && !t.completed);
    const topTask = pendingTasks[0] || null;
    const line2 = topTask
      ? `Today's Focus: ${topTask.title || topTask.text || 'Focus session'}`
      : 'Today\'s Focus: Clear schedule';

    const nextAl = findNextChronologicalAlarm(st.alarms || []);
    const line3 = nextAl
      ? `Next alarm: ${nextAl.labelTime} · ${nextAl.label || 'Alarm'}`
      : `${pendingTasks.length} pending focus ${pendingTasks.length === 1 ? 'task' : 'tasks'}`;

    const spokenTemp = tempVal != null ? `${Math.round(tempVal)} degrees and ${cond.toLowerCase()}` : `${cond.toLowerCase()} skies`;
    const spokenAqi = aqiVal != null ? ` with A Q I ${aqiVal}` : '';
    const spokenFocus = topTask
      ? ` Your top focus is ${topTask.title || topTask.text}.`
      : ' Your focus list is clear.';
    const spoken = `Good morning. It's ${spokenTemp} in ${city}${spokenAqi}.${spokenFocus}`;

    return { line1, line2, line3, spoken };
  }

  function trigger(force = false) {
    if (!canTrigger(force)) return false;
    try { localStorage.setItem(LS_KEY, getTodayKey()); } catch (_) {}

    const { line1, line2, line3, spoken } = buildLines();
    let card = $('morning-brief-card');
    if (card && card.parentNode) card.parentNode.removeChild(card);

    card = document.createElement('div');
    card.id = 'morning-brief-card';
    card.innerHTML =
      '<div class="mono" style="font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:var(--accent);margin-bottom:8px;">MORNING BRIEF</div>' +
      `<div style="font-size:13px;line-height:1.45;margin-bottom:4px;">${escHTML(line1)}</div>` +
      `<div style="font-size:13px;line-height:1.45;margin-bottom:4px;color:var(--ink-secondary);">${escHTML(line2)}</div>` +
      `<div style="font-size:13px;line-height:1.45;margin-bottom:12px;color:var(--ink-secondary);">${escHTML(line3)}</div>` +
      '<div class="mb-actions">' +
        '<button type="button" class="qa-pill mono" id="mb-focus-btn" style="height:30px;padding:0 12px;">Start Focus 25m</button>' +
        '<button type="button" class="qa-pill mono" id="mb-dismiss-btn" style="height:30px;padding:0 12px;">Dismiss</button>' +
      '</div>';
    document.body.appendChild(card);

    const focusBtn = $('mb-focus-btn');
    if (focusBtn) {
      focusBtn.onclick = () => {
        dismiss();
        PomodoroEngine.start(25, 5, 4, 'Morning Focus');
      };
    }
    const dismissBtn = $('mb-dismiss-btn');
    if (dismissBtn) {
      dismissBtn.onclick = () => dismiss();
    }

    clearTimeout(autoDismissTimer);
    autoDismissTimer = setTimeout(dismiss, 20000);

    if (typeof VoiceEngine !== 'undefined' && VoiceEngine.speak) {
      VoiceEngine.speak(spoken, { enterFollowUp: false });
    }
    return true;
  }

  return { trigger, dismiss, canTrigger, buildLines };
})();
window.SmartMorningBrief = SmartMorningBrief;

/* =========================================================================
   APOLLO DESK MODES MANAGER (NORMAL / STUDY / CHILL / SLEEP + NUDGES)
   ========================================================================= */
const ApolloModes = (() => {
  const MODE_LABELS = {
    normal: 'NORMAL',
    study: 'STUDY',
    chill: 'CHILL',
    sleep: 'SLEEP'
  };
  const PRE_THEME_KEY = 'apollo_pre_mode_theme_v1';
  let preModeTheme = { pack: '', tod: '' };
  try {
    const rawPre = JSON.parse(localStorage.getItem(PRE_THEME_KEY) || 'null');
    if (rawPre && typeof rawPre === 'object') {
      preModeTheme = {
        pack: typeof rawPre.pack === 'string' ? rawPre.pack : '',
        tod: typeof rawPre.tod === 'string' ? rawPre.tod : ''
      };
    }
  } catch (_) {}
  let heldReminders = [];
  let studyStartedAt = 0;
  let lastNudgeAt = 0;
  let nudgeDismissTimer = null;
  let studyNudgeEnabled = true;
  let sunriseWarmupEnabled = true;

  try {
    const sn = localStorage.getItem(LS.STUDY_NUDGE);
    if (sn === '0') studyNudgeEnabled = false;
  } catch (_) {}
  try {
    const sw = localStorage.getItem(LS.SUNRISE_WARMUP);
    if (sw === '0') sunriseWarmupEnabled = false;
  } catch (_) {}

  function syncModeUI() {
    const st = ApolloStore.get();
    const dm = st.deskMode || 'normal';
    if (document.body) document.body.setAttribute('data-desk-mode', dm);
    const pill = $('mode-status-pill');
    if (pill) {
      pill.textContent = MODE_LABELS[dm] || 'NORMAL';
      pill.classList.remove('mode-study', 'mode-chill', 'mode-sleep');
      if (dm === 'study' || dm === 'chill' || dm === 'sleep') {
        pill.classList.add(`mode-${dm}`);
      }
    }
    const bar = $('apollo-mode-bar');
    if (bar) {
      bar.querySelectorAll('[data-desk-mode]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.deskMode === dm);
      });
    }
  }

  function snapshotTheme() {
    const st = ApolloStore.get();
    let changed = false;
    if (!preModeTheme.pack) {
      preModeTheme.pack = (st.config && st.config.themePack) || 'daylight-paper';
      changed = true;
    }
    if (!preModeTheme.tod) {
      preModeTheme.tod = (st.config && st.config.todOverride) || 'auto';
      changed = true;
    }
    if (changed) {
      try { localStorage.setItem(PRE_THEME_KEY, JSON.stringify(preModeTheme)); } catch (_) {}
    }
  }

  function restoreTheme() {
    const st = ApolloStore.get();
    if (typeof TimeThemeEngine !== 'undefined') {
      if (preModeTheme.pack && TimeThemeEngine.setThemePack) {
        TimeThemeEngine.setThemePack(preModeTheme.pack);
      }
      if (preModeTheme.tod && TimeThemeEngine.setOverride) {
        TimeThemeEngine.setOverride(preModeTheme.tod);
      } else if (st.config && st.config.todOverride === 'evening' && TimeThemeEngine.setOverride) {
        TimeThemeEngine.setOverride('auto');
      }
    }
    preModeTheme = { pack: '', tod: '' };
    try { localStorage.removeItem(PRE_THEME_KEY); } catch (_) {}
  }

  function holdReminder(rem) {
    if (!rem || !rem.id) return;
    if (!heldReminders.some((x) => x.id === rem.id)) {
      heldReminders.push(rem);
    }
  }

  function flushHeldReminders() {
    if (!heldReminders.length) return 0;
    const st = ApolloStore.get();
    const list = heldReminders.slice();
    heldReminders = [];
    const lines = [];
    list.forEach((hr) => {
      const target = (st.reminders || []).find((r) => r && r.id === hr.id);
      if (target && target.status === 'held') {
        target.status = 'overdue';
        lines.push(target.text);
      }
    });
    if (lines.length) {
      ApolloStore.saveReminders();
      if (typeof renderWhisperRail === 'function') renderWhisperRail();
      showToast(`Held reminder${lines.length > 1 ? 's' : ''}: ${lines[0].slice(0, 32)}`);
    }
    return lines.length;
  }

  function dismissBreakNudge() {
    clearTimeout(nudgeDismissTimer);
    nudgeDismissTimer = null;
    const el = $('study-nudge-card');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function showBreakNudge() {
    dismissBreakNudge();
    const st = ApolloStore.get();
    if (st.ringingAlarm || st.mode === 'BEDSIDE_SLEEP' || st.mode === 'DEEP_SLEEP' || st.mode === 'BLACKOUT_SLEEP') return;
    if (typeof SoundscapeEngine !== 'undefined' && SoundscapeEngine.playChime) {
      SoundscapeEngine.playChime('nudge');
    }
    const card = document.createElement('div');
    card.id = 'study-nudge-card';
    card.innerHTML =
      '<div class="mono" style="font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:#D4B06A;margin-bottom:6px;">50 MIN CONTINUOUS STUDY</div>' +
      '<div style="font-size:13px;line-height:1.45;">Take a 5-minute hydration &amp; eye break to keep focus sharp.</div>' +
      '<div class="nudge-actions">' +
        '<button type="button" class="qa-pill mono" id="btn-nudge-break" style="height:30px;padding:0 12px;">5m Break</button>' +
        '<button type="button" class="qa-pill mono" id="btn-nudge-dismiss" style="height:30px;padding:0 12px;">Keep Studying</button>' +
      '</div>';
    document.body.appendChild(card);

    const brkBtn = $('btn-nudge-break');
    if (brkBtn) {
      brkBtn.onclick = () => {
        dismissBreakNudge();
        enter('chill', { speak: false, briefBreak: true });
      };
    }
    const disBtn = $('btn-nudge-dismiss');
    if (disBtn) {
      disBtn.onclick = () => dismissBreakNudge();
    }
    nudgeDismissTimer = setTimeout(dismissBreakNudge, 18000);
  }

  function tick(now) {
    const st = ApolloStore.get();
    if (st.deskMode !== 'study') return;
    if (!studyNudgeEnabled) return;
    if (st.pomodoro && st.pomodoro.paused) return;
    if (!studyStartedAt) { studyStartedAt = now.getTime(); return; }
    const elapsedMs = now.getTime() - studyStartedAt;
    const fiftyMinMs = 50 * 60 * 1000;
    if (elapsedMs >= fiftyMinMs && (now.getTime() - lastNudgeAt) >= fiftyMinMs) {
      lastNudgeAt = now.getTime();
      showBreakNudge();
    }
  }

  function findNextMorningAlarmLabel() {
    const nextAl = findNextChronologicalAlarm(ApolloStore.get().alarms || []);
    return nextAl ? nextAl.labelTime : '';
  }

  async function enter(mode, opts = {}) {
    const st = ApolloStore.get();
    const target = MODE_LABELS[mode] ? mode : 'normal';
    const wantSpeak = opts.speak !== false;
    const isSleepNow = st.mode === 'BEDSIDE_SLEEP' || st.mode === 'DEEP_SLEEP' || st.mode === 'BLACKOUT_SLEEP';

    dismissBreakNudge();

    if (target === 'study') {
      snapshotTheme();
      if (isSleepNow && typeof VoiceEngine !== 'undefined' && VoiceEngine.wakeFromDeepSleep) {
        await VoiceEngine.wakeFromDeepSleep(true);
      }
      ApolloStore.setDeskMode('study');
      studyStartedAt = Date.now();
      lastNudgeAt = 0;
      if (st.pomodoro && st.pomodoro.active && st.pomodoro.paused) {
        PomodoroEngine.togglePause();
      } else if (!st.pomodoro || !st.pomodoro.active) {
        PomodoroEngine.start(25, 5, 4, 'Study Focus');
      }
      if (opts.withSound !== false && typeof SoundscapeEngine !== 'undefined' && !SoundscapeEngine.isPlaying()) {
        SoundscapeEngine.start('brown', { skipFade: true });
      }
      if (typeof SoundscapeEngine !== 'undefined' && SoundscapeEngine.playChime) {
        SoundscapeEngine.playChime('mode');
      }
      syncModeUI();
      showToast('Study Mode · 25m focus');
      if (wantSpeak && typeof VoiceEngine !== 'undefined' && VoiceEngine.speak) {
        await VoiceEngine.speak('Study mode on. 25 minute focus started. Non-urgent reminders held until break.', { enterFollowUp: false });
      }
      return 'study';
    }

    if (target === 'chill') {
      snapshotTheme();
      if (isSleepNow && typeof VoiceEngine !== 'undefined' && VoiceEngine.wakeFromDeepSleep) {
        await VoiceEngine.wakeFromDeepSleep(true);
      }
      ApolloStore.setDeskMode('chill');
      studyStartedAt = 0;
      if (typeof TimeThemeEngine !== 'undefined' && TimeThemeEngine.setOverride) {
        TimeThemeEngine.setOverride('evening');
      }
      if (st.pomodoro && st.pomodoro.active && !st.pomodoro.paused) {
        PomodoroEngine.togglePause();
      }
      if (opts.withSound !== false && typeof SoundscapeEngine !== 'undefined') {
        const curSc = SoundscapeEngine.getActive();
        if (!curSc || curSc.id === 'brown') {
          SoundscapeEngine.start('rain');
        }
      }
      if (typeof SoundscapeEngine !== 'undefined' && SoundscapeEngine.playChime) {
        SoundscapeEngine.playChime('soft');
      }
      flushHeldReminders();
      syncModeUI();
      showToast(opts.briefBreak ? '5m Break · Soft Rain' : 'Chill Mode · Low glare');
      if (wantSpeak && typeof VoiceEngine !== 'undefined' && VoiceEngine.speak) {
        await VoiceEngine.speak('Chill mode on. Focus paused and soft ambience ready.', { enterFollowUp: false });
      }
      return 'chill';
    }

    if (target === 'sleep') {
      studyStartedAt = 0;
      ApolloStore.setDeskMode('sleep');
      if (opts.withSound !== false && typeof SoundscapeEngine !== 'undefined') {
        const prefFade = SoundscapeEngine.getPreferredFadeMin ? SoundscapeEngine.getPreferredFadeMin() : 30;
        if (!SoundscapeEngine.isPlaying()) {
          SoundscapeEngine.start('rain', { skipFade: true });
        }
        if (prefFade > 0 && (!SoundscapeEngine.getTimerRemainingMin || SoundscapeEngine.getTimerRemainingMin() <= 0)) {
          SoundscapeEngine.setFadeTimer(prefFade);
        }
      }
      syncModeUI();
      if (typeof VoiceEngine !== 'undefined' && VoiceEngine.enterBedsideSleep) {
        await VoiceEngine.enterBedsideSleep(true);
      }
      if (wantSpeak && typeof VoiceEngine !== 'undefined' && VoiceEngine.speak) {
        const alLabel = findNextMorningAlarmLabel();
        const msg = alLabel
          ? `Goodnight. Your ${alLabel} alarm is set.`
          : 'Goodnight. No morning alarm is set yet.';
        await VoiceEngine.speak(msg, { allowWhisper: true, keepMode: true, hideTranscript: true, enterFollowUp: false });
      }
      return 'sleep';
    }

    // Normal / Daylight mode
    studyStartedAt = 0;
    if (isSleepNow && typeof VoiceEngine !== 'undefined' && VoiceEngine.wakeFromDeepSleep) {
      await VoiceEngine.wakeFromDeepSleep(true);
    }
    ApolloStore.setDeskMode('normal');
    restoreTheme();
    if (typeof SoundscapeEngine !== 'undefined') SoundscapeEngine.stop();
    flushHeldReminders();
    syncModeUI();
    showToast('Normal Mode · Daylight restored');
    if (wantSpeak && opts.withBrief && typeof SmartMorningBrief !== 'undefined' && SmartMorningBrief.buildLines) {
      const { spoken } = SmartMorningBrief.buildLines();
      if (typeof VoiceEngine !== 'undefined' && VoiceEngine.speak) {
        await VoiceEngine.speak(spoken, { enterFollowUp: false });
      }
    } else if (wantSpeak && typeof VoiceEngine !== 'undefined' && VoiceEngine.speak) {
      await VoiceEngine.speak('Normal mode restored. Ready whenever you are.', { enterFollowUp: false });
    }
    return 'normal';
  }

  function setStudyNudgeEnabled(flag) {
    studyNudgeEnabled = Boolean(flag);
    try { localStorage.setItem(LS.STUDY_NUDGE, studyNudgeEnabled ? '1' : '0'); } catch (_) {}
    if (!studyNudgeEnabled) dismissBreakNudge();
    return studyNudgeEnabled;
  }

  function setSunriseWarmupEnabled(flag) {
    sunriseWarmupEnabled = Boolean(flag);
    try { localStorage.setItem(LS.SUNRISE_WARMUP, sunriseWarmupEnabled ? '1' : '0'); } catch (_) {}
    return sunriseWarmupEnabled;
  }

  function init() {
    syncModeUI();
    ApolloStore.subscribe((_, topic) => {
      if (topic === 'deskMode') syncModeUI();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    enter,
    tick,
    holdReminder,
    flushHeldReminders,
    getHeldCount: () => heldReminders.length,
    isStudyNudgeEnabled: () => studyNudgeEnabled,
    setStudyNudgeEnabled,
    isSunriseWarmupEnabled: () => sunriseWarmupEnabled,
    setSunriseWarmupEnabled,
    showBreakNudge,
    dismissBreakNudge,
    syncModeUI
  };
})();
window.ApolloModes = ApolloModes;

