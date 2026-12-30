Do NOT run browser checks or full verification suites. Only edit the specific files needed.

# Apollo v4.0.0 — Full Audit & Improvement Blueprint (`aduitimporvemnt.md`)

**Target IDE Model:** Gemini 4 Helium (Very High reasoning effort)  
**Target Live Build:** Apollo v4.0.0 (`2026-12-14`, modular zero-build vanilla HTML/CSS + ordered JS `01-config-gateway.js` → `07-studio-ui.js` + optional `cloudflare_worker.js`)  
**Primary Hardware Target:** Lenovo Tab M10 HD (2nd Gen, `TB-X306X`, `1280×800`, 2 GB RAM, Android 10 Chrome 80–83 WebView inside FreeKiosk) + Windows laptop desktop browser.

---

## 0. Hard Architectural Guardrails (Must Pass Static Audit)

Before editing any file, enforce every rule below across all changes:

1. **Zero Input Elements:** Do NOT add any `<input>` or `<textarea>` elements anywhere in the UI (100% tap-only controls, steppers, and URL hash / clipboard flows).
2. **Chrome 80–83 WebView CSS Compatibility:** Do NOT use CSS `clamp()`, `inset:`, `backdrop-filter`, or flex `gap:` (use `margin` for flex children or CSS Grid `grid-gap`).
3. **Preserve DOM IDs & Selectors:** Do NOT rename or delete existing DOM IDs or core class hooks (`#weather-widget`, `#btn-open-settings`, `#mode-status-pill`, `#btn-quick-sleep`, `.apollo-card`, etc.) referenced across modules.
4. **Backward-Compatible `localStorage`:** Do NOT rename, wipe, or break existing `localStorage` keys, saved presets (`My Preset 1/2`), or saved memories (`11/100`). Any newly introduced setting fields must safely default when absent.
5. **Defensive DOM Guards:** Guard every `document.getElementById` / `querySelector` result with explicit `if (el)` checks before mutating `.classList`, `.style`, or `.textContent`.
6. **Preserve Working Gateway & Audio Plumbing:** Do NOT break working Cloudflare Worker `/api/tts` fetches, weather/alarm syncing, or Web Audio user-gesture unlock logic.

---

## 1. Execution Priority Matrix

| Priority | Workstream | Primary Files Likely Touched |
| :---: | :--- | :--- |
| **P0** | Security & One-Time Pairing Auth Hardening | `01-config-gateway.js`, `cloudflare_worker.js` (if in repo) |
| **P1** | Critical UI, Ember Nightstand & Layout Collisions | `style.css` / `index.html`, `02-store-layout.js`, `03-clocks.js`, `04-singularity.js`, `06-widgets-cards.js`, `07-studio-ui.js` |
| **P1** | Voice Latency Masking, Turn Hygiene & Soundscape Dedup | `05-voice-stream.js`, `07-studio-ui.js` |
| **P1** | `Auto-Learn` Memory Hygiene Filter | `05-voice-stream.js` (or memory helper module) |
| **P2** | Visual Polish, Copy, Units & Telemetry Clarity | `03-clocks.js`, `06-widgets-cards.js`, `07-studio-ui.js`, `style.css` |
| **P2** | 2 GB RAM Tablet Performance Hardening | `04-singularity.js`, `02-store-layout.js` |

---

## 2. Workstream Details

### Workstream 1 (P0): Security & Gateway Auth Hardening

**Problem observed:** The app currently accepts a permanent owner bearer token via URL hash (`#v=<worker>&t=own_...`). Although the client scrubs the URL bar after saving (`Configuration saved & URL scrubbed`), permanent owner tokens in URLs leak via browser history, screenshots, clipboards, and chat logs.

**Required Implementation:**
1. **Keep URL Hash Scrubbing:** Preserve immediate `history.replaceState` scrubbing on boot in `01-config-gateway.js` so no query/hash credentials linger in the address bar.
2. **Add One-Time Pairing Code Exchange (`#v=<worker>&code=<6-8 char code>`):**
   - In `01-config-gateway.js`: When the URL hash contains `code=` alongside `v=`, call `POST https://<worker>/api/pair` with `{ code }`.
   - On HTTP 200 `{ token }`, save the returned device-scoped token into the existing gateway config storage key, scrub the URL hash immediately, and show toast `Device paired & URL scrubbed`.
   - Keep legacy `#v=...&t=...` support strictly as a fallback so existing setups do not break during migration, but do not encourage permanent owner tokens in new setup links.
