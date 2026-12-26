import type {
  ActiveSessionPublic,
  ActivityLogItem,
  AdminProfilePublic,
  CollectionItem,
  FailedAttemptItem,
  MediaItem,
  MediaType,
  PaginatedMediaResponse,
  SecuritySettingsPublic,
  VaultStats,
  VaultStatusResponse,
} from '../types';

// In-memory tokens only (never localStorage or sessionStorage)
let memoryStudentToken: string | null = null;
let memoryAdminToken: string | null = null;

export function setStudentToken(token: string | null): void {
  memoryStudentToken = token;
}

export function getStudentToken(): string | null {
  return memoryStudentToken;
}

export function logoutStudentKeepalive(): void {
  const token = memoryStudentToken;
  memoryStudentToken = null;
  const headers: Record<string, string> = {
    'X-Requested-With': 'CampusVault',
  };
  if (token) {
    headers['X-Student-Token'] = token;
  }
  void fetch('/api/auth/entry/logout', {
    method: 'POST',
    credentials: 'include',
    keepalive: true,
    headers,
  }).catch(() => {});
}

export function setAdminToken(token: string | null): void {
  memoryAdminToken = token;
}

export function getAdminToken(): string | null {
  return memoryAdminToken;
}

function buildHeaders(extra?: Record<string, string>): HeadersInit {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CampusVault',
    ...extra,
  };
  if (memoryStudentToken) {
    headers['X-Student-Token'] = memoryStudentToken;
  }
  if (memoryAdminToken) {
    headers['X-Admin-Token'] = memoryAdminToken;
  }
  return headers;
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers = buildHeaders(
    isFormData ? undefined : { 'Content-Type': 'application/json' }
  );

  const response = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data as T;
}

