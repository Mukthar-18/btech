export type RoleCode = 'student' | 'media_admin' | 'master_admin';

export type MediaType =
  | 'photo'
  | 'video'
  | 'document'
  | 'youtube'
  | 'external_image'
  | 'external_video';

export interface CollectionPreviewItem {
  id: string;
  title: string;
  mediaType: MediaType;
  signedUrl: string | null;
  thumbnailSignedUrl: string | null;
  mimeType?: string | null;
  fileName?: string | null;
  eventDate: string;
}

export interface CollectionItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  coverMediaId: string | null;
  coverSignedUrl: string | null;
  coverMediaType?: MediaType | null;
  previewItems?: CollectionPreviewItem[];
  sortOrder: number;
  mediaCount: number;
  photoCount: number;
  videoCount: number;
  documentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MediaItem {
  id: string;
  title: string;
  description: string;
  mediaType: MediaType;
  signedUrl: string | null;
  thumbnailSignedUrl: string | null;
  externalUrl: string | null;
  storageObjectPath?: string | null;
  fileName?: string | null;
  youtubeId: string | null;
  mimeType: string | null;
  fileSizeBytes: number | null;
  collectionId: string;
  collectionName: string;
  collectionSlug: string;
  uploadedByName: string;
  eventDate: string;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VaultStats {
  totalMedia: number;
  totalPhotos: number;
  totalVideos: number;
  totalDocuments: number;
  totalCollections: number;
  yearsOfMemories: number;
  archiveStartYear: number;
  sectionName: string;
}

export interface AdminProfilePublic {
  id: string;
  username: string;
  displayName: string;
  role: 'media_admin' | 'master_admin';
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface ActivityLogItem {
  id: string;
  actorId: string | null;
  actorUsername: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string | null;
  details: string;
  ipAddress: string;
  createdAt: string;
}

export interface SecuritySettingsPublic {
  sectionName: string;
  archiveStartYear: number;
  passwordProtectionEnabled: boolean;
  entryPasswordVersion: number;
  studentSessionHours: number;
  adminSessionHours: number;
  maxLoginAttempts: number;
  lockoutMinutes: number;
  updatedAt: string;
}

export interface ActiveSessionPublic {
  id: string;
  sessionType: RoleCode;
  username: string | null;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface FailedAttemptItem {
  id: string;
  scope: 'entry' | 'media_admin' | 'master_admin';
  identifier: string;
  ipAddress: string;
  createdAt: string;
}

export interface VaultStatusResponse {
  initialized: boolean;
  passwordProtectionEnabled: boolean;
  sectionName: string;
  studentAuthenticated: boolean;
  adminAuthenticated: boolean;
  adminRole: 'media_admin' | 'master_admin' | null;
  adminProfile: AdminProfilePublic | null;
  heroBackdropUrl: string;
}

export interface PaginatedMediaResponse {
  items: MediaItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
