import { initializeApp } from 'firebase/app';
import {
  getAuth,
  browserLocalPersistence,
  setPersistence,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  collection,
  getDocs,
  onSnapshot,
  Timestamp,
} from 'firebase/firestore';
import {
  getStorage,
  ref as storageRef,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CollectionItem, MediaItem, MediaType } from '../types';

export const AUTHORIZED_CLOUD_ADMIN_EMAILS = [
  'muktharnecn@gmail.com',
  'shaikmukthar125@gmail.com',
  'muktharpersnol@gmail.com',
] as const;

export const FIREBASE_ADMIN_EMAIL = AUTHORIZED_CLOUD_ADMIN_EMAILS[0];
const PREFERRED_SYNC_EMAIL_KEY = 'cv_preferred_sync_email';
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_STORAGE_BUCKET = firebaseConfig.storageBucket;
export const FIREBASE_STORAGE_CONSOLE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/storage`;

// Free Firebase Spark-plan limits (1 GiB total Firestore storage, zero billing required)
export const FREE_MAX_IMAGE_INPUT_BYTES = 10 * 1024 * 1024;
export const FREE_MAX_DOC_BYTES = 10 * 1024 * 1024;
export const FREE_MAX_VIDEO_BYTES = 15 * 1024 * 1024;
export const FIRESTORE_CHUNK_RAW_BYTES = 560 * 1024; // ~747 KB base64 (safely under 1 MiB doc limit)
export const FIRESTORE_CHUNKS_PREFIX = 'firestore-chunks/';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
// Persist the single connected Google admin session permanently across reloads & tabs
void setPersistence(auth, browserLocalPersistence).catch(() => {});

export const storage = firebaseConfig.storageBucket
  ? getStorage(app, `gs://${firebaseConfig.storageBucket}`)
  : getStorage(app);

export function getPreferredSyncEmail(): string {
  try {
    const saved = window.localStorage.getItem(PREFERRED_SYNC_EMAIL_KEY)?.trim().toLowerCase();
    if (saved && (AUTHORIZED_CLOUD_ADMIN_EMAILS as readonly string[]).includes(saved)) {
      return saved;
    }
  } catch {
    // ignore storage access issues
  }
  return FIREBASE_ADMIN_EMAIL;
}

export function setPreferredSyncEmail(email: string | null | undefined): void {
  if (!email) return;
  const normalized = email.trim().toLowerCase();
  if (!(AUTHORIZED_CLOUD_ADMIN_EMAILS as readonly string[]).includes(normalized)) return;
  try {
    window.localStorage.setItem(PREFERRED_SYNC_EMAIL_KEY, normalized);
  } catch {
    // ignore storage access issues
  }
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  login_hint: FIREBASE_ADMIN_EMAIL,
});

export type CloudStorageStatus =
  | 'checking'
  | 'available'
  | 'bucket-not-configured'
  | 'network-error'
  | 'unauthorized';

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/heic',
  'image/heif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/3gpp',
  'video/x-matroska',
  'video/x-msvideo',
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

const EXTENSION_TO_MIME: Record<string, string> = {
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

export function resolveUploadMimeType(file: File): string | null {
  const normalizedMime = (file.type || '').trim().toLowerCase();
  if (normalizedMime && ALLOWED_UPLOAD_MIME_TYPES.has(normalizedMime)) {
    return normalizedMime;
  }
  const dotIdx = file.name.lastIndexOf('.');
  if (dotIdx !== -1) {
    const ext = file.name.slice(dotIdx).toLowerCase();
    const mapped = EXTENSION_TO_MIME[ext];
    if (mapped && ALLOWED_UPLOAD_MIME_TYPES.has(mapped)) {
      return mapped;
    }
  }
  return null;
}

export function classifyMediaTypeFromMime(mimeType: string): 'photo' | 'video' | 'document' {
  if (mimeType.startsWith('image/')) return 'photo';
  if (mimeType.startsWith('video/')) return 'video';
  return 'document';
}

export function isAuthorizedCloudSyncAdmin(user: User | null): user is User {
  if (!user || !user.emailVerified || !user.email) return false;
  return (AUTHORIZED_CLOUD_ADMIN_EMAILS as readonly string[]).includes(user.email.toLowerCase());
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function checkCloudStorageStatus(): Promise<CloudStorageStatus> {
  const bucket = firebaseConfig.storageBucket;
  if (!bucket) return 'bucket-not-configured';
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(
      `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o?maxResults=1`,
      { method: 'GET', signal: controller.signal, cache: 'no-store' }
    );
    if (resp.status === 404) {
      return 'bucket-not-configured';
    }
    // 200, 401, or 403 confirms the Firebase Cloud Storage bucket is provisioned and reachable.
    return 'available';
  } catch {
    return 'network-error';
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function waitForAuthReady(): Promise<User | null> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady().catch(() => {});
    return auth.currentUser;
  }
  return new Promise<User | null>((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();
      resolve(user);
    });
  });
}

export async function signInWithGoogleForSync(options?: {
  forceAccountPicker?: boolean;
}): Promise<User> {
  await setPersistence(auth, browserLocalPersistence).catch(() => {});
  const provider = new GoogleAuthProvider();
  const preferred = getPreferredSyncEmail();
  provider.setCustomParameters(
    options?.forceAccountPicker
      ? { prompt: 'select_account', login_hint: preferred }
      : { login_hint: preferred }
  );
  const result = await signInWithPopup(auth, provider);
  if (isAuthorizedCloudSyncAdmin(result.user) && result.user.email) {
    setPreferredSyncEmail(result.user.email);
  }
  return result.user;
}

