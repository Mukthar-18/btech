import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CloudUpload,
  ExternalLink,
  Eye,
  EyeOff,
  FileImage,
  FileText,
  Film,
  Folder,
  FolderKanban,
  FolderPlus,
  Image as ImageIcon,
  Images,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Star,
  Trash2,
  Upload,
  User,
  Video,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { api } from '../lib/api';
import {
  AUTHORIZED_CLOUD_ADMIN_EMAILS,
  FIREBASE_STORAGE_BUCKET,
  auth,
  autoSyncCollectionDelete,
  autoSyncCollectionsReorder,
  autoSyncCollectionUpsert,
  autoSyncMediaDelete,
  autoSyncMediaUpsert,
  checkCloudStorageStatus,
  computeArchiveSyncSignature,
  deleteFileFromFirebaseStorage,
  downloadFileFromFreeFirestoreChunks,
  getPreferredSyncEmail,
  isAuthorizedCloudSyncAdmin,
  isFirestoreChunkPath,
  mapAuthErrorMessage,
  persistUploadedCloudMediaRecord,
  signInWithGoogleForSync,
  signOutFirebase,
  subscribeFirebaseAuth,
  subscribeFirestoreArchiveData,
  uploadFileToFirebaseStorage,
  uploadFileToFreeFirestoreStorage,
  waitForAuthReady,
  type CloudArchiveMediaRecord,
  type CloudStorageStatus,
} from '../lib/firebase';
import { useVaultRealtimeSync } from '../lib/realtimeSync';
import type {
  ActivityLogItem,
  AdminProfilePublic,
  CollectionItem,
  MediaItem,
  VaultStats,
} from '../types';
import { BrandMark } from './BrandMark';
import { ConfirmDialog } from './ConfirmDialog';
import { MediaLightbox } from './MediaLightbox';
import { PasswordStrengthBar } from './PasswordStrengthBar';
import { useToast } from './Toast';

type MediaTab =
  | 'dashboard'
  | 'upload'
  | 'manage-media'
  | 'collections'
  | 'library'
  | 'activity'
  | 'account';

interface MediaAdminPortalProps {
  profile: AdminProfilePublic;
  onLoggedOut: () => Promise<void>;
  onNavigateRoute: (route: '/' | '/master-admin') => void;
}

