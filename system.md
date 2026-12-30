# Apollo — System Overview (v4.6.0)

Apollo is a calm, voice-first, always-on tabletop desk assistant targeting Chrome 80–83 Android WebView tablets (Lenovo Tab M10 HD, 2 GB RAM, `1280×800`) and desktop browsers. It pairs a zero-build vanilla HTML/CSS/JS frontend on GitHub Pages with a Cloudflare Worker Edge Gateway (`cloudflare_worker.js`).

---

## Project Structure

```text
apollo/
├── index.html                 # Entry point, CSP header, standby/active/studio DOM
├── manifest.json              # PWA manifest
├── sw.js                      # Network-First service worker (apollo-shell-v4.6.0)
├── cloudflare_worker.js       # Edge Gateway v4.6.0 (/api/status, /ask, /tts, /search, /browse, /memory)
├── wrangler.toml              # Cloudflare Worker deployment template (no secrets)
├── .nojekyll                  # Disables Jekyll processing on GitHub Pages
├── README.md                  # Setup, Worker deployment, URL parameters, and commands
├── apollo_github_readme.md    # Quick-start README guide
├── css/
│   ├── tokens.css             # Design tokens, circadian themes (Daylight Paper / Night), typography
│   ├── clocks.css             # 6-face clock suite styling and responsive layout
│   └── studio.css             # Customization Studio drawer, diagnostics, widgets, active overlay
└── js/
    ├── 01-config-gateway.js   # APOLLO_BUILD, ApolloDiagLog, ConfigLoader, CloudGateway, BootGuard
    ├── 02-store-layout.js     # Reactive Store (+ tombstones), CustomLayoutEngine, Memory, Themes
    ├── 03-clocks.js           # 6-face always-on clock engine and anti-burn-in drift
    ├── 04-singularity.js      # Ambient canvas visuals and thinking animations
    ├── 05-voice-stream.js     # InterruptController, Wake-word, STT, Router, Worker-first TTS
    ├── 06-widgets-cards.js    # Weather & CPCB NAQI, timers, Pomodoro, tasks, reminders, sleep
    └── 07-studio-ui.js        # 6-tab Studio & Diagnostics UI, latency metrics, hotkeys
```

---

## Architecture & Guardrails

- **Cloudflare Worker Only:** All API secrets reside in Worker `env.*`. No Ollama, Laptop Bridge, Google Calendar, or YouTube embeds.
- **Worker-First Routing:** Both `/api/ask` and `/api/tts` route across active providers with **Gemini strictly last (fallback only)** and isolated cooldown keys (`groq_tts`/`gemini_tts` vs `groq`/`gemini`).
- **Voice & TTS Truthfulness:** Worker TTS runs Groq Orpheus (`troy`) first with sentence-boundary chunking up to 1,800 characters and falls back to Gemini (`gemini-2.5-flash-preview-tts`) using the selected Studio preset. Actual provider/model/voice headers (`X-Apollo-Route`, `X-Apollo-Provider`, `X-Apollo-Model`, `X-Apollo-Voice`) are emitted and displayed.
- **Sync Integrity:** `/api/memory` merges updates using `deletedIds` tombstones (30-day TTL, 250 cap per bucket) and monotonic `rev` counters so deletions propagate across devices.
- **Chrome 80–83 & Tap-Only UI:** Zero forbidden CSS/JS features, grid-only `gap:`, and zero `<input>`/`<textarea>` elements.

---

## Supported URL Setup Parameters

| Parameter | Purpose |
| --- | --- |
| `v` / `gateway` | Cloudflare Worker gateway hostname or HTTPS URL |
| `t` / `gwtoken` | Owner or Guest Worker token |
| `city` | City name for Weather & AQI |
| `lat` / `lon` | Optional coordinates override |
| `voice` | Gemini TTS fallback voice preset |
| `theme` | Initial theme pack |
| `key` / `groq` | Optional standalone BYOK keys (used only when no Worker is linked) |
