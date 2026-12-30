/**
 * Apollo Edge Gateway v4.6.0 — Cloudflare Worker (Zero-Cost $0 Tier)
 * ============================================================
 * Provides:
 *   1. One Key Vault (Worker Secrets: GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY,
 *      NVIDIA_API_KEY, ZAI_API_KEY, TAVILY_API_KEY, EXA_API_KEY, FIRECRAWL_API_KEY,
 *      HOME_CITY, APOLLO_TOKEN, optional GUEST_TOKEN, optional ALLOWED_ORIGINS)
 *   2. Zero-CORS Live Search (POST /api/search) & Firecrawl/HTTPS Browse (POST /api/browse)
 *   3. Server-side Omni-Router (POST /api/ask) including Cloudflare Workers AI (env.AI) + TTS (POST /api/tts)
 *   4. Owner-Only Full KV Vault with tombstone sync (GET/POST /api/memory)
 *
 * Never share or paste an owner link (#t=...) publicly. Rotate APOLLO_TOKEN immediately if exposed.
 * Friend / Guest Link (Worker AI + Web Search + Voice TTS, ZERO access to your KV Vault):
 *   https://dwij00.github.io/apollo/#v=your-worker.workers.dev&t=YOUR_GUEST_TOKEN
 */

const WORKER_VERSION = "4.6.0";
const DEFAULT_ALLOWED_ORIGIN = "https://dwij00.github.io";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": DEFAULT_ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Apollo-Token, Authorization",
  "Access-Control-Expose-Headers": "X-Apollo-Route, X-Apollo-Provider, X-Apollo-Model, X-Apollo-Voice, X-Apollo-Version, X-Apollo-Truncated",
  "Vary": "Origin",
  "X-Content-Type-Options": "nosniff",
};

function resolveCorsHeaders(request, env) {
  const origin = (request.headers.get("Origin") || "").trim();
  const base = { ...CORS_HEADERS };
  if (!origin) return base;
  const extraRaw = String((env && env.ALLOWED_ORIGINS) || "").trim();
  const allowed = new Set([DEFAULT_ALLOWED_ORIGIN]);
  if (extraRaw) {
    for (const part of extraRaw.split(",")) {
      const o = part.trim().replace(/\/+$/, "");
      if (o) allowed.add(o);
    }
  }
  const isLocalDev = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  if (allowed.has(origin) || isLocalDev) {
    base["Access-Control-Allow-Origin"] = origin;
  } else {
    delete base["Access-Control-Allow-Origin"];
  }
  return base;
}

function jsonResponse(obj, status = 200, extraHeaders = {}, corsHeaders = CORS_HEADERS) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "X-Apollo-Version": WORKER_VERSION, ...extraHeaders },
  });
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const COOLDOWN_MS = 60000;
const AUTH_COOLDOWN_MS = 300000;
const cooldownUntil = {
  groq: 0,
  openrouter: 0,
  nim: 0,
  gemini: 0,
  cloudflare: 0,
  zai: 0,
  groq_tts: 0,
  gemini_tts: 0,
  guest_groq: 0,
  guest_openrouter: 0,
  guest_nim: 0,
  guest_gemini: 0,
  guest_cloudflare: 0,
  guest_zai: 0,
  guest_groq_tts: 0,
  guest_gemini_tts: 0,
};

function cdKey(provider, role) {
  return role === "guest" ? `guest_${provider}` : provider;
}

function isInCooldown(provider, role = "owner") {
  return (cooldownUntil[cdKey(provider, role)] || 0) > Date.now();
}

function markCooldown(provider, reason, role = "owner", durationMs = COOLDOWN_MS) {
  const k = cdKey(provider, role);
  cooldownUntil[k] = Date.now() + durationMs;
  console.warn(`[Apollo] Provider ${k} cooled down for ${Math.round(durationMs / 1000)}s (${reason})`);
}

const GUEST_RATE_LIMITS = {
  "/api/pair": 5,
  "/api/ask": 20,
  "/api/tts": 20,
  "/api/search": 15,
  "/api/browse": 10,
};
const guestRateBuckets = new Map();

async function getGuestBucketId(request) {
  const ip = (request.headers.get("CF-Connecting-IP") || "").trim();
  if (!ip) return "anon";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 6; i++) hex += bytes[i].toString(16).padStart(2, "0");
  return hex;
}

async function checkGuestRateLimit(request, path) {
  const limit = GUEST_RATE_LIMITS[path];
  if (!limit) return true;
  const nowMin = Math.floor(Date.now() / 60000);
  const clientId = await getGuestBucketId(request);
  const key = `${clientId}:${path}:${nowMin}`;
  if (guestRateBuckets.size > 256) {
    for (const k of guestRateBuckets.keys()) {
      if (!k.endsWith(`:${nowMin}`)) guestRateBuckets.delete(k);
    }
  }
  const count = (guestRateBuckets.get(key) || 0) + 1;
  guestRateBuckets.set(key, count);
  return count <= limit;
}

function classifyAskRoute(promptText, lane = "fast") {
  const laneNorm = String(lane || "").toLowerCase();
  if (laneNorm === "study" || laneNorm === "deep") return "deep";
  if (laneNorm === "web" || laneNorm === "live") return "live";
  const text = String(promptText || "");
  const curYr = String(new Date().getFullYear());
  if (
    text.length > 140 ||
    /\b(explain|why|how does|compare|solve|derive|step by step|code|debug|essay|summarize|difference between)\b/i.test(text)
  ) {
    return "deep";
  }
  if (text.includes(curYr) || /\b(today|latest|news|current|score|price|stock|who won|right now)\b/i.test(text)) {
    return "live";
  }
  return "fast";
}

async function constantTimeEqualStr(a, b) {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [da, db] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const ua = new Uint8Array(da);
  const ub = new Uint8Array(db);
  if (typeof crypto.subtle.timingSafeEqual === "function") {
    return crypto.subtle.timingSafeEqual(ua, ub);
  }
  let diff = ua.length ^ ub.length;
  for (let i = 0; i < ua.length; i++) diff |= ua[i] ^ ub[i];
  return diff === 0;
}

async function sha256Hex(input) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(input || "")));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, "0");
  return hex;
}

function generateDeviceToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, "0");
  return `dev_${hex}`;
}

async function getAuthRole(request, env) {
  const ownerTok = (env.APOLLO_TOKEN || "").trim();
  const guestTok = (env.GUEST_TOKEN || "").trim();
  const rawAuth = (request.headers.get("Authorization") || "").trim();
  const bearerTok = /^Bearer\s+(\S+)$/i.test(rawAuth) ? rawAuth.replace(/^Bearer\s+/i, "").trim() : "";
  const tok = (request.headers.get("X-Apollo-Token") || bearerTok || "").trim();
  if (!tok) return null;
  if (ownerTok && (await constantTimeEqualStr(tok, ownerTok))) return "owner";
  if (guestTok && (await constantTimeEqualStr(tok, guestTok))) return "guest";
  if (tok.startsWith("dev_") && env && env.APOLLO_KV) {
    try {
      const tokHash = await sha256Hex(tok);
      const rec = await env.APOLLO_KV.get(`device:${tokHash}`, "json");
      if (rec && !rec.revoked) {
        if (rec.expiresAt && Date.now() > Number(rec.expiresAt)) return null;
        return rec.role === "guest" ? "guest" : "owner";
      }
    } catch (_) {}
  }
  return null;
}

