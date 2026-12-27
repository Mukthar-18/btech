import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { z } from 'zod';
import {
  isServerlessRuntime,
  PRIVATE_STORAGE_DIR,
  SEED_STORAGE_DIR,
  UPLOADS_STORAGE_DIR,
  vaultDb,
  type AccessSessionRecord,
  type MediaRecord,
  type ProfileRecord,
} from './src/server/db.ts';
import {
  createSignedSessionToken,
  evaluatePasswordStrength,
  extractYouTubeId,
  hashPassword,
  hashSessionToken,
  resolveConfinedPath,
  signMediaAccessUrl,
  slugify,
  validateSafeExternalUrl,
  verifyMediaAccessSignature,
  verifyPassword,
  verifySignedSessionToken,
} from './src/server/security.ts';

const PORT = 3000;
const STUDENT_COOKIE = 'cv_student_session';
const ADMIN_COOKIE = 'cv_admin_session';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/heic',
  'image/heif',
]);
const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/3gpp',
  'video/x-matroska',
  'video/x-msvideo',
]);
const ALLOWED_DOCUMENT_MIMES = new Set([
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/rtf',
  'text/rtf',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/zip',
]);
const ALLOWED_UPLOAD_MIMES = new Set([
  ...ALLOWED_IMAGE_MIMES,
  ...ALLOWED_VIDEO_MIMES,
  ...ALLOWED_DOCUMENT_MIMES,
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'video/3gpp': '.3gp',
  'video/x-matroska': '.mkv',
  'video/x-msvideo': '.avi',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/wav': '.wav',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/vnd.oasis.opendocument.text': '.odt',
  'application/rtf': '.rtf',
  'text/rtf': '.rtf',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'text/markdown': '.md',
  'application/zip': '.zip',
};

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.3gp': 'video/3gpp',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.rtf': 'application/rtf',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.md': 'text/markdown',
  '.zip': 'application/zip',
};

