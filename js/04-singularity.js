// Apollo v4.6.0 — 04: ThinkingAnimEngine & SingularityRenderer
'use strict';

const ThinkingAnimEngine = (() => {
  const VALID = ['scramble', 'escapement', 'vustrip'];
  let style = 'scramble';
  try {
    const saved = localStorage.getItem(LS.THINKING_STYLE);
    if (VALID.includes(saved)) style = saved;
  } catch (_) {}
  let flapTimer = null;
  let wordIdx = 0;
  let curChars = ['T', 'H', 'I', 'N', 'K', 'I', 'N', 'G'];
  let vuRaf = null;
  let lastVuMs = 0;
  let smoothAudio = 0;

  function getWords(hint = '') {
    const h = String(hint || '').toLowerCase();
    if (/search|live|source|web/.test(h)) return ['SEARCHES', 'READINGS', 'VERIFIES', 'DRAFTING'];
    if (/calendar|schedule|sync/.test(h)) return ['CALENDAR', 'CHECKING', 'SYNCING ', 'UPDATING'];
    return ['THINKS  ', 'THINKING', 'ANALYZES', 'DRAFTING'];
  }

  function renderFlapWord(word) {
    const row = $('thinking-flap-row');
    if (!row) return;
    const tiles = row.querySelectorAll('.tf-tile');
    const target = String(word || 'THINKING').toUpperCase().padEnd(8, ' ').slice(0, 8);
    for (let i = 0; i < tiles.length; i++) {
      const ch = target[i] || ' ';
      if (curChars[i] !== ch) {
        curChars[i] = ch;
        tiles[i].textContent = ch === ' ' ? '\u00A0' : ch;
        tiles[i].classList.remove('flip');
        void tiles[i].offsetWidth;
        tiles[i].classList.add('flip');
      }
    }
  }

  function setCaption(txt) {
    const cap = $('thinking-sub-label');
    if (cap && txt) cap.textContent = txt;
  }

  function vuFrame(now) {
    const st = ApolloStore.get();
    const sMode = (typeof CustomLayoutEngine !== 'undefined') ? CustomLayoutEngine.get().singularity?.mode : style;
    const isVu = style === 'vustrip' || sMode === 'vustrip';
    const active = !document.hidden && isVu && (st.mode === 'LISTENING' || st.mode === 'THINKING' || st.mode === 'SPEAKING' || st.mode === 'FOLLOW_UP');
    if (!active) {
      if (vuRaf) { cancelAnimationFrame(vuRaf); vuRaf = null; }
      return;
    }
    vuRaf = requestAnimationFrame(vuFrame);
    if (now - lastVuMs < 33) return;
    lastVuMs = now;
    const wrap = $('vu-strip-wrap');
    if (!wrap) return;
    const bars = wrap.querySelectorAll('.vu-bar');
    const n = bars.length;
    const t = now * 0.001;
    let lvl = st.audioLevel || 0;
    if (st.simAudio) lvl = 0.42 + 0.30 * Math.sin(t * 5.6);
    smoothAudio += (lvl - smoothAudio) * 0.24;
    if (st.mode === 'THINKING') {
      const crest = (t * 2.2) % 1;
      for (let i = 0; i < n; i++) {
        const dist = Math.abs((i / (n - 1)) - crest);
        const wave = Math.max(0, 1 - dist * 4.2);
        bars[i].className = wave > 0.25 ? 'vu-bar brass' : 'vu-bar';
        bars[i].style.height = `${Math.round(4 + 18 * wave)}px`;
      }
      return;
    }
    const cls = st.mode === 'SPEAKING' ? 'vu-bar chalk' : 'vu-bar orange';
    const mid = (n - 1) * 0.5;
    for (let i = 0; i < n; i++) {
      const shape = Math.max(0.2, 1 - (Math.abs(i - mid) / mid) * 0.72);
      const e = Math.min(1, 0.14 + smoothAudio * 0.92 + Math.abs(Math.sin(t * 5.2 + i * 0.45)) * 0.25);
      bars[i].className = cls;
      bars[i].style.height = `${Math.max(4, Math.min(24, Math.round(4 + 20 * shape * e)))}px`;
    }
  }

  function sync(mode, captionHint = '') {
    document.body.setAttribute('data-thinking-style', style);
    const defaultCap = mode === 'LISTENING' ? 'Listening…'
      : (mode === 'SPEAKING' ? 'Speaking…'
      : (mode === 'FOLLOW_UP' ? 'Listening for follow-up…'
      : (mode === 'THINKING' ? 'Processing request…' : '')));
    setCaption(captionHint || defaultCap);
    const sMode = (typeof CustomLayoutEngine !== 'undefined') ? CustomLayoutEngine.get().singularity?.mode : style;
    const isScramble = sMode === 'scramble' || sMode === 'flap' || (style === 'scramble' && mode === 'THINKING');
    const isActive = mode === 'LISTENING' || mode === 'THINKING' || mode === 'SPEAKING' || mode === 'FOLLOW_UP';
    if (mode === 'THINKING' && isScramble) {
      const words = getWords(captionHint || ($('thinking-sub-label')?.textContent || ''));
      if (!flapTimer) {
        wordIdx = 0;
        renderFlapWord(words[0]);
        flapTimer = setInterval(() => {
          wordIdx = (wordIdx + 1) % words.length;
          renderFlapWord(words[wordIdx]);
        }, 1350);
      }
    } else {
      if (flapTimer) { clearInterval(flapTimer); flapTimer = null; }
      if (isScramble && isActive) {
        renderFlapWord(mode === 'LISTENING' ? 'LISTENS ' : (mode === 'SPEAKING' ? 'SPEAKING' : 'FOLLOWUP'));
      }
    }
    if (!document.hidden && (sMode === 'vustrip' || style === 'vustrip') && isActive) {
      if (vuRaf) { cancelAnimationFrame(vuRaf); vuRaf = null; }
      vuRaf = requestAnimationFrame(vuFrame);
    } else if (vuRaf) {
      cancelAnimationFrame(vuRaf); vuRaf = null;
    }
  }

  function setStyle(next) {
    style = VALID.includes(next) ? next : 'scramble';
    try { localStorage.setItem(LS.THINKING_STYLE, style); } catch (_) {}
    document.body.setAttribute('data-thinking-style', style);
    if (typeof CustomLayoutEngine !== 'undefined') {
      const cur = CustomLayoutEngine.get();
      const mapped = style === 'vustrip' ? 'vustrip' : (style === 'escapement' ? 'escapement' : (cur.singularity.mode === 'halo' ? 'halo' : 'core'));
      if (cur.singularity.mode !== mapped) {
        cur.singularity.mode = mapped;
        CustomLayoutEngine.apply(cur);
      }
    }
    UIMotion.syncTargets();
    return style;
  }

  function syncFromSingularity(sMode) {
    const mapped = sMode === 'vustrip' ? 'vustrip' : (sMode === 'escapement' ? 'escapement' : 'scramble');
    style = mapped;
    try { localStorage.setItem(LS.THINKING_STYLE, style); } catch (_) {}
    document.body.setAttribute('data-thinking-style', style);
    sync(ApolloStore.get().mode);
  }

  return { sync, setStyle, syncFromSingularity, setCaption, getStyle: () => style };
})();