export function MediaAdminPortal({
  profile,
  onLoggedOut,
  onNavigateRoute,
}: MediaAdminPortalProps) {
  const { notify } = useToast();

  const [tab, setTab] = useState<MediaTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Core data
  const [stats, setStats] = useState<VaultStats | null>(null);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Firebase Cloud Storage & Cross-Device Firestore Sync state
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [storageStatus, setStorageStatus] = useState<CloudStorageStatus>('checking');
  const [connectingCloud, setConnectingCloud] = useState(false);

  // Upload Media tab state
  const [uploadMode, setUploadMode] = useState<'files' | 'url'>('files');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [uploadCollectionId, setUploadCollectionId] = useState('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadEventDate, setUploadEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [uploadFeatured, setUploadFeatured] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadStatusText, setUploadStatusText] = useState<string>('');
  const [uploadErrorMessage, setUploadErrorMessage] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const uploadCancelRef = useRef<(() => void) | null>(null);
  const uploadCanceledRef = useRef<boolean>(false);

  const [externalType, setExternalType] = useState<'youtube' | 'external_image' | 'external_video'>('youtube');
  const [externalUrl, setExternalUrl] = useState('');

  // Quick New Collection Modal (triggered from Panel 5 "+ New Collection" or Quick Actions)
  const [newColModalOpen, setNewColModalOpen] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [newColDesc, setNewColDesc] = useState('');
  const [creatingCol, setCreatingCol] = useState(false);

  // Manage Media filters & selection
  const [manageSearch, setManageSearch] = useState('');
  const [manageCollection, setManageCollection] = useState('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingMedia, setEditingMedia] = useState<MediaItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCollectionId, setEditCollectionId] = useState('');
  const [editEventDate, setEditEventDate] = useState('');
  const [editFeatured, setEditFeatured] = useState(false);
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [savingMedia, setSavingMedia] = useState(false);

  // Delete confirmations
  const [deleteMediaTarget, setDeleteMediaTarget] = useState<MediaItem | null>(null);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [deletingBusy, setDeletingBusy] = useState(false);

  // Manage Collections edit/delete state
  const [editingCol, setEditingCol] = useState<CollectionItem | null>(null);
  const [editColName, setEditColName] = useState('');
  const [editColDesc, setEditColDesc] = useState('');
  const [editColCoverId, setEditColCoverId] = useState<string>('');
  const [deleteColTarget, setDeleteColTarget] = useState<CollectionItem | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState<string>('');

  // Lightbox
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  // Account Settings
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showAcctPass, setShowAcctPass] = useState(false);
  const [changingPass, setChangingPass] = useState(false);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [overview, cols, allMedia, logs] = await Promise.all([
          api.getAdminOverview(),
          api.getCollections(),
          api.getAllMedia('newest'),
          api.getAdminActivity(),
        ]);
        setStats(overview.stats);
        setCollections(cols);
        setMediaList(allMedia);
        setActivityLogs(logs);
        setUploadCollectionId((prev) =>
          prev && cols.some((c) => c.id === prev) ? prev : cols[0]?.id || ''
        );
        return { cols, items: allMedia };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load portal data.';
        const lower = msg.toLowerCase();
        if (
          lower.includes('401') ||
          lower.includes('403') ||
          lower.includes('privileges required') ||
          lower.includes('authentication required') ||
          lower.includes('expired')
        ) {
          notify('Your admin session expired or was revoked.', 'info');
          await onLoggedOut();
          return null;
        }
        if (!silent) {
          notify(msg, 'error');
        }
        return null;
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [notify, onLoggedOut]
  );

  useEffect(() => {
    void checkCloudStorageStatus().then(setStorageStatus);
  }, []);

  const restoringIdsRef = useRef<Set<string>>(new Set());

  const restoreMissingFirestoreFiles = useCallback(
    async (missingIds: string[], cloudMedia: CloudArchiveMediaRecord[]) => {
      const pending = missingIds.filter((id) => !restoringIdsRef.current.has(id));
      if (pending.length === 0) return;

      let restoredAny = false;
      for (const mediaId of pending) {
        const meta = cloudMedia.find((m) => m.id === mediaId);
        if (!meta) continue;
        restoringIdsRef.current.add(mediaId);
        try {
          const blob = await downloadFileFromFreeFirestoreChunks(
            mediaId,
            meta.storageObjectPath,
            meta.mimeType || 'application/octet-stream'
          );
          const safeName = meta.fileName || `${mediaId}.bin`;
          const fd = new FormData();
          fd.append('file', new File([blob], safeName, { type: blob.type || meta.mimeType || 'application/octet-stream' }));
          fd.append('fileName', safeName);
          if (meta.storageObjectPath) {
            fd.append('storageObjectPath', meta.storageObjectPath);
          }
          await api.restoreFirestoreMedia(mediaId, fd);
          restoredAny = true;
        } catch {
          // Will retry on next cloud sync event
        } finally {
          restoringIdsRef.current.delete(mediaId);
        }
      }

      if (restoredAny) {
        await loadAll(true);
      }
    },
    [loadAll]
  );

  useEffect(() => {
    let unsubSnapshots: (() => void) | null = null;
    let lastSig = '';
    const unsubAuth = subscribeFirebaseAuth((u) => {
      setFbUser(u);
      if (unsubSnapshots) {
        unsubSnapshots();
        unsubSnapshots = null;
      }
      if (isAuthorizedCloudSyncAdmin(u)) {
        unsubSnapshots = subscribeFirestoreArchiveData(
          (snap) => {
            const sig = computeArchiveSyncSignature(snap.collections, snap.media);
            if (sig !== lastSig && (snap.collections.length > 0 || snap.media.length > 0)) {
              lastSig = sig;
              void api
                .hydrateFromCloud(snap)
                .then((res) => {
                  if (
                    res.addedCollections > 0 ||
                    res.updatedCollections > 0 ||
                    res.addedMedia > 0 ||
                    res.updatedMedia > 0
                  ) {
                    void loadAll(true);
                  }
                  if (res.missingChunkMediaIds && res.missingChunkMediaIds.length > 0) {
                    void restoreMissingFirestoreFiles(res.missingChunkMediaIds, snap.media);
                  }
                })
                .catch((err) => {
                  notify(
                    `Cloud sync hydrate warning: ${err instanceof Error ? err.message : 'Could not apply cloud updates.'}`,
                    'error'
                  );
                });
            }
          },
          (errInfo) => {
            notify(`Cloud sync warning: ${errInfo.error}`, 'error');
          }
        );
      }
    });
    return () => {
      if (unsubSnapshots) unsubSnapshots();
      unsubAuth();
    };
  }, [loadAll, notify, restoreMissingFirestoreFiles]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Keep multiple admin devices synced live whenever any media or collection changes
  useVaultRealtimeSync({
    enabled: true,
    onSync: () => {
      void loadAll(true);
    },
    onSessionRevoked: () => {
      notify('Your admin session expired or was revoked.', 'info');
      void onLoggedOut();
    },
  });

  const handleConnectCloudStorage = async (forceAccountPicker = false) => {
    setConnectingCloud(true);
    setUploadErrorMessage(null);
    try {
      const existing = await waitForAuthReady();
      const user =
        !forceAccountPicker && isAuthorizedCloudSyncAdmin(existing)
          ? existing
          : await signInWithGoogleForSync({ forceAccountPicker });
      const signedInEmail = user.email || 'unknown account';
      if (!isAuthorizedCloudSyncAdmin(user)) {
        const msg = `Signed in as ${signedInEmail}, which is not in the authorized admin list (${AUTHORIZED_CLOUD_ADMIN_EMAILS.join(', ')}). Click "Switch Account" to sign in with ${getPreferredSyncEmail()}.`;
        setUploadErrorMessage(msg);
        notify(msg, 'error');
      } else {
        setFbUser(user);
        const nextStatus = await checkCloudStorageStatus();
        setStorageStatus(nextStatus);
        notify(
          nextStatus === 'available'
            ? `Connected ${user.email} for permanent Firebase Cloud Storage.`
            : `Connected ${user.email} — Free Cloud Mode (Firestore) is ready!`,
          'success'
        );
      }
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      setUploadErrorMessage(msg);
      notify(msg, 'error');
    } finally {
      setConnectingCloud(false);
    }
  };

  const ensureAuthorizedGoogleUser = async (): Promise<FirebaseUser | null> => {
    const readyUser = (await waitForAuthReady()) || auth.currentUser;
    if (isAuthorizedCloudSyncAdmin(readyUser)) {
      if (fbUser?.uid !== readyUser.uid) {
        setFbUser(readyUser);
      }
      return readyUser;
    }
    setConnectingCloud(true);
    try {
      const user = await signInWithGoogleForSync({
        forceAccountPicker: Boolean(readyUser),
      });
      const signedInEmail = user.email || 'unknown account';
      if (!isAuthorizedCloudSyncAdmin(user)) {
        const msg = `Signed in as ${signedInEmail}, which is not authorized (${AUTHORIZED_CLOUD_ADMIN_EMAILS.join(', ')}). Please sign in with ${getPreferredSyncEmail()}.`;
        setUploadErrorMessage(msg);
        notify(msg, 'error');
        return null;
      }
      setFbUser(user);
      setUploadErrorMessage(null);
      return user;
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      setUploadErrorMessage(msg);
      notify(msg, 'error');
      return null;
    } finally {
      setConnectingCloud(false);
    }
  };

  const handleRecheckBucket = async () => {
    setStorageStatus('checking');
    setUploadErrorMessage(null);
    const next = await checkCloudStorageStatus();
    setStorageStatus(next);
    if (next === 'available') {
      notify('Firebase Cloud Storage bucket is active!', 'success');
    } else if (next === 'network-error') {
      notify('Could not reach Firebase Cloud Storage. Check your connection and retry.', 'error');
    } else {
      notify(
        'Using Free Cloud Mode (Firestore · no billing required). Photos and documents are saved permanently.',
        'info'
      );
    }
  };

  const handleDropFiles = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragOver(false);
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length > 0) {
      setSelectedFiles(dropped);
    }
  };

  const handleCancelUpload = () => {
    uploadCanceledRef.current = true;
    uploadCancelRef.current?.();
  };

  const handleUploadFiles = async (e: FormEvent) => {
    e.preventDefault();
    setUploadErrorMessage(null);
    if (selectedFiles.length === 0) {
      notify('Choose or drop at least one image, video, audio, PDF, or document file.', 'error');
      return;
    }
    const targetCollection = collections.find((c) => c.id === uploadCollectionId);
    if (!targetCollection) {
      notify('Select a valid collection first.', 'error');
      return;
    }

    const activeFbUser = await ensureAuthorizedGoogleUser();
    if (!activeFbUser) {
      return;
    }

    setUploading(true);
    uploadCanceledRef.current = false;
    setUploadProgress(2);
    setUploadStatusText('Preparing permanent cloud upload…');

    try {
      let effectiveStatus = storageStatus;
      if (effectiveStatus === 'checking' || effectiveStatus === 'network-error') {
        effectiveStatus = await checkCloudStorageStatus();
        setStorageStatus(effectiveStatus);
      }

      if (effectiveStatus === 'network-error') {
        const msg =
          'Could not reach Firebase right now. Please check your internet connection and try again.';
        setUploadErrorMessage(msg);
        notify(msg, 'error');
        return;
      }

      // Automatically use 100% FREE Cloud Firestore chunked storage when the Blaze Storage
      // bucket is not enabled — zero billing or Firebase Console upgrade required.
      const useFreeFirestoreMode = effectiveStatus !== 'available';

      const filesToUpload = [...selectedFiles];
      const totalFiles = filesToUpload.length;
      const failedFiles: File[] = [];
      const failureReasons: string[] = [];
      let succeededCount = 0;
      let syncWarningCount = 0;
      const trimmedTitle = uploadTitle.trim();
      const trimmedDesc = uploadDescription.trim();

      for (let i = 0; i < totalFiles; i += 1) {
        if (uploadCanceledRef.current) {
          failedFiles.push(...filesToUpload.slice(i));
          failureReasons.push('Upload canceled by admin.');
          break;
        }

        const file = filesToUpload[i];
        const mediaId = `med-${crypto.randomUUID()}`;
        const cleanFileName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        const computedTitle = (
          trimmedTitle.length > 0
            ? totalFiles > 1
              ? `${trimmedTitle} (${i + 1})`
              : trimmedTitle
            : cleanFileName || `Campus Memory ${i + 1}`
        ).slice(0, 140);

        setUploadStatusText(`Uploading ${i + 1}/${totalFiles}: ${file.name}…`);
        try {
          if (useFreeFirestoreMode) {
            const freeRes = await uploadFileToFreeFirestoreStorage(
              file,
              targetCollection,
              mediaId,
              {
                title: computedTitle,
                description: trimmedDesc,
                eventDate: uploadEventDate,
                isFeatured: uploadFeatured,
              },
              {
                uploadedByName: profile.displayName || activeFbUser.email || 'Admin',
                shouldCancel: () => uploadCanceledRef.current,
                onProgress: (filePct, stage) => {
                  const overall = Math.round(((i + filePct / 100) / totalFiles) * 95);
                  setUploadProgress(Math.max(4, Math.min(96, overall)));
                  if (stage) {
                    setUploadStatusText(`${i + 1}/${totalFiles}: ${stage}`);
                  }
                },
              }
            );

            try {
              const fd = new FormData();
              fd.append('file', freeRes.optimizedFile);
              fd.append('id', mediaId);
              fd.append('storageObjectPath', freeRes.storageObjectPath);
              fd.append('fileName', freeRes.fileName);
              fd.append('title', computedTitle);
              fd.append('description', trimmedDesc);
              fd.append('collectionId', uploadCollectionId);
              fd.append('eventDate', uploadEventDate);
              fd.append('isFeatured', String(uploadFeatured));
              await api.registerFirestoreMedia(fd);
            } catch {
              // Fallback for serverless body limits (e.g. Vercel 4.5 MB): register metadata immediately
              // while the binary remains permanently stored in Free Cloud Firestore chunks.
              try {
                const nowIso = new Date().toISOString();
                await api.hydrateFromCloud({
                  collections: [
                    {
                      id: targetCollection.id,
                      name: targetCollection.name,
                      slug: targetCollection.slug,
                      description: targetCollection.description,
                      sortOrder: targetCollection.sortOrder,
                      createdAt: targetCollection.createdAt,
                      updatedAt: targetCollection.updatedAt,
                    },
                  ],
                  media: [
                    {
                      id: mediaId,
                      title: computedTitle,
                      description: trimmedDesc,
                      mediaType: freeRes.mediaType,
                      storageObjectPath: freeRes.storageObjectPath,
                      storageMode: 'firestore_chunks',
                      chunkCount: freeRes.chunkCount,
                      chunksReady: true,
                      fileName: freeRes.fileName,
                      mimeType: freeRes.mimeType,
                      fileSizeBytes: freeRes.fileSizeBytes,
                      uploadedByName: profile.displayName || activeFbUser.email || 'Admin',
                      collectionId: targetCollection.id,
                      eventDate: uploadEventDate,
                      isFeatured: uploadFeatured,
                      createdAt: nowIso,
                      updatedAt: nowIso,
                    },
                  ],
                });
              } catch {
                syncWarningCount += 1;
              }
            }
          } else {
            const cloudRes = await uploadFileToFirebaseStorage(file, uploadCollectionId, mediaId, {
              onProgress: (filePct) => {
                const overall = Math.round(((i + filePct / 100) / totalFiles) * 95);
                setUploadProgress(Math.max(4, Math.min(96, overall)));
              },
              onTaskCreated: (cancel) => {
                uploadCancelRef.current = cancel;
              },
            });
            uploadCancelRef.current = null;

            setUploadStatusText(`Saving metadata for ${file.name}…`);
            await persistUploadedCloudMediaRecord({
              id: mediaId,
              title: computedTitle,
              description: trimmedDesc,
              mediaType: cloudRes.mediaType,
              downloadUrl: cloudRes.downloadUrl,
              storageObjectPath: cloudRes.storageObjectPath,
              fileName: cloudRes.fileName,
              mimeType: cloudRes.mimeType,
              fileSizeBytes: cloudRes.fileSizeBytes,
              collection: targetCollection,
              eventDate: uploadEventDate,
              isFeatured: uploadFeatured,
              uploadedByName: profile.displayName || activeFbUser.email || 'Admin',
            });

            try {
              await api.registerCloudMedia({
                items: [
                  {
                    id: mediaId,
                    title: computedTitle,
                    description: trimmedDesc,
                    mediaType: cloudRes.mediaType,
                    downloadUrl: cloudRes.downloadUrl,
                    storageObjectPath: cloudRes.storageObjectPath,
                    fileName: cloudRes.fileName,
                    mimeType: cloudRes.mimeType,
                    fileSizeBytes: cloudRes.fileSizeBytes,
                    collectionId: uploadCollectionId,
                    eventDate: uploadEventDate,
                    isFeatured: uploadFeatured,
                  },
                ],
              });
            } catch {
              syncWarningCount += 1;
            }
          }

          succeededCount += 1;
        } catch (err) {
          uploadCancelRef.current = null;
          const reason = err instanceof Error ? err.message : 'Upload failed.';
          failedFiles.push(file);
          failureReasons.push(`${file.name}: ${reason}`);
          if (uploadCanceledRef.current) {
            failedFiles.push(...filesToUpload.slice(i + 1));
            break;
          }
        }
      }

      if (succeededCount > 0) {
        setUploadProgress(100);
        await loadAll(true);
      }

      if (failedFiles.length === 0) {
        setSelectedFiles([]);
        setUploadTitle('');
        setUploadDescription('');
        setUploadFeatured(false);
        setUploadErrorMessage(null);
        const destLabel = useFreeFirestoreMode
          ? 'Free Cloud (Firestore)'
          : 'Firebase Cloud Storage';
        notify(
          syncWarningCount > 0
            ? `Permanently stored ${succeededCount} file(s) in ${destLabel} (${syncWarningCount} cache sync pending).`
            : `Permanently stored ${succeededCount} file(s) in ${destLabel} and synced to all devices.`,
          syncWarningCount > 0 ? 'info' : 'success'
        );
      } else {
        setSelectedFiles(failedFiles);
        const summary = `${succeededCount} stored, ${failedFiles.length} failed. ${failureReasons[0] || ''}`.trim();
        setUploadErrorMessage(summary);
        notify(summary, succeededCount > 0 ? 'info' : 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setUploadErrorMessage(msg);
      notify(msg, 'error');
    } finally {
      uploadCancelRef.current = null;
      uploadCanceledRef.current = false;
      setUploadProgress(0);
      setUploadStatusText('');
      setUploading(false);
    }
  };

  const handleAddExternalUrl = async (e: FormEvent) => {
    e.preventDefault();
    if (!uploadTitle.trim() || !externalUrl.trim() || !uploadCollectionId) {
      notify('Title, URL, and collection are required.', 'error');
      return;
    }

    setUploading(true);
    try {
      const created = await api.addExternalMedia({
        title: uploadTitle.trim(),
        description: uploadDescription.trim(),
        mediaType: externalType,
        externalUrl: externalUrl.trim(),
        collectionId: uploadCollectionId,
        eventDate: uploadEventDate,
        isFeatured: uploadFeatured,
      });
      notify('External media published and synced live to all devices.', 'success');
      setUploadTitle('');
      setUploadDescription('');
      setExternalUrl('');
      setUploadFeatured(false);
      const fresh = await loadAll(true);
      void autoSyncMediaUpsert([created], fresh?.cols || collections).catch(() => {});
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add external media.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const openEditMedia = (item: MediaItem) => {
    setEditingMedia(item);
    setEditTitle(item.title);
    setEditDescription(item.description);
    setEditCollectionId(item.collectionId);
    setEditEventDate(item.eventDate);
    setEditFeatured(item.isFeatured);
    setReplaceFile(null);
  };

  const handleSaveMediaEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMedia) return;
    setSavingMedia(true);
    try {
      let updatedItem: MediaItem | null = null;
      let oldCloudPathToDelete: string | null = null;

      if (replaceFile) {
        const activeFbUser = await ensureAuthorizedGoogleUser();
        if (!activeFbUser) {
          return;
        }
        let effectiveStatus = storageStatus;
        if (effectiveStatus === 'checking' || effectiveStatus === 'network-error') {
          effectiveStatus = await checkCloudStorageStatus();
          setStorageStatus(effectiveStatus);
        }
        if (effectiveStatus === 'network-error') {
          notify('Could not reach Firebase. Check your connection and retry.', 'error');
          return;
        }

        const targetCollection = collections.find((c) => c.id === editCollectionId);
        if (!targetCollection) {
          notify('Select a valid collection before replacing the file.', 'error');
          return;
        }

        if (effectiveStatus !== 'available') {
          const freeRes = await uploadFileToFreeFirestoreStorage(
            replaceFile,
            targetCollection,
            editingMedia.id,
            {
              title: editTitle.trim(),
              description: editDescription.trim(),
              eventDate: editEventDate,
              isFeatured: editFeatured,
            },
            {
              isReplace: true,
              uploadedByName: editingMedia.uploadedByName || profile.displayName || activeFbUser.email || 'Admin',
            }
          );

          try {
            const fd = new FormData();
            fd.append('file', freeRes.optimizedFile);
            fd.append('id', editingMedia.id);
            fd.append('storageObjectPath', freeRes.storageObjectPath);
            fd.append('fileName', freeRes.fileName);
            fd.append('title', editTitle.trim());
            fd.append('description', editDescription.trim());
            fd.append('collectionId', editCollectionId);
            fd.append('eventDate', editEventDate);
            fd.append('isFeatured', String(editFeatured));
            const replaced = await api.registerFirestoreMedia(fd);
            updatedItem = replaced.item;
          } catch {
            // Fallback for serverless payload limits: update metadata while binary stays safely in Firestore chunks
            updatedItem = await api.updateMedia(editingMedia.id, {
              title: editTitle.trim(),
              description: editDescription.trim(),
              collectionId: editCollectionId,
              eventDate: editEventDate,
              isFeatured: editFeatured,
            });
            await api.hydrateFromCloud({
              collections: [
                {
                  id: targetCollection.id,
                  name: targetCollection.name,
                  slug: targetCollection.slug,
                  description: targetCollection.description,
                  sortOrder: targetCollection.sortOrder,
                  createdAt: targetCollection.createdAt,
                  updatedAt: targetCollection.updatedAt,
                },
              ],
              media: [
                {
                  id: editingMedia.id,
                  title: editTitle.trim(),
                  description: editDescription.trim(),
                  mediaType: freeRes.mediaType,
                  storageObjectPath: freeRes.storageObjectPath,
                  storageMode: 'firestore_chunks',
                  chunkCount: freeRes.chunkCount,
                  chunksReady: true,
                  fileName: freeRes.fileName,
                  mimeType: freeRes.mimeType,
                  fileSizeBytes: freeRes.fileSizeBytes,
                  uploadedByName:
                    editingMedia.uploadedByName || profile.displayName || activeFbUser.email || 'Admin',
                  collectionId: editCollectionId,
                  eventDate: editEventDate,
                  isFeatured: editFeatured,
                  updatedAt: new Date().toISOString(),
                },
              ],
            });
          }
        } else {
          const uploaded = await uploadFileToFirebaseStorage(
            replaceFile,
            editCollectionId,
            editingMedia.id
          );

          await persistUploadedCloudMediaRecord({
            id: editingMedia.id,
            title: editTitle.trim(),
            description: editDescription.trim(),
            mediaType: uploaded.mediaType,
            downloadUrl: uploaded.downloadUrl,
            storageObjectPath: uploaded.storageObjectPath,
            fileName: uploaded.fileName,
            mimeType: uploaded.mimeType,
            fileSizeBytes: uploaded.fileSizeBytes,
            collection: targetCollection,
            eventDate: editEventDate,
            isFeatured: editFeatured,
            uploadedByName: editingMedia.uploadedByName || profile.displayName || activeFbUser.email || 'Admin',
          });

          await api.updateMedia(editingMedia.id, {
            title: editTitle.trim(),
            description: editDescription.trim(),
            collectionId: editCollectionId,
            eventDate: editEventDate,
            isFeatured: editFeatured,
          });

          const replaced = await api.replaceCloudMediaFile(editingMedia.id, {
            mediaType: uploaded.mediaType,
            downloadUrl: uploaded.downloadUrl,
            storageObjectPath: uploaded.storageObjectPath,
            fileName: uploaded.fileName,
            mimeType: uploaded.mimeType,
            fileSizeBytes: uploaded.fileSizeBytes,
          });
          updatedItem = replaced.item;
          oldCloudPathToDelete = replaced.replacedStorageObjectPath || null;
        }
      } else {
        updatedItem = await api.updateMedia(editingMedia.id, {
          title: editTitle.trim(),
          description: editDescription.trim(),
          collectionId: editCollectionId,
          eventDate: editEventDate,
          isFeatured: editFeatured,
        });
      }

      if (oldCloudPathToDelete && !isFirestoreChunkPath(oldCloudPathToDelete)) {
        try {
          await deleteFileFromFirebaseStorage(oldCloudPathToDelete);
        } catch (cleanupErr) {
          notify(
            `File replaced, but failed to clean up previous Storage object: ${
              cleanupErr instanceof Error ? cleanupErr.message : 'Unknown error'
            }`,
            'info'
          );
        }
      }

      setEditingMedia(null);
      setReplaceFile(null);
      const fresh = await loadAll(true);
      if (updatedItem && !replaceFile && isAuthorizedCloudSyncAdmin(fbUser)) {
        try {
          await autoSyncMediaUpsert([updatedItem], fresh?.cols || collections);
        } catch (syncErr) {
          notify(
            `Saved locally, but Firestore sync failed: ${
              syncErr instanceof Error ? syncErr.message : 'Retry when online.'
            }`,
            'info'
          );
          return;
        }
      }
      notify('Memory updated and synced across all devices.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSavingMedia(false);
    }
  };

  const handleConfirmDeleteMedia = async () => {
    if (!deleteMediaTarget) return;
    const deletedId = deleteMediaTarget.id;
    const deletedTitle = deleteMediaTarget.title;
    setDeletingBusy(true);
    try {
      const res = await api.deleteMedia(deletedId);
      const cleanupErrors: string[] = [];

      if (res.deletedStorageObjectPaths && res.deletedStorageObjectPaths.length > 0) {
        for (const objPath of res.deletedStorageObjectPaths) {
          if (isFirestoreChunkPath(objPath)) continue;
          try {
            await deleteFileFromFirebaseStorage(objPath);
          } catch (err) {
            cleanupErrors.push(err instanceof Error ? err.message : `Failed to remove ${objPath}`);
          }
        }
      }

      if (isAuthorizedCloudSyncAdmin(fbUser)) {
        try {
          await autoSyncMediaDelete([deletedId]);
        } catch (err) {
          cleanupErrors.push(
            `Firestore delete failed: ${err instanceof Error ? err.message : 'Unknown error'}`
          );
        }
      }

      setDeleteMediaTarget(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deletedId);
        return next;
      });
      await loadAll(true);

      if (cleanupErrors.length > 0) {
        notify(
          `Removed "${deletedTitle}" from view, but cloud cleanup reported: ${cleanupErrors[0]}`,
          'info'
        );
      } else {
        notify(`Deleted "${deletedTitle}" permanently across all devices.`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Deletion failed.', 'error');
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    const idsToDelete = Array.from(selectedIds);
    setDeletingBusy(true);
    try {
      const res = await api.bulkDeleteMedia(idsToDelete);
      const cleanupErrors: string[] = [];

      if (res.deletedStorageObjectPaths && res.deletedStorageObjectPaths.length > 0) {
        for (const objPath of res.deletedStorageObjectPaths) {
          if (isFirestoreChunkPath(objPath)) continue;
          try {
            await deleteFileFromFirebaseStorage(objPath);
          } catch (err) {
            cleanupErrors.push(err instanceof Error ? err.message : `Failed to remove ${objPath}`);
          }
        }
      }

      if (isAuthorizedCloudSyncAdmin(fbUser)) {
        try {
          await autoSyncMediaDelete(idsToDelete);
        } catch (err) {
          cleanupErrors.push(
            `Firestore delete failed: ${err instanceof Error ? err.message : 'Unknown error'}`
          );
        }
      }

      setSelectedIds(new Set());
      setBulkDeleteConfirm(false);
      await loadAll(true);

      if (cleanupErrors.length > 0) {
        notify(
          `Deleted ${res.deletedCount} item(s), but cloud cleanup reported: ${cleanupErrors[0]}`,
          'info'
        );
      } else {
        notify(
          `Deleted ${res.deletedCount} selected media item(s) permanently across all devices.`,
          'success'
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk delete failed.', 'error');
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleCreateCollection = async (e: FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    setCreatingCol(true);
    try {
      const created = await api.createCollection({
        name: newColName.trim(),
        description: newColDesc.trim(),
      });
      notify(`Collection "${newColName.trim()}" created and synced live.`, 'success');
      setNewColName('');
      setNewColDesc('');
      setNewColModalOpen(false);
      await loadAll(true);
      void autoSyncCollectionUpsert(created).catch(() => {});
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create collection.', 'error');
    } finally {
      setCreatingCol(false);
    }
  };

  const handleSaveCollectionEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCol) return;
    try {
      const updated = await api.updateCollection(editingCol.id, {
        name: editColName.trim(),
        description: editColDesc.trim(),
        coverMediaId: editColCoverId || null,
      });
      notify('Collection updated and synced live.', 'success');
      setEditingCol(null);
      await loadAll(true);
      void autoSyncCollectionUpsert(updated).catch(() => {});
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update collection.', 'error');
    }
  };

  const handleMoveCollection = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= collections.length) return;
    const copy = [...collections];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    const reordered = copy.map((c, idx) => ({ ...c, sortOrder: idx + 1 }));
    setCollections(reordered);
    try {
      await api.reorderCollections(reordered.map((c) => c.id));
      notify('Collection order saved and synced live.', 'success');
      void autoSyncCollectionsReorder(reordered).catch(() => {});
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to reorder.', 'error');
      await loadAll(true);
    }
  };

  const handleDeleteCollection = async () => {
    if (!deleteColTarget) return;
    const removedColId = deleteColTarget.id;
    const removedColName = deleteColTarget.name;
    const targetReassign = deleteColTarget.mediaCount > 0 ? reassignTargetId : undefined;
    setDeletingBusy(true);
    try {
      await api.deleteCollection(removedColId, targetReassign);
      notify(`Collection "${removedColName}" removed across all devices.`, 'success');
      setDeleteColTarget(null);
      setReassignTargetId('');
      const fresh = await loadAll(true);
      const reassignedItems =
        targetReassign && fresh
          ? fresh.items.filter((m) => m.collectionId === targetReassign)
          : undefined;
      void autoSyncCollectionDelete(removedColId, fresh?.cols, reassignedItems).catch(() => {});
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete collection.', 'error');
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleChangeOwnPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      notify('New password and confirmation do not match.', 'error');
      return;
    }
    setChangingPass(true);
    try {
      await api.changeAdminSelfPassword(currentPassword, newPassword);
      notify('Your password has been updated.', 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Password change failed.', 'error');
    } finally {
      setChangingPass(false);
    }
  };

  const handleLogout = async () => {
    await api.logoutAdmin();
    notify('Signed out of Media Admin portal.', 'info');
    await onLoggedOut();
  };

  const filteredMedia = mediaList.filter((item) => {
    if (manageCollection !== 'all' && item.collectionId !== manageCollection) return false;
    if (manageSearch.trim()) {
      const q = manageSearch.trim().toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.collectionName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const navItems: Array<{ id: MediaTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'upload', label: 'Upload Media', icon: Upload },
    { id: 'manage-media', label: 'Manage Media', icon: FileImage },
    { id: 'collections', label: 'Manage Collections', icon: FolderKanban },
    { id: 'library', label: 'Media Library', icon: Images },
    { id: 'activity', label: 'Activity Logs', icon: Activity },
    { id: 'account', label: 'Account Settings', icon: Settings },
  ];

  const formatUploadedDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

  const formatTimestamp = (iso: string) =>
    new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <div className="relative flex min-h-screen flex-col text-[#F4F0E8]">
      {/* Full-width top header matching Reference Panels 4 & 5 */}
      <header className="glass-bar sticky top-0 z-30 flex h-16 items-center justify-between border-b px-5 md:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
            className="glass-button inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#F4F0E8] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <BrandMark size="md" onClick={() => onNavigateRoute('/')} />
        </div>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onNavigateRoute('/')}
            className="glass-button hidden sm:inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[#EFEAE0] hover:text-[#F4F0E8] whitespace-nowrap"
          >
            <span>View Archive</span>
          </button>
          {profile.role === 'master_admin' && (
            <button
              type="button"
              onClick={() => onNavigateRoute('/master-admin')}
              className="glass-gold-active hidden sm:inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[#F1D39C] hover:brightness-110 transition-all whitespace-nowrap"
            >
              <ExternalLink className="h-3 w-3" />
              <span>Master Panel</span>
            </button>
          )}
          <div className="flex items-center gap-2.5">
            <span className="hidden md:inline text-xs font-medium text-[#EFEAE0]">
              Media Admin
            </span>
            <span className="glass-button flex h-8 w-8 items-center justify-center rounded-full text-[#F1D39C]">
              <User className="h-4 w-4" />
            </span>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Desktop Transparent Glass Sidebar matching Reference Panels 4 & 5 */}
        <aside className="glass-bar hidden w-60 shrink-0 flex-col border-r p-3 lg:flex">
          <nav className="flex-1 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all whitespace-nowrap ${
                    active
                      ? 'glass-gold-active text-[#F4F0E8]'
                      : 'border border-transparent text-[#E5E0D6] hover:bg-white/10 hover:text-[#F4F0E8]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#F1D39C]' : 'text-[#E5E0D6]/75'}`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#E5E0D6] hover:bg-white/10 hover:text-[#FFADA8] transition-colors whitespace-nowrap"
            >
              <LogOut className="h-4 w-4 shrink-0 text-[#E5E0D6]/75" />
              <span>Logout</span>
            </button>
          </nav>

          <div className="mt-auto border-t border-white/15 px-3 pt-4 pb-1">
            <p className="truncate text-xs font-medium text-[#F4F0E8]">{profile.displayName}</p>
            <p className="truncate text-[11px] text-[#E5E0D6]">
              {profile.role === 'master_admin' ? 'Master Administrator' : 'Media Administrator'}
            </p>
          </div>
        </aside>

        {/* Mobile Sidebar Drawer */}
        <AnimatePresence>
          {sidebarOpen && (
            <div className="fixed inset-0 z-50 lg:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSidebarOpen(false)}
                className="fixed inset-0 bg-black/50 backdrop-blur-sm"
              />
              <motion.aside
                initial={{ x: -260 }}
                animate={{ x: 0 }}
                exit={{ x: -260 }}
                transition={{ duration: 0.2 }}
                className="glass-panel relative z-10 flex h-full w-64 flex-col border-r"
              >
                <div className="flex items-center justify-between border-b border-white/15 px-5 py-4">
                  <BrandMark size="sm" />
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(false)}
                    aria-label="Close sidebar"
                    className="text-[#E5E0D6]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <nav className="flex-1 space-y-1 p-3">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setTab(item.id);
                          setSidebarOpen(false);
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                          active
                            ? 'glass-gold-active text-[#F4F0E8]'
                            : 'text-[#E5E0D6] hover:bg-white/10'
                        }`}
                      >
                        <Icon className={`h-4 w-4 ${active ? 'text-[#F1D39C]' : ''}`} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#FFADA8]"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Logout</span>
                  </button>
                </nav>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-5 md:p-8">
          {/* =============================================================== */}
          {/* 1. DASHBOARD (Matches Reference Panel 4!)                       */}
          {/* =============================================================== */}
          {tab === 'dashboard' && (
            <div className="max-w-6xl space-y-7">
              <div>
                <h1 className="font-editorial text-3xl font-semibold text-[#F4F0E8] md:text-4xl">
                  Admin Dashboard
                </h1>
                <p className="mt-1 text-sm text-[#EFEAE0]">Manage your section memories</p>
              </div>

              {/* 3 Horizontal Icon-Box Glass Stat Cards */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="glass-card flex items-center gap-4 rounded-2xl p-5">
                  <div className="glass-gold-active flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-[#F1D39C]">
                    <ImageIcon className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-xs text-[#E5E0D6]">Total Media</p>
                    <p className="mt-0.5 text-3xl font-semibold tabular-nums text-[#F4F0E8]">
                      {loading ? '—' : stats?.totalMedia ?? 0}
                    </p>
                  </div>
                </div>

                <div className="glass-card flex items-center gap-4 rounded-2xl p-5">
                  <div className="glass-gold-active flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-[#F1D39C]">
                    <Folder className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-xs text-[#E5E0D6]">Collections</p>
                    <p className="mt-0.5 text-3xl font-semibold tabular-nums text-[#F4F0E8]">
                      {loading ? '—' : stats?.totalCollections ?? 0}
                    </p>
                  </div>
                </div>

                <div className="glass-card flex items-center gap-4 rounded-2xl p-5">
                  <div className="glass-gold-active flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-[#F1D39C]">
                    <Play className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-xs text-[#E5E0D6]">Videos</p>
                    <p className="mt-0.5 text-3xl font-semibold tabular-nums text-[#F4F0E8]">
                      {loading ? '—' : stats?.totalVideos ?? 0}
                    </p>
                  </div>
                </div>
              </div>

              {/* Lower 2-Column Split: Recent Uploads + Quick Actions */}
              <div className="grid gap-6 xl:grid-cols-12">
                <section className="glass-card rounded-2xl p-6 xl:col-span-8">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-[#F4F0E8]">Recent Uploads</h2>
                    <button
                      type="button"
                      onClick={() => setTab('manage-media')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#F1D39C] hover:underline"
                    >
                      <span>View All</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-4 divide-y divide-white/12">
                    {mediaList.slice(0, 5).map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-4 py-3.5"
                      >
                        <div className="flex items-center gap-4 min-w-0">
                          <div className="h-12 w-20 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black/25">
                            {m.mediaType === 'document' ? (
                              <div className="flex h-full w-full items-center justify-center text-[#F1D39C]">
                                <FileText className="h-4 w-4" />
                              </div>
                            ) : m.thumbnailSignedUrl && m.mediaType !== 'video' && m.mediaType !== 'external_video' ? (
                              <img
                                src={m.thumbnailSignedUrl}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-[#F1D39C]">
                                <Film className="h-4 w-4" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#F4F0E8]">
                              {m.title}
                            </p>
                            <p className="mt-0.5 text-xs text-[#E5E0D6]">
                              Uploaded on {formatUploadedDate(m.createdAt)} · {m.collectionName}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditMedia(m)}
                          aria-label={`Edit ${m.title}`}
                          className="rounded-lg p-2 text-[#E5E0D6] hover:bg-white/10 hover:text-[#F1D39C] transition-colors"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Quick Actions */}
                <section className="glass-card rounded-2xl p-6 xl:col-span-4 h-fit">
                  <h2 className="text-base font-semibold text-[#F4F0E8]">Quick Actions</h2>
                  <div className="mt-4 space-y-3">
                    <button
                      type="button"
                      onClick={() => {
                        setUploadMode('files');
                        setTab('upload');
                      }}
                      className="glass-gold-active flex w-full items-center justify-center gap-2.5 rounded-xl px-4 py-3 text-xs font-semibold text-[#F1D39C] hover:brightness-110 transition-all"
                    >
                      <ImageIcon className="h-4 w-4" />
                      <span>Upload Photos &amp; Docs</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUploadMode('files');
                        setTab('upload');
                      }}
                      className="glass-gold-active flex w-full items-center justify-center gap-2.5 rounded-xl px-4 py-3 text-xs font-semibold text-[#F1D39C] hover:brightness-110 transition-all"
                    >
                      <Video className="h-4 w-4" />
                      <span>Upload Videos</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewColModalOpen(true)}
                      className="glass-gold-active flex w-full items-center justify-center gap-2.5 rounded-xl px-4 py-3 text-xs font-semibold text-[#F1D39C] hover:brightness-110 transition-all"
                    >
                      <FolderPlus className="h-4 w-4" />
                      <span>Add Collection</span>
                    </button>
                  </div>

                  {/* Mini Recent Activity */}
                  <div className="mt-6 border-t border-white/15 pt-5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#E5E0D6]">Recent Activity</span>
                      <button
                        type="button"
                        onClick={() => setTab('activity')}
                        className="text-xs text-[#F1D39C] hover:underline"
                      >
                        View log
                      </button>
                    </div>
                    <div className="mt-3 space-y-2.5">
                      {activityLogs.slice(0, 3).map((log) => (
                        <div key={log.id} className="text-xs">
                          <p className="line-clamp-1 text-[#F4F0E8]">{log.details}</p>
                          <p className="text-[11px] text-[#E5E0D6]/80 tabular-nums">
                            {log.actorUsername} · {formatTimestamp(log.createdAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* 2. UPLOAD MEDIA + SIDE-BY-SIDE MANAGE COLLECTIONS (Panel 5!)    */}
          {/* =============================================================== */}
          {tab === 'upload' && (
            <div className="grid max-w-6xl gap-6 xl:grid-cols-12">
              {/* Left: Upload Media Glass Card */}
              <div className="glass-card rounded-2xl p-6 xl:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h1 className="font-editorial text-2xl font-semibold text-[#F4F0E8]">
                    Upload Media
                  </h1>
                  <div className="glass-subtle inline-flex rounded-xl p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setUploadMode('files')}
                      className={`rounded-lg px-3 py-1 font-medium transition-all ${
                        uploadMode === 'files'
                          ? 'glass-gold-active text-[#F1D39C]'
                          : 'text-[#E5E0D6] hover:text-[#F4F0E8]'
                      }`}
                    >
                      Files
                    </button>
                    <button
                      type="button"
                      onClick={() => setUploadMode('url')}
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 font-medium transition-all ${
                        uploadMode === 'url'
                          ? 'glass-gold-active text-[#F1D39C]'
                          : 'text-[#E5E0D6] hover:text-[#F4F0E8]'
                      }`}
                    >
                      <Link2 className="h-3 w-3" />
                      <span>URL / YouTube</span>
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={uploadMode === 'files' ? handleUploadFiles : handleAddExternalUrl}
                  className="mt-5 space-y-4"
                >
                  {uploadMode === 'files' && (
                    <div className="glass-subtle rounded-xl border border-white/15 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          {isAuthorizedCloudSyncAdmin(fbUser) && storageStatus === 'available' ? (
                            <p className="font-medium text-[#7BE2A7]">
                              Permanent Firebase Cloud Storage active ({fbUser.email} · {FIREBASE_STORAGE_BUCKET})
                            </p>
                          ) : isAuthorizedCloudSyncAdmin(fbUser) && storageStatus === 'bucket-not-configured' ? (
                            <div>
                              <p className="font-medium text-[#7BE2A7]">
                                Free Cloud Mode active ({fbUser.email} · Firestore Spark plan · No billing required)
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#E5E0D6]/85">
                                Photos auto-optimize · Up to 10 MB photos/docs, 15 MB videos · Use URL / YouTube tab for large HD videos
                              </p>
                            </div>
                          ) : storageStatus === 'network-error' ? (
                            <p className="font-medium text-[#F1D39C]">
                              Could not reach Firebase right now. Check network and retry.
                            </p>
                          ) : isAuthorizedCloudSyncAdmin(fbUser) ? (
                            <p className="font-medium text-[#F1D39C]">
                              Google signed in ({fbUser.email}) · Checking cloud mode…
                            </p>
                          ) : fbUser ? (
                            <p className="font-medium text-[#F59B96]">
                              Signed in as <span className="font-mono">{(fbUser as FirebaseUser).email || 'unknown account'}</span> (not an admin account). Switch to <span className="font-mono">{getPreferredSyncEmail()}</span> to upload.
                            </p>
                          ) : (
                            <p className="font-medium text-[#F1D39C]">
                              Free Cloud Mode ready ({getPreferredSyncEmail()} · auto-connects on Upload Media).
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {storageStatus === 'network-error' && (
                            <button
                              type="button"
                              onClick={handleRecheckBucket}
                              className="glass-button inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#F4F0E8]"
                            >
                              <RefreshCw className="h-3 w-3" />
                              <span>Retry</span>
                            </button>
                          )}
                          {!isAuthorizedCloudSyncAdmin(fbUser) ? (
                            <button
                              type="button"
                              disabled={connectingCloud}
                              onClick={() => void handleConnectCloudStorage(Boolean(fbUser))}
                              className="glass-gold-active rounded-lg px-2.5 py-1 text-[11px] font-semibold text-[#F1D39C] disabled:opacity-50"
                            >
                              {connectingCloud
                                ? 'Connecting…'
                                : fbUser
                                ? 'Switch Account'
                                : 'Connect Google'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void signOutFirebase()}
                              className="glass-button rounded-lg px-2.5 py-1 text-[11px] text-[#E5E0D6]"
                            >
                              Disconnect
                            </button>
                          )}
                        </div>
                      </div>
                      {uploadErrorMessage && (
                        <p className="mt-2 border-t border-white/10 pt-2 text-[11px] leading-relaxed text-[#F59B96]">
                          {uploadErrorMessage}
                        </p>
                      )}
                    </div>
                  )}

                  {uploadMode === 'files' ? (
                    <div>
                      <label
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOver(true);
                        }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={handleDropFiles}
                        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-9 text-center backdrop-blur-md transition-all ${
                          dragOver
                            ? 'border-[#F1D39C] bg-[#E0BC87]/18'
                            : 'border-white/25 bg-white/6 hover:border-[#E0BC87]/75 hover:bg-white/10'
                        }`}
                      >
                        <CloudUpload className="h-9 w-9 text-[#F1D39C]" />
                        <p className="mt-2.5 text-sm font-medium text-[#F4F0E8]">
                          Drag &amp; drop files here
                        </p>
                        <p className="text-xs text-[#EFEAE0]">or click to browse</p>
                        <p className="mt-2 text-[11px] text-[#E5E0D6]/80">
                          Supports: JPG, PNG, WebP, GIF, AVIF, HEIC, MP4, MOV, WebM, MKV, AVI, 3GP, MP3, M4A, WAV, PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, MD, CSV, RTF, ODT, ZIP
                        </p>
                        <input
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif,video/mp4,video/webm,video/quicktime,video/3gpp,video/x-matroska,video/x-msvideo,audio/mpeg,audio/mp4,audio/wav,application/pdf,.heic,.heif,.3gp,.mkv,.avi,.mp3,.m4a,.wav,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.csv,.rtf,.odt,.zip"
                          onChange={(e) => {
                            const picked = Array.from(e.target.files || []);
                            if (picked.length > 0) {
                              setSelectedFiles(picked);
                              setUploadErrorMessage(null);
                            }
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                      {selectedFiles.length > 0 && (
                        <div className="glass-subtle mt-2.5 space-y-1 rounded-xl p-3">
                          <p className="text-xs font-medium text-[#F1D39C]">
                            {selectedFiles.length} file(s) selected
                          </p>
                          {selectedFiles.map((f, idx) => (
                            <div
                              key={`${f.name}-${idx}`}
                              className="flex items-center justify-between text-xs text-[#EFEAE0]"
                            >
                              <span className="truncate">{f.name}</span>
                              <span className="shrink-0 tabular-nums">
                                {(f.size / (1024 * 1024)).toFixed(2)} MB
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs text-[#EFEAE0]">Source Type</label>
                        <select
                          value={externalType}
                          onChange={(e) =>
                            setExternalType(
                              e.target.value as 'youtube' | 'external_image' | 'external_video'
                            )
                          }
                          className="glass-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8]"
                        >
                          <option value="youtube">YouTube Video URL</option>
                          <option value="external_image">External Image URL</option>
                          <option value="external_video">External Video URL (MP4 / WebM)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#EFEAE0]">Media URL *</label>
                        <input
                          type="url"
                          required
                          value={externalUrl}
                          onChange={(e) => setExternalUrl(e.target.value)}
                          placeholder="https://www.youtube.com/watch?v=..."
                          className="glass-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/60"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-[#EFEAE0]">
                      Title {uploadMode === 'url' ? '*' : ''}
                    </label>
                    <input
                      type="text"
                      required={uploadMode === 'url'}
                      value={uploadTitle}
                      onChange={(e) => setUploadTitle(e.target.value)}
                      placeholder="Enter title..."
                      className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/60"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-[#EFEAE0]">Collection</label>
                      <select
                        required
                        value={uploadCollectionId}
                        onChange={(e) => setUploadCollectionId(e.target.value)}
                        className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8]"
                      >
                        {collections.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#EFEAE0]">Event Date</label>
                      <input
                        type="date"
                        value={uploadEventDate}
                        onChange={(e) => setUploadEventDate(e.target.value)}
                        required
                        className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#EFEAE0]">
                      Caption / Description
                    </label>
                    <textarea
                      rows={2}
                      value={uploadDescription}
                      onChange={(e) => setUploadDescription(e.target.value)}
                      placeholder="Optional caption or story..."
                      className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/60"
                    />
                  </div>

                  {/* Gold toggle switch */}
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={uploadFeatured}
                      onClick={() => setUploadFeatured((v) => !v)}
                      className={`relative inline-flex h-5 w-10 shrink-0 rounded-full transition-colors ${
                        uploadFeatured ? 'bg-[#D4AF72]' : 'bg-white/25'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 translate-y-0.5 rounded-full bg-[#171817] transition-transform ${
                          uploadFeatured ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                    <span className="text-xs font-medium text-[#F4F0E8]">Mark as Featured</span>
                  </div>

                  {uploading && uploadMode === 'files' && (
                    <div className="space-y-1.5">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${uploadProgress}%` }}
                          className="h-full bg-[#F1D39C]"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <p className="truncate text-[#F1D39C] tabular-nums">
                          {uploadStatusText || 'Uploading…'} ({uploadProgress}%)
                        </p>
                        <button
                          type="button"
                          onClick={handleCancelUpload}
                          className="glass-button shrink-0 rounded-lg px-2.5 py-0.5 text-[11px] text-[#F4F0E8] hover:text-[#F59B96]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={uploading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-5 py-3 text-sm font-semibold text-[#171817] hover:brightness-105 transition-all disabled:opacity-50"
                  >
                    <span>
                      {uploading
                        ? 'Uploading…'
                        : uploadMode === 'files'
                        ? isAuthorizedCloudSyncAdmin(fbUser)
                          ? 'Upload Media'
                          : 'Connect Google & Upload'
                        : 'Add External Media'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              </div>

              {/* Right: Live Manage Collections Glass Card */}
              <div className="glass-card rounded-2xl p-6 xl:col-span-6 h-fit">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-editorial text-2xl font-semibold text-[#F4F0E8]">
                    Manage Collections
                  </h2>
                  <button
                    type="button"
                    onClick={() => setNewColModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-3.5 py-2 text-xs font-semibold text-[#171817] hover:brightness-105 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New Collection</span>
                  </button>
                </div>

                <div className="mt-5 space-y-3">
                  {collections.map((col) => (
                    <div
                      key={col.id}
                      className="glass-subtle flex items-center justify-between gap-3 rounded-xl p-3"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="h-12 w-18 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black/25">
                          {col.coverSignedUrl && col.coverMediaType !== 'video' && col.coverMediaType !== 'external_video' ? (
                            <img
                              src={col.coverSignedUrl}
                              alt={col.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : col.coverSignedUrl && (col.coverMediaType === 'video' || col.coverMediaType === 'external_video') ? (
                            <video
                              src={col.coverSignedUrl}
                              muted
                              playsInline
                              preload="metadata"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#F1D39C]">
                              <Film className="h-4 w-4" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#F4F0E8]">
                            {col.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[#E5E0D6] tabular-nums">
                            {col.photoCount} photos · {col.videoCount} videos
                            {col.documentCount > 0 ? ` · ${col.documentCount} docs` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCol(col);
                            setEditColName(col.name);
                            setEditColDesc(col.description);
                            setEditColCoverId(col.coverMediaId || '');
                          }}
                          aria-label={`Edit ${col.name}`}
                          className="rounded-lg p-2 text-[#F1D39C] hover:bg-white/12 transition-colors"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteColTarget(col);
                            const fallback = collections.find((c) => c.id !== col.id);
                            setReassignTargetId(fallback?.id || '');
                          }}
                          aria-label={`Delete ${col.name}`}
                          className="rounded-lg p-2 text-[#FFADA8] hover:bg-white/12 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 3. MANAGE MEDIA */}
          {tab === 'manage-media' && (
            <div className="max-w-6xl space-y-5">
              <div>
                <h1 className="font-editorial text-3xl font-semibold text-[#F4F0E8]">
                  Manage Media
                </h1>
                <p className="mt-1 text-xs text-[#EFEAE0]">
                  Edit captions, reassign collections, replace files, or bulk remove items.
                </p>
              </div>

              <div className="glass-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-1 flex-wrap items-center gap-3">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#EAE5DA]/80" />
                    <input
                      type="search"
                      value={manageSearch}
                      onChange={(e) => setManageSearch(e.target.value)}
                      placeholder="Search media..."
                      className="glass-input w-full rounded-xl py-2 pl-9 pr-3 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/65"
                    />
                  </div>
                  <select
                    value={manageCollection}
                    onChange={(e) => setManageCollection(e.target.value)}
                    className="glass-input h-10 rounded-xl px-3 text-xs text-[#F4F0E8]"
                  >
                    <option value="all">All Collections</option>
                    {collections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setBulkDeleteConfirm(true)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#E36B65]/90 px-4 py-2 text-xs font-semibold text-[#171817] hover:bg-[#ec827c] whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Selected ({selectedIds.size})</span>
                  </button>
                )}
              </div>

              <div className="glass-card overflow-x-auto rounded-2xl">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-white/15 text-xs text-[#E5E0D6]">
                    <tr>
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label="Select all media"
                          checked={
                            filteredMedia.length > 0 &&
                            filteredMedia.every((m) => selectedIds.has(m.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(new Set(filteredMedia.map((m) => m.id)));
                            } else {
                              setSelectedIds(new Set());
                            }
                          }}
                          className="accent-[#C9AA72]"
                        />
                      </th>
                      <th className="px-4 py-3">Memory</th>
                      <th className="px-4 py-3">Collection</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Event Date</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredMedia.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-xs text-[#E5E0D6]">
                          No media found matching your filters.
                        </td>
                      </tr>
                    ) : (
                      filteredMedia.map((m) => (
                        <tr key={m.id} className="hover:bg-white/8 transition-colors">
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              aria-label={`Select ${m.title}`}
                              checked={selectedIds.has(m.id)}
                              onChange={(e) => {
                                setSelectedIds((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(m.id);
                                  else next.delete(m.id);
                                  return next;
                                });
                              }}
                              className="accent-[#C9AA72]"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="h-11 w-16 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black/25">
                                {m.mediaType === 'document' ? (
                                  <div className="flex h-full w-full items-center justify-center text-[#F1D39C]">
                                    <FileText className="h-4 w-4" />
                                  </div>
                                ) : m.thumbnailSignedUrl && m.mediaType !== 'video' && m.mediaType !== 'external_video' ? (
                                  <img
                                    src={m.thumbnailSignedUrl}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-[#F1D39C]">
                                    <Film className="h-4 w-4" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate font-medium text-[#F4F0E8] max-w-xs">
                                  {m.title}
                                </p>
                                {m.isFeatured && (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-[#F1D39C]">
                                    <Star className="h-3 w-3 fill-current" /> Featured
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-[#E5E0D6]">{m.collectionName}</td>
                          <td className="px-4 py-3 text-xs text-[#E5E0D6]">
                            {m.mediaType.replace('_', ' ')}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#E5E0D6] tabular-nums">
                            {m.eventDate}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditMedia(m)}
                                className="rounded-lg p-1.5 text-[#F1D39C] hover:bg-white/12"
                                title="Edit media"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteMediaTarget(m)}
                                className="rounded-lg p-1.5 text-[#FFADA8] hover:bg-white/12"
                                title="Delete media"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. MANAGE COLLECTIONS */}
          {tab === 'collections' && (
            <div className="max-w-5xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-editorial text-3xl font-semibold text-[#F4F0E8]">
                    Manage Collections
                  </h1>
                  <p className="mt-1 text-xs text-[#EFEAE0]">
                    Create custom chapters, assign covers, and arrange student display order.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNewColModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-4 py-2.5 text-xs font-semibold text-[#171817] hover:brightness-105"
                >
                  <Plus className="h-4 w-4" />
                  <span>New Collection</span>
                </button>
              </div>

              <div className="space-y-3">
                {collections.map((col, idx) => (
                  <div
                    key={col.id}
                    className="glass-card flex flex-col justify-between gap-4 rounded-2xl p-4 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="h-14 w-22 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black/25">
                        {col.coverSignedUrl && col.coverMediaType !== 'video' && col.coverMediaType !== 'external_video' ? (
                          <img
                            src={col.coverSignedUrl}
                            alt={col.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : col.coverSignedUrl && (col.coverMediaType === 'video' || col.coverMediaType === 'external_video') ? (
                          <video
                            src={col.coverSignedUrl}
                            muted
                            playsInline
                            preload="metadata"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#F1D39C]">
                            <Film className="h-4 w-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-base font-semibold text-[#F4F0E8]">
                          {col.name}
                        </p>
                        <p className="truncate text-xs text-[#E5E0D6] tabular-nums">
                          {col.photoCount} photos · {col.videoCount} videos
                          {col.documentCount > 0 ? ` · ${col.documentCount} docs` : ''} ·{' '}
                          {col.description || 'No description'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveCollection(idx, -1)}
                        aria-label="Move up"
                        className="glass-button rounded-xl p-2 text-[#EFEAE0] disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === collections.length - 1}
                        onClick={() => handleMoveCollection(idx, 1)}
                        aria-label="Move down"
                        className="glass-button rounded-xl p-2 text-[#EFEAE0] disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCol(col);
                          setEditColName(col.name);
                          setEditColDesc(col.description);
                          setEditColCoverId(col.coverMediaId || '');
                        }}
                        className="rounded-lg p-2 text-[#F1D39C] hover:bg-white/12"
                        title="Edit collection"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteColTarget(col);
                          const fallback = collections.find((c) => c.id !== col.id);
                          setReassignTargetId(fallback?.id || '');
                        }}
                        className="rounded-lg p-2 text-[#FFADA8] hover:bg-white/12"
                        title="Delete collection"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. MEDIA LIBRARY */}
          {tab === 'library' && (
            <div className="max-w-6xl space-y-5">
              <h1 className="font-editorial text-3xl font-semibold text-[#F4F0E8]">Media Library</h1>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {mediaList.map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    className="glass-card group overflow-hidden rounded-2xl text-left hover:border-[#E0BC87]/75 transition-all"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-black/25">
                      {m.mediaType === 'document' ? (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#F1D39C]">
                          <FileText className="h-7 w-7" />
                          <span className="font-mono text-[10px] uppercase">
                            {m.fileName?.split('.').pop() || 'DOC'}
                          </span>
                        </div>
                      ) : m.thumbnailSignedUrl && m.mediaType !== 'video' && m.mediaType !== 'external_video' ? (
                        <img
                          src={m.thumbnailSignedUrl}
                          alt={m.title}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#F1D39C]">
                          <Film className="h-7 w-7" />
                        </div>
                      )}
                    </div>
                    <div className="p-3.5">
                      <p className="truncate font-editorial text-lg font-semibold text-[#F4F0E8]">
                        {m.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#E5E0D6]">
                        {m.collectionName} · {m.eventDate}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 6. ACTIVITY LOGS */}
          {tab === 'activity' && (
            <div className="max-w-6xl space-y-4">
              <div>
                <h1 className="font-editorial text-3xl font-semibold text-[#F4F0E8]">
                  Activity Logs
                </h1>
                <p className="mt-1 text-xs text-[#EFEAE0]">
                  Read-only audit history protected from modification.
                </p>
              </div>
              <div className="glass-card overflow-x-auto rounded-2xl">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/15 text-[#E5E0D6]">
                    <tr>
                      <th className="px-5 py-3.5">Timestamp</th>
                      <th className="px-5 py-3.5">Administrator</th>
                      <th className="px-5 py-3.5">Action</th>
                      <th className="px-5 py-3.5">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {activityLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-white/6 transition-colors">
                        <td className="px-5 py-3 font-mono tabular-nums text-[#E5E0D6] whitespace-nowrap">
                          {formatTimestamp(log.createdAt)}
                        </td>
                        <td className="px-5 py-3 text-[#F4F0E8] whitespace-nowrap">
                          {log.actorUsername}
                        </td>
                        <td className="px-5 py-3 font-mono text-[#F1D39C] whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="px-5 py-3 text-[#EFEAE0]">{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 7. ACCOUNT SETTINGS */}
          {tab === 'account' && (
            <div className="glass-panel mx-auto max-w-lg rounded-2xl p-6 md:p-8">
              <h1 className="font-editorial text-3xl font-semibold text-[#F4F0E8]">
                Account Settings
              </h1>
              <p className="mt-1 text-xs text-[#EFEAE0]">
                Signed in as {profile.displayName} ({profile.role === 'master_admin' ? 'Master Admin' : 'Media Admin'}).
              </p>

              <form onSubmit={handleChangeOwnPassword} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs text-[#EFEAE0]">Current Password</label>
                  <div className="relative mt-1.5">
                    <input
                      type={showAcctPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="glass-input w-full rounded-xl px-3.5 py-2.5 pr-10 text-sm text-[#F4F0E8]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAcctPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#EAE5DA]/80"
                    >
                      {showAcctPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-[#EFEAE0]">New Password</label>
                  <input
                    type={showAcctPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8]"
                  />
                  <PasswordStrengthBar password={newPassword} />
                </div>
                <div>
                  <label className="block text-xs text-[#EFEAE0]">Confirm New Password</label>
                  <input
                    type={showAcctPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={changingPass}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-5 py-2.5 text-sm font-semibold text-[#171817] disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  <span>{changingPass ? 'Updating…' : 'Update Password'}</span>
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* New Collection Modal */}
      <AnimatePresence>
        {newColModalOpen && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
            <div
              onClick={() => setNewColModalOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-md"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              onSubmit={handleCreateCollection}
              className="glass-panel relative z-10 w-full max-w-md space-y-4 rounded-2xl p-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-2xl font-semibold text-[#F4F0E8]">
                  New Collection
                </h3>
                <button
                  type="button"
                  onClick={() => setNewColModalOpen(false)}
                  className="text-[#E5E0D6]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div>
                <label className="block text-xs text-[#EFEAE0]">Collection Name *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="e.g., Sports Day 2025"
                  className="glass-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/60"
                />
              </div>
              <div>
                <label className="block text-xs text-[#EFEAE0]">Description</label>
                <textarea
                  rows={3}
                  value={newColDesc}
                  onChange={(e) => setNewColDesc(e.target.value)}
                  placeholder="Short description of this chapter..."
                  className="glass-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8] placeholder:text-[#EAE5DA]/60"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setNewColModalOpen(false)}
                  className="glass-button rounded-xl px-4 py-2 text-xs text-[#F4F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingCol}
                  className="rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-4 py-2 text-xs font-semibold text-[#171817] disabled:opacity-50"
                >
                  {creatingCol ? 'Creating…' : 'Create Collection'}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Media Modal */}
      <AnimatePresence>
        {editingMedia && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
            <div
              onClick={() => setEditingMedia(null)}
              className="fixed inset-0 bg-black/50 backdrop-blur-md"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              onSubmit={handleSaveMediaEdit}
              className="glass-panel relative z-10 w-full max-w-lg space-y-4 rounded-2xl p-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-2xl font-semibold text-[#F4F0E8]">
                  Edit Memory
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingMedia(null)}
                  className="text-[#E5E0D6]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div>
                <label className="block text-xs text-[#EFEAE0]">Title</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#EFEAE0]">Caption / Description</label>
                <textarea
                  rows={3}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8]"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs text-[#EFEAE0]">Collection</label>
                  <select
                    value={editCollectionId}
                    onChange={(e) => setEditCollectionId(e.target.value)}
                    className="glass-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8]"
                  >
                    {collections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#EFEAE0]">Event Date</label>
                  <input
                    type="date"
                    value={editEventDate}
                    onChange={(e) => setEditEventDate(e.target.value)}
                    className="glass-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#EFEAE0]">
                  Replace Underlying Media File (optional)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif,video/mp4,video/webm,video/quicktime,video/3gpp,video/x-matroska,video/x-msvideo,audio/mpeg,audio/mp4,audio/wav,application/pdf,.heic,.heif,.3gp,.mkv,.avi,.mp3,.m4a,.wav,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.csv,.rtf,.odt,.zip"
                  onChange={(e) => {
                    setReplaceFile(e.target.files?.[0] || null);
                    e.target.value = '';
                  }}
                  className="mt-1 block w-full text-xs text-[#E5E0D6] file:mr-3 file:rounded-lg file:border file:border-white/20 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:text-[#F4F0E8]"
                />
              </div>
              <label className="flex items-center gap-2.5 text-sm text-[#F4F0E8]">
                <input
                  type="checkbox"
                  checked={editFeatured}
                  onChange={(e) => setEditFeatured(e.target.checked)}
                  className="accent-[#C9AA72]"
                />
                <span>Featured on Homepage</span>
              </label>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMedia(null)}
                  className="glass-button rounded-xl px-4 py-2 text-xs text-[#F4F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMedia}
                  className="rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-4 py-2 text-xs font-semibold text-[#171817] disabled:opacity-50"
                >
                  {savingMedia ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Collection Modal */}
      <AnimatePresence>
        {editingCol && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
            <div
              onClick={() => setEditingCol(null)}
              className="fixed inset-0 bg-black/50 backdrop-blur-md"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              onSubmit={handleSaveCollectionEdit}
              className="glass-panel relative z-10 w-full max-w-md space-y-4 rounded-2xl p-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-2xl font-semibold text-[#F4F0E8]">
                  Edit Collection
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingCol(null)}
                  className="text-[#E5E0D6]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div>
                <label className="block text-xs text-[#EFEAE0]">Collection Name</label>
                <input
                  type="text"
                  required
                  value={editColName}
                  onChange={(e) => setEditColName(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#EFEAE0]">Description</label>
                <textarea
                  rows={3}
                  value={editColDesc}
                  onChange={(e) => setEditColDesc(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#EFEAE0]">Cover Photograph</label>
                <select
                  value={editColCoverId}
                  onChange={(e) => setEditColCoverId(e.target.value)}
                  className="glass-input mt-1 w-full rounded-xl px-3.5 py-2 text-sm text-[#F4F0E8]"
                >
                  <option value="">Default collection cover</option>
                  {mediaList
                    .filter((m) => m.mediaType === 'photo' || m.mediaType === 'external_image')
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCol(null)}
                  className="glass-button rounded-xl px-4 py-2 text-xs text-[#F4F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-gradient-to-r from-[#D4AF72]/95 to-[#E5C68D]/95 px-4 py-2 text-xs font-semibold text-[#171817]"
                >
                  Save Collection
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Collection Safeguard Modal */}
      <AnimatePresence>
        {deleteColTarget && (
          <div className="fixed inset-0 z-[85] flex items-center justify-center p-4">
            <div
              onClick={() => setDeleteColTarget(null)}
              className="fixed inset-0 bg-black/50 backdrop-blur-md"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="glass-panel relative z-10 w-full max-w-md space-y-4 rounded-2xl p-6"
            >
              <h3 className="font-editorial text-2xl font-semibold text-[#F4F0E8]">
                Delete &ldquo;{deleteColTarget.name}&rdquo;?
              </h3>
              {deleteColTarget.mediaCount > 0 ? (
                <div className="space-y-3">
                  <p className="text-sm text-[#EFEAE0]">
                    This collection contains {deleteColTarget.mediaCount} item(s). Choose a destination collection to preserve them safely:
                  </p>
                  <select
                    value={reassignTargetId}
                    onChange={(e) => setReassignTargetId(e.target.value)}
                    className="glass-input w-full rounded-xl px-3 py-2 text-sm text-[#F4F0E8]"
                  >
                    {collections
                      .filter((c) => c.id !== deleteColTarget.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          Move items to: {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              ) : (
                <p className="text-sm text-[#EFEAE0]">
                  This collection is empty and can be safely removed.
                </p>
              )}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteColTarget(null)}
                  className="glass-button rounded-xl px-4 py-2 text-xs text-[#F4F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingBusy}
                  onClick={handleDeleteCollection}
                  className="rounded-xl bg-[#E36B65]/90 px-4 py-2 text-xs font-semibold text-[#171817] disabled:opacity-50"
                >
                  {deletingBusy ? 'Deleting…' : 'Confirm Delete'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(deleteMediaTarget)}
        title="Delete Memory"
        description={`Permanently delete "${deleteMediaTarget?.title || ''}" from CSM Memory lane?`}
        confirmLabel="Delete Permanently"
        destructive
        busy={deletingBusy}
        onConfirm={handleConfirmDeleteMedia}
        onCancel={() => setDeleteMediaTarget(null)}
      />

      <ConfirmDialog
        open={bulkDeleteConfirm}
        title="Bulk Delete Memories"
        description={`Permanently delete ${selectedIds.size} selected item(s) from CSM Memory lane?`}
        confirmLabel={`Delete ${selectedIds.size} Items`}
        destructive
        busy={deletingBusy}
        onConfirm={handleConfirmBulkDelete}
        onCancel={() => setBulkDeleteConfirm(false)}
      />

      <MediaLightbox
        items={mediaList}
        currentIndex={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
        onChangeIndex={(next) => setLightboxIdx(next)}
      />
    </div>
  );
}