export function mapAuthErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  const msg = error instanceof Error ? error.message : String(error || '');
  if (code === 'auth/unauthorized-domain') {
    return `Domain "${window.location.hostname}" is not authorized for Google Sign-In yet. Add it in Firebase Console -> Authentication -> Settings -> Authorized domains.`;
  }
  if (code === 'auth/popup-blocked') {
    return 'Google sign-in popup was blocked by the browser. Allow popups for this site and click again.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in window was closed before completing. Click again to connect your account.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting Google. Check your internet connection and retry.';
  }
  return msg || 'Google sign-in failed.';
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export function subscribeFirebaseAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (isAuthorizedCloudSyncAdmin(user) && user.email) {
      setPreferredSyncEmail(user.email);
    }
    cb(user);
  });
}

function toSafeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'item';
}

function toSafeSlug(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').slice(0, 90) || 'collection';
}

function toSafeStorageFileName(originalName: string): string {
  const safe = originalName
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+/, '')
    .slice(0, 120);
  return safe || 'archive-file.bin';
}

function sanitizeOptionalString(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : undefined;
}

function sanitizeHttpUrl(value: unknown, maxLen = 2048): string | undefined {
  const raw = sanitizeOptionalString(value, maxLen);
  if (!raw) return undefined;
  return /^https?:\/\/.+/i.test(raw) ? raw : undefined;
}

function timestampToIso(value: unknown, fallback: string): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }
  return fallback;
}

export interface CloudStorageUploadResult {
  downloadUrl: string;
  storageObjectPath: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  mediaType: 'photo' | 'video' | 'document';
}

export interface UploadToFirebaseStorageOptions {
  onProgress?: (percent: number) => void;
  onTaskCreated?: (cancel: () => void) => void;
  stallTimeoutMs?: number;
}

function mapStorageErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  const msg = error instanceof Error ? error.message : String(error || '');
  if (
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    msg.includes('404') ||
    msg.toLowerCase().includes('does not exist')
  ) {
    return `Firebase Cloud Storage bucket "${firebaseConfig.storageBucket}" is not enabled yet. Open Firebase Console -> Storage -> Get started to activate permanent storage, then retry.`;
  }
  if (code === 'storage/unauthorized') {
    return 'Permission denied by Firebase Cloud Storage rules. Verify you are signed in with an authorized admin Google account and that storage.rules are deployed.';
  }
  if (code === 'storage/unauthenticated') {
    return 'Your Google session expired. Disconnect and reconnect your admin Google account, then try again.';
  }
  if (code === 'storage/canceled') {
    return 'Upload canceled.';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Firebase Cloud Storage quota exceeded for this project. Upgrade your Firebase plan or free space in Firebase Console.';
  }
  if (code === 'storage/retry-limit-exceeded') {
    return 'Upload timed out after repeated network retries. Check your internet connection and try again.';
  }
  if (code === 'storage/server-file-wrong-size' || code === 'storage/invalid-checksum') {
    return 'The uploaded file was corrupted in transit. Please try uploading it again.';
  }
  return msg || 'Firebase Cloud Storage upload failed.';
}

/**
 * Permanently uploads an image, video, audio, PDF, or document directly to Firebase Cloud Storage
 * under /archive-media/{collectionId}/{mediaId}/{timestamp}-{fileName} and resolves a non-expiring
 * download URL accessible across all browsers and devices.
 */
