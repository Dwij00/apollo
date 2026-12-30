# Apollo — Your Voice-Controlled Desk Clock & AI Assistant (v4.6.0)

Apollo turns a browser or dedicated Android tablet into a calm, hands-free desk assistant: a mechanical split-flap clock, live weather and Indian AQI, timers, Pomodoro focus sessions, reminders, tasks, web search, and neural voice — powered by your own **Cloudflare Worker Edge Gateway**.

> **Keep Your Link Private:** Never post your owner setup link (`#v=...&t=...`) in public chats, screenshots, or GitHub issues. If it leaks, rotate `APOLLO_TOKEN` in Cloudflare Worker secrets right away.

---

## Quick Setup

### Step 1: Deploy Your Cloudflare Worker
1. Deploy `cloudflare_worker.js` using `wrangler.toml` as your starting template.
2. Add your secrets via Cloudflare Dashboard or `wrangler secret put`:
   - `APOLLO_TOKEN` (required owner token)
   - `GUEST_TOKEN` (optional memory-isolated friend token)
   - `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`, `ZAI_API_KEY`, `GEMINI_API_KEY` (whichever you use)
   - Optional search: `TAVILY_API_KEY`, `EXA_API_KEY`, `FIRECRAWL_API_KEY`
   - Optional fork CORS override: `ALLOWED_ORIGINS`

### Step 2: Link Your Device (Zero Typing)
Open Apollo with your Worker URL and token after `#` — Apollo saves them locally and removes them from the address bar automatically:

```text
https://YOUR-USERNAME.github.io/apollo/#v=your-worker.workers.dev&t=YOUR_TOKEN&city=Ahmedabad
```

Or copy that parameter string to your clipboard, press **`D`** (or tap the **top-right corner 5 times**), open **System**, and tap **Paste Config from Clipboard**.

### Step 3: Turn On Your Microphone
1. Tap the top-left mic button (or the clock) and tap **Allow** when asked for Microphone permission.
2. Open **System** diagnostics and tap **Test Gemini TTS** to verify Worker voice output.

---

## Things You Can Say to Apollo

- **Wake up:** *"Apollo"* (or tap the mic button)
- **Weather & AQI:** *"Apollo, how's the weather and air quality?"*
- **Change City:** *"Apollo, set city to London"*
- **Timers & Focus:** *"Apollo, set a 10 minute timer"* · *"Apollo, start a Pomodoro"*
- **Reminders & Tasks:** *"Apollo, remind me in 20 minutes to drink water"* · *"Apollo, add task finish homework"*
- **Web Search:** *"Apollo, search for latest news"*
- **Sleep Mode:** *"Apollo, sleep"* *(say **"Apollo, wake up"** or hold the screen for 2 seconds)*
- **Themes:** *"Apollo, night mode"* · *"Apollo, auto theme"*

---

## Quick Settings Menu
Press **`D`** on desktop — or **tap the top-right corner 5 times** on touchscreens — to switch clock faces, themes, voices, soundscapes, view live latency diagnostics, or tap **Clear Saved Keys**.

---

## Dedicated Android Tablet Kiosk (FreeKiosk)
1. Install **FreeKiosk** on your Android tablet.
2. Set **URL to Display** to your Apollo link.
3. Under **Display → Web Media**, enable **2-way audio (intercom) mode** and grant Microphone permission.
4. Save and dock your tablet.