3. **Cloudflare Worker Endpoint (only if `cloudflare_worker.js` is in this workspace):**
   - Implement `POST /api/pair` backed by KV: look up `pair:<code>` (5-minute TTL), reject expired/missing codes with `401`, delete the one-time key immediately upon use, and issue/return a device token stored in KV.
   - *(Note for owner outside code: rotate the previously shared `own_...` secret in Cloudflare Worker secrets/KV after deploying.)*

---

### Workstream 2 (P1): Critical UI, Ember Nightstand & Layout Collisions

#### 2.1 Singularity Core Clipping on Open Answer Sheets
- **Problem observed:** Opening the Weather & Air Quality Answer Sheet causes the top border of `.apollo-card` to overlap and clip the bottom half of the Singularity Core orb above it.
- **Fix (`style.css`, `04-singularity.js`, `06-widgets-cards.js`):**
  - Give the Singularity Core container a dedicated top safe-zone when an answer sheet is active, and apply explicit top clearance (`margin-top` or flex/block vertical stacking with fixed header clearance) on the `.apollo-card` sheet wrapper so the card never intersects the orb at `1280×800` or wider desktop viewports.
  - Ensure `z-index` layering keeps the orb container and card cleanly separated without relying on fragile negative margins.

#### 2.2 Ember Nightstand Dark-Mode Leak & Bright Scrollbar
- **Problem observed:** Switching to the **Ember** nightstand clock face turns the canvas pitch black, but `#weather-widget` remains bright cream/light mode, and the Studio drawer displays a bright white native scrollbar.
- **Fix (`style.css`, `02-store-layout.js`, `03-clocks.js`):**
  - Whenever the active clock face is `Ember` (e.g., via a root class/attribute such as `data-clock="ember"` or `body.clock-ember`), force pitch-black / deep-charcoal surfaces and low-glare muted amber/ink text tokens across `#weather-widget`, bottom-left alarm widget, bottom-right focus card, and the top status strip.
  - Ensure the override cleanly reverts when switching away from `Ember` back to `Fliqlo`, `Daylight Paper`, etc.
  - Style the Studio drawer scrollbar using theme CSS variables (`scrollbar-width: thin`, `scrollbar-color`, plus `::-webkit-scrollbar`, `::-webkit-scrollbar-track`, and `::-webkit-scrollbar-thumb`) so no bright white system scrollbar ever appears in dark or Ember modes.

#### 2.3 Empty `Time format:` Toast on Clock-Face Switch
- **Problem observed:** Switching clock faces displays a persistent toast reading `Time format:` with nothing after the colon.
- **Fix (`03-clocks.js`, `07-studio-ui.js`):**
  - Audit all toast invocations triggered when selecting a clock face. Replace the misfired/empty `Time format:` call with `Clock face: <Label>` (e.g., `Clock face: Fliqlo`, `Clock face: PolarClock 3`).
  - Ensure the `12H` / `24H` toggle explicitly passes its resolved label (`Time format: 12H` or `Time format: 24H`) and that all toasts auto-dismiss reliably after their standard timeout.

#### 2.4 Circadian Time-of-Day Manual Override Indicator
- **Problem observed:** At `12:51 AM`, `Afternoon` remained active in Theme Studio without an obvious cue that `Auto` circadian tracking had been manually overridden.
- **Fix (`02-store-layout.js`, `07-studio-ui.js`):**
  - When `Circadian Time-of-Day` is not set to `Auto`, append a subtle `(Manual)` label in the Theme Studio section header (e.g., `CIRCADIAN TIME-OF-DAY · MANUAL`) so the user immediately knows why the theme isn't following wall-clock time.

---

### Workstream 3 (P1): Voice Pipeline, Perceived Latency & Soundscape Consolidation