function resolveMulterUploadMime(file: Express.Multer.File): string | null {
  const rawMime = (file.mimetype || '').trim().toLowerCase();
  if (rawMime && ALLOWED_UPLOAD_MIMES.has(rawMime)) {
    return rawMime;
  }
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mapped = EXT_TO_MIME[ext];
  if (mapped && ALLOWED_UPLOAD_MIMES.has(mapped)) {
    return mapped;
  }
  return null;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(UPLOADS_STORAGE_DIR)) {
      fs.mkdirSync(UPLOADS_STORAGE_DIR, { recursive: true });
    }
    cb(null, UPLOADS_STORAGE_DIR);
  },
  filename: (_req, file, cb) => {
    const resolvedMime = resolveMulterUploadMime(file) || file.mimetype;
    const ext = MIME_TO_EXT[resolvedMime] || '.bin';
    cb(null, `${Date.now()}-${crypto.randomBytes(10).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 150 * 1024 * 1024, // 150 MB max (videos); images (25 MB) and docs (50 MB) checked per-type
    files: 12,
  },
  fileFilter: (_req, file, cb) => {
    const resolvedMime = resolveMulterUploadMime(file);
    if (!resolvedMime) {
      cb(
        new Error(
          'Unsupported file type. Allowed: JPG, PNG, WebP, GIF, AVIF, HEIC, MP4, WebM, MOV, MKV, AVI, 3GP, MP3, M4A, WAV, PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, MD, CSV, RTF, ODT, ZIP.'
        )
      );
      return;
    }
    file.mimetype = resolvedMime;
    cb(null, true);
  },
});

interface AuthedRequest extends Request {
  studentSession?: AccessSessionRecord;
  adminSession?: AccessSessionRecord;
  adminProfile?: ProfileRecord;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  return false;
}

function setSecureSessionCookie(
  req: Request,
  res: Response,
  name: string,
  token: string,
  maxAgeMs: number
): void {
  const maxAgeSec = Math.max(60, Math.floor(maxAgeMs / 1000));
  const attrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  const cookieStr = `${name}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; ${attrs}`;
  const prev = res.getHeader('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', [cookieStr]);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev.map(String), cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(prev), cookieStr]);
  }
}

function clearSecureSessionCookie(req: Request, res: Response, name: string): void {
  const attrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  const cookieStr = `${name}=; Path=/; Max-Age=0; ${attrs}`;
  const prev = res.getHeader('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', [cookieStr]);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev.map(String), cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(prev), cookieStr]);
  }
}

function extractBearerTokens(req: Request): { studentToken?: string; adminToken?: string } {
  const authHeader = req.headers.authorization;
  const adminHeader = req.headers['x-admin-token'];
  const studentHeader = req.headers['x-student-token'];

  let bearer: string | undefined;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    bearer = authHeader.slice(7).trim();
  }

  return {
    studentToken:
      (typeof studentHeader === 'string' && studentHeader.trim()) ||
      (req.cookies?.[STUDENT_COOKIE] as string | undefined) ||
      bearer,
    adminToken:
      (typeof adminHeader === 'string' && adminHeader.trim()) ||
      (req.cookies?.[ADMIN_COOKIE] as string | undefined) ||
      bearer,
  };
}

const revokedSessionIds = new Set<string>();

function findActiveSession(
  rawToken: string | undefined,
  allowedTypes: Array<'student' | 'media_admin' | 'master_admin'>
): AccessSessionRecord | null {
  if (!rawToken) return null;
  vaultDb.pruneExpired();
  const hash = hashSessionToken(rawToken);
  const nowMs = Date.now();
  const existing = vaultDb.data.accessSessions.find((s) => s.sessionTokenHash === hash);

  if (existing) {
    if (
      existing.revokedAt ||
      revokedSessionIds.has(existing.id) ||
      !allowedTypes.includes(existing.sessionType) ||
      new Date(existing.expiresAt).getTime() <= nowMs
    ) {
      return null;
    }
    if (
      existing.sessionType === 'student' &&
      existing.entryPasswordVersion !== vaultDb.data.websiteSettings.entryPasswordVersion
    ) {
      return null;
    }
    return existing;
  }

  // Fallback for stateless HMAC-signed tokens across serverless instances / cold starts
  const verified = verifySignedSessionToken(rawToken);
  if (!verified) return null;
  if (revokedSessionIds.has(verified.sid)) return null;
  if (!allowedTypes.includes(verified.typ)) return null;
  if (
    verified.typ === 'student' &&
    verified.epv !== vaultDb.data.websiteSettings.entryPasswordVersion
  ) {
    return null;
  }

  return {
    id: verified.sid,
    sessionTokenHash: hash,
    sessionType: verified.typ,
    profileId: verified.pid,
    entryPasswordVersion: verified.epv,
    ipAddress: 'stateless',
    userAgent: 'stateless',
    expiresAt: new Date(verified.exp).toISOString(),
    revokedAt: null,
    createdAt: new Date(nowMs).toISOString(),
  };
}

function attachSessions(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const { studentToken, adminToken } = extractBearerTokens(req);

  const studentSess = findActiveSession(studentToken, ['student']);
  if (studentSess) {
    req.studentSession = studentSess;
  }

  const adminSess = findActiveSession(adminToken, ['media_admin', 'master_admin']);
  if (adminSess && adminSess.profileId) {
    const profile =
      vaultDb.data.profiles.find(
        (p) => p.id === adminSess.profileId && p.isActive && p.role === adminSess.sessionType
      ) ||
      (isServerlessRuntime
        ? vaultDb.data.profiles.find((p) => p.isActive && p.role === adminSess.sessionType)
        : undefined);
    if (profile) {
      req.adminSession = adminSess;
      req.adminProfile = profile;
    }
  }

  next();
}

function verifyMutationCsrf(req: Request, res: Response, next: NextFunction): void {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next();
    return;
  }
  const xrw = req.headers['x-requested-with'];
  if (xrw === 'CampusVault') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through to reject
    }
  }
  res.status(403).json({ error: 'Cross-site request blocked. Missing verification header.' });
}

function requireVaultReadAccess(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!vaultDb.data.websiteSettings.initialized) {
    res.status(403).json({ error: 'CSM Memory lane has not been initialized yet.' });
    return;
  }
  if (!vaultDb.data.websiteSettings.passwordProtectionEnabled) {
    next();
    return;
  }
  if (req.studentSession || req.adminSession) {
    next();
    return;
  }
  res.status(401).json({ error: 'Website entry password verification required.' });
}

function requireMediaAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.adminSession || !req.adminProfile) {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  if (req.adminProfile.role !== 'media_admin' && req.adminProfile.role !== 'master_admin') {
    res.status(403).json({ error: 'Insufficient role permissions.' });
    return;
  }
  next();
}

function requireMasterAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.adminSession || !req.adminProfile) {
    res.status(403).json({ error: 'Master Administrator authentication required.' });
    return;
  }
  if (req.adminProfile.role !== 'master_admin') {
    res.status(403).json({ error: 'Restricted to Master Administrator only.' });
    return;
  }
  next();
}

function toPublicProfile(p: ProfileRecord) {
  return {
    id: p.id,
    username: p.username,
    displayName: p.displayName,
    role: p.role,
    isActive: p.isActive,
    mustChangePassword: p.mustChangePassword,
    lastLoginAt: p.lastLoginAt,
    createdAt: p.createdAt,
  };
}

function getSigningSessionId(req: AuthedRequest): string {
  if (req.adminSession) return req.adminSession.id;
  if (req.studentSession) return req.studentSession.id;
  return 'public';
}

function formatMediaItem(item: MediaRecord, signingSid: string) {
  const col = vaultDb.data.collections.find((c) => c.id === item.collectionId);
  let signedUrl: string | null = null;
  let thumbnailSignedUrl: string | null = null;

  const cacheBuster = `&u=${encodeURIComponent(item.updatedAt)}`;
  if (item.storagePath) {
    signedUrl = `${signMediaAccessUrl(item.id, signingSid, 'main')}${cacheBuster}`;
  } else if (item.externalUrl) {
    signedUrl = item.externalUrl;
  }

  if (item.thumbnailPath) {
    thumbnailSignedUrl = `${signMediaAccessUrl(item.id, signingSid, 'thumb')}${cacheBuster}`;
  } else if (item.mediaType === 'youtube' && item.youtubeId) {
    thumbnailSignedUrl = `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`;
  } else if (item.mediaType === 'external_image' && item.externalUrl) {
    thumbnailSignedUrl = item.externalUrl;
  } else if (item.mediaType === 'document') {
    thumbnailSignedUrl = null;
  } else {
    thumbnailSignedUrl = signedUrl;
  }

  return {
    id: item.id,
    title: item.title,
    description: item.description,
    mediaType: item.mediaType,
    signedUrl,
    thumbnailSignedUrl,
    externalUrl: item.externalUrl,
    storageObjectPath: item.storageObjectPath ?? null,
    fileName: item.fileName ?? null,
    youtubeId: item.youtubeId,
    mimeType: item.mimeType,
    fileSizeBytes: item.fileSizeBytes,
    collectionId: item.collectionId,
    collectionName: col?.name || 'Uncategorized',
    collectionSlug: col?.slug || 'uncategorized',
    uploadedByName: item.uploadedByName,
    eventDate: item.eventDate,
    isFeatured: item.isFeatured,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function formatCollection(col: typeof vaultDb.data.collections[number], signingSid: string) {
  const items = vaultDb.data.media.filter((m) => m.collectionId === col.id);
  const photoCount = items.filter(
    (m) => m.mediaType === 'photo' || m.mediaType === 'external_image'
  ).length;
  const videoCount = items.filter(
    (m) => m.mediaType === 'video' || m.mediaType === 'youtube' || m.mediaType === 'external_video'
  ).length;
  const documentCount = items.filter((m) => m.mediaType === 'document').length;

  // Order items inside this collection folder so real uploaded/Cloud media,
  // visual items, explicitly featured items, and newest captures appear first in previews.
  const orderedItems = [...items].sort((a, b) => {
    if (col.coverMediaId) {
      if (a.id === col.coverMediaId && b.id !== col.coverMediaId) return -1;
      if (b.id === col.coverMediaId && a.id !== col.coverMediaId) return 1;
    }
    const aIsSeed = Boolean(a.storagePath?.startsWith('seed/'));
    const bIsSeed = Boolean(b.storagePath?.startsWith('seed/'));
    if (aIsSeed !== bIsSeed) return aIsSeed ? 1 : -1;
    if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const previewItems = orderedItems.slice(0, 4).map((m) => {
    const formatted = formatMediaItem(m, signingSid);
    return {
      id: formatted.id,
      title: formatted.title,
      mediaType: formatted.mediaType,
      signedUrl: formatted.signedUrl,
      thumbnailSignedUrl: formatted.thumbnailSignedUrl,
      mimeType: formatted.mimeType,
      fileName: formatted.fileName,
      eventDate: formatted.eventDate,
    };
  });

  let coverSignedUrl: string | null = null;
  let coverMediaType: MediaRecord['mediaType'] | null = null;

  if (col.coverMediaId) {
    const coverMedia = items.find((m) => m.id === col.coverMediaId) ||
      vaultDb.data.media.find((m) => m.id === col.coverMediaId);
    if (coverMedia) {
      const formatted = formatMediaItem(coverMedia, signingSid);
      coverSignedUrl = formatted.thumbnailSignedUrl || formatted.signedUrl;
      coverMediaType = formatted.mediaType;
    }
  }

  // Prioritize real photos/videos inside the folder over the static seed SVG cover
  if (!coverSignedUrl && previewItems.length > 0) {
    const preferredVisual = previewItems.find(
      (m) =>
        m.mediaType === 'photo' ||
        m.mediaType === 'external_image' ||
        m.mediaType === 'youtube' ||
        m.mediaType === 'video' ||
        m.mediaType === 'external_video' ||
        (m.thumbnailSignedUrl && m.thumbnailSignedUrl !== m.signedUrl)
    );
    if (preferredVisual) {
      coverSignedUrl = preferredVisual.thumbnailSignedUrl || preferredVisual.signedUrl;
      coverMediaType = preferredVisual.mediaType;
    }
  }

  if (!coverSignedUrl && col.coverStoragePath) {
    coverSignedUrl = signMediaAccessUrl(`colcover_${col.id}`, signingSid, 'main');
    coverMediaType = 'photo';
  }

  return {
    id: col.id,
    name: col.name,
    slug: col.slug,
    description: col.description,
    coverMediaId: col.coverMediaId,
    coverSignedUrl,
    coverMediaType,
    previewItems,
    sortOrder: col.sortOrder,
    mediaCount: items.length,
    photoCount,
    videoCount,
    documentCount,
    createdAt: col.createdAt,
    updatedAt: col.updatedAt,
  };
}

function getDynamicStats() {
  const media = vaultDb.data.media;
  const totalPhotos = media.filter(
    (m) => m.mediaType === 'photo' || m.mediaType === 'external_image'
  ).length;
  const totalVideos = media.filter(
    (m) => m.mediaType === 'video' || m.mediaType === 'youtube' || m.mediaType === 'external_video'
  ).length;
  const totalDocuments = media.filter((m) => m.mediaType === 'document').length;
  const currentYear = new Date().getFullYear();
  const startYear = vaultDb.data.websiteSettings.archiveStartYear || 2026;
  const yearsOfMemories = Math.max(1, currentYear - startYear + 1);

  return {
    totalMedia: media.length,
    totalPhotos,
    totalVideos,
    totalDocuments,
    totalCollections: vaultDb.data.collections.length,
    yearsOfMemories,
    archiveStartYear: startYear,
    sectionName: vaultDb.data.websiteSettings.sectionName,
  };
}

function safeUnlinkPrivateFile(relativePath: string | null): void {
  if (!relativePath || relativePath.startsWith('seed/')) return;
  const full = resolveConfinedPath(PRIVATE_STORAGE_DIR, relativePath);
  if (full && fs.existsSync(full)) {
    try {
      fs.unlinkSync(full);
    } catch {
      // ignore cleanup error
    }
  }
}

// =========================================================================
// REAL-TIME CROSS-DEVICE SYNC HUB (Authenticated Server-Sent Events)
// =========================================================================
type VaultSyncEventType =
  | 'media:created'
  | 'media:updated'
  | 'media:deleted'
  | 'collection:changed'
  | 'settings:changed';

interface SseClient {
  id: string;
  sessionId: string;
  sessionType: 'student' | 'media_admin' | 'master_admin' | 'public';
  res: Response;
}

interface SseTicketRecord {
  sessionId: string;
  sessionType: 'student' | 'media_admin' | 'master_admin' | 'public';
  expiresAt: number;
}

const MAX_SSE_CLIENTS = 200;
const sseClients = new Set<SseClient>();
const sseTickets = new Map<string, SseTicketRecord>();
let vaultSyncVersion = Date.now();
let vaultSyncUpdatedAt = new Date().toISOString();

function pruneExpiredSseTickets(): void {
  const now = Date.now();
  for (const [key, rec] of sseTickets.entries()) {
    if (rec.expiresAt <= now) {
      sseTickets.delete(key);
    }
  }
}

function isSseSessionStillValid(client: Pick<SseClient, 'sessionId' | 'sessionType'>): boolean {
  if (!vaultDb.data.websiteSettings.initialized) return false;
  if (client.sessionId === 'public') {
    return !vaultDb.data.websiteSettings.passwordProtectionEnabled;
  }
  if (revokedSessionIds.has(client.sessionId)) return false;
  const activeSess = vaultDb.data.accessSessions.find((s) => s.id === client.sessionId);
  if (!activeSess) {
    return isServerlessRuntime;
  }
  if (activeSess.revokedAt || new Date(activeSess.expiresAt).getTime() <= Date.now()) {
    return false;
  }
  if (
    activeSess.sessionType === 'student' &&
    activeSess.entryPasswordVersion !== vaultDb.data.websiteSettings.entryPasswordVersion
  ) {
    return false;
  }
  return true;
}

function broadcastVaultChange(event: {
  type: VaultSyncEventType;
  entityId?: string;
  entityIds?: string[];
  collectionId?: string;
}): void {
  vaultSyncVersion += 1;
  vaultSyncUpdatedAt = new Date().toISOString();
  const payload = JSON.stringify({
    ...event,
    version: vaultSyncVersion,
    timestamp: vaultSyncUpdatedAt,
  });

  for (const client of Array.from(sseClients)) {
    if (!isSseSessionStillValid(client)) {
      try {
        client.res.write(`event: session_revoked\ndata: ${JSON.stringify({ reason: 'expired' })}\n\n`);
        client.res.end();
      } catch {
        // ignore closed socket
      }
      sseClients.delete(client);
      continue;
    }
    try {
      client.res.write(`event: sync\ndata: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

function notifyRevokedSessions(predicate: (client: SseClient) => boolean): void {
  const payload = JSON.stringify({ reason: 'revoked', timestamp: new Date().toISOString() });
  for (const client of Array.from(sseClients)) {
    if (predicate(client)) {
      try {
        client.res.write(`event: session_revoked\ndata: ${payload}\n\n`);
        client.res.end();
      } catch {
        // ignore closed socket
      }
      sseClients.delete(client);
    }
  }
}

// Periodic keepalive heartbeat for open SSE connections
setInterval(() => {
  pruneExpiredSseTickets();
  for (const client of Array.from(sseClients)) {
    if (!isSseSessionStillValid(client)) {
      try {
        client.res.write(`event: session_revoked\ndata: ${JSON.stringify({ reason: 'expired' })}\n\n`);
        client.res.end();
      } catch {
        // ignore
      }
      sseClients.delete(client);
      continue;
    }
    try {
      client.res.write(': keepalive\n\n');
    } catch {
      sseClients.delete(client);
    }
  }
}, 25_000).unref();

export async function createCampusVaultApp(options?: { serverless?: boolean }) {
  const isServerless = Boolean(options?.serverless);
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Lightweight built-in gzip/brotli response compression for JSON, JS, CSS, HTML, and SVG
  app.use((req, res, next) => {
    if (req.path === '/api/vault/events' || req.path.startsWith('/api/media/file/')) {
      next();
      return;
    }
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    const useBr = acceptEncoding.includes('br');
    const useGzip = !useBr && acceptEncoding.includes('gzip');
    if (!useBr && !useGzip) {
      next();
      return;
    }

    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      const jsonStr = JSON.stringify(body);
      if (typeof jsonStr !== 'string') {
        return originalJson(body);
      }
      const rawBuf = Buffer.from(jsonStr, 'utf8');
      if (rawBuf.length < 1024) {
        return originalJson(body);
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');
      const compressed = useBr
        ? zlib.brotliCompressSync(rawBuf, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
          })
        : zlib.gzipSync(rawBuf, { level: 6 });
      res.setHeader('Content-Encoding', useBr ? 'br' : 'gzip');
      res.setHeader('Content-Length', compressed.length);
      return res.send(compressed);
    };
    next();
  });

  app.use('/api', attachSessions);
  app.use('/api', verifyMutationCsrf);

  // Public hero backdrop ONLY (single architectural archway for entry screen, no private gallery items)
  app.get('/api/public/hero-backdrop', (_req, res) => {
    const target = resolveConfinedPath(SEED_STORAGE_DIR, 'campus-hero-archway.svg');
    if (!target || !fs.existsSync(target)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(target);
  });

  // Public status check (never leaks passwords, hashes, or private gallery content)
  app.get('/api/status', (req: AuthedRequest, res) => {
    const s = vaultDb.data.websiteSettings;
    res.json({
      initialized: s.initialized,
      passwordProtectionEnabled: s.passwordProtectionEnabled,
      sectionName: s.sectionName,
      studentAuthenticated: Boolean(req.studentSession) || !s.passwordProtectionEnabled,
      adminAuthenticated: Boolean(req.adminSession && req.adminProfile),
      adminRole: req.adminProfile?.role || null,
      adminProfile: req.adminProfile ? toPublicProfile(req.adminProfile) : null,
      heroBackdropUrl: '/api/public/hero-backdrop',
    });
  });

  function generateUniqueAdminHandle(baseLabel: string, fallbackPrefix: string): string {
    const base = slugify(baseLabel || fallbackPrefix).replace(/-/g, '_').slice(0, 28) || fallbackPrefix;
    let candidate = base;
    let n = 2;
    while (vaultDb.data.profiles.some((p) => p.username === candidate)) {
      candidate = `${base}_${n}`;
      n += 1;
    }
    return candidate;
  }

  function isPasswordAlreadyUsedByAdmin(candidatePassword: string, excludeProfileId?: string): boolean {
    return vaultDb.data.profiles.some(
      (p) => p.id !== excludeProfileId && verifyPassword(candidatePassword, p.passwordHash)
    );
  }

  // One-time first-run initialization (permanently locks after completion)
  const initSchema = z.object({
    sectionName: z.string().trim().min(2).max(80).optional(),
    archiveStartYear: z.number().int().min(1980).max(2035).optional(),
    entryPassword: z.string().min(6).max(128),
    masterUsername: z.string().trim().max(40).optional(),
    masterDisplayName: z.string().trim().min(2).max(80).optional(),
    masterPassword: z.string().min(8).max(128),
    mediaUsername: z.string().trim().max(40).optional().or(z.literal('')),
    mediaDisplayName: z.string().trim().max(80).optional(),
    mediaPassword: z.string().max(128).optional(),
  });

  app.post('/api/setup/initialize', (req, res) => {
    if (vaultDb.data.websiteSettings.initialized) {
      res.status(403).json({ error: 'CSM Memory lane is already initialized.' });
      return;
    }

    const parsed = initSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid initialization payload.' });
      return;
    }

    const body = parsed.data;
    const masterStrength = evaluatePasswordStrength(body.masterPassword, 8);
    if (!masterStrength.valid) {
      res.status(400).json({ error: `Master Admin password is too weak: ${masterStrength.issues[0]}` });
      return;
    }

    const hasMediaPassword = Boolean(body.mediaPassword && body.mediaPassword.length > 0);
    if (hasMediaPassword) {
      if (body.mediaPassword === body.masterPassword) {
        res.status(400).json({ error: 'Media Admin password must be different from the Master Admin password.' });
        return;
      }
      const mediaStrength = evaluatePasswordStrength(body.mediaPassword!, 8);
      if (!mediaStrength.valid) {
        res.status(400).json({ error: `Media Admin password is too weak: ${mediaStrength.issues[0]}` });
        return;
      }
    }

    const now = new Date().toISOString();
    const masterId = `adm-${crypto.randomUUID()}`;
    const masterDisplayName = body.masterDisplayName?.trim() || 'Master Administrator';
    const masterUsername = generateUniqueAdminHandle(body.masterUsername || 'master_admin', 'master_admin');

    vaultDb.data.profiles.push({
      id: masterId,
      username: masterUsername,
      displayName: masterDisplayName,
      role: 'master_admin',
      passwordHash: hashPassword(body.masterPassword),
      isActive: true,
      mustChangePassword: false,
      lastLoginAt: null,
      createdBy: null,
      createdAt: now,
      updatedAt: now,
    });

    if (hasMediaPassword && body.mediaPassword) {
      const mediaDisplayName = body.mediaDisplayName?.trim() || 'Media Administrator';
      const mediaUsername = generateUniqueAdminHandle(body.mediaUsername || 'media_admin', 'media_admin');
      vaultDb.data.profiles.push({
        id: `adm-${crypto.randomUUID()}`,
        username: mediaUsername,
        displayName: mediaDisplayName,
        role: 'media_admin',
        passwordHash: hashPassword(body.mediaPassword),
        isActive: true,
        mustChangePassword: false,
        lastLoginAt: null,
        createdBy: masterId,
        createdAt: now,
        updatedAt: now,
      });
    }

    vaultDb.data.websiteSettings.initialized = true;
    vaultDb.data.websiteSettings.sectionName = body.sectionName?.trim() || 'CSM · Class of 2029';
    if (body.archiveStartYear) {
      vaultDb.data.websiteSettings.archiveStartYear = body.archiveStartYear;
    }
    vaultDb.data.websiteSettings.entryPasswordHash = hashPassword(body.entryPassword);
    vaultDb.data.websiteSettings.entryPasswordVersion = 1;
    vaultDb.data.websiteSettings.passwordProtectionEnabled = true;
    vaultDb.data.websiteSettings.updatedBy = masterId;
    vaultDb.data.websiteSettings.updatedAt = now;
    vaultDb.save();

    vaultDb.recordActivity({
      actorId: masterId,
      actorUsername: masterDisplayName,
      actorRole: 'master_admin',
      action: 'VAULT_INITIALIZED',
      targetType: 'website_settings',
      targetId: '1',
      details: 'Completed one-time CSM Memory lane credentials initialization.',
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ ok: true, message: 'CSM Memory lane initialized securely.' });
  });

  // Website Entry Password Verification (Student Read-Only Session)
  app.post('/api/auth/entry', (req, res) => {
    if (!vaultDb.data.websiteSettings.initialized) {
      res.status(403).json({ error: 'CSM Memory lane must be initialized first.' });
      return;
    }

    const ip = getClientIp(req);
    const rate = vaultDb.checkRateLimit('entry', ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many incorrect attempts. Try again in ${rate.remainingMinutes} minute(s).`,
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const settings = vaultDb.data.websiteSettings;
    const envOverride = process.env.CAMPUSVAULT_ENTRY_PASSWORD?.trim();

    let matched = false;
    if (envOverride && password.length > 0) {
      const a = Buffer.from(password);
      const b = Buffer.from(envOverride);
      matched = a.length === b.length && crypto.timingSafeEqual(a, b);
    }
    if (!matched && settings.entryPasswordHash) {
      matched = verifyPassword(password, settings.entryPasswordHash);
    }

    if (!matched) {
      vaultDb.recordFailedAttempt('entry', ip, 'student-gate');
      const remaining = Math.max(0, settings.maxLoginAttempts - (rate.recentCount + 1));
      res.status(401).json({
        error:
          remaining > 0
            ? `Incorrect entry password. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
            : `Incorrect entry password. Access temporarily locked for ${settings.lockoutMinutes} minutes.`,
      });
      return;
    }

    vaultDb.clearAttempts('entry', ip, 'student-gate');

    const sessionId = `sess-${crypto.randomUUID()}`;
    const maxAgeMs = settings.studentSessionHours * 60 * 60 * 1000;
    const now = new Date();
    const expiresAtMs = now.getTime() + maxAgeMs;
    const expiresAt = new Date(expiresAtMs).toISOString();
    const rawToken = createSignedSessionToken({
      sid: sessionId,
      typ: 'student',
      pid: null,
      epv: settings.entryPasswordVersion,
      exp: expiresAtMs,
    });

    vaultDb.data.accessSessions.push({
      id: sessionId,
      sessionTokenHash: hashSessionToken(rawToken),
      sessionType: 'student',
      profileId: null,
      entryPasswordVersion: settings.entryPasswordVersion,
      ipAddress: ip,
      userAgent: String(req.headers['user-agent'] || 'Unknown').slice(0, 180),
      expiresAt,
      revokedAt: null,
      createdAt: now.toISOString(),
    });
    vaultDb.save();

    setSecureSessionCookie(req, res, STUDENT_COOKIE, rawToken, maxAgeMs);
    res.json({
      ok: true,
      token: rawToken,
      expiresAt,
      role: 'student',
    });
  });

  app.post('/api/auth/entry/logout', (req: AuthedRequest, res) => {
    if (req.studentSession) {
      revokedSessionIds.add(req.studentSession.id);
      const stored = vaultDb.data.accessSessions.find((s) => s.id === req.studentSession!.id);
      if (stored) {
        stored.revokedAt = new Date().toISOString();
        vaultDb.save();
      }
    }
    clearSecureSessionCookie(req, res, STUDENT_COOKIE);
    res.json({ ok: true });
  });

  // Password-Only Administrator Login Helper (Media Admin or Master Admin)
  function handleAdminLogin(scope: 'media_admin' | 'master_admin') {
    return (req: Request, res: Response) => {
      if (!vaultDb.data.websiteSettings.initialized) {
        res.status(403).json({ error: 'CSM Memory lane must be initialized first.' });
        return;
      }

      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const ip = getClientIp(req);
      const portalKey = scope === 'master_admin' ? 'master-portal' : 'media-portal';

      const rate = vaultDb.checkRateLimit(scope, ip, portalKey);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Too many failed login attempts. Try again in ${rate.remainingMinutes} minute(s).`,
        });
        return;
      }

      if (!password) {
        res.status(400).json({ error: 'Password is required.' });
        return;
      }

      const eligibleProfiles = vaultDb.data.profiles.filter((p) =>
        scope === 'master_admin'
          ? p.role === 'master_admin'
          : p.role === 'media_admin' || p.role === 'master_admin'
      );

      let matchedProfile: ProfileRecord | null = null;
      let matchedInactiveProfile: ProfileRecord | null = null;

      // Support server-side env password overrides (timing-safe)
      const envMasterPass = process.env.MASTER_ADMIN_PASSWORD?.trim();
      const envMediaPass = process.env.MEDIA_ADMIN_PASSWORD?.trim();
      const timingMatch = (input: string, expected: string): boolean => {
        const a = Buffer.from(input);
        const b = Buffer.from(expected);
        return a.length === b.length && crypto.timingSafeEqual(a, b);
      };

      if (envMasterPass && timingMatch(password, envMasterPass)) {
        const masterProfile = eligibleProfiles.find((p) => p.role === 'master_admin') || null;
        if (masterProfile) matchedProfile = masterProfile;
      }
      if (!matchedProfile && scope === 'media_admin' && envMediaPass && timingMatch(password, envMediaPass)) {
        const mediaProfile = eligibleProfiles.find((p) => p.role === 'media_admin') || null;
        if (mediaProfile) {
          if (mediaProfile.isActive) matchedProfile = mediaProfile;
          else matchedInactiveProfile = mediaProfile;
        }
      }

      // Check all eligible profiles without short-circuiting early for consistent timing
      for (const candidate of eligibleProfiles) {
        if (verifyPassword(password, candidate.passwordHash)) {
          if (candidate.isActive && !matchedProfile) {
            matchedProfile = candidate;
          } else if (!candidate.isActive && !matchedInactiveProfile) {
            matchedInactiveProfile = candidate;
          }
        }
      }

      if (!matchedProfile) {
        if (matchedInactiveProfile) {
          res.status(403).json({
            error: 'This administrator account has been deactivated by Master Admin.',
          });
          return;
        }
        vaultDb.recordFailedAttempt(scope, ip, portalKey);
        const settings = vaultDb.data.websiteSettings;
        const remaining = Math.max(0, settings.maxLoginAttempts - (rate.recentCount + 1));
        res.status(401).json({
          error:
            remaining > 0
              ? `Incorrect administrator password. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
              : `Incorrect administrator password. Login temporarily locked for ${settings.lockoutMinutes} minutes.`,
        });
        return;
      }

      vaultDb.clearAttempts(scope, ip, portalKey);
      const now = new Date();
      matchedProfile.lastLoginAt = now.toISOString();
      matchedProfile.updatedAt = now.toISOString();

      const sessionId = `sess-${crypto.randomUUID()}`;
      const maxAgeMs = vaultDb.data.websiteSettings.adminSessionHours * 60 * 60 * 1000;
      const expiresAtMs = now.getTime() + maxAgeMs;
      const expiresAt = new Date(expiresAtMs).toISOString();
      const rawToken = createSignedSessionToken({
        sid: sessionId,
        typ: matchedProfile.role,
        pid: matchedProfile.id,
        epv: null,
        exp: expiresAtMs,
      });

      vaultDb.data.accessSessions.push({
        id: sessionId,
        sessionTokenHash: hashSessionToken(rawToken),
        sessionType: matchedProfile.role,
        profileId: matchedProfile.id,
        entryPasswordVersion: null,
        ipAddress: ip,
        userAgent: String(req.headers['user-agent'] || 'Unknown').slice(0, 180),
        expiresAt,
        revokedAt: null,
        createdAt: now.toISOString(),
      });
      vaultDb.save();

      vaultDb.recordActivity({
        actorId: matchedProfile.id,
        actorUsername: matchedProfile.displayName,
        actorRole: matchedProfile.role,
        action: scope === 'master_admin' ? 'MASTER_ADMIN_LOGIN' : 'MEDIA_ADMIN_LOGIN',
        targetType: 'session',
        targetId: matchedProfile.id,
        details: `${matchedProfile.displayName} signed in to the ${scope === 'master_admin' ? 'Master Admin' : 'Media Admin'} portal.`,
        ipAddress: ip,
      });

      setSecureSessionCookie(req, res, ADMIN_COOKIE, rawToken, maxAgeMs);
      res.json({
        ok: true,
        token: rawToken,
        expiresAt,
        profile: toPublicProfile(matchedProfile),
      });
    };
  }

  app.post('/api/auth/media-admin/login', handleAdminLogin('media_admin'));
  app.post('/api/auth/master-admin/login', handleAdminLogin('master_admin'));

  app.post('/api/auth/admin/logout', (req: AuthedRequest, res) => {
    if (req.adminSession) {
      revokedSessionIds.add(req.adminSession.id);
      const stored = vaultDb.data.accessSessions.find((s) => s.id === req.adminSession!.id);
      if (stored) {
        stored.revokedAt = new Date().toISOString();
        vaultDb.save();
      }
    }
    clearSecureSessionCookie(req, res, ADMIN_COOKIE);
    res.json({ ok: true });
  });

  // =========================================================================
  // STUDENT READ-ONLY GALLERY & PRIVATE SIGNED MEDIA ROUTES
  // =========================================================================

  app.get('/api/vault/stats', requireVaultReadAccess, (_req, res) => {
    res.json({
      ...getDynamicStats(),
      syncVersion: vaultSyncVersion,
    });
  });

  app.get('/api/vault/sync-version', requireVaultReadAccess, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      version: vaultSyncVersion,
      updatedAt: vaultSyncUpdatedAt,
    });
  });

  // Issue a short-lived, single-use stream ticket so EventSource never needs long-lived tokens in URLs
  app.post('/api/vault/events/ticket', requireVaultReadAccess, (req: AuthedRequest, res) => {
    pruneExpiredSseTickets();
    const sid = getSigningSessionId(req);
    const sessionType: SseClient['sessionType'] = req.adminSession
      ? req.adminSession.sessionType
      : req.studentSession
      ? 'student'
      : 'public';
    const ticket = crypto.randomBytes(24).toString('base64url');
    sseTickets.set(ticket, {
      sessionId: sid,
      sessionType,
      expiresAt: Date.now() + 30_000,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ticket, version: vaultSyncVersion });
  });

  // Real-time authenticated Server-Sent Events stream for instant multi-device sync
  app.get('/api/vault/events', (req: AuthedRequest, res) => {
    pruneExpiredSseTickets();
    const rawTicket = typeof req.query.ticket === 'string' ? req.query.ticket.trim() : '';
    let sessionId: string | null = null;
    let sessionType: SseClient['sessionType'] = 'public';

    if (rawTicket) {
      const record = sseTickets.get(rawTicket);
      sseTickets.delete(rawTicket); // strictly single-use
      if (!record || record.expiresAt <= Date.now()) {
        res.status(401).json({ error: 'Invalid or expired live sync ticket.' });
        return;
      }
      sessionId = record.sessionId;
      sessionType = record.sessionType;
    } else if (req.adminSession || req.studentSession || !vaultDb.data.websiteSettings.passwordProtectionEnabled) {
      sessionId = getSigningSessionId(req);
      sessionType = req.adminSession
        ? req.adminSession.sessionType
        : req.studentSession
        ? 'student'
        : 'public';
    } else {
      res.status(401).json({ error: 'Website entry password verification required.' });
      return;
    }

    if (!isSseSessionStillValid({ sessionId, sessionType })) {
      res.status(401).json({ error: 'Session expired or revoked.' });
      return;
    }

    if (sseClients.size >= MAX_SSE_CLIENTS) {
      res.status(503).json({ error: 'Real-time sync capacity reached. Please retry shortly.' });
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const client: SseClient = {
      id: `sse-${crypto.randomUUID()}`,
      sessionId,
      sessionType,
      res,
    };
    sseClients.add(client);

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        version: vaultSyncVersion,
        updatedAt: vaultSyncUpdatedAt,
      })}\n\n`
    );

    req.on('close', () => {
      sseClients.delete(client);
    });
  });

  app.get('/api/vault/collections', requireVaultReadAccess, (req: AuthedRequest, res) => {
    const sid = getSigningSessionId(req);
    const sorted = [...vaultDb.data.collections].sort((a, b) => a.sortOrder - b.sortOrder);
    res.json(sorted.map((c) => formatCollection(c, sid)));
  });

  app.get('/api/vault/media', requireVaultReadAccess, (req: AuthedRequest, res) => {
    const sid = getSigningSessionId(req);
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const collectionId = typeof req.query.collectionId === 'string' ? req.query.collectionId.trim() : '';
    const kind = typeof req.query.kind === 'string' ? req.query.kind.trim() : 'all';
    const featured = req.query.featured === 'true';
    const sort = req.query.sort === 'oldest' ? 'oldest' : 'newest';
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(48, Math.max(1, Number(req.query.pageSize) || 12));

    let items = [...vaultDb.data.media];

    if (collectionId && collectionId !== 'all') {
      items = items.filter((m) => m.collectionId === collectionId);
    }
    if (kind === 'photo') {
      items = items.filter((m) => m.mediaType === 'photo' || m.mediaType === 'external_image');
    } else if (kind === 'video') {
      items = items.filter(
        (m) => m.mediaType === 'video' || m.mediaType === 'youtube' || m.mediaType === 'external_video'
      );
    } else if (kind === 'document') {
      items = items.filter((m) => m.mediaType === 'document');
    }
    if (featured) {
      items = items.filter((m) => m.isFeatured);
    }
    if (search) {
      items = items.filter(
        (m) =>
          m.title.toLowerCase().includes(search) ||
          m.description.toLowerCase().includes(search) ||
          m.eventDate.toLowerCase().includes(search)
      );
    }

    items.sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime();
      const timeB = new Date(b.createdAt).getTime();
      return sort === 'oldest' ? timeA - timeB : timeB - timeA;
    });

    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const slice = items.slice((safePage - 1) * pageSize, safePage * pageSize);

    res.json({
      items: slice.map((m) => formatMediaItem(m, sid)),
      total,
      page: safePage,
      pageSize,
      totalPages,
    });
  });

  // Short-lived HMAC-signed Private Media Delivery Endpoint (TEST 14 enforced)
  app.get('/api/media/file/:id', (req, res) => {
    const id = req.params.id;
    const variant = typeof req.query.v === 'string' ? req.query.v : 'main';
    const sid = typeof req.query.sid === 'string' ? req.query.sid : '';
    const exp = typeof req.query.exp === 'string' ? req.query.exp : '';
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

    if (!verifyMediaAccessSignature(id, variant, sid, exp, sig)) {
      res.status(403).json({ error: 'Unauthorized or expired media access signature.' });
      return;
    }

    // Verify session is still active & unrevoked (unless public mode is enabled)
    if (sid === 'public') {
      if (vaultDb.data.websiteSettings.passwordProtectionEnabled) {
        res.status(403).json({ error: 'Private media requires an active authorized session.' });
        return;
      }
    } else {
      vaultDb.pruneExpired();
      if (revokedSessionIds.has(sid)) {
        res.status(403).json({ error: 'Session expired or revoked.' });
        return;
      }
      const activeSess = vaultDb.data.accessSessions.find((s) => s.id === sid);
      if (activeSess) {
        if (activeSess.revokedAt || new Date(activeSess.expiresAt).getTime() <= Date.now()) {
          res.status(403).json({ error: 'Session expired or revoked.' });
          return;
        }
        if (
          activeSess.sessionType === 'student' &&
          activeSess.entryPasswordVersion !== vaultDb.data.websiteSettings.entryPasswordVersion
        ) {
          res.status(403).json({ error: 'Access invalidated after entry password update.' });
          return;
        }
      } else if (!isServerlessRuntime) {
        res.status(403).json({ error: 'Session expired or revoked.' });
        return;
      }
    }

    let relativePath: string | null = null;
    let mimeType = 'application/octet-stream';
    let downloadName: string | null = null;

    if (id.startsWith('colcover_')) {
      const colId = id.slice('colcover_'.length);
      const col = vaultDb.data.collections.find((c) => c.id === colId);
      relativePath = col?.coverStoragePath || null;
      mimeType = relativePath?.endsWith('.svg') ? 'image/svg+xml' : 'image/jpeg';
    } else {
      const media = vaultDb.data.media.find((m) => m.id === id);
      if (!media) {
        res.status(404).json({ error: 'Media item not found.' });
        return;
      }
      relativePath = variant === 'thumb' && media.thumbnailPath ? media.thumbnailPath : media.storagePath;
      mimeType = media.mimeType || (relativePath?.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream');
      downloadName = media.fileName || path.basename(relativePath || 'file');
    }

    if (!relativePath) {
      const media = vaultDb.data.media.find((m) => m.id === id);
      res.status(404).json({
        error: media?.storageObjectPath?.startsWith('firestore-chunks/')
          ? 'File is safely stored in free Cloud (Firestore) and pending cache sync. Open Admin portal to restore.'
          : 'Private file path unavailable.',
        ...(media?.storageObjectPath?.startsWith('firestore-chunks/')
          ? { needsFirestoreRestore: true }
          : {}),
      });
      return;
    }

    const resolved = resolveConfinedPath(PRIVATE_STORAGE_DIR, relativePath);
    if (!resolved || !fs.existsSync(resolved)) {
      const media = vaultDb.data.media.find((m) => m.id === id);
      res.status(404).json({
        error: media?.storageObjectPath?.startsWith('firestore-chunks/')
          ? 'File is safely stored in free Cloud (Firestore) and pending cache sync. Open Admin portal to restore.'
          : 'Stored file not found.',
        ...(media?.storageObjectPath?.startsWith('firestore-chunks/')
          ? { needsFirestoreRestore: true }
          : {}),
      });
      return;
    }

    const stat = fs.statSync(resolved);
    const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Last-Modified', stat.mtime.toUTCString());
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Type', mimeType);
    if (downloadName && req.query.download === '1') {
      const safeHeaderName = downloadName.replace(/[^a-zA-Z0-9._ -]/g, '_');
      res.setHeader('Content-Disposition', `attachment; filename="${safeHeaderName}"`);
    } else if (downloadName && ALLOWED_DOCUMENT_MIMES.has(mimeType)) {
      const safeHeaderName = downloadName.replace(/[^a-zA-Z0-9._ -]/g, '_');
      res.setHeader('Content-Disposition', `inline; filename="${safeHeaderName}"`);
    }

    if (req.headers['if-none-match'] === etag && !req.headers.range) {
      res.status(304).end();
      return;
    }

    // Support byte-range requests for video playback seeking
    const range = req.headers.range;
    if (range && mimeType.startsWith('video/')) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= stat.size) {
        res.status(416).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', end - start + 1);
      fs.createReadStream(resolved, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', stat.size);
    fs.createReadStream(resolved).pipe(res);
  });

  // =========================================================================
  // MEDIA ADMIN PORTAL ROUTES (Media Admin & Master Admin)
  // =========================================================================

  app.get('/api/admin/overview', requireMediaAdmin, (req: AuthedRequest, res) => {
    const sid = getSigningSessionId(req);
    const stats = getDynamicStats();
    const recentUploads = [...vaultDb.data.media]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 6)
      .map((m) => formatMediaItem(m, sid));
    const recentActivity = vaultDb.data.activityLogs.slice(0, 10);

    res.json({
      stats,
      recentUploads,
      recentActivity,
    });
  });

  app.post(
    '/api/admin/media/upload',
    requireMediaAdmin,
    (req, res, next) => {
      upload.array('files', 12)(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'Upload failed.' });
          return;
        }
        next();
      });
    },
    (req: AuthedRequest, res) => {
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'Select at least one image, video, PDF, or document file to upload.' });
        return;
      }

      const collectionId = typeof req.body.collectionId === 'string' ? req.body.collectionId.trim() : '';
      const collection = vaultDb.data.collections.find((c) => c.id === collectionId);
      if (!collection) {
        files.forEach((f) => safeUnlinkPrivateFile(`uploads/${f.filename}`));
        res.status(400).json({ error: 'A valid collection must be selected.' });
        return;
      }

      const baseTitle = typeof req.body.title === 'string' ? req.body.title.trim() : '';
      const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 1000) : '';
      const eventDate =
        typeof req.body.eventDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.eventDate)
          ? req.body.eventDate
          : new Date().toISOString().slice(0, 10);
      const isFeatured = req.body.isFeatured === 'true' || req.body.isFeatured === true;

      // Enforce per-type limits (25 MB images, 50 MB PDFs/documents, 150 MB videos)
      for (const file of files) {
        if (ALLOWED_IMAGE_MIMES.has(file.mimetype) && file.size > 25 * 1024 * 1024) {
          files.forEach((f) => safeUnlinkPrivateFile(`uploads/${f.filename}`));
          res.status(400).json({ error: `Image "${file.originalname}" exceeds the 25 MB limit.` });
          return;
        }
        if (ALLOWED_DOCUMENT_MIMES.has(file.mimetype) && file.size > 50 * 1024 * 1024) {
          files.forEach((f) => safeUnlinkPrivateFile(`uploads/${f.filename}`));
          res.status(400).json({ error: `Document "${file.originalname}" exceeds the 50 MB limit.` });
          return;
        }
      }

      const now = new Date().toISOString();
      const created: MediaRecord[] = [];
      const actor = req.adminProfile!;

      files.forEach((file, idx) => {
        const isVideo = ALLOWED_VIDEO_MIMES.has(file.mimetype);
        const isDocument = ALLOWED_DOCUMENT_MIMES.has(file.mimetype);
        const mediaType: MediaRecord['mediaType'] = isVideo
          ? 'video'
          : isDocument
          ? 'document'
          : 'photo';
        const cleanFileName = file.originalname.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        const title =
          baseTitle.length > 0
            ? files.length > 1
              ? `${baseTitle} (${idx + 1})`
              : baseTitle
            : cleanFileName || `Campus Memory ${idx + 1}`;

        const rec: MediaRecord = {
          id: `med-${crypto.randomUUID()}`,
          title: title.slice(0, 140),
          description,
          mediaType,
          storagePath: `uploads/${file.filename}`,
          storageObjectPath: null,
          fileName: file.originalname.slice(0, 255),
          externalUrl: null,
          youtubeId: null,
          thumbnailPath: mediaType === 'photo' ? `uploads/${file.filename}` : null,
          mimeType: file.mimetype,
          fileSizeBytes: file.size,
          collectionId: collection.id,
          uploadedBy: actor.id,
          uploadedByName: actor.displayName,
          eventDate,
          isFeatured,
          createdAt: now,
          updatedAt: now,
        };
        vaultDb.data.media.unshift(rec);
        created.push(rec);
      });

      vaultDb.save();
      vaultDb.recordActivity({
        actorId: actor.id,
        actorUsername: actor.username,
        actorRole: actor.role,
        action: 'MEDIA_UPLOADED',
        targetType: 'media',
        targetId: created[0]?.id || null,
        details: `Uploaded ${created.length} file(s) into "${collection.name}".`,
        ipAddress: getClientIp(req),
      });

      broadcastVaultChange({
        type: 'media:created',
        entityIds: created.map((m) => m.id),
        collectionId: collection.id,
      });

      const sid = getSigningSessionId(req);
      res.status(201).json({
        items: created.map((m) => formatMediaItem(m, sid)),
      });
    }
  );

  // Register files permanently uploaded directly to Firebase Cloud Storage
  const cloudRegisterItemSchema = z.object({
    id: z.string().trim().min(3).max(120).regex(/^[a-zA-Z0-9_-]+$/).optional(),
    title: z.string().trim().max(140).optional().default(''),
    description: z.string().trim().max(1000).optional().default(''),
    mediaType: z.enum(['photo', 'video', 'document']),
    downloadUrl: z.string().trim().min(10).max(2048),
    storageObjectPath: z.string().trim().min(5).max(512),
    fileName: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(3).max(160),
    fileSizeBytes: z.number().int().min(1).max(150 * 1024 * 1024),
    collectionId: z.string().trim().min(1).max(120),
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    isFeatured: z.boolean().optional().default(false),
  });

  const cloudRegisterSchema = z.object({
    items: z.array(cloudRegisterItemSchema).min(1).max(20),
  });

  app.post('/api/admin/media/cloud-register', requireMediaAdmin, (req: AuthedRequest, res) => {
    const parsed = cloudRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid cloud media payload.' });
      return;
    }

    const now = new Date().toISOString();
    const actor = req.adminProfile!;
    const created: MediaRecord[] = [];
    const totalCount = parsed.data.items.length;

    for (let idx = 0; idx < parsed.data.items.length; idx += 1) {
      const item = parsed.data.items[idx];
      const col = vaultDb.data.collections.find((c) => c.id === item.collectionId);
      if (!col) {
        res.status(400).json({ error: 'Selected collection not found.' });
        return;
      }
      const safeUrl = validateSafeExternalUrl(item.downloadUrl);
      if (!safeUrl || !safeUrl.startsWith('https://')) {
        res.status(400).json({ error: 'Cloud Storage download URL must be a valid HTTPS URL.' });
        return;
      }
      if (
        !item.storageObjectPath.startsWith('archive-media/') ||
        item.storageObjectPath.includes('..') ||
        item.storageObjectPath.includes('\\')
      ) {
        res.status(400).json({ error: 'Invalid Cloud Storage object path.' });
        return;
      }
      if (!ALLOWED_UPLOAD_MIMES.has(item.mimeType.toLowerCase())) {
        res.status(400).json({ error: `Unsupported file MIME type: ${item.mimeType}` });
        return;
      }

      const cleanFileName = item.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const title =
        item.title.trim().length > 0
          ? totalCount > 1
            ? `${item.title.trim()} (${idx + 1})`
            : item.title.trim()
          : cleanFileName || `Campus Memory ${idx + 1}`;

      const existing = item.id
        ? vaultDb.data.media.find((m) => m.id === item.id)
        : undefined;

      if (existing) {
        existing.title = title.slice(0, 140);
        existing.description = item.description;
        existing.mediaType = item.mediaType;
        existing.storagePath = null;
        existing.storageObjectPath = item.storageObjectPath;
        existing.fileName = item.fileName;
        existing.externalUrl = safeUrl;
        existing.youtubeId = null;
        existing.thumbnailPath = null;
        existing.mimeType = item.mimeType.toLowerCase();
        existing.fileSizeBytes = item.fileSizeBytes;
        existing.collectionId = col.id;
        existing.uploadedBy = actor.id;
        existing.uploadedByName = actor.displayName;
        existing.eventDate = item.eventDate || existing.eventDate || now.slice(0, 10);
        existing.isFeatured = item.isFeatured;
        existing.updatedAt = now;
        created.push(existing);
      } else {
        const rec: MediaRecord = {
          id: item.id || `med-${crypto.randomUUID()}`,
          title: title.slice(0, 140),
          description: item.description,
          mediaType: item.mediaType,
          storagePath: null,
          storageObjectPath: item.storageObjectPath,
          fileName: item.fileName,
          externalUrl: safeUrl,
          youtubeId: null,
          thumbnailPath: null,
          mimeType: item.mimeType.toLowerCase(),
          fileSizeBytes: item.fileSizeBytes,
          collectionId: col.id,
          uploadedBy: actor.id,
          uploadedByName: actor.displayName,
          eventDate: item.eventDate || now.slice(0, 10),
          isFeatured: item.isFeatured,
          createdAt: now,
          updatedAt: now,
        };
        vaultDb.data.media.unshift(rec);
        created.push(rec);
      }
    }

    vaultDb.save();
    vaultDb.recordActivity({
      actorId: actor.id,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'CLOUD_MEDIA_UPLOADED',
      targetType: 'media',
      targetId: created[0]?.id || null,
      details: `Permanently stored ${created.length} file(s) in Firebase Cloud Storage.`,
      ipAddress: getClientIp(req),
    });

    broadcastVaultChange({
      type: 'media:created',
      entityIds: created.map((m) => m.id),
      collectionId: created[0]?.collectionId,
    });

    const sid = getSigningSessionId(req);
    res.status(201).json({
      items: created.map((m) => formatMediaItem(m, sid)),
    });
  });

  // Register a file permanently saved in FREE Cloud Firestore chunks and cache it on the server
  // so students and all devices can stream/download it smoothly without billing.
  app.post(
    '/api/admin/media/firestore-register',
    requireMediaAdmin,
    (req, res, next) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'Cache upload failed.' });
          return;
        }
        next();
      });
    },
    (req: AuthedRequest, res) => {
      const file = req.file as Express.Multer.File | undefined;
      if (!file) {
        res.status(400).json({ error: 'File payload is required.' });
        return;
      }

      const id =
        typeof req.body.id === 'string' && /^[a-zA-Z0-9_-]{3,120}$/.test(req.body.id.trim())
          ? req.body.id.trim()
          : '';
      const storageObjectPath =
        typeof req.body.storageObjectPath === 'string' ? req.body.storageObjectPath.trim() : '';
      const collectionId =
        typeof req.body.collectionId === 'string' ? req.body.collectionId.trim() : '';
      const collection = vaultDb.data.collections.find((c) => c.id === collectionId);

      if (
        !id ||
        !collection ||
        !storageObjectPath.startsWith('firestore-chunks/') ||
        storageObjectPath.includes('..') ||
        storageObjectPath.includes('\\')
      ) {
        safeUnlinkPrivateFile(`uploads/${file.filename}`);
        res.status(400).json({ error: 'Invalid free Firestore media registration payload.' });
        return;
      }

      if (file.size > 16 * 1024 * 1024) {
        safeUnlinkPrivateFile(`uploads/${file.filename}`);
        res.status(400).json({ error: 'File exceeds the 15 MB free-tier cache limit.' });
        return;
      }

      const isVideo = ALLOWED_VIDEO_MIMES.has(file.mimetype);
      const isDocument = ALLOWED_DOCUMENT_MIMES.has(file.mimetype);
      const mediaType: MediaRecord['mediaType'] = isVideo
        ? 'video'
        : isDocument
        ? 'document'
        : 'photo';

      const originalName =
        typeof req.body.fileName === 'string' && req.body.fileName.trim()
          ? req.body.fileName.trim().slice(0, 255)
          : file.originalname.slice(0, 255);
      const cleanName = originalName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const title =
        typeof req.body.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 140)
          : (cleanName || 'Campus Memory').slice(0, 140);
      const description =
        typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 1000) : '';
      const eventDate =
        typeof req.body.eventDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.eventDate)
          ? req.body.eventDate
          : new Date().toISOString().slice(0, 10);
      const isFeatured = req.body.isFeatured === 'true' || req.body.isFeatured === true;
      const now = new Date().toISOString();
      const actor = req.adminProfile!;

      const existing = vaultDb.data.media.find((m) => m.id === id);
      let record: MediaRecord;
      if (existing) {
        const oldPath = existing.storagePath;
        existing.title = title;
        existing.description = description;
        existing.mediaType = mediaType;
        existing.storagePath = `uploads/${file.filename}`;
        existing.storageObjectPath = storageObjectPath;
        existing.fileName = originalName;
        existing.externalUrl = null;
        existing.youtubeId = null;
        existing.thumbnailPath = mediaType === 'photo' ? `uploads/${file.filename}` : null;
        existing.mimeType = file.mimetype;
        existing.fileSizeBytes = file.size;
        existing.collectionId = collection.id;
        existing.uploadedBy = actor.id;
        existing.uploadedByName = actor.displayName;
        existing.eventDate = eventDate;
        existing.isFeatured = isFeatured;
        existing.updatedAt = now;
        record = existing;
        if (oldPath && oldPath !== existing.storagePath) {
          safeUnlinkPrivateFile(oldPath);
        }
      } else {
        record = {
          id,
          title,
          description,
          mediaType,
          storagePath: `uploads/${file.filename}`,
          storageObjectPath,
          fileName: originalName,
          externalUrl: null,
          youtubeId: null,
          thumbnailPath: mediaType === 'photo' ? `uploads/${file.filename}` : null,
          mimeType: file.mimetype,
          fileSizeBytes: file.size,
          collectionId: collection.id,
          uploadedBy: actor.id,
          uploadedByName: actor.displayName,
          eventDate,
          isFeatured,
          createdAt: now,
          updatedAt: now,
        };
        vaultDb.data.media.unshift(record);
      }

      vaultDb.save();
      vaultDb.recordActivity({
        actorId: actor.id,
        actorUsername: actor.username,
        actorRole: actor.role,
        action: existing ? 'MEDIA_REPLACED' : 'CLOUD_MEDIA_UPLOADED',
        targetType: 'media',
        targetId: record.id,
        details: `${existing ? 'Replaced' : 'Permanently stored'} "${record.title}" in Free Cloud (Firestore).`,
        ipAddress: getClientIp(req),
      });

      broadcastVaultChange({
        type: existing ? 'media:updated' : 'media:created',
        entityId: record.id,
        collectionId: record.collectionId,
      });

      res.status(existing ? 200 : 201).json({
        item: formatMediaItem(record, getSigningSessionId(req)),
      });
    }
  );

  // Restore a permanently stored free-tier Firestore chunked file back into the server read cache
  app.post(
    '/api/admin/media/:id/firestore-restore',
    requireMediaAdmin,
    (req, res, next) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'Restore upload failed.' });
          return;
        }
        next();
      });
    },
    (req: AuthedRequest, res) => {
      const file = req.file as Express.Multer.File | undefined;
      if (!file) {
        res.status(400).json({ error: 'Restored file payload is required.' });
        return;
      }

      const rec = vaultDb.data.media.find((m) => m.id === req.params.id);
      if (!rec || !rec.storageObjectPath?.startsWith('firestore-chunks/')) {
        safeUnlinkPrivateFile(`uploads/${file.filename}`);
        res.status(404).json({ error: 'Firestore-backed media record not found.' });
        return;
      }

      const oldPath = rec.storagePath;
      rec.storagePath = `uploads/${file.filename}`;
      rec.thumbnailPath = rec.mediaType === 'photo' ? `uploads/${file.filename}` : null;
      rec.mimeType = file.mimetype || rec.mimeType;
      rec.fileSizeBytes = file.size;
      if (typeof req.body.storageObjectPath === 'string' && req.body.storageObjectPath.startsWith('firestore-chunks/')) {
        rec.storageObjectPath = req.body.storageObjectPath.trim();
      }
      if (typeof req.body.fileName === 'string' && req.body.fileName.trim()) {
        rec.fileName = req.body.fileName.trim().slice(0, 255);
      }
      rec.updatedAt = new Date().toISOString();
      vaultDb.save();
      if (oldPath && oldPath !== rec.storagePath) {
        safeUnlinkPrivateFile(oldPath);
      }

      broadcastVaultChange({
        type: 'media:updated',
        entityId: rec.id,
        collectionId: rec.collectionId,
      });

      res.json({
        item: formatMediaItem(rec, getSigningSessionId(req)),
      });
    }
  );

  // Non-destructive merge/hydration from Cloud Firestore into server state across restarts & browsers
  const cloudHydrateSchema = z.object({
    collections: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
          name: z.string().trim().min(1).max(80),
          slug: z.string().trim().min(1).max(96),
          description: z.string().max(400).optional().default(''),
          sortOrder: z.number().int().min(0).max(10000).optional().default(0),
          createdAt: z.string().optional(),
          updatedAt: z.string().optional(),
        })
      )
      .max(200),
    media: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
          title: z.string().trim().min(1).max(140),
          description: z.string().max(1000).optional().default(''),
          mediaType: z.enum(['photo', 'video', 'document', 'youtube', 'external_image', 'external_video']),
          externalUrl: z.string().max(2048).nullable().optional(),
          downloadUrl: z.string().max(2048).nullable().optional(),
          storageObjectPath: z.string().max(512).nullable().optional(),
          storageMode: z.enum(['cloud_storage', 'firestore_chunks', 'external']).nullable().optional(),
          chunkCount: z.number().int().min(0).max(60).nullable().optional(),
          chunksReady: z.boolean().optional(),
          fileName: z.string().max(255).nullable().optional(),
          mimeType: z.string().max(160).nullable().optional(),
          fileSizeBytes: z.number().nullable().optional(),
          uploadedByName: z.string().max(100).nullable().optional(),
          collectionId: z.string().trim().min(1).max(128),
          eventDate: z.string().max(32).optional(),
          isFeatured: z.boolean().optional().default(false),
          createdAt: z.string().optional(),
          updatedAt: z.string().optional(),
        })
      )
      .max(2000),
  });

  app.post('/api/admin/cloud/hydrate', requireMediaAdmin, (req: AuthedRequest, res) => {
    const parsed = cloudHydrateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid cloud snapshot.' });
      return;
    }

    const now = new Date().toISOString();
    let addedCollections = 0;
    let updatedCollections = 0;
    let addedMedia = 0;
    let updatedMedia = 0;

    for (const c of parsed.data.collections) {
      const existing = vaultDb.data.collections.find((x) => x.id === c.id);
      const cloudUpdatedMs = c.updatedAt ? Date.parse(c.updatedAt) : 0;
      if (!existing) {
        vaultDb.data.collections.push({
          id: c.id,
          name: c.name,
          slug: slugify(c.slug || c.name),
          description: c.description || '',
          coverMediaId: null,
          coverStoragePath: 'seed/special-moments-golden.svg',
          sortOrder: c.sortOrder,
          createdBy: null,
          createdAt: c.createdAt || now,
          updatedAt: c.updatedAt || now,
        });
        addedCollections += 1;
      } else if (
        Number.isFinite(cloudUpdatedMs) &&
        cloudUpdatedMs > new Date(existing.updatedAt).getTime() + 1500
      ) {
        existing.name = c.name;
        existing.slug = slugify(c.slug || c.name);
        existing.description = c.description || '';
        existing.sortOrder = c.sortOrder;
        existing.updatedAt = c.updatedAt || now;
        updatedCollections += 1;
      }
    }

    const fallbackColId = vaultDb.data.collections[0]?.id || 'col-special-moments';
    const missingChunkMediaIds: string[] = [];

    for (const m of parsed.data.media) {
      const candidateUrl = m.downloadUrl || m.externalUrl || null;
      const safeUrl = candidateUrl ? validateSafeExternalUrl(candidateUrl) : null;
      const youtubeId =
        m.mediaType === 'youtube' && safeUrl ? extractYouTubeId(safeUrl) : null;
      const targetColId = vaultDb.data.collections.some((c) => c.id === m.collectionId)
        ? m.collectionId
        : fallbackColId;

      const isFirestoreChunkBacked =
        m.storageMode === 'firestore_chunks' ||
        Boolean(m.storageObjectPath && m.storageObjectPath.startsWith('firestore-chunks/'));
      const chunkIsReady = isFirestoreChunkBacked && m.chunksReady !== false;

      const existing = vaultDb.data.media.find((x) => x.id === m.id);
      const cloudUpdatedMs = m.updatedAt ? Date.parse(m.updatedAt) : 0;

      const hasPermanentCloudFile = Boolean(
        !isFirestoreChunkBacked && m.storageObjectPath && safeUrl && safeUrl.startsWith('https://')
      );
      const isCloudNewer =
        Number.isFinite(cloudUpdatedMs) &&
        cloudUpdatedMs > (existing ? new Date(existing.updatedAt).getTime() + 1500 : 0);

      if (!existing) {
        if (!safeUrl && !youtubeId && !chunkIsReady) {
          continue;
        }
        vaultDb.data.media.unshift({
          id: m.id,
          title: m.title,
          description: m.description || '',
          mediaType: m.mediaType,
          storagePath: null,
          storageObjectPath: m.storageObjectPath || null,
          fileName: m.fileName || null,
          externalUrl: chunkIsReady ? null : safeUrl,
          youtubeId,
          thumbnailPath: null,
          mimeType: m.mimeType || null,
          fileSizeBytes: typeof m.fileSizeBytes === 'number' ? m.fileSizeBytes : null,
          collectionId: targetColId,
          uploadedBy: null,
          uploadedByName: m.uploadedByName || 'Section Archive',
          eventDate: m.eventDate || now.slice(0, 10),
          isFeatured: Boolean(m.isFeatured),
          createdAt: m.createdAt || now,
          updatedAt: m.updatedAt || now,
        });
        addedMedia += 1;
        if (chunkIsReady) {
          missingChunkMediaIds.push(m.id);
        }
      } else {
        const versionChanged =
          chunkIsReady &&
          Boolean(m.storageObjectPath) &&
          existing.storageObjectPath !== m.storageObjectPath;

        if (
          isCloudNewer ||
          (!existing.externalUrl && safeUrl && !chunkIsReady) ||
          (!existing.storageObjectPath && m.storageObjectPath) ||
          (Boolean(existing.storagePath) && hasPermanentCloudFile) ||
          versionChanged
        ) {
          existing.title = m.title;
          existing.description = m.description || '';
          existing.collectionId = targetColId;
          existing.eventDate = m.eventDate || existing.eventDate;
          existing.isFeatured = Boolean(m.isFeatured);
          if (hasPermanentCloudFile) {
            existing.mediaType = m.mediaType;
            existing.storagePath = null;
            existing.thumbnailPath = null;
            existing.externalUrl = safeUrl;
            existing.storageObjectPath = m.storageObjectPath || null;
            existing.youtubeId = null;
          } else if (chunkIsReady) {
            existing.mediaType = m.mediaType;
            existing.storageObjectPath = m.storageObjectPath || existing.storageObjectPath;
            existing.externalUrl = null;
            existing.youtubeId = null;
          } else {
            if (isCloudNewer) {
              existing.mediaType = m.mediaType;
              if (youtubeId) existing.youtubeId = youtubeId;
            }
            if (safeUrl && !existing.storagePath) {
              existing.externalUrl = safeUrl;
            }
            if (m.storageObjectPath) {
              existing.storageObjectPath = m.storageObjectPath;
            }
          }
          if (m.fileName) {
            existing.fileName = m.fileName;
          }
          if (m.mimeType) {
            existing.mimeType = m.mimeType;
          }
          if (typeof m.fileSizeBytes === 'number') {
            existing.fileSizeBytes = m.fileSizeBytes;
          }
          if (m.uploadedByName) {
            existing.uploadedByName = m.uploadedByName;
          }
          if (m.updatedAt) {
            existing.updatedAt = m.updatedAt;
          }
          updatedMedia += 1;
        }

        if (chunkIsReady) {
          const resolved = existing.storagePath
            ? resolveConfinedPath(PRIVATE_STORAGE_DIR, existing.storagePath)
            : null;
          if (!resolved || !fs.existsSync(resolved) || versionChanged) {
            missingChunkMediaIds.push(m.id);
          }
        }
      }
    }

    if (addedCollections > 0 || updatedCollections > 0 || addedMedia > 0 || updatedMedia > 0) {
      vaultDb.data.media.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      vaultDb.save();
      if (addedCollections > 0 || updatedCollections > 0) {
        broadcastVaultChange({ type: 'collection:changed' });
      }
      if (addedMedia > 0 || updatedMedia > 0) {
        broadcastVaultChange({ type: 'media:created' });
      }
    }

    res.json({
      ok: true,
      addedCollections,
      updatedCollections,
      addedMedia,
      updatedMedia,
      missingChunkMediaIds,
    });
  });

  const externalMediaSchema = z.object({
    title: z.string().trim().min(1, 'Title is required.').max(140),
    description: z.string().trim().max(1000).optional().default(''),
    mediaType: z.enum(['youtube', 'external_image', 'external_video']),
    externalUrl: z.string().trim().min(5).max(2048),
    collectionId: z.string().trim().min(1),
    eventDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    isFeatured: z.boolean().optional().default(false),
  });

  app.post('/api/admin/media/external', requireMediaAdmin, (req: AuthedRequest, res) => {
    const parsed = externalMediaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid media URL payload.' });
      return;
    }

    const body = parsed.data;
    const collection = vaultDb.data.collections.find((c) => c.id === body.collectionId);
    if (!collection) {
      res.status(400).json({ error: 'Selected collection not found.' });
      return;
    }

    const safeUrl = validateSafeExternalUrl(body.externalUrl);
    if (!safeUrl) {
      res.status(400).json({ error: 'Please provide a valid public http(s) URL.' });
      return;
    }

    let youtubeId: string | null = null;
    if (body.mediaType === 'youtube') {
      youtubeId = extractYouTubeId(safeUrl);
      if (!youtubeId) {
        res.status(400).json({ error: 'Please enter a valid YouTube watch, share, or embed URL.' });
        return;
      }
    }

    const actor = req.adminProfile!;
    const now = new Date().toISOString();
    const rec: MediaRecord = {
      id: `med-${crypto.randomUUID()}`,
      title: body.title,
      description: body.description,
      mediaType: body.mediaType,
      storagePath: null,
      externalUrl: safeUrl,
      youtubeId,
      thumbnailPath: null,
      mimeType:
        body.mediaType === 'youtube'
          ? 'video/youtube'
          : body.mediaType === 'external_video'
          ? 'video/mp4'
          : 'image/external',
      fileSizeBytes: null,
      collectionId: collection.id,
      uploadedBy: actor.id,
      uploadedByName: actor.displayName,
      eventDate: body.eventDate || now.slice(0, 10),
      isFeatured: body.isFeatured,
      createdAt: now,
      updatedAt: now,
    };

    vaultDb.data.media.unshift(rec);
    vaultDb.save();

    vaultDb.recordActivity({
      actorId: actor.id,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'EXTERNAL_MEDIA_ADDED',
      targetType: 'media',
      targetId: rec.id,
      details: `Added ${body.mediaType} "${rec.title}" to "${collection.name}".`,
      ipAddress: getClientIp(req),
    });

    broadcastVaultChange({
      type: 'media:created',
      entityId: rec.id,
      entityIds: [rec.id],
      collectionId: collection.id,
    });

    res.status(201).json(formatMediaItem(rec, getSigningSessionId(req)));
  });

  const updateMediaSchema = z.object({
    title: z.string().trim().min(1).max(140).optional(),
    description: z.string().trim().max(1000).optional(),
    collectionId: z.string().trim().min(1).optional(),
    eventDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    isFeatured: z.boolean().optional(),
    externalUrl: z.string().trim().max(2048).optional(),
  });

  app.patch('/api/admin/media/:id', requireMediaAdmin, (req: AuthedRequest, res) => {
    const rec = vaultDb.data.media.find((m) => m.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Media item not found.' });
      return;
    }

    const parsed = updateMediaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update fields.' });
      return;
    }

    const body = parsed.data;
    if (body.collectionId) {
      const colExists = vaultDb.data.collections.some((c) => c.id === body.collectionId);
      if (!colExists) {
        res.status(400).json({ error: 'Target collection does not exist.' });
        return;
      }
      rec.collectionId = body.collectionId;
    }
    if (body.title !== undefined) rec.title = body.title;
    if (body.description !== undefined) rec.description = body.description;
    if (body.eventDate !== undefined) rec.eventDate = body.eventDate;
    if (body.isFeatured !== undefined) rec.isFeatured = body.isFeatured;
    if (body.externalUrl !== undefined && !rec.storagePath) {
      const safe = validateSafeExternalUrl(body.externalUrl);
      if (!safe) {
        res.status(400).json({ error: 'Invalid external URL.' });
        return;
      }
      if (rec.mediaType === 'youtube') {
        const yt = extractYouTubeId(safe);
        if (!yt) {
          res.status(400).json({ error: 'Invalid YouTube URL.' });
          return;
        }
        rec.youtubeId = yt;
      }
      rec.externalUrl = safe;
    }

    rec.updatedAt = new Date().toISOString();
    vaultDb.save();

    const actor = req.adminProfile!;
    vaultDb.recordActivity({
      actorId: actor.id,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'MEDIA_UPDATED',
      targetType: 'media',
      targetId: rec.id,
      details: `Updated metadata for "${rec.title}".`,
      ipAddress: getClientIp(req),
    });

    broadcastVaultChange({
      type: 'media:updated',
      entityId: rec.id,
      collectionId: rec.collectionId,
    });

    res.json(formatMediaItem(rec, getSigningSessionId(req)));
  });

  app.post(
    '/api/admin/media/:id/replace',
    requireMediaAdmin,
    (req, res, next) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'File replacement failed.' });
          return;
        }
        next();
      });
    },
    (req: AuthedRequest, res) => {
      const rec = vaultDb.data.media.find((m) => m.id === req.params.id);
      const file = req.file;
      if (!rec) {
        if (file) safeUnlinkPrivateFile(`uploads/${file.filename}`);
        res.status(404).json({ error: 'Media item not found.' });
        return;
      }
      if (!file) {
        res.status(400).json({ error: 'Please select a replacement file.' });
        return;
      }
      if (ALLOWED_IMAGE_MIMES.has(file.mimetype) && file.size > 25 * 1024 * 1024) {
        safeUnlinkPrivateFile(`uploads/${file.filename}`);
        res.status(400).json({ error: 'Image exceeds the 25 MB limit.' });
        return;
      }
      if (ALLOWED_DOCUMENT_MIMES.has(file.mimetype) && file.size > 50 * 1024 * 1024) {
        safeUnlinkPrivateFile(`uploads/${file.filename}`);
        res.status(400).json({ error: 'Document exceeds the 50 MB limit.' });
        return;
      }

      const oldPath = rec.storagePath;
      const oldCloudPath = rec.storageObjectPath || null;
      const isVideo = ALLOWED_VIDEO_MIMES.has(file.mimetype);
      const isDocument = ALLOWED_DOCUMENT_MIMES.has(file.mimetype);
      rec.mediaType = isVideo ? 'video' : isDocument ? 'document' : 'photo';
      rec.storagePath = `uploads/${file.filename}`;
      rec.storageObjectPath = null;
      rec.fileName = file.originalname.slice(0, 255);
      rec.thumbnailPath = rec.mediaType === 'photo' ? `uploads/${file.filename}` : null;
      rec.externalUrl = null;
      rec.youtubeId = null;
      rec.mimeType = file.mimetype;
      rec.fileSizeBytes = file.size;
      rec.updatedAt = new Date().toISOString();
      vaultDb.save();
      safeUnlinkPrivateFile(oldPath);

      const actor = req.adminProfile!;
      vaultDb.recordActivity({
        actorId: actor.id,
        actorUsername: actor.username,
        actorRole: actor.role,
        action: 'MEDIA_REPLACED',
        targetType: 'media',
        targetId: rec.id,
        details: `Replaced media file for "${rec.title}".${oldCloudPath ? ' (Old cloud object cleared)' : ''}`,
        ipAddress: getClientIp(req),
      });

      broadcastVaultChange({
        type: 'media:updated',
        entityId: rec.id,
        collectionId: rec.collectionId,
      });

      res.json(formatMediaItem(rec, getSigningSessionId(req)));
    }
  );

  const cloudReplaceSchema = z.object({
    mediaType: z.enum(['photo', 'video', 'document']),
    downloadUrl: z.string().trim().min(10).max(2048),
    storageObjectPath: z.string().trim().min(5).max(512),
    fileName: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(3).max(160),
    fileSizeBytes: z.number().int().min(1).max(150 * 1024 * 1024),
  });

  app.post('/api/admin/media/:id/cloud-replace', requireMediaAdmin, (req: AuthedRequest, res) => {
    const rec = vaultDb.data.media.find((m) => m.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Media item not found.' });
      return;
    }

    const parsed = cloudReplaceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid cloud replacement payload.' });
      return;
    }

    const body = parsed.data;
    const safeUrl = validateSafeExternalUrl(body.downloadUrl);
    if (!safeUrl || !safeUrl.startsWith('https://')) {
      res.status(400).json({ error: 'Cloud Storage download URL must be valid HTTPS.' });
      return;
    }
    if (
      !body.storageObjectPath.startsWith('archive-media/') ||
      body.storageObjectPath.includes('..') ||
      body.storageObjectPath.includes('\\')
    ) {
      res.status(400).json({ error: 'Invalid Cloud Storage object path.' });
      return;
    }
    if (!ALLOWED_UPLOAD_MIMES.has(body.mimeType.toLowerCase())) {
      res.status(400).json({ error: `Unsupported file MIME type: ${body.mimeType}` });
      return;
    }

    const oldLocalPath = rec.storagePath;
    const oldCloudPath = rec.storageObjectPath || null;

    rec.mediaType = body.mediaType;
    rec.storagePath = null;
    rec.storageObjectPath = body.storageObjectPath;
    rec.fileName = body.fileName;
    rec.thumbnailPath = null;
    rec.externalUrl = safeUrl;
    rec.youtubeId = null;
    rec.mimeType = body.mimeType.toLowerCase();
    rec.fileSizeBytes = body.fileSizeBytes;
    rec.updatedAt = new Date().toISOString();
    vaultDb.save();
    safeUnlinkPrivateFile(oldLocalPath);

    const actor = req.adminProfile!;
    vaultDb.recordActivity({
      actorId: actor.id,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'MEDIA_REPLACED',
      targetType: 'media',
      targetId: rec.id,
      details: `Replaced Cloud Storage file for "${rec.title}".`,
      ipAddress: getClientIp(req),
    });

    broadcastVaultChange({
      type: 'media:updated',
      entityId: rec.id,
      collectionId: rec.collectionId,
    });

    res.json({
      item: formatMediaItem(rec, getSigningSessionId(req)),
      replacedStorageObjectPath:
        oldCloudPath && oldCloudPath !== body.storageObjectPath ? oldCloudPath : null,
    });
  });

  app.delete('/api/admin/media/:id', requireMediaAdmin, (req: AuthedRequest, res) => {
    const idx = vaultDb.data.media.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Media item not found.' });
      return;
    }

    const [removed] = vaultDb.data.media.splice(idx, 1);
    vaultDb.data.collections.forEach((c) => {
      if (c.coverMediaId === removed.id) {
        c.coverMediaId = null;
      }
    });
    vaultDb.save();
    safeUnlinkPrivateFile(removed.storagePath);

    const actor = req.adminProfile!;
    vaultDb.recordActivity({
      actorId: actor.id,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'MEDIA_DELETED',
      targetType: 'media',
      targetId: removed.id,
      details: `Deleted media "${removed.title}".`,
      ipAddress: getClientIp(req),
    });

    broadcastVaultChange({
      type: 'media:deleted',
      entityId: removed.id,
      entityIds: [removed.id],
      collectionId: removed.collectionId,
    });

    res.json({
      ok: true,
      deletedId: removed.id,
      deletedStorageObjectPaths: removed.storageObjectPath ? [removed.storageObjectPath] : [],
    });
  });

  app.post('/api/admin/media/bulk-delete', requireMediaAdmin, (req: AuthedRequest, res) => {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    if (ids.length === 0) {
      res.status(400).json({ error: 'Select at least one media item to delete.' });
      return;
    }

    const idSet = new Set(ids);
    const toRemove = vaultDb.data.media.filter((m) => idSet.has(m.id));
    vaultDb.data.media = vaultDb.data.media.filter((m) => !idSet.has(m.id));
    vaultDb.data.collections.forEach((c) => {
      if (c.coverMediaId && idSet.has(c.coverMediaId)) {
        c.coverMediaId = null;
      }
    });
    vaultDb.save();
    toRemove.forEach((m) => safeUnlinkPrivateFile(m.storagePath));

    const actor = req.adminProfile!;
    vaultDb.recordActivity({
      actorId: actor.id,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'MEDIA_BULK_DELETED',
      targetType: 'media',
      targetId: null,
      details: `Bulk deleted ${toRemove.length} media item(s).`,
      ipAddress: getClientIp(req),
    });

    broadcastVaultChange({
      type: 'media:deleted',
      entityIds: toRemove.map((m) => m.id),
    });

    const deletedStorageObjectPaths = toRemove
      .map((m) => m.storageObjectPath)
      .filter((p): p is string => Boolean(p));

    res.json({
      ok: true,
      deletedCount: toRemove.length,
      deletedStorageObjectPaths,
    });
  });

  // Collection Management
  const createCollectionSchema = z.object({
    name: z.string().trim().min(2, 'Collection name must be at least 2 characters.').max(80),
    description: z.string().trim().max(400).optional().default(''),
    coverMediaId: z.string().nullable().optional(),
  });

  app.post('/api/admin/collections', requireMediaAdmin, (req: AuthedRequest, res) => {
    const parsed = createCollectionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid collection data.' });
      return;
    }

    const baseSlug = slugify(parsed.data.name);
    let slug = baseSlug;
    let suffix = 2;
    while (vaultDb.data.collections.some((c) => c.slug === slug)) {
      slug = `${baseSlug}-${suffix++}`;
    }

    const maxOrder = vaultDb.data.collections.reduce((max, c) => Math.max(max, c.sortOrder), 0);
    const now = new Date().toISOString();
    const actor = req.adminProfile!;

    const col = {
      id: `col-${crypto.randomUUID()}`,
      name: parsed.data.name,
      slug,
      description: parsed.data.description,
      coverMediaId: parsed.data.coverMediaId || null,
      coverStoragePath: 'seed/special-moments-golden.svg',
      sortOrder: maxOrder + 1,
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    };

    vaultDb.data.collections.push(col);
    vaultDb.save();

    vaultDb.recordActivity({
      actorId: actor.id,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'COLLECTION_CREATED',
      targetType: 'collection',
      targetId: col.id,
      details: `Created collection "${col.name}".`,
      ipAddress: getClientIp(req),
    });

    broadcastVaultChange({
      type: 'collection:changed',
      entityId: col.id,
      collectionId: col.id,
    });

    res.status(201).json(formatCollection(col, getSigningSessionId(req)));
  });

  const updateCollectionSchema = z.object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(400).optional(),
    coverMediaId: z.string().nullable().optional(),
    sortOrder: z.number().int().min(0).max(10000).optional(),
  });

  app.patch('/api/admin/collections/:id', requireMediaAdmin, (req: AuthedRequest, res) => {
    const col = vaultDb.data.collections.find((c) => c.id === req.params.id);
    if (!col) {
      res.status(404).json({ error: 'Collection not found.' });
      return;
    }

    const parsed = updateCollectionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid collection update.' });
      return;
    }

    if (parsed.data.name !== undefined) col.name = parsed.data.name;
    if (parsed.data.description !== undefined) col.description = parsed.data.description;
    if (parsed.data.coverMediaId !== undefined) col.coverMediaId = parsed.data.coverMediaId;
    if (parsed.data.sortOrder !== undefined) col.sortOrder = parsed.data.sortOrder;
    col.updatedAt = new Date().toISOString();
    vaultDb.save();

    const actor = req.adminProfile!;
    vaultDb.recordActivity({
      actorId: actor.id,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'COLLECTION_UPDATED',
      targetType: 'collection',
      targetId: col.id,
      details: `Updated collection "${col.name}".`,
      ipAddress: getClientIp(req),
    });

    broadcastVaultChange({
      type: 'collection:changed',
      entityId: col.id,
      collectionId: col.id,
    });

    res.json(formatCollection(col, getSigningSessionId(req)));
  });

  app.post('/api/admin/collections/reorder', requireMediaAdmin, (req: AuthedRequest, res) => {
    const orderedIds = Array.isArray(req.body?.orderedIds)
      ? req.body.orderedIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    orderedIds.forEach((id: string, index: number) => {
      const col = vaultDb.data.collections.find((c) => c.id === id);
      if (col) {
        col.sortOrder = index + 1;
        col.updatedAt = new Date().toISOString();
      }
    });
    vaultDb.save();
    broadcastVaultChange({ type: 'collection:changed' });
    res.json({ ok: true });
  });

  app.delete('/api/admin/collections/:id', requireMediaAdmin, (req: AuthedRequest, res) => {
    const colIdx = vaultDb.data.collections.findIndex((c) => c.id === req.params.id);
    if (colIdx === -1) {
      res.status(404).json({ error: 'Collection not found.' });
      return;
    }

    if (vaultDb.data.collections.length <= 1) {
      res.status(400).json({ error: 'At least one collection must remain in CSM Memory lane.' });
      return;
    }

    const col = vaultDb.data.collections[colIdx];
    const attached = vaultDb.data.media.filter((m) => m.collectionId === col.id);
    const reassignTo = typeof req.query.reassignTo === 'string' ? req.query.reassignTo.trim() : '';

    if (attached.length > 0) {
      if (!reassignTo || reassignTo === col.id) {
        res.status(409).json({
          error: `This collection still contains ${attached.length} item(s). Choose a target collection to move them before deleting.`,
          attachedCount: attached.length,
        });
        return;
      }
      const targetExists = vaultDb.data.collections.some((c) => c.id === reassignTo);
      if (!targetExists) {
        res.status(400).json({ error: 'Reassignment target collection does not exist.' });
        return;
      }
      attached.forEach((m) => {
        m.collectionId = reassignTo;
        m.updatedAt = new Date().toISOString();
      });
    }

    vaultDb.data.collections.splice(colIdx, 1);
    vaultDb.save();

    const actor = req.adminProfile!;
    vaultDb.recordActivity({
      actorId: actor.id,
      actorUsername: actor.username,
      actorRole: actor.role,
      action: 'COLLECTION_DELETED',
      targetType: 'collection',
      targetId: col.id,
      details: `Deleted collection "${col.name}"${attached.length > 0 ? ` (reassigned ${attached.length} items)` : ''}.`,
      ipAddress: getClientIp(req),
    });

    broadcastVaultChange({
      type: 'collection:changed',
      entityId: col.id,
      collectionId: col.id,
    });

    res.json({ ok: true });
  });

  app.get('/api/admin/activity', requireMediaAdmin, (_req, res) => {
    res.json(vaultDb.data.activityLogs.slice(0, 120));
  });

  // Self password change for Media Admin (requires current password)
  app.post('/api/admin/account/password', requireMediaAdmin, (req: AuthedRequest, res) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const profile = req.adminProfile!;

    if (!verifyPassword(currentPassword, profile.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    const strength = evaluatePasswordStrength(newPassword, 8);
    if (!strength.valid) {
      res.status(400).json({ error: strength.issues[0] });
      return;
    }
    if (isPasswordAlreadyUsedByAdmin(newPassword, profile.id)) {
      res.status(409).json({
        error: 'This password is already used by another administrator. Please choose a unique password.',
      });
      return;
    }

    profile.passwordHash = hashPassword(newPassword);
    profile.mustChangePassword = false;
    profile.updatedAt = new Date().toISOString();
    vaultDb.save();

    vaultDb.recordActivity({
      actorId: profile.id,
      actorUsername: profile.displayName,
      actorRole: profile.role,
      action: 'ADMIN_SELF_PASSWORD_CHANGED',
      targetType: 'profile',
      targetId: profile.id,
      details: `${profile.displayName} updated their own access password.`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // =========================================================================
  // MASTER ADMIN PORTAL ROUTES (Strictly Master Admin ONLY)
  // =========================================================================

  app.get('/api/master/overview', requireMasterAdmin, (req: AuthedRequest, res) => {
    vaultDb.pruneExpired();
    const stats = getDynamicStats();
    const mediaAdmins = vaultDb.data.profiles.filter((p) => p.role === 'media_admin');
    const activeStudentSessions = vaultDb.data.accessSessions.filter(
      (s) => s.sessionType === 'student' && !s.revokedAt
    ).length;

    res.json({
      stats,
      totalMediaAdmins: mediaAdmins.length,
      activeMediaAdmins: mediaAdmins.filter((a) => a.isActive).length,
      passwordProtectionEnabled: vaultDb.data.websiteSettings.passwordProtectionEnabled,
      entryPasswordVersion: vaultDb.data.websiteSettings.entryPasswordVersion,
      activeStudentSessions,
      recentFailedAttempts: vaultDb.data.loginAttempts.length,
      masterProfile: toPublicProfile(req.adminProfile!),
      recentActivity: vaultDb.data.activityLogs.slice(0, 12),
    });
  });

  app.get('/api/master/admins', requireMasterAdmin, (_req, res) => {
    res.json(vaultDb.data.profiles.map(toPublicProfile));
  });

  const createAdminSchema = z.object({
    username: z.string().trim().max(40).optional(),
    displayName: z.string().trim().min(2, 'Enter a label or name for this admin.').max(80),
    password: z.string().min(8).max(128),
  });

  app.post('/api/master/admins', requireMasterAdmin, (req: AuthedRequest, res) => {
    const parsed = createAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin account data.' });
      return;
    }

    const strength = evaluatePasswordStrength(parsed.data.password, 8);
    if (!strength.valid) {
      res.status(400).json({ error: strength.issues[0] });
      return;
    }

    if (isPasswordAlreadyUsedByAdmin(parsed.data.password)) {
      res.status(409).json({
        error: 'This password is already assigned to another administrator. Choose a unique password.',
      });
      return;
    }

    const username = generateUniqueAdminHandle(
      parsed.data.username || parsed.data.displayName,
      'media_admin'
    );

    const now = new Date().toISOString();
    const master = req.adminProfile!;
    const created: ProfileRecord = {
      id: `adm-${crypto.randomUUID()}`,
      username,
      displayName: parsed.data.displayName,
      role: 'media_admin',
      passwordHash: hashPassword(parsed.data.password),
      isActive: true,
      mustChangePassword: false,
      lastLoginAt: null,
      createdBy: master.id,
      createdAt: now,
      updatedAt: now,
    };

    vaultDb.data.profiles.push(created);
    vaultDb.save();

    vaultDb.recordActivity({
      actorId: master.id,
      actorUsername: master.displayName,
      actorRole: master.role,
      action: 'MEDIA_ADMIN_CREATED',
      targetType: 'profile',
      targetId: created.id,
      details: `Created Media Admin "${created.displayName}".`,
      ipAddress: getClientIp(req),
    });

    res.status(201).json(toPublicProfile(created));
  });

  app.patch('/api/master/admins/:id', requireMasterAdmin, (req: AuthedRequest, res) => {
    const target = vaultDb.data.profiles.find((p) => p.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Administrator account not found.' });
      return;
    }
    if (target.role === 'master_admin') {
      res.status(400).json({ error: 'Master Admin account status cannot be modified here.' });
      return;
    }

    const master = req.adminProfile!;
    if (typeof req.body?.isActive === 'boolean') {
      target.isActive = req.body.isActive;
      if (!target.isActive) {
        // Immediately revoke active sessions of deactivated admin
        vaultDb.data.accessSessions.forEach((s) => {
          if (s.profileId === target.id) s.revokedAt = new Date().toISOString();
        });
      }
    }
    if (typeof req.body?.displayName === 'string' && req.body.displayName.trim().length >= 2) {
      target.displayName = req.body.displayName.trim().slice(0, 80);
    }
    target.updatedAt = new Date().toISOString();
    vaultDb.save();

    vaultDb.recordActivity({
      actorId: master.id,
      actorUsername: master.username,
      actorRole: master.role,
      action: target.isActive ? 'MEDIA_ADMIN_ACTIVATED' : 'MEDIA_ADMIN_DEACTIVATED',
      targetType: 'profile',
      targetId: target.id,
      details: `Updated Media Admin "${target.username}" (active: ${target.isActive}).`,
      ipAddress: getClientIp(req),
    });

    res.json(toPublicProfile(target));
  });

  // Master Admin resets/changes a Media Admin password WITHOUT knowing the old password
  app.post('/api/master/admins/:id/reset-password', requireMasterAdmin, (req: AuthedRequest, res) => {
    const target = vaultDb.data.profiles.find((p) => p.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Administrator account not found.' });
      return;
    }
    if (target.role !== 'media_admin') {
      res.status(400).json({ error: 'Use Master Admin Account Settings to change the Master Admin password.' });
      return;
    }

    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const strength = evaluatePasswordStrength(newPassword, 8);
    if (!strength.valid) {
      res.status(400).json({ error: strength.issues[0] });
      return;
    }
    if (isPasswordAlreadyUsedByAdmin(newPassword, target.id)) {
      res.status(409).json({
        error: 'This password is already assigned to another administrator. Choose a unique password.',
      });
      return;
    }

    const now = new Date().toISOString();
    target.passwordHash = hashPassword(newPassword);
    target.updatedAt = now;

    // Revoke existing sessions for this Media Admin so the new password takes effect immediately
    vaultDb.data.accessSessions.forEach((s) => {
      if (s.profileId === target.id) s.revokedAt = now;
    });
    vaultDb.save();

    const master = req.adminProfile!;
    vaultDb.recordActivity({
      actorId: master.id,
      actorUsername: master.displayName,
      actorRole: master.role,
      action: 'MEDIA_ADMIN_PASSWORD_RESET',
      targetType: 'profile',
      targetId: target.id,
      details: `Reset access password and invalidated sessions for Media Admin "${target.displayName}".`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  app.delete('/api/master/admins/:id', requireMasterAdmin, (req: AuthedRequest, res) => {
    const idx = vaultDb.data.profiles.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Administrator account not found.' });
      return;
    }
    const target = vaultDb.data.profiles[idx];
    if (target.role === 'master_admin' || target.id === req.adminProfile?.id) {
      res.status(400).json({ error: 'Cannot remove the Master Administrator account.' });
      return;
    }

    vaultDb.data.profiles.splice(idx, 1);
    vaultDb.data.accessSessions = vaultDb.data.accessSessions.filter((s) => s.profileId !== target.id);
    vaultDb.save();

    const master = req.adminProfile!;
    vaultDb.recordActivity({
      actorId: master.id,
      actorUsername: master.username,
      actorRole: master.role,
      action: 'MEDIA_ADMIN_REMOVED',
      targetType: 'profile',
      targetId: target.id,
      details: `Permanently removed Media Admin account "${target.username}".`,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  // Website Settings & Entry Password Management
  app.get('/api/master/settings', requireMasterAdmin, (_req, res) => {
    const s = vaultDb.data.websiteSettings;
    res.json({
      sectionName: s.sectionName,
      archiveStartYear: s.archiveStartYear,
      passwordProtectionEnabled: s.passwordProtectionEnabled,
      entryPasswordVersion: s.entryPasswordVersion,
      studentSessionHours: s.studentSessionHours,
      adminSessionHours: s.adminSessionHours,
      maxLoginAttempts: s.maxLoginAttempts,
      lockoutMinutes: s.lockoutMinutes,
      updatedAt: s.updatedAt,
    });
  });

  app.put('/api/master/settings/entry-password', requireMasterAdmin, (req: AuthedRequest, res) => {
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const invalidateSessions = req.body?.invalidateExistingSessions !== false;

    const strength = evaluatePasswordStrength(newPassword, 8);
    if (!strength.valid) {
      res.status(400).json({ error: strength.issues[0] });
      return;
    }

    const now = new Date().toISOString();
    const s = vaultDb.data.websiteSettings;
    const master = req.adminProfile!;

    s.entryPasswordHash = hashPassword(newPassword);
    s.entryPasswordVersion += 1;
    s.updatedBy = master.id;
    s.updatedAt = now;

    let revokedCount = 0;
    if (invalidateSessions) {
      vaultDb.data.accessSessions.forEach((sess) => {
        if (sess.sessionType === 'student' && !sess.revokedAt) {
          sess.revokedAt = now;
          revokedCount += 1;
        }
      });
    }
    vaultDb.save();

    vaultDb.recordActivity({
      actorId: master.id,
      actorUsername: master.username,
      actorRole: master.role,
      action: 'ENTRY_PASSWORD_CHANGED',
      targetType: 'website_settings',
      targetId: '1',
      details: `Updated website entry password (v${s.entryPasswordVersion}); invalidated ${revokedCount} student session(s).`,
      ipAddress: getClientIp(req),
    });

    if (invalidateSessions) {
      notifyRevokedSessions((c) => c.sessionType === 'student');
    }

    res.json({
      ok: true,
      entryPasswordVersion: s.entryPasswordVersion,
      revokedStudentSessions: revokedCount,
    });
  });

  const securitySettingsSchema = z.object({
    sectionName: z.string().trim().min(2).max(80).optional(),
    archiveStartYear: z.number().int().min(1980).max(2035).optional(),
    passwordProtectionEnabled: z.boolean().optional(),
    studentSessionHours: z.number().int().min(1).max(720).optional(),
    adminSessionHours: z.number().int().min(1).max(72).optional(),
    maxLoginAttempts: z.number().int().min(3).max(20).optional(),
    lockoutMinutes: z.number().int().min(1).max(120).optional(),
  });

  app.put('/api/master/settings/security', requireMasterAdmin, (req: AuthedRequest, res) => {
    const parsed = securitySettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid security settings.' });
      return;
    }

    const s = vaultDb.data.websiteSettings;
    const master = req.adminProfile!;
    const changes: string[] = [];

    if (parsed.data.sectionName !== undefined && parsed.data.sectionName !== s.sectionName) {
      s.sectionName = parsed.data.sectionName;
      changes.push(`sectionName="${s.sectionName}"`);
    }
    if (parsed.data.archiveStartYear !== undefined && parsed.data.archiveStartYear !== s.archiveStartYear) {
      s.archiveStartYear = parsed.data.archiveStartYear;
      changes.push(`archiveStartYear=${s.archiveStartYear}`);
    }
    if (
      parsed.data.passwordProtectionEnabled !== undefined &&
      parsed.data.passwordProtectionEnabled !== s.passwordProtectionEnabled
    ) {
      s.passwordProtectionEnabled = parsed.data.passwordProtectionEnabled;
      changes.push(`passwordProtection=${s.passwordProtectionEnabled ? 'enabled' : 'disabled'}`);
    }
    if (parsed.data.studentSessionHours !== undefined) {
      s.studentSessionHours = parsed.data.studentSessionHours;
      changes.push(`studentSessionHours=${s.studentSessionHours}`);
    }
    if (parsed.data.adminSessionHours !== undefined) {
      s.adminSessionHours = parsed.data.adminSessionHours;
      changes.push(`adminSessionHours=${s.adminSessionHours}`);
    }
    if (parsed.data.maxLoginAttempts !== undefined) {
      s.maxLoginAttempts = parsed.data.maxLoginAttempts;
      changes.push(`maxLoginAttempts=${s.maxLoginAttempts}`);
    }
    if (parsed.data.lockoutMinutes !== undefined) {
      s.lockoutMinutes = parsed.data.lockoutMinutes;
      changes.push(`lockoutMinutes=${s.lockoutMinutes}`);
    }

    s.updatedBy = master.id;
    s.updatedAt = new Date().toISOString();
    vaultDb.save();

    vaultDb.recordActivity({
      actorId: master.id,
      actorUsername: master.username,
      actorRole: master.role,
      action: 'SECURITY_SETTINGS_UPDATED',
      targetType: 'website_settings',
      targetId: '1',
      details: changes.length > 0 ? `Updated security settings: ${changes.join(', ')}.` : 'Saved security settings.',
      ipAddress: getClientIp(req),
    });

    broadcastVaultChange({ type: 'settings:changed' });

    res.json({
      sectionName: s.sectionName,
      archiveStartYear: s.archiveStartYear,
      passwordProtectionEnabled: s.passwordProtectionEnabled,
      entryPasswordVersion: s.entryPasswordVersion,
      studentSessionHours: s.studentSessionHours,
      adminSessionHours: s.adminSessionHours,
      maxLoginAttempts: s.maxLoginAttempts,
      lockoutMinutes: s.lockoutMinutes,
      updatedAt: s.updatedAt,
    });
  });

  app.get('/api/master/sessions', requireMasterAdmin, (req: AuthedRequest, res) => {
    vaultDb.pruneExpired();
    const list = vaultDb.data.accessSessions
      .filter((s) => !s.revokedAt)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((s) => {
        const prof = s.profileId ? vaultDb.data.profiles.find((p) => p.id === s.profileId) : null;
        return {
          id: s.id,
          sessionType: s.sessionType,
          username: prof?.displayName || null,
          ipAddress: s.ipAddress,
          userAgent: s.userAgent,
          createdAt: s.createdAt,
          expiresAt: s.expiresAt,
          isCurrent: s.id === req.adminSession?.id,
        };
      });
    res.json(list);
  });

  app.delete('/api/master/sessions/:id', requireMasterAdmin, (req: AuthedRequest, res) => {
    const sess = vaultDb.data.accessSessions.find((s) => s.id === req.params.id);
    if (!sess) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    sess.revokedAt = new Date().toISOString();
    revokedSessionIds.add(sess.id);
    vaultDb.save();

    const master = req.adminProfile!;
    vaultDb.recordActivity({
      actorId: master.id,
      actorUsername: master.username,
      actorRole: master.role,
      action: 'SESSION_REVOKED',
      targetType: 'session',
      targetId: sess.id,
      details: `Revoked ${sess.sessionType} session (${sess.ipAddress}).`,
      ipAddress: getClientIp(req),
    });

    notifyRevokedSessions((c) => c.sessionId === sess.id);

    res.json({ ok: true });
  });

  app.post('/api/master/sessions/revoke-all-students', requireMasterAdmin, (req: AuthedRequest, res) => {
    const now = new Date().toISOString();
    let count = 0;
    vaultDb.data.accessSessions.forEach((s) => {
      if (s.sessionType === 'student' && !s.revokedAt) {
        s.revokedAt = now;
        count += 1;
      }
    });
    vaultDb.save();

    const master = req.adminProfile!;
    vaultDb.recordActivity({
      actorId: master.id,
      actorUsername: master.username,
      actorRole: master.role,
      action: 'ALL_STUDENT_SESSIONS_REVOKED',
      targetType: 'session',
      targetId: null,
      details: `Force-expired ${count} active student session(s).`,
      ipAddress: getClientIp(req),
    });

    notifyRevokedSessions((c) => c.sessionType === 'student');

    res.json({ ok: true, revokedCount: count });
  });

  app.get('/api/master/failed-attempts', requireMasterAdmin, (_req, res) => {
    vaultDb.pruneExpired();
    res.json(vaultDb.data.loginAttempts.slice(0, 80));
  });

  app.post('/api/master/account/password', requireMasterAdmin, (req: AuthedRequest, res) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const master = req.adminProfile!;

    if (!verifyPassword(currentPassword, master.passwordHash)) {
      res.status(401).json({ error: 'Current Master Admin password is incorrect.' });
      return;
    }
    const strength = evaluatePasswordStrength(newPassword, 8);
    if (!strength.valid) {
      res.status(400).json({ error: strength.issues[0] });
      return;
    }
    if (isPasswordAlreadyUsedByAdmin(newPassword, master.id)) {
      res.status(409).json({
        error: 'This password is already used by a Media Admin. Choose a unique Master Admin password.',
      });
      return;
    }

    master.passwordHash = hashPassword(newPassword);
    master.mustChangePassword = false;
    master.updatedAt = new Date().toISOString();
    vaultDb.save();

    vaultDb.recordActivity({
      actorId: master.id,
      actorUsername: master.displayName,
      actorRole: master.role,
      action: 'MASTER_PASSWORD_CHANGED',
      targetType: 'profile',
      targetId: master.id,
      details: 'Master Administrator changed their access password.',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  app.get('/api/master/activity', requireMasterAdmin, (_req, res) => {
    res.json(vaultDb.data.activityLogs);
  });

  // Catch-all for unknown /api routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (isServerless) {
    return app;
  }

  // Serve optimized WebP backdrops & icons with long-lived immutable browser caching
  const optimizedAssetsDir = path.resolve(process.cwd(), 'public/assets/optimized');
  if (fs.existsSync(optimizedAssetsDir)) {
    app.use(
      '/assets/optimized',
      express.static(optimizedAssetsDir, {
        maxAge: '365d',
        immutable: true,
      })
    );
  }

  // Serve hashed AI Studio background assets with long-lived immutable browser caching
  const aistudioAssetsDir = path.resolve(process.cwd(), 'public/assets/aistudio');
  if (fs.existsSync(aistudioAssetsDir)) {
    app.use(
      '/assets/aistudio',
      express.static(aistudioAssetsDir, {
        maxAge: '365d',
        immutable: true,
      })
    );
  }

  // Serve /favicon.ico requests with the lightweight optimized website favicon
  app.get('/favicon.ico', (_req, res) => {
    const candidates = [
      path.resolve(process.cwd(), 'public/assets/optimized/favicon-64.png'),
      path.resolve(process.cwd(), 'dist/assets/optimized/favicon-64.png'),
      path.resolve(process.cwd(), 'public/assets/aistudio/image_6c4ee824.png'),
    ];
    const target = candidates.find((p) => fs.existsSync(p));
    if (target) {
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      return res.sendFile(target);
    }
    return res.status(404).end();
  });

  // Serve Vite in development or static dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distAssetsDir = path.join(distDir, 'assets');
    if (fs.existsSync(distAssetsDir)) {
      app.use(
        '/assets',
        express.static(distAssetsDir, {
          maxAge: '365d',
          immutable: true,
        })
      );
    }
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

let cachedServerlessAppPromise: Promise<express.Express> | null = null;

export function getServerlessApp(): Promise<express.Express> {
  if (!cachedServerlessAppPromise) {
    cachedServerlessAppPromise = createCampusVaultApp({ serverless: true });
  }
  return cachedServerlessAppPromise;
}

async function startServer() {
  const app = await createCampusVaultApp({ serverless: false });
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusVault server listening on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.VERCEL !== '1' && !process.env.AWS_LAMBDA_FUNCTION_NAME) {
  startServer().catch((err) => {
    console.error('Failed to start CampusVault server:', err);
    process.exit(1);
  });
}