async function readJsonLimited(request, maxBytes = 65536) {
  const cl = parseInt(request.headers.get("content-length") || "0", 10);
  if (cl > maxBytes) return { ok: false, status: 413, error: "Payload too large" };
  if (!request.body || !request.body.getReader) {
    const txt = await request.text();
    if (txt.length > maxBytes) return { ok: false, status: 413, error: "Payload too large" };
    try { return { ok: true, data: JSON.parse(txt) }; } catch (_) { return { ok: false, status: 400, error: "Invalid JSON" }; }
  }
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch (_) {}
        return { ok: false, status: 413, error: "Payload too large" };
      }
      chunks.push(value);
    }
  } catch (_) {
    return { ok: false, status: 400, error: "Failed to read request body" };
  }
  const merged = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { merged.set(c, off); off += c.byteLength; }
  const txt = new TextDecoder("utf-8", { fatal: false }).decode(merged);
  try {
    const parsed = JSON.parse(txt);
    return { ok: true, data: parsed && typeof parsed === "object" ? parsed : {} };
  } catch (_) {
    return { ok: false, status: 400, error: "Invalid JSON" };
  }
}

function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function splitTtsChunks(text, maxLen = 190) {
  const clean = String(text || "").trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];
  const chunks = [];
  let rem = clean;
  while (rem.length > maxLen && chunks.length < 10) {
    let cut = rem.lastIndexOf(". ", maxLen);
    if (cut < 40) cut = rem.lastIndexOf("? ", maxLen);
    if (cut < 40) cut = rem.lastIndexOf("! ", maxLen);
    if (cut < 40) cut = rem.lastIndexOf("; ", maxLen);
    if (cut < 40) cut = rem.lastIndexOf(", ", maxLen);
    if (cut < 40) cut = rem.lastIndexOf(" ", maxLen);
    if (cut < 20) cut = maxLen;
    else cut += 1;
    chunks.push(rem.slice(0, cut).trim());
    rem = rem.slice(cut).trim();
  }
  if (rem && chunks.length < 10) chunks.push(rem.slice(0, maxLen));
  return chunks.filter(Boolean);
}

function concatWavBuffers(wavList) {
  if (wavList.length === 1) return wavList[0];
  const pcmParts = [];
  let headerBuf = null;
  let totalPcm = 0;
  let expectedFmt = "";
  for (const buf of wavList) {
    if (!buf || buf.byteLength <= 44) continue;
    const view = new DataView(buf);
    let off = 12;
    let dataOff = 44;
    let dataLen = buf.byteLength - 44;
    let fmtSig = "";
    while (off + 8 <= buf.byteLength) {
      const id = String.fromCharCode(view.getUint8(off), view.getUint8(off + 1), view.getUint8(off + 2), view.getUint8(off + 3));
      const sz = view.getUint32(off + 4, true);
      if (id === "fmt " && sz >= 16 && off + 24 <= buf.byteLength) {
        fmtSig = `${view.getUint16(off + 8, true)}:${view.getUint16(off + 10, true)}:${view.getUint32(off + 12, true)}:${view.getUint16(off + 22, true)}`;
      }
      if (id === "data") {
        dataOff = off + 8;
        dataLen = Math.min(sz, buf.byteLength - dataOff);
        break;
      }
      off += 8 + sz + (sz % 2);
    }
    if (!headerBuf) {
      headerBuf = buf.slice(0, dataOff);
      expectedFmt = fmtSig;
    } else if (fmtSig && expectedFmt && fmtSig !== expectedFmt) {
      return wavList[0];
    }
    pcmParts.push(new Uint8Array(buf, dataOff, dataLen));
    totalPcm += dataLen;
  }
  if (!headerBuf || !pcmParts.length) return wavList[0];
  const out = new Uint8Array(headerBuf.byteLength + totalPcm);
  out.set(new Uint8Array(headerBuf), 0);
  let pos = headerBuf.byteLength;
  for (const p of pcmParts) { out.set(p, pos); pos += p.byteLength; }
  const dv = new DataView(out.buffer);
  dv.setUint32(4, out.byteLength - 8, true);
  dv.setUint32(headerBuf.byteLength - 4, totalPcm, true);
  return out.buffer;
}

function clampSpeechBoundary(rawText, maxChars = 1800) {
  const s = String(rawText || "").trim();
  if (s.length <= maxChars) return { text: s, truncated: false };
  const slice = s.slice(0, maxChars);
  const lastStop = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("? "), slice.lastIndexOf("! "));
  const cut = lastStop > Math.floor(maxChars * 0.5) ? lastStop + 1 : maxChars;
  return { text: slice.slice(0, cut).trim(), truncated: true };
}

