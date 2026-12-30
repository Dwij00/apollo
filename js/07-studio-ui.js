// Apollo v4.6.0 — 07: 6-Tab Customization Studio, Hotkeys & BootGuard Bootstrap
'use strict';

/* =========================================================================
   MODULE 11: CUSTOMIZATION STUDIO & DIAGNOSTICS (6 TABS, ZERO INPUTS)
   ========================================================================= */
const DiagnosticDrawer = (() => {
  let open = false;
  let activeTab = 'clock';
  let cornerTaps = 0;
  let cornerReset = null;
  let syncRaf = null;
  let panelsBuilt = false;
  let singPreviewTimer = null;
  let activeAcc = 'weather';

  const CLOCK_STEPPERS = [
    { path: 'clock.width',     label: 'Clock Width',          min: 160, max: 460, step: 10, unit: ' px' },
    { path: 'clock.height',    label: 'Clock Height',         min: 150, max: 440, step: 10, unit: ' px' },
    { path: 'clock.fontScale', label: 'Digit Font Scale',     min: 60,  max: 100, step: 2,  unit: '%' },
    { path: 'clock.colonGap',  label: 'Tile / Digit Spacing', min: 0,   max: 48,  step: 4,  unit: ' px' },
    { path: 'clock.colonDot',  label: 'Colon Size',           min: 10,  max: 32,  step: 2,  unit: ' px' },
    { path: 'clock.radius',    label: 'Corner Radius',        min: 0,   max: 28,  step: 2,  unit: ' px' },
    { path: 'clock.offsetY',   label: 'Vertical Position (Y)',min: -80, max: 80,  step: 8,  unit: ' px' },
    { path: 'clock.dimOpacity',label: 'Display Dimmer',       min: 5,   max: 100, step: 5,  unit: '%', scale: 100 }
  ];

  const WIDGET_SPECS = [
    {
      id: 'weather', title: 'Weather & AQI Card', showPath: 'widgets.weather.show',
      steppers: [
        { path: 'widgets.weather.width', label: 'Width', min: 180, max: 380, step: 10, unit: ' px' },
        { path: 'widgets.weather.scale', label: 'Height / Scale', min: 75, max: 130, step: 5, unit: '%' }
      ],
      options: [
        { label: 'Layout', path: 'widgets.weather.mode', choices: [['full', 'Full (+ H/L & AQI)'], ['compact', 'Compact (Temp)']] },
        { label: 'Corner', path: 'widgets.weather.corner', choices: [['top-right', 'Top-Right'], ['bottom-right', 'Bottom-Right']] }
      ]
    },
    {
      id: 'horizon', title: 'Solar Horizon Bar', showPath: 'widgets.horizon.show',
      steppers: [
        { path: 'widgets.horizon.width',     label: 'Length (Width)', min: 220, max: 760, step: 20, unit: ' px' },
        { path: 'widgets.horizon.thickness', label: 'Thickness',      min: 1,   max: 4,   step: 1,  unit: ' px' },
        { path: 'widgets.horizon.offsetY',   label: 'Y-Offset',       min: -40, max: 40,  step: 4,  unit: ' px' }
      ],
      toggles: [
        { path: 'widgets.horizon.showMarker', label: 'Sun / Moon Marker' }
      ]
    },
    {
      id: 'alarm', title: 'Next Alarm & Reminder', showPath: 'widgets.alarm.show',
      steppers: [
        { path: 'widgets.alarm.width', label: 'Width',      min: 200, max: 440, step: 10, unit: ' px' },
        { path: 'widgets.alarm.scale', label: 'Text Scale', min: 75,  max: 130, step: 5,  unit: '%' }
      ],
      toggles: [{ path: 'widgets.alarm.showCountdown', label: 'Live Countdown ("in 9h 33m")' }],
      options: [
        { label: 'Placement', path: 'widgets.alarm.corner', choices: [['bottom-left', 'Bottom-Left'], ['bottom-center', 'Bottom-Center']] }
      ]
    },
    {
      id: 'focus', title: "Today's Focus / Schedule", showPath: 'widgets.focus.show',
      steppers: [
        { path: 'widgets.focus.width', label: 'Width',      min: 200, max: 460, step: 10, unit: ' px' },
        { path: 'widgets.focus.scale', label: 'Text Scale', min: 75,  max: 130, step: 5,  unit: '%' }
      ],
      options: [
        { label: 'Max Items Shown', path: 'widgets.focus.maxItems', choices: [[1, '1'], [2, '2'], [3, '3'], [4, '4']], num: true }
      ],
      toggles: [{ path: 'widgets.focus.showTimeBadges', label: 'Event Time Badges' }]
    },
    {
      id: 'topBar', title: 'Top Date & Status Strip', showPath: 'widgets.topBar.show',
      steppers: [
        { path: 'widgets.topBar.scale', label: 'Text Scale', min: 75, max: 130, step: 5, unit: '%' }
      ],
      toggles: [
        { path: 'widgets.topBar.showDate',  label: 'Show Date' },
        { path: 'widgets.topBar.showMic',   label: 'Show Mic / Online' },
        { path: 'widgets.topBar.showSleep', label: 'Show Sleep Pill' }
      ]
    },
    {
      id: 'answer', title: 'Answer Sheet', showPath: null,
      steppers: [
        { path: 'widgets.answer.width',        label: 'Card Width', min: 520, max: 960, step: 20, unit: ' px' },
        { path: 'widgets.answer.maxHeightPct', label: 'Max Height', min: 45,  max: 85,  step: 5,  unit: '%' },
        { path: 'widgets.answer.fontSize',     label: 'Body Font',  min: 15,  max: 22,  step: 1,  unit: ' px' }
      ],
      options: [
        { label: 'Auto-Dismiss', path: 'widgets.answer.autoDismissSec', choices: [[0, 'Off'], [30, '30s'], [60, '60s'], [120, '120s']], num: true }
      ]
    }
  ];

  const SING_GROUPS = [
    { label: 'Singularity Mode', path: 'singularity.mode', choices: [['core', 'Singularity Core'], ['scramble', 'Split-Flap Board'], ['escapement', 'Braun Escapement'], ['vustrip', '24-Bar VU Strip'], ['halo', 'Minimal Halo']] },
    { label: 'Screen Position',  path: 'singularity.anchor', choices: [['top-center', 'Top Center'], ['dead-center', 'Dead Center'], ['bottom-center', 'Bottom Center'], ['left-of-card', 'Left of Card']] },
    { label: 'Idle Standby',     path: 'singularity.idleMode', choices: [['hidden', 'Hidden When Idle'], ['micro-dot', 'Subtle Micro-Dot'], ['ambient', 'Always-On Core']] },
    { label: 'Particle Density', path: 'singularity.density', choices: [['minimal', 'Minimal (Low CPU)'], ['balanced', 'Balanced'], ['rich', 'Rich']] },
    { label: 'Motion Speed',     path: 'singularity.speed', choices: [[0.6, 'Calm (0.6×)'], [1.0, 'Normal (1.0×)'], [1.5, 'Lively (1.5×)']], num: true },
    { label: 'Voice Reactivity', path: 'singularity.reactivity', choices: [['subtle', 'Subtle'], ['balanced', 'Balanced'], ['high', 'High']] },
    { label: 'Color Style',      path: 'singularity.colorMode', choices: [['accent', 'Theme Accent'], ['brass', 'Warm Brass'], ['orange', 'Braun Orange'], ['mono', 'Monochrome Ink'], ['white', 'Solar White'], ['ember', 'Ember Red']] }
  ];

  function renderStepperHTML(s) {
    const scale = s.scale || 1;
    const raw = CustomLayoutEngine.getPath(s.path);
    const disp = Math.round((Number(raw) || 0) * scale);
    const pct = Math.max(0, Math.min(100, ((disp - s.min) / Math.max(1, s.max - s.min)) * 100));
    return `
      <div class="stepper-row" data-stepper-path="${s.path}" data-min="${s.min}" data-max="${s.max}" data-step="${s.step}" data-unit="${escHTML(s.unit || '')}" data-scale="${scale}">
        <div class="stepper-head">
          <span class="stepper-label">${escHTML(s.label)}</span>
          <span class="stepper-val mono" data-stepper-reset title="Double-tap to reset">${disp}${escHTML(s.unit || '')}</span>
        </div>
        <div class="stepper-ctrl">
          <button class="stepper-btn" data-stepper-dir="-1" type="button" aria-label="Decrease ${escHTML(s.label)}">−</button>
          <div class="stepper-gauge" data-stepper-gauge role="slider" aria-label="${escHTML(s.label)}" aria-valuemin="${s.min}" aria-valuemax="${s.max}" aria-valuenow="${disp}">
            <div class="stepper-track"><div class="stepper-fill" style="width:${pct.toFixed(1)}%"></div></div>
          </div>
          <button class="stepper-btn" data-stepper-dir="1" type="button" aria-label="Increase ${escHTML(s.label)}">+</button>
        </div>
      </div>`;
  }

  function buildStudioPanelsOnce() {
    if (panelsBuilt) return;
    panelsBuilt = true;
    const clkMount = $('clock-steppers-mount');
    if (clkMount) clkMount.innerHTML = CLOCK_STEPPERS.map(renderStepperHTML).join('');

    const wMount = $('widgets-acc-mount');
    if (wMount) {
      wMount.innerHTML = WIDGET_SPECS.map((w) => {
        const isOpen = w.id === activeAcc;
        const showVal = w.showPath ? Boolean(CustomLayoutEngine.getPath(w.showPath)) : true;
        const showBtn = w.showPath
          ? `<button class="diag-chip ${showVal ? 'selected' : ''}" data-cfg-toggle="${w.showPath}" type="button" style="min-height:30px;padding:0 10px;font-size:11px;">${showVal ? 'Shown' : 'Hidden'}</button>`
          : '';
        const stepsHtml = (w.steppers || []).map(renderStepperHTML).join('');
        const optsHtml = (w.options || []).map((o) => `
          <div>
            <div class="diag-label mono" style="margin-bottom:6px;">${escHTML(o.label)}</div>
            <div class="diag-grid">${o.choices.map(([val, lbl]) => `<button class="diag-chip" data-cfg-set="${o.path}" data-cfg-val="${escHTML(val)}" ${o.num ? 'data-cfg-num="1"' : ''} type="button">${escHTML(lbl)}</button>`).join('')}</div>
          </div>`).join('');
        const togHtml = (w.toggles && w.toggles.length)
          ? `<div class="diag-grid">${w.toggles.map((t) => `<button class="diag-chip" data-cfg-toggle="${t.path}" data-cfg-label="${escHTML(t.label)}" type="button">${escHTML(t.label)}</button>`).join('')}</div>`
          : '';
        return `
          <div class="widget-acc ${isOpen ? 'open' : ''}" data-acc-id="${w.id}">
            <div class="widget-acc-head" data-acc-toggle="${w.id}">
              <div class="widget-acc-left"><span class="widget-acc-title">${escHTML(w.title)}</span></div>
              <div class="widget-acc-right">${showBtn}<span class="widget-acc-chev">▾</span></div>
            </div>
            <div class="widget-acc-body">${stepsHtml}${optsHtml}${togHtml}</div>
          </div>`;
      }).join('');
    }

    const sMount = $('singularity-studio-mount');
    if (sMount) {
      const sSteppers = [
        { path: 'singularity.width',  label: 'Singularity Width',  min: 56, max: 320, step: 8, unit: ' px' },
        { path: 'singularity.height', label: 'Singularity Height', min: 40, max: 320, step: 8, unit: ' px' }
      ].map(renderStepperHTML).join('');
      const groupsList = SING_GROUPS.map((g, i) => `
        <div class="diag-section" ${i === 0 ? 'style="border-top:0;padding-top:2px;"' : ''}>
          <div class="diag-label mono">${escHTML(g.label)}</div>
          <div class="diag-grid">${g.choices.map(([val, lbl]) => `<button class="diag-chip" data-cfg-set="${g.path}" data-cfg-val="${escHTML(val)}" ${g.num ? 'data-cfg-num="1"' : ''} type="button">${escHTML(lbl)}</button>`).join('')}</div>
        </div>`);
      const dimSection = `<div class="diag-section"><div class="diag-label mono">Dimensions</div>${sSteppers}</div>`;
      groupsList.splice(1, 0, dimSection);
      const previewHtml = `
        <div class="diag-section">
          <div class="diag-label mono">Live 6s State Preview (Beside Drawer)</div>
          <div class="diag-grid">
            <button class="diag-chip" data-sing-preview="LISTENING" type="button">Preview Listening</button>
            <button class="diag-chip" data-sing-preview="THINKING" type="button">Preview Thinking</button>
            <button class="diag-chip" data-sing-preview="SPEAKING" type="button">Preview Speaking</button>
            <button class="diag-chip" data-sing-preview="AMBIENT_IDLE" type="button">Idle</button>
            <button class="diag-chip" id="btn-sim-audio" type="button">Sim Audio: Off</button>
          </div>
        </div>`;
      sMount.innerHTML = groupsList.join('') + previewHtml;
    }
  }

  function syncSteppersIn(container) {
    if (!container) return;
    container.querySelectorAll('[data-stepper-path]').forEach((row) => {
      const path = row.dataset.stepperPath;
      const min = Number(row.dataset.min);
      const max = Number(row.dataset.max);
      const scale = Number(row.dataset.scale) || 1;
      const unit = row.dataset.unit || '';
      const disp = Math.round((Number(CustomLayoutEngine.getPath(path)) || 0) * scale);
      const pct = Math.max(0, Math.min(100, ((disp - min) / Math.max(1, max - min)) * 100));
      const valEl = row.querySelector('.stepper-val');
      if (valEl) {
        const nextTxt = `${disp}${unit}`;
        if (valEl.textContent !== nextTxt) valEl.textContent = nextTxt;
      }
      const fillEl = row.querySelector('.stepper-fill');
      if (fillEl) fillEl.style.width = pct.toFixed(1) + '%';
      const gauge = row.querySelector('[data-stepper-gauge]');
      if (gauge) gauge.setAttribute('aria-valuenow', String(disp));
    });
  }

  function syncDeclarativeControlsIn(container) {
    if (!container) return;
    container.querySelectorAll('[data-cfg-set]').forEach((btn) => {
      const cur = CustomLayoutEngine.getPath(btn.dataset.cfgSet);
      const val = btn.dataset.cfgNum ? Number(btn.dataset.cfgVal) : btn.dataset.cfgVal;
      btn.classList.toggle('selected', cur === val);
    });
    container.querySelectorAll('[data-cfg-toggle]').forEach((btn) => {
      const on = Boolean(CustomLayoutEngine.getPath(btn.dataset.cfgToggle));
      btn.classList.toggle('selected', on);
      if (!btn.dataset.cfgLabel) btn.textContent = on ? 'Shown' : 'Hidden';
    });
  }

  function setActive(el, cls, flag) {
    if (!el || !el.classList) return;
    el.classList.toggle(cls, Boolean(flag));
  }

  function setActiveTab(tab) {
    activeTab = tab || 'clock';
    const tabsEl = $('studio-tabs');
    if (tabsEl) {
      tabsEl.querySelectorAll('[data-studio-tab]').forEach((b) => {
        setActive(b, 'active', b.dataset.studioTab === activeTab);
      });
    }
    document.querySelectorAll('#studio-scroll [data-studio-panel]').forEach((p) => {
      setActive(p, 'active', p.dataset.studioPanel === activeTab);
    });
    syncUI();
  }

  function setOpen(flag) {
    open = flag;
    if (open) buildStudioPanelsOnce();
    setActive($('diag-backdrop'), 'open', open);
    setActive($('diag-drawer'), 'open', open);
    if (open) syncUI();
  }

  function scheduleSync() {
    if (!open || syncRaf) return;
    syncRaf = requestAnimationFrame(() => {
      syncRaf = null;
      if (open) syncUI();
    });
  }

  function syncUI() {
    if (!panelsBuilt) buildStudioPanelsOnce();
    const st = ApolloStore.get();
    const cLayout = CustomLayoutEngine.get();

    if (activeTab === 'clock') {
      if ($('diag-clock-style-grid')) {
        const curCs = FlipClockRenderer.getClockStyle ? FlipClockRenderer.getClockStyle() : cLayout.clock.style;
        $('diag-clock-style-grid').querySelectorAll('.diag-chip').forEach((b) => {
          b.classList.toggle('selected', b.dataset.clockStyle === curCs);
        });
      }
      if ($('diag-clock-opts-grid')) {
        const curFmt = FlipClockRenderer.getClockFormat ? FlipClockRenderer.getClockFormat() : '12h';
        $('diag-clock-opts-grid').querySelectorAll('[data-clock-format]').forEach((b) => {
          b.classList.toggle('selected', b.dataset.clockFormat === curFmt);
        });
        const pm = FlipClockRenderer.getPrecision ? FlipClockRenderer.getPrecision() : 'hm';
        if ($('btn-clock-precision')) {
          $('btn-clock-precision').textContent = pm === 'hmsms' ? 'Clock: +Sec & ms' : (pm === 'hms' ? 'Clock: +Seconds' : 'Clock: HH:MM');
        }
        const flapsOn = !FlipClockRenderer.getClockFlaps || FlipClockRenderer.getClockFlaps() !== 'off';
        const flapsBtn = $('btn-ctrl-flaps');
        if (flapsBtn) {
          flapsBtn.textContent = `Flaps: ${flapsOn ? 'Tiles On' : 'Minimal'}`;
          setActive(flapsBtn, 'selected', flapsOn);
        }
        const dimAutoBtn = $('btn-clock-dim-auto');
        if (dimAutoBtn) {
          dimAutoBtn.textContent = `Auto Night Dim: ${cLayout.clock.dimAuto ? 'On' : 'Off'}`;
          setActive(dimAutoBtn, 'selected', Boolean(cLayout.clock.dimAuto));
        }
      }
      if ($('diag-clock-face-opts-grid')) {
        const curPol = FlipClockRenderer.getPolarColor ? FlipClockRenderer.getPolarColor() : 'harmony';
        $('diag-clock-face-opts-grid').querySelectorAll('[data-polar-color]').forEach((b) => {
          b.classList.toggle('selected', b.dataset.polarColor === curPol);
        });
        const curD7 = FlipClockRenderer.getDigital7Color ? FlipClockRenderer.getDigital7Color() : 'theme';
        $('diag-clock-face-opts-grid').querySelectorAll('[data-d7-color]').forEach((b) => {
          b.classList.toggle('selected', b.dataset.d7Color === curD7);
        });
      }
      if ($('diag-pixel-shift-grid')) {
        const curShift = typeof cLayout.clock.pixelShiftPx === 'number' ? cLayout.clock.pixelShiftPx : 4;
        $('diag-pixel-shift-grid').querySelectorAll('[data-pixel-shift]').forEach((b) => {
          b.classList.toggle('selected', Number(b.dataset.pixelShift) === curShift);
        });
      }
      const lcdSwapBtn = $('btn-lcd-swap');
      if (lcdSwapBtn) {
        const swapOn = Boolean(cLayout.clock.lcdWidgetSwap);
        lcdSwapBtn.textContent = `LCD Swap: ${swapOn ? 'On (10m)' : 'Off'}`;
        setActive(lcdSwapBtn, 'selected', swapOn);
      }
      if ($('diag-idle-dim-grid')) {
        const curIdle = typeof cLayout.clock.idleDimMin === 'number' ? cLayout.clock.idleDimMin : 4;
        $('diag-idle-dim-grid').querySelectorAll('[data-idle-dim]').forEach((b) => {
          b.classList.toggle('selected', Number(b.dataset.idleDim) === curIdle);
        });
      }
      syncSteppersIn($('tab-clock'));
      return;
    }

    if (activeTab === 'widgets') {
      syncSteppersIn($('tab-widgets'));
      syncDeclarativeControlsIn($('tab-widgets'));
      return;
    }

    if (activeTab === 'singularity') {
      syncSteppersIn($('tab-singularity'));
      syncDeclarativeControlsIn($('tab-singularity'));
      const simBtn = $('btn-sim-audio');
      if (simBtn) {
        simBtn.textContent = `Sim Audio: ${st.simAudio ? 'On' : 'Off'}`;
        simBtn.classList.toggle('selected', st.simAudio);
      }
      document.querySelectorAll('[data-sing-preview]').forEach((b) => {
        b.classList.toggle('selected', st.mode === b.dataset.singPreview);
      });
      return;
    }

    if (activeTab === 'theme') {
      if ($('diag-theme-pack-grid')) {
        const curPack = TimeThemeEngine.getThemePack ? TimeThemeEngine.getThemePack() : 'braun';
        $('diag-theme-pack-grid').querySelectorAll('[data-theme-pack]').forEach((b) => {
          b.classList.toggle('selected', b.dataset.themePack === curPack);
        });
      }
      const daylightBtn = $('btn-daylight-auto');
      if (daylightBtn) {
        const autoOn = TimeThemeEngine.getDaylightPaperAuto ? TimeThemeEngine.getDaylightPaperAuto() : false;
        daylightBtn.textContent = `Auto Daylight Paper: ${autoOn ? 'On' : 'Off'}`;
        setActive(daylightBtn, 'selected', autoOn);
      }
      const todLabelEl = $('diag-tod-label');
      if (todLabelEl) {
        const todMode = st.config.todOverride || 'auto';
        todLabelEl.textContent = todMode === 'auto' ? 'Circadian Time-of-Day' : 'Circadian Time-of-Day · Manual';
      }
      $('diag-tod-grid')?.querySelectorAll('.diag-chip').forEach((b) => {
        b.classList.toggle('selected', b.dataset.tod === (st.config.todOverride || 'auto'));
      });
      $('diag-sky-grid')?.querySelectorAll('.diag-chip').forEach((b) => {
        b.classList.toggle('selected', b.dataset.sky === st.skyOverride);
      });
      $('studio-accent-grid')?.querySelectorAll('[data-accent-swatch]').forEach((b) => {
        b.classList.toggle('selected', b.dataset.accentSwatch === (cLayout.accentPreset || 'theme'));
      });
      $('studio-surface-grid')?.querySelectorAll('[data-surface-preset]').forEach((b) => {
        b.classList.toggle('selected', b.dataset.surfacePreset === (cLayout.surfacePreset || 'original'));
      });
      $('studio-custom-slots-grid')?.querySelectorAll('[data-apply-slot]').forEach((b) => {
        const has = CustomLayoutEngine.hasSlot(Number(b.dataset.applySlot));
        b.textContent = has ? `My Preset ${b.dataset.applySlot} ✓` : `My Preset ${b.dataset.applySlot} (Empty)`;
        b.classList.toggle('ok', has);
      });
      return;
    }

    if (activeTab === 'voice') {
      const curVoice = st.config.voiceId ? 'custom' : st.config.voicePreset;
      $('diag-voice-grid')?.querySelectorAll('.diag-chip').forEach((b) => {
        b.classList.toggle('selected', b.dataset.voice === curVoice);
      });
      const curDsp = window.ApolloVoiceDSP ? window.ApolloVoiceDSP.getPresetId() : 'balanced';
      $('diag-voice-dsp-grid')?.querySelectorAll('[data-voice-dsp]').forEach((b) => {
        b.classList.toggle('selected', b.dataset.voiceDsp === curDsp);
      });
      if ($('btn-voice-custom')) {
        $('btn-voice-custom').textContent = st.config.voiceId
          ? `Custom (${st.config.voiceId.slice(0, 10)}…)`
          : 'Custom ID (None)';
      }
      const curSc = SoundscapeEngine.getActive();
      const curScId = curSc ? curSc.id : 'off';
      $('studio-sc-kind-grid')?.querySelectorAll('[data-sc-select]').forEach((b) => {
        b.classList.toggle('selected', b.dataset.scSelect === curScId);
      });
      const volEl = $('studio-sc-vol-val');
      if (volEl && SoundscapeEngine.getVolume) {
        volEl.textContent = `${SoundscapeEngine.getVolume()}%`;
      }
      const curRem = curSc && SoundscapeEngine.getTimerRemainingMin ? SoundscapeEngine.getTimerRemainingMin() : 0;
      const prefFade = SoundscapeEngine.getPreferredFadeMin ? SoundscapeEngine.getPreferredFadeMin() : 30;
      const shownFade = curSc ? (curRem > 0 ? curRem : 0) : prefFade;
      $('studio-sc-fade-grid')?.querySelectorAll('[data-sc-fade]').forEach((b) => {
        const m = Number(b.dataset.scFade);
        const on = (m === 0 && shownFade === 0) || (m > 0 && Math.abs(shownFade - m) <= 1);
        b.classList.toggle('selected', on);
      });
      return;
    }

    // TAB 6: SYSTEM
    const diag = st.ttsDiag;
    const box = $('tts-status-box');
    if (box) {
      box.classList.remove('ok', 'warn', 'err');
      box.classList.add(diag.level || 'warn');
    }
    if ($('tts-status-text')) $('tts-status-text').textContent = diag.statusLine;
    if ($('tts-endpoint-meta')) {
      const hasGw = Boolean(st.config.gatewayUrl);
      const gwOnline = Boolean(st.gateway && st.gateway.online);
      const keyLabel = st.config.geminiKey
        ? ConfigLoader.maskKey(st.config.geminiKey)
        : (gwOnline
          ? (st.gateway.guest ? 'MANAGED BY GATEWAY (GUEST)' : 'MANAGED BY GATEWAY')
          : (hasGw ? 'GATEWAY LINKED (CHECKING…)' : 'MISSING'));
      const epLabel = hasGw
        ? 'Worker POST /api/tts'
        : (st.config.geminiKey ? 'POST /v1beta/models/...:generateContent' : 'Browser speechSynthesis');
      const voiceLabel = (hasGw && st.gateway && st.gateway.ttsPrimaryVoice === 'groq:orpheus-troy')
        ? `troy (fallback: ${ConfigLoader.activeVoiceName(st.config)})`
        : ConfigLoader.activeVoiceName(st.config);
      $('tts-endpoint-meta').textContent =
        `Endpoint: ${epLabel} · Voice: ${voiceLabel} · Key: ${keyLabel}`;
    }
    if ($('tts-attempt-log')) $('tts-attempt-log').textContent = diag.attemptLog;
    if ($('mic-status-line')) $('mic-status-line').textContent = st.micDiag.statusLine;

    const fkBtn = $('btn-fk-bridge');
    if (fkBtn) {
      fkBtn.textContent = `FK Sleep Dimmer: ${st.config.fkBridge ? 'On' : 'Off'}`;
      setActive(fkBtn, 'selected', st.config.fkBridge);
    }
    const rd = st.routerDiag || {};
    const routerLineEl = $('router-status-line');
    if (routerLineEl) {
      const hasTelemetry = Boolean(rd.lastProvider || rd.lastLane || rd.lastLatencyMs || rd.lastTtfaMs || rd.lastTurnTotalMs || rd.lastBargeInMs || rd.lastSearchSource);
      if (!hasTelemetry) {
        routerLineEl.textContent = 'Router: Gateway Default · Search: Idle';
      } else {
        const latMeta = [
          rd.lastLatencyMs ? `LLM ${rd.lastLatencyMs}ms` : '',
          rd.lastTtfaMs ? `TTFA ${rd.lastTtfaMs}ms` : '',
          rd.lastTurnTotalMs ? `Turn ${rd.lastTurnTotalMs}ms` : '',
          rd.lastBargeInMs ? `Barge ${rd.lastBargeInMs}ms` : ''
        ].filter(Boolean).join(' · ');
        const parts = [`Router: ${rd.lastProvider || 'Gateway Default'}`];
        if (rd.lastLane) parts.push(rd.lastLane);
        if (latMeta) parts.push(latMeta);
        parts.push(`Search: ${rd.lastSearchSource || 'Idle'}`);
        if (rd.hedgedWins) parts.push(`Hedged wins: ${rd.hedgedWins}`);
        routerLineEl.textContent = parts.join(' · ');
      }
    }
    if ($('mcp-status-line')) {
      const gwText = st.config.gatewayUrl
        ? (st.gateway.online
            ? (st.gateway.guest
                ? `Gateway: ONLINE (Guest · ${st.gateway.providers.length} secrets · Memory Isolated)`
                : `Gateway: ONLINE (${st.gateway.providers.length} secrets${st.gateway.kvEnabled ? ' + KV' : ''})`)
            : `Gateway: Offline (${st.gateway.lastError || 'unreachable'})`)
        : (st.gateway?.lastError ? `Gateway: Not linked (${st.gateway.lastError})` : (ConfigLoader.lastError ? `Gateway: Not linked (${ConfigLoader.lastError})` : 'Gateway: Not linked'));
      const cfgErrText = ConfigLoader.lastError ? ` · ConfigErr: ${ConfigLoader.lastError}` : '';
      const bgStat = (typeof ApolloBootGuard !== 'undefined' && ApolloBootGuard.getStatus) ? ApolloBootGuard.getStatus() : null;
      const bgText = bgStat ? ` · Boot: ${bgStat.stage1 === 'ok' && bgStat.stage2 === 'ok' ? 'OK' : 'Init'}${bgStat.swRegistered ? '+SW' : ''}` : '';
      const rtMode = NativeBridge.isAvailable()
        ? 'Local APK'
        : (/android/i.test(navigator.userAgent) ? (location.protocol === 'file:' ? 'Tablet Local' : 'Tablet Web') : 'Desktop');
      let probeMeta = '';
      if (typeof ApolloConnectivity !== 'undefined' && ApolloConnectivity.getLastProbeAgeSec) {
        const pAge = ApolloConnectivity.getLastProbeAgeSec();
        if (pAge !== null) {
          probeMeta = ApolloConnectivity.isOffline()
            ? ` · Probe ${pAge}s ago (retry ${ApolloConnectivity.getBackoffSec()}s)`
            : ` · Probe ${pAge}s ago`;
        }
      }
      if ($('diag-drawer-title')) $('diag-drawer-title').textContent = `Apollo Studio · ${APOLLO_BUILD.version}`;
      if ($('diag-version-line')) $('diag-version-line').textContent = `Build: ${APOLLO_BUILD.label} · ${APOLLO_BUILD.builtAt}`;
      $('mcp-status-line').textContent = `Build: ${APOLLO_BUILD.version} · Runtime: ${rtMode}${bgText}${probeMeta} · ${gwText}${cfgErrText}`;
      const guestBadge = $('guest-mode-badge');
      if (guestBadge) guestBadge.style.display = (st.gateway?.online && st.gateway?.guest) ? 'block' : 'none';
    }
    const alertsListEl = $('studio-alerts-list');
    const alertsHeadEl = $('studio-alerts-heading');
    if (alertsListEl && typeof ApolloToastHistory !== 'undefined') {
      const aItems = ApolloToastHistory.list();
      if (alertsHeadEl) alertsHeadEl.textContent = `Recent Alerts (${aItems.length}/12)`;
      alertsListEl.innerHTML = aItems.length
        ? aItems.map((it) => {
            const tm = new Date(it.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            return `<div class="studio-alert-row"><span>${escHTML(it.text)}</span><span class="studio-alert-time mono">${escHTML(tm)}</span></div>`;
          }).join('')
        : '<div class="studio-alert-empty mono">No recent alerts yet.</div>';
    }
    const phGrid = $('provider-health-grid');
    if (phGrid) {
      const snap = VoiceEngine.getProviderHealth ? VoiceEngine.getProviderHealth() : {};
      const cfg = st.config;
      const configuredMap = {
        gateway: Boolean(cfg.gatewayUrl), gemini: Boolean(cfg.geminiKey), groq: Boolean(cfg.groqKey),
        nim: Boolean(cfg.nimKey), cloudflare: Boolean(cfg.cfAccount && cfg.cfToken),
        openrouter: Boolean(cfg.openrouterKey), zai: Boolean(cfg.zaiKey)
      };
      const items = Object.keys(configuredMap).filter((k) => configuredMap[k]).map((id) => {
        const p = snap[id] || { state: 'CLOSED', ewmaMs: 0, cooldownUntil: 0 };
        let cls = 'closed', stateLabel = p.ewmaMs ? `${p.ewmaMs}ms` : 'READY';
        if (p.state === 'OPEN') { cls = 'open'; stateLabel = `OPEN ${Math.max(1, Math.ceil((p.cooldownUntil - Date.now()) / 1000))}s`; }
        else if (p.state === 'HALF_OPEN') { cls = 'half'; stateLabel = 'PROBE'; }
        else if (p.state === 'QUARANTINED') { cls = 'auth'; stateLabel = 'AUTH ERR'; }
        return `<span class="ph-pill ${cls}"><span class="ph-dot"></span><span>${escHTML(id.toUpperCase())} · ${escHTML(stateLabel)}</span></span>`;
      });
      phGrid.innerHTML = items.length ? items.join('') : '<span class="ph-pill">No AI keys configured</span>';
    }
    const privBtn = $('btn-privacy-diag');
    if (privBtn) {
      const on = PrivacyEngine.isEnabled();
      privBtn.textContent = `Privacy Mode: ${on ? 'On' : 'Off'}`;
      setActive(privBtn, 'selected', on);
    }
    const alBtn = $('btn-auto-learn-diag');
    if (alBtn) {
      const al = LoopEngine.isAutoLearn();
      alBtn.textContent = `Auto-Learn: ${al ? 'On' : 'Off'}`;
      setActive(alBtn, 'selected', al);
    }
    const snBtn = $('btn-study-nudge-toggle');
    if (snBtn && typeof ApolloModes !== 'undefined' && ApolloModes.isStudyNudgeEnabled) {
      const snOn = ApolloModes.isStudyNudgeEnabled();
      snBtn.textContent = `Break Nudges: ${snOn ? 'On' : 'Off'}`;
      setActive(snBtn, 'selected', snOn);
    }
    const swBtn = $('btn-sunrise-warmup-toggle');
    if (swBtn && typeof ApolloModes !== 'undefined' && ApolloModes.isSunriseWarmupEnabled) {
      const swOn = ApolloModes.isSunriseWarmupEnabled();
      swBtn.textContent = `Sunrise Warm-Up: ${swOn ? 'On' : 'Off'}`;
      setActive(swBtn, 'selected', swOn);
    }
    const memHead = $('studio-memory-heading');
    const memListEl = $('studio-memory-viewer');
    if (memListEl && typeof MasterMemoryEngine !== 'undefined' && MasterMemoryEngine.getAllActiveItems) {
      const priv = typeof PrivacyEngine !== 'undefined' && PrivacyEngine.isEnabled();
      const allMem = priv ? [] : MasterMemoryEngine.getAllActiveItems('all');
      if (memHead) memHead.textContent = priv ? 'Saved Memories (Hidden · Privacy)' : `Saved Memories (${allMem.length}/100)`;
      if (priv) {
        memListEl.innerHTML = '<div class="studio-memory-empty mono">Privacy Mode is on.</div>';
      } else if (!allMem.length) {
        memListEl.innerHTML = '<div class="studio-memory-empty mono">No memories saved yet. Say "Remember that..." or "Yaad rakhna...".</div>';
      } else {
        memListEl.innerHTML = allMem.slice(0, 100).map((it) => `
          <div class="studio-memory-item">
            <div class="studio-memory-text">${escHTML(it.value)}<span class="studio-memory-meta mono">${escHTML(it.shortLabel || it.section || 'FACT')}</span></div>
            <button class="diag-chip warn studio-memory-del" data-studio-mem-del="${escHTML(it.id)}" type="button">Delete</button>
          </div>`).join('');
      }
    }
  }

  function applyStepperDelta(row, dir) {
    const path = row.dataset.stepperPath;
    const min = Number(row.dataset.min);
    const max = Number(row.dataset.max);
    const step = Number(row.dataset.step);
    const scale = Number(row.dataset.scale) || 1;
    const cur = Math.round((Number(CustomLayoutEngine.getPath(path)) || 0) * scale);
    const next = Math.max(min, Math.min(max, cur + dir * step));
    const val = scale === 1 ? next : Number((next / scale).toFixed(2));
    if (path === 'clock.dimOpacity') CustomLayoutEngine.setPath('clock.dimAuto', false);
    CustomLayoutEngine.setPath(path, val);
    syncSteppersIn(row.parentElement);
  }

  function applyStepperFromPointer(row, gauge, clientX) {
    const rect = gauge.getBoundingClientRect();
    if (!rect.width) return;
    const min = Number(row.dataset.min);
    const max = Number(row.dataset.max);
    const step = Number(row.dataset.step);
    const scale = Number(row.dataset.scale) || 1;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const snapped = Math.round((ratio * (max - min)) / step) * step + min;
    const clamped = Math.max(min, Math.min(max, snapped));
    const val = scale === 1 ? clamped : Number((clamped / scale).toFixed(2));
    if (row.dataset.stepperPath === 'clock.dimOpacity') CustomLayoutEngine.setPath('clock.dimAuto', false);
    CustomLayoutEngine.setPath(row.dataset.stepperPath, val);
    syncSteppersIn(row.parentElement);
  }

  function init() {
    const gearBtn = $('btn-open-settings');
    if (gearBtn) {
      gearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setOpen(!open);
      });
    }

    // 5-tap secret top-right corner gesture (preserved)
    $('corner-secret-zone')?.addEventListener('click', (e) => {
      e.stopPropagation();
      cornerTaps++;
      clearTimeout(cornerReset);
      cornerReset = setTimeout(() => { cornerTaps = 0; }, 1600);
      if (cornerTaps >= 5) { cornerTaps = 0; setOpen(!open); }
    });

    // Desktop 'D' hotkey + <100ms Escape/Spacebar barge-in + sleep exit + universal wake
    window.addEventListener('keydown', (e) => {
      const curMode = ApolloStore.get().mode;
      if (e.key === 'd' || e.key === 'D') setOpen(!open);
      if (e.key === 'Escape') {
        if (open) { setOpen(false); return; }
        if (VoiceEngine.isSleepState(curMode)) {
          VoiceEngine.unlockAudio();
          const hasInbox = (ApolloStore.get().morningInbox || []).length > 0;
          VoiceEngine.wakeFromDeepSleep(!hasInbox);
          return;
        }
        if (curMode === 'SPEAKING' || curMode === 'THINKING' || curMode === 'LISTENING' || curMode === 'FOLLOW_UP') {
          if (typeof ApolloInterruptController !== 'undefined') ApolloInterruptController.interrupt('escape');
          VoiceEngine.returnToIdle(true);
        }
      }
      if (e.code === 'Space' && !open) {
        e.preventDefault();
        VoiceEngine.unlockAudio();
        if (VoiceEngine.isSleepState(curMode)) {
          const hasInbox = (ApolloStore.get().morningInbox || []).length > 0;
          VoiceEngine.wakeFromDeepSleep(!hasInbox);
        } else if (curMode === 'SPEAKING' || curMode === 'THINKING') {
          // <100ms Spacebar barge-in stops speech/thinking immediately
          if (typeof ApolloInterruptController !== 'undefined') ApolloInterruptController.interrupt('space');
          VoiceEngine.returnToIdle(false);
        } else {
          VoiceEngine.summonApollo(true);
        }
      }
    });

    if ($('btn-diag-close')) $('btn-diag-close').onclick = () => setOpen(false);
    if ($('diag-backdrop')) $('diag-backdrop').onclick = () => setOpen(false);

    const tabsNav = $('studio-tabs');
    if (tabsNav) {
      tabsNav.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-studio-tab]');
        if (btn) setActiveTab(btn.dataset.studioTab);
      });
    }

    // Single delegated handler inside #diag-drawer for Steppers (hold/tap/gauge/double-tap), Accordions, Toggles & Declarative Chips
    const drawer = $('diag-drawer');
    let holdDelay = null;
    let holdInterval = null;
    let dragRow = null;
    let dragGauge = null;
    let lastValTap = { el: null, at: 0 };

    function stopStepperDrag() {
      clearTimeout(holdDelay);
      clearInterval(holdInterval);
      holdDelay = null;
      holdInterval = null;
      dragRow = null;
      dragGauge = null;
    }

    drawer.addEventListener('pointerdown', (e) => {
      const stepBtn = e.target.closest('[data-stepper-dir]');
      if (stepBtn) {
        const row = stepBtn.closest('[data-stepper-path]');
        const dir = Number(stepBtn.dataset.stepperDir);
        if (row && dir) {
          e.preventDefault();
          applyStepperDelta(row, dir);
          holdDelay = setTimeout(() => {
            holdInterval = setInterval(() => applyStepperDelta(row, dir), 120);
          }, 320);
        }
        return;
      }
      const gauge = e.target.closest('[data-stepper-gauge]');
      if (gauge) {
        const row = gauge.closest('[data-stepper-path]');
        if (row) {
          e.preventDefault();
          dragRow = row;
          dragGauge = gauge;
          applyStepperFromPointer(row, gauge, e.clientX);
        }
      }
    });
    drawer.addEventListener('pointermove', (e) => {
      if (dragRow && dragGauge) applyStepperFromPointer(dragRow, dragGauge, e.clientX);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => {
      drawer.addEventListener(ev, stopStepperDrag);
    });

    drawer.addEventListener('click', (e) => {
      // Double-tap stepper value to reset to default
      const resetEl = e.target.closest('[data-stepper-reset]');
      if (resetEl) {
        const now = Date.now();
        if (lastValTap.el === resetEl && now - lastValTap.at < 360) {
          lastValTap = { el: null, at: 0 };
          const row = resetEl.closest('[data-stepper-path]');
          if (row) {
            const defVal = CustomLayoutEngine.getDefaultPath(row.dataset.stepperPath);
            if (row.dataset.stepperPath === 'clock.dimOpacity') CustomLayoutEngine.setPath('clock.dimAuto', false);
            CustomLayoutEngine.setPath(row.dataset.stepperPath, defVal, true);
            syncUI();
            showToast('Reset to default');
          }
        } else {
          lastValTap = { el: resetEl, at: now };
        }
        return;
      }

      const togBtn = e.target.closest('[data-cfg-toggle]');
      if (togBtn) {
        e.stopPropagation();
        const path = togBtn.dataset.cfgToggle;
        CustomLayoutEngine.setPath(path, !CustomLayoutEngine.getPath(path), true);
        syncUI();
        return;
      }

      const accHead = e.target.closest('[data-acc-toggle]');
      if (accHead) {
        const accId = accHead.dataset.accToggle;
        const accEl = accHead.closest('.widget-acc');
        const wasOpen = accEl && accEl.classList.contains('open');
        drawer.querySelectorAll('.widget-acc').forEach((el) => el.classList.remove('open'));
        if (accEl && !wasOpen) {
          accEl.classList.add('open');
          activeAcc = accId;
        }
        return;
      }

      const setBtn = e.target.closest('[data-cfg-set]');
      if (setBtn) {
        const val = setBtn.dataset.cfgNum ? Number(setBtn.dataset.cfgVal) : setBtn.dataset.cfgVal;
        CustomLayoutEngine.setPath(setBtn.dataset.cfgSet, val, true);
        syncUI();
        return;
      }

      const singPrev = e.target.closest('[data-sing-preview]');
      if (singPrev) {
        const target = singPrev.dataset.singPreview;
        clearTimeout(singPreviewTimer);
        if (target === 'AMBIENT_IDLE') {
          VoiceEngine.returnToIdle();
        } else {
          ApolloStore.setMode(target);
          const tl = $('transcript-line');
          if (tl) tl.textContent =
            target === 'LISTENING' ? 'Apollo, how is the air quality today?'
            : target === 'THINKING' ? 'Checking air quality…'
            : 'It is 27 degrees and clear in Ahmedabad.';
          $('status-pill')?.classList.toggle('visible', target === 'THINKING');
          UIMotion.syncTargets();
          if (target === 'THINKING' && typeof ThinkingAnimEngine !== 'undefined') {
            ThinkingAnimEngine.sync('THINKING', 'Checking air quality…');
          }
          singPreviewTimer = setTimeout(() => {
            if (ApolloStore.get().mode === target) VoiceEngine.returnToIdle();
            syncUI();
          }, 6000);
        }
        syncUI();
        return;
      }

      if (e.target.closest('#btn-sim-audio')) {
        const st = ApolloStore.get();
        st.simAudio = !st.simAudio;
        syncUI();
        return;
      }
      if (e.target.closest('#btn-clock-dim-auto')) {
        const nextAuto = !CustomLayoutEngine.get().clock.dimAuto;
        CustomLayoutEngine.setPath('clock.dimAuto', nextAuto, true);
        FlipClockRenderer.setClockDimmer(nextAuto ? 'auto' : String(Math.round(CustomLayoutEngine.get().clock.dimOpacity * 100)));
        syncUI();
        return;
      }
      if (e.target.closest('#btn-ctrl-flaps')) {
        e.stopPropagation();
        const curFlaps = document.body.getAttribute('data-flaps') || (FlipClockRenderer.getClockFlaps ? FlipClockRenderer.getClockFlaps() : 'on');
        const nextFlaps = curFlaps === 'off';
        const nextVal = nextFlaps ? 'on' : 'off';
        document.body.setAttribute('data-flaps', nextVal);
        if (FlipClockRenderer.setClockFlaps) FlipClockRenderer.setClockFlaps(nextVal);
        CustomLayoutEngine.setPath('clock.showFlaps', nextFlaps, true);
        syncUI();
        showToast(`Fliqlo flaps: ${nextFlaps ? 'Tiles On' : 'Minimal'}`);
        return;
      }
      const shiftBtn = e.target.closest('[data-pixel-shift]');
      if (shiftBtn) {
        const px = Number(shiftBtn.dataset.pixelShift);
        CustomLayoutEngine.setPath('clock.pixelShiftPx', px, true);
        syncUI();
        showToast(px > 0 ? `Pixel shift: ${px} px every 2m` : 'Pixel shift: Off');
        return;
      }
      if (e.target.closest('#btn-lcd-swap')) {
        const nextSwap = !CustomLayoutEngine.get().clock.lcdWidgetSwap;
        CustomLayoutEngine.setPath('clock.lcdWidgetSwap', nextSwap, true);
        syncUI();
        showToast(`LCD widget swap: ${nextSwap ? 'On (every 10m)' : 'Off'}`);
        return;
      }
      const idleBtn = e.target.closest('[data-idle-dim]');
      if (idleBtn) {
        const mins = Number(idleBtn.dataset.idleDim);
        CustomLayoutEngine.setPath('clock.idleDimMin', mins, true);
        syncUI();
        showToast(mins > 0 ? `Idle auto-dim: ${mins}m` : 'Idle auto-dim: Off');
        return;
      }
      const fmtBtn = e.target.closest('[data-clock-format]');
      if (fmtBtn) {
        e.stopPropagation();
        const resolvedFmt = fmtBtn.dataset.clockFormat === '24h' ? '24h' : '12h';
        FlipClockRenderer.setClockFormat(resolvedFmt);
        syncUI();
        showToast(`Time format: ${resolvedFmt === '24h' ? '24H' : '12H'}`);
        return;
      }
    });

    // Theme Tab: Presets, Personal Slots, Accents & Reset
    $('studio-presets-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-layout-preset]');
      if (!btn) return;
      CustomLayoutEngine.applyPreset(btn.dataset.layoutPreset);
      syncUI();
      showToast(`Preset: ${btn.textContent}`);
    });
    $('studio-custom-slots-grid')?.addEventListener('click', (e) => {
      const saveBtn = e.target.closest('[data-save-slot]');
      if (saveBtn) {
        const slot = Number(saveBtn.dataset.saveSlot);
        CustomLayoutEngine.saveSlot(slot);
        syncUI();
        showToast(`Saved to My Preset ${slot}`);
        return;
      }
      const appBtn = e.target.closest('[data-apply-slot]');
      if (appBtn) {
        const slot = Number(appBtn.dataset.applySlot);
        if (CustomLayoutEngine.applySlot(slot)) {
          syncUI();
          showToast(`Loaded My Preset ${slot}`);
        } else {
          showToast(`My Preset ${slot} is empty — tap Save ${slot} first`);
        }
      }
    });
    $('studio-accent-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-accent-swatch]');
      if (!btn) return;
      CustomLayoutEngine.setPath('accentPreset', btn.dataset.accentSwatch, true);
      TimeThemeEngine.apply(true);
      syncUI();
      showToast(`Accent: ${btn.textContent.trim()}`);
    });
    $('studio-surface-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-surface-preset]');
      if (!btn) return;
      CustomLayoutEngine.setPath('surfacePreset', btn.dataset.surfacePreset, true);
      syncUI();
      showToast(`Surface: ${btn.textContent.trim()}`);
    });
    if ($('btn-clear-alerts')) {
      $('btn-clear-alerts').onclick = () => {
        if (typeof ApolloToastHistory !== 'undefined') ApolloToastHistory.clear();
        syncUI();
      };
    }
    window.addEventListener('apollo:toast-history', () => {
      if (open && activeTab === 'system') scheduleSync();
    });
    if ($('btn-reset-custom-layout')) {
      $('btn-reset-custom-layout').onclick = () => {
        CustomLayoutEngine.resetAll();
        syncUI();
        showToast('All layout & theme settings reset');
      };
    }

    // Live TTS & Mic Controls (Voice Tab)
    if ($('btn-test-tts')) $('btn-test-tts').onclick = () => {
      VoiceEngine.speak('Apollo systems online. All instruments calibrated and ready, master.', { keepMode: true, hideTranscript: true, enterFollowUp: false });
    };
    if ($('btn-test-yes')) $('btn-test-yes').onclick = () => {
      VoiceEngine.speak('Yes, master.', { isWakeAck: true, keepMode: true, hideTranscript: true, enterFollowUp: false });
    };
    if ($('btn-test-mic')) $('btn-test-mic').onclick = () => { setOpen(false); VoiceEngine.testMicNow(); };
    if ($('btn-mic-mode')) {
      const mmBtn = $('btn-mic-mode');
      mmBtn.textContent = VoiceEngine.getMicModeLabel();
      mmBtn.onclick = () => {
        VoiceEngine.toggleMicMode();
        mmBtn.textContent = VoiceEngine.getMicModeLabel();
        syncUI();
      };
    }
    if ($('btn-mic-sens')) {
      const msBtn = $('btn-mic-sens');
      msBtn.textContent = VoiceEngine.getMicSensLabel();
      msBtn.onclick = () => {
        VoiceEngine.toggleMicSens();
        msBtn.textContent = VoiceEngine.getMicSensLabel();
        syncUI();
      };
    }
    if ($('btn-clock-precision')) {
      $('btn-clock-precision').onclick = () => {
        const order = ['hm', 'hms', 'hmsms'];
        const next = order[(order.indexOf(FlipClockRenderer.getPrecision()) + 1) % order.length];
        FlipClockRenderer.setPrecision(next);
        syncUI();
        showToast(next === 'hmsms' ? 'Clock: Hours, Minutes, Seconds & ms' : (next === 'hms' ? 'Clock: Hours, Minutes & Seconds' : 'Clock: Hours & Minutes'));
      };
    }
    if ($('btn-fk-bridge')) $('btn-fk-bridge').onclick = () => {
      const cfg = ApolloStore.get().config;
      cfg.fkBridge = !cfg.fkBridge;
      lsSet(LS.FK_BRIDGE, cfg.fkBridge ? '1' : '0');
      syncUI();
      showToast(`FreeKiosk Sleep Dimmer ${cfg.fkBridge ? 'On' : 'Off'}`);
    };

    if ($('btn-import-clip')) $('btn-import-clip').onclick = async () => {
      try {
        const txt = await navigator.clipboard.readText();
        const cfg = ApolloStore.get().config;
        if (ConfigLoader.applyParamString(txt, cfg)) {
          VoiceEngine.invalidateWakeCache();
          if (VoiceEngine.clearProviderAuthQuarantine) VoiceEngine.clearProviderAuthQuarantine();
          WeatherPollutionService.fetchAll();
          CloudGateway.ping(true);
          ApolloStore.setTTSDiag(
            cfg.geminiKey ? 'warn' : 'err',
            cfg.geminiKey
              ? `Voice: Key imported (${ConfigLoader.maskKey(cfg.geminiKey)}) — tap Test Gemini TTS`
              : 'Voice: Config imported (no Gemini key found)',
            'Imported via Clipboard'
          );
          syncUI();
          showToast('Config imported from clipboard');
        } else {
          showToast('Clipboard has no valid key or #key=... string');
        }
      } catch (_) {
        showToast('Clipboard blocked — use URL #key=... once');
      }
    };

    if ($('btn-clear-keys')) $('btn-clear-keys').onclick = () => {
      [LS.GEMINI_KEY, LS.GROQ_KEY, LS.OPENROUTER_KEY, LS.NIM_KEY, LS.CF_ACCOUNT, LS.CF_TOKEN, LS.ZAI_KEY, LS.TAVILY_KEY, LS.EXA_KEY, LS.FIRECRAWL_KEY, LS.GATEWAY_URL, LS.GATEWAY_TOKEN, LS.VOICE_ID, LS.FK_KEY, LS.MACRO_WEBHOOK].forEach((k) => { if (k) lsRemove(k); });
      const cfg = ApolloStore.get().config;
      cfg.geminiKey = ''; cfg.groqKey = ''; cfg.openrouterKey = ''; cfg.nimKey = '';
      cfg.cfAccount = ''; cfg.cfToken = ''; cfg.zaiKey = '';
      cfg.tavilyKey = ''; cfg.exaKey = ''; cfg.firecrawlKey = '';
      cfg.gatewayUrl = ''; cfg.gatewayToken = ''; cfg.voiceId = ''; cfg.fkKey = '';
      if (VoiceEngine.resetProviderBreakers) VoiceEngine.resetProviderBreakers();
      CloudGateway.ping(true);
      VoiceEngine.invalidateWakeCache();
      ApolloStore.setTTSDiag('err', 'Voice: Saved keys cleared — will fall back to browser speechSynthesis', 'Keys cleared');
      syncUI();
      showToast('Saved keys cleared');
    };

    if ($('btn-reconnect-gateway')) $('btn-reconnect-gateway').onclick = async () => {
      const cfg = ApolloStore.get().config;
      if (!cfg.gatewayUrl) {
        showToast(ConfigLoader.lastError || 'No Gateway URL saved — open via #v=...&t=...');
        syncUI();
        return;
      }
      showToast('Reconnecting Gateway…');
      const ok = await CloudGateway.ping(false);
      await ApolloConnectivity.probeOnce();
      if (ok && typeof WeatherPollutionService !== 'undefined') WeatherPollutionService.fetchAll();
      syncUI();
      if (!ok) {
        const err = ApolloStore.get().gateway?.lastError || 'unreachable';
        showToast(`Gateway failed: ${err}`);
      }
    };
    if ($('btn-reset-breakers')) $('btn-reset-breakers').onclick = () => {
      if (VoiceEngine.resetProviderBreakers) VoiceEngine.resetProviderBreakers();
      syncUI();
      showToast('All Omni-Router circuit breakers reset');
    };
    if ($('btn-sync-memory')) $('btn-sync-memory').onclick = async () => {
      const st = ApolloStore.get();
      const okGw = await CloudGateway.syncMemory('both');
      syncUI();
      if (okGw) showToast('Shared memory synced');
      else if (st.gateway?.online && st.gateway?.guest) showToast('Guest Mode: Shared KV Memory & Calendar are owner-only');
      else showToast('Gateway offline — cannot sync memory');
    };
    const scKindGrid = $('studio-sc-kind-grid');
    if (scKindGrid) {
      scKindGrid.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-sc-select]') : null;
        if (!btn) return;
        VoiceEngine.unlockAudio();
        const kind = btn.dataset.scSelect;
        if (kind === 'off') SoundscapeEngine.stop();
        else SoundscapeEngine.start(kind);
        syncUI();
      });
    }
    const scVolDown = $('btn-sc-vol-down');
    if (scVolDown) {
      scVolDown.onclick = () => {
        VoiceEngine.unlockAudio();
        if (SoundscapeEngine.stepVolume) SoundscapeEngine.stepVolume(-10);
        syncUI();
      };
    }
    const scVolUp = $('btn-sc-vol-up');
    if (scVolUp) {
      scVolUp.onclick = () => {
        VoiceEngine.unlockAudio();
        if (SoundscapeEngine.stepVolume) SoundscapeEngine.stepVolume(10);
        syncUI();
      };
    }
    const scFadeGrid = $('studio-sc-fade-grid');
    if (scFadeGrid) {
      scFadeGrid.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-sc-fade]') : null;
        if (!btn) return;
        VoiceEngine.unlockAudio();
        const mins = Number(btn.dataset.scFade);
        if (SoundscapeEngine.setFadeTimer) SoundscapeEngine.setFadeTimer(mins);
        syncUI();
        showToast(mins > 0 ? `Sleep fade timer: ${mins}m` : 'Sleep fade timer: Off');
      });
    }
    const snToggle = $('btn-study-nudge-toggle');
    if (snToggle) {
      snToggle.onclick = () => {
        if (typeof ApolloModes !== 'undefined' && ApolloModes.setStudyNudgeEnabled) {
          const next = ApolloModes.setStudyNudgeEnabled(!ApolloModes.isStudyNudgeEnabled());
          showToast(`Break Nudges: ${next ? 'On' : 'Off'}`);
        }
        syncUI();
      };
    }
    const swToggle = $('btn-sunrise-warmup-toggle');
    if (swToggle) {
      swToggle.onclick = () => {
        if (typeof ApolloModes !== 'undefined' && ApolloModes.setSunriseWarmupEnabled) {
          const next = ApolloModes.setSunriseWarmupEnabled(!ApolloModes.isSunriseWarmupEnabled());
          showToast(`Sunrise Warm-Up: ${next ? 'On (10m)' : 'Off'}`);
        }
        syncUI();
      };
    }
    const memViewer = $('studio-memory-viewer');
    if (memViewer) {
      memViewer.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-studio-mem-del]') : null;
        if (!btn) return;
        const id = Number(btn.dataset.studioMemDel);
        if (Number.isFinite(id) && typeof MasterMemoryEngine !== 'undefined' && MasterMemoryEngine.removeFactById) {
          MasterMemoryEngine.removeFactById(id);
          showToast('Memory deleted');
          syncUI();
        }
      });
    }
    if ($('btn-privacy-diag')) $('btn-privacy-diag').onclick = () => {
      const on = PrivacyEngine.toggle();
      showToast(`Privacy Mode ${on ? 'On' : 'Off'}`);
      syncUI();
    };
    if ($('btn-backup-export')) $('btn-backup-export').onclick = async () => {
      try {
        await navigator.clipboard.writeText(BackupEngine.exportJson());
        showToast('Full Apollo backup copied to clipboard');
      } catch (_) {
        showToast('Clipboard blocked — cannot copy backup');
      }
    };
    if ($('btn-backup-enc')) $('btn-backup-enc').onclick = async () => {
      try {
        const payload = await BackupEngine.exportEncryptedJson('apollo_vault');
        await navigator.clipboard.writeText(payload);
        showToast('Encrypted (.apollo.enc) backup copied');
      } catch (_) {
        showToast('Clipboard blocked — encrypted backup failed');
      }
    };
    if ($('btn-backup-import')) $('btn-backup-import').onclick = async () => {
      try {
        const txt = await navigator.clipboard.readText();
        const ok = BackupEngine.importSmart
          ? await BackupEngine.importSmart(txt, 'apollo_vault')
          : BackupEngine.importJson(txt);
        if (ok) {
          syncUI();
          showToast('Apollo backup restored!');
        } else {
          showToast('Clipboard has no valid Apollo backup JSON or .apollo.enc');
        }
      } catch (_) {
        showToast('Clipboard blocked — paste backup failed');
      }
    };
    if ($('btn-install-voice-pack')) $('btn-install-voice-pack').onclick = () => {
      if (NativeBridge.installVoicePack('en_US-ryan-medium')) {
        showToast('Downloading offline Sherpa Piper voice pack…');
      } else {
        showToast('Voice Pack download requires Apollo Android APK');
      }
    };
    function openStudioCard(card) {
      setOpen(false);
      const stNow = ApolloStore.get();
      if (VoiceEngine.isSleepState(stNow.mode)) {
        stNow.sleep.active = false;
        stNow.sleep.silentOutput = false;
        stNow.sleep.workingSilently = false;
        try { localStorage.removeItem(LS.DEEP_SLEEP); } catch (_) {}
      } else if (stNow.sleep) {
        stNow.sleep.silentOutput = false;
      }
      if (typeof syncScreenDimmer === 'function') syncScreenDimmer();
      ApolloStore.setMode('SPEAKING');
      CardRenderer.show(card);
      requestAnimationFrame(() => {
        const ov = $('active-overlay');
        if (ov) {
          ov.classList.add('interactive', 'visible');
          ov.style.opacity = '1';
          ov.style.pointerEvents = 'auto';
        }
      });
    }
    if ($('btn-open-cog-graph')) $('btn-open-cog-graph').onclick = () => openStudioCard({ type: 'cog_graph' });
    if ($('btn-open-memory')) $('btn-open-memory').onclick = () => openStudioCard({ type: 'memory' });
    if ($('btn-open-skills')) $('btn-open-skills').onclick = () => openStudioCard({ type: 'skills' });
    if ($('btn-open-workflows')) $('btn-open-workflows').onclick = () => openStudioCard({ type: 'workflows' });
    if ($('btn-auto-learn-diag')) $('btn-auto-learn-diag').onclick = () => {
      const on = LoopEngine.toggleAutoLearn();
      syncUI();
      showToast(`Auto-Learn Mode ${on ? 'On' : 'Off'}`);
    };
    if ($('btn-open-digest')) $('btn-open-digest').onclick = () => openStudioCard({ type: 'digest' });

    $('diag-voice-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-voice]');
      if (!btn) return;
      const v = btn.dataset.voice;
      const cfg = ApolloStore.get().config;
      if (v === 'custom') {
        if (!cfg.voiceId) { showToast('Set custom voice via #voice=voice_... or Clipboard'); return; }
      } else {
        cfg.voicePreset = v;
        cfg.voiceId = '';
        lsSet(LS.VOICE_PRESET, v);
        lsRemove(LS.VOICE_ID);
      }
      VoiceEngine.invalidateWakeCache();
      syncUI();
      showToast(`Voice set to ${ConfigLoader.activeVoiceName(cfg)}`);
    });

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('#diag-voice-dsp-grid [data-voice-dsp]');
      if (!btn || !window.ApolloVoiceDSP) return;
      const preset = window.ApolloVoiceDSP.setPreset(btn.dataset.voiceDsp);
      syncUI();
      showToast(`Voice Character: ${preset.label}`);
    });

    $('diag-theme-pack-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-theme-pack]');
      if (!btn) return;
      TimeThemeEngine.setThemePack(btn.dataset.themePack);
      syncUI();
      showToast(`Theme Pack: ${btn.textContent}`);
    });
    if ($('btn-daylight-auto')) {
      $('btn-daylight-auto').onclick = () => {
        const next = !(TimeThemeEngine.getDaylightPaperAuto && TimeThemeEngine.getDaylightPaperAuto());
        TimeThemeEngine.setDaylightPaperAuto(next);
        syncUI();
        showToast(next ? 'Auto Daylight Paper: Sunrise to Sunset' : 'Auto Daylight Paper: Off');
      };
    }
    $('diag-tod-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tod]');
      if (!btn) return;
      TimeThemeEngine.setOverride(btn.dataset.tod);
      syncUI();
    });
    $('diag-clock-style-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-clock-style]');
      if (!btn) return;
      e.stopPropagation();
      const styleId = btn.dataset.clockStyle;
      FlipClockRenderer.setClockStyle(styleId, true);
      syncUI();
      const resolvedLabel = (FlipClockRenderer.getFaceLabel && FlipClockRenderer.getFaceLabel(styleId))
        || (btn.textContent || '').trim()
        || styleId;
      showToast(`Clock face: ${resolvedLabel}`);
    });
    $('diag-clock-face-opts-grid')?.addEventListener('click', (e) => {
      const polBtn = e.target.closest('[data-polar-color]');
      if (polBtn) {
        FlipClockRenderer.setPolarColor(polBtn.dataset.polarColor);
        syncUI();
        showToast(`PolarClock: ${polBtn.textContent}`);
        return;
      }
      const d7Btn = e.target.closest('[data-d7-color]');
      if (d7Btn) {
        e.stopPropagation();
        const color = d7Btn.dataset.d7Color;
        document.body.dataset.d7Color = color;
        if (FlipClockRenderer.setDigital7Color) FlipClockRenderer.setDigital7Color(color);
        syncUI();
        $('diag-clock-face-opts-grid')?.querySelectorAll('[data-d7-color]').forEach((b) => {
          b.classList.toggle('selected', b.dataset.d7Color === color);
        });
        showToast(`Digital-7: ${d7Btn.textContent}`);
        return;
      }
    });

    // Mode & Card Previews (System Tab)
    document.querySelectorAll('[data-preview-state]').forEach((btn) => {
      btn.onclick = () => {
        const target = btn.dataset.previewState;
        setOpen(false);
        if (target === 'AMBIENT_IDLE') {
          if (VoiceEngine.isSleepState(ApolloStore.get().mode)) VoiceEngine.wakeFromDeepSleep(true);
          else VoiceEngine.returnToIdle();
        }
        else if (target === 'BEDSIDE_SLEEP') VoiceEngine.enterBedsideSleep(true);
        else if (target === 'DEEP_SLEEP') VoiceEngine.enterDeepSleep(true);
        else if (target === 'BLACKOUT_SLEEP') VoiceEngine.enterBlackoutSleep(true);
        else if (target === 'MUSIC_MODE') MusicModeRenderer.openAmbient();
        else {
          ApolloStore.setMode(target);
          const tl = $('transcript-line');
          if (tl) tl.textContent =
            target === 'FOLLOW_UP' ? 'Listening for follow-up…' : 'It is 27 degrees and clear in Ahmedabad.';
          $('status-pill')?.classList.toggle('visible', target === 'THINKING');
          UIMotion.syncTargets();
        }
      };
    });

    if ($('btn-test-wx-card')) $('btn-test-wx-card').onclick = () => openStudioCard({ type: 'weather' });
    if ($('btn-test-stopwatch-card')) $('btn-test-stopwatch-card').onclick = () => { StopwatchEngine.start(); openStudioCard({ type: 'stopwatch' }); };
    if ($('btn-test-timer-card')) $('btn-test-timer-card').onclick = () => { startTimer(25 * 60, '25 Minute Focus'); openStudioCard({ type: 'timer' }); };
    if ($('btn-test-alarm-card')) $('btn-test-alarm-card').onclick = () => openStudioCard({ type: 'alarms' });
    if ($('btn-test-pomo-card')) $('btn-test-pomo-card').onclick = () => { PomodoroEngine.start(25, 5, 4, 'Deep Work Pomodoro'); openStudioCard({ type: 'pomodoro' }); };
    if ($('btn-test-task-card')) $('btn-test-task-card').onclick = () => {
      const st = ApolloStore.get();
      if (!st.tasks.length) {
        st.tasks.push({ id: 1, text: 'Review evening schedule', done: false });
        st.tasks.push({ id: 2, text: 'Wind down before 11 PM', done: false });
        ApolloStore.saveTasks();
      }
      openStudioCard({ type: 'tasks' });
    };

    $('diag-sky-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sky]');
      if (!btn) return;
      ApolloStore.get().skyOverride = btn.dataset.sky;
      WeatherPollutionService.renderWidget();
      if (LivingSkyRenderer && LivingSkyRenderer.renderOnce) LivingSkyRenderer.renderOnce();
      syncUI();
    });

    ApolloStore.subscribe((_, topic) => {
      if (open && (topic === 'ttsDiag' || topic === 'micDiag' || topic === 'tod' || topic === 'bridge' || topic === 'gateway' || topic === 'router' || topic === 'soundscape')) {
        scheduleSync();
      }
    });
  }

  return { init, syncUI, setOpen, setActiveTab };
})();

