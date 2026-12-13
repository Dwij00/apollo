
# Apollo — Calm, Voice-First Desk AI Assistant

Apollo is a single-file, zero-typing desk assistant designed for browsers and dedicated tablets. It combines a mechanical split-flap standby clock, circadian time-of-day themes, live weather & AQI, Pomodoro & timers, voice reminders, YouTube streaming, and Gemini 3.8 TTS—all running **100% client-side** with no backend server.

> **Privacy First:** Your API keys never leave your device. Apollo reads your key once from the URL hash (or clipboard), saves it privately in your browser's `localStorage`, and immediately scrubs it from the address bar. **Never hardcode your API key inside `index.html`.**

## Quick Start (Use in Any Browser — 2 Minutes)

### 1. Get a Free API Key

* **Gemini API Key (Required for AI Brain & Voice):** Go to [Google AI Studio](https://aistudio.google.com/), sign in, and click **Get API key → Create API key** (starts with `AIza...`).
* **Groq API Key (Optional Backup Brain):** Go to [GroqCloud](https://console.groq.com/) and create a free key (starts with `gsk_...`).

### 2. Connect Your Key (Pick Either Method)

#### Method A — One-Time Setup Link (Recommended)

Open Apollo's URL with `#key=` and your Gemini API key appended at the end (no spaces):

```text
[https://YOUR-USERNAME.github.io/apollo/#key=YOUR_GEMINI_API_KEY](https://YOUR-USERNAME.github.io/apollo/#key=YOUR_GEMINI_API_KEY)
```

You can also set your city and optional Groq key in the same link:

```text
[https://YOUR-USERNAME.github.io/apollo/#key=YOUR_GEMINI_API_KEY&groq=YOUR_GROQ_KEY&city=London](https://YOUR-USERNAME.github.io/apollo/#key=YOUR_GEMINI_API_KEY&groq=YOUR_GROQ_KEY&city=London)
```

Once the page loads, Apollo saves your settings locally and automatically removes the key from the URL bar.

#### Method B — Clipboard Import (Zero Typing)

1. Copy your Gemini API key (`AIza...`) to your clipboard.
2. Open Apollo in your browser.
3. Open the hidden **Diagnostics Drawer** by pressing **`D`** on your keyboard (or **tapping the extreme top-right corner 5 times** on touchscreens).
4. Click **Paste Config from Clipboard**.

### 3. Allow Microphone & Test Voice

1. Click the clock (or tap **Listen**) and click **Allow** when your browser asks for Microphone permission.
2. Press **`D`** (or 5-tap the top-right corner) and click **Test Gemini TTS** to verify your API key and voice status.

> **Browser Note:** Chrome and Edge support hands-free `"Apollo"` wake-word listening natively. If you use a privacy browser like Brave that blocks Google's speech service, tap the clock or click **Listen** to speak.

## Host Your Own Copy on GitHub Pages (Free Forever)

1. **Fork** this repository (or create a new **Public** repository and upload `index.html`).
2. Open your repository's **Settings → Pages**.
3. Under **Branch**, select **`main`** and folder **`/ (root)`**, then click **Save**.
4. Wait 1–2 minutes and refresh—your private HTTPS link (`https://YOUR-USERNAME.github.io/REPO-NAME/`) is now live.

## Supported URL Setup Parameters

Combine any of these after `#` separated by `&` (for example: `#key=AIza...&city=Tokyo&voice=Zubenelgenubi`):

| Parameter | Description | Example |
| --- | --- | --- |
| `key` | Your Google Gemini API key | `key=AIzaSy...` |
| `groq` | Optional Groq API key (backup brain) | `groq=gsk_...` |
| `voice` | Gemini TTS preset or custom voice ID | `voice=Zubenelgenubi` or `voice=Charon` |
| `city` | City name for Weather & AQI | `city=Ahmedabad` |
| `lat` / `lon` | Exact coordinates (optional override) | `lat=23.0225&lon=72.5714` |
| `bridge` / `bkey` | Optional Laptop Extension tunnel URL & token | `bridge=https://...&bkey=ap_...` |
| `cal` / `calsecret` | Optional Google Calendar Apps Script bridge | `cal=https://script.google.com/...` |

## Everyday Voice Commands

* **Wake:** *"Apollo"* (or tap the Flip Clock)
* **Weather & AQI:** *"Apollo, how's the weather and air quality?"*
* **Change City:** *"Apollo, set city to Mumbai"*
* **Timers & Pomodoro:** *"Apollo, set a 10 minute timer"* · *"Apollo, start a Pomodoro"*
* **Tasks & Reminders:** *"Apollo, add task review notes"* · *"Apollo, remind me in 20 minutes to stretch"*
* **YouTube Streaming:** *"Apollo, play lo-fi beats on YouTube"* · *"Apollo, close YouTube"*
* **Night Blackout:** *"Apollo, sleep"* (stays dark until you say *"Apollo, wake up"* or hold the screen for 2 seconds)
* **Themes:** *"Apollo, night mode"* · *"Apollo, auto theme"*

## Hidden Controls

* **`D` key** (desktop) or **5 quick taps on the extreme top-right corner** (touch): Opens the **Apollo Diagnostics Drawer** (live TTS status, voice presets, circadian theme preview, clipboard config import, and key reset).
* **Clear Saved Keys:** Inside Diagnostics, tap **Clear Saved Keys** at any time to wipe your keys from `localStorage`.

## Optional: Dedicated Android Tablet Kiosk (FreeKiosk)

1. Install **FreeKiosk** on your Android tablet.
2. In **Settings → General → URL to Display**, paste your one-time setup link (`https://YOUR-USERNAME.github.io/apollo/#key=...`).
3. In **Settings → Display → Web Media**, turn **2-way audio (intercom) mode** **On** and grant Microphone permission.
4. *(Optional for 0% IPS night backlight)* In **Settings → Advanced → REST API**, enable **REST API** (port `8080`) and **Allow Remote Control**.

## Optional: Laptop Extension & Local Ollama Backup (`apollo_bridge.py`)

Apollo works 100% standalone, but you can optionally link a laptop for YouTube Music media keys, PC controls, and local Ollama AI backup:

1. Run `python apollo_bridge.py` on your laptop (zero pip dependencies).
2. In a second terminal, expose it over HTTPS for free: `cloudflared tunnel --url http://localhost:8765`.
3. Open `http://127.0.0.1:8765` on your laptop to auto-generate your combined Apollo link.
