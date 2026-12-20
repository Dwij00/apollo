# Apollo Desk Assistant — Project Rules

## 1. Target Hardware & Architecture
- **Target Device:** Lenovo Tab M10 HD (2nd Gen, `TB-X306X`), MediaTek Helio P22T, **2 GB RAM**, `1280×800` IPS LCD, Android 10 WebView (Chrome 80–83), plugged in 24/7. Optimize for low RAM, low heat, and smooth 60 FPS stability.
- **Stack:** 100% client-side vanilla HTML/CSS/JS on GitHub Pages (`index.html`, `css/`, `js/`, `sw.js`, `manifest.json`) paired with a Cloudflare Worker Edge Gateway (`cloudflare_worker.js`).
- **Cloudflare Worker Only (Hard v1.0 Cuts):** NEVER add, restore, or reference **Ollama**, **Laptop Bridge**, **Google Calendar**, or **YouTube** embeds/layers anywhere in the repository.

## 2. Chrome 80–83 WebView & Tap-Only UI Rules
- **Forbidden CSS:** Never use `clamp()`, `inset:`, `backdrop-filter`, non-grid flex `gap:`, `:has()`, `color-mix()`, or runtime `oklch()`.
- **Forbidden JS:** Never use `.replaceAll()`, `.at()`, `Object.hasOwn()`, `AbortSignal.timeout()`, or `ctx.shadowBlur`.
- **100% Tap-Only UI:** Zero `<input>` or `<textarea>` elements anywhere in HTML or JS. Use tap buttons, steppers, and URL hash/clipboard config only.
- **Visual Preservation:** Keep the Fliqlo 2-tile clock, Daylight Paper and existing themes, all 5 standby widgets, bottom `#apollo-live-caption`, top-left `#btn-tap-to-talk`, and Singularity Core intact unless explicitly asked to change them.

## 3. Cloudflare Worker & Voice Pipeline Rules
- **Multi-API Routing (Both `/api/ask` and `/api/tts`):** **Gemini is NEVER first.** Keep task-based smart routing across active providers (Groq, OpenRouter, NVIDIA NIM, Cloudflare Workers AI, Gemini as fallback only).
- **Isolated Cooldowns & Timeouts:** Keep `/api/ask` and `/api/tts` cooldown keys separate (`groq_tts`, `gemini_tts` vs `groq`, `gemini`), use manual `AbortController` + `setTimeout` timeouts (12s for LLM, 8s for TTS), expose in `CORS_HEADERS` and emit `X-Apollo-Route`, `X-Apollo-Provider`, and `X-Apollo-Model` on `/api/ask` and `/api/tts`, and never use invalid model IDs (such as `gemini-3.8-flash-tts`).
- **Worker-First Voice & TTS:** Whenever `gatewayUrl` is configured, always route TTS through `CloudGateway.tts(...)` first (never let a stale local `apollo_gemini_key` bypass the Worker). Never fetch missing local audio files like `yes-master.mp3`; cache real Worker TTS audio for `"Yes, master."` and `"One moment."` through `ApolloVoiceDSP`.
- **No Silent Robotic Fallback:** If Worker TTS fails, log the exact HTTP status and error body via `console.warn` before falling back to browser `speechSynthesis`.

## 4. Cross-File Safety & Credit-Saving Rules
- **Zero Null `.classList` Crashes:** Always null-guard DOM lookups before touching `.classList`, `.style`, `.textContent`, or `.onclick` (`if (!el) return;`), and wrap `localStorage` access in `try/catch`.
- **Cross-File ID Hygiene:** Whenever removing or renaming an element ID in `index.html`, search `js/` and `css/` in the same pass and update or remove every reference.
- **Secrets Hygiene:** Never hardcode API keys or tokens anywhere; `cloudflare_worker.js` must read all secrets strictly from `env.*`.
- **Execution Discipline:** Do NOT launch a browser or run automated browser test suites unless explicitly requested. Prefer one cohesive cross-file pass over fragmented edits, and keep summaries brief (changed files + static checks only).
