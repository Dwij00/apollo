# Apollo — System Overview

Apollo is a calm, voice-first, always-on tabletop desk assistant designed for browsers and dedicated tablets. It runs **100% client-side** (no backend required) and combines a Fliqlo-style mechanical split-flap clock, circadian time-of-day themes, live weather & AQI, Pomodoro & timers, voice reminders, YouTube streaming, and Gemini 3.8 TTS.

---

## Project Structure

```text
apollo/
├── index.html                 # Main entry point, standby/active/studio DOM & SVG/meta chrome
├── sw.js                      # Service worker for offline/PWA caching
├── .nojekyll                  # Disables Jekyll processing on GitHub Pages
├── README.md                  # Quick start, URL parameters, voice commands, kiosk & bridge notes
├── apollo_github_readme.md    # Extended GitHub README documentation
├── css/
│   ├── tokens.css             # Design tokens, circadian themes (Daylight Paper / Night), typography
│   ├── clocks.css             # Fliqlo split-flap clock styling, animations, and responsive layout
│   └── studio.css             # Customization Studio drawer, diagnostics, widgets, and active layer UI
└── js/
    ├── 01-config-gateway.js   # URL hash key/config parsing, localStorage persistence, API gateway
    ├── 02-store-layout.js     # State store, layout preferences, theme & circadian mode management
    ├── 03-clocks.js           # Mechanical split-flap clock engine, date strip, and time updates
    ├── 04-singularity.js      # Ambient canvas visuals (living sky, singularity orb, idle dimming)
    ├── 05-voice-stream.js     # Wake-word/speech recognition, Gemini/Groq brain, Gemini 3.8 TTS
    ├── 06-widgets-cards.js    # Weather & AQI, timers, Pomodoro, tasks, reminders, YouTube embed
    └── 07-studio-ui.js        # Customization Studio & Diagnostics drawer UI, controls, and events
```

---

## Architecture & Key Design Principles

- **Zero-Typing, Privacy-First Config:** API keys (`key` for Gemini, `groq` for Groq backup) are read once from the URL hash (`#key=...`) or clipboard, stored in `localStorage`, and immediately scrubbed from the address bar.
- **Modular Vanilla Stack:** Pure HTML, CSS, and ordered ES modules/scripts (`01-` through `07-`) with no build step or framework overhead, deployable directly on GitHub Pages.
- **Three-Layer UI:**
  - **Standby Layer:** Top status strip (date, presence, bridge/workflow/battery/connectivity pills, sleep button), 68% Fliqlo flip clock, and whisper rail.
  - **Active / Singularity Layer:** Voice-first interaction canvas with ambient sky/orb feedback and response cards.
  - **Customization Studio & Diagnostics:** Accessible via the top-left gear button, `D` key, or 5-tap secret zone in the top-right corner.
- **Optional Integrations:**
  - **Laptop Bridge (`apollo_bridge.py`):** Optional local Python bridge (exposed via Cloudflare Tunnel) for YouTube Music media keys, PC controls, and local Ollama AI backup.
  - **Google Calendar:** Optional Apps Script bridge via `cal` / `calsecret` URL parameters.
  - **Android Tablet Kiosk:** Compatible with FreeKiosk (2-way audio + optional REST API backlight control).

---

## Supported URL Setup Parameters

| Parameter | Purpose |
| --- | --- |
| `key` | Google Gemini API key |
| `groq` | Optional Groq API key (backup brain) |
| `voice` | Gemini TTS preset or custom voice ID |
| `city` | City name for Weather & AQI |
| `lat` / `lon` | Exact coordinates override |
| `bridge` / `bkey` | Laptop Extension tunnel URL & token |
| `cal` / `calsecret` | Google Calendar Apps Script bridge |