#### 3.1 Instant Local Web Audio Earcons (Latency Masking)
- **Problem observed:** `POST /api/tts` returns ~79 KB non-streaming audio blobs from `gemini-2.5-flash-preview-tts`, creating noticeable dead air between user utterance and spoken response.
- **Fix (`05-voice-stream.js`):**
  - Add a lightweight `playEarcon(type)` helper using the already-unlocked Web Audio `AudioContext` (pure oscillator + short exponential gain ramp, zero external audio assets):
    - `'wake'`: soft rising two-tone chime (~120 ms, gentle sine wave) when listening begins.
    - `'submit'`: subtle single muted confirmation pulse (~80 ms) when speech ends and the Worker request fires, masking network + TTS synthesis latency.
    - `'error'`: soft low descending tone (~140 ms) on mic/network failure.
  - Respect mute / `Privacy Mode` / Sleep Curtain blackout (suppress earcons when muted or in blackout).

#### 3.2 Turn-Taking & Audio Overlap Hygiene
- **Problem observed:** Rapid taps, barge-in, or dismissing an answer sheet during a slow Worker round-trip can cause stale TTS audio to play late or overlap a newer turn.
- **Fix (`05-voice-stream.js`):**
  - Maintain a single `activeRequestController` (`AbortController`) and `activeAudioSource` / `activeAudioEl` reference.
  - Before starting a new voice request—or whenever the user taps `Standby`, `Mute Mic`, or `Dismiss`—abort any in-flight `fetch`, stop and disconnect any playing audio immediately, and reset visual Singularity state cleanly.

#### 3.3 Single Source of Truth for Rain / Focus Soundscape
- **Problem observed:** Voice Studio has two overlapping rain controls: `Soft Rain` under `FOCUS SOUNDSCAPE` and `Rain Sound: Off` under `MIC, SOUNDSCAPE & VOICE TESTS`.
- **Fix (`07-studio-ui.js`, `05-voice-stream.js`):**
  - Remove the redundant `Rain Sound: Off` button under the test section.
  - Keep `FOCUS SOUNDSCAPE` (`Off`, `Brown Noise`, `Soft Rain`, `Focus Hum`) as the single source of truth, and ensure the quick-action dock `RAIN` toggle reads/writes that exact same state and refreshes the Studio pill active state.

#### 3.4 Human-Readable Microphone Error States
- **Problem observed:** In environments without a microphone, System diagnostics displays raw browser exception text (`Mic: Requested device not found`).
- **Fix (`05-voice-stream.js`, `07-studio-ui.js`):**
  - Map `getUserMedia` errors cleanly:
    - `NotFoundError` / `DevicesNotFoundError` → `No microphone detected`
    - `NotAllowedError` / `PermissionDeniedError` → `Microphone permission blocked`
    - `NotReadableError` → `Microphone busy or unavailable`

---

### Workstream 4 (P1): `Auto-Learn` Memory Hygiene Filter

**Problem observed:** `Auto-Learn` saved `"What are the dates for my exam?"` as a `PROJECT` memory entry. Storing questions pollutes the 100-memory cap and degrades future assistant context.

**Required Implementation (`05-voice-stream.js` or memory engine file):**
1. Add a deterministic `shouldAutoLearnMemory(text)` guard before any `Auto-Learn` write:
   - Trim and normalize whitespace.
   - Reject if length `< 8` characters.
   - Reject if the text ends with `?`.
   - Reject if the lowercased text starts with common interrogative or command prefixes:
     `what `, `when `, `where `, `who `, `whom `, `whose `, `why `, `how `, `is `, `are `, `am `, `was `, `were `, `can `, `could `, `do `, `does `, `did `, `will `, `would `, `should `, `tell me `, `check `, `search `, `find `, `show me `, `set a `, `remind me `.
   - Reject exact case-insensitive duplicates of already stored memories.