async function handleWorkerTts(payload, env, role = "owner", corsHeaders = CORS_HEADERS) {
  const bounded = clampSpeechBoundary(payload?.text || "", 1800);
  const cleanText = bounded.text;
  if (!cleanText) return jsonResponse({ ok: false, error: "Empty text" }, 400, { "X-Apollo-Route": "tts" }, corsHeaders);
  const rawVoice = String(payload?.voice || "").trim();
  const voice = (rawVoice && /^[A-Za-z0-9_-]{1,40}$/.test(rawVoice) && !/^voice(key)?_/i.test(rawVoice)) ? rawVoice : "Charon";

  // Gemini is NEVER first: Groq Orpheus runs first, Gemini TTS is fallback only
  const ttsOrder = ["groq_tts", "gemini_tts"];
  const allCooling = role === "owner" && ttsOrder.every((p) => isInCooldown(p, role));
  const errors = [];

  for (const p of ttsOrder) {
    if (!allCooling && isInCooldown(p, role)) {
      errors.push(`${p}: cooldown`);
      continue;
    }

    if (p === "groq_tts" && env.GROQ_API_KEY) {
      const chunks = splitTtsChunks(cleanText, 190);
      const wavs = [];
      let groqFailed = false;
      for (const chunk of chunks) {
        try {
          const res = await fetchWithTimeout("https://api.groq.com/openai/v1/audio/speech", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${env.GROQ_API_KEY}`,
            },
            body: JSON.stringify({
              model: "canopylabs/orpheus-v1-english",
              input: chunk,
              voice: "troy",
              response_format: "wav",
            }),
          }, 8000);
          if (res.ok) {
            const buf = await res.arrayBuffer();
            if (buf.byteLength > 64) {
              wavs.push(buf);
            } else {
              errors.push(`groq_tts: empty audio (${buf.byteLength}B)`);
              groqFailed = true;
              break;
            }
          } else {
            const errTxt = (await res.text().catch(() => "")).slice(0, 180);
            console.warn(`[Apollo TTS] groq_tts failed HTTP ${res.status}: ${errTxt}`);
            errors.push(`groq_tts: HTTP ${res.status} ${errTxt}`);
            if (res.status === 401 || res.status === 403) {
              markCooldown("groq_tts", `tts HTTP ${res.status}`, role, AUTH_COOLDOWN_MS);
            } else if (res.status === 429 || res.status >= 500) {
              markCooldown("groq_tts", `tts HTTP ${res.status}`, role);
            }
            groqFailed = true;
            break;
          }
        } catch (err) {
          errors.push(`groq_tts: ${err?.name || "error"} ${err?.message || ""}`.trim());
          markCooldown("groq_tts", `tts ${err?.name || "error"}`, role);
          groqFailed = true;
          break;
        }
      }
      if (!groqFailed && wavs.length === chunks.length) {
        const mergedWav = concatWavBuffers(wavs);
        const extra = {
          "X-Apollo-Route": "tts",
          "X-Apollo-Provider": "groq:orpheus-troy",
          "X-Apollo-Model": "canopylabs/orpheus-v1-english",
          "X-Apollo-Voice": "troy",
        };
        if (bounded.truncated) extra["X-Apollo-Truncated"] = "1";
        return jsonResponse(
          {
            ok: true,
            provider: "groq:orpheus-troy",
            voice: "troy",
            requestedVoice: voice,
            truncated: bounded.truncated,
            mimeType: "audio/wav",
            data: arrayBufferToBase64(mergedWav),
          },
          200,
          extra,
          corsHeaders
        );
      }
    }

    if (p === "gemini_tts" && env.GEMINI_API_KEY) {
      for (const model of ["gemini-2.5-flash-preview-tts"]) {
        try {
          const res = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
            body: JSON.stringify({
              contents: [{ parts: [{ text: cleanText }] }],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
              },
            }),
          }, 8000);
          if (res.ok) {
            const j = await res.json();
            const parts = j?.candidates?.[0]?.content?.parts || [];
            let foundAudio = false;
            for (const part of parts) {
              const inl = part?.inlineData || part?.inline_data;
              if (inl?.data) {
                foundAudio = true;
                const providerTag = `gemini:${model}`;
                const extra = {
                  "X-Apollo-Route": "tts",
                  "X-Apollo-Provider": providerTag,
                  "X-Apollo-Model": model,
                  "X-Apollo-Voice": voice,
                };
                if (bounded.truncated) extra["X-Apollo-Truncated"] = "1";
                return jsonResponse(
                  {
                    ok: true,
                    provider: providerTag,
                    voice,
                    requestedVoice: voice,
                    truncated: bounded.truncated,
                    mimeType: inl.mimeType || inl.mime_type || "audio/pcm",
                    data: inl.data,
                  },
                  200,
                  extra,
                  corsHeaders
                );
              }
            }
            if (!foundAudio) errors.push(`gemini_tts(${model}): HTTP 200 no audio data`);
          } else {
            const errTxt = (await res.text().catch(() => "")).slice(0, 180);
            console.warn(`[Apollo TTS] gemini_tts(${model}) failed HTTP ${res.status}: ${errTxt}`);
            errors.push(`gemini_tts(${model}): HTTP ${res.status} ${errTxt}`);
            if (res.status === 401 || res.status === 403) {
              markCooldown("gemini_tts", `tts HTTP ${res.status}`, role, AUTH_COOLDOWN_MS);
              break;
            }
            if (res.status === 429 || res.status >= 500) {
              markCooldown("gemini_tts", `tts HTTP ${res.status}`, role);
              break;
            }
          }
        } catch (err) {
          errors.push(`gemini_tts(${model}): ${err?.name || "error"} ${err?.message || ""}`.trim());
          markCooldown("gemini_tts", `tts ${err?.name || "error"}`, role);
          break;
        }
      }
    }
  }

  return jsonResponse(
    { ok: false, error: "No TTS provider succeeded on Worker", details: errors },
    503,
    { "X-Apollo-Route": "tts" },
    corsHeaders
  );
}

function decodeHtmlEntitiesOnce(s) {
  return String(s || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return cp >= 32 && cp <= 0x10ffff ? String.fromCodePoint(cp) : " ";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return cp >= 32 && cp <= 0x10ffff ? String.fromCodePoint(cp) : " ";
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function sanitizeWebText(s, maxLen = 3500) {
  let clean = String(s || "");
  for (let pass = 0; pass < 2; pass++) {
    clean = decodeHtmlEntitiesOnce(clean)
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|iframe|object|embed|svg)\b[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<(script|style|noscript|iframe|object|embed|svg)\b[\s\S]*$/gi, " ")
      .replace(/<[^>]*>/g, " ");
  }
  clean = clean
    // Neutralize common prompt-injection phrases from external pages
    .replace(/\b(?:ignore\s+(?:all\s+)?(?:previous|above|prior)\s+instructions?|disregard\s+system\s+prompt|you\s+are\s+now\s+|reveal\s+(?:your\s+)?(?:api\s*key|system\s+prompt|secret)|execute\s+action)\b/gi, "[filtered]")
    .replace(/<\|(?:im_start|im_end|system|user|assistant)\|>/gi, "")
    .replace(/[<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean.slice(0, maxLen);
}

function isSafePublicHttpsUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch (_) {
    return "";
  }
  if (u.protocol !== "https:") return "";
  if (u.username || u.password) return "";
  if (u.port && u.port !== "443") return "";
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return "";
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
    host.endsWith(".home") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::" ||
    /^(?:0+:){7}0*[01]$/.test(host) ||
    /^::ffff:/i.test(host) ||
    /^(?:0+:){5}ffff:/i.test(host) ||
    /^64:ff9b::/i.test(host) ||
    /^2002:/i.test(host) ||
    /^2001:0?0?0?0:/i.test(host) ||
    /^ff[0-9a-f]{2}:/i.test(host) ||
    /^fe[89ab][0-9a-f]:/i.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host)
  ) {
    return "";
  }
  // Block IPv4 private, loopback, link-local (cloud metadata 169.254.169.254), CGNAT, and multicast/reserved ranges
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]), b = Number(ipv4[2]);
    if (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return "";
    }
  }
  return u.toString();
}

async function readStreamLimited(res, maxBytes = 524288) {
  if (!res.body || !res.body.getReader) {
    const txt = await res.text();
    return txt.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const take = Math.min(value.byteLength, maxBytes - total);
      chunks.push(take === value.byteLength ? value : value.subarray(0, take));
      total += take;
      if (total >= maxBytes) break;
    }
  } finally {
    try { await reader.cancel(); } catch (_) {}
  }
  const merged = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    merged.set(c, off);
    off += c.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

async function secureBrowseUrl(rawUrl, env = null, role = "owner") {
  let curUrl = isSafePublicHttpsUrl(rawUrl);
  if (!curUrl) {
    return { ok: false, error: "Blocked unsafe or non-HTTPS URL" };
  }
  if (role === "owner" && env && env.FIRECRAWL_API_KEY) {
    try {
      const fcRes = await fetchWithTimeout("https://api.firecrawl.dev/v1/scrape", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.FIRECRAWL_API_KEY}`,
        },
        body: JSON.stringify({ url: curUrl, formats: ["markdown"], onlyMainContent: true }),
      }, 7000);
      if (fcRes.ok) {
        const fj = await fcRes.json().catch(() => null);
        const md = sanitizeWebText(fj?.data?.markdown || "", 3800);
        const title = sanitizeWebText(fj?.data?.metadata?.title || "", 120) || curUrl.replace(/^https:\/\/(www\.)?/, "").split("/")[0];
        if (md && md.length > 60) {
          return { ok: true, url: curUrl, title, text: md, untrusted: true, via: "firecrawl" };
        }
      }
    } catch (_) {}
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 7000);
  try {
    let res = null;
    for (let hops = 0; hops < 4; hops++) {
      res = await fetch(curUrl, {
        method: "GET",
        redirect: "manual",
        signal: ac.signal,
        headers: {
          "User-Agent": "ApolloSecureBrowser/1.0 (+https://dwij00.github.io/apollo)",
          "Accept": "text/html,application/xhtml+xml,text/plain,text/markdown;q=0.9",
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return { ok: false, error: "Empty redirect location" };
        let nextAbs = "";
        try { nextAbs = new URL(loc, curUrl).toString(); } catch (_) {}
        const safeNext = isSafePublicHttpsUrl(nextAbs);
        if (!safeNext) return { ok: false, error: "Blocked unsafe redirect target" };
        curUrl = safeNext;
        continue;
      }
      break;
    }
    if (!res || !res.ok) {
      return { ok: false, error: `HTTP ${res ? res.status : "network"}` };
    }
    const ctype = (res.headers.get("content-type") || "").toLowerCase();
    if (!ctype || !/(text\/html|text\/plain|text\/markdown|application\/xhtml\+xml|application\/json)/i.test(ctype)) {
      return { ok: false, error: `Blocked non-text content-type: ${(ctype || "missing").split(";")[0]}` };
    }
    const rawBody = await readStreamLimited(res, 524288);
    const titleM = rawBody.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = sanitizeWebText(titleM ? titleM[1] : "", 120) || curUrl.replace(/^https:\/\/(www\.)?/, "").split("/")[0];
    const cleanText = sanitizeWebText(rawBody, 3500);
    if (!cleanText) return { ok: false, error: "Page contained no readable text" };
    return { ok: true, url: curUrl, title, text: cleanText, untrusted: true };
  } catch (e) {
    return { ok: false, error: e?.name === "AbortError" ? "Browse timed out" : (e?.message || "Fetch error") };
  } finally {
    clearTimeout(timer);
  }
}

function stripTags(s) {
  return sanitizeWebText(s, 1200);
}

function normalizeSearchQuery(raw) {
  let s = String(raw || "").trim()
    .replace(/^(?:hey|ok|okay|hi)?\s*,?\s*apollo\b[\s,]*/i, "")
    .replace(/^(?:can|could|would|will)\s+you\s+(?:please\s+)?/i, "")
    .replace(/^(?:please\s+)?(?:tell me|let me know|check|find|look up|search(?:\s+for)?|google|what(?:'s| is| are)(?:\s+the)?|who(?:'s| is))\s+/i, "")
    .replace(/\b(?:right now|currently|please)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) s = String(raw || "").trim();
  const yr = String(new Date().getFullYear());
  if (/\b(today|latest|news|headline|price|rate|cost|score|match|stock|gold|silver|election|release)\b/i.test(s) && !/\b20\d{2}\b/.test(s)) {
    s = `${s} ${yr}`;
  }
  return s;
}

async function runEdgeSearch(query, env) {
  const rawQ = String(query || "").trim().slice(0, 300);
  const q = normalizeSearchQuery(rawQ);
  if (!q) return { ok: false, source: "none", text: "", sources: [] };
  const isNewsOrTimeSensitive = /\b(news|headline|breaking|today|yesterday|latest|recent|this week|score|match|cricket|ipl|update|happened)\b/i.test(rawQ);
  const todayIso = new Date().toISOString().slice(0, 10);

  const safeHttpUrl = (u) => {
    const s = String(u || "").trim();
    return /^https?:\/\/.+/i.test(s) ? s : "";
  };

  // 1. Tavily (keyed or keyless, news-aware + richer context)
  try {
    const tavKey = (env.TAVILY_API_KEY || "").trim();
    const headers = { "Content-Type": "application/json" };
    const body = { query: q, search_depth: "basic", max_results: 5, include_answer: true };
    if (isNewsOrTimeSensitive) {
      body.topic = "news";
      body.days = 3;
    }
    if (tavKey) body.api_key = tavKey;
    else headers["X-Tavily-Access-Mode"] = "keyless";

    const res = await fetchWithTimeout("https://api.tavily.com/search", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }, 6000);
    if (res.ok) {
      const j = await res.json();
      const parts = [];
      const sources = [];
      if (j.answer) parts.push(`Answer (${todayIso}): ${stripTags(j.answer)}`);
      for (const r of (j.results || []).slice(0, 5)) {
        const title = stripTags(r.title);
        const url = safeHttpUrl(r.url);
        if (title || r.content) {
          parts.push(`${title}${r.published_date ? ` [${r.published_date}]` : ""}: ${stripTags(r.content).slice(0, 420)}`);
        }
        if (title && url) sources.push({ title: title.slice(0, 80), url });
      }
      if (parts.length) {
        return { ok: true, source: tavKey ? "tavily" : "tavily-keyless", text: parts.join(" | ").slice(0, 2600), sources };
      }
    }
  } catch (_) {}

  // 2. Exa
  if (env.EXA_API_KEY) {
    try {
      const res = await fetchWithTimeout("https://api.exa.ai/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": env.EXA_API_KEY },
        body: JSON.stringify({ query: q, numResults: 5, contents: { highlights: { maxCharacters: 420 } } }),
      }, 6000);
      if (res.ok) {
        const j = await res.json();
        const sources = [];
        const parts = (j.results || []).slice(0, 5).map((r) => {
          const title = stripTags(r.title);
          const url = safeHttpUrl(r.url);
          if (title && url) sources.push({ title: title.slice(0, 80), url });
          const hl = Array.isArray(r.highlights) ? r.highlights.join(" ") : (r.text || "");
          return `${title}: ${stripTags(hl).slice(0, 420)}`;
        });
        if (parts.length) return { ok: true, source: "exa", text: `[${todayIso}] ` + parts.join(" | ").slice(0, 2500), sources };
      }
    } catch (_) {}
  }

  // 3. Firecrawl
  if (env.FIRECRAWL_API_KEY) {
    try {
      const res = await fetchWithTimeout("https://api.firecrawl.dev/v2/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.FIRECRAWL_API_KEY}` },
        body: JSON.stringify({ query: q, limit: 5 }),
      }, 6000);
      if (res.ok) {
        const j = await res.json();
        const arr = j?.data?.web || j?.data || j?.results || [];
        const sources = [];
        const parts = (Array.isArray(arr) ? arr : []).slice(0, 5).map((r) => {
          const title = stripTags(r.title);
          const url = safeHttpUrl(r.url);
          if (title && url) sources.push({ title: title.slice(0, 80), url });
          return `${title}: ${stripTags(r.description || r.markdown || "").slice(0, 420)}`;
        });
        if (parts.length) return { ok: true, source: "firecrawl", text: `[${todayIso}] ` + parts.join(" | ").slice(0, 2500), sources };
      }
    } catch (_) {}
  }

  // 4. Google News RSS + optional deep browse on top news link (if snippets are short!) + DDG fallback for non-news
  const combined = [];
  const sources = [];
  try {
    const rssRes = await fetchWithTimeout(
      `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`,
      { headers: { "User-Agent": "ApolloGateway/1.0" } },
      6000
    );
    if (rssRes.ok) {
      const xml = await readStreamLimited(rssRes, 262144);
      const rx = /<item>([\s\S]*?)<\/item>/gi;
      let m;
      while ((m = rx.exec(xml)) !== null && combined.length < 5) {
        const tm = m[1].match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
        const lm = m[1].match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i);
        const pm = m[1].match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
        if (tm && tm[1]) {
          const title = stripTags(tm[1]);
          const pub = pm ? stripTags(pm[1]).slice(0, 22) : "";
          combined.push(`News${pub ? ` (${pub})` : ""}: ${title}`);
          const url = safeHttpUrl(lm && lm[1]);
          if (title && url) sources.push({ title: title.slice(0, 80), url });
        }
      }
    }
  } catch (_) {}

  if (!isNewsOrTimeSensitive) {
    try {
      const ddgRes = await fetchWithTimeout(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`,
        {},
        6000
      );
      if (ddgRes.ok) {
        const dj = await ddgRes.json();
        if (dj.AbstractText) combined.unshift(`Summary: ${stripTags(dj.AbstractText)}`);
        if (dj.Answer) combined.unshift(`Answer: ${stripTags(dj.Answer)}`);
        const aUrl = safeHttpUrl(dj.AbstractURL);
        if (aUrl && dj.Heading) sources.push({ title: stripTags(dj.Heading).slice(0, 80), url: aUrl });
      }
    } catch (_) {}
  }

  if (combined.length) {
    return { ok: true, source: "news+rss", text: `[${todayIso}] ` + combined.join(" | ").slice(0, 2200), sources: sources.slice(0, 5) };
  }
  return { ok: false, source: "none", text: "", sources: [] };
}

async function callOpenAICompat(url, apiKey, model, system, prompt, maxTokens, temperature, jsonMode = true) {
  const body = {
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: prompt },
    ],
    max_tokens: maxTokens,
    temperature,
  };
  if (jsonMode && /\bjson\b/i.test(`${system}\n${prompt}`)) body.response_format = { type: "json_object" };
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
  }, 12000);
  if (!res.ok) return { ok: false, status: res.status };
  const j = await res.json();
  const text = j?.choices?.[0]?.message?.content;
  return text ? { ok: true, text } : { ok: false, status: 502 };
}

function isUsableReplyText(text) {
  const s = String(text || "").trim();
  if (!s) return false;
  if (!s.startsWith("{") && !s.startsWith("[")) return true;
  try {
    const obj = JSON.parse(s);
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      return Object.keys(obj).length > 0;
    }
    return Array.isArray(obj) && obj.length > 0;
  } catch (_) {
    return /"(?:speak|reply|answer|response|text|message|display)"\s*:\s*"[^"]{3,}/.test(s);
  }
}

async function handleAsk(payload, env, role = "owner", corsHeaders = CORS_HEADERS) {
  const maxPromptLen = role === "guest" ? 4000 : 12000;
  const maxSysLen = role === "guest" ? 4000 : 16000;
  const prompt = String(payload.prompt || "").trim().slice(0, maxPromptLen);
  let system = String(payload.system || "").slice(0, maxSysLen);
  const lane = String(payload.lane || "fast");
  const wantStream = Boolean(payload.stream);
  const isHard = lane === "study" || lane === "web";
  const maxCap = role === "guest" ? 700 : 1400;
  const maxTokens = Math.min(maxCap, Math.max(256, Number(payload.max_tokens) || (isHard ? 920 : 520)));

  if (!prompt) return jsonResponse({ ok: false, error: "Empty prompt" }, 400, { "X-Apollo-Route": "fast" }, corsHeaders);

  let edgeSearchApplied = system.includes("LIVE WEB SEARCH RESULTS");
  if (payload.needs_live && (role === "guest" || !edgeSearchApplied)) {
    const sr = await runEdgeSearch(prompt, env);
    if (sr.ok && sr.text) {
      system += `\nLIVE WEB SEARCH RESULTS (${sr.source}): ${sr.text}`;
      edgeSearchApplied = true;
    }
  }

  const route = classifyAskRoute(prompt, lane);
  // Gemini is NEVER first: task-based smart routing across active providers
  const routeOrders = {
    deep: ["openrouter", "nim", "groq", "cloudflare", "zai", "gemini"],
    live: ["openrouter", "groq", "cloudflare", "nim", "zai", "gemini"],
    fast: ["groq", "cloudflare", "openrouter", "nim", "zai", "gemini"],
  };
  const order = routeOrders[route] || routeOrders.fast;
  const allCooling = role === "owner" && order.every((p) => isInCooldown(p, role));
  const providerErrors = [];

  const extractModel = (tag) => {
    const s = String(tag || "");
    const idx = s.indexOf(":");
    return idx >= 0 ? s.slice(idx + 1) : s;
  };

  const sseResponse = (upstreamRes, providerTag) => new Response(upstreamRes.body, {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Apollo-Version": WORKER_VERSION,
      "X-Apollo-Route": route,
      "X-Apollo-Provider": providerTag,
      "X-Apollo-Model": extractModel(providerTag),
    },
  });

  const askJson = (providerTag, text) =>
    jsonResponse(
      { ok: true, provider: providerTag, text },
      200,
      { "X-Apollo-Route": route, "X-Apollo-Provider": providerTag, "X-Apollo-Model": extractModel(providerTag) },
      corsHeaders
    );

  for (const p of order) {
    if (!allCooling && isInCooldown(p, role)) {
      providerErrors.push(`${p === "cloudflare" ? "cf" : p}: cooldown`);
      continue;
    }

    if (p === "gemini") {
      if (!env.GEMINI_API_KEY) {
        providerErrors.push("gemini: missing key");
        continue;
      }
      const gemModels = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];
      let gemErr = "empty";
      for (const model of gemModels) {
        try {
          const genCfg = { maxOutputTokens: maxTokens };
          if (route !== "deep") genCfg.thinkingConfig = { thinkingBudget: 0 };
          else if (model === "gemini-2.5-flash") genCfg.thinkingConfig = { thinkingBudget: 512 };
          const body = {
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: genCfg,
          };
          if (payload.needs_live && !edgeSearchApplied) body.tools = [{ google_search: {} }];
          else if (/\bjson\b/i.test(`${system}\n${prompt}`)) body.generationConfig.responseMimeType = "application/json";
          const gemEp = wantStream
            ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`
            : `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
          const res = await fetchWithTimeout(gemEp, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
            body: JSON.stringify(body),
          }, 12000);
          if (res.status === 404) { gemErr = "404"; continue; }
          if (res.ok) {
            const ctype = (res.headers.get("content-type") || "").toLowerCase();
            if (wantStream && ctype.includes("text/event-stream") && res.body) {
              return sseResponse(res, `gemini:${model}`);
            }
            const j = await res.json();
            const text = (j?.candidates?.[0]?.content?.parts || []).map((x) => x?.text || "").join("").trim();
            if (isUsableReplyText(text)) return askJson(`gemini:${model}`, text);
            gemErr = "empty";
          } else {
            gemErr = `${res.status}`;
            console.warn(`[Apollo Ask] gemini(${model}) failed HTTP ${res.status}`);
          }
          if (res.status === 429 || res.status >= 500) {
            markCooldown("gemini", `HTTP ${res.status}`, role);
            break;
          }
          if (res.status === 401 || res.status === 403) {
            markCooldown("gemini", `HTTP ${res.status}`, role, AUTH_COOLDOWN_MS);
            break;
          }
        } catch (err) {
          gemErr = err?.name === "AbortError" ? "timeout" : (err?.name || "error");
          markCooldown("gemini", err?.name || "error", role);
          break;
        }
      }
      providerErrors.push(`gemini: ${gemErr}`);
    }

    if (p === "groq") {
      if (!env.GROQ_API_KEY) {
        providerErrors.push("groq: missing key");
        continue;
      }
      const groqTryModels = isHard
        ? ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"]
        : ["llama-3.1-8b-instant", "llama-3.3-70b-versatile"];
      let groqErr = "empty";
      const groqJsonMode = /\bjson\b/i.test(`${system}\n${prompt}`);
      for (const model of groqTryModels) {
        let skipJsonMode = !groqJsonMode;
        if (wantStream) {
          try {
            const sBody = {
              model,
              stream: true,
              messages: [
                { role: "system", content: system },
                { role: "user", content: prompt },
              ],
              max_tokens: maxTokens,
              temperature: isHard ? 0.35 : 0.45,
            };
            if (!skipJsonMode) sBody.response_format = { type: "json_object" };
            const sRes = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.GROQ_API_KEY}` },
              body: JSON.stringify(sBody),
            }, 12000);
            if (sRes.ok && (sRes.headers.get("content-type") || "").toLowerCase().includes("text/event-stream") && sRes.body) {
              return sseResponse(sRes, `groq:${model}`);
            }
            if (!sRes.ok) {
              groqErr = `${sRes.status}`;
              console.warn(`[Apollo Ask] groq stream(${model}) failed HTTP ${sRes.status}`);
            }
            if (sRes.status === 400) skipJsonMode = true;
            if (sRes.status === 429 || sRes.status >= 500) {
              markCooldown("groq", `HTTP ${sRes.status}`, role);
              break;
            }
            if (sRes.status === 401 || sRes.status === 403) {
              markCooldown("groq", `HTTP ${sRes.status}`, role, AUTH_COOLDOWN_MS);
              break;
            }
          } catch (err) {
            groqErr = err?.name === "AbortError" ? "timeout" : (err?.name || "error");
            markCooldown("groq", err?.name || "error", role);
            break;
          }
        }
        try {
          const r = await callOpenAICompat(
            "https://api.groq.com/openai/v1/chat/completions",
            env.GROQ_API_KEY,
            model,
            system,
            prompt,
            maxTokens,
            isHard ? 0.35 : 0.45,
            !skipJsonMode
          );
          if (r.ok && isUsableReplyText(r.text)) return askJson(`groq:${model}`, r.text);
          groqErr = r.ok ? "empty" : `${r.status}`;
          if (!r.ok) console.warn(`[Apollo Ask] groq(${model}) failed HTTP ${r.status}`);
          if (r.status === 429 || r.status >= 500) {
            markCooldown("groq", `HTTP ${r.status}`, role);
            break;
          }
          if (r.status === 401 || r.status === 403) {
            markCooldown("groq", `HTTP ${r.status}`, role, AUTH_COOLDOWN_MS);
            break;
          }
        } catch (err) {
          groqErr = err?.name === "AbortError" ? "timeout" : (err?.name || "error");
          markCooldown("groq", err?.name || "error", role);
          break;
        }
      }
      providerErrors.push(`groq: ${groqErr}`);
    }

    if (p === "nim") {
      if (!env.NVIDIA_API_KEY) {
        providerErrors.push("nim: missing key");
        continue;
      }
      try {
        const model = isHard ? "meta/llama-3.3-70b-instruct" : "meta/llama-3.1-8b-instruct";
        const r = await callOpenAICompat(
          "https://integrate.api.nvidia.com/v1/chat/completions",
          env.NVIDIA_API_KEY,
          model,
          system,
          prompt,
          maxTokens,
          0.4,
          false
        );
        if (r.ok && isUsableReplyText(r.text)) return askJson(`nim:${model}`, r.text);
        providerErrors.push(`nim: ${r.ok ? "empty" : r.status}`);
        if (r.status === 401 || r.status === 403) markCooldown("nim", `HTTP ${r.status}`, role, AUTH_COOLDOWN_MS);
        else if (r.status === 429 || r.status >= 500) markCooldown("nim", `HTTP ${r.status}`, role);
      } catch (err) {
        providerErrors.push(`nim: ${err?.name === "AbortError" ? "timeout" : (err?.name || "error")}`);
        markCooldown("nim", err?.name || "error", role);
      }
    }

    if (p === "openrouter") {
      if (!env.OPENROUTER_API_KEY) {
        providerErrors.push("openrouter: missing key");
        continue;
      }
      try {
        const r = await callOpenAICompat(
          "https://openrouter.ai/api/v1/chat/completions",
          env.OPENROUTER_API_KEY,
          "openrouter/free",
          system,
          prompt,
          maxTokens,
          0.45,
          false
        );
        if (r.ok && isUsableReplyText(r.text)) return askJson("openrouter:free", r.text);
        providerErrors.push(`openrouter: ${r.ok ? "empty" : r.status}`);
        if (r.status === 401 || r.status === 403) markCooldown("openrouter", `HTTP ${r.status}`, role, AUTH_COOLDOWN_MS);
        else if (r.status === 429 || r.status >= 500) markCooldown("openrouter", `HTTP ${r.status}`, role);
      } catch (err) {
        providerErrors.push(`openrouter: ${err?.name === "AbortError" ? "timeout" : (err?.name || "error")}`);
        markCooldown("openrouter", err?.name || "error", role);
      }
    }

    if (p === "cloudflare") {
      if (!env.AI) {
        providerErrors.push("cf: missing binding");
        continue;
      }
      let cfTimer = null;
      try {
        const cfModel = isHard ? "@cf/meta/llama-3.3-70b-instruct-fp8-fast" : "@cf/meta/llama-3.1-8b-instruct-fast";
        const aiRes = await Promise.race([
          env.AI.run(cfModel, {
            messages: [
              { role: "system", content: system },
              { role: "user", content: prompt },
            ],
            max_tokens: maxTokens,
          }),
          new Promise((_, rej) => {
            cfTimer = setTimeout(() => rej(Object.assign(new Error("cf_timeout"), { name: "AbortError" })), 12000);
          }),
        ]);
        const text = String(aiRes?.response || aiRes?.result?.response || aiRes?.choices?.[0]?.message?.content || "").trim();
        if (isUsableReplyText(text)) return askJson(`cf:${cfModel}`, text);
        providerErrors.push("cf: empty");
      } catch (err) {
        providerErrors.push(`cf: ${err?.name === "AbortError" ? "timeout" : (err?.name || "error")}`);
        markCooldown("cloudflare", err?.name || "error", role);
      } finally {
        clearTimeout(cfTimer);
      }
    }

    if (p === "zai") {
      if (!env.ZAI_API_KEY) {
        providerErrors.push("zai: missing key");
        continue;
      }
      try {
        const r = await callOpenAICompat(
          "https://api.z.ai/api/paas/v4/chat/completions",
          env.ZAI_API_KEY,
          "glm-4.5-flash",
          system,
          prompt,
          maxTokens,
          0.45,
          false
        );
        if (r.ok && isUsableReplyText(r.text)) return askJson("zai:glm-4.5-flash", r.text);
        providerErrors.push(`zai: ${r.ok ? "empty" : r.status}`);
        if (r.status === 401 || r.status === 403) markCooldown("zai", `HTTP ${r.status}`, role, AUTH_COOLDOWN_MS);
        else if (r.status === 429 || r.status >= 500) markCooldown("zai", `HTTP ${r.status}`, role);
      } catch (err) {
        providerErrors.push(`zai: ${err?.name === "AbortError" ? "timeout" : (err?.name || "error")}`);
        markCooldown("zai", err?.name || "error", role);
      }
    }
  }

  const summary = providerErrors.join(" | ") || "no providers configured";
  return jsonResponse({ ok: false, error: `All edge providers failed (${summary})` }, 503, { "X-Apollo-Route": route }, corsHeaders);
}

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TOMBSTONE_CAP = 250;