export async function uploadFileToFirebaseStorage(
  file: File,
  collectionId: string,
  mediaId: string,
  onProgressOrOptions?: ((percent: number) => void) | UploadToFirebaseStorageOptions
): Promise<CloudStorageUploadResult> {
  const options: UploadToFirebaseStorageOptions =
    typeof onProgressOrOptions === 'function'
      ? { onProgress: onProgressOrOptions }
      : onProgressOrOptions || {};
  const { onProgress, onTaskCreated, stallTimeoutMs = 45_000 } = options;

  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) {
    throw new Error(
      `Connect an authorized admin Google account (${AUTHORIZED_CLOUD_ADMIN_EMAILS.join(' or ')}) to upload permanently to Firebase Cloud Storage.`
    );
  }

  if (file.size <= 0) {
    throw new Error(`"${file.name}" is empty (0 bytes) and cannot be uploaded.`);
  }

  const mimeType = resolveUploadMimeType(file);
  if (!mimeType) {
    throw new Error(
      `Unsupported file "${file.name}". Allowed: JPG, PNG, WebP, GIF, AVIF, HEIC, MP4, WebM, MOV, MKV, AVI, 3GP, MP3, M4A, WAV, PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, MD, CSV, RTF, ODT, ZIP.`
    );
  }

  const mediaType = classifyMediaTypeFromMime(mimeType);
  const maxBytes =
    mediaType === 'photo'
      ? 25 * 1024 * 1024
      : mediaType === 'document'
      ? 50 * 1024 * 1024
      : 150 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(
      `"${file.name}" exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit for ${mediaType}s.`
    );
  }

  const safeColId = toSafeDocId(collectionId);
  const safeMediaId = toSafeDocId(mediaId);
  const safeFileName = `${Date.now()}-${toSafeStorageFileName(file.name)}`.slice(0, 150);
  const storageObjectPath = `archive-media/${safeColId}/${safeMediaId}/${safeFileName}`;
  const objRef = storageRef(storage, storageObjectPath);

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let lastBytes = -1;
    let stallTimer: number | null = null;

    const clearStallTimer = () => {
      if (stallTimer !== null) {
        window.clearTimeout(stallTimer);
        stallTimer = null;
      }
    };

    const task = uploadBytesResumable(objRef, file, {
      contentType: mimeType,
      cacheControl: 'public, max-age=31536000, immutable',
      customMetadata: {
        mediaId: safeMediaId,
        collectionId: safeColId,
        originalFileName: file.name.slice(0, 180),
        uploadedByEmail: (user.email || '').slice(0, 120),
      },
    });

    const resetStallTimer = () => {
      clearStallTimer();
      stallTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        task.cancel();
        reject(
          new Error(
            `Upload of "${file.name}" stalled for ${Math.round(
              stallTimeoutMs / 1000
            )} seconds. Verify Firebase Cloud Storage is enabled and your connection is stable, then retry.`
          )
        );
      }, stallTimeoutMs);
    };

    onTaskCreated?.(() => {
      if (!settled) {
        clearStallTimer();
        task.cancel();
      }
    });

    resetStallTimer();

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.bytesTransferred !== lastBytes) {
          lastBytes = snapshot.bytesTransferred;
          resetStallTimer();
        }
        if (snapshot.totalBytes > 0 && onProgress) {
          onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
        }
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearStallTimer();
        reject(new Error(mapStorageErrorMessage(error)));
      },
      () => {
        if (settled) return;
        settled = true;
        clearStallTimer();
        resolve();
      }
    );
  });

  let downloadUrl: string;
  try {
    downloadUrl = await getDownloadURL(objRef);
  } catch (error) {
    throw new Error(`File uploaded, but failed to create permanent download URL: ${mapStorageErrorMessage(error)}`);
  }

  return {
    downloadUrl,
    storageObjectPath,
    fileName: file.name.slice(0, 255),
    mimeType,
    fileSizeBytes: file.size,
    mediaType,
  };
}

/**
 * Deletes a file from Firebase Cloud Storage. Only called when an authenticated admin
 * explicitly deletes or replaces a media item.
 */
export async function deleteFileFromFirebaseStorage(storageObjectPath: string): Promise<void> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user) || !storageObjectPath) return;

  try {
    await deleteObject(storageRef(storage, storageObjectPath));
  } catch (error) {
    const code = (error as { code?: string }).code || '';
    if (code === 'storage/object-not-found') {
      return;
    }
    throw error;
  }
}

export function isFirestoreChunkPath(storageObjectPath?: string | null): boolean {
  return Boolean(storageObjectPath && storageObjectPath.startsWith(FIRESTORE_CHUNKS_PREFIX));
}

function extractChunkVersionTag(storageObjectPath?: string | null): string | null {
  if (!isFirestoreChunkPath(storageObjectPath) || !storageObjectPath) return null;
  const parts = storageObjectPath.split('/').filter(Boolean);
  // Format: firestore-chunks/{mediaId}/{versionTag}
  return parts.length >= 3 ? parts[2] : null;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const sliceSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += sliceSize) {
    const sub = bytes.subarray(i, Math.min(i + sliceSize, bytes.length));
    parts.push(String.fromCharCode(...sub));
  }
  return btoa(parts.join(''));
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const buffer = new ArrayBuffer(len);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Optimizes large photos on the client (max 1920px, WebP/JPEG ~0.82) so most phone photos
 * shrink to 150-450 KB and fit in a single free-tier Firestore chunk without losing clarity.
 */
async function optimizeImageForFreeTier(file: File, mimeType: string): Promise<File> {
  const compressible =
    mimeType === 'image/jpeg' ||
    mimeType === 'image/png' ||
    mimeType === 'image/webp' ||
    mimeType === 'image/avif';
  if (!compressible || file.size <= 450 * 1024) {
    return file;
  }

  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objUrl;
    });

    const maxEdge = 1920;
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const targetW = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const targetH = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const targetMime = mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, 0.82)
    );
    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'memory-photo';
    const ext = targetMime === 'image/webp' ? '.webp' : '.jpg';
    return new File([blob], `${baseName}${ext}`, { type: targetMime });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

export interface FreeFirestoreUploadResult {
  storageObjectPath: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  mediaType: 'photo' | 'video' | 'document';
  chunkCount: number;
  optimizedFile: File;
}

export interface FreeFirestoreUploadOptions {
  onProgress?: (percent: number, stage?: string) => void;
  shouldCancel?: () => boolean;
  isReplace?: boolean;
  uploadedByName?: string;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: number | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

/**
 * Deletes chunk documents under /archiveMedia/{mediaId}/chunks.
 * If keepVersionTag is provided, only deletes chunks belonging to older versions.
 */
export async function deleteFileChunksFromFirestore(
  mediaId: string,
  keepVersionTag?: string | null
): Promise<void> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) return;

  const safeMediaId = toSafeDocId(mediaId);
  const chunksCol = collection(db, 'archiveMedia', safeMediaId, 'chunks');
  const snap = await getDocs(chunksCol);
  for (const chunkDoc of snap.docs) {
    if (keepVersionTag && chunkDoc.id.startsWith(`${keepVersionTag}_`)) {
      continue;
    }
    await deleteDoc(doc(db, 'archiveMedia', safeMediaId, 'chunks', chunkDoc.id));
  }
}