2. Do NOT delete or wipe existing stored memories automatically (preserve the user's current `11/100` list).

---

### Workstream 5 (P2): Visual Polish, Copy, Units & Telemetry Clarity

1. **Weather Widget (`#weather-widget`) City Truncation (`06-widgets-cards.js`, `style.css`):**
   - At default `256px` width, `AQI 65 · Satisfactory AHMEDABAD` truncates to `AHM...`.
   - Place the city name cleanly on its own compact sub-line (or beside the temperature header with `text-overflow: ellipsis` only as a last resort) so both `AQI 65 · Satisfactory` and `AHMEDABAD` display completely without clipping.
2. **Next Alarm Countdown Wrapping (`06-widgets-cards.js`, `style.css`):**
   - Wrap the relative countdown (`IN 9M`) in `<span class="alarm-countdown">` with `white-space: nowrap` so `NEXT ALARM · 1:00 AM · IN 9M` never breaks awkwardly right after the middle dot.
3. **Theme Tab Balanced Profile Grid (`07-studio-ui.js`, `style.css`):**
   - Lay out `1-TAP LAYOUT PROFILES` (`Balanced Desk`, `Pure Clock`, `Study Command`, `Nightstand`, `My Preset 1`, `Save 1`, `My Preset 2`, `Save 2` — 8 buttons) in an explicit `display: grid; grid-template-columns: repeat(2, 1fr); grid-gap: 8px;` (or 4 columns on wide drawers) so `Save 2` is never orphaned alone on a bottom row.
4. **Word Clock Grammar (`03-clocks.js`):**
   - Do NOT illuminate `AM` or `PM` inline inside the 11×10 letter matrix (`IT IS TEN TO ONE`, not `IT IS AM TEN TO ONE`). Keep `AM`/`PM` exclusively in the numeric subtitle below the matrix.
5. **Pollutant Units (`06-widgets-cards.js`):**
   - Replace `µg` with `µg/m³` for `PM2.5`, `PM10`, `NO₂`, and `O₃` in the Weather & Air Quality Answer Sheet.
6. **Remove Leaky CSS Selector in UI (`07-studio-ui.js` / `index.html`):**
   - Rename `Answer Sheet (.apollo-card)` to `Answer Sheet` in Widgets Studio.
7. **System Telemetry Fallback (`07-studio-ui.js`):**
   - In `OMNI-ROUTER, PROVIDERS & MCP HOST`, replace raw `Router: — · — · — · Search: —` when telemetry fields are empty with a clean human-readable state (e.g., `Router: Gateway Default · Search: Idle`) while preserving real values whenever the Worker populates them.

---

### Workstream 6 (P2): Lenovo Tab M10 HD (2 GB RAM) Performance Hardening

1. **Cap Singularity Canvas DPR (`04-singularity.js`):**
   - Set canvas backing scale to `Math.min(window.devicePixelRatio || 1, 1.5)` to reduce GPU/RAM overhead on Android 10 WebView.
2. **Strict `requestAnimationFrame` Lifecycle (`04-singularity.js`):**
   - Cancel and stop the `requestAnimationFrame` loop whenever:
     - The Singularity orb is hidden (`Hidden When Idle` and currently idle),
     - Sleep Curtain blackout is active, or
     - `document.hidden === true` (`visibilitychange` listener).
   - Resume cleanly only when the orb becomes visible again.
3. **Overlap-Safe Polling (`01-config-gateway.js` / `06-widgets-cards.js`):**
   - Guard periodic weather and alarm fetches with an in-flight boolean flag so slow tablet networks never stack concurrent requests, and skip non-essential weather refreshes while `document.hidden === true`.

---

## 3. Static Self-Audit Checklist (Before Finishing)

Confirm all items by inspecting your edited code (do **not** launch a browser or test runner):

- [ ] Zero `<input>` or `<textarea>` tags added.
- [ ] Zero `clamp(`, `inset:`, `backdrop-filter`, or flex `gap:` added in CSS.
- [ ] Every modified DOM query is guarded with `if (el)`.
- [ ] All existing DOM IDs and `localStorage` keys remain intact and backward-compatible.
- [ ] `Ember` mode darkens `#weather-widget`, alarm/focus cards, top strip, and drawer scrollbars, and reverts cleanly on other clock faces.
- [ ] `.apollo-card` has clean top clearance below Singularity Core.
- [ ] Clock switch toasts show the actual clock face name; `12H`/`24H` toasts show `12H`/`24H`.
- [ ] `Auto-Learn` rejects questions (`?` and interrogative prefixes).
- [ ] `04-singularity.js` caps DPR at `1.5` and cancels `requestAnimationFrame` when hidden/idle.
- [ ] Reply concisely listing only the modified files and confirming each workstream.