export const api = {
  // Public & Auth
  getStatus: () => apiRequest<VaultStatusResponse>('/api/status'),

  initializeVault: (payload: {
    sectionName?: string;
    archiveStartYear?: number;
    entryPassword: string;
    masterDisplayName?: string;
    masterPassword: string;
    mediaDisplayName?: string;
    mediaPassword?: string;
  }) =>
    apiRequest<{ ok: boolean; message: string }>('/api/setup/initialize', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  unlockWithEntryPassword: async (password: string) => {
    const res = await apiRequest<{ ok: boolean; token: string; expiresAt: string }>(
      '/api/auth/entry',
      {
        method: 'POST',
        body: JSON.stringify({ password }),
      }
    );
    setStudentToken(res.token);
    return res;
  },

  logoutStudent: async () => {
    await apiRequest<{ ok: boolean }>('/api/auth/entry/logout', { method: 'POST' });
    setStudentToken(null);
  },

  loginMediaAdmin: async (password: string) => {
    const res = await apiRequest<{
      ok: boolean;
      token: string;
      expiresAt: string;
      profile: AdminProfilePublic;
    }>('/api/auth/media-admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    setAdminToken(res.token);
    return res;
  },

  loginMasterAdmin: async (password: string) => {
    const res = await apiRequest<{
      ok: boolean;
      token: string;
      expiresAt: string;
      profile: AdminProfilePublic;
    }>('/api/auth/master-admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    setAdminToken(res.token);
    return res;
  },

  logoutAdmin: async () => {
    await apiRequest<{ ok: boolean }>('/api/auth/admin/logout', { method: 'POST' });
    setAdminToken(null);
  },

  // Student Read-Only Vault & Real-Time Sync
  getStats: () => apiRequest<VaultStats>('/api/vault/stats'),

  getSyncVersion: () => apiRequest<{ version: number; updatedAt: string }>('/api/vault/sync-version'),

  createEventStreamTicket: () =>
    apiRequest<{ ticket: string; version: number }>('/api/vault/events/ticket', {
      method: 'POST',
    }),

  getCollections: () => apiRequest<CollectionItem[]>('/api/vault/collections'),

  getMedia: (params: {
    search?: string;
    collectionId?: string;
    kind?: 'all' | 'photo' | 'video' | 'document';
    featured?: boolean;
    sort?: 'newest' | 'oldest';
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.collectionId && params.collectionId !== 'all') qs.set('collectionId', params.collectionId);
    if (params.kind && params.kind !== 'all') qs.set('kind', params.kind);
    if (params.featured) qs.set('featured', 'true');
    if (params.sort) qs.set('sort', params.sort);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    return apiRequest<PaginatedMediaResponse>(`/api/vault/media?${qs.toString()}`);
  },

  getAllMedia: async (sort: 'newest' | 'oldest' = 'newest'): Promise<MediaItem[]> => {
    const firstPage = await api.getMedia({ page: 1, pageSize: 48, sort });
    if (firstPage.totalPages <= 1) {
      return firstPage.items;
    }
    const pagePromises: Array<Promise<PaginatedMediaResponse>> = [];
    for (let p = 2; p <= firstPage.totalPages; p += 1) {
      pagePromises.push(api.getMedia({ page: p, pageSize: 48, sort }));
    }
    const rest = await Promise.all(pagePromises);
    return [firstPage.items, ...rest.map((r) => r.items)].flat();
  },

  // Media Admin
  getAdminOverview: () =>
    apiRequest<{
      stats: VaultStats;
      recentUploads: MediaItem[];
      recentActivity: ActivityLogItem[];
    }>('/api/admin/overview'),

  uploadMediaFiles: (
    formData: FormData,
    onProgress?: (percent: number) => void
  ): Promise<{ items: MediaItem[] }> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/admin/media/upload');
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'CampusVault');
      if (memoryAdminToken) {
        xhr.setRequestHeader('X-Admin-Token', memoryAdminToken);
      }

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };

      xhr.onload = () => {
        try {
          const json = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(json);
          } else {
            reject(new Error(json.error || `Upload failed (${xhr.status})`));
          }
        } catch {
          reject(new Error('Unexpected server response during upload.'));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading files.'));
      xhr.send(formData);
    });
  },

  registerCloudMedia: (payload: {
    items: Array<{
      id?: string;
      title?: string;
      description?: string;
      mediaType: 'photo' | 'video' | 'document';
      downloadUrl: string;
      storageObjectPath: string;
      fileName: string;
      mimeType: string;
      fileSizeBytes: number;
      collectionId: string;
      eventDate?: string;
      isFeatured?: boolean;
    }>;
  }) =>
    apiRequest<{ items: MediaItem[] }>('/api/admin/media/cloud-register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  registerFirestoreMedia: (formData: FormData) =>
    apiRequest<{ item: MediaItem }>('/api/admin/media/firestore-register', {
      method: 'POST',
      body: formData,
    }),

  restoreFirestoreMedia: (id: string, formData: FormData) =>
    apiRequest<{ item: MediaItem }>(`/api/admin/media/${encodeURIComponent(id)}/firestore-restore`, {
      method: 'POST',
      body: formData,
    }),

  hydrateFromCloud: (payload: {
    collections: Array<{
      id: string;
      name: string;
      slug: string;
      description?: string;
      sortOrder?: number;
      createdAt?: string;
      updatedAt?: string;
    }>;
    media: Array<{
      id: string;
      title: string;
      description?: string;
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
      eventDate?: string;
      isFeatured?: boolean;
      createdAt?: string;
      updatedAt?: string;
    }>;
  }) =>
    apiRequest<{
      ok: boolean;
      addedCollections: number;
      updatedCollections: number;
      addedMedia: number;
      updatedMedia: number;
      missingChunkMediaIds?: string[];
    }>('/api/admin/cloud/hydrate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addExternalMedia: (payload: {
    title: string;
    description: string;
    mediaType: Extract<MediaType, 'youtube' | 'external_image' | 'external_video'>;
    externalUrl: string;
    collectionId: string;
    eventDate: string;
    isFeatured: boolean;
  }) =>
    apiRequest<MediaItem>('/api/admin/media/external', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMedia: (
    id: string,
    payload: {
      title?: string;
      description?: string;
      collectionId?: string;
      eventDate?: string;
      isFeatured?: boolean;
      externalUrl?: string;
    }
  ) =>
    apiRequest<MediaItem>(`/api/admin/media/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  replaceMediaFile: (id: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiRequest<MediaItem>(`/api/admin/media/${encodeURIComponent(id)}/replace`, {
      method: 'POST',
      body: fd,
    });
  },

  replaceCloudMediaFile: (
    id: string,
    payload: {
      mediaType: 'photo' | 'video' | 'document';
      downloadUrl: string;
      storageObjectPath: string;
      fileName: string;
      mimeType: string;
      fileSizeBytes: number;
    }
  ) =>
    apiRequest<{ item: MediaItem; replacedStorageObjectPath: string | null }>(
      `/api/admin/media/${encodeURIComponent(id)}/cloud-replace`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  deleteMedia: (id: string) =>
    apiRequest<{ ok: boolean; deletedId?: string; deletedStorageObjectPaths?: string[] }>(
      `/api/admin/media/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    ),

  bulkDeleteMedia: (ids: string[]) =>
    apiRequest<{ ok: boolean; deletedCount: number; deletedStorageObjectPaths?: string[] }>(
      '/api/admin/media/bulk-delete',
      {
        method: 'POST',
        body: JSON.stringify({ ids }),
      }
    ),

  createCollection: (payload: { name: string; description: string; coverMediaId?: string | null }) =>
    apiRequest<CollectionItem>('/api/admin/collections', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCollection: (
    id: string,
    payload: { name?: string; description?: string; coverMediaId?: string | null; sortOrder?: number }
  ) =>
    apiRequest<CollectionItem>(`/api/admin/collections/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  reorderCollections: (orderedIds: string[]) =>
    apiRequest<{ ok: boolean }>('/api/admin/collections/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds }),
    }),

  deleteCollection: (id: string, reassignTo?: string) => {
    const qs = reassignTo ? `?reassignTo=${encodeURIComponent(reassignTo)}` : '';
    return apiRequest<{ ok: boolean }>(`/api/admin/collections/${encodeURIComponent(id)}${qs}`, {
      method: 'DELETE',
    });
  },

  getAdminActivity: () => apiRequest<ActivityLogItem[]>('/api/admin/activity'),

  changeAdminSelfPassword: (currentPassword: string, newPassword: string) =>
    apiRequest<{ ok: boolean }>('/api/admin/account/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // Master Admin
  getMasterOverview: () =>
    apiRequest<{
      stats: VaultStats;
      totalMediaAdmins: number;
      activeMediaAdmins: number;
      passwordProtectionEnabled: boolean;
      entryPasswordVersion: number;
      activeStudentSessions: number;
      recentFailedAttempts: number;
      masterProfile: AdminProfilePublic;
      recentActivity: ActivityLogItem[];
    }>('/api/master/overview'),

  getAdmins: () => apiRequest<AdminProfilePublic[]>('/api/master/admins'),

  createMediaAdmin: (payload: { displayName: string; password: string }) =>
    apiRequest<AdminProfilePublic>('/api/master/admins', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMediaAdmin: (id: string, payload: { isActive?: boolean; displayName?: string }) =>
    apiRequest<AdminProfilePublic>(`/api/master/admins/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  resetMediaAdminPassword: (id: string, newPassword: string) =>
    apiRequest<{ ok: boolean }>(`/api/master/admins/${encodeURIComponent(id)}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),

  deleteMediaAdmin: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/master/admins/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getSecuritySettings: () => apiRequest<SecuritySettingsPublic>('/api/master/settings'),

  updateEntryPassword: (newPassword: string, invalidateExistingSessions: boolean) =>
    apiRequest<{ ok: boolean; entryPasswordVersion: number; revokedStudentSessions: number }>(
      '/api/master/settings/entry-password',
      {
        method: 'PUT',
        body: JSON.stringify({ newPassword, invalidateExistingSessions }),
      }
    ),

  updateSecuritySettings: (payload: Partial<SecuritySettingsPublic>) =>
    apiRequest<SecuritySettingsPublic>('/api/master/settings/security', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getActiveSessions: () => apiRequest<ActiveSessionPublic[]>('/api/master/sessions'),

  revokeSession: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/master/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  revokeAllStudentSessions: () =>
    apiRequest<{ ok: boolean; revokedCount: number }>('/api/master/sessions/revoke-all-students', {
      method: 'POST',
    }),

  getFailedAttempts: () => apiRequest<FailedAttemptItem[]>('/api/master/failed-attempts'),

  changeMasterPassword: (currentPassword: string, newPassword: string) =>
    apiRequest<{ ok: boolean }>('/api/master/account/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  getMasterActivity: () => apiRequest<ActivityLogItem[]>('/api/master/activity'),
};
