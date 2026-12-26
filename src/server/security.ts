import crypto from 'crypto';
import path from 'path';

// In-memory cryptographic fallback secrets (never hardcoded literals, never written to disk)
const RUNTIME_SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const RUNTIME_MEDIA_SECRET =
  process.env.MEDIA_SIGNING_SECRET && process.env.MEDIA_SIGNING_SECRET.length >= 16
    ? process.env.MEDIA_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(rawToken)
    .digest('hex');
}

export interface PasswordStrengthResult {
  valid: boolean;
  score: number;
  issues: string[];
}

export function evaluatePasswordStrength(password: string, minLen = 8): PasswordStrengthResult {
  const issues: string[] = [];
  let score = 0;

  if (password.length >= minLen) score += 1;
  else issues.push(`Must be at least ${minLen} characters.`);

  if (/[A-Z]/.test(password)) score += 1;
  else issues.push('Include at least one uppercase letter.');

  if (/[a-z]/.test(password)) score += 1;
  else issues.push('Include at least one lowercase letter.');

  if (/[0-9]/.test(password)) score += 1;
  else issues.push('Include at least one number.');

  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;

  return {
    valid: issues.length === 0,
    score: Math.min(4, score),
    issues,
  };
}

export function signMediaAccessUrl(
  mediaId: string,
  sessionId: string,
  variant: 'main' | 'thumb' = 'main',
  ttlSeconds = 900
): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${mediaId}:${variant}:${sessionId}:${exp}`;
  const sig = crypto
    .createHmac('sha256', RUNTIME_MEDIA_SECRET)
    .update(payload)
    .digest('base64url');
  return `/api/media/file/${encodeURIComponent(mediaId)}?v=${variant}&sid=${encodeURIComponent(
    sessionId
  )}&exp=${exp}&sig=${encodeURIComponent(sig)}`;
}

export function verifyMediaAccessSignature(
  mediaId: string,
  variant: string,
  sessionId: string,
  expStr: string,
  sig: string
): boolean {
  if (!mediaId || !sessionId || !expStr || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;

  const payload = `${mediaId}:${variant}:${sessionId}:${exp}`;
  const expected = crypto
    .createHmac('sha256', RUNTIME_MEDIA_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function resolveConfinedPath(baseDir: string, relativePath: string): string | null {
  if (!relativePath || relativePath.includes('\0')) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relativePath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\./,
  /^\[?::1\]?$/,
  /^\[?fe80:/i,
  /^\[?fc/i,
  /^\[?fd/i,
];

export function validateSafeExternalUrl(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > 2048) return null;
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (PRIVATE_IP_PATTERNS.some((re) => re.test(host))) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractYouTubeId(rawUrl: string): string | null {
  const safe = validateSafeExternalUrl(rawUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    let videoId: string | null = null;

    if (host === 'youtu.be') {
      videoId = parsed.pathname.slice(1).split('/')[0] || null;
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        videoId = parsed.searchParams.get('v');
      } else if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/embed/')[1]?.split('/')[0] || null;
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.split('/shorts/')[1]?.split('/')[0] || null;
      }
    }

    if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return videoId;
    }
    return null;
  } catch {
    return null;
  }
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
  return base || `collection-${Date.now()}`;
}
