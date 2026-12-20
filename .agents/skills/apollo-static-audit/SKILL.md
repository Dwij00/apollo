---
name: apollo-static-audit
description: >-
  Run a fast, repeatable PowerShell 5.1 static audit and bug-fix verification
  pass across Apollo (index.html, css/, js/, sw.js, cloudflare_worker.js).
  Use when asked to audit, scan, bug-fix, or verify Apollo against project rules.
---

# Apollo Static Audit & Bug-Fix Runbook

`node` is not assumed to be available on `PATH` on this Windows machine. Use PowerShell 5.1 cmdlets (no `&&`/`||`, no POSIX `grep`/`head`/`tail`).

## Steps

1. **Scan for Forbidden Patterns & Hard Cuts**
   Run across `*.html`, `*.css`, `*.js` (excluding `.git`):
   - CSS: `\bclamp\s*\(`, `(^|[\s;{])inset\s*:`, `backdrop-filter`, `:has\s*\(`, `color-mix\s*\(`, `oklch\s*\(`
   - JS: `\.replaceAll\s*\(`, `\.at\s*\(`, `Object\.hasOwn\s*\(`, `AbortSignal\.timeout\s*\(`, `shadowBlur`
   - UI: `<input\b|<textarea\b`
   - Models & audio: `gemini-3\.8|3\.8\s*TTS`, `yes-master\.mp3|one-moment\.mp3`
   - Hard v1.0 cuts (report separately so stubbed refs aren't confused with active bugs): `\bollama\b`, `laptop.?bridge`, `google\s*calendar|gcal|CALENDAR_URL|CALENDAR_SECRET|/api/calendar`, `\byoutube\b|youtu\.be`

2. **Verify CSS `gap:` Is Grid-Only**
   Search `css\*.css` for `\bgap\s*:` and confirm every hit is inside a `display: grid` rule (not flex).

3. **Check Cross-File DOM ID Hygiene**
   Collect all `id="..."` values from `index.html`, then check every `$('id')` and `getElementById('id')` in `js\*.js`. Ignore IDs created dynamically via `.id = '...'` or `id="..."` template strings; flag and remove dead IDs (e.g., removed layers).

4. **Scan for Unguarded DOM Accesses**
   Search `js\*.js` for `\$\('[^']+'\)\.(classList|style|textContent|onclick|innerHTML|addEventListener|value|disabled)` and ensure lookups are null-guarded.

5. **Verify Worker & TTS Contract**
   - In `cloudflare_worker.js`: confirm `X-Apollo-Route`, `X-Apollo-Provider`, and `X-Apollo-Model` are **both** listed in `CORS_HEADERS` (`Access-Control-Expose-Headers`) **and** emitted on `/api/ask` and `/api/tts` responses.
   - Confirm `fetchWithTimeout` is used for upstream Worker fetches (12s LLM, 8s TTS, bounded timeouts for browse/proxy).
   - In `js/05-voice-stream.js`: confirm that when `gatewayUrl` is configured and `CloudGateway.tts(...)` fails, `synthesizeGeminiTTS` logs and returns immediately (no fallthrough to local `geminiKey`/`groqKey`).
   - Confirm `localStorage` reads/writes are wrapped in `try/catch` and `geminiTtsMemo` enforces its size cap on all write paths.

6. **Summarize & Verify**
   Re-run Step 1 after edits and confirm `0` violations. Run `git diff --stat` and keep the final summary brief (changed files + static check results only).