/* =========================================================================
   MODULE 7: LIVING SINGULARITY RENDERER (DPR <= 1.25, PAUSED IN IDLE)
   ========================================================================= */
const SingularityRenderer = (() => {
  const canvas = $('singularity-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  let rafId = null;
  let width = window.innerWidth;
  let height = window.innerHeight;
  let offsetRatioX = 0;
  let threadBloom = 0;
  let smoothAudio = 0;
  let phase = 0;
  let prevBloom = 0;
  let shockwave = 0;

  // 56 depth-layered orbital sparks with motion trails
  const motes = Array.from({ length: 56 }, (_, i) => ({
    angle: (i / 56) * Math.PI * 2 + Math.random() * 0.4,
    dist: 1.08 + Math.random() * 1.35,
    speed: 0.25 + Math.random() * 0.65,
    size: 0.9 + Math.random() * 1.9,
    tilt: 0.36 + (i % 5) * 0.14,
    warm: i % 3 === 0,
    prevX: null,
    prevY: null
  }));

  // 10 curved gravitational filaments
  const filaments = Array.from({ length: 10 }, (_, i) => ({
    offset: (i / 10) * Math.PI * 2,
    speed: 0.42 + (i % 4) * 0.16,
    radiusMult: 1.12 + (i % 3) * 0.19,
    arcLen: 0.85 + (i % 4) * 0.32,
    tilt: 0.46 + (i % 5) * 0.11,
    warm: i % 2 === 0
  }));

  let cachedAccentRGB = '100, 210, 255';
  let lastFrameMs = 0;
  const isLowPower = (navigator.deviceMemory || 4) <= 2 || /android/i.test(navigator.userAgent);
  let haloCanvas = null;
  let haloKey = '';
  function ensureHaloSprite(rgb, warmRGB) {
    const key = `${rgb}|${warmRGB}`;
    if (haloCanvas && haloKey === key) return haloCanvas;
    haloKey = key;
    if (!haloCanvas) {
      haloCanvas = document.createElement('canvas');
      haloCanvas.width = 192;
      haloCanvas.height = 192;
    }
    const hctx = haloCanvas.getContext('2d');
    hctx.clearRect(0, 0, 192, 192);
    const g = hctx.createRadialGradient(96, 96, 18, 96, 96, 96);
    g.addColorStop(0, `rgba(${warmRGB}, 0.42)`);
    g.addColorStop(0.36, `rgba(${rgb}, 0.28)`);
    g.addColorStop(0.7, `rgba(${rgb}, 0.07)`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    hctx.fillStyle = g;
    hctx.fillRect(0, 0, 192, 192);
    return haloCanvas;
  }
  function refreshAccentRGB() {
    const v = getComputedStyle(document.body).getPropertyValue('--accent-rgb').trim();
    if (v) cachedAccentRGB = v;
  }
  function shouldRun(st, sCfg) {
    if (document.hidden || !canvas || !ctx) return false;
    if (sCfg && (sCfg.mode === 'scramble' || sCfg.mode === 'flap' || sCfg.mode === 'escapement' || sCfg.mode === 'vustrip')) return false;
    const m = st && st.mode;
    if (!m) return false;
    if (st && st.ringingAlarm) return true;
    if (m === 'ALERT') return true;
    if (m === 'BEDSIDE_SLEEP' || m === 'DEEP_SLEEP' || m === 'BLACKOUT_SLEEP') return false;
    if (m === 'AMBIENT_IDLE' || m === 'STANDBY') return Boolean(sCfg && sCfg.idleMode === 'ambient');
    return true;
  }

  function lerpRgb(a, b, f) {
    const t = Math.max(0, Math.min(1, f));
    return `${Math.round(a[0] + (b[0] - a[0]) * t)}, ${Math.round(a[1] + (b[1] - a[1]) * t)}, ${Math.round(a[2] + (b[2] - a[2]) * t)}`;
  }

  function resolveCoreState(st, sCfg, t) {
    const deskMode = (st && st.deskMode) || 'normal';
    const m = (st && st.mode) || 'AMBIENT_IDLE';
    const baseRgb = getAccentRGB(sCfg);
    const defaultWarm = (sCfg.colorMode && sCfg.colorMode !== 'accent')
      ? baseRgb
      : (st.tod === 'night' ? '201, 138, 75' : '246, 214, 154');

    // ALARM / URGENT: warm sunrise gold -> coral/crimson rhythmic pulse
    if ((st && st.ringingAlarm) || m === 'ALERT') {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.4);
      return {
        tag: 'ALARM',
        rgb: lerpRgb([244, 178, 72], [222, 82, 68], pulse),
        warmRGB: lerpRgb([255, 212, 128], [238, 98, 82], pulse),
        speedMult: 1.85 + pulse * 0.45,
        alphaScale: 0.92 + pulse * 0.12,
        shimmer: pulse * 0.18
      };
    }
    // THINKING / SEARCH: crisp electric cyan / theme-accent accelerated orbit
    if (m === 'THINKING') {
      return {
        tag: 'THINKING',
        rgb: (sCfg.colorMode && sCfg.colorMode !== 'accent') ? baseRgb : '88, 214, 240',
        warmRGB: baseRgb,
        speedMult: 2.65,
        alphaScale: 1.0,
        shimmer: 0.08
      };
    }
    // LISTENING: responsive voice-reactive shimmer
    if (m === 'LISTENING') {
      return {
        tag: 'LISTENING',
        rgb: baseRgb,
        warmRGB: defaultWarm,
        speedMult: 1.32,
        alphaScale: 0.96,
        shimmer: 0.14 + Math.min(0.4, smoothAudio * 0.55)
      };
    }
    // STUDY: calm warm amber / sage steady orbit
    if (deskMode === 'study') {
      const sageMix = 0.5 + 0.5 * Math.sin(t * 0.55);
      return {
        tag: 'STUDY',
        rgb: lerpRgb([118, 180, 143], [198, 166, 98], sageMix),
        warmRGB: '214, 178, 108',
        speedMult: m === 'SPEAKING' ? 1.15 : 0.78,
        alphaScale: 0.84,
        shimmer: 0.03
      };
    }
    // CHILL / SLEEP: slow, dim, low-contrast breathing glow
    if (deskMode === 'chill' || deskMode === 'sleep') {
      const breathe = 0.5 + 0.5 * Math.sin(t * 0.85);
      return {
        tag: 'CHILL',
        rgb: '176, 134, 96',
        warmRGB: '148, 108, 76',
        speedMult: m === 'SPEAKING' ? 0.65 : 0.42,
        alphaScale: 0.42 + breathe * 0.14,
        shimmer: 0.02
      };
    }
    // Default active speaking / follow-up / ambient
    return {
      tag: m,
      rgb: baseRgb,
      warmRGB: defaultWarm,
      speedMult: m === 'SPEAKING' ? 1.55 : (m === 'FOLLOW_UP' ? 0.65 : 0.55),
      alphaScale: m === 'FOLLOW_UP' ? 0.72 : 1.0,
      shimmer: 0
    };
  }

  function startLoop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    resize();
    lastFrameMs = 0;
    rafId = requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  }

  ApolloStore.subscribe((st, topic) => {
    if (topic === 'mode' || topic === 'tod' || topic === 'deskMode') refreshAccentRGB();
    if (topic === 'mode' || topic === 'deskMode' || topic === 'alarms' || topic === 'layout' || topic === 'singularity' || topic === 'preview') {
      if (shouldRun(st || ApolloStore.get(), getSingConfig())) {
        if (!rafId) startLoop();
      } else {
        stopLoop();
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopLoop();
    } else if (shouldRun(ApolloStore.get(), getSingConfig())) {
      startLoop();
    }
  });

  function resize() {
    const rawDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const dpr = isLowPower ? Math.min(rawDpr, 1) : rawDpr;
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', () => { if (rafId) resize(); });

  const SING_COLORS = {
    brass: '212, 168, 92',
    orange: '218, 89, 40',
    mono: '218, 216, 208',
    white: '246, 244, 238',
    ember: '194, 67, 56'
  };
  function getSingConfig() {
    return (typeof CustomLayoutEngine !== 'undefined')
      ? CustomLayoutEngine.get().singularity
      : { mode: 'core', width: 160, height: 160, anchor: 'top-center', idleMode: 'hidden', density: 'balanced', speed: 1.0, reactivity: 'balanced', colorMode: 'accent' };
  }
  function getAccentRGB(sCfg) {
    const cm = sCfg?.colorMode || 'accent';
    if (cm === 'mono' && document.body.getAttribute('data-theme') === 'daylight-paper') return '36, 35, 33';
    return SING_COLORS[cm] || cachedAccentRGB;
  }

  function drawAccretionHalf(cx, cy, energyR, ryRatio, rgb, warmRGB, half, energy, bandCount, compOp) {
    const isFront = half === 'front';
    const startA = isFront ? 0 : Math.PI;
    const endA = isFront ? Math.PI : Math.PI * 2;
    ctx.save();
    ctx.globalCompositeOperation = compOp;
    for (let b = 0; b < bandCount; b++) {
      const rx = energyR * (1.42 + b * 0.26 + energy * 0.16);
      const ry = energyR * ryRatio * (0.42 + b * 0.08 + energy * 0.05);
      const rot = -0.24 + Math.sin(phase * 0.38 + b) * 0.08;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.beginPath();
      const steps = bandCount === 1 ? 28 : 36;
      for (let s = 0; s <= steps; s++) {
        const a = startA + (s / steps) * (endA - startA);
        const ripple = Math.sin(a * (4 + b) - phase * (2.6 + b * 0.7)) * (2.2 + energy * 11);
        const px = Math.cos(a) * (rx + ripple);
        const py = Math.sin(a) * (ry + ripple * 0.4);
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      const col = b === 0 ? warmRGB : rgb;
      const alpha = (isFront ? 0.44 : 0.26) - b * 0.07 + energy * 0.26;
      ctx.strokeStyle = `rgba(${col}, ${Math.max(0.05, Math.min(0.92, alpha)).toFixed(3)})`;
      ctx.lineWidth = (isFront ? 3.8 : 2.6) - b * 0.75 + energy * 1.8;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function frame(now) {
    const st = ApolloStore.get();
    const sCfg = getSingConfig();
    if (!shouldRun(st, sCfg)) {
      stopLoop();
      return;
    }
    rafId = requestAnimationFrame(frame);
    const isIdleAmbient = st.mode === 'AMBIENT_IDLE' && sCfg.idleMode === 'ambient';
    const minFrameMs = isIdleAmbient ? 66 : (isLowPower ? 32 : 16);
    if (now - lastFrameMs < minFrameMs) return;
    const dt = lastFrameMs ? Math.min((now - lastFrameMs) / 1000, 0.05) : (isLowPower ? 0.033 : 0.016);
    const dtScale = dt * 60;
    lastFrameMs = now;
    const t = now * 0.001;

    if (threadBloom > 0.18 && prevBloom <= 0.18) shockwave = 1;
    prevBloom = threadBloom;
    if (shockwave > 0.005) shockwave *= 0.935; else shockwave = 0;

    const reactMult = sCfg.reactivity === 'subtle' ? 0.45 : (sCfg.reactivity === 'high' ? 1.7 : 1.0);
    let targetAudio = (st.audioLevel || 0) * reactMult;
    if (st.simAudio) {
      targetAudio = (0.38 + 0.32 * Math.sin(t * 5.2) + 0.2 * Math.sin(t * 11.7)) * reactMult;
    }
    targetAudio = Math.min(1.25, targetAudio);
    smoothAudio += (targetAudio - smoothAudio) * 0.18;

    const coreState = resolveCoreState(st, sCfg, t);
    const liveBreath = (coreState.tag === 'CHILL' ? 0.045 : 0.065) * Math.sin(t * (coreState.tag === 'CHILL' ? 1.15 : 2.1))
      + 0.035 * Math.sin(t * 3.7)
      + (coreState.shimmer ? coreState.shimmer * Math.sin(t * 7.5) * 0.28 : 0);
    const energy = Math.max(0.08, (smoothAudio + Math.abs(liveBreath) * 1.2) * (coreState.tag === 'CHILL' ? 0.65 : 1.0));
    const baseSpeed = Math.max(0.4, Math.min(2.0, Number(sCfg.speed) || 1.0));
    const speedMult = baseSpeed * coreState.speedMult;
    phase += 0.018 * speedMult * dtScale;

    ctx.clearRect(0, 0, width, height);

    const isPaper = document.body.getAttribute('data-theme') === 'daylight-paper';
    const compOp = isPaper ? 'source-over' : 'lighter';
    const anchor = sCfg.anchor || 'top-center';
    const hasCard = Boolean(st.activeCard);
    let cx = width * (0.5 + offsetRatioX);
    let cy = height * 0.46;
    if (anchor === 'top-center') {
      cx = width * 0.5;
      if (hasCard) {
        cy = Math.max(72, Math.min(height * 0.132, 106));
      } else {
        const halfH = Math.round((Number(sCfg.height) || 160) * 0.40);
        cy = Math.max(76 + halfH, Math.min(height * 0.22, 170));
      }
    } else if (anchor === 'bottom-center') {
      cx = width * 0.5;
      cy = Math.max(height * 0.55, height - 165);
    } else if (anchor === 'dead-center') {
      cx = width * 0.5;
      if (hasCard) {
        cy = Math.max(72, Math.min(height * 0.132, 106));
      } else {
        cy = height * 0.48;
      }
    }

    const rgb = coreState.rgb;
    const warmRGB = coreState.warmRGB;
    const stateAlphaScale = coreState.alphaScale || 1.0;
    const bloom = Math.max(0.001, Math.min(1, threadBloom));

    if (bloom < 0.97 && !isIdleAmbient) {
      const lineW = width * 0.68 * Math.sin(bloom * Math.PI * 0.5);
      const lineAlpha = (1 - bloom) * 0.95;
      ctx.save();
      ctx.globalCompositeOperation = compOp;
      const lg = ctx.createLinearGradient(cx - lineW * 0.5, cy, cx + lineW * 0.5, cy);
      lg.addColorStop(0, `rgba(${rgb}, 0)`);
      lg.addColorStop(0.35, `rgba(${rgb}, ${(lineAlpha * 0.7).toFixed(3)})`);
      lg.addColorStop(0.5, `rgba(${warmRGB}, ${lineAlpha.toFixed(3)})`);
      lg.addColorStop(0.65, `rgba(${rgb}, ${(lineAlpha * 0.7).toFixed(3)})`);
      lg.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = lg;
      ctx.fillRect(cx - lineW * 0.5, cy - 1.5, lineW, 3);
      ctx.restore();
    }

    const cardShrink = (hasCard && (anchor === 'top-center' || anchor === 'dead-center'))
      ? 0.72
      : (Math.abs(offsetRatioX) > 0.1 ? 0.84 : 1);
    const targetW = Math.max(56, Math.min(320, Number(sCfg.width) || 160));
    const targetH = Math.max(40, Math.min(320, Number(sCfg.height) || 160));
    const ryRatio = Math.max(0.28, Math.min(2.2, targetH / targetW));
    const baseR = (targetW * 0.38) * cardShrink * (0.32 + 0.68 * bloom);
    const energyR = baseR * (1 + liveBreath + smoothAudio * 0.25);

    if (shockwave > 0.01) {
      const swR = energyR * (1.1 + (1 - shockwave) * 2.1);
      ctx.save();
      ctx.globalCompositeOperation = compOp;
      ctx.beginPath();
      ctx.ellipse(cx, cy, swR, swR * ryRatio, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${warmRGB}, ${(shockwave * 0.55).toFixed(3)})`;
      ctx.lineWidth = 2.2 * shockwave + 0.5;
      ctx.stroke();
      ctx.restore();
    }

    const sprite = ensureHaloSprite(rgb, warmRGB);
    const haloRx = energyR * 2.85;
    const haloRy = haloRx * ryRatio;
    ctx.save();
    ctx.globalCompositeOperation = compOp;
    ctx.globalAlpha = Math.max(0.24, Math.min(1.0, (0.55 + energy * 0.45) * stateAlphaScale));
    ctx.drawImage(sprite, cx - haloRx, cy - haloRy, haloRx * 2, haloRy * 2);
    ctx.restore();

    // Minimal Halo mode: lightweight photon ring + soft aura only
    if (sCfg.mode === 'halo') {
      ctx.save();
      ctx.globalCompositeOperation = compOp;
      ctx.beginPath();
      ctx.ellipse(cx, cy, energyR * 1.15, energyR * 1.15 * ryRatio, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${rgb}, ${(0.45 + energy * 0.45).toFixed(3)})`;
      ctx.lineWidth = 2.2 + smoothAudio * 2.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, energyR * 0.72, energyR * 0.72 * ryRatio, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${warmRGB}, ${(0.28 + energy * 0.35).toFixed(3)})`;
      ctx.lineWidth = 1.2 + smoothAudio * 1.2;
      ctx.stroke();
      ctx.restore();
      return;
    }

    const dens = sCfg.density || 'balanced';
    const bandCount = dens === 'minimal' ? 1 : (dens === 'rich' ? 3 : 2);
    const filCount = dens === 'minimal' ? 4 : (dens === 'rich' ? filaments.length : 7);
    const moteCount = dens === 'minimal' ? 18 : (dens === 'rich' ? motes.length : 34);

    drawAccretionHalf(cx, cy, energyR, ryRatio, rgb, warmRGB, 'back', energy, bandCount, compOp);

    ctx.save();
    ctx.globalCompositeOperation = compOp;
    for (let i = 0; i < filCount; i++) {
      const f = filaments[i];
      const dir = st.mode === 'LISTENING' ? -1 : 1;
      const a0 = f.offset + phase * f.speed * dir;
      const rad = energyR * f.radiusMult * (st.mode === 'LISTENING' ? (1 - smoothAudio * 0.14) : (1 + smoothAudio * 0.16));
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(f.offset * 0.5 + Math.sin(phase * 0.4 + i) * 0.25);
      ctx.scale(1, f.tilt * ryRatio);
      ctx.beginPath();
      const steps = 14;
      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const a = a0 + frac * f.arcLen;
        const spiral = rad * (1 + (frac - 0.5) * (st.mode === 'LISTENING' ? -0.18 : 0.14));
        const wob = Math.sin(a * 5 + phase * 3.1) * (1.8 + smoothAudio * 9);
        const px = Math.cos(a) * (spiral + wob);
        const py = Math.sin(a) * (spiral + wob);
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      const alpha = ((st.mode === 'FOLLOW_UP' ? 0.18 : 0.34) + energy * 0.28) * stateAlphaScale;
      ctx.strokeStyle = `rgba(${f.warm ? warmRGB : rgb}, ${Math.min(0.88, alpha).toFixed(3)})`;
      ctx.lineWidth = 1.4 + smoothAudio * 1.2;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    if (st.mode === 'SPEAKING' || st.mode === 'MUSIC_MODE') {
      for (let r = 0; r < 2; r++) {
        const prog = (t * 0.75 + r * 0.5) % 1;
        const rr = energyR * (1.02 + prog * (1.15 + smoothAudio * 0.8));
        const al = (1 - prog) * (0.28 + smoothAudio * 0.42);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rr, rr * ryRatio, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${r === 0 ? warmRGB : rgb}, ${al.toFixed(3)})`;
        ctx.lineWidth = 1.6 * (1 - prog) + 0.4;
        ctx.stroke();
      }
    }

    const pull = st.mode === 'LISTENING' ? (1 - smoothAudio * 0.32) : (st.mode === 'SPEAKING' ? (1 + smoothAudio * 0.24) : 1);
    for (let i = 0; i < moteCount; i++) {
      const m = motes[i];
      m.angle += 0.0085 * m.speed * speedMult * dtScale;
      const md = energyR * m.dist * pull;
      const mx = cx + Math.cos(m.angle) * md;
      const my = cy + Math.sin(m.angle) * md * ryRatio * (0.55 + m.tilt * 0.45);
      const col = m.warm ? warmRGB : rgb;
      const al = (0.25 + energy * 0.55) * stateAlphaScale;
      if (m.prevX !== null && Math.hypot(mx - m.prevX, my - m.prevY) < 28) {
        ctx.strokeStyle = `rgba(${col}, ${(al * 0.55).toFixed(3)})`;
        ctx.lineWidth = m.size * 0.75;
        ctx.beginPath();
        ctx.moveTo(m.prevX, m.prevY);
        ctx.lineTo(mx, my);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(${col}, ${Math.min(0.95, al).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.size, 0, Math.PI * 2);
      ctx.fill();
      m.prevX = mx;
      m.prevY = my;
    }
    ctx.restore();

    // Solid Obsidian Event Horizon Core (zero per-frame gradient allocation)
    const coreRx = energyR * 0.9;
    const coreRy = coreRx * ryRatio;
    ctx.fillStyle = isPaper ? '#181715' : '#040507';
    ctx.beginPath();
    ctx.ellipse(cx, cy, coreRx, coreRy, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.globalCompositeOperation = compOp;
    ctx.beginPath();
    ctx.ellipse(cx, cy, coreRx * 1.01, coreRy * 1.01, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${warmRGB}, ${(0.55 + energy * 0.4).toFixed(3)})`;
    ctx.lineWidth = 1.8 + smoothAudio * 1.4;
    ctx.stroke();
    ctx.restore();

    drawAccretionHalf(cx, cy, energyR, ryRatio, rgb, warmRGB, 'front', energy, bandCount, compOp);
  }

  return {
    start() {
      refreshAccentRGB();
      if (shouldRun(ApolloStore.get(), getSingConfig())) {
        startLoop();
      } else {
        stopLoop();
      }
    },
    stop() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      motes.forEach((m) => { m.prevX = null; m.prevY = null; });
      canvas.width = 1;
      canvas.height = 1;
    },
    setLayoutOffset(ox, bloom) { offsetRatioX = ox; threadBloom = bloom; },
    setProps({ audioLevel, assistantState }) {
      if (typeof audioLevel === 'number') ApolloStore.get().audioLevel = audioLevel;
      if (assistantState) { ApolloStore.setMode(assistantState); UIMotion.syncTargets(); }
    }
  };
})();
window.ApolloPresence = SingularityRenderer;