/**
 * Permanently uploads a file directly to FREE Cloud Firestore (Spark plan — zero billing)
 * by optimizing large photos and splitting binary bytes into immutable ~560 KB base64 chunks.
 */
export async function uploadFileToFreeFirestoreStorage(
  file: File,
  collectionItem: CollectionItem,
  mediaId: string,
  meta: {
    title: string;
    description: string;
    eventDate: string;
    isFeatured: boolean;
  },
  options: FreeFirestoreUploadOptions = {}
): Promise<FreeFirestoreUploadResult> {
  const { onProgress, shouldCancel, isReplace = false, uploadedByName } = options;
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) {
    throw new Error(
      `Connect an authorized admin Google account (${AUTHORIZED_CLOUD_ADMIN_EMAILS.join(' or ')}) to save files permanently to Free Cloud (Firestore).`
    );
  }

  if (file.size <= 0) {
    throw new Error(`"${file.name}" is empty (0 bytes) and cannot be uploaded.`);
  }

  const originalMime = resolveUploadMimeType(file);
  if (!originalMime) {
    throw new Error(
      `Unsupported file "${file.name}". Allowed: JPG, PNG, WebP, GIF, AVIF, HEIC, MP4, WebM, MOV, MKV, AVI, 3GP, MP3, M4A, WAV, PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, MD, CSV, RTF, ODT, ZIP.`
    );
  }

  const mediaType = classifyMediaTypeFromMime(originalMime);
  if (mediaType === 'photo' && file.size > FREE_MAX_IMAGE_INPUT_BYTES) {
    throw new Error(`Photo "${file.name}" exceeds the 10 MB free-tier limit.`);
  }
  if (mediaType === 'document' && file.size > FREE_MAX_DOC_BYTES) {
    throw new Error(`File "${file.name}" exceeds the 10 MB free-tier limit.`);
  }
  if (mediaType === 'video' && file.size > FREE_MAX_VIDEO_BYTES) {
    throw new Error(
      `Video "${file.name}" exceeds the 15 MB free-tier limit. For larger/HD videos, use the "URL / YouTube" tab (unlimited & free).`
    );
  }

  onProgress?.(4, mediaType === 'photo' ? 'Optimizing photo…' : 'Preparing file…');
  const preparedFile =
    mediaType === 'photo' ? await optimizeImageForFreeTier(file, originalMime) : file;
  const finalMime = resolveUploadMimeType(preparedFile) || originalMime;

  const buffer = await preparedFile.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const totalChunks = Math.max(1, Math.ceil(bytes.byteLength / FIRESTORE_CHUNK_RAW_BYTES));
  if (totalChunks > 60) {
    throw new Error(`"${file.name}" is too large for free Firestore storage.`);
  }

  const safeMediaId = toSafeDocId(mediaId);
  const safeColId = toSafeDocId(collectionItem.id);
  const versionTag = `v${Date.now()}`;
  const storageObjectPath = `${FIRESTORE_CHUNKS_PREFIX}${safeMediaId}/${versionTag}`;

  await upsertCollectionDoc(user, collectionItem);

  const mediaDocRef = doc(db, 'archiveMedia', safeMediaId);
  const existingSnap = await getDoc(mediaDocRef);
  const previousStorageObjectPath =
    existingSnap.exists() && typeof existingSnap.data()?.storageObjectPath === 'string'
      ? (existingSnap.data().storageObjectPath as string)
      : null;

  // Ensure parent archiveMedia doc exists before uploading chunks (Master Gate rule).
  if (!existingSnap.exists()) {
    await setDoc(mediaDocRef, {
      title: (meta.title || 'Memory').slice(0, 140),
      description: (meta.description || '').slice(0, 1000),
      mediaType,
      collectionId: safeColId,
      eventDate: (meta.eventDate || new Date().toISOString().slice(0, 10)).slice(0, 32),
      isFeatured: Boolean(meta.isFeatured),
      storageMode: 'firestore_chunks',
      storageObjectPath,
      fileName: preparedFile.name.slice(0, 255),
      mimeType: finalMime.slice(0, 160),
      fileSizeBytes: bytes.byteLength,
      chunkCount: totalChunks,
      chunksReady: false,
      uploadedBy: user.uid,
      ...(uploadedByName ? { uploadedByName: uploadedByName.slice(0, 100) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const createdChunkIds: string[] = [];
  try {
    for (let idx = 0; idx < totalChunks; idx += 1) {
      if (shouldCancel?.()) {
        throw new Error('Upload canceled.');
      }
      const start = idx * FIRESTORE_CHUNK_RAW_BYTES;
      const end = Math.min(bytes.byteLength, start + FIRESTORE_CHUNK_RAW_BYTES);
      const b64 = uint8ArrayToBase64(bytes.subarray(start, end));
      const chunkId = `${versionTag}_c${String(idx).padStart(4, '0')}`;

      onProgress?.(
        Math.max(8, Math.min(92, Math.round(((idx + 0.1) / totalChunks) * 90))),
        `Saving chunk ${idx + 1}/${totalChunks} to free Firestore…`
      );

      const chunkRef = doc(db, 'archiveMedia', safeMediaId, 'chunks', chunkId);
      const chunkPayload = {
        mediaId: safeMediaId,
        index: idx,
        totalChunks,
        mimeType: finalMime.slice(0, 160),
        data: b64,
        uploadedBy: user.uid,
        createdAt: serverTimestamp(),
      };
      try {
        await withTimeout(
          setDoc(chunkRef, chunkPayload),
          45_000,
          `Saving chunk ${idx + 1}/${totalChunks} timed out. Check your connection and retry.`
        );
      } catch (firstErr) {
        if (shouldCancel?.()) throw firstErr;
        const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
        if (msg.includes('permission') || msg.includes('denied')) {
          throw firstErr;
        }
        onProgress?.(
          Math.max(8, Math.min(92, Math.round(((idx + 0.1) / totalChunks) * 90))),
          `Retrying chunk ${idx + 1}/${totalChunks}…`
        );
        await withTimeout(
          setDoc(chunkRef, chunkPayload),
          45_000,
          `Saving chunk ${idx + 1}/${totalChunks} timed out after retry. Check your connection and retry.`
        );
      }
      createdChunkIds.push(chunkId);
    }

    await updateDoc(mediaDocRef, {
      title: (meta.title || 'Memory').slice(0, 140),
      description: (meta.description || '').slice(0, 1000),
      mediaType,
      collectionId: safeColId,
      eventDate: (meta.eventDate || new Date().toISOString().slice(0, 10)).slice(0, 32),
      isFeatured: Boolean(meta.isFeatured),
      storageMode: 'firestore_chunks',
      storageObjectPath,
      externalUrl: '',
      downloadUrl: '',
      fileName: preparedFile.name.slice(0, 255),
      mimeType: finalMime.slice(0, 160),
      fileSizeBytes: bytes.byteLength,
      chunkCount: totalChunks,
      chunksReady: true,
      ...(uploadedByName ? { uploadedByName: uploadedByName.slice(0, 100) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // Clean up any partial chunks so failed/canceled uploads don't waste free Firestore quota.
    for (const chunkId of createdChunkIds) {
      await deleteDoc(doc(db, 'archiveMedia', safeMediaId, 'chunks', chunkId)).catch(() => {});
    }
    if (!isReplace && !existingSnap.exists()) {
      await deleteDoc(mediaDocRef).catch(() => {});
    }
    throw err;
  }

  // On replace, safely remove old chunk versions only after the new version is 100% committed.
  if (isReplace && previousStorageObjectPath !== storageObjectPath) {
    await deleteFileChunksFromFirestore(safeMediaId, versionTag).catch(() => {});
  }

  onProgress?.(95, 'Finalizing…');
  return {
    storageObjectPath,
    fileName: preparedFile.name.slice(0, 255),
    mimeType: finalMime,
    fileSizeBytes: bytes.byteLength,
    mediaType,
    chunkCount: totalChunks,
    optimizedFile: preparedFile,
  };
}

/**
 * Reassembles a file stored in free Firestore chunks back into a Blob for cache restore or download.
 */
export async function downloadFileFromFreeFirestoreChunks(
  mediaId: string,
  storageObjectPath?: string | null,
  fallbackMimeType = 'application/octet-stream'
): Promise<Blob> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) {
    throw new Error('Authorized admin Google session required to restore files from Firestore.');
  }

  const safeMediaId = toSafeDocId(mediaId);
  const versionTag = extractChunkVersionTag(storageObjectPath);
  const snap = await getDocs(collection(db, 'archiveMedia', safeMediaId, 'chunks'));

  const matching = snap.docs
    .filter((d) => (versionTag ? d.id.startsWith(`${versionTag}_`) : true))
    .map((d) => d.data())
    .filter((d) => typeof d.index === 'number' && typeof d.data === 'string')
    .sort((a, b) => Number(a.index) - Number(b.index));

  if (matching.length === 0) {
    throw new Error('No stored file chunks found in Firestore for this item.');
  }

  const expectedTotal = Number(matching[0].totalChunks) || matching.length;
  if (matching.length < expectedTotal) {
    throw new Error(`Incomplete file in Firestore (${matching.length}/${expectedTotal} chunks).`);
  }

  const mimeType =
    typeof matching[0].mimeType === 'string' && matching[0].mimeType
      ? matching[0].mimeType
      : fallbackMimeType;
  const parts: BlobPart[] = matching.slice(0, expectedTotal).map((c) => base64ToUint8Array(c.data));
  return new Blob(parts, { type: mimeType });
}

async function upsertCollectionDoc(user: User, col: CollectionItem): Promise<void> {
  const safeId = toSafeDocId(col.id);
  const path = `archiveCollections/${safeId}`;
  const docRef = doc(db, 'archiveCollections', safeId);
  try {
    const existingSnap = await getDoc(docRef);
    const coverUrl = sanitizeHttpUrl(col.coverSignedUrl, 2048);

    const mutableFields: Record<string, unknown> = {
      name: (col.name || 'Untitled').slice(0, 80),
      slug: toSafeSlug(col.slug || col.name || 'collection'),
      description: (col.description || '').slice(0, 400),
      sortOrder: Math.max(0, Math.min(10000, Number(col.sortOrder) || 0)),
      updatedAt: serverTimestamp(),
      ...(coverUrl ? { coverUrl } : {}),
    };
    if (existingSnap.exists()) {
      await updateDoc(docRef, mutableFields);
    } else {
      await setDoc(docRef, {
        ...mutableFields,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function upsertMediaDoc(user: User, item: MediaItem): Promise<void> {
  const safeId = toSafeDocId(item.id);
  const safeColId = toSafeDocId(item.collectionId);
  const path = `archiveMedia/${safeId}`;
  const docRef = doc(db, 'archiveMedia', safeId);
  try {
    const existingSnap = await getDoc(docRef);
    const externalUrl = sanitizeHttpUrl(item.externalUrl, 2048);
    const downloadUrl =
      sanitizeHttpUrl(
        item.storageObjectPath && item.signedUrl && /^https?:\/\//i.test(item.signedUrl)
          ? item.signedUrl
          : item.externalUrl,
        2048
      ) || externalUrl;
    const storageObjectPath = sanitizeOptionalString(item.storageObjectPath, 512);
    const fileName = sanitizeOptionalString(item.fileName, 255);
    const mimeType = sanitizeOptionalString(item.mimeType, 160);
    const uploadedByName = sanitizeOptionalString(item.uploadedByName, 100);
    const fileSizeBytes =
      typeof item.fileSizeBytes === 'number' &&
      Number.isFinite(item.fileSizeBytes) &&
      item.fileSizeBytes >= 0
        ? Math.min(524288000, Math.round(item.fileSizeBytes))
        : undefined;

    const isChunked = isFirestoreChunkPath(storageObjectPath);
    const mutableFields: Record<string, unknown> = {
      title: (item.title || 'Memory').slice(0, 140),
      description: (item.description || '').slice(0, 1000),
      mediaType: item.mediaType,
      collectionId: safeColId,
      eventDate: (item.eventDate || new Date().toISOString().slice(0, 10)).slice(0, 32),
      isFeatured: Boolean(item.isFeatured),
      updatedAt: serverTimestamp(),
      ...(externalUrl && !isChunked ? { externalUrl } : {}),
      ...(downloadUrl && !isChunked ? { downloadUrl } : {}),
      ...(storageObjectPath ? { storageObjectPath } : {}),
      ...(isChunked
        ? { storageMode: 'firestore_chunks' }
        : storageObjectPath?.startsWith('archive-media/')
        ? { storageMode: 'cloud_storage' }
        : {}),
      ...(fileName ? { fileName } : {}),
      ...(mimeType ? { mimeType } : {}),
      ...(fileSizeBytes !== undefined ? { fileSizeBytes } : {}),
      ...(uploadedByName ? { uploadedByName } : {}),
    };

    if (existingSnap.exists()) {
      await updateDoc(docRef, mutableFields);
    } else {
      await setDoc(docRef, {
        ...mutableFields,
        uploadedBy: user.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Immediately persists a newly uploaded Firebase Cloud Storage file's complete metadata
 * into Cloud Firestore (ensuring the parent collection doc exists first) so no uploaded
 * file can ever be orphaned or lost if a server restarts or browser closes mid-flow.
 */
export async function persistUploadedCloudMediaRecord(params: {
  id: string;
  title: string;
  description: string;
  mediaType: 'photo' | 'video' | 'document';
  downloadUrl: string;
  storageObjectPath: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  collection: CollectionItem;
  eventDate: string;
  isFeatured: boolean;
  uploadedByName: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) {
    throw new Error('Authorized admin Google session required to record file metadata in Firestore.');
  }

  await upsertCollectionDoc(user, params.collection);

  const syntheticItem: MediaItem = {
    id: params.id,
    title: params.title,
    description: params.description,
    mediaType: params.mediaType,
    signedUrl: params.downloadUrl,
    thumbnailSignedUrl: params.mediaType === 'photo' ? params.downloadUrl : null,
    externalUrl: params.downloadUrl,
    storageObjectPath: params.storageObjectPath,
    fileName: params.fileName,
    youtubeId: null,
    mimeType: params.mimeType,
    fileSizeBytes: params.fileSizeBytes,
    collectionId: params.collection.id,
    collectionName: params.collection.name,
    collectionSlug: params.collection.slug,
    uploadedByName: params.uploadedByName,
    eventDate: params.eventDate,
    isFeatured: params.isFeatured,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await upsertMediaDoc(user, syntheticItem);
}

/**
 * Computes a deterministic signature across all collections and media records so real-time
 * listeners detect every addition, edit, URL update, or replacement (regardless of doc ID order).
 */
export function computeArchiveSyncSignature(
  collections: CloudArchiveCollectionRecord[],
  media: CloudArchiveMediaRecord[]
): string {
  const colSig = [...collections]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((c) => `${c.id}|${c.updatedAt}|${c.sortOrder}|${c.name}`)
    .join(';');
  const medSig = [...media]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(
      (m) =>
        `${m.id}|${m.updatedAt}|${m.collectionId}|${m.storageMode || ''}|${m.storageObjectPath || ''}|${m.chunkCount || 0}|${m.chunksReady ? 1 : 0}|${m.downloadUrl || ''}`
    )
    .join(';');
  return `${collections.length}#${media.length}#${colSig}#${medSig}`;
}

export interface CloudArchiveCollectionRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  coverUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CloudArchiveMediaRecord {
  id: string;
  title: string;
  description: string;
  mediaType: MediaType;
  externalUrl?: string | null;
  downloadUrl?: string | null;
  storageObjectPath?: string | null;
  storageMode?: 'cloud_storage' | 'firestore_chunks' | 'external' | null;
  chunkCount?: number | null;
  chunksReady?: boolean;
  fileName?: string | null;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  uploadedByName?: string | null;
  collectionId: string;
  eventDate: string;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
}

function mapCollectionSnap(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>
): CloudArchiveCollectionRecord[] {
  const now = new Date().toISOString();
  return docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: typeof data.name === 'string' ? data.name : 'Collection',
      slug: typeof data.slug === 'string' ? data.slug : toSafeSlug(d.id),
      description: typeof data.description === 'string' ? data.description : '',
      sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
      coverUrl: typeof data.coverUrl === 'string' ? data.coverUrl : null,
      createdAt: timestampToIso(data.createdAt, now),
      updatedAt: timestampToIso(data.updatedAt, now),
    };
  });
}

function mapMediaSnap(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>
): CloudArchiveMediaRecord[] {
  const now = new Date().toISOString();
  return docs.map((d) => {
    const data = d.data();
    const rawType = typeof data.mediaType === 'string' ? data.mediaType : 'photo';
    const validType: MediaType = (
      ['photo', 'video', 'document', 'youtube', 'external_image', 'external_video'].includes(rawType)
        ? rawType
        : 'photo'
    ) as MediaType;
    const rawMode = typeof data.storageMode === 'string' ? data.storageMode : null;
    const storageMode =
      rawMode === 'cloud_storage' || rawMode === 'firestore_chunks' || rawMode === 'external'
        ? rawMode
        : null;
    return {
      id: d.id,
      title: typeof data.title === 'string' ? data.title : 'Memory',
      description: typeof data.description === 'string' ? data.description : '',
      mediaType: validType,
      externalUrl: typeof data.externalUrl === 'string' && data.externalUrl ? data.externalUrl : null,
      downloadUrl: typeof data.downloadUrl === 'string' && data.downloadUrl ? data.downloadUrl : null,
      storageObjectPath: typeof data.storageObjectPath === 'string' ? data.storageObjectPath : null,
      storageMode,
      chunkCount: typeof data.chunkCount === 'number' ? data.chunkCount : null,
      chunksReady: typeof data.chunksReady === 'boolean' ? data.chunksReady : undefined,
      fileName: typeof data.fileName === 'string' ? data.fileName : null,
      mimeType: typeof data.mimeType === 'string' ? data.mimeType : null,
      fileSizeBytes: typeof data.fileSizeBytes === 'number' ? data.fileSizeBytes : null,
      uploadedByName: typeof data.uploadedByName === 'string' ? data.uploadedByName : null,
      collectionId: typeof data.collectionId === 'string' ? data.collectionId : 'col-special-moments',
      eventDate: typeof data.eventDate === 'string' ? data.eventDate : now.slice(0, 10),
      isFeatured: Boolean(data.isFeatured),
      createdAt: timestampToIso(data.createdAt, now),
      updatedAt: timestampToIso(data.updatedAt, now),
    };
  });
}

/**
 * Fetches all permanent collections and media records from Cloud Firestore so any restarted server
 * or newly opened browser/device immediately receives every synced item.
 */
export async function fetchCloudArchiveSnapshot(): Promise<{
  collections: CloudArchiveCollectionRecord[];
  media: CloudArchiveMediaRecord[];
}> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) {
    return { collections: [], media: [] };
  }

  let colsDocs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
  let mediaDocs: Array<{ id: string; data: () => Record<string, unknown> }> = [];

  try {
    const colsSnap = await getDocs(collection(db, 'archiveCollections'));
    colsDocs = colsSnap.docs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'archiveCollections');
  }

  try {
    const mediaSnap = await getDocs(collection(db, 'archiveMedia'));
    mediaDocs = mediaSnap.docs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'archiveMedia');
  }

  return {
    collections: mapCollectionSnap(colsDocs),
    media: mapMediaSnap(mediaDocs),
  };
}

/**
 * Automatically sync newly uploaded, added, edited, or replaced media items to Cloud Firestore
 * whenever an authorized Admin is connected. Ensures parent collection exists first.
 */
export async function autoSyncMediaUpsert(
  items: MediaItem[],
  collectionsSnapshot: CollectionItem[]
): Promise<boolean> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user) || items.length === 0) return false;

  const neededCollectionIds = new Set(items.map((m) => m.collectionId));
  for (const colId of neededCollectionIds) {
    const col = collectionsSnapshot.find((c) => c.id === colId);
    if (col) {
      await upsertCollectionDoc(user, col);
    }
  }

  for (const item of items) {
    await upsertMediaDoc(user, item);
  }
  return true;
}

/**
 * Automatically delete removed media records from Cloud Firestore.
 */
export async function autoSyncMediaDelete(mediaIds: string[]): Promise<boolean> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user) || mediaIds.length === 0) return false;

  for (const rawId of mediaIds) {
    const safeId = toSafeDocId(rawId);
    const path = `archiveMedia/${safeId}`;
    try {
      await deleteFileChunksFromFirestore(safeId).catch(() => {});
      await deleteDoc(doc(db, 'archiveMedia', safeId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }
  return true;
}

/**
 * Automatically upsert a created or edited collection in Cloud Firestore.
 */
export async function autoSyncCollectionUpsert(col: CollectionItem): Promise<boolean> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) return false;
  await upsertCollectionDoc(user, col);
  return true;
}

/**
 * Automatically sync collection sort orders to Cloud Firestore.
 */
export async function autoSyncCollectionsReorder(collectionsList: CollectionItem[]): Promise<boolean> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) return false;
  for (const col of collectionsList) {
    await upsertCollectionDoc(user, col);
  }
  return true;
}

/**
 * Automatically delete a removed collection (and sync any reassigned media items) in Cloud Firestore.
 */
export async function autoSyncCollectionDelete(
  collectionId: string,
  updatedCollections?: CollectionItem[],
  reassignedMedia?: MediaItem[]
): Promise<boolean> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) return false;

  if (reassignedMedia && reassignedMedia.length > 0 && updatedCollections) {
    await autoSyncMediaUpsert(reassignedMedia, updatedCollections);
  }

  const safeId = toSafeDocId(collectionId);
  const path = `archiveCollections/${safeId}`;
  try {
    await deleteDoc(doc(db, 'archiveCollections', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
  return true;
}

/**
 * Non-destructive reconciliation of collections and media into Cloud Firestore.
 * Existing cloud records are never auto-deleted when local disk resets; deletion only happens
 * when an authenticated admin explicitly deletes an item.
 */
export async function syncArchiveToFirestore(
  collectionsList: CollectionItem[],
  mediaList: MediaItem[]
): Promise<{ syncedCollections: number; syncedMedia: number; removedStale: number }> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) {
    throw new Error(
      `Sign in with ${AUTHORIZED_CLOUD_ADMIN_EMAILS.join(' or ')} to sync archive records.`
    );
  }

  let syncedCollections = 0;
  let syncedMedia = 0;

  for (const col of collectionsList) {
    await upsertCollectionDoc(user, col);
    syncedCollections += 1;
  }

  for (const item of mediaList) {
    await upsertMediaDoc(user, item);
    syncedMedia += 1;
  }

  const auditId = `sync_${Date.now()}`;
  try {
    await setDoc(doc(db, 'archiveAuditLogs', auditId), {
      actorUid: user.uid,
      actorLabel: (user.displayName || user.email || 'Master Admin').slice(0, 100),
      action: 'FIRESTORE_ARCHIVE_SYNC',
      details: `Non-destructively synced ${syncedCollections} collections and ${syncedMedia} media records to Firebase Cloud.`.slice(
        0,
        500
      ),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `archiveAuditLogs/${auditId}`);
  }

  return { syncedCollections, syncedMedia, removedStale: 0 };
}

export async function getFirestoreSyncCounts(): Promise<{
  collectionsCount: number;
  mediaCount: number;
}> {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) return { collectionsCount: 0, mediaCount: 0 };

  try {
    const colsSnap = await getDocs(collection(db, 'archiveCollections'));
    const mediaSnap = await getDocs(collection(db, 'archiveMedia'));
    return {
      collectionsCount: colsSnap.size,
      mediaCount: mediaSnap.size,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'archiveCollections');
  }
}

/**
 * Subscribe to real-time Firestore collection/media snapshots for connected Admins,
 * returning both live counts and full records for automatic cross-device hydration.
 */
export function subscribeFirestoreArchiveData(
  onData: (snapshot: {
    collections: CloudArchiveCollectionRecord[];
    media: CloudArchiveMediaRecord[];
  }) => void,
  onError?: (errInfo: FirestoreErrorInfo) => void
): () => void {
  const user = auth.currentUser;
  if (!isAuthorizedCloudSyncAdmin(user)) {
    return () => {};
  }

  let latestCols: CloudArchiveCollectionRecord[] = [];
  let latestMedia: CloudArchiveMediaRecord[] = [];
  let colsLoaded = false;
  let mediaLoaded = false;

  const emitIfReady = () => {
    if (colsLoaded && mediaLoaded) {
      onData({ collections: latestCols, media: latestMedia });
    }
  };

  const unsubCols = onSnapshot(
    collection(db, 'archiveCollections'),
    (snap) => {
      latestCols = mapCollectionSnap(snap.docs);
      colsLoaded = true;
      emitIfReady();
    },
    (error) => {
      const info = buildFirestoreErrorInfo(error, OperationType.LIST, 'archiveCollections');
      onError?.(info);
    }
  );

  const unsubMedia = onSnapshot(
    collection(db, 'archiveMedia'),
    (snap) => {
      latestMedia = mapMediaSnap(snap.docs);
      mediaLoaded = true;
      emitIfReady();
    },
    (error) => {
      const info = buildFirestoreErrorInfo(error, OperationType.LIST, 'archiveMedia');
      onError?.(info);
    }
  );

  return () => {
    unsubCols();
    unsubMedia();
  };
}

/**
 * Backwards-compatible count-only wrapper used in MasterAdminPortal.
 */
export function subscribeFirestoreArchiveCounts(
  onCounts: (counts: { collectionsCount: number; mediaCount: number }) => void,
  onError?: (errInfo: FirestoreErrorInfo) => void
): () => void {
  return subscribeFirestoreArchiveData(
    (snap) =>
      onCounts({
        collectionsCount: snap.collections.length,
        mediaCount: snap.media.length,
      }),
    onError
  );
}

void testConnection();
