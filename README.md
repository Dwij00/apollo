# Apollo — Calm, Voice-First Desk AI Assistant (v4.6.0)

Apollo is a zero-typing, always-on tabletop desk assistant built for Chrome 80–83 Android WebView tablets (such as Lenovo Tab M10 HD, 2 GB RAM, `1280×800`) and desktop browsers. It runs as static vanilla HTML/CSS/JS on GitHub Pages paired with a Cloudflare Worker Edge Gateway (`cloudflare_worker.js`).

> **Security First:** Never commit or paste your owner token (`#t=...`) into chats, screenshots, or public issues. Rotate `APOLLO_TOKEN` immediately in Cloudflare Worker secrets if it is ever exposed. All API keys live strictly in Worker `env.*` secrets.

## Architecture

- **Frontend (GitHub Pages, Zero Build Step):** `index.html`, `css/` (`tokens.css`, `clocks.css`, `studio.css`), `js/` (`01-config-gateway.js` through `07-studio-ui.js`), `sw.js`, and `manifest.json`.
- **Edge Gateway (`cloudflare_worker.js`):** Single key vault, CORS origin allowlist, `owner` vs `guest` roles, per-client guest rate limiting, multi-provider `/api/ask` (Groq, Cloudflare Workers AI, OpenRouter, NVIDIA NIM, Z.ai — Gemini fallback only), chunked `/api/tts` (Groq Orpheus `troy` primary, Gemini fallback), `/api/search`, SSRF-hardened `/api/browse`, and tombstone-aware `/api/memory` KV vault.
- **Hard v1.0 Cuts:** Cloudflare Worker only — no Ollama, no Laptop Bridge, no Google Calendar integration, and no YouTube embeds.

## Quick Start

### 1. Deploy the Cloudflare Worker (`cloudflare_worker.js`)

Use `wrangler.toml` as your template (replace the KV namespace ID placeholder if you want cloud memory sync), then set secrets with `wrangler secret put`:

- Required: `APOLLO_TOKEN`
- Optional guest access: `GUEST_TOKEN` (isolated from owner KV vault)
- Optional CORS override (for forks): `ALLOWED_ORIGINS` (comma-separated origins)
- Providers (set whichever you use): `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`, `ZAI_API_KEY`, `GEMINI_API_KEY`, `TAVILY_API_KEY`, `EXA_API_KEY`, `FIRECRAWL_API_KEY`, `HOME_CITY`

### 2. Connect Your Device (Zero Typing)

Open Apollo with your Worker URL and token after `#` (Apollo saves them to `localStorage` and immediately scrubs the URL bar):

```text
https://YOUR-USERNAME.github.io/apollo/#v=your-worker.workers.dev&t=YOUR_TOKEN&city=Ahmedabad
```

Or copy the config string to your clipboard, open **Apollo Studio** (`D` key or 5 taps in the top-right corner) → **System** → **Paste Config from Clipboard**.

## Supported URL Setup Parameters

| Parameter | Description | Example |
| --- | --- | --- |
| `v` / `gateway` | Cloudflare Worker gateway hostname or HTTPS URL | `v=your-worker.workers.dev` |
| `t` / `gwtoken` | Owner or Guest Worker bearer token | `t=YOUR_TOKEN` |
| `city` | City name for Weather & AQI | `city=Ahmedabad` |
| `lat` / `lon` | Optional coordinates override | `lat=23.0225&lon=72.5714` |
| `voice` | Gemini TTS fallback voice preset | `voice=Charon` |
| `theme` | Initial theme pack (`daylight-paper`, `braun`, `flexoki-dark`, `leica`, `espresso`) | `theme=daylight-paper` |
| `key` / `groq` | Optional standalone BYOK keys when no Worker is linked | `key=AIza...&groq=gsk_...` |

## Everyday Voice Commands

- **Wake:** *"Apollo"* (or tap the top-left mic button / clock)
- **Weather & AQI:** *"Apollo, how's the weather and air quality?"*
- **Change City:** *"Apollo, set city to Mumbai"*
- **Timers & Pomodoro:** *"Apollo, set a 10 minute timer"* · *"Apollo, start a Pomodoro"*
- **Tasks & Reminders:** *"Apollo, add task review notes"* · *"Apollo, remind me in 20 minutes to stretch"*
- **Live Web Search:** *"Apollo, search for latest space news"*
- **Sleep Mode:** *"Apollo, sleep"* (say *"Apollo, wake up"* or hold the screen 2s)
- **Themes:** *"Apollo, night mode"* · *"Apollo, auto theme"*

## Hidden Controls

- **`D` key** or **5 quick taps on the top-right corner** (or top-left gear button): Opens **Apollo Studio** (6 tabs: Clock, Widgets, Core, Theme, Voice, System).
- **Clear Saved Keys:** Inside **System**, tap **Clear Saved Keys** to wipe all tokens and keys from `localStorage`.

## Android Tablet Kiosk (FreeKiosk)

1. Install **FreeKiosk** on your Android tablet.
2. Point **URL to Display** to your Apollo link (use a dedicated token and rotate if exposed).
3. Enable microphone permission and 2-way audio under **Display → Web Media**.
4. *(Optional)* Enable FreeKiosk **REST API** (`8080`) for sleep backlight dimming.
