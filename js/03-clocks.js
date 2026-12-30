// Apollo v4.0 — 03: 6-Face Always-On Clock Suite & Anti-Burn-In Drift
'use strict';

/* =========================================================================
   MODULE 5: 5-FACE ALWAYS-ON CLOCK SUITE + CONTROLS + ANTI-RETENTION DRIFT
   ========================================================================= */
const FlipClockRenderer = (() => {
  const ids = ['digit-h1', 'digit-h2', 'digit-m1', 'digit-m2', 'digit-s1', 'digit-s2'];
  const prevVals = ['', '', '', '', '', ''];
  const csIds = ['cs-h1', 'cs-h2', 'cs-m1', 'cs-m2', 'cs-s1', 'cs-s2'];
  const csPrevVals = ['', '', '', '', '', ''];
  const SWIPE_FACES = ['fliqlo', 'clocksaver', 'polarclock', 'wordclock', 'digital7'];
  const FACE_LABELS = {
    fliqlo: 'Fliqlo',
    clocksaver: 'ClockSaver',
    polarclock: 'PolarClock 3',
    wordclock: 'Word Clock',
    digital7: 'Digital Clock-7',
    ember: 'Nightstand Ember',
    analog: 'Braun Analog',
    leica: 'Leica Frame',
    editorial: 'Editorial Stack'
  };

  function normalizeStyle(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (s === 'flip') return 'fliqlo';
    if (s === 'standby' || s === 'minimal') return 'clocksaver';
    if (s === 'solar') return 'polarclock';
    if (s === 'nightstand') return 'ember';
    if (['fliqlo', 'clocksaver', 'polarclock', 'wordclock', 'digital7', 'ember', 'analog', 'leica', 'editorial'].includes(s)) return s;
    return 'fliqlo';
  }

  let precisionMode = lsGet('apollo_clock_precision') || 'hm'; // 'hm' | 'hms' | 'hmsms'
  let clockStyle = normalizeStyle(lsGet(LS.CLOCK_STYLE) || 'fliqlo');
  let clockSizePreset = lsGet(LS.CLOCK_SIZE) || 'balanced'; // 'compact' | 'balanced' | 'large'
  let clockFormat = lsGet(LS.CLOCK_FORMAT) === '24h' ? '24h' : '12h';
  let clockDimmer = lsGet(LS.CLOCK_DIMMER) || '100'; // '100' | '75' | '45' | '20' | 'auto'
  let clockFlaps = lsGet(LS.CLOCK_FLAPS) === 'off' ? 'off' : 'on';
  let polarColor = lsGet(LS.POLAR_COLOR) === 'spectrum' ? 'spectrum' : 'harmony';
  let digital7Color = lsGet(LS.DIGITAL7_COLOR) || 'theme'; // 'theme' | 'emerald' | 'amber' | 'red'
  let d7HideSec = precisionMode === 'hm';
  let msRafId = null;
  let lastDateStr = '';
  let lastAmPm = '';
  let facePillTimer = null;
  const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  const SHORT_DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  const WC_ROWS = [
    'ITLISASAMPM',
    'ACQUARTERDC',
    'TWENTYFIVEX',
    'HALFSTENFTO',
    'PASTERUNINE',
    'ONESIXTHREE',
    'FOURFIVETWO',
    'EIGHTELEVEN',
    'SEVENTWELVE',
    'TENSEOCLOCK'
  ];
  let wcCells = [];
  let lastWcKey = '';

  const SEG_PATHS = {
    a: '10,4 44,4 38,12 16,12',
    b: '45,6 49,10 49,44 45,47 41,43 41,13',
    c: '45,49 49,52 49,86 45,90 41,83 41,53',
    d: '10,92 44,92 38,84 16,84',
    e: '9,49 13,53 13,83 9,90 5,86 5,52',
    f: '9,6 13,13 13,43 9,47 5,44 5,10',
    g: '11,48 15,44 39,44 43,48 39,52 15,52'
  };
  const SEG_MAP = {
    '0': ['a', 'b', 'c', 'd', 'e', 'f'],
    '1': ['b', 'c'],
    '2': ['a', 'b', 'd', 'e', 'g'],
    '3': ['a', 'b', 'c', 'd', 'g'],
    '4': ['b', 'c', 'f', 'g'],
    '5': ['a', 'c', 'd', 'f', 'g'],
    '6': ['a', 'c', 'd', 'e', 'f', 'g'],
    '7': ['a', 'b', 'c'],
    '8': ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    '9': ['a', 'b', 'c', 'd', 'f', 'g']
  };
  const d7Prev = {};

  function showFacePill(text) {
    const pill = $('clock-face-pill');
    if (!pill) return;
    pill.textContent = String(text || '').toUpperCase();
    pill.classList.add('show');
    clearTimeout(facePillTimer);
    facePillTimer = setTimeout(() => pill.classList.remove('show'), 1500);
  }

  function initWordClockDOM() {
    const grid = $('wc-grid');
    if (!grid || wcCells.length) return;
    let html = '';
    for (let r = 0; r < WC_ROWS.length; r++) {
      for (let c = 0; c < WC_ROWS[r].length; c++) {
        html += `<span class="wc-letter" data-wc-r="${r}" data-wc-c="${c}">${WC_ROWS[r][c]}</span>`;
      }
    }
    grid.innerHTML = html;
    wcCells = Array.from(grid.querySelectorAll('.wc-letter'));
  }

  function init7SegDOM() {
    const segKeys = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const ghostMarkup = segKeys.map((k) => `<polygon class="d7-ghost" points="${SEG_PATHS[k]}"/>`).join('');
    const activeMarkup = segKeys.map((k) => `<polygon class="d7-seg" data-seg="${k}" points="${SEG_PATHS[k]}"/>`).join('');
    ['d7-h1', 'd7-h2', 'd7-m1', 'd7-m2', 'd7-s1', 'd7-s2'].forEach((id) => {
      const svg = $(id);
      if (!svg) return;
      svg.innerHTML = `<g>${ghostMarkup}</g><g>${activeMarkup}</g>`;
    });
  }

  function set7SegDigit(id, ch) {
    if (d7Prev[id] === ch) return;
    d7Prev[id] = ch;
    const svg = $(id);
    if (!svg) return;
    const onSet = new Set(SEG_MAP[ch] || []);
    svg.querySelectorAll('.d7-seg').forEach((poly) => {
      poly.classList.toggle('on', onSet.has(poly.getAttribute('data-seg')));
    });
  }

  function buildCardDOM(id) {
    const el = $(id);
    if (!el) return;
    const badge = el.querySelector('.ampm-badge');
    el.innerHTML = `
      <div class="flip-half flip-upper-static"><span>0</span></div>
      <div class="flip-half flip-lower-static"><span>0</span></div>
      <div class="flip-half flip-leaf-upper"><span>0</span><div class="flip-shade"></div></div>
      <div class="flip-half flip-leaf-lower"><span>0</span><div class="flip-shade"></div></div>
      <div class="flip-slit"></div>
      <div class="clock-sun-sheen" aria-hidden="true"></div>
    `;
    if (badge) el.appendChild(badge);
  }

  function setDigit(idx, nextChar, animate) {
    if (prevVals[idx] === nextChar) return;
    const card = $(ids[idx]);
    if (!card) return;
    const oldChar = prevVals[idx] || nextChar;
    prevVals[idx] = nextChar;

    const upStatic = card.querySelector('.flip-upper-static span');
    const loStatic = card.querySelector('.flip-lower-static span');
    const leafUp = card.querySelector('.flip-leaf-upper span');
    const leafLo = card.querySelector('.flip-leaf-lower span');

    if (!animate) {
      upStatic.textContent = nextChar;
      loStatic.textContent = nextChar;
      leafUp.textContent = nextChar;
      leafLo.textContent = nextChar;
      return;
    }

    upStatic.textContent = nextChar;
    loStatic.textContent = oldChar;
    leafUp.textContent = oldChar;
    leafLo.textContent = nextChar;

    card.classList.remove('is-flipping');
    void card.offsetWidth;
    card.classList.add('is-flipping');

    clearTimeout(card._flipDone);
    card._flipDone = setTimeout(() => {
      loStatic.textContent = nextChar;
      leafUp.textContent = nextChar;
      card.classList.remove('is-flipping');
    }, 590);
  }

  function setClockSaverDigit(idx, nextChar, animate) {
    if (csPrevVals[idx] === nextChar) return;
    const slot = $(csIds[idx]);
    if (!slot) return;
    const oldChar = csPrevVals[idx] || nextChar;
    csPrevVals[idx] = nextChar;
    const curSpan = slot.querySelector('.cs-digit-char');
    if (!curSpan) return;
    if (!animate) {
      curSpan.textContent = nextChar;
      curSpan.classList.remove('rolling-in');
      return;
    }
    const staleOld = slot.querySelector('.cs-digit-old');
    if (staleOld) staleOld.remove();
    const oldGhost = document.createElement('span');
    oldGhost.className = 'cs-digit-old';
    oldGhost.textContent = oldChar;
    slot.appendChild(oldGhost);
    curSpan.textContent = nextChar;
    curSpan.classList.remove('rolling-in');
    void curSpan.offsetWidth;
    curSpan.classList.add('rolling-in');
    setTimeout(() => { if (oldGhost.parentNode) oldGhost.remove(); }, 360);
  }

  let lastCsSig = '';
  function updateClockSaverSig() {
    const sigEl = $('clocksaver-sig');
    if (!sigEl) return;
    let nextSig = 'CALM DESK STANDBY';
    if (typeof PrivacyEngine === 'undefined' || !PrivacyEngine.isEnabled()) {
      const now = Date.now();
      let matched = false;
      if (typeof CalendarFeedService !== 'undefined') {
        const nextEv = CalendarFeedService.getUpcoming(4).find((e) => (e.endTs || e.startTs) >= now);
        if (nextEv) {
          const dt = new Date(nextEv.startTs);
          const tStr = nextEv.allDay ? 'TODAY' : dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: clockFormat === '12h' });
          nextSig = `NEXT · ${tStr} · ${nextEv.title.slice(0, 34).toUpperCase()}`;
          matched = true;
        }
      }
      if (!matched) {
        const st = ApolloStore.get();
        const openTask = (st.tasks || []).find((t) => !t.done && t.text);
        if (openTask) nextSig = `FOCUS · ${openTask.text.slice(0, 38).toUpperCase()}`;
      }
    }
    if (nextSig !== lastCsSig) {
      lastCsSig = nextSig;
      sigEl.textContent = nextSig;
    }
  }

  const POLAR_RINGS = [
    { id: 'polar-sec', r: 168, circ: +(2 * Math.PI * 168).toFixed(1), grad: 'url(#polar-g-sec)' },
    { id: 'polar-min', r: 144, circ: +(2 * Math.PI * 144).toFixed(1), grad: 'url(#polar-g-min)' },
    { id: 'polar-hr',  r: 120, circ: +(2 * Math.PI * 120).toFixed(1), grad: 'url(#polar-g-hr)' },
    { id: 'polar-dow', r: 96,  circ: +(2 * Math.PI * 96).toFixed(1),  grad: 'url(#polar-g-dow)' },
    { id: 'polar-dom', r: 72,  circ: +(2 * Math.PI * 72).toFixed(1),  grad: 'url(#polar-g-dom)' },
    { id: 'polar-mon', r: 48,  circ: +(2 * Math.PI * 48).toFixed(1),  grad: 'url(#polar-g-mon)' }
  ];
  let polarDashInit = false;
  function updatePolarClock(now, dispH, mm, ss, ampm) {
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const s = now.getSeconds() / 60;
    const m = (now.getMinutes() + s) / 60;
    const h = (now.getHours() + m) / 24;
    const dow = (((now.getDay() + 6) % 7) + h) / 7;
    const dom = (now.getDate() - 1 + h) / daysInMonth;
    const mon = (now.getMonth() + dom) / 12;
    const fracs = [
      Math.max(0.015, s), Math.max(0.015, m), Math.max(0.015, h),
      Math.max(0.02, dow), Math.max(0.02, dom), Math.max(0.02, mon)
    ];
    for (let i = 0; i < POLAR_RINGS.length; i++) {
      const ring = POLAR_RINGS[i];
      const el = $(ring.id);
      if (!el) continue;
      if (!polarDashInit) el.setAttribute('stroke-dasharray', String(ring.circ));
      el.setAttribute('stroke-dashoffset', (ring.circ * (1 - fracs[i])).toFixed(1));
      if (polarColor === 'spectrum') {
        const hue = Math.round((fracs[i] * 360 + i * 28) % 360);
        el.setAttribute('stroke', `hsl(${hue}, 78%, 62%)`);
      } else if (el.getAttribute('stroke') !== ring.grad) {
        el.setAttribute('stroke', ring.grad);
      }
    }
    polarDashInit = true;
    const tEl = $('polar-time-val');
    const sEl = $('polar-sec-val');
    const apEl = $('polar-ampm');
    const dEl = $('polar-date-val');
    if (tEl) tEl.textContent = `${dispH}:${mm}`;
    if (sEl) sEl.textContent = `:${ss}`;
    if (apEl) apEl.textContent = ampm;
    if (dEl) dEl.textContent = `${SHORT_DAYS[now.getDay()]} ${now.getDate()} ${SHORT_MONTHS[now.getMonth()]}`;
  }

  function updateWordClock(now, dispH, mm, ampm) {
    initWordClockDOM();
    const mins = now.getMinutes();
    const dots = mins % 5;
    const bucket = Math.floor(mins / 5) * 5;
    let hr12 = now.getHours() % 12;
    if (bucket >= 35) hr12 = (hr12 + 1) % 12;
    if (hr12 === 0) hr12 = 12;

    const key = `${bucket}:${hr12}:${dots}:${clockFormat === '12h' ? ampm : '24'}`;
    if (key !== lastWcKey) {
      lastWcKey = key;
      const ranges = [[0, 0, 1], [0, 3, 4]]; // IT IS
      if (clockFormat === '12h') {
        ranges.push(ampm === 'AM' ? [0, 7, 8] : [0, 9, 10]);
      }
      if (bucket === 5 || bucket === 55) ranges.push([2, 6, 9]);         // FIVE
      else if (bucket === 10 || bucket === 50) ranges.push([3, 5, 7]);   // TEN
      else if (bucket === 15 || bucket === 45) ranges.push([1, 2, 8]);   // QUARTER
      else if (bucket === 20 || bucket === 40) ranges.push([2, 0, 5]);   // TWENTY
      else if (bucket === 25 || bucket === 35) { ranges.push([2, 0, 5]); ranges.push([2, 6, 9]); } // TWENTY FIVE
      else if (bucket === 30) ranges.push([3, 0, 3]);                    // HALF

      if (bucket === 0) ranges.push([9, 5, 10]);       // OCLOCK
      else if (bucket <= 30) ranges.push([4, 0, 3]);   // PAST
      else ranges.push([3, 9, 10]);                    // TO

      const hrMap = {
        1: [5, 0, 2], 2: [6, 8, 10], 3: [5, 6, 10], 4: [6, 0, 3],
        5: [6, 4, 7], 6: [5, 3, 5], 7: [8, 0, 4], 8: [7, 0, 4],
        9: [4, 7, 10], 10: [9, 0, 2], 11: [7, 5, 10], 12: [8, 5, 10]
      };
      if (hrMap[hr12]) ranges.push(hrMap[hr12]);

      const litSet = new Set();
      for (const [r, c0, c1] of ranges) {
        for (let c = c0; c <= c1; c++) litSet.add(`${r}:${c}`);
      }
      for (let i = 0; i < wcCells.length; i++) {
        const cell = wcCells[i];
        const k = `${cell.dataset.wcR}:${cell.dataset.wcC}`;
        cell.classList.toggle('lit', litSet.has(k));
      }
      for (let d = 1; d <= 4; d++) {
        const dotEl = $(`wc-dot-${d}`);
        if (dotEl) dotEl.classList.toggle('lit', d <= dots);
      }
    }
    const cap = $('wc-sub-caption');
    if (cap) {
      const apTxt = clockFormat === '12h' ? ` ${ampm}` : '';
      cap.textContent = `${dispH}:${mm}${apTxt} · ${SHORT_DAYS[now.getDay()]} ${now.getDate()} ${SHORT_MONTHS[now.getMonth()]}`;
    }
  }

  let lastD7DateKey = '';
  function updateDigital7(now, hh, mm, ss, ampm) {
    if (!$('d7-h1')?.querySelector('.d7-seg')) init7SegDOM();
    set7SegDigit('d7-h1', hh[0]);
    set7SegDigit('d7-h2', hh[1]);
    set7SegDigit('d7-m1', mm[0]);
    set7SegDigit('d7-m2', mm[1]);
    const showSec = precisionMode !== 'hm' || !d7HideSec;
    const secRow = $('d7-sec-row');
    if (secRow) secRow.classList.toggle('hidden-sec', !showSec);
    if (showSec) {
      set7SegDigit('d7-s1', ss[0]);
      set7SegDigit('d7-s2', ss[1]);
    }
    const apEl = $('d7-ampm');
    if (apEl && apEl.textContent !== ampm) apEl.textContent = ampm;
    const dtEl = $('d7-date-strip');
    const d7Key = `${now.getDay()}-${now.getDate()}-${now.getMonth()}-${now.getFullYear()}`;
    if (dtEl && d7Key !== lastD7DateKey) {
      lastD7DateKey = d7Key;
      dtEl.innerHTML = `<span>${DAYS[now.getDay()]}</span><span>${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}</span>`;
    }
  }

  function resolveEffectiveDimOpacity(now = new Date()) {
    const cClock = (typeof CustomLayoutEngine !== 'undefined') ? CustomLayoutEngine.get().clock : null;
    if (clockDimmer === 'auto' || cClock?.dimAuto) {
      const hr = now.getHours();
      return (hr >= 22 || hr < 7) ? 0.45 : 1;
    }
    if (cClock && typeof cClock.dimOpacity === 'number') {
      return Math.max(0.20, Math.min(1, cClock.dimOpacity));
    }
    const n = Number(clockDimmer);
    if (!Number.isFinite(n)) return 1;
    return Math.max(0.20, Math.min(1, n / 100));
  }

  let lastAppliedDim = '';
  function applyDimmer(now = new Date()) {
    const opStr = String(resolveEffectiveDimOpacity(now));
    if (opStr === lastAppliedDim) return;
    lastAppliedDim = opStr;
    document.documentElement.style.setProperty('--clock-dim-opacity', opStr);
  }

  let lastMinuteBucket = -1;
  let lastDateKey = '';
  function update(animate = true) {
    const now = new Date();
    const rawH = now.getHours();
    const ampm = rawH >= 12 ? 'PM' : 'AM';
    let dispHNum = rawH;
    if (clockFormat === '12h') {
      dispHNum = rawH % 12;
      if (dispHNum === 0) dispHNum = 12;
    }
    const hh = String(dispHNum).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');

    setDigit(0, hh[0], animate);
    setDigit(1, hh[1], animate);
    setDigit(2, mm[0], animate);
    setDigit(3, mm[1], animate);
    if (precisionMode !== 'hm') {
      setDigit(4, ss[0], animate);
      setDigit(5, ss[1], animate);
    }

    if (ampm !== lastAmPm) {
      lastAmPm = ampm;
      const ampmEl = $('ampm-badge');
      if (ampmEl) ampmEl.textContent = ampm;
    }
    const miniClk = $('active-mini-clock');
    if (miniClk) miniClk.textContent = clockFormat === '24h' ? `${hh}:${mm}` : `${dispHNum}:${mm} ${ampm}`;

    const dateStr = `${DAYS[now.getDay()]}<span class="date-sep">·</span>${MONTHS[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}`;
    if (dateStr !== lastDateStr) {
      lastDateStr = dateStr;
      const dateStripEl = $('clock-date-strip');
    if (dateStripEl) dateStripEl.innerHTML = dateStr;
    }

    if (clockStyle === 'clocksaver') {
      setClockSaverDigit(0, hh[0], animate);
      setClockSaverDigit(1, hh[1], animate);
      setClockSaverDigit(2, mm[0], animate);
      setClockSaverDigit(3, mm[1], animate);
      if (precisionMode !== 'hm') {
        setClockSaverDigit(4, ss[0], animate);
        setClockSaverDigit(5, ss[1], animate);
      }
      const csAp = $('cs-ampm');
      if (csAp && csAp.textContent !== ampm) csAp.textContent = ampm;
      updateClockSaverSig();
    } else if (clockStyle === 'polarclock') {
      updatePolarClock(now, hh, mm, ss, ampm);
    } else if (clockStyle === 'wordclock') {
      updateWordClock(now, hh, mm, ampm);
    } else if (clockStyle === 'digital7') {
      updateDigital7(now, hh, mm, ss, ampm);
    } else if (clockStyle === 'analog') {
      const arc = $('solar-chrono-arc');
      const secs = now.getSeconds() + (now.getMilliseconds() / 1000);
      if (arc) {
        arc.setAttribute('stroke-dashoffset', (640.88 * (1 - secs / 60)).toFixed(2));
      }
      const hDeg = ((now.getHours() % 12) + now.getMinutes() / 60) * 30;
      const mDeg = (now.getMinutes() + now.getSeconds() / 60) * 6;
      const sDeg = now.getSeconds() * 6;
      if ($('braun-hour-hand')) $('braun-hour-hand').setAttribute('transform', `rotate(${hDeg.toFixed(1)} 110 110)`);
      if ($('braun-min-hand')) $('braun-min-hand').setAttribute('transform', `rotate(${mDeg.toFixed(1)} 110 110)`);
      if ($('braun-sec-hand')) $('braun-sec-hand').setAttribute('transform', `rotate(${sDeg.toFixed(1)} 110 110)`);
    }

    applyDimmer(now);
    TimeThemeEngine.apply();
    SolarHorizonSVG.render();
    const curDateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (curDateKey !== lastDateKey) {
      const isRollover = lastDateKey !== '';
      lastDateKey = curDateKey;
      if (isRollover) {
        if (typeof AlarmEngine !== 'undefined' && AlarmEngine.onDayRollover) {
          AlarmEngine.onDayRollover(now);
        }
        if (typeof renderWhisperRail === 'function') {
          renderWhisperRail();
        }
      }
    }
    const curMinBucket = Math.floor(now.getTime() / 60000);
    if (curMinBucket !== lastMinuteBucket) {
      lastMinuteBucket = curMinBucket;
      if (typeof renderWhisperRail === 'function' && typeof CustomLayoutEngine !== 'undefined' && CustomLayoutEngine.get().widgets.alarm.showCountdown) {
        renderWhisperRail();
      }
    }
    if (typeof checkReminders === 'function') checkReminders(now);
  }

  function fitStandbyClock() {
    const W = window.innerWidth || document.documentElement.clientWidth || 1280;
    const H = window.innerHeight || document.documentElement.clientHeight || 800;
    const cClock = (typeof CustomLayoutEngine !== 'undefined') ? CustomLayoutEngine.get().clock : null;
    const isPrecise = precisionMode !== 'hm';
    const padX = Math.max(24, Math.round(W * 0.028));
    const usableW = W - padX * 2;

    const baseH = cClock ? Math.max(150, Math.min(440, Number(cClock.height) || 290)) : 290;
    const baseW = cClock ? Math.max(160, Math.min(460, Number(cClock.width) || 300)) : 300;
    const maxFitW = isPrecise ? Math.floor(usableW * 0.34) : Math.floor((usableW - 48) * 0.46);
    const fitRatio = baseW > maxFitW ? (maxFitW / baseW) : 1;

    const cardH = Math.round(baseH * fitRatio);
    const tileW = Math.round(baseW * fitRatio);
    const cardW = Math.round(tileW * 0.42);
    const fontScalePct = cClock ? Math.max(60, Math.min(100, Number(cClock.fontScale) || 78)) : 78;
    const fontSize = Math.round(cardH * (fontScalePct / 100));
    const colonDot = cClock ? Math.max(10, Math.min(32, Number(cClock.colonDot) || 19)) : Math.max(13, Math.round(fontSize * 0.082));
    const colonSep = Math.max(24, Math.round(cardH * 0.19));
    const colonGap = cClock ? Math.max(0, Math.min(48, Number(cClock.colonGap) ?? 18)) : Math.max(14, Math.round(cardH * 0.075));

    const isFliqloLike = clockStyle === 'fliqlo' || clockStyle === 'ember';
    const subH = Math.round(cardH * (isFliqloLike ? 0.42 : 0.54));
    const subTileW = Math.round(tileW * 0.43);
    const subW = Math.round(subTileW * 0.46);
    const subFont = Math.round(subH * 0.78);
    const msW = Math.round(subW * 1.56);
    const msFont = Math.round(subH * 0.58);

    const r = document.documentElement.style;
    r.setProperty('--clock-tile-w', tileW + 'px');
    r.setProperty('--clock-sub-tile-w', subTileW + 'px');
    r.setProperty('--clock-card-w', cardW + 'px');
    r.setProperty('--clock-card-h', cardH + 'px');
    r.setProperty('--clock-font-size', fontSize + 'px');
    r.setProperty('--clock-pair-gap', '4px');
    r.setProperty('--clock-colon-gap', colonGap + 'px');
    r.setProperty('--clock-colon-dot', colonDot + 'px');
    r.setProperty('--clock-colon-sep', colonSep + 'px');
    r.setProperty('--clock-sub-w', subW + 'px');
    r.setProperty('--clock-sub-h', subH + 'px');
    r.setProperty('--clock-sub-font', subFont + 'px');

    const scaleW = tileW / 300;
    const scaleH = cardH / 290;
    const csH = Math.round(cardH * 0.76);
    const csFont = Math.round(csH * (fontScalePct / 78) * 0.96);
    r.setProperty('--cs-digit-h', csH + 'px');
    r.setProperty('--cs-digit-w', Math.round(csH * 0.58 * (scaleW / Math.max(0.5, scaleH))) + 'px');
    r.setProperty('--cs-font-size', csFont + 'px');
    r.setProperty('--cs-sec-h', Math.round(csH * 0.45) + 'px');
    r.setProperty('--cs-sec-w', Math.round(csH * 0.26) + 'px');
    r.setProperty('--cs-sec-font', Math.round(csFont * 0.43) + 'px');

    const polarSize = Math.max(190, Math.min(Math.round(360 * ((scaleW + scaleH) * 0.5)), 460));
    r.setProperty('--polar-size', polarSize + 'px');
    r.setProperty('--polar-time-font', Math.round(polarSize * 0.22) + 'px');

    const wordH = Math.max(200, Math.min(Math.round(360 * scaleH), 440));
    const wordW = Math.max(240, Math.min(Math.round(440 * scaleW), 580));
    r.setProperty('--word-w', wordW + 'px');
    r.setProperty('--word-h', wordH + 'px');
    r.setProperty('--word-font', Math.max(13, Math.round(wordH * 0.056 * (fontScalePct / 78))) + 'px');

    const d7H = Math.max(90, Math.min(Math.round(cardH * 0.56), 240));
    const d7W = Math.round(d7H * (54 / 96) * (scaleW / Math.max(0.5, scaleH)));
    const d7SecH = Math.round(d7H * 0.48);
    const d7SecW = Math.round(d7SecH * (54 / 96));
    r.setProperty('--d7-digit-h', d7H + 'px');
    r.setProperty('--d7-digit-w', d7W + 'px');
    r.setProperty('--d7-sec-h', d7SecH + 'px');
    r.setProperty('--d7-sec-w', d7SecW + 'px');

    const subGap = Math.max(8, Math.round(colonGap * 0.85));
    const subPairGap = 4;
    const msWrapW = msW + 25;
    const hmsW = isFliqloLike ? (subGap + subTileW) : (subGap + 8 + subW * 2 + subPairGap);
    const precW = precisionMode === 'hmsms' ? (hmsW + msWrapW + 12) : (hmsW + 8);
    const rail = $('whisper-rail');
    const whisperEmpty = !rail || rail.classList.contains('empty');
    const topBound = 114;
    const botBound = whisperEmpty ? (H - 46) : (H - 102);
    const effectiveH = clockStyle === 'polarclock' ? polarSize : (clockStyle === 'wordclock' ? wordH : cardH);
    const centerY = Math.max(topBound + Math.round(effectiveH / 2), Math.round((topBound + botBound) / 2));

    r.setProperty('--clock-sub-gap', subGap + 'px');
    r.setProperty('--clock-sub-pair-gap', subPairGap + 'px');
    r.setProperty('--clock-ms-w', msW + 'px');
    r.setProperty('--clock-ms-font', msFont + 'px');
    r.setProperty('--clock-prec-w', precW + 'px');
    r.setProperty('--clock-ms-wrap-w', msWrapW + 'px');
    r.setProperty('--clock-center-y', centerY + 'px');
    applyDimmer();
  }

  function startMsLoop() {
    if (msRafId) cancelAnimationFrame(msRafId);
    if (precisionMode !== 'hmsms') return;
    const msEl = $('digit-ms-val');
    let lastMsDraw = 0;
    const tick = (now) => {
      if (precisionMode !== 'hmsms') { msRafId = null; return; }
      if (msEl && !document.hidden && ApolloStore.get().mode === 'AMBIENT_IDLE' && now - lastMsDraw >= 33) {
        lastMsDraw = now;
        const cs = Math.floor(new Date().getMilliseconds() / 10);
        msEl.textContent = String(cs).padStart(2, '0');
      }
      msRafId = requestAnimationFrame(tick);
    };
    msRafId = requestAnimationFrame(tick);
  }

  function setPrecision(mode) {
    if (!['hm', 'hms', 'hmsms'].includes(mode)) mode = 'hm';
    precisionMode = mode;
    d7HideSec = mode === 'hm';
    try { localStorage.setItem('apollo_clock_precision', mode); } catch (_) {}
    document.body.setAttribute('data-clock-precision', mode);
    if (typeof CustomLayoutEngine !== 'undefined') {
      const cur = CustomLayoutEngine.get();
      if (cur.clock.showSeconds !== (mode !== 'hm')) {
        cur.clock.showSeconds = (mode !== 'hm');
        CustomLayoutEngine.apply(cur, { immediate: true });
      }
    }
    fitStandbyClock();
    update(false);
    startMsLoop();
    const btn = $('btn-clock-precision');
    if (btn) btn.textContent = mode === 'hmsms' ? 'Clock: +Sec & ms' : (mode === 'hms' ? 'Clock: +Seconds' : 'Clock: HH:MM');
  }

  function toggleSecondsQuick() {
    if (clockStyle === 'digital7') {
      const currentlyShowing = precisionMode !== 'hm' || !d7HideSec;
      if (currentlyShowing) {
        d7HideSec = true;
        if (precisionMode !== 'hm') setPrecision('hm');
        else update(false);
        showFacePill('Seconds: Off');
      } else {
        d7HideSec = false;
        setPrecision('hms');
        showFacePill('Seconds: On');
      }
      return precisionMode !== 'hm' || !d7HideSec;
    }
    const next = precisionMode === 'hm' ? 'hms' : 'hm';
    setPrecision(next);
    showFacePill(next === 'hm' ? 'Seconds: Off' : 'Seconds: On');
    return next !== 'hm';
  }

  function setClockStyle(style, showPill = false) {
    clockStyle = normalizeStyle(style);
    try { localStorage.setItem(LS.CLOCK_STYLE, clockStyle); } catch (_) {}
    document.body.setAttribute('data-clock-style', clockStyle);
    if (typeof CustomLayoutEngine !== 'undefined') {
      const cur = CustomLayoutEngine.get();
      if (cur.clock.style !== clockStyle) { cur.clock.style = clockStyle; CustomLayoutEngine.apply(cur); }
    }
    fitStandbyClock();
    update(false);
    if (typeof LivingSkyRenderer !== 'undefined' && LivingSkyRenderer.renderOnce) LivingSkyRenderer.renderOnce();
    if (showPill) showFacePill(FACE_LABELS[clockStyle] || clockStyle);
    return clockStyle;
  }

  function cycleClockFace(dir = 1) {
    const curIdx = SWIPE_FACES.indexOf(clockStyle);
    const nextIdx = curIdx === -1 ? 0 : (curIdx + (dir >= 0 ? 1 : -1) + SWIPE_FACES.length) % SWIPE_FACES.length;
    return setClockStyle(SWIPE_FACES[nextIdx], true);
  }

  function setClockSize(preset) {
    clockSizePreset = ['compact', 'balanced', 'large'].includes(preset) ? preset : 'balanced';
    try { localStorage.setItem(LS.CLOCK_SIZE, clockSizePreset); } catch (_) {}
    document.body.setAttribute('data-clock-size', clockSizePreset);
    if (typeof CustomLayoutEngine !== 'undefined') {
      const dims = clockSizePreset === 'compact' ? [246, 238] : (clockSizePreset === 'large' ? [345, 334] : [300, 290]);
      const cur = CustomLayoutEngine.get();
      cur.clock.width = dims[0]; cur.clock.height = dims[1];
      CustomLayoutEngine.apply(cur);
    }
    fitStandbyClock();
    return clockSizePreset;
  }

  function setClockFormat(fmt) {
    clockFormat = fmt === '24h' ? '24h' : '12h';
    try { localStorage.setItem(LS.CLOCK_FORMAT, clockFormat); } catch (_) {}
    document.body.setAttribute('data-clock-format', clockFormat);
    if (typeof CustomLayoutEngine !== 'undefined') {
      const cur = CustomLayoutEngine.get();
      if (cur.clock.format24 !== (clockFormat === '24h')) { cur.clock.format24 = (clockFormat === '24h'); CustomLayoutEngine.apply(cur); }
    }
    lastWcKey = '';
    update(false);
    if (typeof BedsideSleepEngine !== 'undefined' && BedsideSleepEngine.tick) BedsideSleepEngine.tick(new Date());
    return clockFormat;
  }

  function setClockDimmer(val) {
    const s = String(val || '100').toLowerCase();
    clockDimmer = ['100', '75', '45', '20', 'auto'].includes(s) ? s : '100';
    try { localStorage.setItem(LS.CLOCK_DIMMER, clockDimmer); } catch (_) {}
    if (typeof CustomLayoutEngine !== 'undefined') {
      const cur = CustomLayoutEngine.get();
      if (clockDimmer === 'auto') cur.clock.dimAuto = true;
      else { cur.clock.dimAuto = false; cur.clock.dimOpacity = Math.max(0.2, Math.min(1, Number(clockDimmer) / 100)); }
      CustomLayoutEngine.apply(cur);
    }
    applyDimmer();
    return clockDimmer;
  }

  function setClockFlaps(mode) {
    clockFlaps = mode === 'off' ? 'off' : 'on';
    try { localStorage.setItem(LS.CLOCK_FLAPS, clockFlaps); } catch (_) {}
    document.body.setAttribute('data-flaps', clockFlaps);
    if (typeof CustomLayoutEngine !== 'undefined') {
      const cur = CustomLayoutEngine.get();
      if (cur.clock.showFlaps !== (clockFlaps !== 'off')) { cur.clock.showFlaps = (clockFlaps !== 'off'); CustomLayoutEngine.apply(cur, { immediate: true }); }
    }
    return clockFlaps;
  }

  function syncFromCustomConfig(c, styleChanged) {
    if (!c || !c.clock) return;
    const nextStyle = normalizeStyle(c.clock.style);
    const changedStyle = nextStyle !== clockStyle;
    clockStyle = nextStyle;
    clockFormat = c.clock.format24 ? '24h' : '12h';
    clockFlaps = c.clock.showFlaps ? 'on' : 'off';
    try {
      localStorage.setItem(LS.CLOCK_FLAPS, clockFlaps);
      localStorage.setItem(LS.CLOCK_FORMAT, clockFormat);
    } catch (_) {}
    document.body.setAttribute('data-flaps', clockFlaps);
    clockDimmer = c.clock.dimAuto ? 'auto' : String(Math.round((c.clock.dimOpacity ?? 1) * 100));
    const wantSec = Boolean(c.clock.showSeconds);
    if (wantSec && precisionMode === 'hm') {
      precisionMode = 'hms'; d7HideSec = false;
      try { localStorage.setItem('apollo_clock_precision', 'hms'); } catch (_) {}
      document.body.setAttribute('data-clock-precision', 'hms');
      startMsLoop();
    } else if (!wantSec && precisionMode !== 'hm') {
      precisionMode = 'hm'; d7HideSec = true;
      try { localStorage.setItem('apollo_clock_precision', 'hm'); } catch (_) {}
      document.body.setAttribute('data-clock-precision', 'hm');
      startMsLoop();
    }
    fitStandbyClock();
    update(false);
    if ((changedStyle || styleChanged) && typeof LivingSkyRenderer !== 'undefined' && LivingSkyRenderer.renderOnce) {
      LivingSkyRenderer.renderOnce();
    }
  }

  function setPolarColor(mode) {
    polarColor = mode === 'spectrum' ? 'spectrum' : 'harmony';
    try { localStorage.setItem(LS.POLAR_COLOR, polarColor); } catch (_) {}
    document.body.setAttribute('data-polar-color', polarColor);
    update(false);
    return polarColor;
  }

  function setDigital7Color(mode) {
    digital7Color = ['theme', 'emerald', 'amber', 'red'].includes(mode) ? mode : 'theme';
    try { localStorage.setItem(LS.DIGITAL7_COLOR, digital7Color); } catch (_) {}
    document.body.setAttribute('data-d7-color', digital7Color);
    return digital7Color;
  }

  function init() {
    if (typeof CustomLayoutEngine !== 'undefined') {
      const c = CustomLayoutEngine.load();
      CustomLayoutEngine.apply(c, { skipSave: true });
      clockStyle = normalizeStyle(c.clock.style);
      clockFormat = c.clock.format24 ? '24h' : '12h';
      clockFlaps = c.clock.showFlaps ? 'on' : 'off';
      clockDimmer = c.clock.dimAuto ? 'auto' : String(Math.round((c.clock.dimOpacity ?? 1) * 100));
      if (c.clock.showSeconds && precisionMode === 'hm') precisionMode = 'hms';
    }
    document.body.setAttribute('data-clock-precision', precisionMode);
    document.body.setAttribute('data-clock-style', clockStyle);
    document.body.setAttribute('data-clock-size', clockSizePreset);
    document.body.setAttribute('data-clock-format', clockFormat);
    document.body.setAttribute('data-flaps', clockFlaps);
    document.body.setAttribute('data-polar-color', polarColor);
    document.body.setAttribute('data-d7-color', digital7Color);
    ids.forEach(buildCardDOM);
    initWordClockDOM();
    init7SegDOM();
    fitStandbyClock();
    window.addEventListener('resize', fitStandbyClock);
    window.addEventListener('orientationchange', () => setTimeout(fitStandbyClock, 250));
    update(false);
    startMsLoop();
    setInterval(() => update(true), 1000);

    // PhoneBox-Inspired IPS LCD Screen Care:
    // 1) Configurable Pixel Shift (0 / 2 / 4 / 8 px) every 2 minutes while idle
    // 2) Opt-in LCD Retention Widget Swap (swaps bottom Whisper Rail left/right every 10 minutes)
    // Both pause for 30s after any pointer/key interaction so targets never jump under your finger.
    const driftDirs = [[0, 0], [1, 0], [1, 0.75], [-1, 0.75], [-1, 0], [0, -1], [0.75, -0.75], [-0.75, 1]];
    let dIdx = 0;
    let lastTouchAt = 0;
    let lastSwapAt = Date.now();
    const markTouch = () => { lastTouchAt = Date.now(); };
    ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, markTouch, { passive: true }));

    const applyPixelShift = () => {
      const el = $('ambient-drift');
      if (!el) return;
      const cClock = (typeof CustomLayoutEngine !== 'undefined') ? CustomLayoutEngine.get().clock : null;
      const dist = cClock && typeof cClock.pixelShiftPx === 'number' ? Math.max(0, Math.min(8, cClock.pixelShiftPx)) : 4;
      if (dist === 0 || ApolloStore.get().mode !== 'AMBIENT_IDLE') {
        el.style.transform = 'translate3d(0px, 0px, 0)';
        return;
      }
      const [ux, uy] = driftDirs[dIdx];
      el.style.transform = `translate3d(${Math.round(ux * dist)}px, ${Math.round(uy * dist)}px, 0)`;
    };

    const syncLcdSwap = (forceReset = false) => {
      const cClock = (typeof CustomLayoutEngine !== 'undefined') ? CustomLayoutEngine.get().clock : null;
      const enabled = Boolean(cClock && cClock.lcdWidgetSwap);
      if (!enabled || forceReset) {
        document.body.classList.remove('lcd-swapped');
        lastSwapAt = Date.now();
      }
    };

    window.addEventListener('apollo:layout-sync', () => {
      applyPixelShift();
      syncLcdSwap();
    });

    setInterval(() => {
      if (ApolloStore.get().mode !== 'AMBIENT_IDLE') return;
      if ((Date.now() - lastTouchAt) < 30000) return;
      const cClock = (typeof CustomLayoutEngine !== 'undefined') ? CustomLayoutEngine.get().clock : null;
      const dist = cClock && typeof cClock.pixelShiftPx === 'number' ? Math.max(0, Math.min(8, cClock.pixelShiftPx)) : 4;
      if (dist > 0) {
        dIdx = (dIdx + 1) % driftDirs.length;
        applyPixelShift();
      }
      const swapOn = Boolean(cClock && cClock.lcdWidgetSwap);
      if (swapOn && (Date.now() - lastSwapAt) >= 600000) {
        const rail = $('whisper-rail');
        const alarmSlot = $('whisper-alarm-slot');
        const taskSlot = $('whisper-tasks-slot');
        const bothVisible = rail && !rail.classList.contains('empty')
          && alarmSlot && !alarmSlot.classList.contains('hidden-slot')
          && taskSlot && !taskSlot.classList.contains('hidden-slot');
        if (bothVisible) {
          document.body.classList.toggle('lcd-swapped');
          lastSwapAt = Date.now();
        }
      }
    }, 120000);
  }

  return {
    init, update, setPrecision, toggleSecondsQuick, fitStandbyClock, syncFromCustomConfig,
    getPrecision: () => precisionMode,
    setClockStyle, getClockStyle: () => clockStyle, cycleClockFace,
    setClockSize, getClockSize: () => clockSizePreset,
    setClockFormat, getClockFormat: () => clockFormat,
    setClockDimmer, getClockDimmer: () => clockDimmer,
    setClockFlaps, getClockFlaps: () => clockFlaps,
    setPolarColor, getPolarColor: () => polarColor,
    setDigital7Color, getDigital7Color: () => digital7Color,
    showFacePill
  };
})();