/* =========================================================================
   MODULE 12: BOOTSTRAP & INTERACTION WIRING
   ========================================================================= */

window.addEventListener('DOMContentLoaded', () => {
  if (typeof ApolloBootGuard !== 'undefined' && ApolloBootGuard.boot) {
    ApolloBootGuard.boot();
  }
  window.addEventListener('hashchange', () => {
    ConfigLoader.consumeHash(ApolloStore.get().config, (msg) => {
      showToast(msg || 'Configuration saved & URL scrubbed');
      CloudGateway.ping(false);
      ApolloConnectivity.probeOnce();
      DiagnosticDrawer.syncUI();
    });
  });
  try {
    if (localStorage.getItem('apollo_seen_ver') !== APOLLO_BUILD.version) {
      localStorage.setItem('apollo_seen_ver', APOLLO_BUILD.version);
      setTimeout(() => showToast(`${APOLLO_BUILD.label} ready`), 900);
    }
  } catch (_) {}
  ApolloStore.subscribe((_, topic) => {
    if (topic === 'tasks' || topic === 'reminders' || topic === 'alarms') {
      renderWhisperRail();
      GlanceRail.refresh();
    } else if (topic === 'weather' || topic === 'air') {
      GlanceRail.refresh();
    }
  });
  setInterval(() => GlanceRail.refresh(), 60000);

  // Primary touch triggers (Standby clock gestures + forgiving ambient wake for Android WebView)
  let lastWakeTapAt = 0;
  const triggerManualWake = (e) => {
    const now = Date.now();
    if (now - lastWakeTapAt < 450) return;
    lastWakeTapAt = now;
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    VoiceEngine.unlockAudio();
    VoiceEngine.summonApollo(true);
  };
  const clockStageEl = $('clock-stage');
  if (clockStageEl) {
    let ptrStart = null;
    let longPressTimer = null;
    let longPressed = false;
    clockStageEl.addEventListener('pointerdown', (e) => {
      VoiceEngine.unlockAudio();
      ptrStart = { x: e.clientX, y: e.clientY, t: Date.now() };
      longPressed = false;
      clearTimeout(longPressTimer);
      longPressTimer = setTimeout(() => {
        longPressed = true;
        if (DiagnosticDrawer && DiagnosticDrawer.setOpen) DiagnosticDrawer.setOpen(true);
      }, 600);
    });
    clockStageEl.addEventListener('pointerup', (e) => {
      clearTimeout(longPressTimer);
      if (!ptrStart) return;
      const dx = e.clientX - ptrStart.x;
      const dy = e.clientY - ptrStart.y;
      const dt = Date.now() - ptrStart.t;
      ptrStart = null;
      e.stopPropagation();
      if (longPressed) return;
      if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        FlipClockRenderer.cycleClockFace(dx < 0 ? 1 : -1);
        return;
      }
      if (Math.abs(dx) < 16 && Math.abs(dy) < 16 && dt < 550) {
        FlipClockRenderer.toggleSecondsQuick();
      }
    });
    ['pointercancel', 'pointerleave'].forEach((ev) => {
      clockStageEl.addEventListener(ev, () => { clearTimeout(longPressTimer); ptrStart = null; });
    });
    clockStageEl.addEventListener('click', (e) => e.stopPropagation());
  }
  if ($('btn-wake-top')) $('btn-wake-top').addEventListener('click', triggerManualWake);
  if ($('ambient-layer')) $('ambient-layer').addEventListener('click', (e) => {
    if (e.target.closest('button, a, #clock-stage, #weather-widget, #whisper-alarm-slot, #whisper-tasks-slot, #corner-secret-zone, #mini-pomo-chip, #mini-timer-chip, #mini-sw-chip, #glance-pill, #workflow-pill')) return;
    triggerManualWake(e);
  });
  if ($('weather-widget')) $('weather-widget').onclick = (e) => {
    e.stopPropagation();
    if (!ApolloStore.get().weather) {
      showToast('Refreshing weather…');
      WeatherPollutionService.fetchAll();
      return;
    }
    ApolloStore.setMode('SPEAKING');
    CardRenderer.show({ type: 'weather' });
  };
  // Unlock Web Audio + ensure hands-free wake recognition is running on first user gesture
  let firstGestureDone = false;
  ['pointerdown', 'touchstart', 'click', 'keydown'].forEach((ev) => {
    window.addEventListener(ev, () => {
      VoiceEngine.unlockAudio();
      const dot = $('presence-dot');
      const needsTap = dot && dot.classList.contains('needs-tap');
      if (!firstGestureDone || needsTap) {
        firstGestureDone = true;
        VoiceEngine.resumeIdleListening(true);
      }
    }, { passive: true });
  });

  // Automatically recover speech recognition & weather when Wi-Fi reconnects
  window.addEventListener('online', () => {
    VoiceEngine.resumeIdleListening();
    WeatherPollutionService.fetchAll();
  });

  const miniPomoChip = $('mini-pomo-chip');
  if (miniPomoChip) miniPomoChip.onclick = (e) => {
    e.stopPropagation();
    ApolloStore.setMode('SPEAKING');
    CardRenderer.show({ type: 'pomodoro' });
  };
  if ($('mini-timer-chip')) $('mini-timer-chip').onclick = (e) => {
    e.stopPropagation();
    ApolloStore.setMode('SPEAKING');
    CardRenderer.show({ type: 'timer' });
  };
  const miniSwChip = $('mini-sw-chip');
  if (miniSwChip) miniSwChip.onclick = (e) => {
    e.stopPropagation();
    ApolloStore.setMode('SPEAKING');
    CardRenderer.show({ type: 'stopwatch' });
  };
  if ($('whisper-alarm-slot')) $('whisper-alarm-slot').onclick = (e) => {
    e.stopPropagation();
    ApolloStore.setMode('SPEAKING');
    const stNow = ApolloStore.get();
    if ((stNow.alarms || []).some((a) => a.enabled)) {
      CardRenderer.show({ type: 'alarms' });
    } else {
      CardRenderer.show({ type: 'reminders' });
    }
  };
  if ($('whisper-tasks-slot')) $('whisper-tasks-slot').onclick = () => {
    ApolloStore.setMode('SPEAKING');
    CardRenderer.show({ type: 'tasks' });
  };

  if ($('btn-mute-mic')) $('btn-mute-mic').onclick = () => VoiceEngine.toggleMute();
  if ($('btn-barge-listen')) $('btn-barge-listen').onclick = () => {
    if (ApolloStore.get().mode === 'LISTENING' && VoiceEngine.finishRecordingNow()) return;
    VoiceEngine.summonApollo(true);
  };
  if ($('btn-return-idle')) $('btn-return-idle').onclick = () => {
    if (typeof ApolloInterruptController !== 'undefined') ApolloInterruptController.interrupt('tap_stop');
    VoiceEngine.returnToIdle(true);
  };
  if ($('active-mini-clock')) $('active-mini-clock').onclick = () => {
    if (typeof ApolloInterruptController !== 'undefined') ApolloInterruptController.interrupt('tap_clock');
    VoiceEngine.returnToIdle(true);
  };
  const thinkingStageEl = $('thinking-stage');
  if (thinkingStageEl) {
    thinkingStageEl.addEventListener('click', (e) => {
      const m = ApolloStore.get().mode;
      if (m === 'SPEAKING' || m === 'THINKING') {
        e.stopPropagation();
        if (typeof ApolloInterruptController !== 'undefined') ApolloInterruptController.interrupt('tap_singularity');
        VoiceEngine.returnToIdle(false);
      }
    });
  }
  const singCanvasEl = $('singularity-canvas');
  if (singCanvasEl) {
    singCanvasEl.addEventListener('click', (e) => {
      const m = ApolloStore.get().mode;
      if (m === 'SPEAKING' || m === 'THINKING') {
        e.stopPropagation();
        if (typeof ApolloInterruptController !== 'undefined') ApolloInterruptController.interrupt('tap_singularity');
        VoiceEngine.returnToIdle(false);
      }
    });
  }
  const lwPomoBtn = $('btn-lw-pomo-toggle');
  if (lwPomoBtn) lwPomoBtn.onclick = (e) => { e.stopPropagation(); PomodoroEngine.togglePause(); syncMiniChip(); };
  const lwTimerBtn = $('btn-lw-timer-toggle');
  if (lwTimerBtn) lwTimerBtn.onclick = (e) => {
    e.stopPropagation();
    if (ApolloStore.get().timer.paused) TimerEngine.resume(); else TimerEngine.pause();
    syncMiniChip();
  };
  const lwSwBtn = $('btn-lw-sw-toggle');
  if (lwSwBtn) lwSwBtn.onclick = (e) => { e.stopPropagation(); StopwatchEngine.toggle(); syncMiniChip(); };
  const btnHelp = $('btn-show-help');
  if (btnHelp) btnHelp.onclick = () => {
    ApolloStore.setMode('SPEAKING');
    CardRenderer.show({ type: 'help' });
  };

  if ($('btn-music-exit')) $('btn-music-exit').onclick = () => VoiceEngine.returnToIdle();
  if ($('btn-lyric-minus')) $('btn-lyric-minus').onclick = () => MusicModeRenderer.nudge(-500);
  if ($('btn-lyric-plus')) $('btn-lyric-plus').onclick = () => MusicModeRenderer.nudge(500);
  if ($('btn-lyric-toggle')) $('btn-lyric-toggle').onclick = () => MusicModeRenderer.togglePause();
  if ($('btn-music-wake')) $('btn-music-wake').onclick = () => VoiceEngine.summonApollo(true);

  // Deep Sleep Blackout Curtain: hold 2s on blackout curtain wakes; Bedside Sleep micro-controls handle bedtime cleanly
  let sleepHoldTimer = null;
  let sleepWhisperTimer = null;
  const sleepCurtain = $('sleep-curtain');
  const sleepWhisper = $('sleep-whisper');

  if ($('conn-pill')) {
    $('conn-pill').onclick = async (e) => {
      e.stopPropagation();
      if (ApolloConnectivity.isOffline()) {
        if (!NativeBridge.openNetworkPanel()) CardRenderer.show({ type: 'offline_gate', data: {} });
      } else {
        const s = await ApolloConnectivity.probeOnce();
        showToast(`Connectivity: ${s.replace(/_/g, ' ')}`);
      }
    };
  }
  if ($('btn-quick-sleep')) {
    $('btn-quick-sleep').onclick = (e) => {
      e.stopPropagation();
      VoiceEngine.unlockAudio();
      VoiceEngine.enterDeepSleep(false);
    };
  }
  if ($('btn-sleep-wake')) {
    $('btn-sleep-wake').onclick = (e) => {
      e.stopPropagation();
      VoiceEngine.wakeFromDeepSleep(false);
    };
  }
  if ($('btn-awake-early')) {
    $('btn-awake-early').onclick = (e) => {
      e.stopPropagation();
      VoiceEngine.wakeFromDeepSleep(false, { skipImminentAlarm: true });
    };
  }
  if ($('btn-sleep-bedside')) {
    $('btn-sleep-bedside').onclick = (e) => {
      e.stopPropagation();
      VoiceEngine.enterBedsideSleep(true);
    };
  }
  if ($('btn-sleep-blackout')) {
    $('btn-sleep-blackout').onclick = (e) => {
      e.stopPropagation();
      VoiceEngine.enterBlackoutSleep(true);
    };
  }
  if ($('btn-sleep-sound')) {
    $('btn-sleep-sound').onclick = (e) => {
      e.stopPropagation();
      VoiceEngine.unlockAudio();
      const cur = SoundscapeEngine.getActive();
      const rem = SoundscapeEngine.getTimerRemainingMin ? SoundscapeEngine.getTimerRemainingMin() : 0;
      if (!cur) {
        SoundscapeEngine.start('rain');
        SoundscapeEngine.setFadeTimer(30);
      } else if (cur.id === 'rain' && rem === 30) {
        SoundscapeEngine.setFadeTimer(45);
      } else if (cur.id === 'rain') {
        SoundscapeEngine.start('brown');
        SoundscapeEngine.setFadeTimer(30);
      } else {
        SoundscapeEngine.stop();
      }
      BedsideSleepEngine.syncControls();
    };
  }
  if ($('bedside-alarm-pill')) {
    $('bedside-alarm-pill').onclick = (e) => {
      e.stopPropagation();
      const nextAl = findNextChronologicalAlarm(ApolloStore.get().alarms);
      if (!nextAl) {
        AlarmEngine.add('6:30 AM', 'Morning Alarm');
        BedsideSleepEngine.syncAll();
        showToast('Morning alarm set for 6:30 AM');
      } else {
        VoiceEngine.wakeFromDeepSleep(true).then(() => {
          ApolloStore.setMode('SPEAKING');
          CardRenderer.show({ type: 'alarms' });
        });
      }
    };
  }
  if ($('btn-bedside-set-630')) {
    $('btn-bedside-set-630').onclick = (e) => {
      e.stopPropagation();
      ApolloStore.get().sleep.bedsidePromptPending = false;
      AlarmEngine.add('6:30 AM', 'Morning Alarm');
      BedsideSleepEngine.syncAll();
      showToast('Morning alarm set for 6:30 AM');
    };
  }
  if ($('btn-bedside-set-700')) {
    $('btn-bedside-set-700').onclick = (e) => {
      e.stopPropagation();
      ApolloStore.get().sleep.bedsidePromptPending = false;
      AlarmEngine.add('7:00 AM', 'Morning Alarm');
      BedsideSleepEngine.syncAll();
      showToast('Morning alarm set for 7:00 AM');
    };
  }
  if ($('bedside-agent-dot')) {
    $('bedside-agent-dot').onclick = (e) => {
      e.stopPropagation();
      if ((ApolloStore.get().morningInbox || []).length > 0) {
        VoiceEngine.wakeFromDeepSleep(false);
      }
    };
  }

  let bedsideRevealTimer = null;
  if (sleepCurtain) {
    sleepCurtain.addEventListener('pointerdown', (e) => {
      const curMode = ApolloStore.get().mode;
      if (curMode === 'BEDSIDE_SLEEP' || curMode === 'DEEP_SLEEP') {
        const ctrls = sleepCurtain.querySelector('.bedside-controls');
        if (ctrls) {
          ctrls.classList.add('bright');
          clearTimeout(bedsideRevealTimer);
          bedsideRevealTimer = setTimeout(() => ctrls.classList.remove('bright'), 4000);
        }
        return;
      }
      if (curMode !== 'BLACKOUT_SLEEP') return;
      if (e.target && e.target.closest('button')) return;
      clearTimeout(sleepHoldTimer);
      sleepWhisper?.classList.add('peek');
      clearTimeout(sleepWhisperTimer);
      sleepWhisperTimer = setTimeout(() => sleepWhisper?.classList.remove('peek'), 2200);
      sleepHoldTimer = setTimeout(() => {
        sleepWhisper?.classList.remove('peek');
        VoiceEngine.wakeFromDeepSleep(false);
      }, 2000);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => {
      sleepCurtain.addEventListener(ev, () => clearTimeout(sleepHoldTimer));
    });
  }
  window.addEventListener('keydown', (e) => {
    if (ApolloStore.get().mode !== 'BLACKOUT_SLEEP') return;
    if (e.key === 'Escape' || e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      clearTimeout(sleepHoldTimer);
      clearTimeout(sleepWhisperTimer);
      sleepWhisper?.classList.remove('peek');
      VoiceEngine.wakeFromDeepSleep(false);
    }
  });

  // Never auto-lock into Bedside/Sleep on boot when opened via #link or during the first 60s
  let lastActivityAt = Date.now();
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { lastActivityAt = Date.now(); }, { passive: true }));
  const savedSleepState = lsGet(LS.DEEP_SLEEP);
  if (ConfigLoader.bootedViaLink) {
    try { localStorage.removeItem(LS.DEEP_SLEEP); } catch (_) {}
  } else if (savedSleepState) {
    setTimeout(() => {
      const nowDt = new Date();
      const minNow = nowDt.getHours() * 60 + nowDt.getMinutes();
      const isBedtime = minNow >= (22 * 60 + 30) || nowDt.getHours() < 7;
      const idleLongEnough = (Date.now() - lastActivityAt) >= 60000;
      if (isBedtime && idleLongEnough && ApolloStore.get().mode === 'AMBIENT_IDLE') {
        if (savedSleepState === 'blackout') VoiceEngine.enterBlackoutSleep(true);
        else if (savedSleepState === '1' || savedSleepState === 'deep') VoiceEngine.enterDeepSleep(true);
        else if (savedSleepState === 'bedside') VoiceEngine.enterBedsideSleep(true);
      } else {
        try { localStorage.removeItem(LS.DEEP_SLEEP); } catch (_) {}
      }
    }, 60000);
  }

  // PhoneBox-Inspired Configurable Idle Auto-Dim + First-Tap Wake Guard:
  // When the panel is dimmed after idle, the first tap only wakes/brightens it
  // and never accidentally presses the button underneath.
  let idleDimTimer = null;
  let swallowWakeTap = false;
  let swallowWakeReset = null;
  function getIdleDimMs() {
    const cClock = (typeof CustomLayoutEngine !== 'undefined') ? CustomLayoutEngine.get().clock : null;
    const mins = (cClock && typeof cClock.idleDimMin === 'number') ? cClock.idleDimMin : 4;
    if (mins <= 0) return 0;
    return Math.max(60000, mins * 60000);
  }
  function resetIdleDim() {
    document.body.setAttribute('data-idle-dimmed', 'false');
    clearTimeout(idleDimTimer);
    const delayMs = getIdleDimMs();
    if (!delayMs) return;
    idleDimTimer = setTimeout(() => {
      if (ApolloStore.get().mode === 'AMBIENT_IDLE') {
        document.body.setAttribute('data-idle-dimmed', 'true');
      }
    }, delayMs);
  }
  window.addEventListener('pointerdown', (e) => {
    const dimmed = document.body.getAttribute('data-idle-dimmed') === 'true';
    const drawerEl = $('diag-drawer');
    const drawerOpen = drawerEl && drawerEl.classList.contains('open');
    const alarmEl = $('alarm-ring-overlay');
    const alarmOpen = alarmEl && alarmEl.classList.contains('active');
    if (dimmed && ApolloStore.get().mode === 'AMBIENT_IDLE' && !drawerOpen && !alarmOpen) {
      swallowWakeTap = true;
      clearTimeout(swallowWakeReset);
      swallowWakeReset = setTimeout(() => { swallowWakeTap = false; }, 900);
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      resetIdleDim();
    }
  }, true);
  window.addEventListener('pointerup', (e) => {
    if (!swallowWakeTap) return;
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
  }, true);
  window.addEventListener('click', (e) => {
    if (!swallowWakeTap) return;
    swallowWakeTap = false;
    clearTimeout(swallowWakeReset);
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
  }, true);
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, resetIdleDim, { passive: true }));
  window.addEventListener('apollo:layout-sync', resetIdleDim);
  resetIdleDim();
});