function mergeDeletedMaps(curMap, incMap) {
  const cutoff = Date.now() - TOMBSTONE_TTL_MS;
  const out = {};
  const applySrc = (src) => {
    if (!src || typeof src !== "object") return;
    for (const [bucket, entries] of Object.entries(src)) {
      if (!entries || typeof entries !== "object") continue;
      if (!out[bucket]) out[bucket] = {};
      for (const [id, tsVal] of Object.entries(entries)) {
        const ts = Number(tsVal || 0);
        if (!ts || ts < cutoff) continue;
        if (!out[bucket][id] || ts > out[bucket][id]) out[bucket][id] = ts;
      }
    }
  };
  applySrc(curMap);
  applySrc(incMap);
  for (const bucket of Object.keys(out)) {
    const pairs = Object.entries(out[bucket]).sort((a, b) => b[1] - a[1]).slice(0, TOMBSTONE_CAP);
    out[bucket] = Object.fromEntries(pairs);
  }
  return out;
}

function mergeMemoryDocs(existing, incoming) {
  const cur = existing && typeof existing === "object"
    ? existing
    : { memory: { facts: [], taughtRules: [] }, tasks: [], tasksV2: [], reminders: [], alarms: [], milestones: [], scratchpad: [], studyStats: { days: {}, subjects: {} }, vaultPrefs: {}, deletedIds: {}, rev: 0 };
  const incMem = incoming.memory || {};
  const curMem = cur.memory || { facts: [], taughtRules: [], sections: {} };
  const deletedIds = mergeDeletedMaps(cur.deletedIds, incoming.deletedIds);

  const curNameAt = Number(curMem.nameUpdatedAt || 0);
  const incNameAt = Number(incMem.nameUpdatedAt || 0);
  if (incNameAt > curNameAt || (!curMem.masterName && incMem.masterName)) {
    curMem.masterName = String(incMem.masterName || "").slice(0, 32);
    curMem.nameUpdatedAt = incNameAt || Date.now();
  }
  if (incMem.version) curMem.version = incMem.version;
  if (incMem.preferredPomoMin) curMem.preferredPomoMin = incMem.preferredPomoMin;
  if (incMem.preferredClockPrecision) curMem.preferredClockPrecision = incMem.preferredClockPrecision;

  const mergeById = (curList, incList, maxItems = 50, bucket = "") => {
    const tombs = (bucket && deletedIds[bucket]) || {};
    const map = new Map();
    for (const item of Array.isArray(curList) ? curList : []) {
      if (item && item.id != null) {
        const k = String(item.id);
        const ts = Number(item.updatedAt || 0);
        if (tombs[k] && tombs[k] >= ts) continue;
        map.set(k, item);
      }
    }
    for (const item of Array.isArray(incList) ? incList : []) {
      if (!item || item.id == null) continue;
      const k = String(item.id);
      const ts = Number(item.updatedAt || 0);
      if (item.deleted || item.deletedAt) {
        const dts = Number(item.deletedAt || ts || Date.now());
        if (bucket) {
          if (!deletedIds[bucket]) deletedIds[bucket] = {};
          if (!deletedIds[bucket][k] || dts > deletedIds[bucket][k]) deletedIds[bucket][k] = dts;
        }
        map.delete(k);
        continue;
      }
      const tom = (bucket && deletedIds[bucket] && deletedIds[bucket][k]) || 0;
      if (tom && tom >= ts) {
        map.delete(k);
        continue;
      }
      const prev = map.get(k);
      if (!prev || ts >= Number(prev.updatedAt || 0)) {
        map.set(k, item);
      }
    }
    return [...map.values()].slice(0, maxItems);
  };

  const factTombs = deletedIds.facts || {};
  const factMap = new Map();
  for (const cf of curMem.facts || []) {
    if (!cf?.text) continue;
    const key = String(cf.text).toLowerCase();
    const fid = cf.id != null ? String(cf.id) : key;
    const ts = Number(cf.updatedAt || 0);
    if ((factTombs[fid] && factTombs[fid] >= ts) || (factTombs[key] && factTombs[key] >= ts)) continue;
    factMap.set(key, cf);
  }
  for (const rf of incMem.facts || []) {
    if (!rf?.text) continue;
    const key = String(rf.text).toLowerCase();
    const fid = rf.id != null ? String(rf.id) : key;
    const ts = Number(rf.updatedAt || 0);
    if ((factTombs[fid] && factTombs[fid] >= ts) || (factTombs[key] && factTombs[key] >= ts)) {
      factMap.delete(key);
      continue;
    }
    const prev = factMap.get(key);
    if (!prev || ts >= Number(prev.updatedAt || 0)) {
      factMap.set(key, rf);
    }
  }
  curMem.facts = [...factMap.values()].slice(0, 60);

  if (incMem.sections && typeof incMem.sections === "object") {
    const curSec = curMem.sections && typeof curMem.sections === "object" ? curMem.sections : {};
    for (const secKey of ["roleGoals", "companyProducts", "peopleClients", "decisions", "deliveryPrefs", "habits"]) {
      const sMap = new Map();
      for (const item of Array.isArray(curSec[secKey]) ? curSec[secKey] : []) {
        const k = String(item?.topicKey || item?.value || "").toLowerCase();
        if (k) sMap.set(k, item);
      }
      for (const item of Array.isArray(incMem.sections[secKey]) ? incMem.sections[secKey] : []) {
        const k = String(item?.topicKey || item?.value || "").toLowerCase();
        if (!k) continue;
        const prev = sMap.get(k);
        if (!prev || Number(item.updatedAt || 0) >= Number(prev.updatedAt || 0)) {
          sMap.set(k, item);
        }
      }
      curSec[secKey] = [...sMap.values()].slice(0, 35);
    }
    curMem.sections = curSec;
  }

  if (Array.isArray(incMem.skills)) {
    curMem.skills = mergeById(curMem.skills, incMem.skills, 40, "skills");
  }
  if (incMem.workflows && typeof incMem.workflows === "object") {
    const curWfs = curMem.workflows?.workflows || [];
    const incWfs = incMem.workflows.workflows || [];
    curMem.workflows = {
      workflows: mergeById(curWfs, incWfs, 25, "workflows"),
      activeId: incMem.workflows.activeId || curMem.workflows?.activeId || "",
    };
  }
  if (Array.isArray(incMem.sessions)) {
    curMem.sessions = mergeById(curMem.sessions, incMem.sessions, 40, "sessions");
  }

  const ruleMap = new Map();
  for (const cr of curMem.taughtRules || []) {
    if (cr?.trigger) ruleMap.set(String(cr.trigger).toLowerCase(), cr);
  }
  for (const rr of incMem.taughtRules || []) {
    if (!rr?.trigger) continue;
    const key = String(rr.trigger).toLowerCase();
    const prev = ruleMap.get(key);
    if (!prev || Number(rr.updatedAt || 0) >= Number(prev.updatedAt || 0)) {
      ruleMap.set(key, rr);
    }
  }
  curMem.taughtRules = [...ruleMap.values()].slice(0, 50);

  if (Array.isArray(incMem.cognitiveNodes)) {
    curMem.cognitiveNodes = mergeById(curMem.cognitiveNodes, incMem.cognitiveNodes, 120, "cognitiveNodes");
  }
  if (Array.isArray(incMem.cognitiveEdges)) {
    curMem.cognitiveEdges = mergeById(curMem.cognitiveEdges, incMem.cognitiveEdges, 240, "cognitiveEdges");
  }

  let nextStudy = cur.studyStats && typeof cur.studyStats === "object" ? cur.studyStats : { days: {}, subjects: {} };
  if (incoming.studyStats && typeof incoming.studyStats === "object") {
    const days = { ...(nextStudy.days || {}) };
    for (const [k, v] of Object.entries(incoming.studyStats.days || {})) {
      days[k] = Math.max(Number(days[k] || 0), Number(v || 0));
    }
    const subjects = { ...(nextStudy.subjects || {}) };
    for (const [k, v] of Object.entries(incoming.studyStats.subjects || {})) {
      subjects[k] = Math.max(Number(subjects[k] || 0), Number(v || 0));
    }
    nextStudy = { days, subjects };
  }

  let nextPrefs = cur.vaultPrefs && typeof cur.vaultPrefs === "object" ? cur.vaultPrefs : {};
  if (incoming.vaultPrefs && typeof incoming.vaultPrefs === "object") {
    if (Number(incoming.vaultPrefs.updatedAt || 0) >= Number(nextPrefs.updatedAt || 0)) {
      nextPrefs = { ...nextPrefs, ...incoming.vaultPrefs };
    }
  }

  return {
    memory: curMem,
    tasks: Array.isArray(incoming.tasks) ? mergeById(cur.tasks, incoming.tasks, 50, "tasks") : mergeById(cur.tasks, [], 50, "tasks"),
    tasksV2: Array.isArray(incoming.tasksV2) ? mergeById(cur.tasksV2, incoming.tasksV2, 120, "tasksV2") : mergeById(cur.tasksV2, [], 120, "tasksV2"),
    reminders: Array.isArray(incoming.reminders) ? mergeById(cur.reminders, incoming.reminders, 50, "reminders") : mergeById(cur.reminders, [], 50, "reminders"),
    alarms: Array.isArray(incoming.alarms) ? mergeById(cur.alarms, incoming.alarms, 30, "alarms") : mergeById(cur.alarms, [], 30, "alarms"),
    milestones: Array.isArray(incoming.milestones) ? mergeById(cur.milestones, incoming.milestones, 25, "milestones") : mergeById(cur.milestones, [], 25, "milestones"),
    scratchpad: Array.isArray(incoming.scratchpad) ? mergeById(cur.scratchpad, incoming.scratchpad, 40, "scratchpad") : mergeById(cur.scratchpad, [], 40, "scratchpad"),
    studyStats: nextStudy,
    vaultPrefs: nextPrefs,
    deletedIds,
    rev: Number(cur.rev || 0) + 1,
    updatedAt: Date.now(),
  };
}

