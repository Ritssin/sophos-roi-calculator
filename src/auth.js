// Pure helpers for the email gate: validation, signed session tokens, constant-time compare.
// Runs in Cloudflare Workers and in Node 18+ (both expose Web Crypto as globalThis.crypto).

export const ALLOWED_DOMAIN = "sophos.com";

// Local part: RFC 5322 "atext" characters, dot-separated, no leading/trailing/double dots.
// Domain: exactly sophos.com (no subdomains, no lookalikes such as sophos.com.evil or evilsophos.com).
const EMAIL_RE = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@sophos\.com$/;

/** Trim + lowercase. Returns "" for non-strings. */
export function normaliseEmail(input) {
  return typeof input === "string" ? input.trim().toLowerCase() : "";
}

/** True only for a well-formed address whose domain is exactly @sophos.com (case-insensitive). */
export function isAllowedEmail(input) {
  const e = normaliseEmail(input);
  if (!e || e.length > 254) return false;
  const at = e.lastIndexOf("@");
  if (at < 1 || at > 64) return false; // local part 1..64 chars
  return EMAIL_RE.test(e);
}

/** Loose shape check used only to decide whether a rejected value is worth logging verbatim. */
export function looksLikeEmail(input) {
  const e = normaliseEmail(input);
  return e.length > 0 && e.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(e);
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64urlEncode(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(str) {
  if (!/^[A-Za-z0-9_-]*$/.test(str)) throw new Error("bad base64url");
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(secret) {
  if (typeof secret !== "string" || secret.length < 32) throw new Error("SESSION_SECRET missing or too short");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** Sign a JSON payload. Token = base64url(json) + "." + base64url(HMAC-SHA256). */
export async function signToken(payload, secret) {
  const body = b64urlEncode(enc.encode(JSON.stringify(payload)));
  const key = await hmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(body)));
  return body + "." + b64urlEncode(sig);
}

/** Verify signature and expiry (payload.exp, seconds). Returns the payload or null. */
export async function verifyToken(token, secret, nowSec = Math.floor(Date.now() / 1000)) {
  if (typeof token !== "string" || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const key = await hmacKey(secret);
    const ok = await crypto.subtle.verify("HMAC", key, b64urlDecode(parts[1]), enc.encode(parts[0]));
    if (!ok) return null;
    const payload = JSON.parse(dec.decode(b64urlDecode(parts[0])));
    if (!payload || typeof payload !== "object" || typeof payload.exp !== "number" || payload.exp <= nowSec) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Session token for a signed-in user. */
export function createSession(email, secret, ttlSec, nowSec = Math.floor(Date.now() / 1000)) {
  return signToken({ typ: "s", e: normaliseEmail(email), iat: nowSec, exp: nowSec + ttlSec }, secret);
}

/** Returns the email for a valid session token that still passes the domain rule, else null. */
export async function readSession(token, secret, nowSec) {
  const p = await verifyToken(token, secret, nowSec);
  if (!p || p.typ !== "s" || !isAllowedEmail(p.e)) return null;
  return { email: p.e, exp: p.exp, iat: p.iat };
}

/** Constant-time string comparison (both sides hashed first so length is not leaked). */
export async function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const [ha, hb] = await Promise.all([a, b].map((x) => crypto.subtle.digest("SHA-256", enc.encode(x))));
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Parse a Cookie header into an object. */
export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k && !(k in out)) out[k] = part.slice(i + 1).trim();
  }
  return out;
}

/** Only allow same-site relative redirect targets ("/..." but not "//host" or "/\host"). */
export function safeNext(next) {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (/[\r\n]/.test(next) || next.length > 512) return "/";
  if (next.startsWith("/auth/")) return "/";
  return next;
}