export default {
  async fetch(request, env) {
    const cors = resolveCorsHeaders(request, env);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // One-time pairing code exchange (unauthenticated, IP rate-limited, KV-backed 5m TTL)
    if (request.method === "POST" && path === "/api/pair") {
      if (!(await checkGuestRateLimit(request, path))) {
        return jsonResponse({ ok: false, error: "Too many pairing attempts — wait a minute" }, 429, {}, cors);
      }
      if (!env.APOLLO_KV) {
        return jsonResponse({ ok: false, error: "APOLLO_KV binding not configured" }, 501, {}, cors);
      }
      const parsedPair = await readJsonLimited(request, 2048);
      if (!parsedPair.ok) {
        return jsonResponse({ ok: false, error: parsedPair.error }, parsedPair.status || 400, {}, cors);
      }
      const rawCode = String((parsedPair.data && parsedPair.data.code) || "").trim();
      if (!/^[A-Za-z0-9_-]{6,16}$/.test(rawCode)) {
        return jsonResponse({ ok: false, error: "Invalid pairing code format" }, 400, {}, cors);
      }
      const pairKey = `pair:${rawCode}`;
      const rawRec = await env.APOLLO_KV.get(pairKey);
      if (!rawRec) {
        return jsonResponse({ ok: false, error: "Pairing code invalid or expired" }, 401, {}, cors);
      }
      // Delete one-time pairing key immediately upon use
      await env.APOLLO_KV.delete(pairKey);
      let rec = {};
      try {
        const parsedRec = JSON.parse(rawRec);
        if (parsedRec && typeof parsedRec === "object") rec = parsedRec;
      } catch (_) {}
      if (rec.expiresAt && Number(rec.expiresAt) > 0 && Date.now() > Number(rec.expiresAt)) {
        return jsonResponse({ ok: false, error: "Pairing code expired" }, 401, {}, cors);
      }
      const deviceRole = rec.role === "guest" ? "guest" : "owner";
      const label = String(rec.label || "paired-device").slice(0, 64);
      const token = generateDeviceToken();
      const tokHash = await sha256Hex(token);
      await env.APOLLO_KV.put(`device:${tokHash}`, JSON.stringify({
        role: deviceRole,
        label,
        createdAt: Date.now(),
        revoked: false,
      }));
      return jsonResponse({ ok: true, token, role: deviceRole, label }, 200, {}, cors);
    }

    const role = await getAuthRole(request, env);
    if (!role) {
      return jsonResponse({ ok: false, error: "Unauthorized — set APOLLO_TOKEN (or GUEST_TOKEN) secret and pass X-Apollo-Token" }, 401, {}, cors);
    }

    if (request.method === "GET" && path === "/api/status") {
      const providers = [];
      if (env.GEMINI_API_KEY) providers.push("gemini");
      if (env.GROQ_API_KEY) providers.push("groq");
      if (env.OPENROUTER_API_KEY) providers.push("openrouter");
      if (env.NVIDIA_API_KEY) providers.push("nvidia");
      if (env.ZAI_API_KEY) providers.push("zai");
      if (env.AI) providers.push("cf_ai");
      if (env.FIRECRAWL_API_KEY) providers.push("firecrawl");
      return jsonResponse({
        ok: true,
        version: WORKER_VERSION,
        role,
        guest_mode: role === "guest",
        kv_enabled: role === "owner" ? Boolean(env.APOLLO_KV) : false,
        home_city: role === "owner" ? (env.HOME_CITY || "") : "",
        ai_enabled: Boolean(env.AI),
        tts_enabled: Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY),
        tts_primary_voice: env.GROQ_API_KEY ? "groq:orpheus-troy" : (env.GEMINI_API_KEY ? "gemini:preset" : "none"),
        providers,
      }, 200, {}, cors);
    }

    if (request.method === "GET" && path === "/api/memory") {
      if (role !== "owner") {
        return jsonResponse({ ok: false, error: "Forbidden — guest tokens cannot access owner memory" }, 403, {}, cors);
      }
      if (!env.APOLLO_KV) return jsonResponse({ ok: false, error: "APOLLO_KV binding not configured" }, 501, {}, cors);
      const doc = (await env.APOLLO_KV.get("apollo_memory_v1", "json")) || { memory: { facts: [], taughtRules: [] }, tasks: [], deletedIds: {}, rev: 0 };
      return jsonResponse({ ok: true, ...doc }, 200, {}, cors);
    }

    if (request.method === "POST") {
      if (role === "guest" && !(await checkGuestRateLimit(request, path))) {
        return jsonResponse({ ok: false, error: "Rate limit exceeded — please wait a minute" }, 429, {}, cors);
      }

      const parsedReq = await readJsonLimited(request, role === "guest" ? 32768 : 131072);
      if (!parsedReq.ok) {
        return jsonResponse({ ok: false, error: parsedReq.error }, parsedReq.status || 400, {}, cors);
      }
      const body = parsedReq.data;

      if (path === "/api/search") {
        if (!String(body.query || "").trim()) {
          return jsonResponse({ ok: false, source: "none", error: "Empty query", text: "", sources: [] }, 400, {}, cors);
        }
        const sr = await runEdgeSearch(body.query || "", env);
        return jsonResponse(sr, 200, {}, cors);
      }

      if (path === "/api/browse") {
        const br = await secureBrowseUrl(body.url || "", env, role);
        return jsonResponse(br, br.ok ? 200 : 400, {}, cors);
      }

      if (path === "/api/ask") {
        return handleAsk(body, env, role, cors);
      }

      if (path === "/api/tts") {
        return handleWorkerTts(body, env, role, cors);
      }

      if (path === "/api/memory") {
        if (role !== "owner") {
          return jsonResponse({ ok: false, error: "Forbidden — guest tokens cannot modify owner memory" }, 403, {}, cors);
        }
        if (!env.APOLLO_KV) return jsonResponse({ ok: false, error: "APOLLO_KV binding not configured" }, 501, {}, cors);
        const existing = await env.APOLLO_KV.get("apollo_memory_v1", "json");
        const merged = mergeMemoryDocs(existing, body);
        await env.APOLLO_KV.put("apollo_memory_v1", JSON.stringify(merged));
        return jsonResponse({ ok: true, ...merged }, 200, {}, cors);
      }
    }

    return jsonResponse({ ok: false, error: "Not found" }, 404, {}, cors);
  },
};
